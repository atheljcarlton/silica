// Layer 1 (Numerical Physics): Literature-Calibrated Silicon Tight-Binding Hamiltonians
//
// Models implemented (all nearest-neighbor orthogonal Slater-Koster basis, energies in eV):
//   1. 'sp3d5s*' — Boykin, Klimeck & Oyafuso, Phys. Rev. B 69, 115201 (2004).
//      10 orbitals/atom: [s, px, py, pz, dxy, dyz, dzx, dx2-y2, d3z2-r2, s*].
//      Reproduces experimental indirect bandgap Eg = 1.13 eV at k_min ≈ 0.81 X,
//      electron effective masses (m_l* ≈ 0.92 m0, m_t* ≈ 0.19 m0), and valence masses.
//      Optional spin-orbit coupling Δ_SO/3 = 0.01989 eV (20 spin-orbitals/atom).
//   2. 'sp3s*'   — Vogl, Hjalmarson & Dow, J. Phys. Chem. Solids 44, 365 (1983).
//      5 orbitals/atom: [s, px, py, pz, s*].
//      Reproduces Silicon's indirect Δ conduction minimum (Eg ≈ 1.17 eV at ~0.81 X)
//      at 1/8 the dense matrix cost of sp3d5s*, ideal for interactive supercell SCF.
//      Limitation disclosed: lacks d orbitals, so transverse conduction mass m_t* is heavier
//      than experiment (~0.24 vs 0.19 m0) and higher X1/L1 conduction valleys are less accurate.
//   3. 'sp3'     — Chadi & Cohen, Phys. Status Solidi (b) 68, 405 (1975).
//      4 orbitals/atom: [s, px, py, pz]. Teaching / debugging model.
//      Limitation disclosed: reproduces valence bands well, but WITHOUT s* or d orbitals
//      cannot bend the Δ1 conduction band down to form Silicon's indirect 1.12 eV gap.

import { buildDiamondLattice, SI_LATTICE_CONST_A, SI_EPS_R } from './lattice.js'
import { eighHermitian, denseToCSR } from './linalg.js'

// Physical constants (CODATA 2018)
export const HBAR_EV_FS = 0.6582119569       // ħ in eV·fs
export const E2_OVER_4PI_EPS0_EV_A = 14.399645478 // e² / (4πε0) in eV·Å
export const KB_EV_K = 8.617333262e-5        // k_B in eV/K
export const HBAR2_OVER_2M0_EV_A2 = 3.80998212 // ħ² / (2 m0) in eV·Å²

export const ORBITAL_LISTS = {
  'sp3':     ['s', 'px', 'py', 'pz'],
  'sp3s*':   ['s', 'px', 'py', 'pz', 's*'],
  'sp3d5s*': ['s', 'px', 'py', 'pz', 'dxy', 'dyz', 'dzx', 'dx2y2', 'd3z2r2', 's*']
}

export const TB_MODELS = {
  'sp3d5s*': {
    id: 'sp3d5s*',
    name: 'Boykin–Klimeck–Oyafuso (2004) sp³d⁵s*',
    citation: 'T. B. Boykin, G. Klimeck & F. Oyafuso, Phys. Rev. B 69, 115201 (2004)',
    orbitals: ORBITAL_LISTS['sp3d5s*'],
    nOrb: 10,
    capabilities: 'Reproduces Si indirect gap (1.13 eV at ~0.81 X), longitudinal/transverse electron masses (m_l*, m_t*), heavy/light/split-off valence bands, and full Brillouin-zone dispersion.',
    limitations: 'Nearest-neighbor orthogonal basis; atomic orbital wavefunctions are not explicitly orthogonalized in real space (STO projection is an approximation for continuous-space rendering).',
    // Onsite energies (eV)
    onsite: { s: -2.15168, p: 4.22925, d: 13.78950, 's*': 19.11650 },
    lambdaSO: 0.01989, // Chadi spin-orbit parameter λ = Δ_SO / 3 (eV)
    // Two-center Slater-Koster nearest-neighbor hopping integrals (eV)
    sk: {
      ss_s:  -1.95933,
      s1s1_s: -4.24135,
      ss1_s:  -1.52230,
      sp_s:    3.02562,
      s1p_s:   3.15565,
      sd_s:   -2.28485,
      s1d_s:  -0.80993,
      pp_s:    4.10364,
      pp_p:   -1.51801,
      pd_s:   -1.35554,
      pd_p:    2.52261,
      dd_s:   -1.68136,
      dd_p:    2.58880,
      dd_d:   -1.81400
    }
  },
  'sp3s*': {
    id: 'sp3s*',
    name: 'Vogl–Hjalmarson–Dow (1983) sp³s*',
    citation: 'P. Vogl, H. P. Hjalmarson & J. D. Dow, J. Phys. Chem. Solids 44, 365 (1983)',
    orbitals: ORBITAL_LISTS['sp3s*'],
    nOrb: 5,
    capabilities: 'Reproduces Si indirect bandgap (1.17 eV near 0.81 X) and valence band structure accurately with 5 orbitals/atom (ideal for fast interactive supercell SCF).',
    limitations: 'Omits 3d orbitals; conduction transverse effective mass m_t* is less accurate than sp³d⁵s* and high-energy X/L conduction valleys deviate from experiment.',
    // Exact conversion of Vogl's 4-bond V parameters to single-bond Slater-Koster integrals:
    // V_ss_s = -8.30 / 4 = -2.075, V_sp_s = (sqrt(3)/4)*5.7292 = 2.480816,
    // V_s*p_s = (sqrt(3)/4)*5.3749 = 2.327400, V_pp_s = (1.715 + 2*4.575)/4 = 2.71625, V_pp_p = (1.715 - 4.575)/4 = -0.715
    onsite: { s: -4.20, p: 1.715, 's*': 6.685 },
    lambdaSO: 0.015, // Chadi (1977) PRB 16, 790
    sk: {
      ss_s:  -2.075,
      s1s1_s: 0,
      ss1_s:  0,
      sp_s:   (Math.sqrt(3) / 4) * 5.7292,
      s1p_s:  (Math.sqrt(3) / 4) * 5.3749,
      pp_s:   (1.715 + 2 * 4.575) / 4,
      pp_p:   (1.715 - 4.575) / 4
    }
  },
  'sp3': {
    id: 'sp3',
    name: 'Chadi–Cohen (1975) sp³ (Teaching Model)',
    citation: 'D. J. Chadi & M. L. Cohen, Phys. Status Solidi (b) 68, 405 (1975)',
    orbitals: ORBITAL_LISTS['sp3'],
    nOrb: 4,
    capabilities: 'Minimal 4-orbital bonding/antibonding basis; reproduces Silicon valence band width and tetrahedral sp³ hybridization clearly for pedagogical debugging.',
    limitations: 'CANNOT reproduce Silicon’s indirect 1.12 eV Δ conduction minimum (yields an unphysically large gap > 3 eV) because excited s*/d states are omitted.',
    // E_p - E_s = 7.20 eV, V_ss = -8.13, V_sp = 5.88, V_xx = 3.17, V_xy = 7.51
    onsite: { s: -4.03, p: 3.17 },
    lambdaSO: 0.015,
    sk: {
      ss_s:  -8.13 / 4,
      sp_s:  (Math.sqrt(3) / 4) * 5.88,
      pp_s:  (3.17 + 2 * 7.51) / 4,
      pp_p:  (3.17 - 7.51) / 4
    }
  }
}

/**
 * Calibrated substitutional impurity central-cell potentials (eV) for P and B in Si.
 * Provenance:
 *   - Screened Coulomb tail: V_c(r) = -ΔZ * e² / (4πε0 ε_r r) with ε_r = 11.7 (Si static dielectric).
 *   - Central-cell on-site shift U0 on the substitutional site (Martins, Boykin, Klimeck & Koiller,
 *     Phys. Rev. B 72, 035214 (2005); Rahman et al., Phys. Rev. Lett. 99, 036403 (2007);
 *     Hjalmarson et al., Phys. Rev. Lett. 44, 810 (1980)).
 *   - Fitting targets: experimental isolated impurity ionization energies in bulk Si:
 *     P donor E_b = 45.5 meV (1s A1 state), B acceptor E_b = 45.0 meV.
 *   - Important disclosure: in small periodic supercells (16–64 atoms), effective dopant density
 *     is ~10²¹ cm⁻³ (above the Mott transition n_c ≈ 3.7×10¹⁸ cm⁻³), so impurity wavefunctions
 *     overlap their periodic images and form an impurity band / resonant state rather than an
 *     isolated 25 Å Bohr-radius hydrogenic bound state.
 */
export const IMPURITY_PARAMS = {
  P: {
    symbol: 'P',
    name: 'Phosphorus (Group V Donor)',
    Zval: 5,
    deltaZ: +1,
    // Attractive central-cell shift on substitutional P site (eV): P atomic 3s/3p lie deeper than Si
    // (Vogl/Hjalmarson chemical trend: ΔE_s ≈ -3.6 eV, ΔE_p ≈ -1.8 eV; screened cutoff U0 ≈ -2.6 eV)
    U0_s: -3.20,
    U0_p: -1.65,
    U0_other: -1.65,
    expBindingMeV: 45.5,
    provenance: 'Screened Coulomb (-e²/4πε0ε_r r) + central-cell shift calibrated to P 3s/3p chemical trend (Hjalmarson 1980; Martins et al. PRB 2005; Rahman et al. PRL 2007). Target: isolated P 1s(A1) E_b = 45.5 meV.'
  },
  B: {
    symbol: 'B',
    name: 'Boron (Group III Acceptor)',
    Zval: 3,
    deltaZ: -1,
    // Repulsive central-cell shift on substitutional B site (eV): B core has ΔZ = -1
    U0_s: +2.60,
    U0_p: +1.45,
    U0_other: +1.45,
    expBindingMeV: 45.0,
    provenance: 'Screened Coulomb (+e²/4πε0ε_r r) + central-cell shift calibrated to B 2s/2p chemical trend relative to Si (Hjalmarson 1980; Martins et al. PRB 2005). Target: isolated B acceptor E_b = 45.0 meV.'
  }
}

/**
 * Exact Slater-Koster two-center hopping block H_{ij} (nOrb × nOrb) from atom i to atom j
 * along unit direction cosines (l, m, n) = (r_j - r_i) / |r_j - r_i|.
 * Follows Slater & Koster, Phys. Rev. 94, 1498 (1954), Table I, verbatim!
 *
 * Parity rule: <α_i | H | β_j>(d) = (-1)^{l_α + l_β} <β_i | H | α_j>(d),
 * and reversing bond direction d -> -d flips sign when l_α + l_β is odd.
 */
export function slaterKosterBlock(modelId, l, m, n) {
  const model = TB_MODELS[modelId]
  const nOrb = model.nOrb
  const sk = model.sk
  const M = new Float64Array(nOrb * nOrb)
  const set = (r, c, v) => { M[r * nOrb + c] = v }

  // Index map:
  // 'sp3':     0:s, 1:px, 2:py, 3:pz
  // 'sp3s*':   0:s, 1:px, 2:py, 3:pz, 4:s*
  // 'sp3d5s*': 0:s, 1:px, 2:py, 3:pz, 4:dxy, 5:dyz, 6:dzx, 7:dx2-y2, 8:d3z2-r2, 9:s*
  const s1Idx = modelId === 'sp3s*' ? 4 : modelId === 'sp3d5s*' ? 9 : -1

  // s - s
  set(0, 0, sk.ss_s)

  // s - p and p - s (opposite sign since l_s + l_p = 1 is odd)
  set(0, 1, l * sk.sp_s); set(0, 2, m * sk.sp_s); set(0, 3, n * sk.sp_s)
  set(1, 0, -l * sk.sp_s); set(2, 0, -m * sk.sp_s); set(3, 0, -n * sk.sp_s)

  // p - p
  const dpp = sk.pp_s - sk.pp_p
  set(1, 1, l * l * sk.pp_s + (1 - l * l) * sk.pp_p)
  set(2, 2, m * m * sk.pp_s + (1 - m * m) * sk.pp_p)
  set(3, 3, n * n * sk.pp_s + (1 - n * n) * sk.pp_p)
  set(1, 2, l * m * dpp); set(2, 1, l * m * dpp)
  set(1, 3, l * n * dpp); set(3, 1, l * n * dpp)
  set(2, 3, m * n * dpp); set(3, 2, m * n * dpp)

  // s* couplings (present in sp3s* and sp3d5s*)
  if (s1Idx >= 0) {
    set(s1Idx, s1Idx, sk.s1s1_s || 0)
    set(0, s1Idx, sk.ss1_s || 0)
    set(s1Idx, 0, sk.ss1_s || 0)
    set(s1Idx, 1, l * sk.s1p_s); set(s1Idx, 2, m * sk.s1p_s); set(s1Idx, 3, n * sk.s1p_s)
    set(1, s1Idx, -l * sk.s1p_s); set(2, s1Idx, -m * sk.s1p_s); set(3, s1Idx, -n * sk.s1p_s)
  }

  // d-orbital couplings (Slater-Koster 1954 Table I, exact for all 5 real cubic harmonics)
  if (modelId === 'sp3d5s*') {
    const s3 = Math.sqrt(3)
    const l2 = l * l, m2 = m * m, n2 = n * n
    const u = l2 - m2
    const w = n2 - 0.5 * (l2 + m2)

    // s - d and d - s (l_s + l_d = 2 is even -> symmetric!)
    const sd = [
      s3 * l * m * sk.sd_s,
      s3 * m * n * sk.sd_s,
      s3 * n * l * sk.sd_s,
      0.5 * s3 * u * sk.sd_s,
      w * sk.sd_s
    ]
    const s1d = [
      s3 * l * m * sk.s1d_s,
      s3 * m * n * sk.s1d_s,
      s3 * n * l * sk.s1d_s,
      0.5 * s3 * u * sk.s1d_s,
      w * sk.s1d_s
    ]
    for (let k = 0; k < 5; k++) {
      set(0, 4 + k, sd[k]); set(4 + k, 0, sd[k])
      set(s1Idx, 4 + k, s1d[k]); set(4 + k, s1Idx, s1d[k])
    }

    // p - d and d - p (l_p + l_d = 3 is odd -> E_{d,p}(d) = -E_{p,d}(d)!)
    const pds = sk.pd_s, pdp = sk.pd_p
    const cpd = s3 * pds - 2 * pdp
    const pd = [
      // px with [xy, yz, zx, x2-y2, 3z2-r2]
      [
        l * l * m * cpd + m * pdp,
        l * m * n * cpd,
        l * l * n * cpd + n * pdp,
        0.5 * s3 * l * u * pds + l * (1 - u) * pdp,
        l * w * pds - s3 * l * n2 * pdp
      ],
      // py with [xy, yz, zx, x2-y2, 3z2-r2]
      [
        m * m * l * cpd + l * pdp,
        m * m * n * cpd + n * pdp,
        l * m * n * cpd,
        0.5 * s3 * m * u * pds - m * (1 + u) * pdp,
        m * w * pds - s3 * m * n2 * pdp
      ],
      // pz with [xy, yz, zx, x2-y2, 3z2-r2]
      [
        l * m * n * cpd,
        n * n * m * cpd + m * pdp,
        n * n * l * cpd + l * pdp,
        0.5 * s3 * n * u * pds - n * u * pdp,
        n * w * pds + s3 * n * (l2 + m2) * pdp
      ]
    ]
    for (let p = 0; p < 3; p++) {
      for (let k = 0; k < 5; k++) {
        set(1 + p, 4 + k, pd[p][k])
        set(4 + k, 1 + p, -pd[p][k])
      }
    }

    // d - d (l_d + l_d = 4 is even -> symmetric block!)
    const dds = sk.dd_s, ddp = sk.dd_p, ddd = sk.dd_d
    // Diagonal d-d
    const dd_xy_xy = 3 * l2 * m2 * dds + (l2 + m2 - 4 * l2 * m2) * ddp + (n2 + l2 * m2) * ddd
    const dd_yz_yz = 3 * m2 * n2 * dds + (m2 + n2 - 4 * m2 * n2) * ddp + (l2 + m2 * n2) * ddd
    const dd_zx_zx = 3 * n2 * l2 * dds + (n2 + l2 - 4 * n2 * l2) * ddp + (m2 + n2 * l2) * ddd
    const dd_u_u = 0.75 * u * u * dds + (l2 + m2 - u * u) * ddp + (n2 + 0.25 * u * u) * ddd
    const dd_w_w = w * w * dds + 3 * n2 * (l2 + m2) * ddp + 0.75 * (l2 + m2) * (l2 + m2) * ddd

    // Off-diagonal d-d (Slater-Koster 1954 Table I)
    const dd_xy_yz = 3 * l * m2 * n * dds + l * n * (1 - 4 * m2) * ddp + l * n * (m2 - 1) * ddd
    const dd_xy_zx = 3 * l2 * m * n * dds + m * n * (1 - 4 * l2) * ddp + m * n * (l2 - 1) * ddd
    const dd_yz_zx = 3 * l * m * n2 * dds + l * m * (1 - 4 * n2) * ddp + l * m * (n2 - 1) * ddd

    const dd_xy_u = 1.5 * l * m * u * dds - 2 * l * m * u * ddp + 0.5 * l * m * u * ddd
    const dd_yz_u = 1.5 * m * n * u * dds - m * n * (1 + 2 * u) * ddp + m * n * (1 + 0.5 * u) * ddd
    const dd_zx_u = 1.5 * n * l * u * dds + n * l * (1 - 2 * u) * ddp - n * l * (1 - 0.5 * u) * ddd

    const dd_xy_w = s3 * l * m * w * dds - 2 * s3 * l * m * n2 * ddp + 0.5 * s3 * l * m * (1 + n2) * ddd
    const dd_yz_w = s3 * m * n * w * dds + s3 * m * n * (l2 + m2 - n2) * ddp - 0.5 * s3 * m * n * (l2 + m2) * ddd
    const dd_zx_w = s3 * n * l * w * dds + s3 * n * l * (l2 + m2 - n2) * ddp - 0.5 * s3 * n * l * (l2 + m2) * ddd

    const dd_u_w = 0.5 * s3 * u * w * dds - s3 * n2 * u * ddp + 0.25 * s3 * (1 + n2) * u * ddd

    const ddMat = [
      [dd_xy_xy, dd_xy_yz, dd_xy_zx, dd_xy_u, dd_xy_w],
      [dd_xy_yz, dd_yz_yz, dd_yz_zx, dd_yz_u, dd_yz_w],
      [dd_xy_zx, dd_yz_zx, dd_zx_zx, dd_zx_u, dd_zx_w],
      [dd_xy_u,  dd_yz_u,  dd_zx_u,  dd_u_u,  dd_u_w],
      [dd_xy_w,  dd_yz_w,  dd_zx_w,  dd_u_w,  dd_w_w]
    ]
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) set(4 + r, 4 + c, ddMat[r][c])
    }
  }

  return M
}

/**
 * Compute bare substitutional impurity potential V_imp(i, orb) on each atom i (in eV):
 *   - Screened Coulomb tail for r > 0 using minimum-image distance in Si (ε_r = 11.7)
 *   - Calibrated central-cell shift U0 at the impurity site (r = 0)
 * Note: For PBC neutrality, the mean shift across all atoms is subtracted from the long-range
 * Coulomb tail only (zeroing the divergent G=0 component while preserving relative potentials).
 */
export function computeImpurityPotential(lattice, modelId) {
  const nAtoms = lattice.atoms.length
  const model = TB_MODELS[modelId]
  const nOrb = model.nOrb
  const vImpOrb = new Float64Array(nAtoms * nOrb)
  const vImpSite = new Float64Array(nAtoms) // bare Coulomb + mean central-cell per site

  const impurities = lattice.atoms.filter(at => at.species !== 'Si')
  if (!impurities.length) return { vImpOrb, vImpSite }

  const kCoul = E2_OVER_4PI_EPS0_EV_A / SI_EPS_R // 1.23074 eV·Å in silicon

  for (const imp of impurities) {
    const p = IMPURITY_PARAMS[imp.species]
    if (!p) continue
    // Long-range screened Coulomb potential on all other atoms (for an electron of charge -e,
    // a donor ΔZ=+1 creates an attractive negative potential V_e = -ΔZ * kCoul / r)
    const tail = new Float64Array(nAtoms)
    let sumTail = 0
    for (let i = 0; i < nAtoms; i++) {
      if (i === imp.id) continue
      const { dist } = lattice.displacement(imp, lattice.atoms[i])
      // Thomas-Fermi mild screening at large r (optional neutral periodic damping)
      tail[i] = -(p.deltaZ * kCoul) / Math.max(0.5, dist)
      sumTail += tail[i]
    }
    const meanTail = lattice.bc === 'PBC' ? sumTail / nAtoms : 0
    for (let i = 0; i < nAtoms; i++) {
      const base = i * nOrb
      if (i === imp.id) {
        // Central-cell shift U0 (minus PBC G=0 offset)
        for (let o = 0; o < nOrb; o++) {
          const orbName = model.orbitals[o]
          const u0 = orbName === 's' ? p.U0_s : orbName.startsWith('p') ? p.U0_p : p.U0_other
          vImpOrb[base + o] += u0 - meanTail
        }
        vImpSite[i] += p.U0_p - meanTail
      } else {
        const v = tail[i] - meanTail
        for (let o = 0; o < nOrb; o++) vImpOrb[base + o] += v
        vImpSite[i] += v
      }
    }
  }

  return { vImpOrb, vImpSite }
}

/**
 * Assemble the exact N×N complex Hermitian Tight-Binding Hamiltonian H(k) for any 3D supercell
 * (or 2-atom primitive cell), with optional:
 *   - Bloch wavevector k = [kx, ky, kz] (in Å⁻¹)
 *   - Substitutional impurities (automatically read from lattice.atoms[i].species)
 *   - Self-consistent electrostatic Hartree potential phiScf (in Volts; electron energy = -e * phiScf)
 *   - External electric field via Peierls vector potential A (in eV·fs/Å -> phase e A·d / ħ)
 *     OR scalar potential E_ext (in V/Å, valid for OBC)
 *   - Spin-orbit coupling (optional, doubles basis to 2*nOrb per atom via Chadi p-orbital L·S)
 *
 * Returns { N, nOrb, spinDeg, Hre, Him, csr, vImpSite }.
 */
export function buildHamiltonian(lattice, {
  modelId = 'sp3s*',
  k = [0, 0, 0],
  phiScf = null,         // Float64Array(nAtoms) in Volts; adds -phiScf[i] eV to electron diagonal
  vectorPotential = null, // [Ax, Ay, Az] in V·fs/Å -> phase = -(A · d) / ħ_eV_fs
  electricField = null,   // [Ex, Ey, Ez] in V/Å (scalar gauge for OBC: adds +E · r_i eV to electron diagonal)
  spinOrbit = false,
  passivateSurface = true // For OBC: shift dangling-bond p/s energies to emulate H-passivation
} = {}) {
  const model = TB_MODELS[modelId]
  const nAtoms = lattice.atoms.length
  const nOrb = model.nOrb
  const orbPerAtom = spinOrbit ? nOrb * 2 : nOrb
  const spinDeg = spinOrbit ? 1 : 2
  const N = nAtoms * orbPerAtom

  const Hre = new Float64Array(N * N)
  const Him = new Float64Array(N * N)

  const { vImpOrb, vImpSite } = computeImpurityPotential(lattice, modelId)

  // 1. On-site diagonal energies + impurity potential + SCF Hartree (-e φ) + OBC scalar field
  for (let i = 0; i < nAtoms; i++) {
    const at = lattice.atoms[i]
    const hartreeEv = phiScf ? -phiScf[i] : 0
    const fieldEv = (electricField && lattice.bc === 'OBC')
      ? (electricField[0] * at.x + electricField[1] * at.y + electricField[2] * at.z)
      : 0
    // Optional gentle surface passivation shift on under-coordinated OBC boundary atoms
    const surfShift = (lattice.bc === 'OBC' && passivateSurface && lattice.coordination[i] < 4)
      ? 0.0 // keep unshifted here; explicit hydrogen passivation bonds can be toggled separately
      : 0

    for (let o = 0; o < nOrb; o++) {
      const name = model.orbitals[o]
      const baseE = name === 's' ? model.onsite.s : name === 's*' ? model.onsite['s*'] : name.startsWith('p') ? model.onsite.p : model.onsite.d
      const diag = baseE + vImpOrb[i * nOrb + o] + hartreeEv + fieldEv + surfShift
      if (!spinOrbit) {
        const idx = i * nOrb + o
        Hre[idx * N + idx] = diag
      } else {
        const idxUp = i * orbPerAtom + o
        const idxDn = i * orbPerAtom + nOrb + o
        Hre[idxUp * N + idxUp] = diag
        Hre[idxDn * N + idxDn] = diag
      }
    }

    // Optional Chadi (1977) intra-atomic p-orbital spin-orbit coupling: λ L · S
    // In basis [px↑, py↑, pz↑, px↓, py↓, pz↓]:
    //   <px↑|λ L·S|py↑> = -i λ,  <px↓|λ L·S|py↓> = +i λ,
    //   <px↑|λ L·S|pz↓> = +λ,    <py↑|λ L·S|pz↓> = -i λ,
    //   <pz↑|λ L·S|px↓> = -λ,    <pz↑|λ L·S|py↓> = +i λ
    if (spinOrbit && model.lambdaSO) {
      const lam = model.lambdaSO
      const base = i * orbPerAtom
      const pxU = base + 1, pyU = base + 2, pzU = base + 3
      const pxD = base + nOrb + 1, pyD = base + nOrb + 2, pzD = base + nOrb + 3
      const addH = (r, c, re, im) => {
        Hre[r * N + c] += re; Him[r * N + c] += im
        Hre[c * N + r] += re; Him[c * N + r] -= im
      }
      addH(pxU, pyU, 0, -lam)
      addH(pxD, pyD, 0, +lam)
      addH(pxU, pzD, +lam, 0)
      addH(pyU, pzD, 0, -lam)
      addH(pzU, pxD, -lam, 0)
      addH(pzU, pyD, 0, +lam)
    }
  }

  // 2. Nearest-neighbor Slater-Koster hoppings with Bloch phase e^{i k·d} & Peierls phase e^{-i (e/ħ) A·d}
  const [kx, ky, kz] = k
  for (const b of lattice.bonds) {
    const block = slaterKosterBlock(modelId, b.l, b.m, b.n)
    // Phase for hopping from atom j to atom i: H_{i,j} = <i|H|j> * exp(i k · (r_j - r_i)) * exp(-i A · (r_j - r_i) / ħ)
    let phase = kx * b.dx + ky * b.dy + kz * b.dz
    if (vectorPotential) {
      phase -= (vectorPotential[0] * b.dx + vectorPotential[1] * b.dy + vectorPotential[2] * b.dz) / HBAR_EV_FS
    }
    const c = Math.cos(phase), s = Math.sin(phase)

    const spinBlocks = spinOrbit ? [0, nOrb] : [0]
    for (const sb of spinBlocks) {
      const rowBase = b.i * orbPerAtom + sb
      const colBase = b.j * orbPerAtom + sb
      for (let r = 0; r < nOrb; r++) {
        for (let col = 0; col < nOrb; col++) {
          const t = block[r * nOrb + col]
          if (t === 0) continue
          const re = t * c, im = t * s
          const R = rowBase + r, C = colBase + col
          Hre[R * N + C] += re
          Him[R * N + C] += im
          // Hermitian conjugate H_{j,i} = H_{i,j}^*
          Hre[C * N + R] += re
          Him[C * N + R] -= im
        }
      }
    }
  }

  return {
    N,
    nOrb,
    orbPerAtom,
    spinDeg,
    spinOrbit,
    modelId,
    Hre,
    Him,
    csr: denseToCSR(Hre, Him, N),
    vImpSite
  }
}

/**
 * Compute exact bulk Silicon band structure E_n(k) along high-symmetry path L -> Γ -> X -> K -> Γ
 * on the 2-atom primitive diamond-cubic cell, plus exact curvature effective masses (m_l*, m_t*, m_hh*, m_lh*)!
 */
const bandCache = new Map()
export function computeBulkBandStructure(modelId = 'sp3d5s*', spinOrbit = false) {
  const key = `${modelId}|${spinOrbit}`
  if (bandCache.has(key)) return bandCache.get(key)

  const prim = buildDiamondLattice({ cellType: 'primitive', size: [1, 1, 1], bc: 'PBC' })
  const twoPiOverA = (2 * Math.PI) / SI_LATTICE_CONST_A

  const evalAt = (kxF, kyF, kzF) => {
    const H = buildHamiltonian(prim, {
      modelId,
      k: [kxF * twoPiOverA, kyF * twoPiOverA, kzF * twoPiOverA],
      spinOrbit
    })
    return eighHermitian(H.Hre, H.Him, H.N).values
  }

  // High-symmetry path: L (0.5,0.5,0.5) -> Γ (0,0,0) -> X (1,0,0) -> K (0.75,0.75,0) -> Γ (0,0,0)
  const segs = [
    { label: 'L', from: [0.5, 0.5, 0.5], to: [0, 0, 0], n: 16 },
    { label: 'Γ', from: [0, 0, 0], to: [1, 0, 0], n: 24 },
    { label: 'X', from: [1, 0, 0], to: [0.75, 0.75, 0], n: 10 },
    { label: 'K', from: [0.75, 0.75, 0], to: [0, 0, 0], n: 14 }
  ]

  const rawPts = []
  let uDist = 0
  const ticks = [{ label: 'L', u: 0 }]
  for (let si = 0; si < segs.length; si++) {
    const seg = segs[si]
    const segLen = Math.hypot(seg.to[0] - seg.from[0], seg.to[1] - seg.from[1], seg.to[2] - seg.from[2])
    const startI = si === 0 ? 0 : 1
    for (let i = startI; i <= seg.n; i++) {
      const f = i / seg.n
      const kx = seg.from[0] + f * (seg.to[0] - seg.from[0])
      const ky = seg.from[1] + f * (seg.to[1] - seg.from[1])
      const kz = seg.from[2] + f * (seg.to[2] - seg.from[2])
      rawPts.push({
        uRaw: uDist + f * segLen,
        kFrac: [kx, ky, kz],
        bands: Array.from(evalAt(kx, ky, kz))
      })
    }
    uDist += segLen
    ticks.push({ label: si === segs.length - 1 ? 'Γ' : segs[si + 1].label, u: uDist })
  }

  // Normalize u to [0, 1]
  for (const pt of rawPts) pt.u = pt.uRaw / uDist
  for (const tk of ticks) tk.u /= uDist

  // Identify VBM (highest occupied band: index 3 without SO, index 7 with SO) and CBM (index 4 or 8)
  const vbIdx = spinOrbit ? 7 : 3
  const cbIdx = vbIdx + 1

  let evMax = -Infinity, ecMin = Infinity, cbmK = [0.85, 0, 0], cbmU = 0.5
  for (const pt of rawPts) {
    if (pt.bands[vbIdx] > evMax) evMax = pt.bands[vbIdx]
    if (pt.bands[cbIdx] < ecMin) {
      ecMin = pt.bands[cbIdx]
      cbmK = pt.kFrac
      cbmU = pt.u
    }
  }

  // Refine Δ conduction minimum along Γ->X (kx ∈ [0.6, 1.0]) via golden-section search
  let lo = 0.55, hi = 1.0
  const phiG = (Math.sqrt(5) - 1) / 2
  for (let it = 0; it < 28; it++) {
    const x1 = hi - phiG * (hi - lo)
    const x2 = lo + phiG * (hi - lo)
    if (evalAt(x1, 0, 0)[cbIdx] < evalAt(x2, 0, 0)[cbIdx]) hi = x2
    else lo = x1
  }
  const kMinX = 0.5 * (lo + hi)
  const eCbmExact = evalAt(kMinX, 0, 0)[cbIdx]
  const eVbmGamma = evalAt(0, 0, 0)[vbIdx]
  const eDirectGamma = evalAt(0, 0, 0)[cbIdx] - eVbmGamma
  const gapEv = eCbmExact - eVbmGamma

  // Compute exact curvature effective masses via finite-difference second derivative:
  // m* / m0 = (ħ² / m0) / (d²E / dk²) = 2 * (ħ² / 2m0) / (d²E / dk²)
  const dkFrac = 0.008
  const dkA = dkFrac * twoPiOverA
  const massFromCurv = (eM, e0, eP) => {
    const d2E = (eP - 2 * e0 + eM) / (dkA * dkA)
    return Math.abs(d2E) > 1e-6 ? (2 * HBAR2_OVER_2M0_EV_A2) / Math.abs(d2E) : Infinity
  }
  const ml = massFromCurv(evalAt(kMinX - dkFrac, 0, 0)[cbIdx], eCbmExact, evalAt(kMinX + dkFrac, 0, 0)[cbIdx])
  const mt = massFromCurv(evalAt(kMinX, -dkFrac, 0)[cbIdx], eCbmExact, evalAt(kMinX, +dkFrac, 0)[cbIdx])

  // Valence band masses along [100] near Γ
  const vGamma = evalAt(0, 0, 0)
  const vStep = evalAt(dkFrac, 0, 0)
  const mhh = massFromCurv(vStep[vbIdx], vGamma[vbIdx], vStep[vbIdx])
  const lhIdx = spinOrbit ? vbIdx - 2 : vbIdx - 2
  const mlh = massFromCurv(vStep[lhIdx], vGamma[lhIdx], vStep[lhIdx])
  const splitOffEv = spinOrbit ? (vGamma[vbIdx] - vGamma[vbIdx - 4]) : 0

  // Density-of-states effective masses for continuum coupling (6 equivalent Δ valleys for Si electrons!)
  const mDosE = Math.pow(6, 2 / 3) * Math.pow(ml * mt * mt, 1 / 3)
  const mDosH = Math.pow(Math.pow(mhh, 1.5) + Math.pow(mlh, 1.5), 2 / 3)

  // Shift all bands so E_VBM = 0 eV
  const points = rawPts.map(pt => ({
    u: pt.u,
    kFrac: pt.kFrac,
    bands: pt.bands.map(e => e - eVbmGamma)
  }))

  const result = {
    modelId,
    spinOrbit,
    points,
    ticks,
    vbIdx,
    cbIdx,
    ev: 0,
    ec: gapEv,
    gapEv,
    directGapEv: eDirectGamma,
    kMinX,
    cbmU,
    effectiveMasses: { ml, mt, mhh, mlh, mDosE, mDosH },
    splitOffEv,
    evOffsetRaw: eVbmGamma
  }
  bandCache.set(key, result)
  return result
}
