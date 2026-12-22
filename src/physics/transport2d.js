// Isothermal, non-degenerate, steady drift diffusion. Uniform square finite volumes.
// phi is solved in thermal volts, carrier concentrations in cm^-3, dx in cm.
const q = 1.602176634e-19
const KB_EV = 8.617333262e-5
const EPS0 = 8.8541878128e-14

const MAT_2D = {
  Si:  { eg0: 1.1695, alpha: 4.73e-4,  beta: 636,  epsRel: 11.7, mDosE: 1.08, mDosH: 0.81, muN300: 420,  muP300: 165, gammaN: 2.42, gammaP: 2.2 },
  Ge:  { eg0: 0.7437, alpha: 4.774e-4, beta: 235,  epsRel: 16.2, mDosE: 0.56, mDosH: 0.29, muN300: 1156, muP300: 667, gammaN: 1.66, gammaP: 2.33 },
  SiC: { eg0: 3.265,  alpha: 6.5e-4,   beta: 1300, epsRel: 9.7,  mDosE: 0.77, mDosH: 1.20, muN300: 282,  muP300: 42,  gammaN: 2.15, gammaP: 2.0 },
}

export const bernoulli = x => {
  if (Math.abs(x) < 1e-5) return 1 - x / 2 + (x * x) / 12
  if (x > 60) return 0
  if (x < -60) return -x
  return x / Math.expm1(x)
}

export function solveDevice(id, s, opts = {}) {
  const {
    nx = 45,
    ny = 23,
    maxIter = id === 'Wells' ? 7000 : 1800,
    tolerance = 2e-5,
  } = opts
  const vdd = s.vdd ?? opts.vdd ?? 1.8
  const tempK = Math.max(50, Math.min(800, s.tempK ?? opts.tempK ?? 300))
  const material = s.material ?? opts.material ?? 'Si'
  const toxNm = Math.max(0.5, s.toxNm ?? opts.toxNm ?? 4.0)

  const mat = MAT_2D[material] || MAT_2D.Si
  const vt = KB_EV * tempK
  const eg = Math.max(0.15, mat.eg0 - (mat.alpha * tempK * tempK) / (tempK + mat.beta))
  const tRatio = tempK / 300
  const dosPre = 2.5094e19 * Math.pow(tRatio, 1.5)
  const nc = dosPre * Math.pow(mat.mDosE, 1.5)
  const nv = dosPre * Math.pow(mat.mDosH, 1.5)
  const niExp = -eg / (2 * vt)
  const ni = niExp < -700 ? 1e-12 : Math.max(1e-12, Math.sqrt(nc * nv) * Math.exp(niExp))
  const eps = mat.epsRel * EPS0
  const tMob = Math.max(0.25, tRatio)
  const muN = Math.min(mat.muN300 * 3.0, mat.muN300 * Math.pow(tMob, -mat.gammaN))
  const muP = Math.min(mat.muP300 * 3.0, mat.muP300 * Math.pow(tMob, -mat.gammaP))

  const cap = id === 'Capacitor', pm = id === 'PMOS', wells = id === 'Wells', N = nx * ny
  const sd = cap ? false : pm ? s.fabWell && s.fabGateSd : s.fabSd
  const gate = cap ? true : pm ? s.fabGateSd : s.fabGate
  const ready = !!(wells || sd && gate && (pm || s.fabContacts))
  const Vd = ready ? (pm ? vdd : s.vds) : 0
  const Vg = cap ? s.vg : wells ? 0 : pm ? vdd - s.vg : s.vgs
  const dx = 2.64e-5 / (nx - 1), K = q * dx * dx / (eps * vt)
  const array = () => new Float64Array(N)
  const phi = array(), n = array(), p = array(), doping = array(), bc = array(), oxide = array(), robin = array()
  const mid = Math.floor(nx / 2), edge = Math.round((nx - 1) * .2045)
  const neighbors = Array.from({ length: N }, () => [])
  const bias = array()
  const epsOxRatio = mat.epsRel / 3.9
  for (let i = 0; i < N; i++) {
    const x = i % nx, y = Math.floor(i / nx), left = x <= edge, right = x >= nx - 1 - edge
    const implant = sd && (left || right) && y <= ny * .19
    let C = cap ? -s.Na : implant ? 4e18 : -8e16
    if (wells) {
      const well = x < mid && y < .67 * ny
      C = well ? 1.8e17 : -1.0e17
      if (y < ny * .18) {
        if (x < 4) C = 5e18
        else if (x >= nx - 4) C = -5e18
        else if (Math.abs(x - mid * .54) < 4) C = -4e18
        else if (Math.abs(x - mid * 1.48) < 4) C = 4e18
      }
      oxide[i] = +(s.sti && Math.abs(x - mid) < 2 && y < ny * .31)
      if (!y && (x < 4 && s.wellTap || x >= nx - 4 && s.subTap || Math.abs(C) === 4e18)) {
        bc[i] = 1; bias[i] = x < mid ? vdd : 0
      }
      // A pulse imposes a second DC operating point through the untied body contacts.
      if (s.pulse && y === Math.floor(ny * .33) && (x === 1 && !s.wellTap || x === nx - 2 && !s.subTap)) {
        bc[i] = 1; bias[i] = x < mid ? vdd * 0.61 : vdd * 0.39
      }
    } else {
      if (y === ny - 1 || (!y && implant && (x < edge - 1 || x > nx - edge))) {
        bc[i] = 1; bias[i] = y === ny - 1 ? 0 : right ? Vd : 0
      }
      // Gate oxide Robin capacitance C_ox = eps_ox / t_ox (normalized to eps_semi / dx)
      if (!y && gate && x >= edge && x < nx - edge) robin[i] = dx / (epsOxRatio * toxNm * 1e-7)
    }
    if (oxide[i]) C = 0
    doping[i] = C
    const u = Math.asinh(C / (2 * ni))
    phi[i] = u + (bc[i] ? bias[i] : wells ? (x < mid && y < .67 * ny ? vdd : 0) : implant && right ? Vd : 0) / vt
    n[i] = Math.max(1e-30, ni * Math.exp(u))
    p[i] = Math.max(1e-30, ni * Math.exp(-u))
    if (x) neighbors[i].push(i - 1)
    if (x < nx - 1) neighbors[i].push(i + 1)
    if (y) neighbors[i].push(i - nx)
    if (y < ny - 1) neighbors[i].push(i + nx)
  }
  // Technology-matched gate workfunction offset (0.47 V for Si; tracks bandgap for Ge/SiC)
  const vfbOff = cap ? 0 : 0.47 + (mat.eg0 - 1.1695) * 0.85
  const ug = (Vg + vfbOff + vt * Math.asinh(-(cap ? s.Na : 8e16) / (2 * ni))) / vt
  const niErrFloor = Math.max(1e6, ni)
  let residual = Infinity, iterations = 0
  for (; iterations < maxIter && residual > tolerance; iterations++) {
    let error = 0
    for (let t = 0; t < N; t++) {
      const i = iterations % 2 ? t : N - 1 - t
      if (bc[i]) continue
      const y = (i - (i % nx)) / nx
      // Half-cell control volume (height dx/2) on gate-surface row y = 0 for exact Gauss's law conservation!
      const cv = y === 0 ? 0.5 : 1.0
      let a = robin[i], rhs = a * (ug - phi[i]), en = 0, ep = 0, an = 0, ap = 0
      for (const j of neighbors[i]) {
        const faceScale = y === 0 && Math.abs(j - i) === 1 ? 0.5 : 1.0
        const dv = phi[j] - phi[i]
        const weight = faceScale * (oxide[i] && oxide[j] ? 1 / epsOxRatio : (oxide[i] || oxide[j]) ? 2 / (1 + epsOxRatio) : 1)
        a += weight; rhs += weight * dv
        if (oxide[i] || oxide[j]) continue
        const B = bernoulli(dv), F = bernoulli(-dv)
        en += faceScale * n[j] * B; an += faceScale * F; ep += faceScale * p[j] * F; ap += faceScale * B
      }
      const nn = oxide[i] ? 0 : cap ? ni * Math.exp(Math.max(-60, Math.min(60, phi[i]))) : Math.max(1e-30, en / an)
      const pp = oxide[i] ? 0 : cap ? ni * Math.exp(Math.max(-60, Math.min(60, -phi[i]))) : Math.max(1e-30, ep / ap)
      const Kcv = K * cv
      const delta = (rhs + Kcv * (doping[i] + pp - nn)) / (a + Kcv * (nn + pp))
      const du = Math.max(-1, Math.min(1, delta * 1.35))
      const k = Math.exp(du)
      error = Math.max(error, Math.abs(du), Math.abs(n[i] - nn) / (nn + niErrFloor), Math.abs(p[i] - pp) / (pp + niErrFloor))
      phi[i] += du; n[i] = Math.max(1e-30, nn * k); p[i] = Math.max(1e-30, pp / k)
    }
    residual = error
  }
  const width = (pm ? s.wp : s.width || 1.2) * 1e-4
  // Integrate electron and hole SG flux through vertical cuts (with half-cell weight 0.5 on boundary rows y = 0, ny - 1)
  function flux(x) {
    let sum = 0
    for (let y = 0; y < ny; y++) {
      const i = y * nx + x
      if (oxide[i] || oxide[i + 1]) continue
      const dyW = (y === 0 || y === ny - 1) ? 0.5 : 1.0
      const d = phi[i + 1] - phi[i], f = bernoulli(d), b = bernoulli(-d)
      sum += dyW * ((pm ? muP : muN) * (n[i] * b - n[i + 1] * f) + (pm ? muN : muP) * (p[i + 1] * b - p[i] * f))
    }
    return q * vt * width * 1e3 * sum
  }
  const idMa = ready && !wells ? Math.abs(flux(mid)) : 0
  const spreadMa = Math.abs(flux(mid - 3) - flux(mid + 3))
  const rho = array(), field = array()
  for (let i = 0; i < N; i++) {
    phi[i] = (pm ? vdd : 0) + (pm ? -1 : 1) * vt * phi[i]
    if (pm) { const t = n[i]; n[i] = p[i]; p[i] = t; doping[i] *= -1 }
    rho[i] = q * (doping[i] + p[i] - n[i])
    if (i % nx) field[i] = (phi[i - 1] - phi[i]) / dx / 1000
  }
  const injected = wells ? Math.max(0, vdd - (phi[2 * nx + 3] - vt * Math.asinh(doping[2 * nx + 3] / (2 * ni))), phi[3 * nx - 3] - vt * Math.asinh(doping[3 * nx - 3] / (2 * ni))) : 0
  const fieldY = array()
  for (let i = nx; i < N; i++) fieldY[i] = (phi[i - nx] - phi[i]) / dx / 1000
  return {
    id, nx, ny, fieldY, phi, n, p, rho, field, doping, oxide, dx, ready, idMa, spreadMa, residual, iterations,
    converged: residual <= tolerance, injected,
    latchup: !!(wells && s.pulse && (!s.wellTap || !s.subTap) && injected > .25)
  }
}
export function metalStack(s) {
  const shorted = !!s.contacts && (!s.liftM2 || !s.dielectric)
  const clean = !!(s.contacts && s.dielectric && s.liftM2 && s.vias)
  return { clean, shorted, open: !clean && !shorted }
}
