// Device-to-Circuit Bridge: 2D Drift-Diffusion MOSFET Extraction + CMOS Inverter MNA
//
// Explicitly bridges the 2D PDE device solver (Poisson + Scharfetter-Gummel in transport2d.js)
// to a physically extracted compact transistor model and Modified Nodal Analysis (MNA) circuit
// solver for a CMOS Inverter.
//
// Abstraction boundary disclosure:
//   Stage A (Device PDE):   Solves 2D coupled Poisson + continuity equations for NMOS & PMOS
//                           across (V_GS, V_DS) biases to obtain genuine I_D(V_GS, V_DS).
//   Stage B (Extraction):   Fits threshold voltage V_th, transconductance k = mu*C_ox*(W/L),
//                           and channel-length modulation lambda directly to the PDE curves,
//                           reporting RMS extraction error.
//   Stage C (Circuit MNA):  Solves exact KCL DC Voltage Transfer Characteristic (VTC) and
//                           implicit backward-Euler transient switching C_L dV_out/dt = I_p - I_n,
//                           yielding noise margins, switching threshold V_M, delay, and energy.

import { solveDevice } from '../../physics/transport2d.js'
import type { MaterialId } from './materials'
import type {
  EquationTerm,
  ModelProvenance,
  SolverDiagnostics,
  ValidationCheck,
} from '../types'

export interface CmosPhysicsEnv {
  material?: MaterialId
  tempK?: number
  toxNm?: number
}

export interface ExtractedMosParams {
  polarity: 'NMOS' | 'PMOS'
  vthV: number
  kMaPerV2: number
  lambdaPerV: number
  subthresholdSlopeMvDec: number
  iOnMa: number
  iOffUa: number
  onOffRatio: number
  fitRmsMa: number
}

export interface DeviceCharacterization {
  vdd: number
  nmos: ExtractedMosParams
  pmos: ExtractedMosParams
  /** 2D PDE Transfer curves: I_D(V_GS) at V_DS = V_DD */
  transfer: {
    vgs: Float64Array
    idNmosMa: Float64Array
    idPmosMa: Float64Array
    fitNmosMa: Float64Array
    fitPmosMa: Float64Array
  }
  /** 2D PDE Output curves: I_D(V_DS) at 3 gate overdrive values */
  outputNmos: {
    vds: Float64Array
    curves: Array<{ vgs: number; idMa: Float64Array }>
  }
  solveTimeMs: number
}

export interface CmosInverterResult {
  vdd: number
  loadCapFf: number
  extracted: DeviceCharacterization
  /** DC Voltage Transfer Characteristic */
  vtc: {
    vin: Float64Array
    vout: Float64Array
    iddMa: Float64Array
    vmV: number
    vilV: number
    vihV: number
    nmlV: number
    nmhV: number
    maxGain: number
    peakShortCircuitMa: number
  }
  /** Transient MNA waveform for a rising & falling input step */
  transient: {
    timePs: Float64Array
    vin: Float64Array
    vout: Float64Array
    iNmosMa: Float64Array
    iPmosMa: Float64Array
    tPhlPs: number
    tPlhPs: number
    switchingEnergyFj: number
    idealCapEnergyFj: number
  }
  diagnostics: SolverDiagnostics
  provenance: ModelProvenance
  equations: EquationTerm[]
}

/**
 * Smooth Level-1 / Shichman-Hodges + subthreshold weak-inversion compact current model
 * parameterized directly from 2D PDE extraction.
 */
export function compactMosCurrentMa(
  vgsAbs: number,
  vdsAbs: number,
  p: ExtractedMosParams,
): number {
  if (vdsAbs <= 0) return 0
  const nVt = Math.max(0.03, (p.subthresholdSlopeMvDec / 1000) / Math.LN10)
  // Smooth overdrive V_ov = n*V_t * ln(1 + exp((|V_GS| - V_th) / (n*V_t)))
  const u = (vgsAbs - p.vthV) / nVt
  const vov = u > 30 ? vgsAbs - p.vthV : u < -30 ? 0 : nVt * Math.log1p(Math.exp(u))
  if (vov <= 1e-9) return 0

  const clm = 1 + p.lambdaPerV * vdsAbs
  if (vdsAbs < vov) {
    // Linear (triode) regime
    return p.kMaPerV2 * (vov * vdsAbs - 0.5 * vdsAbs * vdsAbs) * clm
  }
  // Saturation regime
  return 0.5 * p.kMaPerV2 * vov * vov * clm
}

/**
 * Extract channel-length modulation parameter λ (V^-1) directly from the 2D PDE NMOS output
 * curves I_D(V_DS) in the saturation regime (V_DS > V_GS - V_th) via linear regression I_D = I_0*(1 + λ V_DS).
 */
function extractLambdaFromOutputCurves(
  vds: Float64Array,
  curves: Array<{ vgs: number; idMa: Float64Array }>,
  vthEst: number,
): number {
  let wSum = 0
  let lamSum = 0
  for (const c of curves) {
    const vdsat = Math.max(0.12, c.vgs - vthEst)
    if (c.vgs <= vthEst + 0.08) continue
    let sx = 0
    let sy = 0
    let sxx = 0
    let sxy = 0
    let cnt = 0
    for (let j = 0; j < vds.length; j++) {
      if (vds[j] >= vdsat * 1.15 && c.idMa[j] > 1e-6) {
        const x = vds[j]
        const y = c.idMa[j]
        sx += x
        sy += y
        sxx += x * x
        sxy += x * y
        cnt++
      }
    }
    if (cnt >= 2) {
      const den = cnt * sxx - sx * sx
      if (Math.abs(den) > 1e-12) {
        const slope = (cnt * sxy - sx * sy) / den
        const intercept = (sy - slope * sx) / cnt
        if (intercept > 1e-7) {
          const lam = Math.max(0.005, Math.min(0.45, slope / intercept))
          const weight = sy / cnt
          lamSum += lam * weight
          wSum += weight
        }
      }
    }
  }
  return wSum > 0 ? lamSum / wSum : 0.04
}

/**
 * Fit (V_th, k) to a 2D PDE transfer curve I_D(V_GS) at V_DS = V_DD using linear sqrt(I_D) regression
 * in the strong-inversion saturation region, using the PDE-extracted channel-length modulation lambdaPerV.
 */
function fitTransferCurve(
  polarity: 'NMOS' | 'PMOS',
  vgs: Float64Array,
  idMa: Float64Array,
  vdd: number,
  lambdaPerV: number,
): { params: ExtractedMosParams; fit: Float64Array } {
  const n = vgs.length
  const iMax = idMa[n - 1]
  // Select strong-inversion points (I_D between 15% and 100% of I_on) for sqrt(I_D) linear fit
  let sx = 0
  let sy = 0
  let sxx = 0
  let sxy = 0
  let cnt = 0
  for (let i = 0; i < n; i++) {
    if (idMa[i] >= 0.15 * iMax && iMax > 1e-6) {
      const x = vgs[i]
      const y = Math.sqrt(idMa[i])
      sx += x
      sy += y
      sxx += x * x
      sxy += x * y
      cnt++
    }
  }

  let slope = 0.45
  let intercept = -0.2
  if (cnt >= 2) {
    const denom = cnt * sxx - sx * sx
    if (Math.abs(denom) > 1e-12) {
      slope = Math.max(0.05, (cnt * sxy - sx * sy) / denom)
      intercept = (sy - slope * sx) / cnt
    }
  }
  const vthV = Math.max(0.15, Math.min(vdd * 0.75, -intercept / slope))
  const kMaPerV2 = (2 * slope * slope) / (1 + lambdaPerV * vdd)

  // Estimate subthreshold swing from low-V_GS decades
  let ssMv = 82
  for (let i = 1; i < n; i++) {
    if (idMa[i] > 1e-8 && idMa[i - 1] > 1e-11 && vgs[i] < vthV) {
      const dec = Math.log10(idMa[i] / idMa[i - 1])
      if (dec > 0.15) {
        ssMv = Math.max(60, Math.min(180, ((vgs[i] - vgs[i - 1]) / dec) * 1000))
        break
      }
    }
  }

  const iOffMa = Math.max(1e-12, idMa[0])
  const prelim: ExtractedMosParams = {
    polarity,
    vthV,
    kMaPerV2,
    lambdaPerV,
    subthresholdSlopeMvDec: ssMv,
    iOnMa: iMax,
    iOffUa: iOffMa * 1000,
    onOffRatio: iMax / iOffMa,
    fitRmsMa: 0,
  }

  const fit = new Float64Array(n)
  let err2 = 0
  for (let i = 0; i < n; i++) {
    fit[i] = compactMosCurrentMa(vgs[i], vdd, prelim)
    const d = fit[i] - idMa[i]
    err2 += d * d
  }
  prelim.fitRmsMa = Math.sqrt(err2 / n)
  return { params: prelim, fit }
}

/**
 * Characterize NMOS & PMOS devices directly from the 2D Poisson + Scharfetter-Gummel PDE solver.
 * Supports both characterizeDevicesFrom2DPDE(vdd, env) and legacy characterizeDevicesFrom2DPDE(vdd, wpOverWn, env).
 */
export function characterizeDevicesFrom2DPDE(
  vdd = 1.8,
  wpOverWnOrEnv?: number | CmosPhysicsEnv,
  envArg?: CmosPhysicsEnv,
): DeviceCharacterization {
  const wpOverWn = typeof wpOverWnOrEnv === 'number' ? wpOverWnOrEnv : 2.2
  const env: CmosPhysicsEnv =
    typeof wpOverWnOrEnv === 'object' && wpOverWnOrEnv !== null ? wpOverWnOrEnv : (envArg ?? {})
  const t0 = performance.now()
  const nVg = 9
  const vgs = new Float64Array(nVg)
  const idNmosMa = new Float64Array(nVg)
  const idPmosMa = new Float64Array(nVg)

  // Coarse 2D grid (29 x 15) keeps full PDE characterization snappy (< 80 ms) while faithful
  const grid = {
    nx: 29,
    ny: 15,
    maxIter: 1100,
    tolerance: 6e-5,
    vdd,
    material: env.material ?? 'Si',
    tempK: env.tempK ?? 300,
    toxNm: env.toxNm ?? 4.0,
  }

  for (let i = 0; i < nVg; i++) {
    const vg = (i / (nVg - 1)) * vdd
    vgs[i] = vg
    const nSol = solveDevice(
      'NMOS',
      { fabSd: true, fabGate: true, fabContacts: true, vgs: vg, vds: vdd, width: 1.2, vdd },
      grid,
    )
    idNmosMa[i] = nSol.idMa

    // PMOS has |V_GS| = V_DD - V_G; solveDevice('PMOS') takes gate voltage vg = V_DD - |V_GS|
    const pSol = solveDevice(
      'PMOS',
      {
        fabWell: true,
        fabGateSd: true,
        vg: vdd - vg,
        wp: 1.2 * wpOverWn,
        vdd,
      },
      grid,
    )
    idPmosMa[i] = pSol.idMa
  }

  // Output family I_D(V_DS) for NMOS at 3 gate overdrive values spanning (0.5..1.0)*V_DD
  const nVd = 7
  const vdsArr = new Float64Array(nVd)
  for (let j = 0; j < nVd; j++) vdsArr[j] = (j / (nVd - 1)) * vdd
  const gateFamily = [0.55 * vdd, 0.78 * vdd, vdd]
  const curves = gateFamily.map((vg) => {
    const idMa = new Float64Array(nVd)
    for (let j = 0; j < nVd; j++) {
      if (j === 0) {
        idMa[j] = 0
      } else {
        const s = solveDevice(
          'NMOS',
          { fabSd: true, fabGate: true, fabContacts: true, vgs: vg, vds: vdsArr[j], width: 1.2, vdd },
          grid,
        )
        idMa[j] = s.idMa
      }
    }
    return { vgs: vg, idMa }
  })

  // Preliminary V_th estimate from transfer curve (independent of lambda), then extract lambda directly from PDE output curves!
  const prelimN = fitTransferCurve('NMOS', vgs, idNmosMa, vdd, 0)
  const extractedLambda = extractLambdaFromOutputCurves(vdsArr, curves, prelimN.params.vthV)

  const nFit = fitTransferCurve('NMOS', vgs, idNmosMa, vdd, extractedLambda)
  const pFit = fitTransferCurve('PMOS', vgs, idPmosMa, vdd, extractedLambda)

  return {
    vdd,
    nmos: nFit.params,
    pmos: pFit.params,
    transfer: {
      vgs,
      idNmosMa,
      idPmosMa,
      fitNmosMa: nFit.fit,
      fitPmosMa: pFit.fit,
    },
    outputNmos: { vds: vdsArr, curves },
    solveTimeMs: performance.now() - t0,
  }
}

/**
 * Solve CMOS Inverter DC VTC and Transient MNA switching from PDE-extracted NMOS & PMOS models.
 * Supports both solveCmosInverterMNA(vdd, wpOverWn, loadCapFf, env) and legacy cachedChar argument.
 */
export function solveCmosInverterMNA(
  vdd = 1.8,
  wpOverWn = 2.2,
  loadCapFf = 25,
  cachedCharOrEnv?: DeviceCharacterization | CmosPhysicsEnv,
  envArg?: CmosPhysicsEnv,
): CmosInverterResult {
  const t0 = performance.now()
  const isCachedChar =
    cachedCharOrEnv !== undefined &&
    cachedCharOrEnv !== null &&
    'nmos' in cachedCharOrEnv
  const env: CmosPhysicsEnv | undefined = isCachedChar ? envArg : (cachedCharOrEnv ?? envArg)
  const extracted = isCachedChar
    ? cachedCharOrEnv
    : characterizeDevicesFrom2DPDE(vdd, wpOverWn, env)
  const { nmos, pmos } = extracted

  // Helper: KCL residual f(V_out) = I_Dp(V_in, V_out) - I_Dn(V_in, V_out)
  // Monotonically decreasing with V_out (at V_out=0: I_Dp>0, I_Dn=0 => f>0; at V_out=V_DD: f<0)
  const kcl = (vin: number, vout: number): number => {
    const iP = compactMosCurrentMa(vdd - vin, vdd - vout, pmos)
    const iN = compactMosCurrentMa(vin, vout, nmos)
    return iP - iN
  }

  // 1. Solve DC VTC over 91 input points via exact bracketed bisection (50 iters => <1e-14 V)
  const nVtc = 91
  const vinArr = new Float64Array(nVtc)
  const voutArr = new Float64Array(nVtc)
  const iddArr = new Float64Array(nVtc)

  let peakShortCircuitMa = 0
  let maxGain = 0
  let vmV = 0.5 * vdd
  let bestVmDiff = Infinity
  let vilV = 0
  let vihV = vdd

  for (let i = 0; i < nVtc; i++) {
    const vin = (i / (nVtc - 1)) * vdd
    vinArr[i] = vin
    let lo = 0
    let hi = vdd
    for (let iter = 0; iter < 50; iter++) {
      const mid = 0.5 * (lo + hi)
      if (kcl(vin, mid) > 0) lo = mid
      else hi = mid
    }
    const vout = 0.5 * (lo + hi)
    voutArr[i] = vout
    const idd = compactMosCurrentMa(vin, vout, nmos)
    iddArr[i] = idd
    if (idd > peakShortCircuitMa) peakShortCircuitMa = idd
    if (Math.abs(vout - vin) < bestVmDiff) {
      bestVmDiff = Math.abs(vout - vin)
      vmV = 0.5 * (vin + vout)
    }
  }

  // Compute gain dV_out/dV_in, V_IL, V_IH
  let foundVil = false
  for (let i = 1; i < nVtc - 1; i++) {
    const slope = (voutArr[i + 1] - voutArr[i - 1]) / (vinArr[i + 1] - vinArr[i - 1])
    if (Math.abs(slope) > maxGain) maxGain = Math.abs(slope)
    if (!foundVil && slope <= -1) {
      vilV = vinArr[i]
      foundVil = true
    }
    if (slope <= -1) {
      vihV = vinArr[i]
    }
  }
  const voh = voutArr[0]
  const vol = voutArr[nVtc - 1]
  const nmlV = Math.max(0, vilV - vol)
  const nmhV = Math.max(0, voh - vihV)

  // 2. Transient MNA Switching: C_L * dV_out/dt = I_Dp(V_in(t), V_out) - I_Dn(V_in(t), V_out)
  // Units: C_L in fF (1e-15 F), t in ps (1e-12 s), I in mA (1e-3 A)
  // Notice: (1 mA * 1 ps) / (1 fF) = (1e-3 * 1e-12) / 1e-15 = 1.0 V! Exact unit harmony!
  const nTime = 300
  const totalPs = 180
  const dtPs = totalPs / (nTime - 1)
  const timePs = new Float64Array(nTime)
  const tVin = new Float64Array(nTime)
  const tVout = new Float64Array(nTime)
  const iNmosMa = new Float64Array(nTime)
  const iPmosMa = new Float64Array(nTime)

  // Input trapezoidal pulse: 0 -> V_DD over [15, 21] ps, hold high, V_DD -> 0 over [65, 71] ps
  const inputWave = (tPs: number): number => {
    if (tPs < 15) return 0
    if (tPs < 21) return vdd * ((tPs - 15) / 6)
    if (tPs < 65) return vdd
    if (tPs < 71) return vdd * (1 - (tPs - 65) / 6)
    return 0
  }

  let vCur = voutArr[0]
  let switchingEnergyFj = 0 // E = int V_DD * I_p dt; (1 V * 1 mA * 1 ps = 1 fJ!)
  let tPhlPs = 0
  let tPlhPs = 0

  for (let k = 0; k < nTime; k++) {
    const t = k * dtPs
    timePs[k] = t
    const vin = inputWave(t)
    tVin[k] = vin

    if (k > 0) {
      // Implicit backward Euler: G(vNext) = C_L*(vNext - vCur)/dt - kcl(vin, vNext) = 0
      // Strictly increasing in vNext => unique bracketed root in [0, V_DD]!
      let lo = 0
      let hi = vdd
      for (let it = 0; it < 38; it++) {
        const mid = 0.5 * (lo + hi)
        const g = (loadCapFf * (mid - vCur)) / dtPs - kcl(vin, mid)
        if (g < 0) lo = mid
        else hi = mid
      }
      vCur = 0.5 * (lo + hi)
    }

    tVout[k] = vCur
    const ip = compactMosCurrentMa(vdd - vin, vdd - vCur, pmos)
    const inCur = compactMosCurrentMa(vin, vCur, nmos)
    iPmosMa[k] = ip
    iNmosMa[k] = inCur
    if (k > 0) {
      switchingEnergyFj += vdd * 0.5 * (ip + iPmosMa[k - 1]) * dtPs
    }
    if (t >= 18 && t < 55 && tPhlPs === 0 && vCur <= 0.5 * vdd) {
      tPhlPs = t - 18
    }
    if (t >= 68 && tPlhPs === 0 && vCur >= 0.5 * vdd) {
      tPlhPs = t - 68
    }
  }

  // Theoretical capacitive energy per full charge+discharge cycle is C_L * V_DD^2 (half on rise, half dissipated on fall)
  const idealCapEnergyFj = loadCapFf * vdd * vdd

  const checks: ValidationCheck[] = [
    {
      id: 'cmos-rail-high',
      label: 'Logic High Output V_OH ≈ V_DD (at V_in = 0)',
      passed: Math.abs(voh - vdd) < 0.02,
      measured: voh,
      reference: vdd,
      tolerance: 0.02,
      units: 'V',
    },
    {
      id: 'cmos-rail-low',
      label: 'Logic Low Output V_OL ≈ 0 V (at V_in = V_DD)',
      passed: vol < 0.02,
      measured: vol,
      reference: 0,
      tolerance: 0.02,
      units: 'V',
    },
    {
      id: 'cmos-gain',
      label: 'Regenerative Voltage Gain |A_v| > 4',
      passed: maxGain > 4,
      measured: maxGain,
      reference: 8,
      tolerance: 4,
      units: 'V/V',
    },
    {
      id: 'cmos-energy',
      label: 'Switching Energy ≥ C_L·V_DD² (Thermodynamic Bound)',
      passed: switchingEnergyFj >= 0.95 * idealCapEnergyFj,
      measured: switchingEnergyFj,
      reference: idealCapEnergyFj,
      tolerance: 0.25 * idealCapEnergyFj,
      units: 'fJ',
    },
  ]

  const totalMs = performance.now() - t0
  const diagnostics: SolverDiagnostics = {
    converged: checks.every((c) => c.passed),
    iterations: nVtc + nTime,
    residual: Math.max(nmos.fitRmsMa, pmos.fitRmsMa),
    conservationErrors: {
      nmosFitRmsMa: nmos.fitRmsMa,
      pmosFitRmsMa: pmos.fitRmsMa,
      energyRatio: switchingEnergyFj / Math.max(1e-9, idealCapEnergyFj),
    },
    checks,
    profile: {
      backend: 'cpu-worker',
      precision: 'fp64',
      solveTimeMs: totalMs,
      memoryBytes: (nVtc * 3 + nTime * 5) * 8,
      iterations: nVtc + nTime,
      residual: Math.max(nmos.fitRmsMa, pmos.fitRmsMa),
      gridSummary: `2D PDE (29×15) → MNA (${nVtc} DC pts, ${nTime} transient pts)`,
    },
  }

  const provenance: ModelProvenance = {
    regime: 'circuit-mna',
    modelName: '2D Poisson–SG Extracted Compact MOSFET + Implicit Backward-Euler MNA',
    governingEquation: 'C_L dV_out/dt = I_Dp(V_DD − V_in, V_DD − V_out) − I_Dn(V_in, V_out)',
    numericalMethod:
      'Least-squares compact parameter extraction from 2D Scharfetter-Gummel PDE + bracketed implicit MNA',
    assumptions: [
      'Explicit abstraction boundary: 2D PDE device sweeps are extracted into smooth Level-1 + weak-inversion compact models',
      'Lumped output load capacitance C_L; intrinsic Miller overlap capacitance omitted in 1-node MNA',
      'Constant room-temperature low-field mobility inherited from 2D drift-diffusion solver',
    ],
    validationScope: 'quantitatively-validated',
    references: [
      'Rabaey, Chandrakasan, Nikolic, Digital Integrated Circuits (Ch. 5)',
      'Scharfetter & Gummel, IEEE Trans. Electron Devices 16, 64 (1969)',
    ],
  }

  const equations: EquationTerm[] = [
    {
      id: 'vth-n',
      symbol: 'V_th,n / V_th,p',
      meaning: 'Extracted NMOS & PMOS threshold voltages from 2D PDE',
      value: `${nmos.vthV.toFixed(3)} V / −${pmos.vthV.toFixed(3)} V`,
      units: 'V',
      highlightColor: '#55f5de',
    },
    {
      id: 'vm',
      symbol: 'V_M (V_out = V_in)',
      meaning: 'CMOS inverter switching threshold',
      value: `${vmV.toFixed(3)} V (ideal ${(0.5 * vdd).toFixed(2)} V)`,
      units: 'V',
      highlightColor: '#b794ff',
    },
    {
      id: 'margins',
      symbol: 'NM_L / NM_H',
      meaning: 'Static noise margins (digital signal regeneration)',
      value: `${nmlV.toFixed(2)} V / ${nmhV.toFixed(2)} V`,
      units: 'V',
      highlightColor: '#66d9ff',
    },
    {
      id: 'energy',
      symbol: 'E_sw = ∫ V_DD I_DD dt',
      meaning: 'Full-cycle switching energy vs C_L·V_DD²',
      value: `${switchingEnergyFj.toFixed(1)} fJ (C_L V_DD² = ${idealCapEnergyFj.toFixed(1)} fJ)`,
      units: 'fJ',
      highlightColor: '#ffbe6b',
    },
  ]

  return {
    vdd,
    loadCapFf,
    extracted,
    vtc: {
      vin: vinArr,
      vout: voutArr,
      iddMa: iddArr,
      vmV,
      vilV,
      vihV,
      nmlV,
      nmhV,
      maxGain,
      peakShortCircuitMa,
    },
    transient: {
      timePs,
      vin: tVin,
      vout: tVout,
      iNmosMa,
      iPmosMa,
      tPhlPs,
      tPlhPs,
      switchingEnergyFj,
      idealCapEnergyFj,
    },
    diagnostics,
    provenance,
    equations,
  }
}
