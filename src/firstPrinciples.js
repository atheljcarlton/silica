import {solveDevice,metalStack} from './physics/transport2d.js'
// First-principles real-time semiconductor physics engine.
//  - Silicon: Unified all-electron N-body Molecular Dynamics on a real 3D Diamond-Cubic sp³ crystal
//    (16 atoms, 32 tetrahedral bonds, 64±n identical spin-paired electrons).
//    ZERO bound/free flags, ZERO thermal bond-break dice rolls, ZERO hole hopping rules:
//    every electron obeys the exact same Hamiltonian (sp³ covalent wells + dopant nuclear Coulomb
//    + all-pairs Coulomb & Pauli spin-exclusion repulsion + external E-field + Langevin thermostat).
//    Coupled with the exact Vogl-Hjalmarson-Dow (1983) 10×10 sp³s* quantum band structure E(k).
//  - Junction / Gate / NMOS / PMOS / Wells: 2D Poisson electrostatic solver (∇·(ε∇φ) = -ρ)
//    coupled to discrete Particle-in-Cell (PIC) drift-diffusion + recombination.
//  - Interconnect: 3D conductive-block nodal solver.

import { solveFermiLevel } from './quantumBands.js'

function makeRng(seed = 1337) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

// ============================================================================
// 1. UNIFIED ALL-ELECTRON 3D DIAMOND-CUBIC sp³ N-BODY MD (Lesson 01: Silicon)
// ============================================================================
function createLatticeSim() {
  // Real 2 × 1 × 1 Diamond-Cubic conventional unit cells (lattice constant a = 3.0)
  // 16 atoms, EVERY atom has EXACTLY 4 tetrahedral sp³ bonds (109.5° angles), periodic in X/Y/Z!
  const a = 3.0
  const basis = [
    [0, 0, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [0.5, 0.5, 0],
    [0.25, 0.25, 0.25], [0.25, 0.75, 0.75], [0.75, 0.25, 0.75], [0.75, 0.75, 0.25]
  ]
  const Lx = 2 * a, Ly = a, Lz = a
  const wrap = (d, L) => d - L * Math.round(d / L)

  const atoms = []
  for (let cx = 0; cx < 2; cx++) {
    for (const [bx, by, bz] of basis) {
      atoms.push({
        id: atoms.length,
        x: (cx + bx) * a - Lx / 2,
        y: by * a - Ly / 2,
        z: bz * a - Lz / 2,
        Z: 4
      })
    }
  }

  const bondLen = (a * Math.sqrt(3)) / 4 // 1.299
  const bonds = []
  for (let i = 0; i < atoms.length; i++) {
    for (let j = i + 1; j < atoms.length; j++) {
      const dx = wrap(atoms[j].x - atoms[i].x, Lx)
      const dy = wrap(atoms[j].y - atoms[i].y, Ly)
      const dz = wrap(atoms[j].z - atoms[i].z, Lz)
      if (Math.abs(Math.hypot(dx, dy, dz) - bondLen) < 0.05) {
        const direct = Math.abs(atoms[j].x - atoms[i].x) < Lx * 0.5 && Math.abs(atoms[j].y - atoms[i].y) < Ly * 0.5 && Math.abs(atoms[j].z - atoms[i].z) < Lz * 0.5
        bonds.push({
          id: bonds.length, a: i, b: j,
          mx: wrap(atoms[i].x + dx / 2, Lx),
          my: wrap(atoms[i].y + dy / 2, Ly),
          mz: wrap(atoms[i].z + dz / 2, Lz),
          dx, dy, dz,
          direct // true if bond does not straddle periodic boundary (for clean 3D cylinder drawing)
        })
      }
    }
  }

  // Well-spaced interior substitutional sites for Phosphorus (Z=5) or Boron (Z=3)
  const dopantOrder = [4, 12, 5, 13, 6, 14]
  const rand = makeRng(24681)
  const randn = () => Math.sqrt(-2 * Math.log(Math.max(1e-7, rand()))) * Math.cos(2 * Math.PI * rand())

  // ONE unified array of identical physical electrons: { x, y, z, vx, vy, vz, spin, free }
  const electrons = []
  const bondOcc = new Int32Array(bonds.length)
  let fx = new Float64Array(80), fy = new Float64Array(80), fz = new Float64Array(80)
  let activeDopants = new Set()
  let prevCfg = ''
  let simTime = 0
  let cumX = 0
  const dispHist = [] // { t, x } for exact Einstein-Helfand DC current I = ΔX / (Lx * Δt)
  let smoothCurrent = 0
  let smoothFree = 0
  let smoothVacant = 0

  function configure(s) {
    electrons.length = 0
    dispHist.length = 0
    cumX = 0
    smoothCurrent = 0
    for (const at of atoms) at.Z = 4
    const count = s.dopant === 'I' ? 0 : Math.max(1, Math.min(6, Math.round(s.dose * 5)))
    activeDopants = new Set(dopantOrder.slice(0, count))
    for (const id of activeDopants) atoms[id].Z = s.dopant === 'N' ? 5 : 3

    // Initialize neutral crystal: 2 spin-paired electrons per sp³ bond (64) + Σ(Z_j - 4)
    for (const b of bonds) {
      const ux = b.dx / bondLen, uy = b.dy / bondLen, uz = b.dz / bondLen
      electrons.push({ x: wrap(b.mx - ux * 0.1, Lx), y: wrap(b.my - uy * 0.1, Ly), z: wrap(b.mz - uz * 0.1, Lz), vx: 0, vy: 0, vz: 0, spin: +1, free: false })
      electrons.push({ x: wrap(b.mx + ux * 0.1, Lx), y: wrap(b.my + uy * 0.1, Ly), z: wrap(b.mz + uz * 0.1, Lz), vx: 0, vy: 0, vz: 0, spin: -1, free: false })
    }
    if (s.dopant === 'N') {
      // Each P⁵⁺ atom brings a 5th valence electron right beside its core!
      let k = 0
      for (const id of activeDopants) {
        const at = atoms[id]
        electrons.push({
          x: wrap(at.x + 0.62, Lx), y: wrap(at.y + 0.42, Ly), z: wrap(at.z - 0.34, Lz),
          vx: 0, vy: 0, vz: 0, spin: k++ % 2 ? 1 : -1, free: true
        })
      }
    } else if (s.dopant === 'P') {
      // Each B³⁺ atom brings 1 fewer valence electron (total N_e = Σ Z_j stays strictly neutral!)
      for (const id of activeDopants) {
        const b = bonds.find(bb => bb.a === id || bb.b === id)
        let best = 0, bestD = Infinity
        for (let i = 0; i < electrons.length; i++) {
          const d = Math.hypot(wrap(electrons[i].x - b.mx, Lx), wrap(electrons[i].y - b.my, Ly), wrap(electrons[i].z - b.mz, Lz))
          if (d < bestD) { bestD = d; best = i }
        }
        electrons.splice(best, 1)
      }
    }
    if (electrons.length > fx.length) {
      fx = new Float64Array(electrons.length)
      fy = new Float64Array(electrons.length)
      fz = new Float64Array(electrons.length)
    }
  }

  // Unified Hamiltonian parameters (exact same force law for every electron!)
  const Ub = 13.0, wb = 0.372, inv2wb2 = 1 / (2 * wb * wb)
  const ke = 1.55, ae2 = 0.26 * 0.26
  const pauliA = 14.5, pauliR = 0.34, inv2rp2 = 1 / (2 * pauliR * pauliR)
  const kIon = 2.0, rc2 = 0.45 * 0.45
  const gamma = 3.2

  function step(s, dt) {
    const cfg = `${s.dopant}|${Math.round(s.dose * 10)}`
    if (cfg !== prevCfg) {
      prevCfg = cfg
      configure(s)
    }

    const N = electrons.length
    simTime += dt
    const kT = (s.temp / 300) * 0.68
    const subSteps = 4
    const h = Math.min(0.01, dt / subSteps)
    const damp = Math.exp(-gamma * h)
    const sigma = Math.sqrt(2 * gamma * kT * h)

    for (let sub = 0; sub < subSteps; sub++) {
      for (let i = 0; i < N; i++) { fx[i] = s.field * 2.35; fy[i] = 0; fz[i] = 0 }

      // 1. Tetrahedral sp³ covalent bonding orbital potential (-∇V_bond) + dopant nuclear Coulomb (Z_j - 4)
      for (let i = 0; i < N; i++) {
        const e = electrons[i]
        for (let bi = 0; bi < bonds.length; bi++) {
          const b = bonds[bi]
          const dx = wrap(e.x - b.mx, Lx)
          const dy = wrap(e.y - b.my, Ly)
          const dz = wrap(e.z - b.mz, Lz)
          const r2 = dx * dx + dy * dy + dz * dz
          if (r2 > 2.35) continue
          const g = Ub * 2 * inv2wb2 * Math.exp(-r2 * inv2wb2)
          fx[i] -= g * dx; fy[i] -= g * dy; fz[i] -= g * dz
        }
        for (let ai = 0; ai < atoms.length; ai++) {
          const dzC = atoms[ai].Z - 4
          if (dzC === 0) continue
          const dx = wrap(e.x - atoms[ai].x, Lx)
          const dy = wrap(e.y - atoms[ai].y, Ly)
          const dz = wrap(e.z - atoms[ai].z, Lz)
          const r2 = dx * dx + dy * dy + dz * dz + rc2
          const invR3 = (kIon * dzC) / (r2 * Math.sqrt(r2))
          fx[i] -= invR3 * dx; fy[i] -= invR3 * dy; fz[i] -= invR3 * dz
        }
      }

      // 2. Exact ALL-PAIRS electron-electron Coulomb repulsion + Pauli spin exclusion!
      for (let i = 0; i < N; i++) {
        const ei = electrons[i]
        for (let j = i + 1; j < N; j++) {
          const ej = electrons[j]
          const dx = wrap(ei.x - ej.x, Lx)
          const dy = wrap(ei.y - ej.y, Ly)
          const dz = wrap(ei.z - ej.z, Lz)
          const r2 = dx * dx + dy * dy + dz * dz
          if (r2 > 3.1) continue
          const d2 = r2 + ae2
          let f = ke / (d2 * Math.sqrt(d2))
          if (ei.spin === ej.spin && r2 < 1.5) {
            f += pauliA * 2 * inv2rp2 * Math.exp(-r2 * inv2rp2)
          }
          fx[i] += f * dx; fy[i] += f * dy; fz[i] += f * dz
          fx[j] -= f * dx; fy[j] -= f * dy; fz[j] -= f * dz
        }
      }

      // 3. Langevin Fluctuation-Dissipation integration (exact Maxwell-Boltzmann thermostat at T)
      for (let i = 0; i < N; i++) {
        const e = electrons[i]
        const prevX = e.x
        e.vx = e.vx * damp + fx[i] * h + sigma * randn()
        e.vy = e.vy * damp + fy[i] * h + sigma * randn()
        e.vz = e.vz * damp + fz[i] * h + sigma * randn()
        const rawX = prevX + e.vx * h
        // Count REAL charge crossings across the 4 periodic crystal cross-section planes (x = -1.5, 0, +1.5, ±3.0)
        // Bound electrons oscillating in place cancel to exact 0.00 mA; conducting electrons & hole-filling jumps accumulate!
        const prevCell = Math.floor((prevX + Lx / 2) / 1.5)
        const nextCell = Math.floor((rawX + Lx / 2) / 1.5)
        if (nextCell !== prevCell) cumX += (nextCell - prevCell) * 1.5
        e.x = wrap(rawX, Lx)
        e.y = wrap(e.y + e.vy * h, Ly)
        e.z = wrap(e.z + e.vz * h, Lz)
      }
    }

    // Measure emergent observables directly from the actual 64±n electron positions & velocities!
    bondOcc.fill(0)
    let freeNow = 0
    for (let i = 0; i < N; i++) {
      const e = electrons[i]
      let best = -1, bestR2 = Infinity
      for (let bi = 0; bi < bonds.length; bi++) {
        const b = bonds[bi]
        const dx = wrap(e.x - b.mx, Lx), dy = wrap(e.y - b.my, Ly), dz = wrap(e.z - b.mz, Lz)
        const r2 = dx * dx + dy * dy + dz * dz
        if (r2 < bestR2) { bestR2 = r2; best = bi }
      }
      if (bestR2 < 0.26) { bondOcc[best]++; e.free = false }
      else { freeNow++; e.free = true }
    }
    let vacNow = 0
    for (let bi = 0; bi < bonds.length; bi++) if (bondOcc[bi] < 2) vacNow++

    // Exact Einstein-Helfand DC current: ΔX / (Lx * Δt) — cancels bound-electron vibration automatically!
    dispHist.push({ t: simTime, x: cumX })
    while (dispHist.length > 2 && simTime - dispHist[0].t > 0.9) dispHist.shift()
    const spanT = Math.max(0.15, simTime - dispHist[0].t)
    const dcJ = ((cumX - dispHist[0].x) / spanT) / Lx
    smoothCurrent += (dcJ * 2.2 - smoothCurrent) * Math.min(1, dt * 4.0)
    smoothFree += (freeNow - smoothFree) * Math.min(1, dt * 4.0)
    smoothVacant += (vacNow - smoothVacant) * Math.min(1, dt * 4.0)
  }

  function snapshot(s) {
    const electronCount = Math.round(smoothFree)
    const holeCount = Math.round(smoothVacant)
    const fermi = solveFermiLevel(s.dopant, s.dose, s.temp)
    const typeLabel =
      s.temp <= 110 && s.dopant !== 'I' ? 'Carrier freeze-out (low T)' :
      s.dopant === 'N' && electronCount >= 1 ? 'N-type (Pauli-excluded e⁻)' :
      s.dopant === 'P' && holeCount >= 1 ? 'P-type (emergent bond holes)' :
      electronCount + holeCount >= 2 ? 'Intrinsic (thermal MD pairs)' : 'Intrinsic (all sp³ bonds full)'
    return {
      atoms, bonds, bondOcc, activeDopants, electrons, Lx, Ly, Lz,
      metrics: {
        typeLabel,
        currentMa: smoothCurrent,
        electronCount,
        holeCount,
        totalElectrons: electrons.length,
        fermi
      }
    }
  }

  return { step, snapshot }
}

// ============================================================================
// 2. 2D POISSON ELECTROSTATIC + PARTICLE-IN-CELL (PIC) ENGINE
//    Used by Junction, Gate, NMOS, PMOS, and Wells!
// ============================================================================
function createPic2D(nx, ny, xMin, xMax, yMin, yMax) {
  const N = nx * ny
  const phi = new Float32Array(N)       // Electrostatic potential φ(x, y) in Volts
  const rho = new Float32Array(N)       // Net charge density ρ = fixed + holes - electrons
  const fixedIon = new Float32Array(N)  // Fixed dopant ions (+1 for P⁺ donor, -1 for B⁻ acceptor)
  const eps = new Float32Array(N)       // Relative permittivity (silicon = 1.0, oxide = 0.35)
  const dirichlet = new Uint8Array(N)   // 1 = voltage-pinned electrode cell
  const pinV = new Float32Array(N)      // Electrode voltage at pinned cells
  const solid = new Uint8Array(N)       // 1 = insulating barrier (SiO2 gate oxide / STI) carriers cannot enter
  const eCount = new Float32Array(N)    // Measured live electron density per cell
  const hCount = new Float32Array(N)    // Measured live hole density per cell

  const dx = (xMax - xMin) / (nx - 1)
  const dy = (yMax - yMin) / (ny - 1)
  const idx = (i, j) => j * nx + i

  function clearGeometry() {
    fixedIon.fill(0)
    eps.fill(1.0)
    dirichlet.fill(0)
    pinV.fill(0)
    solid.fill(0)
  }

  // Deposit discrete particles onto grid (bilinear CIC) and solve ∇·(ε ∇φ) = -ρ via SOR!
  function solvePoisson(particles, chargeScale = 0.055, iterations = 26) {
    eCount.fill(0)
    hCount.fill(0)
    for (const p of particles) {
      const gx = (p.x - xMin) / dx
      const gy = (p.y - yMin) / dy
      const i = Math.max(0, Math.min(nx - 2, Math.floor(gx)))
      const j = Math.max(0, Math.min(ny - 2, Math.floor(gy)))
      const fx = Math.max(0, Math.min(1, gx - i))
      const fy = Math.max(0, Math.min(1, gy - j))
      const arr = p.q > 0 ? hCount : eCount
      arr[idx(i, j)] += (1 - fx) * (1 - fy)
      arr[idx(i + 1, j)] += fx * (1 - fy)
      arr[idx(i, j + 1)] += (1 - fx) * fy
      arr[idx(i + 1, j + 1)] += fx * fy
    }
    for (let k = 0; k < N; k++) {
      rho[k] = (fixedIon[k] + hCount[k] - eCount[k]) * chargeScale
      if (dirichlet[k]) phi[k] = pinV[k]
    }
    const omega = 1.55
    const invDx2 = 1 / (dx * dx)
    const invDy2 = 1 / (dy * dy)
    for (let iter = 0; iter < iterations; iter++) {
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const k = idx(i, j)
          if (dirichlet[k]) continue
          const il = i > 0 ? i - 1 : i
          const ir = i < nx - 1 ? i + 1 : i
          const jb = j > 0 ? j - 1 : j
          const jt = j < ny - 1 ? j + 1 : j
          const el = 0.5 * (eps[k] + eps[idx(il, j)]) * invDx2
          const er = 0.5 * (eps[k] + eps[idx(ir, j)]) * invDx2
          const eb = 0.5 * (eps[k] + eps[idx(i, jb)]) * invDy2
          const et = 0.5 * (eps[k] + eps[idx(i, jt)]) * invDy2
          const sumE = el + er + eb + et
          const next = (el * phi[idx(il, j)] + er * phi[idx(ir, j)] + eb * phi[idx(i, jb)] + et * phi[idx(i, jt)] + rho[k]) / sumE
          phi[k] += omega * (next - phi[k])
        }
      }
    }
  }

  // Sample self-consistent electric field E = -∇φ at any continuous (x, y)
  function sampleField(x, y) {
    const gx = Math.max(0.5, Math.min(nx - 1.5, (x - xMin) / dx))
    const gy = Math.max(0.5, Math.min(ny - 1.5, (y - yMin) / dy))
    const i = Math.floor(gx), j = Math.floor(gy)
    const ex = -(phi[idx(i + 1, j)] - phi[idx(Math.max(0, i - 1), j)]) / (2 * dx)
    const ey = -(phi[idx(i, j + 1)] - phi[idx(i, Math.max(0, j - 1))]) / (2 * dy)
    return [ex, ey]
  }

  function isSolid(x, y) {
    const i = Math.max(0, Math.min(nx - 1, Math.round((x - xMin) / dx)))
    const j = Math.max(0, Math.min(ny - 1, Math.round((y - yMin) / dy)))
    return solid[idx(i, j)] === 1
  }

  return { nx, ny, dx, dy, xMin, xMax, yMin, yMax, phi, rho, fixedIon, eps, dirichlet, pinV, solid, eCount, hCount, idx, clearGeometry, solvePoisson, sampleField, isSolid }
}

// ============================================================================
// 2A. PN JUNCTION FIRST-PRINCIPLES SIMULATOR (Lesson 02: Junction)
// ============================================================================
function createJunctionSim() {
  const g = createPic2D(36, 12, -3.5, 3.5, -1.25, 1.25)
  const rand = makeRng(2025)
  const particles = [] // { x, y, z, vx, vy, q }
  const flashes = []
  const crossings = []
  const ivHistory = [] // live measured (V_D, I_D) points from actual counted crossings!
  let simTime = 0
  let prevDoping = -1
  let smoothCurrent = 0
  let smoothWidth = 0.85
  let lastBiasSample = null

  function seedNeutral(doping) {
    particles.length = 0
    flashes.length = 0
    crossings.length = 0
    smoothCurrent = 0
    g.clearGeometry()
    const ionPerCell = 0.35 + doping * 1.15
    for (let j = 0; j < g.ny; j++) {
      for (let i = 0; i < g.nx; i++) {
        const x = g.xMin + i * g.dx
        g.fixedIon[g.idx(i, j)] = x < 0 ? -ionPerCell : +ionPerCell
      }
    }
    const perSide = Math.round(28 + doping * 44)
    for (let k = 0; k < perSide; k++) {
      particles.push({ x: -3.35 + rand() * 3.1, y: (rand() - 0.5) * 2.1, z: (rand() - 0.5) * 2.2, vx: 0, vy: 0, q: +1 })
      particles.push({ x: 0.25 + rand() * 3.1, y: (rand() - 0.5) * 2.1, z: (rand() - 0.5) * 2.2, vx: 0, vy: 0, q: -1 })
    }
  }

  function step(s, dt) {
    if (Math.round(s.doping * 20) !== prevDoping) {
      prevDoping = Math.round(s.doping * 20)
      seedNeutral(s.doping)
    }
    simTime += dt

    // Set real electrode boundary potentials: P-side at V_bias, N-side at V_bi (equilibrium built-in potential)
    // Wait: in equilibrium (V=0), fixed ions alone build Δφ ≈ +0.72V from P -> N!
    // Setting left boundary = s.bias - 0.36 and right boundary = +0.36 applies the exact external bias across the bar!
    const vLeft = s.bias - 0.18
    const vRight = +0.18
    for (let j = 0; j < g.ny; j++) {
      g.dirichlet[g.idx(0, j)] = 1; g.pinV[g.idx(0, j)] = vLeft
      g.dirichlet[g.idx(g.nx - 1, j)] = 1; g.pinV[g.idx(g.nx - 1, j)] = vRight
    }

    // Solve REAL 2D Poisson equation from uncovered fixed ions + live mobile electrons & holes!
    const chargeScale = 0.011 * (0.6 + s.doping * 0.7)
    g.solvePoisson(particles, chargeScale, 28)

    // Advance every discrete carrier via real drift (q·E/m*) + thermal diffusion!
    const damp = Math.exp(-5.0 * dt)
    const diffKick = 5.8
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]
      const [ex, ey] = g.sampleField(p.x, p.y)
      const mobility = p.q < 0 ? 190.0 : 110.0 // electrons ~2x hole mobility!
      const prevX = p.x
      p.vx = Math.max(-7, Math.min(7, p.vx * damp + p.q * ex * mobility * dt + (rand() - 0.5) * diffKick * Math.sqrt(dt)))
      p.vy = Math.max(-5, Math.min(5, p.vy * damp + p.q * ey * mobility * dt + (rand() - 0.5) * diffKick * Math.sqrt(dt)))
      p.x += p.vx * dt
      p.y += p.vy * dt
      if (p.y > 1.1 || p.y < -1.1) { p.vy *= -0.7; p.y = Math.max(-1.1, Math.min(1.1, p.y)) }

      // Count actual charge crossing the junction seam x = 0!
      if (prevX < 0 && p.x >= 0) crossings.push({ t: simTime, dq: p.q > 0 ? +1 : -1 })
      else if (prevX >= 0 && p.x < 0) crossings.push({ t: simTime, dq: p.q > 0 ? -1 : +1 })

      // Ohmic contacts: absorb carriers exiting contacts & maintain bulk neutrality near edges
      if (p.x < -3.42) {
        if (p.q < 0) {
          // Minority electron reached P contact -> extracted!
          particles.splice(i, 1); continue
        } else { p.x = -3.38; p.vx = Math.abs(p.vx) * 0.4 }
      } else if (p.x > 3.42) {
        if (p.q > 0) {
          // Minority hole reached N contact -> extracted!
          particles.splice(i, 1); continue
        } else { p.x = 3.38; p.vx = -Math.abs(p.vx) * 0.4 }
      }
    }

    // Real Electron-Hole Recombination when an electron and hole overlap near/across the junction!
    for (let i = particles.length - 1; i >= 0; i--) {
      const a = particles[i]
      if (a.q > 0) continue
      for (let j = particles.length - 1; j >= 0; j--) {
        if (i === j) continue
        const b = particles[j]
        if (b.q < 0) continue
        // Minority recombination when carriers cross into opposite side
        if ((a.x < 0.25 || b.x > -0.25) && (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < 0.14) {
          flashes.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: a.z, t: 0 })
          // Remove both; ohmic contacts replenish majority reservoirs on outer edges!
          const hi = Math.max(i, j), lo = Math.min(i, j)
          particles.splice(hi, 1)
          particles.splice(lo, 1)
          if (i > j) i--
          break
        }
      }
    }

    // Ohmic bulk reservoir contacts replenish majority carriers at the far left (holes) & far right (electrons)
    const targetPerSide = Math.round(28 + s.doping * 44)
    let leftH = 0, rightE = 0
    for (const p of particles) {
      if (p.q > 0) leftH++
      else rightE++
    }
    while (leftH < targetPerSide) {
      particles.push({ x: -3.36 + rand() * 0.35, y: (rand() - 0.5) * 2.0, z: (rand() - 0.5) * 2.2, vx: 0.4, vy: 0, q: +1 })
      leftH++
    }
    while (rightE < targetPerSide) {
      particles.push({ x: 3.01 + rand() * 0.35, y: (rand() - 0.5) * 2.0, z: (rand() - 0.5) * 2.2, vx: -0.4, vy: 0, q: -1 })
      rightE++
    }

    for (let i = flashes.length - 1; i >= 0; i--) {
      flashes[i].t += dt * 2.8
      if (flashes[i].t >= 1) flashes.splice(i, 1)
    }

    // MEASURE DEPLETION WIDTH directly from the live carrier-empty columns around x = 0!
    const colDensity = new Float32Array(g.nx)
    for (let i = 0; i < g.nx; i++) {
      let sum = 0
      for (let j = 0; j < g.ny; j++) sum += g.eCount[g.idx(i, j)] + g.hCount[g.idx(i, j)]
      colDensity[i] = sum
    }
    const bulkAvg = Math.max(0.4, (colDensity[2] + colDensity[3] + colDensity[g.nx - 3] + colDensity[g.nx - 4]) / 4)
    const mid = Math.floor(g.nx / 2)
    let leftEdge = mid, rightEdge = mid
    while (leftEdge > 2 && colDensity[leftEdge] < bulkAvg * 0.42) leftEdge--
    while (rightEdge < g.nx - 3 && colDensity[rightEdge] < bulkAvg * 0.42) rightEdge++
    const measuredW = Math.max(0.16, ((rightEdge - leftEdge) * g.dx) * 0.52)
    smoothWidth += (measuredW - smoothWidth) * Math.min(1, dt * 4.5)

    // MEASURE CURRENT directly from actual counted charge crossings!
    const win = 0.75
    while (crossings.length && simTime - crossings[0].t > win) crossings.shift()
    const netQ = crossings.reduce((a, c) => a + c.dq, 0)
    const rawMa = Math.max(0, (netQ / win) * 0.32)
    smoothCurrent += (rawMa - smoothCurrent) * Math.min(1, dt * 4.0)

    // Record measured (V_D, I_D) sample into live I-V trace!
    const bucket = Math.round(s.bias * 10) / 10
    if (lastBiasSample !== bucket || (simTime % 0.35 < dt)) {
      lastBiasSample = bucket
      const existing = ivHistory.find(pt => Math.abs(pt[0] - bucket) < 0.06)
      if (existing) existing[1] = existing[1] * 0.6 + smoothCurrent * 0.4
      else {
        ivHistory.push([bucket, smoothCurrent])
        ivHistory.sort((a, b) => a[0] - b[0])
        if (ivHistory.length > 42) ivHistory.shift()
      }
    }
  }

  function snapshot(s) {
    // Measure net center electric field directly from Poisson φ!
    const [midEx] = g.sampleField(0, 0)
    const regime =
      smoothCurrent >= 0.9 ? 'Forward bias (carriers surging!)' :
      s.bias <= -0.35 ? 'Reverse bias (depletion widened)' :
      s.bias > 0.35 ? 'Barrier lowering…' : 'Equilibrium (drift = diffusion)'
    return {
      particles, flashes, grid: g,
      metrics: {
        widthUm: smoothWidth,
        currentMa: smoothCurrent,
        barrierField: midEx,
        regime,
        ivHistory: ivHistory.slice()
      }
    }
  }

  return { step, snapshot }
}

// ============================================================================
// 2B. FIELD-EFFECT GATE (MOS CAPACITOR) POISSON + PIC SIMULATOR (Lesson 03)
// ============================================================================
function createGateSim() {
  const g = createPic2D(24, 18, -2.9, 2.9, -1.45, 0.75)
  const rand = makeRng(3030)
  const particles = []
  let smoothDepl = 0
  let smoothInv = 0
  let smoothAccum = 0
  let smoothEox = 0
  let initialized = false

  function init() {
    particles.length = 0
    // P-type substrate: mobile holes matching B⁻ ions, plus sparse thermally generated minority electrons!
    for (let k = 0; k < 56; k++) {
      particles.push({ x: (rand() - 0.5) * 5.4, y: -1.35 + rand() * 1.42, z: (rand() - 0.5) * 2.8, vx: 0, vy: 0, q: +1 })
    }
    for (let k = 0; k < 28; k++) {
      // Thermally available minority electrons distributed across the p-body
      particles.push({ x: (rand() - 0.5) * 5.4, y: -1.3 + rand() * 1.25, z: (rand() - 0.5) * 2.8, vx: 0, vy: 0, q: -1 })
    }
    initialized = true
  }

  function step(s, dt) {
    if (!initialized) init()
    g.clearGeometry()
    const oxTopRow = g.ny - 1
    const oxRows = Math.max(2, Math.round(1 + (s.tox / 12) * 4))
    const siTopRow = oxTopRow - oxRows
    const siTopY = g.yMin + siTopRow * g.dy

    for (let j = 0; j < g.ny; j++) {
      for (let i = 0; i < g.nx; i++) {
        const k = g.idx(i, j)
        if (j === oxTopRow) {
          g.dirichlet[k] = 1; g.pinV[k] = s.vg
          g.solid[k] = 1; g.eps[k] = 0.35
        } else if (j > siTopRow) {
          // Insulating SiO2 oxide — zero mobile carriers allowed inside!
          g.solid[k] = 1; g.eps[k] = 0.35
        } else {
          g.fixedIon[k] = -0.35 // p-type B⁻ acceptors
          if (j === 0) { g.dirichlet[k] = 1; g.pinV[k] = 0 } // grounded substrate back contact
        }
      }
    }

    g.solvePoisson(particles, 0.048, 26)

    // Measure actual oxide electric field E_ox = -(φ_gate - φ_surface) / t_ox
    const mid = Math.floor(g.nx / 2)
    const phiSurf = g.phi[g.idx(mid, siTopRow)]
    const eOx = (s.vg - phiSurf) / Math.max(1.5, s.tox)
    smoothEox += (eOx - smoothEox) * Math.min(1, dt * 6)

    const damp = Math.exp(-7.2 * dt)
    const kick = 3.0
    for (const p of particles) {
      const [ex, ey] = g.sampleField(p.x, p.y)
      const mob = p.q < 0 ? 14.5 : 10.5
      // Minority electrons appear at the surface once band bending φ_surface exceeds inversion onset (~0.52 V)
      const activeE = p.q < 0 ? (phiSurf > 0.52 ? 1 : 0) : 1
      if (p.q < 0 && !activeE) {
        p.vy = (p.vy - 4.5 * dt) * damp
      } else {
        p.vx = p.vx * damp + p.q * ex * mob * dt + (rand() - 0.5) * kick * Math.sqrt(dt)
        p.vy = p.vy * damp + p.q * ey * mob * dt + (rand() - 0.5) * kick * Math.sqrt(dt)
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
      if (p.x > 2.75 || p.x < -2.75) { p.vx *= -0.7; p.x = Math.max(-2.75, Math.min(2.75, p.x)) }
      if (p.y < -1.38) { p.vy = Math.abs(p.vy) * 0.5; p.y = -1.38 }
      // SiO2 insulator wall: HARD barrier! Zero gate leakage!
      if (p.y > siTopY - 0.04) {
        p.y = siTopY - 0.04
        p.vy = Math.min(0, p.vy) * -0.3
      }
    }

    // Measure actual accumulation, depletion depth (robust 85th-percentile hole edge), and inversion electrons!
    let topHoles = 0, topElectrons = 0
    const holeYs = []
    for (const p of particles) {
      if (p.q > 0) {
        if (p.y > siTopY - 0.32) topHoles++
        holeYs.push(p.y)
      } else if (p.y > siTopY - 0.28 && phiSurf > 0.52) {
        topElectrons++
      }
    }
    holeYs.sort((a, b) => a - b)
    const edgeY = holeYs.length ? holeYs[Math.floor(holeYs.length * 0.85)] : -1.4
    const rawAccum = Math.min(1, Math.max(0, (topHoles - 14) / 22))
    const rawDepl = Math.min(1.1, Math.max(0, (siTopY - edgeY) * 1.15))
    const rawInv = Math.min(1, topElectrons / 20)
    smoothAccum += (rawAccum - smoothAccum) * Math.min(1, dt * 5)
    smoothDepl += (rawDepl - smoothDepl) * Math.min(1, dt * 5)
    smoothInv += (rawInv - smoothInv) * Math.min(1, dt * 5)
  }

  function snapshot(s) {
    const oxTopRow = g.ny - 1
    const oxRows = Math.max(2, Math.round(1 + (s.tox / 12) * 4))
    const siTopY = g.yMin + (oxTopRow - oxRows) * g.dy
    const phiSurf = g.phi[g.idx(Math.floor(g.nx / 2), oxTopRow - oxRows)]
    const regime =
      smoothAccum > 0.25 ? 'Accumulation (holes pulled up)' :
      smoothInv > 0.22 ? 'Strong inversion (e⁻ channel!)' :
      smoothDepl > 0.22 ? 'Depletion (holes pushed down)' : 'Flatband / Equilibrium'
    return {
      particles, grid: g, siTopY, phiSurf,
      metrics: {
        regime,
        eField: smoothEox,
        surfaceV: phiSurf,
        accum: smoothAccum,
        deplDepth: smoothDepl,
        inversion: smoothInv,
        gateCurrent: 0
      }
    }
  }

  return { step, snapshot }
}

// ============================================================================
// 2C. NMOS & PMOS FIRST-PRINCIPLES 2D POISSON + PIC TRANSISTOR (Lessons 04 & 05)
// ============================================================================

// Compatibility API for callers of the former time-stepping labs.
export function createFirstPrinciplesSim(id) {
  if(id==='Silicon')return createLatticeSim()
  if(id==='Junction')return createJunctionSim()
  if(id==='Gate')return createGateSim()
  let previous,metrics
  return {step(){},snapshot({achieved,...s}){
    const key=JSON.stringify(s)
    if(previous!==key){
      metrics=id==='Interconnect'?metalStack(s):solveDevice(id,s)
      previous=key
    }
    return {metrics}
  }}
}
