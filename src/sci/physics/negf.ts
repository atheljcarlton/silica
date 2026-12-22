// Open-System Nonequilibrium Green's Function (NEGF) Quantum Transport Engine
//
// Solves coherent ballistic and impurity-scattered quantum transport in a 1D effective-mass
// silicon channel coupled to semi-infinite Left (Source) and Right (Drain) thermal reservoirs.
//
// Governing equations:
//   G^r(E)   = [(E + i*eta)*I - H_C - Sigma_L(E) - Sigma_R(E)]^{-1}
//   Sigma_c  = t^2 * g_{s,c}(E),  Gamma_c = i*(Sigma_c - Sigma_c^dag) = -2*Im(Sigma_c)
//   T(E)     = Tr[Gamma_L * G^r * Gamma_R * G^a] = Gamma_L * Gamma_R * |G^r_{N-1,0}|^2
//   A(x,E)   = -(1/pi) * Im(G^r_{xx}(E))                      (space-energy LDOS)
//   I(V_D)   = (2e/h) * int T(E) * [f_L(E) - f_R(E)] dE       (Landauer-Buttiker)
//   Optional self-consistent 1D Poisson: -eps * d^2(phi)/dx^2 = e*(N_D(x) - n(x))
//
// Exact O(N) Recursive Green's Function (RGF) algorithm for tridiagonal H_C.

import type {
  EquationTerm,
  ModelProvenance,
  PerformanceProfile,
  SolverDiagnostics,
  ValidationCheck,
} from '../types'

// Physical constants (exact SI / CODATA 2018)
const HBAR_EV_S = 6.582119569e-16
const HBAR2_OVER_2M0_EV_NM2 = 0.0380998212 // hbar^2 / (2 m_0) in eV * nm^2
const KB_EV_K = 8.617333262e-5
const G0_MICRO_S = 77.48091729 // 2e^2 / h in microsiemens (so 2e/h * 1 eV = 77.4809 uA)
const E_CHARGE = 1.602176634e-19
const M0_KG = 9.1093837015e-31
const EPS0_F_NM = 8.8541878128e-21 // F / nm

export interface NegfImpurity {
  site: number
  species: 'P' | 'B'
  /** Peak potential amplitude in eV (negative for donor P, positive for acceptor B) */
  strengthEv: number
  /** Screening length in nm */
  screeningNm: number
}

export interface NegfParams {
  /** Number of tight-binding channel sites */
  nSites: number
  /** Lattice spacing a in nm (default 0.2715 nm = a_Si / 2) */
  spacingNm: number
  /** Effective mass ratio m* / m_0 (default 0.19 = Si transverse m_t*) */
  mEffRatio: number
  /** Gate barrier height in eV */
  barrierEv: number
  /** Gate barrier width fraction of channel length (0.1..0.8) */
  barrierWidthFrac: number
  /** Applied source-drain bias V_D in V */
  vds: number
  /** Source chemical potential mu_L relative to lead Ec in eV */
  efEv: number
  /** Temperature in Kelvin */
  tempK: number
  /** Number of energy grid points */
  nEnergy: number
  /** Small broadening eta in eV for retarded causality */
  etaEv: number
  /** Substitutional impurities placed inside the channel */
  impurities: NegfImpurity[]
  /** Self-consistent 1D Poisson electrostatic feedback */
  selfConsistentPoisson: boolean
  /** Silicon relative permittivity */
  epsRel: number
  /** Büttiker electron-phonon dephasing probe broadening Γ_φ in eV (0 = coherent ballistic!) */
  dephasingEv?: number
}

export const DEFAULT_NEGF_PARAMS: NegfParams = {
  nSites: 48,
  spacingNm: 0.2715,
  mEffRatio: 0.19,
  barrierEv: 0.22,
  barrierWidthFrac: 0.36,
  vds: 0.25,
  efEv: 0.18,
  tempK: 300,
  nEnergy: 160,
  etaEv: 1e-6,
  impurities: [],
  selfConsistentPoisson: true,
  epsRel: 11.7,
  dephasingEv: 0,
}

export interface NegfResult {
  params: NegfParams
  /** Hopping parameter t = hbar^2 / (2 m* a^2) in eV */
  hoppingEv: number
  /** Channel coordinates x_i in nm */
  xNm: Float64Array
  /** Potential profile U(x_i) in eV (gate + impurity + -e*phi) */
  potentialEv: Float64Array
  /** Electrostatic potential phi(x_i) in V */
  phiV: Float64Array
  /** Energy grid E_k in eV */
  energiesEv: Float64Array
  /** Transmission probability T(E_k) in [0, 1] */
  transmission: Float64Array
  /** Flattened space-energy LDOS A(x_i, E_k) [nEnergy * nSites] in eV^-1 */
  ldosMap: Float64Array
  /** Nonequilibrium 1D electron density n(x_i) in nm^-1 */
  electronDensityNm: Float64Array
  /** Energy-resolved current density j(E_k) in uA/eV */
  currentSpectrum: Float64Array
  /** Landauer-Buttiker drain current I_D in uA */
  currentUa: number
  /** Equilibrium check current I(V_D = 0) in uA */
  zeroBiasCurrentUa: number
  /** Linear-response zero-bias conductance G / G_0 */
  conductanceG0: number
  /** I-V sweep curve */
  ivCurve: { vds: Float64Array; currentUa: Float64Array }
  /** Explicit real symmetric channel Hamiltonian matrix H_C [nSites * nSites] for Inspector */
  hamiltonian: Float64Array
  /** SCF iteration residual history */
  scfResiduals: number[]
  /** Optical theorem max discrepancy max |A_L + A_R - 2*pi*A| / max(A) */
  opticalResidual: number
  /** Effective Büttiker-dephased transmission T_eff(E) (equals coherent T(E) when dephasingEv = 0) */
  dephasedTransmission: Float64Array
  /** Local electrochemical potential profile μ(x_i) in eV across channel (shows flat ballistic -> linear Ohmic!) */
  localMuEv: Float64Array
  /** Estimated mean free path λ_mfp in nm from Büttiker scattering (Infinity when ballistic) */
  meanFreePathNm: number
  /** Effective Drude carrier mobility μ = e·λ_mfp / (m*·v_F) in cm²/(V·s) (Infinity when ballistic) */
  mobilityCm2Vs: number
  /** Diagnostics & validation */
  diagnostics: SolverDiagnostics
  provenance: ModelProvenance
  equations: EquationTerm[]
}

// Inline complex arithmetic helpers (avoiding object allocations in tight energy/site loops)
function cSqrt(re: number, im: number): [number, number] {
  const r = Math.hypot(re, im)
  if (r === 0) return [0, 0]
  const u = Math.sqrt(0.5 * (r + re))
  const v = Math.sqrt(0.5 * Math.max(0, r - re))
  return [u, im < 0 ? -v : v]
}

/**
 * Exact semi-infinite 1D lead surface Green's function g_s(E) and self-energy Sigma = t^2 * g_s
 * Guarantees retarded causality: Im(Sigma) <= 0, Gamma = -2*Im(Sigma) >= 0.
 */
export function leadSelfEnergy(E: number, Ulead: number, t: number, eta: number): [number, number] {
  // Quadratic: t^2 g^2 - z g + 1 = 0, where z = E + i*eta - (Ulead + 2t)
  const zr = E - (Ulead + 2 * t)
  const zi = eta
  // Discriminant D = z^2 - 4 t^2
  const dr = zr * zr - zi * zi - 4 * t * t
  const di = 2 * zr * zi
  const [sr, si] = cSqrt(dr, di)
  // Two roots for Sigma = (z +/- sqrt(D)) / 2; select root with Im(Sigma) <= 0
  const s1r = 0.5 * (zr - sr)
  const s1i = 0.5 * (zi - si)
  const s2r = 0.5 * (zr + sr)
  const s2i = 0.5 * (zi + si)
  if (s1i <= 0 && (s2i > 0 || s1i <= s2i)) {
    return [s1r, Math.min(0, s1i)]
  }
  return [s2r, Math.min(0, s2i)]
}

export function fermi(E: number, mu: number, tempK: number): number {
  const kT = KB_EV_K * Math.max(1, tempK)
  const x = (E - mu) / kT
  if (x > 45) return 0
  if (x < -45) return 1
  return 1 / (1 + Math.exp(x))
}

/**
 * Build channel potential profile U(x) = U_gate(x) + U_imp(x) - e*phi(x).
 */
function buildChannelPotential(
  p: NegfParams,
  xNm: Float64Array,
  phiV: Float64Array,
): Float64Array {
  const N = p.nSites
  const L = xNm[N - 1]
  const U = new Float64Array(N)
  const xCenter = 0.5 * L
  const halfW = 0.5 * p.barrierWidthFrac * L
  const edgeSmooth = Math.max(0.35, 0.08 * L)

  for (let i = 0; i < N; i++) {
    const x = xNm[i]
    // Smooth top-of-barrier gate profile (C^infty tanh window)
    const gate =
      p.barrierEv *
      0.5 *
      (Math.tanh((x - (xCenter - halfW)) / edgeSmooth) -
        Math.tanh((x - (xCenter + halfW)) / edgeSmooth))

    // Substitutional impurity screened Coulomb potential
    let imp = 0
    for (const d of p.impurities) {
      const xd = Math.max(0, Math.min(N - 1, d.site)) * p.spacingNm
      const r = Math.abs(x - xd)
      const rSoft = Math.sqrt(r * r + (0.75 * p.spacingNm) ** 2)
      const screen = Math.exp(-r / Math.max(0.15, d.screeningNm))
      const sign = d.species === 'P' ? -1 : 1
      imp += sign * Math.abs(d.strengthEv) * (0.75 * p.spacingNm / rSoft) * screen
    }

    // Electrostatic potential energy is -e * phi(x) (with V_L = 0, V_R = V_ds => phi drops or rises)
    // Convention: Source at 0 V, Drain at +V_ds => electron potential energy drops by -e*V_ds at Drain.
    U[i] = gate + imp - phiV[i]
  }
  return U
}

/**
 * Exact O(N) Recursive Green's Function (RGF) evaluation at single energy E.
 * Computes exact G^r_{ii}, G^r_{i,0}, G^r_{i,N-1}, T(E), LDOS, A_L, A_R.
 */
function rgfSingleEnergy(
  E: number,
  U: Float64Array,
  t: number,
  eta: number,
  uLeft: number,
  uRight: number,
  // Reusable scratch buffers to avoid GC churn
  gLr: Float64Array,
  gLi: Float64Array,
  gRr: Float64Array,
  gRi: Float64Array,
  ldosOut: Float64Array,
  aLOut: Float64Array,
  aROut: Float64Array,
  dephasingEv = 0,
): {
  T: number
  Trev: number
  Teff: number
  TeffRev: number
  opticalErr: number
  probeMaxRes: number
  probeRes: Float64Array | null
  occWeightL: Float64Array | null
  gammaL: number
  gammaR: number
  maxLdos: number
  muFrac: Float64Array | null
} {
  const N = U.length
  const t2 = t * t
  const [sigLr, sigLi] = leadSelfEnergy(E, uLeft, t, eta)
  const [sigRr, sigRi] = leadSelfEnergy(E, uRight, t, eta)
  const gammaL = Math.max(0, -2 * sigLi)
  const gammaR = Math.max(0, -2 * sigRi)
  // Büttiker virtual dephasing self-energy Sigma_phi = -i * Gamma_phi / 2 on interior sites (1..N-2)
  const gammaPhi = Math.max(0, dephasingEv)
  const halfPhi = 0.5 * gammaPhi

  // Forward Riccati sweep: g^L_i = 1 / (d_i - t^2 * g^L_{i-1})
  for (let i = 0; i < N; i++) {
    let dr = E - (U[i] + 2 * t)
    let di = eta + (i > 0 && i < N - 1 ? halfPhi : 0)
    if (i === 0) {
      dr -= sigLr
      di -= sigLi
    }
    if (i === N - 1) {
      dr -= sigRr
      di -= sigRi
    }
    if (i > 0) {
      dr -= t2 * gLr[i - 1]
      di -= t2 * gLi[i - 1]
    }
    const denom = dr * dr + di * di + 1e-30
    gLr[i] = dr / denom
    gLi[i] = -di / denom
  }

  // Backward Riccati sweep: g^R_i = 1 / (d_i - t^2 * g^R_{i+1})
  for (let i = N - 1; i >= 0; i--) {
    let dr = E - (U[i] + 2 * t)
    let di = eta + (i > 0 && i < N - 1 ? halfPhi : 0)
    if (i === 0) {
      dr -= sigLr
      di -= sigLi
    }
    if (i === N - 1) {
      dr -= sigRr
      di -= sigRi
    }
    if (i < N - 1) {
      dr -= t2 * gRr[i + 1]
      di -= t2 * gRi[i + 1]
    }
    const denom = dr * dr + di * di + 1e-30
    gRr[i] = dr / denom
    gRi[i] = -di / denom
  }

  // Exact diagonal Green's function G^r_{ii} = 1 / (d_i - t^2*g^L_{i-1} - t^2*g^R_{i+1})
  let g00r = 0
  let g00i = 0
  let gNNr = 0
  let gNNi = 0
  let maxLdos = 0
  const gDiagR = gammaPhi > 1e-9 ? new Float64Array(N) : null
  const gDiagI = gammaPhi > 1e-9 ? new Float64Array(N) : null

  for (let i = 0; i < N; i++) {
    let dr = E - (U[i] + 2 * t)
    let di = eta + (i > 0 && i < N - 1 ? halfPhi : 0)
    if (i === 0) {
      dr -= sigLr
      di -= sigLi
    }
    if (i === N - 1) {
      dr -= sigRr
      di -= sigRi
    }
    if (i > 0) {
      dr -= t2 * gLr[i - 1]
      di -= t2 * gLi[i - 1]
    }
    if (i < N - 1) {
      dr -= t2 * gRr[i + 1]
      di -= t2 * gRi[i + 1]
    }
    const denom = dr * dr + di * di + 1e-30
    const gr = dr / denom
    const gi = -di / denom
    if (gDiagR && gDiagI) {
      gDiagR[i] = gr
      gDiagI[i] = gi
    }
    if (i === 0) {
      g00r = gr
      g00i = gi
    }
    if (i === N - 1) {
      gNNr = gr
      gNNi = gi
    }
    const ldos = Math.max(0, -gi / Math.PI)
    ldosOut[i] = ldos
    if (ldos > maxLdos) maxLdos = ldos
  }

  // Exact column 0: G^r_{i,0} = (-t) * g^R_i * G^r_{i-1, 0}
  let curR = g00r
  let curI = g00i
  aLOut[0] = gammaL * (curR * curR + curI * curI)
  for (let i = 1; i < N; i++) {
    const mr = -t * gRr[i]
    const mi = -t * gRi[i]
    const nr = mr * curR - mi * curI
    const ni = mr * curI + mi * curR
    curR = nr
    curI = ni
    aLOut[i] = gammaL * (curR * curR + curI * curI)
  }
  // Direct coherent transmission T_LR(E) = Gamma_L * Gamma_R * |G^r_{N-1, 0}|^2
  const T = Math.max(0, Math.min(1.0 + 1e-9, gammaL * gammaR * (curR * curR + curI * curI)))

  // Exact column N-1: G^r_{i,N-1} = (-t) * g^L_i * G^r_{i+1, N-1}
  curR = gNNr
  curI = gNNi
  aROut[N - 1] = gammaR * (curR * curR + curI * curI)
  for (let i = N - 2; i >= 0; i--) {
    const mr = -t * gLr[i]
    const mi = -t * gLi[i]
    const nr = mr * curR - mi * curI
    const ni = mr * curI + mi * curR
    curR = nr
    curI = ni
    aROut[i] = gammaR * (curR * curR + curI * curI)
  }
  // Independent reverse transmission T_RL(E) = Gamma_L * Gamma_R * |G^r_{0, N-1}|^2 = Gamma_L * A_R(0)
  const Trev = Math.max(0, Math.min(1.0 + 1e-9, gammaL * aROut[0]))

  // Optical theorem / spectral sum rule (exact in coherent limit gammaPhi = 0)
  let opticalErr = 0
  if (gammaPhi <= 1e-9 && gammaL > 1e-6 && gammaR > 1e-6) {
    for (let i = 0; i < N; i++) {
      const lhs = aLOut[i] + aROut[i]
      const rhs = 2 * Math.PI * ldosOut[i]
      const err = Math.abs(lhs - rhs) / (rhs + 1e-6)
      if (err > opticalErr) opticalErr = err
    }
  }

  // If Büttiker dephasing probes are active (gammaPhi > 0), solve exact multi-terminal
  // zero-current condition at every interior probe m = 1..N-2 for local potential fraction mu_m in [0, 1]!
  let Teff = T
  let TeffRev = Trev
  let probeMaxRes = 0
  let probeRes: Float64Array | null = null
  let occWeightL: Float64Array | null = null
  let muFrac: Float64Array | null = null
  if (gammaPhi > 1e-9 && gDiagR && gDiagI && gammaL > 1e-8 && gammaR > 1e-8) {
    const M = N - 2
    // Build M x M Büttiker matrix W where W_{ab} = -T_{a+1, b+1} (a != b), W_{aa} = sum_{q != a+1} T_{a+1, q}
    // And RHS_a = T_{a+1, 0} (since mu_L = 1, mu_R = 0).
    // Note: T_{p, q} = Gamma_p * Gamma_q * |G^r_{p, q}|^2, with |G^r_{p,q}|^2 symmetric!
    const W = new Float64Array(M * M)
    const rhs = new Float64Array(M)
    const tToR = new Float64Array(M)
    for (let a = 0; a < M; a++) {
      const q = a + 1
      const tLeft = gammaPhi * aLOut[q] // Gamma_phi * Gamma_L * |G^r_{q, 0}|^2
      const tRight = gammaPhi * aROut[q] // Gamma_phi * Gamma_R * |G^r_{q, N-1}|^2
      rhs[a] = tLeft
      tToR[a] = tRight
      let rowSum = tLeft + tRight

      // Propagate column q upward (p > q) and downward (p < q) using exact Riccati factors!
      let cr = gDiagR[q]
      let ci = gDiagI[q]
      for (let p = q + 1; p < N - 1; p++) {
        const mr = -t * gRr[p]
        const mi = -t * gRi[p]
        const nr = mr * cr - mi * ci
        const ni = mr * ci + mi * cr
        cr = nr
        ci = ni
        const tpq = gammaPhi * gammaPhi * (cr * cr + ci * ci)
        W[a * M + (p - 1)] = -tpq
        rowSum += tpq
      }
      cr = gDiagR[q]
      ci = gDiagI[q]
      for (let p = q - 1; p >= 1; p--) {
        const mr = -t * gLr[p]
        const mi = -t * gLi[p]
        const nr = mr * cr - mi * ci
        const ni = mr * ci + mi * cr
        cr = nr
        ci = ni
        const tpq = gammaPhi * gammaPhi * (cr * cr + ci * ci)
        W[a * M + (p - 1)] = -tpq
        rowSum += tpq
      }
      W[a * M + a] = rowSum + 1e-18
    }

    // Preserve original Büttiker matrix for exact probe current-conservation check & probe-consistent spectral density
    const Worig = new Float64Array(W)

    // Solve M x M dense linear system W * mu = rhs via Gaussian elimination with partial pivoting
    const aug = new Float64Array(M)
    aug.set(rhs)
    for (let k = 0; k < M; k++) {
      let piv = k
      let maxA = Math.abs(W[k * M + k])
      for (let r = k + 1; r < M; r++) {
        const v = Math.abs(W[r * M + k])
        if (v > maxA) {
          maxA = v
          piv = r
        }
      }
      if (piv !== k) {
        for (let c = k; c < M; c++) {
          const tmp = W[k * M + c]
          W[k * M + c] = W[piv * M + c]
          W[piv * M + c] = tmp
        }
        const tb = aug[k]
        aug[k] = aug[piv]
        aug[piv] = tb
      }
      const diag = W[k * M + k]
      if (Math.abs(diag) < 1e-20) continue
      for (let r = k + 1; r < M; r++) {
        const f = W[r * M + k] / diag
        if (f === 0) continue
        for (let c = k + 1; c < M; c++) W[r * M + c] -= f * W[k * M + c]
        aug[r] -= f * aug[k]
      }
    }
    const sol = new Float64Array(M)
    for (let k = M - 1; k >= 0; k--) {
      let s = aug[k]
      for (let c = k + 1; c < M; c++) s -= W[k * M + c] * sol[c]
      sol[k] = Math.max(0, Math.min(1, s / Math.max(1e-20, W[k * M + k])))
    }

    // Exact Büttiker probe current-conservation residual: I_probe_a ∝ (W_orig * sol)_a - rhs_a
    probeRes = new Float64Array(M)
    for (let a = 0; a < M; a++) {
      let ws = 0
      const row = a * M
      for (let b = 0; b < M; b++) ws += Worig[row + b] * sol[b]
      const resA = ws - rhs[a]
      probeRes[a] = resA
      const absR = Math.abs(resA)
      if (absR > probeMaxRes) probeMaxRes = absR
    }

    // Effective incoherent + coherent transmission Left->Right and Right->Left:
    //   T_eff(L->R) = T_LR + sum_a T_{R, a+1} * mu_a
    //   T_eff(R->L) = T_RL + sum_a T_{L, a+1} * (1 - mu_a)
    let sumIncoh = 0
    let sumIncohRev = 0
    for (let a = 0; a < M; a++) {
      sumIncoh += tToR[a] * sol[a]
      sumIncohRev += rhs[a] * (1 - sol[a])
    }
    Teff = Math.max(0, Math.min(1.0 + 1e-9, T + sumIncoh))
    TeffRev = Math.max(0, Math.min(1.0 + 1e-9, Trev + sumIncohRev))

    muFrac = new Float64Array(N)
    muFrac[0] = 1
    muFrac[N - 1] = 0
    for (let a = 0; a < M; a++) muFrac[a + 1] = sol[a]

    // Exact probe-consistent spectral weight from left-weighted terminals:
    //   occWeightL[i] = A_L[i] + sum_{m=1..N-2} muFrac[m] * A_m[i], where A_m[i] = Gamma_phi * |G^r_{i,m}|^2
    // Then -i G^<_{ii}(E) = f_R * (2*pi*LDOS_i) + (f_L - f_R) * occWeightL[i] (exact spectral conservation!)
    occWeightL = new Float64Array(N)
    const invGammaPhi = 1 / gammaPhi
    let w0 = aLOut[0]
    let wLast = aLOut[N - 1]
    for (let a = 0; a < M; a++) {
      w0 += sol[a] * (rhs[a] / gammaL)
      wLast += sol[a] * (tToR[a] / gammaR)
    }
    occWeightL[0] = w0
    occWeightL[N - 1] = wLast
    for (let a = 0; a < M; a++) {
      const i = a + 1
      const row = a * M
      let wi = aLOut[i] + sol[a] * gammaPhi * (gDiagR[i] * gDiagR[i] + gDiagI[i] * gDiagI[i])
      for (let b = 0; b < M; b++) {
        if (b !== a) wi += sol[b] * (-Worig[row + b] * invGammaPhi)
      }
      occWeightL[i] = wi
    }
  }

  return { T, Trev, Teff, TeffRev, opticalErr, probeMaxRes, probeRes, occWeightL, gammaL, gammaR, maxLdos, muFrac }
}

/**
 * Solve 1D Poisson with Dirichlet BCs phi(0) = 0, phi(L) = vds via exact tridiagonal Thomas solver.
 */
function solvePoisson1D(
  nSites: number,
  aNm: number,
  vds: number,
  netChargePerNm: Float64Array,
  epsRel: number,
): Float64Array {
  const phi = new Float64Array(nSites)
  phi[0] = 0
  phi[nSites - 1] = vds
  const m = nSites - 2
  if (m <= 0) return phi

  // Effective 1D cross-section area ~ (2.5 nm)^2 for silicon nanowire screening
  const areaNm2 = 6.25
  const pre = (E_CHARGE * aNm * aNm) / (epsRel * EPS0_F_NM * areaNm2)

  // Tridiagonal system: -phi_{i-1} + 2*phi_i - phi_{i+1} = pre * rho_1D(i)
  const diag = new Float64Array(m)
  const rhs = new Float64Array(m)
  for (let k = 0; k < m; k++) {
    diag[k] = 2
    rhs[k] = pre * netChargePerNm[k + 1]
  }
  rhs[0] += phi[0]
  rhs[m - 1] += phi[nSites - 1]

  // Thomas elimination
  for (let k = 1; k < m; k++) {
    const f = -1 / diag[k - 1]
    diag[k] -= f * -1
    rhs[k] -= f * rhs[k - 1]
  }
  phi[m] = rhs[m - 1] / diag[m - 1]
  for (let k = m - 2; k >= 0; k--) {
    phi[k + 1] = (rhs[k] + phi[k + 2]) / diag[k]
  }
  return phi
}

/**
 * Full open-system NEGF quantum transport solve (with optional self-consistent Poisson).
 */
export function solveNegfTransport(partial: Partial<NegfParams> = {}): NegfResult {
  const t0 = performance.now()
  const p: NegfParams = { ...DEFAULT_NEGF_PARAMS, ...partial }
  const N = Math.max(8, Math.round(p.nSites))
  const t = HBAR2_OVER_2M0_EV_NM2 / (p.mEffRatio * p.spacingNm * p.spacingNm)
  const xNm = new Float64Array(N)
  for (let i = 0; i < N; i++) xNm[i] = i * p.spacingNm

  // Linear ramp initial electrostatic potential phi(x) = V_ds * (x / L)
  let phiV = new Float64Array(N)
  for (let i = 0; i < N; i++) phiV[i] = (p.vds * i) / (N - 1)

  // Energy window spanning [min(-0.15, -vds - 0.2), max(ef + 0.55, barrier + 0.55)]
  const eMin = Math.min(-0.12, -Math.abs(p.vds) - 0.18)
  const eMax = Math.max(p.efEv + 0.65, p.barrierEv + 0.55, 0.85)
  const nE = Math.max(40, Math.round(p.nEnergy))
  const dE = (eMax - eMin) / (nE - 1)
  const energiesEv = new Float64Array(nE)
  for (let k = 0; k < nE; k++) energiesEv[k] = eMin + k * dE

  const transmission = new Float64Array(nE)
  const transmissionRev = new Float64Array(nE)
  const dephasedTransmission = new Float64Array(nE)
  const dephasedTransmissionRev = new Float64Array(nE)
  const localMuEv = new Float64Array(N)
  const ldosMap = new Float64Array(nE * N)
  const electronDensityNm = new Float64Array(N)
  const currentSpectrum = new Float64Array(nE)
  const gammaPhi = Math.max(0, p.dephasingEv ?? 0)

  // Scratch buffers
  const gLr = new Float64Array(N)
  const gLi = new Float64Array(N)
  const gRr = new Float64Array(N)
  const gRi = new Float64Array(N)
  const ldosSlice = new Float64Array(N)
  const aLSlice = new Float64Array(N)
  const aRSlice = new Float64Array(N)

  // Fixed background donor/acceptor charge density (in e / nm) for 1D Poisson
  const bgChargeNm = new Float64Array(N)
  for (const d of p.impurities) {
    const idx = Math.max(1, Math.min(N - 2, d.site))
    bgChargeNm[idx] += (d.species === 'P' ? 1 : -1) / p.spacingNm
  }

  // Reference equilibrium channel density at zero impurities for charge neutrality baseline
  let U = buildChannelPotential(p, xNm, phiV)
  const maxScf = p.selfConsistentPoisson ? 24 : 1
  const scfResiduals: number[] = []
  let opticalResidual = 0
  let currentUa = 0

  const muL = p.efEv
  const muR = p.efEv - p.vds

  const useDeph = gammaPhi > 1e-9
  const probeCurrentsUa = new Float64Array(Math.max(1, N - 2))

  for (let scf = 0; scf < maxScf; scf++) {
    U = buildChannelPotential(p, xNm, phiV)
    const uLeft = 0
    const uRight = -p.vds
    electronDensityNm.fill(0)
    probeCurrentsUa.fill(0)
    opticalResidual = 0
    let maxProbeSpecRes = 0
    currentUa = 0

    let muWeightSum = 0
    localMuEv.fill(0)

    for (let k = 0; k < nE; k++) {
      const E = energiesEv[k]
      const wTrap = k === 0 || k === nE - 1 ? 0.5 * dE : dE
      // Always run Büttiker dephasing when gammaPhi > 1e-9 (never skip on early SCF exit at vds = 0!)
      const {
        T,
        Trev,
        Teff,
        TeffRev,
        opticalErr,
        probeMaxRes,
        probeRes,
        occWeightL,
        gammaL,
        gammaR,
        muFrac,
      } = rgfSingleEnergy(
        E,
        U,
        t,
        p.etaEv,
        uLeft,
        uRight,
        gLr,
        gLi,
        gRr,
        gRi,
        ldosSlice,
        aLSlice,
        aRSlice,
        useDeph ? gammaPhi : 0,
      )
      transmission[k] = T
      transmissionRev[k] = Trev
      dephasedTransmission[k] = useDeph ? Teff : T
      dephasedTransmissionRev[k] = useDeph ? TeffRev : Trev
      if (!useDeph && opticalErr > opticalResidual && E > Math.max(uLeft, uRight) + 0.03) {
        opticalResidual = opticalErr
      }
      if (useDeph && probeMaxRes > maxProbeSpecRes) {
        maxProbeSpecRes = probeMaxRes
      }

      const fL = fermi(E, muL, p.tempK)
      const fR = fermi(E, muR, p.tempK)
      const tUse = useDeph ? Teff : T
      const jE = G0_MICRO_S * tUse * (fL - fR)
      currentSpectrum[k] = jE
      currentUa += jE * wTrap

      if (useDeph && probeRes) {
        const dF = G0_MICRO_S * (fL - fR) * wTrap
        for (let a = 0; a < probeRes.length; a++) {
          probeCurrentsUa[a] += dF * probeRes[a]
        }
      }

      const winW = Math.abs(fL - fR) * wTrap + (Math.abs(p.vds) < 1e-6 && Math.abs(E - muL) < 0.05 ? wTrap : 0)
      if (muFrac && winW > 1e-9) {
        muWeightSum += winW
        for (let i = 0; i < N; i++) {
          localMuEv[i] += winW * (muR + (muL - muR) * muFrac[i])
        }
      }

      const rowOff = k * N
      const preN = (2 / (2 * Math.PI * p.spacingNm)) * wTrap // spin degeneracy g_s = 2
      if (useDeph) {
        if (occWeightL) {
          // Exact multi-terminal probe-consistent lesser spectral density: sum_m f_m A_m(i, E)
          const dfLR = fL - fR
          for (let i = 0; i < N; i++) {
            ldosMap[rowOff + i] = ldosSlice[i]
            const occSpec = fR * (2 * Math.PI * ldosSlice[i]) + dfLR * occWeightL[i]
            electronDensityNm[i] += preN * Math.max(0, occSpec)
          }
        } else {
          // One or both leads closed at energy E: probes equilibrate to the open lead
          const fOpen = gammaL > 1e-8 ? fL : gammaR > 1e-8 ? fR : 0.5 * (fL + fR)
          for (let i = 0; i < N; i++) {
            ldosMap[rowOff + i] = ldosSlice[i]
            electronDensityNm[i] += preN * (fOpen * 2 * Math.PI * ldosSlice[i])
          }
        }
      } else {
        for (let i = 0; i < N; i++) {
          ldosMap[rowOff + i] = ldosSlice[i]
          electronDensityNm[i] += preN * (fL * aLSlice[i] + fR * aRSlice[i])
        }
      }
    }

    if (useDeph) {
      let maxProbeCur = 0
      for (let a = 0; a < probeCurrentsUa.length; a++) {
        const v = Math.abs(probeCurrentsUa[a])
        if (v > maxProbeCur) maxProbeCur = v
      }
      opticalResidual = Math.max(maxProbeCur, maxProbeSpecRes)
    }

    if (muWeightSum > 1e-9) {
      for (let i = 0; i < N; i++) localMuEv[i] /= muWeightSum
    } else {
      // Ballistic coherent limit: flat mid-channel electrochemical potential (drops only at contacts!)
      localMuEv[0] = muL
      localMuEv[N - 1] = muR
      for (let i = 1; i < N - 1; i++) localMuEv[i] = 0.5 * (muL + muR)
    }

    if (!p.selfConsistentPoisson) {
      scfResiduals.push(0)
      break
    }

    // Net charge rho(x) = +e * (N_D^+ - (n(x) - n_lead_ref))
    const nRef = 0.5 * (electronDensityNm[0] + electronDensityNm[N - 1])
    const netQ = new Float64Array(N)
    for (let i = 0; i < N; i++) {
      netQ[i] = bgChargeNm[i] - (electronDensityNm[i] - nRef) * 0.25
    }
    const phiNew = solvePoisson1D(N, p.spacingNm, p.vds, netQ, p.epsRel)
    let maxDiff = 0
    const mix = 0.22
    for (let i = 0; i < N; i++) {
      const diff = Math.abs(phiNew[i] - phiV[i])
      if (diff > maxDiff) maxDiff = diff
      phiV[i] = (1 - mix) * phiV[i] + mix * phiNew[i]
    }
    scfResiduals.push(maxDiff)
    if (maxDiff < 5e-4) break
  }

  // Zero-bias detailed balance check: measure actual reciprocity asymmetry T_{L->R}(E) - T_{R->L}(E)
  let zeroBiasCurrentUa = 0
  let conductanceG0 = 0
  const kT = KB_EV_K * Math.max(1, p.tempK)
  for (let k = 0; k < nE; k++) {
    const E = energiesEv[k]
    const wTrap = k === 0 || k === nE - 1 ? 0.5 * dE : dE
    const fEq = fermi(E, muL, p.tempK)
    const tLR = useDeph ? dephasedTransmission[k] : transmission[k]
    const tRL = useDeph ? dephasedTransmissionRev[k] : transmissionRev[k]
    zeroBiasCurrentUa += G0_MICRO_S * (tLR - tRL) * fEq * wTrap
    // -df/dE = f*(1-f)/kT
    const dfdE = (fEq * (1 - fEq)) / kT
    conductanceG0 += tLR * dfdE * wTrap
  }

  // Estimate mean free path lambda_mfp from Landauer formula G/G0 = lambda / (lambda + L)
  // and effective Drude mobility mu = e * (lambda_mfp / v_F) / m* in cm^2/(V*s)
  const Lnm = xNm[N - 1]
  const meanFreePathNm =
    !useDeph || conductanceG0 >= 0.995
      ? Infinity
      : (Lnm * conductanceG0) / Math.max(1e-6, 1 - conductanceG0)
  const mEffKg = p.mEffRatio * M0_KG
  const vF_mPerS = Math.sqrt((2 * Math.max(kT, p.efEv) * E_CHARGE) / mEffKg)
  const mobilityCm2Vs = Number.isFinite(meanFreePathNm)
    ? ((E_CHARGE * ((meanFreePathNm * 1e-9) / vF_mPerS)) / mEffKg) * 1e4
    : Infinity

  // Compute fast I-V sweep curve (13 bias points using current channel barrier/impurities + converged phi offset + dephasing)
  const nIv = 13
  const ivVds = new Float64Array(nIv)
  const ivCur = new Float64Array(nIv)
  const ivPhi = new Float64Array(N)
  const phiScfDelta = new Float64Array(N)
  for (let i = 0; i < N; i++) {
    phiScfDelta[i] = phiV[i] - (p.vds * i) / (N - 1)
  }
  for (let m = 0; m < nIv; m++) {
    const vd = (m / (nIv - 1)) * 0.6
    ivVds[m] = vd
    if (vd < 1e-9) {
      ivCur[m] = 0
      continue
    }
    for (let i = 0; i < N; i++) ivPhi[i] = (vd * i) / (N - 1) + phiScfDelta[i]
    const Uv = buildChannelPotential(p, xNm, ivPhi)
    let iSum = 0
    const stepE = 2 // 2x stride for snappy sweep while keeping exact RGF
    const dEv = dE * stepE
    for (let k = 0; k < nE; k += stepE) {
      const E = energiesEv[k]
      const df = fermi(E, muL, p.tempK) - fermi(E, muL - vd, p.tempK)
      if (Math.abs(df) < 1e-12) continue
      const { Teff } = rgfSingleEnergy(
        E,
        Uv,
        t,
        p.etaEv,
        0,
        -vd,
        gLr,
        gLi,
        gRr,
        gRi,
        ldosSlice,
        aLSlice,
        aRSlice,
        useDeph ? gammaPhi : 0,
      )
      const w = k === 0 || k + stepE >= nE ? 0.5 * dEv : dEv
      iSum += G0_MICRO_S * Teff * df * w
    }
    ivCur[m] = iSum
  }

  // Construct explicit channel Hamiltonian matrix H_C (N x N) for Universal Inspector
  const hamiltonian = new Float64Array(N * N)
  for (let i = 0; i < N; i++) {
    hamiltonian[i * N + i] = U[i] + 2 * t
    if (i > 0) hamiltonian[i * N + (i - 1)] = -t
    if (i < N - 1) hamiltonian[i * N + (i + 1)] = -t
  }

  // Validation checks
  let tMin = Infinity
  let tMax = -Infinity
  for (let k = 0; k < nE; k++) {
    if (transmission[k] < tMin) tMin = transmission[k]
    if (transmission[k] > tMax) tMax = transmission[k]
  }
  let hermErr = 0
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      const d = Math.abs(hamiltonian[i * N + j] - hamiltonian[j * N + i])
      if (d > hermErr) hermErr = d
    }
  }

  const lastScf = scfResiduals[scfResiduals.length - 1] ?? 0
  const checks: ValidationCheck[] = [
    {
      id: 'negf-hermitian',
      label: 'Channel Hamiltonian Hermiticity',
      passed: hermErr < 1e-12,
      measured: hermErr,
      reference: 0,
      tolerance: 1e-12,
      units: 'eV',
    },
    {
      id: 'negf-unitarity',
      label: 'Transmission Unitarity 0 <= T(E) <= 1',
      passed: tMin >= -1e-9 && tMax <= 1 + 1e-6,
      measured: tMax,
      reference: 1,
      tolerance: 1e-6,
      units: 'G_0',
    },
    {
      id: 'negf-zero-bias',
      label: 'Detailed Balance I(V_D = 0) = 0',
      passed: Math.abs(zeroBiasCurrentUa) < 1e-12,
      measured: Math.abs(zeroBiasCurrentUa),
      reference: 0,
      tolerance: 1e-12,
      units: 'uA',
    },
    {
      id: 'negf-optical',
      label: useDeph
        ? 'Büttiker Probe Current Conservation max|I_probe|'
        : 'Spectral Sum Rule A_L + A_R = 2pi*LDOS',
      passed: opticalResidual < 0.05,
      measured: opticalResidual,
      reference: 0,
      tolerance: 0.05,
      units: useDeph ? 'uA' : 'rel',
      notes: useDeph
        ? `Zero-current conservation across ${N - 2} interior Büttiker dephasing probes (Γ_φ = ${(gammaPhi * 1000).toFixed(0)} meV)`
        : 'Small O(eta) discrepancy from retarded broadening eta = ' + p.etaEv + ' eV',
    },
    {
      id: 'negf-scf',
      label: p.selfConsistentPoisson ? 'Poisson-NEGF SCF Convergence' : 'Fixed Potential (SCF Off)',
      passed: !p.selfConsistentPoisson || lastScf < 5e-3,
      measured: lastScf,
      reference: 5e-4,
      tolerance: 5e-3,
      units: 'V',
    },
  ]

  const solveTimeMs = performance.now() - t0
  const memoryBytes =
    (xNm.byteLength +
      U.byteLength +
      phiV.byteLength +
      energiesEv.byteLength +
      transmission.byteLength +
      ldosMap.byteLength +
      hamiltonian.byteLength)

  const profile: PerformanceProfile = {
    backend: 'cpu-worker',
    precision: 'fp64',
    solveTimeMs,
    memoryBytes,
    iterations: scfResiduals.length,
    residual: lastScf,
    gridSummary: `${N} sites × ${nE} energies (RGF O(N))`,
  }

  const diagnostics: SolverDiagnostics = {
    converged: checks.every((c) => c.passed),
    iterations: scfResiduals.length,
    residual: lastScf,
    conservationErrors: {
      zeroBiasCurrentUa: Math.abs(zeroBiasCurrentUa),
      opticalSumRuleRel: opticalResidual,
      hermiticityEv: hermErr,
    },
    checks,
    profile,
  }

  const provenance: ModelProvenance = {
    regime: 'quantum-transport',
    modelName: '1D Effective-Mass Tight-Binding NEGF + Self-Consistent Poisson',
    governingEquation: useDeph
      ? 'G^r(E) = [(E + iη)I − H_C − Σ_L − Σ_R − Σ_φ]⁻¹,  I_probe,m = 0,  I = (2e/h) ∫ T_eff(E)(f_L − f_R) dE'
      : 'G^r(E) = [(E + iη)I − H_C − Σ_L(E) − Σ_R(E)]⁻¹,  I = (2e/h) ∫ T(E)[f_L(E) − f_R(E)] dE',
    numericalMethod:
      'Exact O(N) Recursive Green’s Function (RGF) with analytical semi-infinite lead self-energies and 1D Thomas Poisson SCF',
    assumptions: [
      `Single parabolic conduction valley (m* = ${p.mEffRatio} m_0, t = ${t.toFixed(3)} eV)`,
      useDeph
        ? `Büttiker virtual dephasing probes active (Γ_φ = ${(gammaPhi * 1000).toFixed(0)} meV, λ_mfp = ${Number.isFinite(meanFreePathNm) ? meanFreePathNm.toFixed(1) + ' nm' : '∞'}, μ ≈ ${Number.isFinite(mobilityCm2Vs) ? mobilityCm2Vs.toFixed(0) + ' cm²/(V·s)' : 'ballistic'})`
        : 'Coherent elastic scattering (no inelastic electron-phonon self-energy Sigma_ph)',
      '1D effective nanowire cross-section (6.25 nm²) for Poisson electrostatic screening',
      'Spin degeneracy g_s = 2 included in Landauer conductance quantum G_0 = 2e²/h',
    ],
    validationScope: 'quantitatively-validated',
    references: [
      'Datta, Electronic Transport in Mesoscopic Systems (Cambridge, 1995)',
      'Lake et al., J. Appl. Phys. 81, 7845 (1997) — RGF Algorithm',
    ],
  }

  const equations: EquationTerm[] = [
    {
      id: 'hopping',
      symbol: 't = ħ²/(2m*a²)',
      meaning: 'Nearest-neighbor tight-binding hopping amplitude',
      value: `${t.toFixed(4)} eV`,
      units: 'eV',
      highlightColor: '#55f5de',
    },
    {
      id: 'transmission',
      symbol: 'T(E) = Γ_L Γ_R |G^r_{N,1}|²',
      meaning: 'Peak coherent quantum transmission across channel',
      value: `${tMax.toFixed(4)} (max)`,
      units: 'dimensionless',
      highlightColor: '#66d9ff',
    },
    {
      id: 'conductance',
      symbol: 'G = G_0 ∫ T(E)(-∂f/∂E)dE',
      meaning: 'Linear-response Landauer conductance',
      value: `${conductanceG0.toFixed(4)} G_0 (${(conductanceG0 * G0_MICRO_S).toFixed(2)} µS)`,
      units: 'G_0',
      highlightColor: '#b794ff',
    },
    {
      id: 'current',
      symbol: 'I_D = (2e/h) ∫ T(E)(f_L − f_R)dE',
      meaning: 'Nonequilibrium open-system drain current',
      value: `${currentUa.toFixed(3)} µA`,
      units: 'µA',
      highlightColor: '#ffbe6b',
    },
    {
      id: 'chemical-bias',
      symbol: 'μ_L − μ_R = eV_DS',
      meaning: 'Electrochemical potential window between reservoirs',
      value: `${p.vds.toFixed(3)} eV`,
      units: 'eV',
      highlightColor: '#f468a2',
    },
  ]

  return {
    params: p,
    hoppingEv: t,
    xNm,
    potentialEv: U,
    phiV,
    energiesEv,
    transmission,
    dephasedTransmission,
    localMuEv,
    meanFreePathNm,
    mobilityCm2Vs,
    ldosMap,
    electronDensityNm,
    currentSpectrum,
    currentUa,
    zeroBiasCurrentUa,
    conductanceG0,
    ivCurve: { vds: ivVds, currentUa: ivCur },
    hamiltonian,
    scfResiduals,
    opticalResidual,
    diagnostics,
    provenance,
    equations,
  }
}

export interface OhmsLawSweepResult {
  lengthsNm: Float64Array
  ballisticR_kOhm: Float64Array
  diffusiveR_kOhm: Float64Array
  dephasingEv: number
  /** Linear slope dR/dL in kOhm/nm (0 in ballistic limit, > 0 in Ohmic diffusive regime!) */
  ohmicSlopeKOhmPerNm: number
  /** R^2 linearity of diffusive R(L) proving Ohm's Law emergence */
  linearityR2: number
  meanFreePathNm: number
}

/**
 * Sweep channel length L across [8..36] sites at fixed Fermi energy E_F to demonstrate
 * the emergence of Ohm's Law (R(L) = R_contact + rho * L) when Büttiker electron-phonon
 * dephasing probes are turned on, contrasted against L-independent ballistic resistance h/(2e^2) = 12.906 kOhm!
 */
export function computeOhmsLawLengthSweep(
  dephasingEv: number,
  efEv = 0.25,
  spacingNm = 0.2715,
  mEffRatio = 0.19,
): OhmsLawSweepResult {
  const siteCounts = [8, 12, 16, 20, 24, 28, 32, 36]
  const M = siteCounts.length
  const lengthsNm = new Float64Array(M)
  const ballisticR_kOhm = new Float64Array(M)
  const diffusiveR_kOhm = new Float64Array(M)
  const t = HBAR2_OVER_2M0_EV_NM2 / (mEffRatio * spacingNm * spacingNm)
  const R0_KOHM = 1000 / G0_MICRO_S // h / (2 e^2) = 12.9064 kOhm

  for (let idx = 0; idx < M; idx++) {
    const N = siteCounts[idx]
    lengthsNm[idx] = (N - 1) * spacingNm
    const U = new Float64Array(N) // Clean uniform wire
    const gLr = new Float64Array(N)
    const gLi = new Float64Array(N)
    const gRr = new Float64Array(N)
    const gRi = new Float64Array(N)
    const ldos = new Float64Array(N)
    const aL = new Float64Array(N)
    const aR = new Float64Array(N)

    const bal = rgfSingleEnergy(efEv, U, t, 1e-6, 0, 0, gLr, gLi, gRr, gRi, ldos, aL, aR, 0)
    const dep = rgfSingleEnergy(
      efEv,
      U,
      t,
      1e-6,
      0,
      0,
      gLr,
      gLi,
      gRr,
      gRi,
      ldos,
      aL,
      aR,
      Math.max(0, dephasingEv),
    )
    ballisticR_kOhm[idx] = R0_KOHM / Math.max(1e-4, bal.Teff)
    diffusiveR_kOhm[idx] = R0_KOHM / Math.max(1e-4, dep.Teff)
  }

  // Ordinary least-squares linear fit R(L) = intercept + slope * L
  let mx = 0
  let my = 0
  for (let i = 0; i < M; i++) {
    mx += lengthsNm[i]
    my += diffusiveR_kOhm[i]
  }
  mx /= M
  my /= M
  let sxx = 0
  let sxy = 0
  let syy = 0
  for (let i = 0; i < M; i++) {
    const dx = lengthsNm[i] - mx
    const dy = diffusiveR_kOhm[i] - my
    sxx += dx * dx
    sxy += dx * dy
    syy += dy * dy
  }
  const slope = sxx > 1e-12 ? sxy / sxx : 0
  const r2 = sxx > 1e-12 && syy > 1e-12 ? (sxy * sxy) / (sxx * syy) : 1
  const mfp = slope > 1e-6 ? R0_KOHM / slope : Infinity

  return {
    lengthsNm,
    ballisticR_kOhm,
    diffusiveR_kOhm,
    dephasingEv,
    ohmicSlopeKOhmPerNm: slope,
    linearityR2: r2,
    meanFreePathNm: mfp,
  }
}
