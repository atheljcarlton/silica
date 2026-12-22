// Shared Physical Material & Full-Stack Environment Physics Engine
//
// Connects microscopic semiconductor material parameters (Si, Ge, 4H-SiC) — Varshni bandgap Eg(T),
// effective densities of states Nc(T)/Nv(T), intrinsic concentration ni(T), phonon-limited mobility
// mu(T), WKB direct gate-oxide tunneling J_tun(tox, VG), and CMOS threshold/noise-margin physics —
// directly up to the 92.9M-MOSFET Full Die clock speed, static leakage, and thermal reliability!

export type MaterialId = 'Si' | 'Ge' | 'SiC'

export interface MaterialSpec {
  id: MaterialId
  name: string
  formula: string
  /** 0 K bandgap Eg(0) in eV (Varshni) */
  eg0Ev: number
  /** Varshni alpha in eV/K */
  varshniAlpha: number
  /** Varshni beta in K */
  varshniBeta: number
  /** Relative static permittivity */
  epsRel: number
  /** Density-of-states effective masses (in m0) */
  mDosE: number
  mDosH: number
  /** Conduction valley transverse / longitudinal masses (in m0) */
  mt: number
  ml: number
  /** Room-temperature (300 K) lattice-scattering mobilities in cm^2/(V*s) */
  muN300: number
  muP300: number
  /** Phonon scattering temperature exponents (mu ~ T^-gamma) */
  gammaN: number
  gammaP: number
  /** Lattice constant a in Angstroms */
  latticeA: number
  /** Si/SiO2 or semiconductor/dielectric electron barrier height in eV */
  oxideBarrierEv: number
  /** Oxide tunneling effective mass (in m0) */
  mOxTunnel: number
  /** Breakdown critical electric field in MV/cm */
  eCritMvCm: number
  /** Short educational physical note */
  note: string
}

export const MATERIALS: Record<MaterialId, MaterialSpec> = {
  Si: {
    id: 'Si',
    name: 'Silicon',
    formula: 'Si (Diamond)',
    eg0Ev: 1.1695,
    varshniAlpha: 4.73e-4,
    varshniBeta: 636,
    epsRel: 11.7,
    mDosE: 1.08,
    mDosH: 0.81,
    mt: 0.19,
    ml: 0.92,
    muN300: 1417,
    muP300: 470,
    gammaN: 2.42,
    gammaP: 2.2,
    latticeA: 5.431,
    oxideBarrierEv: 3.15,
    mOxTunnel: 0.42,
    eCritMvCm: 0.3,
    note: 'Indirect 1.12 eV gap at 300 K with native thermal SiO₂; backbone of CMOS logic.',
  },
  Ge: {
    id: 'Ge',
    name: 'Germanium',
    formula: 'Ge (Diamond)',
    eg0Ev: 0.7437,
    varshniAlpha: 4.774e-4,
    varshniBeta: 235,
    epsRel: 16.2,
    mDosE: 0.56,
    mDosH: 0.29,
    mt: 0.082,
    ml: 1.59,
    muN300: 3900,
    muP300: 1900,
    gammaN: 1.66,
    gammaP: 2.33,
    latticeA: 5.658,
    oxideBarrierEv: 2.75,
    mOxTunnel: 0.42,
    eCritMvCm: 0.1,
    note: 'Higher carrier mobility (~2.8× faster at 300 K) but narrow 0.66 eV gap causes severe thermal runaway above ~360 K!',
  },
  SiC: {
    id: 'SiC',
    name: 'Silicon Carbide (4H)',
    formula: '4H-SiC (Wide Gap)',
    eg0Ev: 3.265,
    varshniAlpha: 6.5e-4,
    varshniBeta: 1300,
    epsRel: 9.7,
    mDosE: 0.77,
    mDosH: 1.2,
    mt: 0.42,
    ml: 0.29,
    muN300: 950,
    muP300: 120,
    gammaN: 2.15,
    gammaP: 2.0,
    latticeA: 4.36,
    oxideBarrierEv: 2.7,
    mOxTunnel: 0.42,
    eCritMvCm: 2.8,
    note: 'Wide 3.26 eV bandgap suppresses intrinsic leakage by 10¹⁸× — keeps computing cleanly even at 600 K!',
  },
}

export interface GlobalPhysicsEnv {
  material: MaterialId
  tempK: number
  toxNm: number
  oxideK: number
  vddV: number
  gateLengthNm: number
  thermalFaultsEnabled: boolean
}

export const DEFAULT_PHYSICS_ENV: GlobalPhysicsEnv = {
  material: 'Si',
  tempK: 300,
  toxNm: 2.5,
  oxideK: 3.9, // SiO2 (user can raise to 22 for High-k HfO2)
  vddV: 1.8,
  gateLengthNm: 65,
  thermalFaultsEnabled: true,
}

export interface DerivedStackPhysics {
  material: MaterialSpec
  tempK: number
  vtV: number
  egEv: number
  ncCm3: number
  nvCm3: number
  niCm3: number
  muN: number
  muP: number
  /** Intrinsic Debye / Fermi potential phi_F in V (for Na = 8e16 cm^-3) */
  phiFV: number
  /** Threshold voltage V_th in V */
  vthV: number
  /** WKB direct quantum gate-oxide tunneling current density in A/cm^2 */
  jGateTunnelACm2: number
  /** Single-transistor gate leakage in nA (for W = 120 nm, L = gateLengthNm) */
  iGateLeakNa: number
  /** Subthreshold + thermal intrinsic off-state leakage ratio I_on / I_off */
  onOffRatio: number
  /** Single CMOS gate propagation delay in ps */
  gateDelayPs: number
  /** Effective clock scaling factor relative to 300 K Si baseline */
  clockScale: number
  /** Effective Full-Die f_max in MHz (assuming 160 MHz nominal baseline at 300 K Si) */
  fullDieMaxClockMhz: number
  /** Total Full-Die static leakage power in mW across active CPU + SRAM standby */
  staticLeakageMw: number
  /** CMOS noise margin degradation factor [0, 1] */
  noiseMarginV: number
  /** Per-clock-cycle soft bit-flip probability across the 2,856-NAND CPU from intrinsic thermal carrier takeover & tunneling */
  bitFlipProbPerCycle: number
  /** Human-readable physical status of the die */
  status: 'nominal' | 'degraded' | 'thermal-runaway' | 'gate-tunneling-breakdown'
  statusLabel: string
}

const KB_EV_K = 8.617333262e-5
const Q_E = 1.602176634e-19
const EPS0_F_CM = 8.8541878128e-14
const HBAR_J_S = 1.054571817e-34
const M0_KG = 9.1093837015e-31

/**
 * Varshni bandgap temperature law: E_g(T) = E_g(0) - alpha * T^2 / (T + beta).
 */
export function computeBandgapEv(mat: MaterialSpec, tempK: number): number {
  const T = Math.max(10, tempK)
  return Math.max(0.15, mat.eg0Ev - (mat.varshniAlpha * T * T) / (T + mat.varshniBeta))
}

/**
 * Effective conduction/valence band densities of states Nc(T), Nv(T) in cm^-3:
 *   N_c(T) = 2 * (2*pi*m_dos*k_B*T / h^2)^(3/2) = 2.5094e19 * (m_dos)^(3/2) * (T / 300)^(3/2)
 */
export function computeEffectiveDOS(mat: MaterialSpec, tempK: number): { ncCm3: number; nvCm3: number } {
  const tRatio = Math.max(10, tempK) / 300
  const pre = 2.5094e19 * Math.pow(tRatio, 1.5)
  return {
    ncCm3: pre * Math.pow(mat.mDosE, 1.5),
    nvCm3: pre * Math.pow(mat.mDosH, 1.5),
  }
}

/**
 * Intrinsic carrier concentration n_i(T) = sqrt(N_c * N_v) * exp(-E_g(T) / (2 k_B T)) in cm^-3.
 */
export function computeIntrinsicNi(mat: MaterialSpec, tempK: number): number {
  const T = Math.max(10, tempK)
  const eg = computeBandgapEv(mat, T)
  const { ncCm3, nvCm3 } = computeEffectiveDOS(mat, T)
  const exponent = -eg / (2 * KB_EV_K * T)
  if (exponent < -700) return 1e-300
  return Math.sqrt(ncCm3 * nvCm3) * Math.exp(exponent)
}

/**
 * WKB direct quantum tunneling current density through a gate dielectric of thickness t_ox (nm)
 * under applied voltage V_G (V), using Simmons / trapezoidal barrier WKB approximation.
 * Returns current density J_tun in A / cm^2.
 */
export function computeWkbGateTunneling(
  toxNm: number,
  vgV: number,
  barrierEv = 3.15,
  mOxRatio = 0.42,
): number {
  const tM = Math.max(0.4, toxNm) * 1e-9
  const vAbs = Math.max(0.05, Math.abs(vgV))
  // Effective average barrier height inside trapezoidal SiO2 (clamped for Fowler-Nordheim crossover)
  const phiEffEv = Math.max(0.35, barrierEv - 0.5 * Math.min(vAbs, barrierEv * 0.9))
  const phiJ = phiEffEv * Q_E
  const mOx = mOxRatio * M0_KG
  // WKB decay constant kappa = sqrt(2 m_ox phi_eff) / hbar (in m^-1)
  const kappa = Math.sqrt(2 * mOx * phiJ) / HBAR_J_S
  // Direct tunneling exponent: T_WKB = exp(-2 * kappa * t_ox)
  const exponent = -2 * kappa * tM
  if (exponent < -120) return 1e-45
  // Simmons prefactor J0 = (q^2 * V) / (2*pi*h*t_ox^2) in A/m^2 -> * 1e-4 for A/cm^2
  const j0Am2 = (Q_E * Q_E * vAbs) / (2 * Math.PI * (2 * Math.PI * HBAR_J_S) * tM * tM)
  return Math.min(1e6, j0Am2 * Math.exp(exponent) * 1e-4)
}

/**
 * Derive full-stack device, CMOS inverter, and 92.9M-MOSFET Full Die physical metrics
 * from the active semiconductor material, temperature, gate oxide, and gate length.
 */
export function computeStackPhysics(
  env: GlobalPhysicsEnv,
  baselineClockMhz = 160,
): DerivedStackPhysics {
  const mat = MATERIALS[env.material]
  const T = Math.max(40, Math.min(800, env.tempK))
  const vtV = KB_EV_K * T
  const egEv = computeBandgapEv(mat, T)
  const { ncCm3, nvCm3 } = computeEffectiveDOS(mat, T)
  const niCm3 = computeIntrinsicNi(mat, T)

  // Phonon-limited carrier mobility mu(T) = mu(300) * (300 / T)^gamma (capped at cryogenic impurity scattering)
  const tNorm = Math.max(0.25, T / 300)
  const muN = Math.min(mat.muN300 * 3.5, mat.muN300 * Math.pow(tNorm, -mat.gammaN))
  const muP = Math.min(mat.muP300 * 3.5, mat.muP300 * Math.pow(tNorm, -mat.gammaP))

  // MOS body doping N_A = 8e16 cm^-3
  const Na = 8e16
  // Bulk Fermi potential phi_F = V_T * ln(N_A / n_i) (collapses to 0 when n_i >= N_A — intrinsic takeover!)
  const phiFV = niCm3 < Na ? vtV * Math.log(Na / Math.max(1e-30, niCm3)) : 0

  // Oxide capacitance per unit area C_ox = eps0 * oxideK / t_ox (F/cm^2)
  const toxCm = Math.max(0.5, env.toxNm) * 1e-7
  const cox = (EPS0_F_CM * Math.max(1, env.oxideK)) / toxCm
  const epsSi = EPS0_F_CM * mat.epsRel
  // Depletion charge Q_dep = sqrt(2 * eps_s * q * N_A * 2*phi_F)
  const qDep = Math.sqrt(Math.max(0, 2 * epsSi * Q_E * Na * 2 * phiFV))
  // Flatband shift anchored so 300 K Si @ tox=2.5nm, L=65nm gives V_th ≈ 0.42 V
  const vfbOffset = -0.34 - (egEv - 1.124) * 0.25
  // Short-channel DIBL roll-off increases as L_g shrinks relative to characteristic electrostatic length lambda
  const lambdaNm = Math.sqrt((mat.epsRel / Math.max(1, env.oxideK)) * 12 * env.toxNm)
  const diblShift = 0.45 * env.vddV * Math.exp(-env.gateLengthNm / Math.max(4, 2.2 * lambdaNm))
  const vthV = Math.max(0.02, vfbOffset + 2 * phiFV + qDep / cox - diblShift)

  // WKB direct gate tunneling current density
  const jGateTunnelACm2 = computeWkbGateTunneling(
    env.toxNm,
    env.vddV,
    mat.oxideBarrierEv,
    mat.mOxTunnel,
  )
  // Gate area for one typical standard-cell MOSFET: W = 120 nm, L = gateLengthNm
  const gateAreaCm2 = 120e-7 * (Math.max(8, env.gateLengthNm) * 1e-7)
  const iGateLeakA = jGateTunnelACm2 * gateAreaCm2
  const iGateLeakNa = iGateLeakA * 1e9

  // Subthreshold slope S = ln(10) * V_T * (1 + C_dep / C_ox) [V/dec]
  const wDep = phiFV > 1e-4 ? Math.sqrt((4 * epsSi * phiFV) / (Q_E * Na)) : 1e-4
  const cDep = epsSi / Math.max(1e-7, wDep)
  const subSlopeVDec = Math.LN10 * vtV * (1 + cDep / cox)

  // Drive current I_on ~ (mu_n * C_ox * W/L) * (V_DD - V_th)^1.5 (velocity-saturation corrected)
  const vOv = Math.max(0.05, env.vddV - vthV)
  const iOnA = (muN * cox * (120 / Math.max(10, env.gateLengthNm)) * 0.35 * vOv * vOv) * 0.08
  // Off-state channel current combines subthreshold emission + intrinsic bulk thermal conduction (n_i / N_A)^2 + gate tunneling!
  const subFactor = Math.pow(10, -vthV / Math.max(0.03, subSlopeVDec))
  const intrinsicTakeover = Math.min(1, Math.pow(niCm3 / Na, 1.5))
  const iOffA = iOnA * Math.min(0.95, subFactor + intrinsicTakeover * 0.85) + iGateLeakA
  const onOffRatio = Math.max(1, iOnA / Math.max(1e-18, iOffA))

  // Propagation delay t_pd ~ C_load * V_DD / I_on (anchored to ~185 ps for 300 K Si baseline)
  const baselineDrive = 1417 * ((EPS0_F_CM * 3.9) / 2.5e-7) * (120 / 65) * Math.pow(1.8 - 0.42, 2)
  const curDrive = muN * cox * (120 / Math.max(10, env.gateLengthNm)) * vOv * vOv
  const clockScale = Math.max(0.12, Math.min(4.5, curDrive / Math.max(1e-12, baselineDrive)))
  const gateDelayPs = 185 / clockScale
  const fullDieMaxClockMhz = baselineClockMhz * clockScale

  // Static leakage across 11,424 active CPU MOSFETs + 92.9M SRAM standby devices (sleep-gated 1% duty)
  const effLeakDevices = 11424 + 929000 // active CPU + representative un-gated SRAM leakage weight
  const staticLeakageMw = Math.min(250000, effLeakDevices * iOffA * env.vddV * 1e3)

  // CMOS noise margin shrinks as I_on/I_off collapses toward 1 or as gate tunneling drags floating nodes
  const logRatio = Math.log10(Math.max(1, onOffRatio))
  const nmFrac = Math.max(0, Math.min(1, (logRatio - 1.1) / 3.5))
  const noiseMarginV = 0.41 * env.vddV * nmFrac

  // Soft bit-flip probability per clock cycle across the CPU latches when noise margin collapses!
  // At 300 K Si (onOffRatio > 1e5, NM ~ 0.74 V), probability is strictly 0.
  // At ~500 K Si or ~380 K Ge (ni approaches Na) or tox <= 0.9 nm (direct tunneling > 100 A/cm^2), flips emerge!
  let bitFlipProbPerCycle = 0
  if (noiseMarginV < 0.28) {
    const severity = (0.28 - noiseMarginV) / 0.28
    bitFlipProbPerCycle = Math.min(0.65, 0.015 + 0.58 * severity * severity)
  }

  let status: DerivedStackPhysics['status'] = 'nominal'
  let statusLabel = 'Clean Digital Margin'
  if (iGateLeakA > iOnA * 0.08 || jGateTunnelACm2 > 50) {
    status = 'gate-tunneling-breakdown'
    statusLabel = 'Gate Oxide Tunneling Breakdown'
  } else if (niCm3 > Na * 0.2 || noiseMarginV < 0.18) {
    status = 'thermal-runaway'
    statusLabel = 'Intrinsic Thermal Takeover (Logic Faults)'
  } else if (noiseMarginV < 0.42 || onOffRatio < 500) {
    status = 'degraded'
    statusLabel = 'Degraded Noise Margin / High Leakage'
  }

  return {
    material: mat,
    tempK: T,
    vtV,
    egEv,
    ncCm3,
    nvCm3,
    niCm3,
    muN,
    muP,
    phiFV,
    vthV,
    jGateTunnelACm2,
    iGateLeakNa,
    onOffRatio,
    gateDelayPs,
    clockScale,
    fullDieMaxClockMhz,
    staticLeakageMw,
    noiseMarginV,
    bitFlipProbPerCycle,
    status,
    statusLabel,
  }
}

// Lightweight global pub/sub store so ScienceLab & FullDieStage stay perfectly synchronized
// without triggering unnecessary re-renders across the rest of the app.
const listeners = new Set<() => void>()
let currentEnv: GlobalPhysicsEnv = { ...DEFAULT_PHYSICS_ENV }

export interface MicroscopeTarget {
  cellPath: string
  regionLabel: string
  chip: string
  valA: number
  valB: number
  valOut: number
  vddV: number
  arrivalPs: number
  timestamp: number
}

let currentMicroscopeTarget: MicroscopeTarget | null = null
const targetListeners = new Set<() => void>()

export function getGlobalPhysicsEnv(): GlobalPhysicsEnv {
  return currentEnv
}

export function setGlobalPhysicsEnv(patch: Partial<GlobalPhysicsEnv>): void {
  currentEnv = { ...currentEnv, ...patch }
  for (const fn of listeners) fn()
}

export function subscribePhysicsEnv(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function getMicroscopeTarget(): MicroscopeTarget | null {
  return currentMicroscopeTarget
}

export function setMicroscopeTarget(target: MicroscopeTarget | null): void {
  currentMicroscopeTarget = target
  for (const fn of targetListeners) fn()
}

export function subscribeMicroscopeTarget(fn: () => void): () => void {
  targetListeners.add(fn)
  return () => targetListeners.delete(fn)
}
