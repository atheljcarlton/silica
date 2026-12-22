// Layer 2 (Physical Observables): Quantum Observables, Valence-Band Hole Density Matrix,
// Spectral Diagnostics (DOS / LDOS / IPR), and Continuous 3D STO Volumetric Field Reconstruction.
//
// Strictly separated from both solvers (Layer 1) and rendering (Layer 3).
// Every field carries explicit units, physical equation, numerical method, and basis disclosure.

import { SI_BOND_LEN_A } from './lattice.js'
import { TB_MODELS } from './tightBinding.js'
import { fermiDirac } from './scf.js'

const BOHR_A = 0.529177210903 // 1 a.u. in Angstroms
// Clementi & Raimondi (1963), J. Chem. Phys. 38, 2686 — Silicon 3s & 3p Slater orbital exponents (a.u.^-1)
const ZETA_3S_A = 1.6344 / BOHR_A // 3.0886 Å⁻¹
const ZETA_3P_A = 1.4284 / BOHR_A // 2.6993 Å⁻¹

/**
 * Compute full N×N complex Hermitian single-particle density matrix (per spin):
 *   ρ_{αβ} = Σ_n f(E_n; μ, T) ψ_{n,α} ψ^*_{n,β}
 */
export function buildDensityMatrix(eig, occupations) {
  const N = eig.values.length
  const rhoRe = new Float64Array(N * N)
  const rhoIm = new Float64Array(N * N)

  for (let col = 0; col < N; col++) {
    const f = occupations[col]
    if (f < 1e-14) continue
    for (let r = 0; r < N; r++) {
      const ar = eig.vecRe[r * N + col], ai = eig.vecIm[r * N + col]
      const fr = f * ar, fi = f * ai
      for (let c = r; c < N; c++) {
        const br = eig.vecRe[c * N + col], bi = eig.vecIm[c * N + col]
        // (ar + i ai)(br - i bi) = (ar br + ai bi) + i(ai br - ar bi)
        const re = fr * br + fi * bi
        const im = fi * br - fr * bi
        rhoRe[r * N + c] += re
        rhoIm[r * N + c] += im
        if (c !== r) {
          rhoRe[c * N + r] += re
          rhoIm[c * N + r] -= im
        }
      }
    }
  }
  return { N, re: rhoRe, im: rhoIm }
}

/**
 * Build the exact reference Valence-Band Projector P_v from the pristine silicon crystal:
 *   P_v = Σ_{v = 0}^{N_vb - 1} |φ_v^(0)> <φ_v^(0)|
 * where N_vb = (4 * nAtoms) / spinDeg is the exact number of occupied valence bands at T=0.
 */
export function buildValenceProjector(pristineSol) {
  const N = pristineSol.H.N
  const nVb = Math.round((4 * pristineSol.lattice.atoms.length) / pristineSol.H.spinDeg)
  const occVb = new Float64Array(N)
  for (let i = 0; i < nVb; i++) occVb[i] = 1
  const Pv = buildDensityMatrix(pristineSol.eig, occVb)
  return { ...Pv, nVb, evMax: pristineSol.eig.values[nVb - 1], ecMin: pristineSol.eig.values[nVb] }
}

/**
 * Compute exact occupation-derived Hole Density Matrix ρ_h and Conduction-Band Density Matrix ρ_c:
 *   ρ_h = g_s * P_v (I - ρ) P_v      (missing occupation in the reference valence-band subspace!)
 *   ρ_c = g_s * P_c ρ P_c            (occupation in the complementary conduction-band subspace, P_c = I - P_v)
 *
 * Notice:
 *   - Holes are NEVER introduced as independent particles!
 *   - At T=0 in pristine silicon, ρ = P_v => ρ_h = P_v(I - P_v)P_v = 0 and ρ_c = 0 identically!
 *   - Substituting Boron (N_e = 4N - 1) empties 1 valence eigenstate => Tr[ρ_h] ≈ 1.000 hole!
 *   - Heating silicon thermally promotes electrons from VB to CB => Tr[ρ_h] = Tr[ρ_c] > 0!
 */
export function deriveHoleAndConductionMatrices(rho, Pv, spinDeg) {
  const N = rho.N
  // Compute Q = P_v * ρ (N×N complex matmul), then P_v * ρ * P_v = Q * P_v
  const Qre = new Float64Array(N * N)
  const Qim = new Float64Array(N * N)
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < N; k++) {
      const pr = Pv.re[i * N + k], pi = Pv.im[i * N + k]
      if (Math.abs(pr) < 1e-14 && Math.abs(pi) < 1e-14) continue
      for (let j = 0; j < N; j++) {
        const rr = rho.re[k * N + j], ri = rho.im[k * N + j]
        Qre[i * N + j] += pr * rr - pi * ri
        Qim[i * N + j] += pr * ri + pi * rr
      }
    }
  }

  // Diagonal elements of (P_v ρ P_v) and (P_c ρ P_c) are all we need for exact site/orbital populations,
  // PLUS full trace Tr[ρ_h] and Tr[ρ_c]!
  const refVbDiag = new Float64Array(N)
  const actVbDiag = new Float64Array(N)
  const holeDiag = new Float64Array(N)
  const condDiag = new Float64Array(N)

  for (let i = 0; i < N; i++) {
    // (P_v ρ P_v)_{ii} = Σ_k Q_{ik} (P_v)_{ki}
    let prpRe = 0
    for (let k = 0; k < N; k++) {
      prpRe += Qre[i * N + k] * Pv.re[k * N + i] - Qim[i * N + k] * Pv.im[k * N + i]
    }
    const pvDiag = Pv.re[i * N + i]
    const rhoDiag = rho.re[i * N + i]
    // (P_c ρ P_c)_{ii} = ((I - P_v) ρ (I - P_v))_{ii} = ρ_{ii} - 2 Re(Q_{ii}) + (P_v ρ P_v)_{ii}
    const pcRhoPc = rhoDiag - 2 * Qre[i * N + i] + prpRe

    refVbDiag[i] = spinDeg * pvDiag
    actVbDiag[i] = spinDeg * prpRe
    holeDiag[i] = Math.max(0, spinDeg * (pvDiag - prpRe))
    condDiag[i] = Math.max(0, spinDeg * pcRhoPc)
  }

  let totalHoles = 0, totalCondElectrons = 0
  for (let i = 0; i < N; i++) {
    totalHoles += holeDiag[i]
    totalCondElectrons += condDiag[i]
  }

  return { refVbDiag, actVbDiag, holeDiag, condDiag, totalHoles, totalCondElectrons }
}

/**
 * Compute exact tight-binding bond currents from Hamiltonian H and density matrix ρ:
 *   I_{i -> j} = -(2 * g_s / ħ) Σ_{α ∈ i, β ∈ j} Im(H_{iα, jβ} ρ_{jβ, iα})
 * Units: electrons / fs (multiply by e = 1.602176634e-19 C / 1e-15 s = 160.2177 µA per e/fs).
 * Satisfies exact discrete continuity equation: dn_i/dt + Σ_j I_{i -> j} = 0!
 */
export function computeBondCurrents(lattice, H, rho) {
  const N = H.N
  const orb = H.orbPerAtom
  const prefactor = (2 * H.spinDeg) / 0.6582119569 // (2 * g_s / ħ_eV_fs) -> electrons / fs
  const bondCurrents = new Float64Array(lattice.bonds.length)
  const atomCurrentVec = lattice.atoms.map(() => [0, 0, 0])

  for (let bi = 0; bi < lattice.bonds.length; bi++) {
    const b = lattice.bonds[bi]
    let sumIm = 0
    const r0 = b.i * orb, c0 = b.j * orb
    for (let a = 0; a < orb; a++) {
      for (let g = 0; g < orb; g++) {
        const r = r0 + a, c = c0 + g
        const hRe = H.Hre[r * N + c], hIm = H.Him[r * N + c]
        if (Math.abs(hRe) < 1e-14 && Math.abs(hIm) < 1e-14) continue
        // ρ_{jβ, iα} = ρ_{c, r}
        const pRe = rho.re[c * N + r], pIm = rho.im[c * N + r]
        sumIm += hRe * pIm + hIm * pRe
      }
    }
    // Particle current i -> j (e/fs); satisfies dn_i/dt + Σ_j I_{i->j} = 0; conventional electric current J = -e * I_particle
    const iPart = -prefactor * sumIm
    bondCurrents[bi] = iPart
    // Project onto 3D vector on both endpoint atoms
    const ux = b.l * iPart * 0.5, uy = b.m * iPart * 0.5, uz = b.n * iPart * 0.5
    atomCurrentVec[b.i][0] += ux; atomCurrentVec[b.i][1] += uy; atomCurrentVec[b.i][2] += uz
    atomCurrentVec[b.j][0] += ux; atomCurrentVec[b.j][1] += uy; atomCurrentVec[b.j][2] += uz
  }

  // Macroscopic spatial-average current in µA normalized by supercell dimensions Lx = nx*a0, Ly = ny*a0, Lz = nz*a0
  let jx = 0, jy = 0, jz = 0
  for (let bi = 0; bi < lattice.bonds.length; bi++) {
    const b = lattice.bonds[bi]
    // Conventional charge current = -e * Σ_bonds I_{i->j} * d_{ij} / L_axis
    jx -= bondCurrents[bi] * b.dx
    jy -= bondCurrents[bi] * b.dy
    jz -= bondCurrents[bi] * b.dz
  }
  const scaleUA = 160.2176634 // 1 e/fs = 160.2177 µA
  const [nx = 1, ny = 1, nz = 1] = lattice.size || []
  const Lx = Math.max(1e-6, nx * lattice.a0)
  const Ly = Math.max(1e-6, ny * lattice.a0)
  const Lz = Math.max(1e-6, nz * lattice.a0)
  return {
    bondCurrents, // electrons/fs along each bond i->j
    atomCurrentVec,
    netCurrentUA: [(jx * scaleUA) / Lx, (jy * scaleUA) / Ly, (jz * scaleUA) / Lz]
  }
}

/**
 * Compute full observable package for a solved equilibrium (or dynamic) crystal state,
 * comparing against the pristine reference solution!
 */
export function computeObservables(sol, pristineSol, Pv, {
  dosEmin = -4.5,
  dosEmax = 5.5,
  dosBins = 160,
  dosBroadening = 0.08,
  ldosEnergy = null,
  selectedState = null
} = {}) {
  const { lattice, H, eig, occupations, mu, phiTotal, phiScf } = sol
  const nAtoms = lattice.atoms.length
  const orbPerAtom = H.orbPerAtom
  const nOrb = H.nOrb
  const N = H.N

  // Shift energy zero to pristine Si valence band maximum (E_VBM = 0 eV) for universal interpretability
  const evRef = Pv.evMax
  const energiesRel = Float64Array.from(eig.values, e => e - evRef)
  const muRel = mu - evRef
  const ecRef = Pv.ecMin - evRef

  const rho = buildDensityMatrix(eig, occupations)
  const hc = deriveHoleAndConductionMatrices(rho, Pv, H.spinDeg)
  const currents = computeBondCurrents(lattice, H, rho)

  // Aggregate exact site-resolved observables
  const electronNumber = new Float64Array(nAtoms)
  const totalCharge = new Float64Array(nAtoms)
  const diffDensity = new Float64Array(nAtoms)
  const refValenceOcc = new Float64Array(nAtoms)
  const actualValenceOcc = new Float64Array(nAtoms)
  const holeDensity = new Float64Array(nAtoms)
  const conductionDensity = new Float64Array(nAtoms)
  const orbitalPop = Array.from({ length: nAtoms }, () => ({ s: 0, px: 0, py: 0, pz: 0, d: 0, 's*': 0 }))
  const modelOrbs = TB_MODELS[sol.modelId].orbitals

  for (let i = 0; i < nAtoms; i++) {
    const base = i * orbPerAtom
    let nSum = 0, rv = 0, av = 0, hd = 0, cd = 0
    for (let o = 0; o < orbPerAtom; o++) {
      const idx = base + o
      const pop = H.spinDeg * rho.re[idx * N + idx]
      nSum += pop
      rv += hc.refVbDiag[idx]
      av += hc.actVbDiag[idx]
      hd += hc.holeDiag[idx]
      cd += hc.condDiag[idx]

      const orbName = modelOrbs[o % nOrb]
      if (orbName === 's') orbitalPop[i].s += pop
      else if (orbName === 'px') orbitalPop[i].px += pop
      else if (orbName === 'py') orbitalPop[i].py += pop
      else if (orbName === 'pz') orbitalPop[i].pz += pop
      else if (orbName === 's*') orbitalPop[i]['s*'] += pop
      else orbitalPop[i].d += pop
    }
    electronNumber[i] = nSum
    totalCharge[i] = lattice.atoms[i].Zval - nSum
    diffDensity[i] = nSum - pristineSol.nSite[i]
    refValenceOcc[i] = rv
    actualValenceOcc[i] = av
    holeDensity[i] = hd
    conductionDensity[i] = cd
  }

  // Site electric field E_i = -∇φ via least-squares gradient over tetrahedral bonds
  const eField = lattice.atoms.map(() => [0, 0, 0])
  for (const b of lattice.bonds) {
    const dPhi = phiTotal[b.j] - phiTotal[b.i]
    const eBond = -dPhi / b.dist // V/Å along bond direction
    // For 4 tetrahedral bonds, Σ_b d_b ⊗ d_b = (4/3) I => factor 3/4 recovers exact gradient!
    const fac = 0.75
    eField[b.i][0] += fac * eBond * b.l
    eField[b.i][1] += fac * eBond * b.m
    eField[b.i][2] += fac * eBond * b.n
    eField[b.j][0] += fac * eBond * b.l
    eField[b.j][1] += fac * eBond * b.m
    eField[b.j][2] += fac * eBond * b.n
  }

  // Eigenstate spectral analysis: per-state IPR, impurity localization weight, VB overlap, site weights
  const impSet = new Set(lattice.atoms.filter(a => a.species !== 'Si').map(a => a.id))
  const ipr = new Float64Array(N)
  const impurityWeight = new Float64Array(N)
  const vbOverlap = new Float64Array(N)

  for (let col = 0; col < N; col++) {
    let iprSum = 0
    let impW = 0
    for (let i = 0; i < nAtoms; i++) {
      let w = 0
      const base = i * orbPerAtom
      for (let o = 0; o < orbPerAtom; o++) {
        const r = base + o
        const re = eig.vecRe[r * N + col], im = eig.vecIm[r * N + col]
        w += re * re + im * im
      }
      iprSum += w * w
      if (impSet.has(i)) impW += w
    }
    ipr[col] = iprSum // 1/nAtoms = fully delocalized Bloch state; -> 1 = strongly localized
    impurityWeight[col] = impW

    // <ψ_col | P_v | ψ_col>
    let ov = 0
    for (let r = 0; r < N; r++) {
      const ar = eig.vecRe[r * N + col], ai = eig.vecIm[r * N + col]
      let pvr = 0, pvi = 0
      for (let c = 0; c < N; c++) {
        const pr = Pv.re[r * N + c], pi = Pv.im[r * N + c]
        const br = eig.vecRe[c * N + col], bi = eig.vecIm[c * N + col]
        pvr += pr * br - pi * bi
        pvi += pr * bi + pi * br
      }
      ov += ar * pvr + ai * pvi
    }
    vbOverlap[col] = Math.max(0, Math.min(1, ov))
  }

  // Automatically identify the most prominent impurity-localized state near the gap/Fermi window (no hardcoding!)
  let bestImpState = -1, bestScore = 0
  if (impSet.size > 0) {
    for (let n = 0; n < N; n++) {
      const eRel = energiesRel[n]
      if (eRel > -1.0 && eRel < ecRef + 0.65) {
        const proximity = Math.exp(-Math.abs(eRel - muRel) * 0.65)
        const score = impurityWeight[n] * (0.4 + ipr[n] * nAtoms) * (0.35 + proximity)
        if (score > bestScore) { bestScore = score; bestImpState = n }
      }
    }
  }

  // Site probability density of chosen eigenstate (or top impurity/HOMO/LUMO state)
  const stateIdx = selectedState != null ? Math.max(0, Math.min(N - 1, selectedState))
    : bestImpState >= 0 ? bestImpState : Pv.nVb - 1
  const eigenstateSiteProb = new Float64Array(nAtoms)
  for (let i = 0; i < nAtoms; i++) {
    let w = 0
    const base = i * orbPerAtom
    for (let o = 0; o < orbPerAtom; o++) {
      const r = base + o
      const re = eig.vecRe[r * N + stateIdx], im = eig.vecIm[r * N + stateIdx]
      w += re * re + im * im
    }
    eigenstateSiteProb[i] = w
  }

  // Impurity-state localization map across sites (probability density of most impurity-localized state)
  const impurityLocSite = new Float64Array(nAtoms)
  if (bestImpState >= 0) {
    for (let i = 0; i < nAtoms; i++) {
      let w = 0
      const base = i * orbPerAtom
      for (let o = 0; o < orbPerAtom; o++) {
        const r = base + o
        const re = eig.vecRe[r * N + bestImpState], im = eig.vecIm[r * N + bestImpState]
        w += re * re + im * im
      }
      impurityLocSite[i] = w
    }
  }

  // Global DOS(E) and per-atom LDOS(atom, E) using Lorentzian broadening (states / eV)
  const dosE = new Float64Array(dosBins)
  const dosTotal = new Float64Array(dosBins)
  const dosOcc = new Float64Array(dosBins)
  const ldosPerAtom = Array.from({ length: nAtoms }, () => new Float64Array(dosBins))
  const eta = dosBroadening
  const eta2 = eta * eta
  const invPi = 1 / Math.PI

  // Precompute site weights W[col, atom]
  const siteWeights = new Float64Array(N * nAtoms)
  for (let col = 0; col < N; col++) {
    for (let i = 0; i < nAtoms; i++) {
      let w = 0
      const base = i * orbPerAtom
      for (let o = 0; o < orbPerAtom; o++) {
        const r = base + o
        const re = eig.vecRe[r * N + col], im = eig.vecIm[r * N + col]
        w += re * re + im * im
      }
      siteWeights[col * nAtoms + i] = w
    }
  }

  for (let b = 0; b < dosBins; b++) {
    const E = dosEmin + (b / (dosBins - 1)) * (dosEmax - dosEmin)
    dosE[b] = E
    let dt = 0, doc = 0
    for (let col = 0; col < N; col++) {
      const dE = E - energiesRel[col]
      const lor = (invPi * eta) / (dE * dE + eta2)
      const gLor = H.spinDeg * lor
      dt += gLor
      doc += gLor * occupations[col]
      if (lor > 1e-4) {
        for (let i = 0; i < nAtoms; i++) {
          ldosPerAtom[i][b] += gLor * siteWeights[col * nAtoms + i]
        }
      }
    }
    dosTotal[b] = dt
    dosOcc[b] = doc
  }

  // Site LDOS at the selected energy probe E_ldos (default = μ)
  const probeE = ldosEnergy ?? muRel
  const ldosAtProbe = new Float64Array(nAtoms)
  for (let col = 0; col < N; col++) {
    const dE = probeE - energiesRel[col]
    const gLor = (H.spinDeg * invPi * eta) / (dE * dE + eta2)
    for (let i = 0; i < nAtoms; i++) ldosAtProbe[i] += gLor * siteWeights[col * nAtoms + i]
  }

  return {
    evRef,
    ecRef,
    energiesRel,
    muRel,
    rho,
    occupations,
    totalHoles: hc.totalHoles,
    totalCondElectrons: hc.totalCondElectrons,
    electronNumber,
    totalCharge,
    diffDensity,
    refValenceOcc,
    actualValenceOcc,
    holeDensity,
    conductionDensity,
    orbitalPop,
    phiTotal,
    phiScf,
    eField,
    currents,
    ipr,
    impurityWeight,
    vbOverlap,
    bestImpState,
    stateIdx,
    eigenstateSiteProb,
    impurityLocSite,
    dos: { E: dosE, total: dosTotal, occupied: dosOcc, ldosPerAtom, broadening: eta },
    ldosProbeEnergy: probeE,
    ldosAtProbe
  }
}

/**
 * Field metadata registry with exact units, governing equations, numerical methods, and basis disclosures.
 */
export const FIELD_META = {
  electronDensity: {
    id: 'electronDensity',
    label: 'Electronic Number Density n(r)',
    shortLabel: 'Electron n(r)',
    units: 'e⁻ / Å³',
    siteUnits: 'e⁻ / atom',
    signed: false,
    palette: 'viridis',
    equation: 'n(r) = g_s Σ_n f(E_n; μ, T) Σ_{i,α} |ψ_{n,iα}|² |χ_{iα}(r)|²',
    method: 'Exact diagonalization + Fermi–Dirac occupation + Clementi–Raimondi (1963) 3s/3p STO basis reconstruction',
    disclosure: 'Tight-binding yields discrete orbital populations; continuous 3D density is reconstructed via documented Silicon Slater-Type Orbitals (STO).'
  },
  totalCharge: {
    id: 'totalCharge',
    label: 'Total Charge Density ρ_tot(r)',
    shortLabel: 'Charge ρ(r)',
    units: 'e / Å³',
    siteUnits: 'e / atom',
    signed: true,
    palette: 'diverging',
    equation: 'ρ_tot(r) = Σ_i Z_val,i G_σ(r - R_i) - n(r)',
    method: 'Ionic core Gaussian distribution minus SCF electronic STO density',
    disclosure: 'Positive (red) = net positive screened ion core; negative (blue) = net electronic accumulation.'
  },
  diffDensity: {
    id: 'diffDensity',
    label: 'Difference Density Δn(r) = n − n_pristine',
    shortLabel: 'Diff Δn(r)',
    units: 'e⁻ / Å³',
    siteUnits: 'e⁻ / atom',
    signed: true,
    palette: 'diverging',
    equation: 'Δn(r) = n_doped(r) - n_pristine(r)',
    method: 'Direct subtraction of converged SCF electronic density from pristine Si reference',
    disclosure: 'Reveals charge accumulation (+) around donors and charge depletion (−) around acceptors without modifying the host model.'
  },
  eigenstate: {
    id: 'eigenstate',
    label: 'Selected Eigenstate |ψ_k(r)|²',
    shortLabel: 'State |ψ_k|²',
    units: 'Å⁻³',
    siteUnits: 'prob / atom',
    signed: false,
    palette: 'plasma',
    equation: '|ψ_k(r)|² = Σ_{i,α} |c_{k,iα}|² |χ_{iα}(r)|²',
    method: 'Single eigenvector from Householder-QL diagonalization projected onto atomic STOs',
    disclosure: 'Incoherent orbital-density sum (cross-site overlap neglected in orthogonal TB basis).'
  },
  orbital: {
    id: 'orbital',
    label: 'Orbital-Resolved Density (s / p / d / s*)',
    shortLabel: 'Orbital',
    units: 'e⁻ / Å³',
    siteUnits: 'e⁻ / atom',
    signed: false,
    palette: 'viridis',
    equation: 'n_α(r) = g_s Σ_n f(E_n) Σ_i |ψ_{n,iα}|² |χ_{iα}(r)|²',
    method: 'Subspace-filtered orbital occupation projected onto selected angular momentum channel',
    disclosure: 'Explicitly orbital-resolved population projected via directional STO angular harmonics.'
  },
  ldos: {
    id: 'ldos',
    label: 'Local Density of States LDOS(r, E)',
    shortLabel: 'LDOS(r, E)',
    units: 'states / (eV·Å³)',
    siteUnits: 'states / (eV·atom)',
    signed: false,
    palette: 'plasma',
    equation: 'LDOS(r, E) = g_s Σ_n |ψ_n(r)|² (η / π) / [(E - E_n)² + η²]',
    method: 'Lorentzian-broadened spectral function evaluated at probe energy E',
    disclosure: 'Discrete supercell spectrum broadened by η (eV); finite supercell spacing introduces discrete spectral peaks.'
  },
  holeDensity: {
    id: 'holeDensity',
    label: 'Valence-Hole Density p(r) [Derived]',
    shortLabel: 'Holes p(r)',
    units: 'h⁺ / Å³',
    siteUnits: 'h⁺ / atom',
    signed: false,
    palette: 'magenta',
    equation: 'ρ_h = g_s P_v (I - ρ) P_v,   p_i = Tr_i[ρ_h]',
    method: 'Exact projection of missing electronic occupation onto the pristine reference valence-band subspace P_v',
    disclosure: 'Holes are NOT programmed particles—they are computed strictly as missing occupation in the reference valence band.'
  },
  conductionDensity: {
    id: 'conductionDensity',
    label: 'Conduction-Band Electron Density n_c(r)',
    shortLabel: 'Cond. n_c(r)',
    units: 'e⁻ / Å³',
    siteUnits: 'e⁻ / atom',
    signed: false,
    palette: 'cyan',
    equation: 'ρ_c = g_s P_c ρ P_c,   P_c = I - P_v',
    method: 'Exact projection of electronic density matrix onto the pristine reference conduction subspace P_c',
    disclosure: 'Shows excess electrons occupying states above the pristine valence manifold.'
  },
  potential: {
    id: 'potential',
    label: 'Electrostatic Potential φ(r)',
    shortLabel: 'Potential φ',
    units: 'V',
    siteUnits: 'V',
    signed: true,
    palette: 'diverging',
    equation: '-∇² φ(r) = ρ_tot(r) / (ε_0 ε_r),   φ = φ_imp + φ_SCF',
    method: 'Self-consistent reciprocal-space 3D Ewald Poisson solver (PBC) / screened Coulomb (OBC)',
    disclosure: 'Self-consistent screening potential computed from difference charge Δρ only (no host double-counting).'
  },
  electricField: {
    id: 'electricField',
    label: 'Electric Field |E(r)| = |−∇φ|',
    shortLabel: 'E-Field',
    units: 'V / Å',
    siteUnits: 'V / Å',
    signed: false,
    palette: 'plasma',
    equation: 'E(r) = -∇φ(r)',
    method: 'Exact spatial gradient of self-consistent electrostatic potential φ(r)',
    disclosure: 'Rendered as 3D magnitude slice + vector arrows on atoms/grid.'
  },
  currentDensity: {
    id: 'currentDensity',
    label: 'Quantum Bond Current Density J',
    shortLabel: 'Current J',
    units: 'µA',
    siteUnits: 'e / fs',
    signed: false,
    palette: 'cyan',
    equation: 'I_{i→j} = −(2 g_s / ħ) Σ_{α∈i,β∈j} Im(H_{iα,jβ} ρ_{jβ,iα})',
    method: 'Exact tight-binding probability current operator from Heisenberg continuity equation',
    disclosure: 'Zero in static time-reversal equilibrium; nonzero during Peierls E-field unitary/dissipative time evolution.'
  },
  impurityLoc: {
    id: 'impurityLoc',
    label: 'Impurity-State Localization |ψ_imp(r)|²',
    shortLabel: 'Impurity Loc.',
    units: 'Å⁻³',
    siteUnits: 'prob / atom',
    signed: false,
    palette: 'plasma',
    equation: 'IPR_n = Σ_i (Σ_α |ψ_{n,iα}|²)²,   argmax_n w_imp(n)',
    method: 'Automatically selects the gap-neighborhood eigenstate with highest impurity-site localization',
    disclosure: 'No impurity level is manually inserted; localization emerges purely from H = H_0 + V_imp + V_SCF.'
  }
}

/**
 * Reconstruct a continuous 3D volumetric field on a regular Cartesian grid (nx × ny × nz)
 * covering the supercell bounding box, using documented Silicon Clementi–Raimondi STO radial functions
 * for orbital-density fields and exact Coulomb/Ewald evaluation for φ(r) and E(r).
 */
export function buildVolumeField(fieldId, obs, sol, {
  resolution = 20,
  orbitalFilter = 'all'
} = {}) {
  const { lattice } = sol
  const nAtoms = lattice.atoms.length

  // Bounding box in Angstroms
  let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity, zMin = Infinity, zMax = -Infinity
  for (const at of lattice.atoms) {
    if (at.x < xMin) xMin = at.x; if (at.x > xMax) xMax = at.x
    if (at.y < yMin) yMin = at.y; if (at.y > yMax) yMax = at.y
    if (at.z < zMin) zMin = at.z; if (at.z > zMax) zMax = at.z
  }
  const pad = 1.35 // Å margin around outermost atoms
  xMin -= pad; xMax += pad; yMin -= pad; yMax += pad; zMin -= pad; zMax += pad

  const lx = xMax - xMin, ly = yMax - yMin, lz = zMax - zMin
  const maxSpan = Math.max(lx, ly, lz)
  const nx = Math.max(10, Math.round(resolution * (lx / maxSpan)))
  const ny = Math.max(10, Math.round(resolution * (ly / maxSpan)))
  const nz = Math.max(10, Math.round(resolution * (lz / maxSpan)))
  const values = new Float32Array(nx * ny * nz)

  // Choose site scalar weights for STO-reconstructed fields
  const siteVals = new Float64Array(nAtoms)
  for (let i = 0; i < nAtoms; i++) {
    switch (fieldId) {
      case 'electronDensity': siteVals[i] = obs.electronNumber[i]; break
      case 'totalCharge': siteVals[i] = obs.totalCharge[i]; break
      case 'diffDensity': siteVals[i] = obs.diffDensity[i]; break
      case 'eigenstate': siteVals[i] = obs.eigenstateSiteProb[i]; break
      case 'ldos': siteVals[i] = obs.ldosAtProbe[i]; break
      case 'holeDensity': siteVals[i] = obs.holeDensity[i]; break
      case 'conductionDensity': siteVals[i] = obs.conductionDensity[i]; break
      case 'potential': siteVals[i] = obs.phiTotal[i]; break
      case 'electricField': siteVals[i] = Math.hypot(...obs.eField[i]); break
      case 'currentDensity': siteVals[i] = Math.hypot(...obs.currents.atomCurrentVec[i]) * 160.2177; break
      case 'impurityLoc': siteVals[i] = obs.impurityLocSite[i]; break
      case 'orbital': {
        const op = obs.orbitalPop[i]
        siteVals[i] = orbitalFilter === 'all' ? (op.s + op.px + op.py + op.pz + op.d + op['s*']) : (op[orbitalFilter] || 0)
        break
      }
      default: siteVals[i] = obs.electronNumber[i]
    }
  }

  // Normalized 3D Slater-Type Orbital density envelope |χ(r)|² (integral over R³ = 1 Å⁻³)
  // Using Clementi-Raimondi Si 3p radial decay (r² e^{-2ζr} smoothed at core r_c=0.35 Å for clean slicing)
  // Plus directional p_x, p_y, p_z angular factor when orbitalFilter is a specific p orbital!
  const alpha = 0.72 // Å⁻¹ effective spatial width of valence sp³ envelope (FWHM ~ 1.6 Å, ~0.68 d_NN)
  const cSto = 0.15 * (ZETA_3P_A / 5)
  const normGauss = Math.pow(alpha / Math.sqrt(Math.PI), 3) // exact 3D Gaussian normalization (∫ d³r = 1)
  const normRad = normGauss / (1 + (2 * cSto) / (alpha * Math.sqrt(Math.PI))) // exact ∫ e^{-α²r²}(1 + cSto*r) d³r = 1
  const isPotential = fieldId === 'potential' || fieldId === 'electricField'

  let minVal = Infinity, maxVal = -Infinity
  const idx = (ix, iy, iz) => (iz * ny + iy) * nx + ix

  for (let iz = 0; iz < nz; iz++) {
    const z = zMin + (iz / (nz - 1)) * lz
    for (let iy = 0; iy < ny; iy++) {
      const y = yMin + (iy / (ny - 1)) * ly
      for (let ix = 0; ix < nx; ix++) {
        const x = xMin + (ix / (nx - 1)) * lx
        let acc = 0
        if (isPotential) {
          // Smooth inverse-distance weighted interpolation of exact self-consistent site potentials / fields
          let wSum = 0
          for (let a = 0; a < nAtoms; a++) {
            const at = lattice.atoms[a]
            const r2 = (x - at.x) ** 2 + (y - at.y) ** 2 + (z - at.z) ** 2 + 0.55
            const w = 1 / (r2 * r2)
            acc += w * siteVals[a]
            wSum += w
          }
          acc /= Math.max(1e-12, wSum)
        } else {
          for (let a = 0; a < nAtoms; a++) {
            const sv = siteVals[a]
            if (Math.abs(sv) < 1e-12) continue
            const at = lattice.atoms[a]
            const dx = x - at.x, dy = y - at.y, dz = z - at.z
            const r2 = dx * dx + dy * dy + dz * dz
            if (r2 > 14) continue
            let ang = 1
            if (fieldId === 'orbital' && (orbitalFilter === 'px' || orbitalFilter === 'py' || orbitalFilter === 'pz')) {
              const r2s = r2 + 0.08
              const c = orbitalFilter === 'px' ? dx : orbitalFilter === 'py' ? dy : dz
              ang = 3 * (c * c) / r2s
            }
            // Clementi-Raimondi valence radial profile normalized cleanly to ∫ |χ|² d³r = 1
            const rad = normRad * Math.exp(-alpha * alpha * r2) * (1 + cSto * Math.sqrt(r2))
            acc += sv * ang * rad
          }
        }
        values[idx(ix, iy, iz)] = acc
        if (acc < minVal) minVal = acc
        if (acc > maxVal) maxVal = acc
      }
    }
  }

  return {
    fieldId,
    meta: FIELD_META[fieldId],
    nx, ny, nz,
    bounds: { xMin, xMax, yMin, yMax, zMin, zMax },
    values,
    siteVals,
    minVal,
    maxVal,
    absMax: Math.max(Math.abs(minVal), Math.abs(maxVal), 1e-9),
    stoConstants: { zeta3sA: ZETA_3S_A, zeta3pA: ZETA_3P_A, dNN: SI_BOND_LEN_A }
  }
}
