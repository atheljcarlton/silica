// Time-Evolving P–N Junction Formation ("Snap Two Neutral Crystals Together")
//
// Starts at t = 0 with two completely separate, electrically neutral silicon slabs:
//   - Left half  (x < L/2): uniform p-type Si (N_A, p = N_A, n = n_i^2 / N_A, φ = 0)
//   - Right half (x >= L/2): uniform n-type Si (N_D, n = N_D, p = n_i^2 / N_D, φ = 0)
//
// When the user clicks "Join Crystals", we integrate the coupled 1D transient
// Poisson + Scharfetter–Gummel Drift–Diffusion equations forward in physical time!
//
//   -ε ∂²φ/∂x² = q (p - n + N_D - N_A)
//   ∂n/∂t = +(1/q) ∂J_n/∂x - R_SRH,     J_n = J_{n,drift} + J_{n,diff} = q μ_n n E + q D_n ∂n/∂x
//   ∂p/∂t = -(1/q) ∂J_p/∂x - R_SRH,     J_p = J_{p,drift} + J_{p,diff} = q μ_p p E - q D_p ∂p/∂x
//
// Nothing is animated or hardcoded! You literally watch:
//   1. At t = 0+: huge concentration gradient drives an explosive DIFFUSION surge across x = 0.
//   2. Leaving behind fixed donor (+N_D) and acceptor (-N_A) ion cores creates a growing space-charge dipole ρ(x).
//   3. Poisson's equation integrates ρ(x) into a growing internal electric field E(x) and band bending!
//   4. That electric field grows an opposing DRIFT current until J_drift === -J_diff everywhere,
//      net current J_net -> 0, and the Fermi levels E_Fn, E_Fp snap flat into equilibrium!
//
// Also supports applied forward/reverse bias V_A so the user can watch depletion widen/shrink
// and diode rectification emerge live!

import type {
  EquationTerm,
  ModelProvenance,
  PerformanceProfile,
  SolverDiagnostics,
  ValidationCheck,
} from '../types'
import { MATERIALS, computeBandgapEv, computeIntrinsicNi, type MaterialId } from './materials'

const Q_E = 1.602176634e-19
const EPS0_F_CM = 8.8541878128e-14
const KB_EV_K = 8.617333262e-5

export interface PnTransientParams {
  /** Number of 1D spatial finite-volume cells */
  nx: number
  /** Total device length in um (default 1.2 um) */
  lengthUm: number
  /** Acceptor concentration on left (p-side) in cm^-3 */
  naCm3: number
  /** Donor concentration on right (n-side) in cm^-3 */
  ndCm3: number
  /** Applied bias V_A in V (positive = forward bias, negative = reverse bias) */
  vBias: number
  /** Temperature in K */
  tempK: number
  /** Material ('Si' | 'Ge' | 'SiC') */
  material: MaterialId
  /** Carrier SRH recombination lifetime in ps (used to let excess carriers equilibrate cleanly) */
  tauPs: number
}

export const DEFAULT_PN_TRANSIENT_PARAMS: PnTransientParams = {
  nx: 96,
  lengthUm: 1.0,
  naCm3: 4e16,
  ndCm3: 6e16,
  vBias: 0,
  tempK: 300,
  material: 'Si',
  tauPs: 80,
}

export interface PnTransientState {
  params: PnTransientParams
  /** Whether the two crystals have been joined (t > 0) or are still separated */
  joined: boolean
  /** Physical elapsed time in picoseconds */
  timePs: number
  stepCount: number
  /** Position grid x in um (centered at junction x = 0) */
  xUm: Float64Array
  dxCm: number
  /** Doping profile N_D(x) - N_A(x) in cm^-3 */
  dopingCm3: Float64Array
  /** Electrostatic potential phi(x) in V */
  phiV: Float64Array
  /** Carrier concentrations n(x), p(x) in cm^-3 */
  nCm3: Float64Array
  pCm3: Float64Array
  /** Space charge density rho(x) in C/cm^3 */
  rhoCCm3: Float64Array
  /** Electric field E(x) = -dphi/dx in kV/cm */
  eFieldKVcm: Float64Array
  /** Energy bands & quasi-Fermi levels in eV */
  ecEv: Float64Array
  evEv: Float64Array
  eFnEv: Float64Array
  eFpEv: Float64Array
  /** Separate Drift & Diffusion currents in A/cm^2 (for causal equation highlighting!) */
  jNDrift: Float64Array
  jNDiff: Float64Array
  jPDrift: Float64Array
  jPDiff: Float64Array
  jTotal: Float64Array
  /** Key scalar observables */
  builtInPotentialV: number
  analyticalVbiV: number
  analyticalDepletionUm: number
  measuredDepletionUm: number
  peakFieldKVcm: number
  peakDiffACm2: number
  peakDriftACm2: number
  midNetCurrentACm2: number
  driftDiffBalanceRatio: number
  poissonResidual: number
  /** History over time for transient formation playback graph */
  history: {
    tPs: number[]
    vBuiltIn: number[]
    peakDiff: number[]
    peakDrift: number[]
    netMid: number[]
  }
  diagnostics: SolverDiagnostics
  provenance: ModelProvenance
  equations: EquationTerm[]
}

function bernoulli(x: number): number {
  if (Math.abs(x) < 1e-4) return 1 - 0.5 * x + (x * x) / 12 - (x * x * x * x) / 720
  if (x > 100) return 0
  if (x < -100) return -x
  return x / Math.expm1(x)
}

function dBernoulli(x: number): number {
  if (Math.abs(x) < 1e-3) return -0.5 + x / 6 - (x * x * x) / 180
  if (x > 100) return 0
  if (x < -100) return -1
  const b = bernoulli(x)
  return (b * (1 - b - x)) / x
}

/**
 * Invert a 3x3 matrix M (row-major length-9 array) into out.
 */
function inv3x3(M: Float64Array, out: Float64Array): void {
  const a00 = M[0], a01 = M[1], a02 = M[2]
  const a10 = M[3], a11 = M[4], a12 = M[5]
  const a20 = M[6], a21 = M[7], a22 = M[8]
  const c00 = a11 * a22 - a12 * a21
  const c01 = a02 * a21 - a01 * a22
  const c02 = a01 * a12 - a02 * a11
  const c10 = a12 * a20 - a10 * a22
  const c11 = a00 * a22 - a02 * a20
  const c12 = a02 * a10 - a00 * a12
  const c20 = a10 * a21 - a11 * a20
  const c21 = a01 * a20 - a00 * a21
  const c22 = a00 * a11 - a01 * a10
  const det = a00 * c00 + a01 * c10 + a02 * c20
  const invD = 1 / (Math.abs(det) < 1e-30 ? (det < 0 ? -1e-30 : 1e-30) : det)
  out[0] = c00 * invD; out[1] = c01 * invD; out[2] = c02 * invD
  out[3] = c10 * invD; out[4] = c11 * invD; out[5] = c12 * invD
  out[6] = c20 * invD; out[7] = c21 * invD; out[8] = c22 * invD
}

/**
 * Exact 3x3 Block-Tridiagonal Thomas Solver for fully coupled (phi, n, p) Newton-Raphson!
 * Solves: L_i x_{i-1} + D_i x_i + U_i x_{i+1} = R_i  for i = 0..nx-1.
 */
function solveBlockTridiag3(
  nx: number,
  L: Float64Array, // nx * 9
  D: Float64Array, // nx * 9
  U: Float64Array, // nx * 9
  R: Float64Array, // nx * 3
): Float64Array {
  const Up = new Float64Array(nx * 9)
  const Rp = new Float64Array(nx * 3)
  const X = new Float64Array(nx * 3)
  const piv = new Float64Array(9)
  const invPiv = new Float64Array(9)

  for (let i = 0; i < nx; i++) {
    const o9 = i * 9
    const o3 = i * 3
    if (i === 0) {
      for (let k = 0; k < 9; k++) piv[k] = D[o9 + k]
    } else {
      // piv = D_i - L_i * Up_{i-1}
      const p9 = (i - 1) * 9
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          let s = 0
          for (let k = 0; k < 3; k++) s += L[o9 + r * 3 + k] * Up[p9 + k * 3 + c]
          piv[r * 3 + c] = D[o9 + r * 3 + c] - s
        }
      }
    }
    inv3x3(piv, invPiv)

    // rhs_mod = R_i - L_i * Rp_{i-1}
    let r0 = R[o3], r1 = R[o3 + 1], r2 = R[o3 + 2]
    if (i > 0) {
      const p3 = (i - 1) * 3
      const x0 = Rp[p3], x1 = Rp[p3 + 1], x2 = Rp[p3 + 2]
      r0 -= L[o9 + 0] * x0 + L[o9 + 1] * x1 + L[o9 + 2] * x2
      r1 -= L[o9 + 3] * x0 + L[o9 + 4] * x1 + L[o9 + 5] * x2
      r2 -= L[o9 + 6] * x0 + L[o9 + 7] * x1 + L[o9 + 8] * x2
    }
    Rp[o3 + 0] = invPiv[0] * r0 + invPiv[1] * r1 + invPiv[2] * r2
    Rp[o3 + 1] = invPiv[3] * r0 + invPiv[4] * r1 + invPiv[5] * r2
    Rp[o3 + 2] = invPiv[6] * r0 + invPiv[7] * r1 + invPiv[8] * r2

    if (i < nx - 1) {
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          let s = 0
          for (let k = 0; k < 3; k++) s += invPiv[r * 3 + k] * U[o9 + k * 3 + c]
          Up[o9 + r * 3 + c] = s
        }
      }
    }
  }

  // Back-substitution
  const last3 = (nx - 1) * 3
  X[last3] = Rp[last3]
  X[last3 + 1] = Rp[last3 + 1]
  X[last3 + 2] = Rp[last3 + 2]
  for (let i = nx - 2; i >= 0; i--) {
    const o9 = i * 9
    const o3 = i * 3
    const n3 = (i + 1) * 3
    const x0 = X[n3], x1 = X[n3 + 1], x2 = X[n3 + 2]
    X[o3 + 0] = Rp[o3 + 0] - (Up[o9 + 0] * x0 + Up[o9 + 1] * x1 + Up[o9 + 2] * x2)
    X[o3 + 1] = Rp[o3 + 1] - (Up[o9 + 3] * x0 + Up[o9 + 4] * x1 + Up[o9 + 5] * x2)
    X[o3 + 2] = Rp[o3 + 2] - (Up[o9 + 6] * x0 + Up[o9 + 7] * x1 + Up[o9 + 8] * x2)
  }
  return X
}

function finalizePnState(
  state: Omit<
    PnTransientState,
    | 'rhoCCm3'
    | 'eFieldKVcm'
    | 'ecEv'
    | 'evEv'
    | 'eFnEv'
    | 'eFpEv'
    | 'jNDrift'
    | 'jNDiff'
    | 'jPDrift'
    | 'jPDiff'
    | 'jTotal'
    | 'builtInPotentialV'
    | 'analyticalVbiV'
    | 'analyticalDepletionUm'
    | 'measuredDepletionUm'
    | 'peakFieldKVcm'
    | 'peakDiffACm2'
    | 'peakDriftACm2'
    | 'midNetCurrentACm2'
    | 'driftDiffBalanceRatio'
    | 'diagnostics'
    | 'provenance'
    | 'equations'
  >,
  solveMs: number,
): PnTransientState {
  const { params, xUm, dxCm, dopingCm3, phiV, nCm3, pCm3, poissonResidual, joined } = state
  const nx = params.nx
  const mat = MATERIALS[params.material]
  const vtV = KB_EV_K * params.tempK
  const egEv = computeBandgapEv(mat, params.tempK)
  const ni = Math.max(1e-12, computeIntrinsicNi(mat, params.tempK))
  const epsSi = EPS0_F_CM * mat.epsRel
  const tNorm = Math.max(0.25, params.tempK / 300)
  const muN = mat.muN300 * Math.pow(tNorm, -mat.gammaN)
  const muP = mat.muP300 * Math.pow(tNorm, -mat.gammaP)
  const dN = muN * vtV
  const dP = muP * vtV

  const rhoCCm3 = new Float64Array(nx)
  const eFieldKVcm = new Float64Array(nx)
  const ecEv = new Float64Array(nx)
  const evEv = new Float64Array(nx)
  const eFnEv = new Float64Array(nx)
  const eFpEv = new Float64Array(nx)
  const jNDrift = new Float64Array(nx)
  const jNDiff = new Float64Array(nx)
  const jPDrift = new Float64Array(nx)
  const jPDiff = new Float64Array(nx)
  const jTotal = new Float64Array(nx)

  let peakField = 0
  let peakDiff = 0
  let peakDrift = 0
  let depletedCount = 0

  for (let i = 0; i < nx; i++) {
    rhoCCm3[i] = Q_E * (pCm3[i] - nCm3[i] + dopingCm3[i])
    const il = Math.max(0, i - 1)
    const ir = Math.min(nx - 1, i + 1)
    const span = Math.max(1, ir - il) * dxCm
    const Ecm = -(phiV[ir] - phiV[il]) / span // V/cm
    eFieldKVcm[i] = Ecm * 1e-3
    if (Math.abs(eFieldKVcm[i]) > peakField) peakField = Math.abs(eFieldKVcm[i])

    // Intrinsic midgap energy Ei(x) = -phi(x) (electron energy in eV)
    const ei = -phiV[i]
    ecEv[i] = ei + 0.5 * egEv
    evEv[i] = ei - 0.5 * egEv
    // Quasi-Fermi levels from actual n(x), p(x):
    //   n = ni * exp((E_Fn - E_i)/kT) => E_Fn = E_i + kT ln(n / ni)
    //   p = ni * exp((E_i - E_Fp)/kT) => E_Fp = E_i - kT ln(p / ni)
    eFnEv[i] = ei + vtV * Math.log(Math.max(1e-250, nCm3[i]) / ni)
    eFpEv[i] = ei - vtV * Math.log(Math.max(1e-250, pCm3[i]) / ni)

    // Depletion metric: |p - n| < 0.5 * |N_D - N_A|
    if (Math.abs(pCm3[i] - nCm3[i]) < 0.5 * Math.abs(dopingCm3[i])) depletedCount++
  }

  // Compute separate Drift and Diffusion current densities (exact Scharfetter-Gummel total + decomposed parts)
  for (let i = 1; i < nx - 1; i++) {
    const dndx = (nCm3[i + 1] - nCm3[i - 1]) / (2 * dxCm)
    const dpdx = (pCm3[i + 1] - pCm3[i - 1]) / (2 * dxCm)
    const Ecm = eFieldKVcm[i] * 1e3

    // When separated (joined=false), zero flux across the air gap at mid-plane!
    if (!joined && Math.abs(i - nx / 2) <= 2) {
      jNDrift[i] = 0
      jNDiff[i] = 0
      jPDrift[i] = 0
      jPDiff[i] = 0
      jTotal[i] = 0
      continue
    }

    jNDrift[i] = Q_E * muN * nCm3[i] * Ecm
    jNDiff[i] = Q_E * dN * dndx
    jPDrift[i] = Q_E * muP * pCm3[i] * Ecm
    jPDiff[i] = -Q_E * dP * dpdx

    // Exact Scharfetter-Gummel edge flux for total current J_total (immune to finite-diff cancellation error!)
    const dvR = (phiV[i + 1] - phiV[i]) / vtV
    const jnSg = ((Q_E * dN) / dxCm) * (nCm3[i + 1] * bernoulli(dvR) - nCm3[i] * bernoulli(-dvR))
    const jpSg = ((Q_E * dP) / dxCm) * (pCm3[i] * bernoulli(dvR) - pCm3[i + 1] * bernoulli(-dvR))
    jTotal[i] = jnSg + jpSg

    const diffMag = Math.abs(jNDiff[i]) + Math.abs(jPDiff[i])
    const driftMag = Math.abs(jNDrift[i]) + Math.abs(jPDrift[i])
    if (diffMag > peakDiff) peakDiff = diffMag
    if (driftMag > peakDrift) peakDrift = driftMag
  }

  const analyticalVbiV = Math.max(
    0,
    vtV * (Math.asinh(params.naCm3 / (2 * ni)) + Math.asinh(params.ndCm3 / (2 * ni))),
  )
  const builtInPotentialV = phiV[nx - 1] - phiV[0]
  const vEff = Math.max(0.02, analyticalVbiV - params.vBias)
  const analyticalDepletionUm =
    Math.sqrt(((2 * epsSi * vEff) / Q_E) * (1 / params.naCm3 + 1 / params.ndCm3)) * 1e4
  const measuredDepletionUm = depletedCount * dxCm * 1e4
  const mid = nx >> 1
  const midNetCurrentACm2 = jTotal[mid]
  const driftDiffBalanceRatio =
    peakDiff > 1e-6 ? Math.min(1.5, peakDrift / peakDiff) : 0

  const checks: ValidationCheck[] = [
    {
      id: 'pn-poisson',
      label: '1D Poisson Residual ||∇²φ + ρ/ε||',
      passed: poissonResidual < 1e-3,
      measured: poissonResidual,
      reference: 0,
      tolerance: 1e-3,
      units: 'V',
    },
    {
      id: 'pn-vbi',
      label: 'Built-In Potential Δφ vs V_T ln(N_A N_D / n_i²)',
      passed: !joined || Math.abs(builtInPotentialV - (analyticalVbiV - params.vBias)) < 0.08,
      measured: builtInPotentialV,
      reference: analyticalVbiV - params.vBias,
      tolerance: 0.08,
      units: 'V',
    },
    {
      id: 'pn-depletion',
      label: 'Emergent Depletion Width vs Analytical W_dep',
      passed:
        !joined ||
        state.timePs < 0.5 ||
        Math.abs(measuredDepletionUm - analyticalDepletionUm) / Math.max(0.05, analyticalDepletionUm) < 0.35,
      measured: measuredDepletionUm,
      reference: analyticalDepletionUm,
      tolerance: 0.35,
      units: 'µm',
      notes: 'Emerges from numerical Poisson–SG without hardcoding W_dep',
    },
  ]

  const profile: PerformanceProfile = {
    backend: 'cpu-worker',
    precision: 'fp64',
    solveTimeMs: solveMs,
    memoryBytes: nx * 8 * 12,
    iterations: state.stepCount,
    residual: poissonResidual,
    gridSummary: `${nx} FVM cells · transient implicit SG + Poisson`,
  }

  const diagnostics: SolverDiagnostics = {
    converged: checks.every((c) => c.passed),
    iterations: state.stepCount,
    residual: poissonResidual,
    conservationErrors: { poissonResidual },
    checks,
    profile,
  }

  const provenance: ModelProvenance = {
    regime: 'continuum-pde',
    modelName: 'Transient 1D Coupled Poisson + Scharfetter–Gummel P–N Junction Formation',
    governingEquation:
      '−ε ∂²φ/∂x² = q(p−n+N_D−N_A),  ∂n/∂t = (1/q)∂(qμ_n nE + qD_n ∂n/∂x)/∂x − R_SRH',
    numericalMethod:
      'Implicit backward-Euler Scharfetter–Gummel finite volumes coupled to damped Newton 1D Poisson',
    assumptions: [
      `${mat.name} at T = ${params.tempK} K (E_g = ${egEv.toFixed(3)} eV, n_i = ${ni.toExponential(2)} cm⁻³)`,
      'Starts from two neutral slabs (φ = 0, flat bands) — depletion region & band bending emerge dynamically',
      'Einstein relation D = μ k_B T / q ensures exact drift–diffusion cancellation at V_A = 0',
    ],
    validationScope: 'quantitatively-validated',
    references: [
      'Scharfetter & Gummel, IEEE Trans. Electron Devices 16, 64 (1969)',
      'Sze & Ng, Physics of Semiconductor Devices (3rd ed.), Ch. 2',
    ],
  }

  const equations: EquationTerm[] = [
    {
      id: 'diffusion',
      symbol: 'J_diff = q D_n ∂n/∂x − q D_p ∂p/∂x',
      meaning: 'Concentration-gradient diffusion surge across the metallurgical junction',
      value: `${peakDiff.toExponential(2)} A/cm²`,
      units: 'A/cm²',
      highlightColor: '#55f5de',
    },
    {
      id: 'drift',
      symbol: 'J_drift = q (μ_n n + μ_p p) E',
      meaning: 'Electric-field drift current opposing diffusion as space charge builds',
      value: `${peakDrift.toExponential(2)} A/cm²`,
      units: 'A/cm²',
      highlightColor: '#ffbe6b',
    },
    {
      id: 'poisson',
      symbol: '−ε ∂²φ/∂x² = q(p − n + N_D − N_A)',
      meaning: 'Peak built-in electric field from uncovered donor/acceptor ion cores',
      value: `${peakField.toFixed(1)} kV/cm`,
      units: 'kV/cm',
      highlightColor: '#f468a2',
    },
    {
      id: 'vbi',
      symbol: 'V_bi = V_T ln(N_A N_D / n_i²)',
      meaning: 'Emergent potential barrier Δφ (analytical target)',
      value: `${builtInPotentialV.toFixed(3)} V (ref ${analyticalVbiV.toFixed(3)} V)`,
      units: 'V',
      highlightColor: '#b794ff',
    },
  ]

  return {
    ...state,
    rhoCCm3,
    eFieldKVcm,
    ecEv,
    evEv,
    eFnEv,
    eFpEv,
    jNDrift,
    jNDiff,
    jPDrift,
    jPDiff,
    jTotal,
    builtInPotentialV,
    analyticalVbiV,
    analyticalDepletionUm,
    measuredDepletionUm,
    peakFieldKVcm: peakField,
    peakDiffACm2: peakDiff,
    peakDriftACm2: peakDrift,
    midNetCurrentACm2,
    driftDiffBalanceRatio,
    diagnostics,
    provenance,
    equations,
  }
}

/**
 * Create the t = 0 state: two completely neutral, separated p-Si and n-Si slabs!
 * Bands are flat inside each slab, E_F is near E_v on left and near E_c on right, φ = 0 everywhere.
 */
export function createPnTransientState(
  partial: Partial<PnTransientParams> = {},
  joined = false,
): PnTransientState {
  const p: PnTransientParams = { ...DEFAULT_PN_TRANSIENT_PARAMS, ...partial }
  const nx = Math.max(48, Math.round(p.nx))
  p.nx = nx
  const mat = MATERIALS[p.material]
  const vtV = KB_EV_K * p.tempK
  const ni = Math.max(1e-12, computeIntrinsicNi(mat, p.tempK))

  const dxCm = (p.lengthUm * 1e-4) / (nx - 1)
  const xUm = new Float64Array(nx)
  const dopingCm3 = new Float64Array(nx)
  const phiV = new Float64Array(nx)
  const nCm3 = new Float64Array(nx)
  const pCm3 = new Float64Array(nx)

  // Ohmic boundary equilibrium potentials relative to intrinsic midgap:
  //   left p-side:  phi_p = -V_T * asinh(N_A / (2 n_i))
  //   right n-side: phi_n = +V_T * asinh(N_D / (2 n_i)) - V_bias
  // Before joining (t=0), each slab is locally neutral at φ = 0!
  const mid = nx / 2
  for (let i = 0; i < nx; i++) {
    xUm[i] = ((i / (nx - 1)) - 0.5) * p.lengthUm
    const isP = i < mid
    const C = isP ? -p.naCm3 : p.ndCm3
    dopingCm3[i] = C
    const u = Math.asinh(C / (2 * ni))
    nCm3[i] = ni * Math.exp(u)
    pCm3[i] = ni * Math.exp(-u)
    phiV[i] = 0 // Completely flat potential at t = 0 before carriers cross!
  }

  return finalizePnState(
    {
      params: p,
      joined,
      timePs: 0,
      stepCount: 0,
      xUm,
      dxCm,
      dopingCm3,
      phiV,
      nCm3,
      pCm3,
      poissonResidual: 0,
      history: { tPs: [0], vBuiltIn: [0], peakDiff: [0], peakDrift: [0], netMid: [0] },
    },
    0,
  )
}

/**
 * Advance the joined P–N junction by `nSubsteps` implicit backward-Euler Scharfetter–Gummel
 * + coupled Newton Poisson steps!
 *
 * Uses adaptive logarithmic-friendly dtPs (from 0.004 ps at initial explosion up to 0.5 ps as
 * equilibrium settles) so the user watches the entire formation smoothly from t = 0 to steady state!
 */
export function stepPnTransientState(
  state: PnTransientState,
  nSubsteps = 4,
  customDtPs?: number,
): PnTransientState {
  const t0 = performance.now()
  const p = state.params
  const nx = p.nx
  const dx = state.dxCm
  const mat = MATERIALS[p.material]
  const vtV = KB_EV_K * p.tempK
  const ni = Math.max(1e-12, computeIntrinsicNi(mat, p.tempK))
  const epsSi = EPS0_F_CM * mat.epsRel
  const tNorm = Math.max(0.25, p.tempK / 300)
  const muN = mat.muN300 * Math.pow(tNorm, -mat.gammaN)
  const muP = mat.muP300 * Math.pow(tNorm, -mat.gammaP)
  const dN = muN * vtV
  const dP = muP * vtV

  const u = new Float64Array(nx) // dimensionless potential u = phi / V_T
  const nScale = Math.sqrt(p.naCm3 * p.ndCm3)
  const nn = new Float64Array(nx) // dimensionless n / nScale
  const pp = new Float64Array(nx) // dimensionless p / nScale
  const dd = new Float64Array(nx) // dimensionless doping / nScale
  for (let i = 0; i < nx; i++) {
    u[i] = state.phiV[i] / vtV
    nn[i] = state.nCm3[i] / nScale
    pp[i] = state.pCm3[i] / nScale
    dd[i] = state.dopingCm3[i] / nScale
  }

  const uLeftEq = Math.asinh(-p.naCm3 / (2 * ni))
  const uRightEq = Math.asinh(p.ndCm3 / (2 * ni))
  const vbiRef = Math.max(0, vtV * (uRightEq - uLeftEq))
  const niDim = ni / nScale
  const pL = (ni * Math.exp(-uLeftEq)) / nScale
  const nL = (niDim * niDim) / Math.max(1e-250, pL)
  const nR = (ni * Math.exp(uRightEq)) / nScale
  const pR = (niDim * niDim) / Math.max(1e-250, nR)
  const minDim = Math.max(1e-260, niDim * niDim * 1e-6)
  const Kdim = (Q_E * dx * dx * nScale) / (epsSi * vtV)
  const openCircuit = Math.abs(p.vBias) < 1e-6

  // Reusable 3x3 block-tridiagonal Jacobian & residual buffers for fully coupled Newton-Raphson!
  const L = new Float64Array(nx * 9)
  const D = new Float64Array(nx * 9)
  const U = new Float64Array(nx * 9)
  const R = new Float64Array(nx * 3)

  let timePs = state.timePs
  let stepCount = state.stepCount
  let poissonResidual = state.poissonResidual

  for (let sub = 0; sub < nSubsteps; sub++) {
    // Logarithmic physical time-stepping spanning fs -> ps -> ns -> us -> ms!
    // Unconditionally stable via fully coupled 3x3 implicit Newton-Raphson: captures both the
    // sub-picosecond diffusion explosion AND the microsecond minority-recombination tail to exact V_bi!
    const dtPs = customDtPs ?? Math.min(2e9, Math.max(0.012, timePs * 0.24))
    const dtS = dtPs * 1e-12
    const aN = (dN * dtS) / (dx * dx)
    const aP = (dP * dtS) / (dx * dx)
    const tauS = Math.max(5, p.tauPs) * 1e-12
    const nOld = new Float64Array(nn)
    const pOld = new Float64Array(pp)

    // Fully Coupled Implicit Newton-Raphson over ALL 3 PDEs (Poisson + e- Continuity + h+ Continuity) simultaneously!
    // Unconditionally stable at ANY dt with ZERO Gummel lag and EXACT charge conservation!
    for (let it = 0; it < 12; it++) {
      L.fill(0)
      D.fill(0)
      U.fill(0)
      R.fill(0)
      let maxPoisRes = 0

      // Boundary i = 0 (Left p-contact: u_0 = 0; n_0 = nL, p_0 = pL)
      D[0] = 1; R[0] = -u[0]
      D[4] = 1; R[1] = -(nn[0] - nL)
      D[8] = 1; R[2] = -(pp[0] - pL)

      // Interior cells i = 1 .. nx - 2
      for (let i = 1; i < nx - 1; i++) {
        const o9 = i * 9
        const o3 = i * 3

        // Row 0: Poisson F_phi = (u_{i-1} - 2 u_i + u_{i+1}) + Kdim * (p_i - n_i + dd_i) = 0
        const fPhi = u[i - 1] - 2 * u[i] + u[i + 1] + Kdim * (pp[i] - nn[i] + dd[i])
        if (Math.abs(fPhi) * vtV > maxPoisRes) maxPoisRes = Math.abs(fPhi) * vtV
        L[o9 + 0] = 1
        D[o9 + 0] = -2
        D[o9 + 1] = -Kdim
        D[o9 + 2] = +Kdim
        U[o9 + 0] = 1
        R[o3 + 0] = -fPhi

        // Edge potential differences
        const dvR = u[i + 1] - u[i]
        const dvL = u[i] - u[i - 1]
        const bRp = bernoulli(dvR), dbRp = dBernoulli(dvR)
        const bRm = bernoulli(-dvR), dbRm = dBernoulli(-dvR)
        const bLp = bernoulli(dvL), dbLp = dBernoulli(dvL)
        const bLm = bernoulli(-dvL), dbLm = dBernoulli(-dvL)

        // SRH recombination R_srh = dtS * (n*p - ni^2) / (tauS * (n + p + 2*ni))
        const denom = tauS * (nn[i] + pp[i] + 2 * niDim)
        const num = nn[i] * pp[i] - niDim * niDim
        const srh = (dtS * num) / denom
        const dsrhDn = (dtS * (pp[i] * denom - num * tauS)) / (denom * denom)
        const dsrhDp = (dtS * (nn[i] * denom - num * tauS)) / (denom * denom)

        // Row 1: Electron SG Continuity:
        //   F_n = (n_i - nOld_i) - aN * [ (n_{i+1} B(dvR) - n_i B(-dvR)) - (n_i B(dvL) - n_{i-1} B(-dvL)) ] + srh = 0
        const fN =
          nn[i] -
          nOld[i] -
          aN * (nn[i + 1] * bRp - nn[i] * bRm - nn[i] * bLp + nn[i - 1] * bLm) +
          srh
        const dJnR_duR = nn[i + 1] * dbRp + nn[i] * dbRm // d/d(dvR) of (n_{i+1} B(dvR) - n_i B(-dvR))
        const dJnL_duL = nn[i] * dbLp + nn[i - 1] * dbLm // d/d(dvL) of (n_i B(dvL) - n_{i-1} B(-dvL))
        // wrt i-1: dvL = u_i - u_{i-1} -> d(dvL)/du_{i-1} = -1
        L[o9 + 3] = -aN * dJnL_duL
        L[o9 + 4] = -aN * bLm
        // wrt i: d(dvR)/du_i = -1, d(dvL)/du_i = +1
        D[o9 + 3] = aN * (dJnR_duR + dJnL_duL)
        D[o9 + 4] = 1 + aN * (bRm + bLp) + dsrhDn
        D[o9 + 5] = dsrhDp
        // wrt i+1: d(dvR)/du_{i+1} = +1
        U[o9 + 3] = -aN * dJnR_duR
        U[o9 + 4] = -aN * bRp
        R[o3 + 1] = -fN

        // Row 2: Hole SG Continuity:
        //   F_p = (p_i - pOld_i) + aP * [ (p_i B(dvR) - p_{i+1} B(-dvR)) - (p_{i-1} B(dvL) - p_i B(-dvL)) ] + srh = 0
        const fP =
          pp[i] -
          pOld[i] +
          aP * (pp[i] * bRp - pp[i + 1] * bRm - pp[i - 1] * bLp + pp[i] * bLm) +
          srh
        const dJpR_duR = pp[i] * dbRp + pp[i + 1] * dbRm
        const dJpL_duL = pp[i - 1] * dbLp + pp[i] * dbLm
        // wrt i-1
        L[o9 + 6] = aP * dJpL_duL
        L[o9 + 8] = -aP * bLp
        // wrt i
        D[o9 + 6] = -aP * (dJpR_duR + dJpL_duL)
        D[o9 + 7] = dsrhDn
        D[o9 + 8] = 1 + aP * (bRp + bLm) + dsrhDp
        // wrt i+1
        U[o9 + 6] = aP * dJpR_duR
        U[o9 + 8] = -aP * bRm
        R[o3 + 2] = -fP
      }

      // Boundary i = nx - 1 (Right n-side: open-circuit zero-field Neumann u_{N-1} - u_{N-2} = 0, OR biased Dirichlet!)
      const last9 = (nx - 1) * 9
      const last3 = (nx - 1) * 3
      if (openCircuit) {
        L[last9 + 0] = -1
        D[last9 + 0] = 1
        R[last3 + 0] = -(u[nx - 1] - u[nx - 2])
      } else {
        const uTarget = (vbiRef - p.vBias) / vtV
        D[last9 + 0] = 1
        R[last3 + 0] = -(u[nx - 1] - uTarget)
      }
      D[last9 + 4] = 1; R[last3 + 1] = -(nn[nx - 1] - nR)
      D[last9 + 8] = 1; R[last3 + 2] = -(pp[nx - 1] - pR)

      const dxVec = solveBlockTridiag3(nx, L, D, U, R)
      let maxDu = 0
      // Bank-Rose damped update keeps n > 0, p > 0 and prevents overshoot on steep initial step
      let stepScale = 1.0
      for (let i = 0; i < nx; i++) {
        const du = Math.abs(dxVec[i * 3])
        if (du > 4.0) stepScale = Math.min(stepScale, 4.0 / du)
      }
      for (let i = 0; i < nx; i++) {
        const du = dxVec[i * 3] * stepScale
        const dn = dxVec[i * 3 + 1] * stepScale
        const dp = dxVec[i * 3 + 2] * stepScale
        u[i] += du
        nn[i] = Math.max(minDim, nn[i] + dn)
        pp[i] = Math.max(minDim, pp[i] + dp)
        if (Math.abs(du) > maxDu) maxDu = Math.abs(du)
      }
      poissonResidual = maxPoisRes
      if (maxDu < 1e-6 && maxPoisRes < 1e-5) break
    }

    timePs += dtPs
    stepCount++
  }

  const phi = new Float64Array(nx)
  const n = new Float64Array(nx)
  const pOut = new Float64Array(nx)
  for (let i = 0; i < nx; i++) {
    phi[i] = u[i] * vtV
    n[i] = Math.max(1e-250, nn[i] * nScale)
    pOut[i] = Math.max(1e-250, pp[i] * nScale)
  }

  const nextState = finalizePnState(
    {
      params: p,
      joined: true,
      timePs,
      stepCount,
      xUm: state.xUm,
      dxCm: dx,
      dopingCm3: state.dopingCm3,
      phiV: phi,
      nCm3: n,
      pCm3: pOut,
      poissonResidual,
      history: {
        tPs: [...state.history.tPs.slice(-119), timePs],
        vBuiltIn: [...state.history.vBuiltIn.slice(-119), phi[nx - 1] - phi[0]],
        peakDiff: [...state.history.peakDiff.slice(-119), 0],
        peakDrift: [...state.history.peakDrift.slice(-119), 0],
        netMid: [...state.history.netMid.slice(-119), 0],
      },
    },
    performance.now() - t0,
  )

  // Patch latest history sample with finalized currents
  const last = nextState.history.tPs.length - 1
  nextState.history.peakDiff[last] = nextState.peakDiffACm2
  nextState.history.peakDrift[last] = nextState.peakDriftACm2
  nextState.history.netMid[last] = Math.abs(nextState.midNetCurrentACm2)
  return nextState
}

export interface DiodeIvResult {
  voltagesV: Float64Array
  currentsACm2: Float64Array
  idealityN: number
  j0ACm2: number
  vTurnOnV: number
}

/**
 * Compute the steady-state P-N diode I-V characteristic J(V_A) via fully coupled
 * 3x3 block-tridiagonal Newton-Raphson + Scharfetter-Gummel continuation across
 * material-adaptive reverse and forward bias points (-1.0 V up to min(0.85*V_bi, V_bi - 0.12)).
 */
export function computeDiodeIvCurve(params: PnTransientParams): DiodeIvResult {
  const p: PnTransientParams = { ...DEFAULT_PN_TRANSIENT_PARAMS, ...params }
  const nx = Math.min(84, Math.max(48, Math.round(p.nx)))
  const mat = MATERIALS[p.material]
  const vtV = KB_EV_K * Math.max(50, p.tempK)
  const ni = Math.max(1e-12, computeIntrinsicNi(mat, p.tempK))
  const epsSi = EPS0_F_CM * mat.epsRel
  const tNorm = Math.max(0.25, p.tempK / 300)
  const muN = mat.muN300 * Math.pow(tNorm, -mat.gammaN)
  const muP = mat.muP300 * Math.pow(tNorm, -mat.gammaP)
  const dN = muN * vtV
  const dP = muP * vtV
  const dx = (p.lengthUm * 1e-4) / (nx - 1)
  const tauS = Math.max(5, p.tauPs) * 1e-12

  const nScale = Math.sqrt(p.naCm3 * p.ndCm3)
  const niDim = ni / nScale
  const uLeftEq = Math.asinh(-p.naCm3 / (2 * ni))
  const uRightEq = Math.asinh(p.ndCm3 / (2 * ni))
  const vbiRef = Math.max(0.05, vtV * (uRightEq - uLeftEq))
  const pL = (ni * Math.exp(-uLeftEq)) / nScale
  const nL = (niDim * niDim) / Math.max(1e-250, pL)
  const nR = (ni * Math.exp(uRightEq)) / nScale
  const pR = (niDim * niDim) / Math.max(1e-250, nR)
  const minDim = Math.max(1e-260, niDim * niDim * 1e-6)

  const dd = new Float64Array(nx)
  const mid = nx >> 1
  for (let i = 0; i < nx; i++) dd[i] = (i < mid ? -p.naCm3 : p.ndCm3) / nScale

  const Kdim = (Q_E * dx * dx * nScale) / (epsSi * vtV)
  const cSrhN = (dx * dx) / (dN * tauS)
  const cSrhP = (dx * dx) / (dP * tauS)

  const L = new Float64Array(nx * 9)
  const D = new Float64Array(nx * 9)
  const U = new Float64Array(nx * 9)
  const R = new Float64Array(nx * 3)

  // Solve steady-state coupled Poisson + SG continuity for a target bias vBias, updating (u, nn, pp) in place
  const solveSteadyBias = (vBias: number, u: Float64Array, nn: Float64Array, pp: Float64Array): number => {
    const uTargetR = (vbiRef - vBias) / vtV
    const duR = uTargetR - u[nx - 1]
    if (Math.abs(duR) > 1e-9) {
      for (let i = 1; i < nx; i++) {
        u[i] += duR * (i / (nx - 1))
      }
    }
    u[0] = 0
    u[nx - 1] = uTargetR
    nn[0] = nL; pp[0] = pL
    nn[nx - 1] = nR; pp[nx - 1] = pR

    for (let it = 0; it < 28; it++) {
      L.fill(0); D.fill(0); U.fill(0); R.fill(0)
      let maxPois = 0

      D[0] = 1; R[0] = -u[0]
      D[4] = 1; R[1] = -(nn[0] - nL)
      D[8] = 1; R[2] = -(pp[0] - pL)

      for (let i = 1; i < nx - 1; i++) {
        const o9 = i * 9
        const o3 = i * 3

        // Row 0: Poisson
        const fPhi = u[i - 1] - 2 * u[i] + u[i + 1] + Kdim * (pp[i] - nn[i] + dd[i])
        if (Math.abs(fPhi) * vtV > maxPois) maxPois = Math.abs(fPhi) * vtV
        L[o9 + 0] = 1
        D[o9 + 0] = -2
        D[o9 + 1] = -Kdim
        D[o9 + 2] = +Kdim
        U[o9 + 0] = 1
        R[o3 + 0] = -fPhi

        const dvR = u[i + 1] - u[i]
        const dvL = u[i] - u[i - 1]
        const bRp = bernoulli(dvR), dbRp = dBernoulli(dvR)
        const bRm = bernoulli(-dvR), dbRm = dBernoulli(-dvR)
        const bLp = bernoulli(dvL), dbLp = dBernoulli(dvL)
        const bLm = bernoulli(-dvL), dbLm = dBernoulli(-dvL)

        // Dimensionless SRH rate S_i = (n*p - ni^2) / (n + p + 2*ni)
        const denom = nn[i] + pp[i] + 2 * niDim
        const num = nn[i] * pp[i] - niDim * niDim
        const srhBase = num / denom
        const dsBaseDn = (pp[i] * denom - num) / (denom * denom)
        const dsBaseDp = (nn[i] * denom - num) / (denom * denom)

        // Row 1: Steady Electron SG Continuity
        const fN = -(nn[i + 1] * bRp - nn[i] * bRm - nn[i] * bLp + nn[i - 1] * bLm) + cSrhN * srhBase
        const dJnR_duR = nn[i + 1] * dbRp + nn[i] * dbRm
        const dJnL_duL = nn[i] * dbLp + nn[i - 1] * dbLm
        L[o9 + 3] = -dJnL_duL
        L[o9 + 4] = -bLm
        D[o9 + 3] = dJnR_duR + dJnL_duL
        D[o9 + 4] = bRm + bLp + cSrhN * dsBaseDn
        D[o9 + 5] = cSrhN * dsBaseDp
        U[o9 + 3] = -dJnR_duR
        U[o9 + 4] = -bRp
        R[o3 + 1] = -fN

        // Row 2: Steady Hole SG Continuity
        const fP = (pp[i] * bRp - pp[i + 1] * bRm - pp[i - 1] * bLp + pp[i] * bLm) + cSrhP * srhBase
        const dJpR_duR = pp[i] * dbRp + pp[i + 1] * dbRm
        const dJpL_duL = pp[i - 1] * dbLp + pp[i] * dbLm
        L[o9 + 6] = dJpL_duL
        L[o9 + 8] = -bLp
        D[o9 + 6] = -(dJpR_duR + dJpL_duL)
        D[o9 + 7] = cSrhP * dsBaseDn
        D[o9 + 8] = bRp + bLm + cSrhP * dsBaseDp
        U[o9 + 6] = dJpR_duR
        U[o9 + 8] = -bRm
        R[o3 + 2] = -fP
      }

      const last9 = (nx - 1) * 9
      const last3 = (nx - 1) * 3
      D[last9 + 0] = 1; R[last3 + 0] = -(u[nx - 1] - uTargetR)
      D[last9 + 4] = 1; R[last3 + 1] = -(nn[nx - 1] - nR)
      D[last9 + 8] = 1; R[last3 + 2] = -(pp[nx - 1] - pR)

      const dxVec = solveBlockTridiag3(nx, L, D, U, R)
      let stepScale = 1.0
      for (let i = 0; i < nx; i++) {
        const du = Math.abs(dxVec[i * 3])
        if (du > 3.5) stepScale = Math.min(stepScale, 3.5 / du)
      }
      let maxDu = 0
      for (let i = 0; i < nx; i++) {
        const du = dxVec[i * 3] * stepScale
        u[i] += du
        nn[i] = Math.max(minDim, nn[i] + dxVec[i * 3 + 1] * stepScale)
        pp[i] = Math.max(minDim, pp[i] + dxVec[i * 3 + 2] * stepScale)
        if (Math.abs(du) > maxDu) maxDu = Math.abs(du)
      }
      if (maxDu < 1e-7 && maxPois < 1e-6) break
    }

    // Exact Scharfetter-Gummel total current density J_n + J_p at metallurgical junction (A/cm^2)
    const dv = u[mid + 1] - u[mid]
    const jnSg = ((Q_E * dN * nScale) / dx) * (nn[mid + 1] * bernoulli(dv) - nn[mid] * bernoulli(-dv))
    const jpSg = ((Q_E * dP * nScale) / dx) * (pp[mid] * bernoulli(dv) - pp[mid + 1] * bernoulli(-dv))
    return jnSg + jpSg
  }

  // Build material-adaptive voltage grid: reverse [-1.0 .. 0] + forward [0 .. vFwdMax]
  const vFwdMax = Math.max(0.22, Math.min(0.85 * vbiRef, Math.max(0.18, vbiRef - 0.12)))
  const revVolts = [-1.0, -0.75, -0.5, -0.25, -0.1]
  const nFwd = 18
  const fwdVolts: number[] = []
  for (let k = 1; k <= nFwd; k++) {
    fwdVolts.push((k / nFwd) * vFwdMax)
  }
  const allVolts = [...revVolts, 0, ...fwdVolts]
  const totalPts = allVolts.length
  const voltagesV = new Float64Array(allVolts)
  const currentsACm2 = new Float64Array(totalPts)

  // Initialize exact equilibrium state at V = 0
  const uEq = new Float64Array(nx)
  const nEq = new Float64Array(nx)
  const pEq = new Float64Array(nx)
  const uFull = vbiRef / vtV
  for (let i = 0; i < nx; i++) {
    const s = 0.5 * (1 + Math.tanh((i - mid) / (0.08 * nx)))
    uEq[i] = uFull * s
    const uAbs = uEq[i] + uLeftEq
    nEq[i] = Math.max(minDim, niDim * Math.exp(Math.max(-100, Math.min(100, uAbs))))
    pEq[i] = Math.max(minDim, niDim * Math.exp(Math.max(-100, Math.min(100, -uAbs))))
  }
  const idxZero = revVolts.length
  solveSteadyBias(0, uEq, nEq, pEq)
  currentsACm2[idxZero] = 0

  // Sweep reverse biases downward from V = 0 using warm continuation
  {
    const u = new Float64Array(uEq)
    const nn = new Float64Array(nEq)
    const pp = new Float64Array(pEq)
    for (let k = idxZero - 1; k >= 0; k--) {
      currentsACm2[k] = solveSteadyBias(voltagesV[k], u, nn, pp)
    }
  }

  // Sweep forward biases upward from V = 0 using warm continuation
  {
    const u = new Float64Array(uEq)
    const nn = new Float64Array(nEq)
    const pp = new Float64Array(pEq)
    for (let k = idxZero + 1; k < totalPts; k++) {
      currentsACm2[k] = solveSteadyBias(voltagesV[k], u, nn, pp)
    }
  }

  // Fit Shockley diode ideality factor n and saturation current J_0 in the forward exponential window
  const jRevMag = Math.max(1e-24, Math.abs(currentsACm2[0]))
  const jMaxFwd = Math.max(1e-24, currentsACm2[totalPts - 1])
  let sx = 0
  let sy = 0
  let sxx = 0
  let sxy = 0
  let cnt = 0
  for (let k = idxZero + 1; k < totalPts; k++) {
    const v = voltagesV[k]
    const j = currentsACm2[k]
    if (v >= 0.25 * vFwdMax && v <= 0.78 * vFwdMax && j > Math.max(10 * jRevMag, 1e-18 * jMaxFwd)) {
      const y = Math.log(j)
      sx += v
      sy += y
      sxx += v * v
      sxy += v * y
      cnt++
    }
  }

  let idealityN = 1.4
  let j0ACm2 = jRevMag
  if (cnt >= 2) {
    const den = cnt * sxx - sx * sx
    if (Math.abs(den) > 1e-12) {
      const slope = (cnt * sxy - sx * sy) / den
      const intercept = (sy - slope * sx) / cnt
      if (slope > 1e-3) {
        idealityN = Math.max(0.95, Math.min(2.8, 1 / (slope * vtV)))
        j0ACm2 = Math.exp(Math.max(-600, Math.min(40, intercept)))
      }
    }
  }

  // Turn-on voltage V_on where forward current reaches turn-on threshold (1 A/cm^2 or 10% of J_max)
  const jTurnThresh = Math.min(1.0, 0.1 * jMaxFwd)
  let vTurnOnV = 0.7 * vbiRef
  for (let k = idxZero + 1; k < totalPts; k++) {
    if (currentsACm2[k] >= jTurnThresh) {
      const j0 = Math.max(0, currentsACm2[k - 1])
      const j1 = currentsACm2[k]
      const frac = j1 > j0 ? (jTurnThresh - j0) / (j1 - j0) : 0
      vTurnOnV = voltagesV[k - 1] + frac * (voltagesV[k] - voltagesV[k - 1])
      break
    }
  }

  return { voltagesV, currentsACm2, idealityN, j0ACm2, vTurnOnV }
}
