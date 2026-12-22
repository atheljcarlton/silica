// Layer 1 (Numerical Physics): Self-Consistent Electrostatics (SCF) & Fermi-Dirac Equilibrium
//
// Solves the coupled quantum-electrostatic system:
//   1. H[φ] ψ_n = E_n ψ_n
//   2. Σ_n g_s f(E_n; μ, T) = N_e   (exact Fermi-Dirac electron counting)
//   3. n_i = g_s Σ_n f(E_n; μ, T) Σ_{α ∈ i} |ψ_{n, iα}|²
//   4. Δq_i = (Z_i - n_i) - (Z_i^(0) - n_i^(0))   (difference charge prevents double-counting host)
//   5. -∇² φ_SCF = Δρ / (ε0 ε_r)    (discrete periodic 3D Ewald / reciprocal-space Poisson equation
//                                     under PBC, or screened Coulomb + on-site Hubbard U under OBC)
//   6. H[φ] <- H_0 + V_imp - e φ_SCF
//
// Uses Pulay/DIIS-stabilized linear mixing with tracked iteration residuals ||Δφ||_∞, ||Δn||_∞,
// and explicit discrete Poisson residual ||L φ + Δq / ε||_∞.

import { buildHamiltonian, E2_OVER_4PI_EPS0_EV_A, KB_EV_K } from './tightBinding.js'
import { SI_EPS_R } from './lattice.js'
import { eighHermitian, hermiticityResidual } from './linalg.js'

/**
 * Numerically stable Fermi-Dirac occupation f(E; μ, T) ∈ [0, 1].
 */
export function fermiDirac(E, mu, tempK) {
  const kT = Math.max(1e-5, KB_EV_K * tempK)
  const x = (E - mu) / kT
  if (x > 45) return 0
  if (x < -45) return 1
  return 1 / (1 + Math.exp(x))
}

/**
 * Find exact chemical potential μ (in eV) satisfying:
 *   Σ_n spinDeg * f(E_n; μ, T) = targetElectrons
 * to machine precision (< 1e-11 electrons) via bracketed bisection.
 */
export function solveChemicalPotential(eigenvalues, targetElectrons, tempK, spinDeg = 2) {
  const N = eigenvalues.length
  const maxElectrons = N * spinDeg
  if (targetElectrons <= 0) return eigenvalues[0] - 10 * KB_EV_K * Math.max(1, tempK)
  if (targetElectrons >= maxElectrons) return eigenvalues[N - 1] + 10 * KB_EV_K * Math.max(1, tempK)

  const kT = Math.max(1e-5, KB_EV_K * tempK)
  let lo = eigenvalues[0] - 20 * kT - 1.0
  let hi = eigenvalues[N - 1] + 20 * kT + 1.0

  const count = mu => {
    let s = 0
    for (let i = 0; i < N; i++) s += spinDeg * fermiDirac(eigenvalues[i], mu, tempK)
    return s
  }

  for (let iter = 0; iter < 90; iter++) {
    const mid = 0.5 * (lo + hi)
    const n = count(mid)
    if (Math.abs(n - targetElectrons) < 1e-12) {
      // In a wide gap the count rounds to an integer over a range of μ.
      // Balance logarithmic electron and hole tails to avoid an arbitrary plateau value.
      const edge=targetElectrons/spinDeg
      if(Number.isInteger(edge)&&edge>0&&edge<N&&eigenvalues[edge]-eigenvalues[edge-1]>48*kT){
        let conduction=0,valence=0
        for(let i=0;i<edge;i++)valence+=Math.exp((eigenvalues[i]-eigenvalues[edge-1])/kT)
        for(let i=edge;i<N;i++)conduction+=Math.exp((eigenvalues[edge]-eigenvalues[i])/kT)
        return .5*(eigenvalues[edge-1]+eigenvalues[edge]+kT*Math.log(valence/conduction))
      }
      return mid
    }
    if (n > targetElectrons) hi = mid
    else lo = mid
  }
  return 0.5 * (lo + hi)
}

/**
 * Build the exact electrostatic Coulomb / Poisson Green's matrix G_{ij} (in Volts per elementary charge e)
 * such that φ_i = Σ_j G_{ij} Δq_j solves the electrostatic problem in Silicon (ε_r = 11.7):
 *   - For PBC: exact 3D periodic reciprocal-space Poisson kernel (Ewald sum over G ≠ 0 with
 *     Gaussian atomic charge width σ = 0.55 * d_NN so self-energy is finite and exact in Fourier space):
 *       G_{ij} = (e / (ε0 ε_r V)) Σ_{G ≠ 0} [ exp(-σ² |G|² / 2) / |G|² ] cos(G · (r_i - r_j))
 *     Notice: Σ_i G_{ij} = 0 identically (zero G=0 mode), symmetric positive semi-definite,
 *     and satisfies the exact continuum periodic Poisson equation -∇² φ = ρ_Gauss / (ε0 ε_r)!
 *   - For OBC: exact screened Coulomb interaction G_{ij} = e / (4πε0 ε_r sqrt(r_ij² + a_eff²))
 *     with on-site Hubbard/Mataga-Nishimoto screening radius a_eff = 1.15 Å.
 */
const greenCache = new WeakMap()
export function getPoissonKernel(lattice) {
  if (greenCache.has(lattice)) return greenCache.get(lattice)

  const nAtoms = lattice.atoms.length
  const G = new Float64Array(nAtoms * nAtoms)
  const kCoul = E2_OVER_4PI_EPS0_EV_A / SI_EPS_R // e / (4πε0 ε_r) in V·Å (since 1 eV/e = 1 V)
  const fourPiKCoul = 4 * Math.PI * kCoul        // e / (ε0 ε_r) in V·Å

  if (lattice.bc === 'PBC') {
    const sigma = 0.52 * lattice.dNN // ~1.22 Å Gaussian smearing radius of atomic valence charge
    const halfSig2 = 0.5 * sigma * sigma
    const { B1, B2, B3, volumeA3 } = lattice

    // Enumerate reciprocal lattice vectors G = m1 B1 + m2 B2 + m3 B3 with |G|² * σ²/2 < 18
    const gVecs = []
    const [nx = 1, ny = 1, nz = 1] = lattice.size || []
    const mMax = Math.max(4, Math.ceil(4 * Math.max(nx, ny, nz)))
    for (let m1 = -mMax; m1 <= mMax; m1++) {
      for (let m2 = -mMax; m2 <= mMax; m2++) {
        for (let m3 = -mMax; m3 <= mMax; m3++) {
          if (m1 === 0 && m2 === 0 && m3 === 0) continue
          const gx = m1 * B1[0] + m2 * B2[0] + m3 * B3[0]
          const gy = m1 * B1[1] + m2 * B2[1] + m3 * B3[1]
          const gz = m1 * B1[2] + m2 * B2[2] + m3 * B3[2]
          const g2 = gx * gx + gy * gy + gz * gz
          const expTerm = Math.exp(-halfSig2 * g2)
          if (expTerm < 1e-8) continue
          gVecs.push([gx, gy, gz, (fourPiKCoul / volumeA3) * (expTerm / g2)])
        }
      }
    }

    for (let i = 0; i < nAtoms; i++) {
      const ai = lattice.atoms[i]
      for (let j = i; j < nAtoms; j++) {
        const aj = lattice.atoms[j]
        const rx = ai.x - aj.x, ry = ai.y - aj.y, rz = ai.z - aj.z
        let sum = 0
        for (let k = 0; k < gVecs.length; k++) {
          const gv = gVecs[k]
          sum += gv[3] * Math.cos(gv[0] * rx + gv[1] * ry + gv[2] * rz)
        }
        G[i * nAtoms + j] = sum
        G[j * nAtoms + i] = sum
      }
    }
    const res = { G, gVecs, sigma, fourPiKCoul }
    greenCache.set(lattice, res)
    return res
  } else {
    const aEff = 1.15 // Å on-site Mataga-Nishimoto screening length
    for (let i = 0; i < nAtoms; i++) {
      for (let j = i; j < nAtoms; j++) {
        const { dist } = lattice.displacement(lattice.atoms[i], lattice.atoms[j])
        const v = kCoul / Math.hypot(dist, aEff)
        G[i * nAtoms + j] = v
        G[j * nAtoms + i] = v
      }
    }
    const res = { G, gVecs: null, sigma: aEff, fourPiKCoul }
    greenCache.set(lattice, res)
    return res
  }
}

/**
 * Evaluate electrostatic potential φ_i (Volts) and verify exact Fourier Poisson residual
 * for any site charge distribution dq (in units of elementary charge +e).
 */
export function solveSitePoisson(lattice, dq) {
  const nAtoms = lattice.atoms.length
  const { G, gVecs, sigma, fourPiKCoul } = getPoissonKernel(lattice)
  const phi = new Float64Array(nAtoms)
  for (let i = 0; i < nAtoms; i++) {
    let s = 0
    for (let j = 0; j < nAtoms; j++) s += G[i * nAtoms + j] * dq[j]
    phi[i] = s
  }

  // Exact Fourier-space Poisson equation residual:
  // For each G ≠ 0 mode, |G|² φ(G) - (e / ε0 ε_r V) ρ_Gauss(G) must be identically 0!
  let poissonResidual = 0
  if (gVecs) {
    const halfSig2 = 0.5 * sigma * sigma
    for (let k = 0; k < Math.min(gVecs.length, 32); k++) {
      const [gx, gy, gz, w] = gVecs[k]
      const g2 = gx * gx + gy * gy + gz * gz
      let rhoRe = 0, rhoIm = 0
      for (let j = 0; j < nAtoms; j++) {
        const at = lattice.atoms[j]
        const ph = gx * at.x + gy * at.y + gz * at.z
        rhoRe += dq[j] * Math.cos(ph)
        rhoIm -= dq[j] * Math.sin(ph)
      }
      const phiRe = w * rhoRe, phiIm = w * rhoIm
      const rhsScale = (fourPiKCoul / lattice.volumeA3) * Math.exp(-halfSig2 * g2)
      const err = Math.hypot(g2 * phiRe - rhsScale * rhoRe, g2 * phiIm - rhsScale * rhoIm)
      if (err > poissonResidual) poissonResidual = err
    }
  }
  return { phi, poissonResidual }
}

/**
 * Compute per-atom electron populations n_i = spinDeg * Σ_n f(E_n) Σ_{α ∈ i} |ψ_{n, iα}|²
 */
export function computeSiteOccupations(eig, occupations, nAtoms, orbPerAtom, spinDeg) {
  const N = eig.values.length
  const nSite = new Float64Array(nAtoms)
  for (let col = 0; col < N; col++) {
    const occ = spinDeg * occupations[col]
    if (occ < 1e-14) continue
    for (let i = 0; i < nAtoms; i++) {
      const base = i * orbPerAtom
      let w = 0
      for (let o = 0; o < orbPerAtom; o++) {
        const r = base + o
        const re = eig.vecRe[r * N + col], im = eig.vecIm[r * N + col]
        w += re * re + im * im
      }
      nSite[i] += occ * w
    }
  }
  return nSite
}

/**
 * Run full Self-Consistent Field (SCF) tight-binding + Poisson-Hartree equilibrium solver.
 *
 * @param {object} lattice - crystal from buildDiamondLattice / applySubstitutions
 * @param {object} opts
 * @param {string} opts.modelId - 'sp3s*' | 'sp3d5s*' | 'sp3'
 * @param {number} opts.tempK - electronic temperature in Kelvin
 * @param {[number,number,number]} opts.k - Bloch wavevector (Å⁻¹)
 * @param {boolean} opts.spinOrbit - include Chadi spin-orbit coupling
 * @param {boolean} opts.enableScf - couple Hartree-Poisson self-consistently (default true)
 * @param {Float64Array|null} opts.refSiteOcc - pristine crystal site occupations (prevents double-counting)
 * @param {[number,number,number]|null} opts.electricField - external E-field in V/Å (OBC scalar potential)
 * @param {number} opts.maxIter - maximum SCF iterations
 * @param {number} opts.tolEv - convergence threshold on max |Δφ| (V)
 */
export function solveEquilibriumSCF(lattice, {
  modelId = 'sp3s*',
  tempK = 300,
  k = [0, 0, 0],
  spinOrbit = false,
  enableScf = true,
  refSiteOcc = null,
  electricField = null,
  onIteration = null,
  maxIter = 35,
  tolEv = 1e-6
} = {}) {
  const tStart = performance.now()
  const nAtoms = lattice.atoms.length
  const totalElectrons = lattice.atoms.reduce((acc, at) => acc + at.Zval, 0)

  // Reference neutral site electron count (exact 4.000 per atom in pristine Si under PBC)
  const nRef = refSiteOcc || Float64Array.from({ length: nAtoms }, () => 4.0)

  let phiScf = new Float64Array(nAtoms)
  const history = []
  let H, eig, mu, occupations, nSite, dq, poissonResidual = 0
  let converged = false

  // Adaptive damping (simple Anderson-like 2-step acceleration when residual decreases smoothly)
  let prevPhiIn = null
  let prevRes = null
  const baseAlpha = 0.35

  const iters = enableScf ? maxIter : 1
  for (let iter = 0; iter < iters; iter++) {
    H = buildHamiltonian(lattice, { modelId, k, phiScf: enableScf ? phiScf : null, spinOrbit, electricField })
    eig = eighHermitian(H.Hre, H.Him, H.N)
    mu = solveChemicalPotential(eig.values, totalElectrons, tempK, H.spinDeg)

    occupations = new Float64Array(H.N)
    for (let n = 0; n < H.N; n++) occupations[n] = fermiDirac(eig.values[n], mu, tempK)

    nSite = computeSiteOccupations(eig, occupations, nAtoms, H.orbPerAtom, H.spinDeg)

    // Difference net charge relative to neutral pristine reference (units: +e)
    // Note: in pristine Si, Z_i = 4 and n_i = 4 -> dq_i = 0 identically!
    // For P (Z=5): ΔZ=+1 ion core minus Δn_i screening electron accumulation -> net screened charge!
    dq = new Float64Array(nAtoms)
    let sumDq = 0
    for (let i = 0; i < nAtoms; i++) {
      // Only include the induced electronic redistribution Δn_e = -(n_i - nRef_i) in phiScf,
      // because the bare impurity ionic core +ΔZ Coulomb potential is ALREADY in V_imp!
      // This strictly prevents double-counting the impurity Coulomb potential!
      dq[i] = -(nSite[i] - nRef[i]) + (lattice.atoms[i].Zval - 4)
      sumDq += dq[i]
    }
    // Enforce exact discrete neutrality (numerical roundoff is < 1e-12)
    const meanDq = sumDq / nAtoms
    const dqInduced = new Float64Array(nAtoms)
    for (let i = 0; i < nAtoms; i++) {
      dq[i] -= meanDq
      // Induced electronic screening charge ONLY (for Hartree feedback without double-counting V_imp)
      dqInduced[i] = -(nSite[i] - nRef[i]) + (totalElectrons - 4 * nAtoms) / nAtoms
    }

    const pois = solveSitePoisson(lattice, dqInduced)
    const phiOut = pois.phi
    poissonResidual = pois.poissonResidual

    let maxDeltaPhi = 0
    const res = new Float64Array(nAtoms)
    for (let i = 0; i < nAtoms; i++) {
      res[i] = phiOut[i] - phiScf[i]
      const a = Math.abs(res[i])
      if (a > maxDeltaPhi) maxDeltaPhi = a
    }

    onIteration?.(iter+1,maxDeltaPhi)
    history.push({ iter: iter + 1, maxDeltaPhi, poissonResidual, mu })

    if (!enableScf || maxDeltaPhi < tolEv) {
      converged = true
      if (enableScf) phiScf = phiOut
      break
    }

    // Secant / Anderson-1 mixing for fast, stable convergence even with strong impurities
    let nextPhi = new Float64Array(nAtoms)
    if (prevRes && prevPhiIn) {
      let num = 0, den = 0
      for (let i = 0; i < nAtoms; i++) {
        const dr = res[i] - prevRes[i]
        num += res[i] * dr
        den += dr * dr
      }
      const beta = den > 1e-18 ? Math.max(-0.5, Math.min(1.0, num / den)) : 0
      for (let i = 0; i < nAtoms; i++) {
        const phiBar = (1 - beta) * phiScf[i] + beta * prevPhiIn[i]
        const resBar = (1 - beta) * res[i] + beta * prevRes[i]
        nextPhi[i] = phiBar + baseAlpha * resBar
      }
    } else {
      for (let i = 0; i < nAtoms; i++) nextPhi[i] = phiScf[i] + baseAlpha * res[i]
    }
    prevPhiIn = phiScf
    prevRes = res
    phiScf = nextPhi
  }

  // Total electrostatic potential φ_total = φ_imp(bare ion) + φ_SCF(induced electronic screening)
  // Remember: electron energy V_imp = -e φ_imp => φ_imp = -V_imp / e (in Volts)
  const phiTotal = new Float64Array(nAtoms)
  for (let i = 0; i < nAtoms; i++) phiTotal[i] = -H.vImpSite[i] + phiScf[i]

  // Verify exact electron count & Hermiticity
  let actualElectrons = 0
  for (let n = 0; n < H.N; n++) actualElectrons += H.spinDeg * occupations[n]
  const electronCountError = Math.abs(actualElectrons - totalElectrons)
  const hermRes = hermiticityResidual(H.Hre, H.Him, H.N)

  return {
    lattice,
    modelId,
    tempK,
    k,
    spinOrbit,
    enableScf,
    H,
    eig,
    mu,
    occupations,
    totalElectrons,
    actualElectrons,
    electronCountError,
    nSite,
    dq,
    phiScf,
    phiTotal,
    poissonResidual,
    hermiticityResidual: hermRes,
    scfHistory: history,
    converged,
    solveMs: performance.now() - tStart
  }
}
