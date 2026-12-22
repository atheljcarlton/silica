// Automated Numerical Validation Suite for the High-Performance Semiconductor Physics Laboratory
//
// Validates:
//   1. 1D Crank-Nicolson TDSE: unitary norm preservation, energy conservation, free Gaussian
//      analytical spreading sigma(t), and quantum tunneling through a rectangular barrier.
//   2. Open-System NEGF Transport: Hamiltonian Hermiticity, quantized ballistic transmission T(E)=1,
//      exact detailed balance I(V_D=0)=0, spectral sum rule (optical theorem), impurity scattering,
//      and self-consistent 1D Poisson convergence.
//   3. 2D PDE MOSFET -> Extracted Compact MNA CMOS Inverter: switching ratio, rail-to-rail VTC,
//      regenerative voltage gain, noise margins, and transient switching energy bound >= C_L*V_DD^2.
//   4. Live Cross-Backend Numerical Verification: compares Browser O(N) RGF NEGF against
//      independent Python SciPy dense complex LU inversion (backend/server.py) to < 1e-10.

import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import * as esbuild from 'esbuild'

const tmpDir = mkdtempSync(path.join(tmpdir(), 'silica-sci-test-'))

async function loadTs(relPath) {
  const outFile = path.join(tmpDir, path.basename(relPath, '.ts') + '.mjs')
  await esbuild.build({
    entryPoints: [path.resolve(relPath)],
    outfile: outFile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
  })
  return import(pathToFileURL(outFile).href)
}

const tdse = await loadTs('src/sci/physics/tdse.ts')
const negf = await loadTs('src/sci/physics/negf.ts')
const cmos = await loadTs('src/sci/physics/cmosCircuit.ts')
const tdse2d = await loadTs('src/sci/physics/tdse2d.ts')
const blochHoles = await loadTs('src/sci/physics/blochHoles.ts')
const pnTransient = await loadTs('src/sci/physics/pnTransient.ts')
const bandFormation = await loadTs('src/sci/physics/bandFormation.ts')
const tcadSculptor = await loadTs('src/sci/physics/tcadSculptor.ts')
const materials = await loadTs('src/sci/physics/materials.ts')
const topology = await loadTs('src/sci/curriculum/topology.ts')

test.after(() => {
  try {
    rmSync(tmpDir, { recursive: true, force: true })
  } catch {}
})

test('TDSE Crank-Nicolson: free Gaussian spreading matches exact analytical width & open CAP exits cleanly', () => {
  // 1. Exact closed-box unitary analytical Gaussian spreading benchmark
  let state = tdse.createTdseState({
    nPoints: 320,
    lengthNm: 32,
    preset: 'free',
    boundary: 'hard-wall',
    x0Nm: 10,
    sigma0Nm: 1.4,
    kineticEv: 0.16,
    dtFs: 0.15,
  })
  const e0 = state.expectEnergyEv
  state = tdse.stepTdseState(state, 90) // t = 13.5 fs

  assert.ok(state.normDrift < 1e-11, `Expected unitary norm drift < 1e-11, got ${state.normDrift}`)
  assert.ok(
    Math.abs(state.expectEnergyEv - e0) < 1e-6,
    `Energy conservation drift too large: ${Math.abs(state.expectEnergyEv - e0)}`,
  )
  const exactSigma = tdse.analyticalFreePacketSigma(1.4, state.timeFs, state.params.mEffRatio)
  const relErr = Math.abs(state.expectSigmaNm - exactSigma) / exactSigma
  assert.ok(
    relErr < 0.03,
    `Free Gaussian sigma(t)=${state.expectSigmaNm.toFixed(4)} vs analytical=${exactSigma.toFixed(4)} (relErr=${relErr})`,
  )

  // 2. Open absorbing CAP boundary: wavepacket exits right boundary cleanly with ZERO bounce back!
  let openState = tdse.createTdseState({
    nPoints: 256,
    lengthNm: 24,
    preset: 'free',
    boundary: 'absorbing',
    x0Nm: 10,
    sigma0Nm: 1.3,
    kineticEv: 0.28,
    dtFs: 0.15,
  })
  openState = tdse.stepTdseState(openState, 160) // ~24 fs: exits right boundary cleanly
  assert.ok(openState.normDrift < 1e-10, `Open 1D CAP continuity drift=${openState.normDrift}`)
  assert.ok(openState.absorbedRight > 0.75 && openState.insideProb < 0.25, 'Wavepacket must radiate out right open boundary without bouncing')
})

test('TDSE Crank-Nicolson: quantum tunneling yields finite T > 0 for E0 < V0 and R + T = 1', () => {
  let state = tdse.createTdseState({
    nPoints: 280,
    lengthNm: 26,
    preset: 'barrier',
    barrierEv: 0.30,
    barrierWidthNm: 1.0,
    x0Nm: 7.5,
    sigma0Nm: 1.3,
    kineticEv: 0.22, // Strictly below barrier height V0 = 0.30 eV!
    dtFs: 0.15,
  })
  state = tdse.stepTdseState(state, 160) // 24 fs — packet collides with barrier

  assert.ok(Math.abs(state.reflectedProb + state.transmittedProb - 1) < 1e-9)
  assert.ok(state.transmittedProb > 0.02, `Expected quantum tunneling T > 2%, got ${state.transmittedProb}`)
  assert.ok(state.reflectedProb > 0.15, `Expected partial reflection R > 15%, got ${state.reflectedProb}`)
  assert.ok(state.diagnostics.converged, 'All TDSE validation checks should pass')
})

test('NEGF Quantum Transport: clean ballistic channel achieves quantized T(E)=1 & exact I(0)=0', () => {
  const res = negf.solveNegfTransport({
    nSites: 32,
    barrierEv: 0,
    vds: 0,
    efEv: 0.25,
    impurities: [],
    selfConsistentPoisson: false,
  })

  // Exact zero-bias detailed balance
  assert.ok(Math.abs(res.currentUa) < 1e-12, `Expected exact I(0)=0, got ${res.currentUa}`)
  assert.ok(Math.abs(res.zeroBiasCurrentUa) < 1e-12)

  // Inside the conduction band (E > 0.08 eV), ballistic transmission must equal 1.000!
  let checked = 0
  for (let k = 0; k < res.energiesEv.length; k++) {
    const E = res.energiesEv[k]
    if (E > 0.08 && E < 0.7) {
      assert.ok(
        Math.abs(res.transmission[k] - 1.0) < 1e-3,
        `Ballistic T(E=${E.toFixed(2)}) expected ~1.0, got ${res.transmission[k]}`,
      )
      checked++
    }
  }
  assert.ok(checked > 20)
  assert.ok(res.diagnostics.converged, 'All NEGF validation checks should pass')
})

test('NEGF Quantum Transport: gate barrier & impurities modulate current physically with SCF Poisson', () => {
  const open = negf.solveNegfTransport({
    nSites: 40,
    barrierEv: 0.0,
    vds: 0.28,
    efEv: 0.16,
    selfConsistentPoisson: true,
  })
  const gated = negf.solveNegfTransport({
    nSites: 40,
    barrierEv: 0.48,
    vds: 0.28,
    efEv: 0.16,
    selfConsistentPoisson: true,
  })
  const doped = negf.solveNegfTransport({
    nSites: 40,
    barrierEv: 0.48,
    vds: 0.28,
    efEv: 0.16,
    impurities: [{ site: 20, species: 'P', strengthEv: 0.30, screeningNm: 1.1 }],
    selfConsistentPoisson: true,
  })

  assert.ok(
    open.currentUa > gated.currentUa * 2.5,
    `Gate barrier must strongly suppress drain current (open=${open.currentUa.toFixed(3)}, gated=${gated.currentUa.toFixed(3)})`,
  )
  assert.ok(
    Math.abs(doped.currentUa - gated.currentUa) > 1e-3,
    'Substitutional P donor potential must measurably modify transport current',
  )
  assert.ok(gated.diagnostics.converged)
  assert.ok(doped.diagnostics.converged)
})

test('Device-to-Circuit Bridge: 2D PDE MOSFET extraction & MNA CMOS Inverter regenerate digital logic', () => {
  const inv = cmos.solveCmosInverterMNA(1.8, 2.2, 25)
  const { nmos, pmos } = inv.extracted

  assert.ok(nmos.onOffRatio > 100, `NMOS 2D PDE Ion/Ioff expected > 100, got ${nmos.onOffRatio}`)
  assert.ok(pmos.onOffRatio > 100, `PMOS 2D PDE Ion/Ioff expected > 100, got ${pmos.onOffRatio}`)
  assert.ok(inv.vtc.vout[0] > 1.78, `Logic high V_OH expected ~1.8 V, got ${inv.vtc.vout[0]}`)
  assert.ok(inv.vtc.vout[inv.vtc.vout.length - 1] < 0.02, 'Logic low V_OL expected ~0 V')
  assert.ok(inv.vtc.maxGain > 5, `Regenerative gain |Av| expected > 5, got ${inv.vtc.maxGain}`)
  assert.ok(inv.vtc.nmlV > 0.35 && inv.vtc.nmhV > 0.35, 'Noise margins should exceed 0.35 V')
  assert.ok(
    inv.transient.switchingEnergyFj >= 0.95 * inv.transient.idealCapEnergyFj,
    `Switching energy ${inv.transient.switchingEnergyFj} fJ must satisfy >= C_L*V_DD^2 (${inv.transient.idealCapEnergyFj} fJ)`,
  )
  assert.ok(inv.diagnostics.converged, 'All CMOS MNA validation checks must pass')
})

test('Cross-Backend Verification: Browser O(N) RGF NEGF agrees with Python SciPy dense-LU to < 1e-10', async () => {
  const port = 8769
  const proc = spawn('python', ['backend/server.py', '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let errLog = ''
  proc.stderr?.on('data', (d) => { errLog += d.toString() })

  try {
    // Wait for server health
    let healthy = false
    for (let attempt = 0; attempt < 50; attempt++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/health`)
        if (r.ok) {
          healthy = true
          break
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 150))
    }
    assert.ok(healthy, `Optional Python backend/server.py failed to start. stderr: ${errLog}`)

    // Run Browser O(N) RGF NEGF
    const browser = negf.solveNegfTransport({
      nSites: 36,
      barrierEv: 0.24,
      vds: 0.25,
      efEv: 0.20,
      nEnergy: 90,
      impurities: [{ site: 18, species: 'P', strengthEv: 0.22, screeningNm: 1.0 }],
      selfConsistentPoisson: true,
    })

    // Send exact same potential & energy grid to independent Python SciPy dense LU solver
    const res = await fetch(`http://127.0.0.1:${port}/solve/negf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nSites: browser.params.nSites,
        spacingNm: browser.params.spacingNm,
        mEffRatio: browser.params.mEffRatio,
        vds: browser.params.vds,
        efEv: browser.params.efEv,
        tempK: browser.params.tempK,
        etaEv: browser.params.etaEv,
        potentialEv: Array.from(browser.potentialEv),
        energiesEv: Array.from(browser.energiesEv),
      }),
    })
    assert.equal(res.status, 200)
    const py = await res.json()

    let maxTDiff = 0
    for (let k = 0; k < browser.transmission.length; k++) {
      const d = Math.abs(browser.transmission[k] - py.transmission[k])
      if (d > maxTDiff) maxTDiff = d
    }
    const curDiff = Math.abs(browser.currentUa - py.currentUa)
    assert.ok(
      maxTDiff < 1e-10,
      `Cross-backend NEGF T(E) mismatch: maxDiff=${maxTDiff.toExponential(3)}`,
    )
    assert.ok(
      curDiff < 1e-8,
      `Cross-backend NEGF current mismatch: |dI|=${curDiff.toExponential(3)} uA`,
    )

    // Also test exact 216-atom (3x3x3 diamond, 1080x1080 CSR) sparse sp3s* ARPACK donor solver!
    const dRes = await fetch(`http://127.0.0.1:${port}/solve/donor-supercell`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ species: 'P', size: 3 }),
    })
    assert.equal(dRes.status, 200)
    const dJson = await dRes.json()
    assert.equal(dJson.nAtoms, 216)
    assert.equal(dJson.dim, 1080)
    const pSum = dJson.atoms.reduce((acc, a) => acc + a.prob, 0)
    assert.ok(Math.abs(pSum - 1.0) < 1e-6, `216-atom ARPACK donor wavefunction norm=${pSum}`)
  } finally {
    proc.kill()
  }
})

test('Wave 1A: 2D Open-Boundary CAP TDSE eliminates periodic wrap-around, conserves P_in+P_abs=1 & shows Bragg reflection', () => {
  // 1. Free wavepacket fired straight at right open edge must radiate OUT (insideProb drops) with ZERO wrap-around!
  let free = tdse2d.createTdse2DState({
    n: 128,
    padCells: 20,
    preset: 'free-sandbox',
    kineticEv: 0.44,
    dtFs: 0.16,
  })
  free = tdse2d.stepTdse2DState(free, 140) // ~22.4 fs — crosses right edge into cubic CAP!
  assert.ok(free.normDrift < 1e-9, `Open continuity drift P_in + P_abs - 1 too large: ${free.normDrift}`)
  assert.ok(free.edgeLeakage < 1e-3, `Outer edge wrap-around leakage too large: ${free.edgeLeakage}`)
  assert.ok(
    free.absorbedRight > 0.35 && free.absorbedLeft < 0.015,
    `Free right-moving wave must exit RIGHT open boundary without wrapping to LEFT (absR=${free.absorbedRight.toFixed(3)}, absL=${free.absorbedLeft.toFixed(3)})`,
  )

  // 2. Semi-infinite 2D Bragg crystal at k = pi/a reflects strongly out the left open boundary!
  let bragg = tdse2d.createTdse2DState({
    n: 128,
    padCells: 20,
    preset: 'bragg-crystal',
    kineticEv: 0.44,
    potentialEv: 0.48,
    featureNm: 2.10,
    dtFs: 0.14,
  })
  bragg = tdse2d.stepTdse2DState(bragg, 120)
  assert.ok(bragg.normDrift < 1e-9)
  assert.ok(bragg.edgeLeakage < 1e-3)
  assert.ok(bragg.leftProb > 0.45, `Expected strong Bragg reflection R > 45%, got ${(bragg.leftProb * 100).toFixed(1)}%`)

  // 3. Paint a barrier directly inside the visible viewport and verify local V(x,y) updates
  const painted = tdse2d.paintPotential2D(bragg, 0.5, 0.5, 1.0, 0.8, 'barrier')
  const midIdx = (painted.padCells + (painted.nView >> 1)) * painted.n + (painted.padCells + (painted.nView >> 1))
  assert.ok(painted.potentialEv[midIdx] > 0.7, 'Painted barrier should raise local potential V(x,y)')
})

test('Wave 1B: Bloch Oscillations reverse velocity at m* < 0 & prove exact Valence-Sea Hole Identity', () => {
  const s0 = blochHoles.evaluateBlochHoles({ band: 'valence', fieldMvCm: 2.2, k0Frac: 0.15 }, 0)
  const sMid = blochHoles.evaluateBlochHoles({ band: 'valence', fieldMvCm: 2.2, k0Frac: 0.15 }, s0.blochPeriodFs * 0.45)

  assert.ok(s0.normError < 1e-11, `Peierls wavepacket norm error=${s0.normError}`)
  assert.ok(s0.mEffCurrentRatio < 0, `Near valence top m* must be negative, got ${s0.mEffCurrentRatio}`)
  assert.ok(s0.vgCurrentAFs * sMid.vgCurrentAFs < 0, 'Wavepacket must reverse group velocity (Bloch oscillation!)')
  assert.ok(Math.abs(s0.fullBandCurrent) < 1e-12, `Filled valence band must carry 0 current, got ${s0.fullBandCurrent}`)
  assert.ok(sMid.holeIdentityResidual < 1e-12, `Valence-sea hole identity residual=${sMid.holeIdentityResidual}`)
})

test('Wave 1C: Transient P-N Formation grows built-in voltage V_bi & opposing drift from neutral t=0 slabs', () => {
  let st = pnTransient.createPnTransientState({ naCm3: 4e16, ndCm3: 6e16, tempK: 300 }, false)
  assert.equal(st.builtInPotentialV, 0, 'Separated neutral slabs must start with 0 V built-in potential')

  // Join crystals and evolve forward in physical time!
  for (let i = 0; i < 45; i++) {
    st = pnTransient.stepPnTransientState(st, 4)
  }
  assert.ok(
    Math.abs(st.builtInPotentialV - st.analyticalVbiV) < 0.12,
    `Emergent V_bi=${st.builtInPotentialV.toFixed(3)} V should converge near analytical ${st.analyticalVbiV.toFixed(3)} V`,
  )
  assert.ok(st.peakDriftACm2 > 0.65 * st.peakDiffACm2, 'Opposing drift must grow to balance diffusion surge')
  assert.ok(st.measuredDepletionUm > 0.05, 'Depletion width must emerge dynamically from Poisson-SG')
})

test('Wave 1D: NEGF Büttiker Dephasing Probes transform ballistic conductance into linear Ohm’s Law R(L)', () => {
  const ballistic = negf.computeOhmsLawLengthSweep(0, 0.25)
  const diffusive = negf.computeOhmsLawLengthSweep(0.16, 0.25)

  assert.ok(
    Math.abs(ballistic.ohmicSlopeKOhmPerNm) < 0.05,
    `Ballistic wire resistance must be L-independent, got slope=${ballistic.ohmicSlopeKOhmPerNm}`,
  )
  assert.ok(
    diffusive.ohmicSlopeKOhmPerNm > 0.8 && diffusive.linearityR2 > 0.98,
    `Dephased wire must obey linear Ohm's Law R(L) (slope=${diffusive.ohmicSlopeKOhmPerNm.toFixed(2)}, R2=${diffusive.linearityR2.toFixed(3)})`,
  )
})

test('Wave 2: Push-Atoms-Together Band Opening, 3D Δ-Valley Bloch State & 216-Atom Donor Cloud', () => {
  const eq = bandFormation.evaluatePeriodicAtBondLength(2.352, 'sp3s*')
  assert.ok(eq.gapEv > 1.0 && eq.gapEv < 1.35, `Equilibrium Si sp3s* gap expected ~1.17 eV, got ${eq.gapEv}`)

  const delta = bandFormation.evaluateBlochState3D([0.81, 0, 0], 4, 'sp3d5s*')
  const mid = bandFormation.evaluateBlochState3D([0.42, 0, 0], 4, 'sp3d5s*')
  assert.ok(delta.vgMagAFs < 1.2, `Near Δ-valley minimum |v_g| should be small, got ${delta.vgMagAFs}`)
  assert.ok(mid.vgMagAFs > 3.0, `Mid-band propagating Bloch wave should have high |v_g|, got ${mid.vgMagAFs}`)

  const donor = bandFormation.computeDonor216Browser()
  assert.ok(donor.nAtoms > 500, `Expected open spherical Si nanocrystal > 500 atoms, got ${donor.nAtoms}`)
  const pSum = donor.atoms.reduce((s, a) => s + a.prob, 0)
  assert.ok(Math.abs(pSum - 1.0) < 1e-6)
})

test('Wave 3: 3D FinFET/GAA cut DIBL vs Planar, WKB Oxide Tunneling & Material Thermal Stability (Si/Ge/SiC)', () => {
  const planar = tcadSculptor.solve3DGateArchitecture('planar', 14, 0.8, 1.0, 1.8, 300)
  const finfet = tcadSculptor.solve3DGateArchitecture('finfet', 14, 0.8, 1.0, 1.8, 300)
  const gaa = tcadSculptor.solve3DGateArchitecture('gaa', 14, 0.8, 1.0, 1.8, 300)

  assert.ok(
    gaa.diblMvPerV < finfet.diblMvPerV && finfet.diblMvPerV < planar.diblMvPerV,
    `Expected DIBL ordering GAA (${gaa.diblMvPerV.toFixed(0)}) < FinFET (${finfet.diblMvPerV.toFixed(0)}) < Planar (${planar.diblMvPerV.toFixed(0)})`,
  )
  assert.ok(gaa.gateControlFactor > finfet.gateControlFactor && finfet.gateControlFactor > planar.gateControlFactor)

  // WKB direct gate tunneling grows exponentially as oxide thins from 3.0 nm -> 0.9 nm
  const jThick = materials.computeWkbGateTunneling(3.0, 1.5)
  const jThin = materials.computeWkbGateTunneling(0.9, 1.5)
  assert.ok(jThin > jThick * 1e5, `Expected exponential WKB tunneling growth (thin=${jThin}, thick=${jThick})`)

  // Thermal reliability: at 520 K, narrow-gap Ge enters thermal runaway while wide-gap SiC stays clean!
  const geHot = materials.computeStackPhysics({ ...materials.DEFAULT_PHYSICS_ENV, material: 'Ge', tempK: 520 })
  const sicHot = materials.computeStackPhysics({ ...materials.DEFAULT_PHYSICS_ENV, material: 'SiC', tempK: 520 })
  assert.ok(geHot.bitFlipProbPerCycle > 0.1, `Hot Ge (520 K) should suffer thermal faults, got p=${geHot.bitFlipProbPerCycle}`)
  assert.equal(sicHot.bitFlipProbPerCycle, 0, 'Wide-gap 4H-SiC at 520 K must remain fault-free!')
})

test('Topological Curriculum DAG: strict acyclic ordering 01..12 with complete plain-English graph decoders', () => {
  const steps = topology.TOPO_CURRICULUM
  assert.equal(steps.length, 12, 'Expected 12 sequential guided curriculum steps')
  const seenIds = new Set()
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i]
    assert.equal(s.num, i + 1, `Step index ${i} must have num=${i + 1}, got ${s.num}`)
    assert.ok(!seenIds.has(s.id), `Duplicate step id: ${s.id}`)
    seenIds.add(s.id)

    // Strict topological property: every prerequisite must strictly precede this step (1 <= p < s.num)
    if (s.num === 1) {
      assert.equal(s.prereqs.length, 0, 'Step 01 must assume zero quantum prerequisites')
    } else {
      assert.ok(s.prereqs.length >= 1, `Step ${s.num} (${s.id}) must explicitly build on prior step(s)`)
    }
    for (const p of s.prereqs) {
      assert.ok(
        Number.isInteger(p) && p >= 1 && p < s.num,
        `Step ${s.num} (${s.id}) has invalid prerequisite #${p} (violates strict topological order)`,
      )
    }

    // Every single step must explicitly teach how to read its graph axes, colors, and physical meaning
    assert.ok(s.hook.length > 15 && s.story.length > 25, `Step ${s.num} missing intuitive hook/story`)
    assert.ok(s.graphGuide.xAxis.length > 10, `Step ${s.num} missing X-axis decoder`)
    assert.ok(s.graphGuide.yAxis.length > 10, `Step ${s.num} missing Y-axis decoder`)
    assert.ok(s.graphGuide.colors.length >= 2, `Step ${s.num} missing color legend decoders`)
    assert.ok(s.graphGuide.watchFor.length > 15, `Step ${s.num} missing 'watchFor' guidance`)
    assert.ok(s.tryThis.length > 15 && s.takeaway.length > 15, `Step ${s.num} missing Try This / Takeaway`)
  }
})
