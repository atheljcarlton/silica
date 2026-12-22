// Layer 1 (Numerical Physics): 3D Diamond-Cubic Silicon Crystal Geometry
// Experimental lattice constant: a0 = 5.431020511 Å (CODATA / NIST SRM 640f at 295.6 K).
// Nearest-neighbor bond length: d_NN = (sqrt(3)/4) * a0 = 2.351699 Å.
// Exact tetrahedral bond angle: arccos(-1/3) = 109.4712206°.

export const SI_LATTICE_CONST_A = 5.431 // Angstroms (experimental bulk Si at 300 K)
export const SI_BOND_LEN_A = (Math.sqrt(3) / 4) * SI_LATTICE_CONST_A // 2.35169 Å
export const SI_EPS_R = 11.7 // Experimental static relative permittivity of Si

// Primitive FCC Bravais lattice vectors (in units of a0)
export const PRIMITIVE_A1 = [0, 0.5, 0.5]
export const PRIMITIVE_A2 = [0.5, 0, 0.5]
export const PRIMITIVE_A3 = [0.5, 0.5, 0]

// Two-atom diamond basis in Cartesian fractional coordinates of a0
export const PRIMITIVE_BASIS = [
  [0, 0, 0],
  [0.25, 0.25, 0.25]
]

// 8-atom conventional diamond-cubic basis in fractional coordinates of a0
export const CONVENTIONAL_BASIS = [
  [0, 0, 0],
  [0, 0.5, 0.5],
  [0.5, 0, 0.5],
  [0.5, 0.5, 0],
  [0.25, 0.25, 0.25],
  [0.25, 0.75, 0.75],
  [0.75, 0.25, 0.75],
  [0.75, 0.75, 0.25]
]

function mat3MulVec(M, v) {
  return [
    M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2],
    M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2],
    M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]
  ]
}

function mat3Inv(M) {
  const [a, b, c] = M[0]
  const [d, e, f] = M[1]
  const [g, h, i] = M[2]
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g
  const D = -(b * i - c * h), E = a * i - c * g, F = -(a * h - b * g)
  const G = b * f - c * e, H = -(a * f - c * d), I = a * e - b * d
  const det = a * A + b * B + c * C
  return [
    [A / det, D / det, G / det],
    [B / det, E / det, H / det],
    [C / det, F / det, I / det]
  ]
}

function mat3Det(M) {
  const [a, b, c] = M[0], [d, e, f] = M[1], [g, h, i] = M[2]
  return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
}

/**
 * Construct a 3D diamond-cubic Silicon crystal supercell.
 *
 * @param {object} opts
 * @param {'conventional'|'primitive'} opts.cellType - 'conventional' (8*nx*ny*nz atoms) or 'primitive' (2*nx*ny*nz atoms)
 * @param {[number,number,number]} opts.size - supercell replication [nx, ny, nz]
 * @param {'PBC'|'OBC'} opts.bc - Periodic Boundary Conditions or Open (finite) Boundary Conditions
 * @param {number} opts.a0 - lattice constant in Angstroms (default 5.431 Å)
 */
export function buildDiamondLattice({
  cellType = 'conventional',
  size = [2, 1, 1],
  bc = 'PBC',
  a0 = SI_LATTICE_CONST_A
} = {}) {
  const [nx, ny, nz] = size
  // Supercell lattice vectors as columns of L = [L1, L2, L3] in Angstroms
  let L1, L2, L3
  const atoms = []

  if (cellType === 'primitive') {
    L1 = PRIMITIVE_A1.map(v => v * nx * a0)
    L2 = PRIMITIVE_A2.map(v => v * ny * a0)
    L3 = PRIMITIVE_A3.map(v => v * nz * a0)
    for (let ix = 0; ix < nx; ix++) {
      for (let iy = 0; iy < ny; iy++) {
        for (let iz = 0; iz < nz; iz++) {
          for (let sub = 0; sub < 2; sub++) {
            const b = PRIMITIVE_BASIS[sub]
            const x = (ix * PRIMITIVE_A1[0] + iy * PRIMITIVE_A2[0] + iz * PRIMITIVE_A3[0] + b[0]) * a0
            const y = (ix * PRIMITIVE_A1[1] + iy * PRIMITIVE_A2[1] + iz * PRIMITIVE_A3[1] + b[1]) * a0
            const z = (ix * PRIMITIVE_A1[2] + iy * PRIMITIVE_A2[2] + iz * PRIMITIVE_A3[2] + b[2]) * a0
            atoms.push({ id: atoms.length, x, y, z, sublattice: sub, species: 'Si', Zval: 4 })
          }
        }
      }
    }
  } else {
    L1 = [nx * a0, 0, 0]
    L2 = [0, ny * a0, 0]
    L3 = [0, 0, nz * a0]
    for (let ix = 0; ix < nx; ix++) {
      for (let iy = 0; iy < ny; iy++) {
        for (let iz = 0; iz < nz; iz++) {
          for (let bi = 0; bi < CONVENTIONAL_BASIS.length; bi++) {
            const b = CONVENTIONAL_BASIS[bi]
            const x = (ix + b[0]) * a0
            const y = (iy + b[1]) * a0
            const z = (iz + b[2]) * a0
            atoms.push({ id: atoms.length, x, y, z, sublattice: bi < 4 ? 0 : 1, species: 'Si', Zval: 4 })
          }
        }
      }
    }
  }

  // Center coordinates around geometric centroid for clean visualization & scalar E-field gauge
  let cx = 0, cy = 0, cz = 0
  for (const at of atoms) { cx += at.x; cy += at.y; cz += at.z }
  cx /= atoms.length; cy /= atoms.length; cz /= atoms.length
  for (const at of atoms) { at.x -= cx; at.y -= cy; at.z -= cz }

  // Column-vector lattice matrix L and its inverse for minimum-image PBC displacement
  const L = [
    [L1[0], L2[0], L3[0]],
    [L1[1], L2[1], L3[1]],
    [L1[2], L2[2], L3[2]]
  ]
  const Linv = mat3Inv(L)
  const volumeA3 = Math.abs(mat3Det(L))

  // Minimum-image displacement vector r_j - r_i (returns { dx, dy, dz, shift: [sx, sy, sz], dist })
  function displacement(ai, aj) {
    const raw = [aj.x - ai.x, aj.y - ai.y, aj.z - ai.z]
    if (bc === 'OBC') {
      return { dx: raw[0], dy: raw[1], dz: raw[2], shift: [0, 0, 0], dist: Math.hypot(raw[0], raw[1], raw[2]) }
    }
    const frac = mat3MulVec(Linv, raw)
    const sx = -Math.round(frac[0])
    const sy = -Math.round(frac[1])
    const sz = -Math.round(frac[2])
    const wrappedFrac = [frac[0] + sx, frac[1] + sy, frac[2] + sz]
    const d = mat3MulVec(L, wrappedFrac)
    return { dx: d[0], dy: d[1], dz: d[2], shift: [sx, sy, sz], dist: Math.hypot(d[0], d[1], d[2]) }
  }

  // Build exact nearest-neighbor bond list (including periodic image bonds for PBC!)
  // For primitive 2-atom cell (size [1,1,1]), a single pair (0,1) has 4 distinct periodic image bonds,
  // so we explicitly search integer lattice image shifts [-1, 0, +1]^3!
  const dNN = (Math.sqrt(3) / 4) * a0
  const tol = 0.05 * a0
  const bonds = []
  const shiftRange = bc === 'PBC' ? [-1, 0, 1] : [0]

  for (let i = 0; i < atoms.length; i++) {
    for (let j = i; j < atoms.length; j++) {
      for (const sx of shiftRange) {
        for (const sy of shiftRange) {
          for (const sz of shiftRange) {
            if (i === j && sx === 0 && sy === 0 && sz === 0) continue
            // Avoid double-counting undirected pairs when i === j
            if (i === j && (sx < 0 || (sx === 0 && sy < 0) || (sx === 0 && sy === 0 && sz < 0))) continue
            const dx = atoms[j].x - atoms[i].x + sx * L1[0] + sy * L2[0] + sz * L3[0]
            const dy = atoms[j].y - atoms[i].y + sx * L1[1] + sy * L2[1] + sz * L3[1]
            const dz = atoms[j].z - atoms[i].z + sx * L1[2] + sy * L2[2] + sz * L3[2]
            const dist = Math.hypot(dx, dy, dz)
            if (Math.abs(dist - dNN) < tol) {
              const direct = sx === 0 && sy === 0 && sz === 0
              bonds.push({
                id: bonds.length,
                i, j,
                dx, dy, dz,
                l: dx / dist, m: dy / dist, n: dz / dist,
                dist,
                shift: [sx, sy, sz],
                direct
              })
            }
          }
        }
      }
    }
  }

  // Compute coordination number per atom (4 for every bulk atom under PBC; <4 on OBC surfaces)
  const coordination = new Int32Array(atoms.length)
  for (const b of bonds) {
    coordination[b.i]++
    coordination[b.j]++
  }

  // Reciprocal lattice vectors B = 2π (L^{-1})^T (columns B1, B2, B3 in Å^-1)
  const B1 = [2 * Math.PI * Linv[0][0], 2 * Math.PI * Linv[0][1], 2 * Math.PI * Linv[0][2]]
  const B2 = [2 * Math.PI * Linv[1][0], 2 * Math.PI * Linv[1][1], 2 * Math.PI * Linv[1][2]]
  const B3 = [2 * Math.PI * Linv[2][0], 2 * Math.PI * Linv[2][1], 2 * Math.PI * Linv[2][2]]

  return {
    a0,
    dNN,
    cellType,
    size: [nx, ny, nz],
    bc,
    L,
    Linv,
    L1, L2, L3,
    B1, B2, B3,
    volumeA3,
    atoms,
    bonds,
    coordination,
    displacement
  }
}

/**
 * Clone a lattice with a map of substitutional impurities { [atomIndex]: 'P' | 'B' | 'Si' }.
 */
export function applySubstitutions(lattice, substitutions = {}) {
  const atoms = lattice.atoms.map(at => {
    const sp = substitutions[at.id] || 'Si'
    const Zval = sp === 'P' ? 5 : sp === 'B' ? 3 : 4
    return { ...at, species: sp, Zval }
  })
  return { ...lattice, atoms }
}
