import test from 'node:test'
import assert from 'node:assert/strict'
import { semiconductors, semiInitial, semiTrack, semiSteps, semiCheck } from '../src/semiconductors.js'
import { createFirstPrinciplesSim } from '../src/firstPrinciples.js'
import { getSiliconBandStructure, solveFermiLevel } from '../src/quantumBands.js'

function simulate(sim, id, state, seconds = 1.6) {
  let s = state
  const frames = Math.round(seconds * 60)
  for (let i = 0; i < frames; i++) {
    sim.step(s, 1 / 60)
    if (i % 6 === 5) s = semiTrack(id, s, sim.snapshot(s).metrics)
  }
  const metrics = sim.snapshot(s).metrics
  s = semiTrack(id, s, metrics)
  return { s, metrics }
}

test('all 7 semiconductor lessons fail at starter state and pass at solved state', () => {
  assert.equal(semiconductors.length, 7)
  for (const l of semiconductors) {
    const start = semiInitial(l.id, false)
    assert.equal(semiCheck(l, start).ok, false, `${l.id} starter should not pass unchanged`)
    assert.ok(semiSteps(l, start).length >= 3, `${l.id} should have at least 3 guided steps`)
    assert.equal(semiCheck(l, semiInitial(l.id, true)).ok, true, `${l.id} solved state should pass`)
  }
})

test('Silicon & Doping: unified diamond-cubic all-electron MD + Vogl sp³s* band structure', () => {
  const bs = getSiliconBandStructure()
  assert.ok(bs.gapEv > 1.0 && bs.gapEv < 1.3, `Expected indirect Si bandgap ~1.17 eV, got ${bs.gapEv}`)
  assert.ok(bs.ecMinU > bs.gammaU + 0.25, 'Silicon conduction band minimum must be indirect along Γ -> X')
  assert.ok(solveFermiLevel('N', 0.6, 300).ionizedFrac > 0.9, 'Donors should ionize at 300K')
  assert.ok(solveFermiLevel('N', 0.6, 60).ionizedFrac < 0.15, 'Donors should freeze out at 60K')

  const l = semiconductors.find(t => t.id === 'Silicon')
  const sim = createFirstPrinciplesSim('Silicon')
  let s = semiInitial('Silicon', false)

  // Room temperature intrinsic diamond-cubic Si: all 64 electrons locked in 32 sp³ bonds
  let r = simulate(sim, 'Silicon', s, 1.5)
  assert.ok(Math.abs(r.metrics.currentMa) < 0.18, `300K intrinsic Si should lock tight, got ${r.metrics.currentMa}`)

  // Heating kicks electrons out of sp³ wells purely via Langevin thermal fluctuations
  r = simulate(sim, 'Silicon', { ...r.s, temp: 510 }, 2.2)
  assert.equal(r.s.achieved.thermal, true, 'Thermal MD pair generation should emerge at 510K')

  // Phosphorus N-type: Pauli exclusion rejects 5th electrons into conduction band
  r = simulate(sim, 'Silicon', { ...r.s, dopant: 'N', dose: 0.8, field: 1.2, temp: 300 }, 2.2)
  const nCurrent = r.metrics.currentMa
  assert.ok(nCurrent > 0.45, `Expected emergent N-type MD current > 0.45 mA, got ${nCurrent}`)
  assert.equal(r.s.achieved.ntype, true)

  // Boron P-type: missing bond electrons enable saddle crossing -> slower emergent hole current
  r = simulate(sim, 'Silicon', { ...r.s, dopant: 'P', dose: 0.8, field: 1.2, temp: 300 }, 2.6)
  const pCurrent = r.metrics.currentMa
  assert.ok(pCurrent > 0.12, `Expected emergent P-type MD hole current > 0.12 mA, got ${pCurrent}`)
  assert.ok(nCurrent > pCurrent, `Free N-type electrons (${nCurrent}) should outpace emergent P-type holes (${pCurrent})`)
  assert.equal(semiCheck(l, r.s).ok, true)
})

test('PN Junction depletion and forward rectification emerge from 2D Poisson + PIC', () => {
  const l = semiconductors.find(t => t.id === 'Junction')
  const sim = createFirstPrinciplesSim('Junction')
  let s = semiInitial('Junction', false)

  let r = simulate(sim, 'Junction', s, 1.2)
  const eqW = r.metrics.widthUm
  assert.ok(eqW > 0.3 && r.metrics.currentMa < 0.05, 'Equilibrium depletion barrier should emerge naturally')

  // Reverse bias widens measured depletion and blocks current
  r = simulate(sim, 'Junction', { ...r.s, bias: -2.0 }, 1.2)
  assert.ok(r.metrics.widthUm > eqW * 1.4, 'Reverse bias must widen emergent depletion zone')
  assert.ok(r.metrics.currentMa < 0.05, 'Reverse bias must block current')
  assert.equal(r.s.achieved.reverse, true)

  // Forward bias collapses barrier and counts real carrier crossings
  r = simulate(sim, 'Junction', { ...r.s, bias: 0.9, doping: 0.8 }, 1.8)
  assert.ok(r.metrics.widthUm < eqW, 'Forward bias must collapse emergent depletion zone')
  assert.ok(r.metrics.currentMa > 0.4, `Expected emergent forward current > 0.4 mA, got ${r.metrics.currentMa}`)
  assert.equal(semiCheck(l, r.s).ok, true)
})

test('Field-Effect Gate exhibits emergent accumulation, depletion, and inversion with zero leakage', () => {
  const l = semiconductors.find(t => t.id === 'Gate')
  const sim = createFirstPrinciplesSim('Gate')
  let s = semiInitial('Gate', false)

  let r = simulate(sim, 'Gate', { ...s, vg: -0.7 }, 1.5)
  assert.ok(r.metrics.accum >= 0.25, 'Negative V_G should pull holes into accumulation')

  r = simulate(sim, 'Gate', { ...r.s, vg: 0.45 }, 1.5)
  assert.ok(r.metrics.deplDepth >= 0.18, 'Small positive V_G should push holes down into depletion')

  r = simulate(sim, 'Gate', { ...r.s, vg: 1.5, tox: 8 }, 1.6)
  const thickInv = r.metrics.inversion
  assert.ok(thickInv >= 0.25, 'High V_G should pull minority electrons into inversion')
  assert.equal(r.metrics.gateCurrent, 0)

  r = simulate(sim, 'Gate', { ...r.s, vg: 1.5, tox: 3 }, 1.5)
  assert.ok(r.metrics.inversion > thickInv, 'Thinner oxide should increase emergent inversion density')
  assert.equal(semiCheck(l, r.s).ok, true)
})

test('NMOS, PMOS, Wells, and Interconnect emerge from first-principles solvers', () => {
  // NMOS
  const nmosL = semiconductors.find(t => t.id === 'NMOS')
  const nSim = createFirstPrinciplesSim('NMOS')
  let nr = simulate(nSim, 'NMOS', { ...semiInitial('NMOS', false), fabGate: true, fabSd: true, fabContacts: true, vgs: 0, vds: 1.3 }, 1.2)
  assert.ok(nr.metrics.idMa < 0.05, 'NMOS must block current at V_GS = 0')
  nr = simulate(nSim, 'NMOS', { ...nr.s, vgs: 1.5 }, 2.0)
  assert.ok(nr.metrics.idMa > 0.4, `Expected emergent NMOS drain current > 0.4 mA, got ${nr.metrics.idMa}`)
  assert.equal(semiCheck(nmosL, nr.s).ok, true)

  // PMOS
  const pmosL = semiconductors.find(t => t.id === 'PMOS')
  const pSim = createFirstPrinciplesSim('PMOS')
  let pr = simulate(pSim, 'PMOS', { ...semiInitial('PMOS', false), fabWell: true, fabGateSd: true, vg: 1.8, wp: 1.2 }, 1.2)
  assert.ok(pr.metrics.idMa < 0.05, 'PMOS must be OFF at V_G = VDD')
  pr = simulate(pSim, 'PMOS', { ...pr.s, vg: 0.0, wp: 1.2 }, 1.8)
  const narrowId = pr.metrics.idMa
  assert.ok(narrowId > 0.15, `Expected emergent PMOS hole current > 0.15 mA, got ${narrowId}`)
  pr = simulate(pSim, 'PMOS', { ...pr.s, vg: 0.0, wp: 2.4 }, 1.8)
  assert.ok(pr.metrics.idMa > narrowId * 1.4, 'Widening PMOS W_p should scale emergent hole current')
  assert.equal(semiCheck(pmosL, pr.s).ok, true)

  // Wells
  const wellsL = semiconductors.find(t => t.id === 'Wells')
  const wSim = createFirstPrinciplesSim('Wells')
  let wr = simulate(wSim, 'Wells', { ...semiInitial('Wells', false), pulse: true }, 1.0)
  assert.equal(wr.metrics.latchup, true)
  wr = simulate(wSim, 'Wells', { ...wr.s, wellTap: true, subTap: true, sti: true }, 1.0)
  assert.equal(wr.metrics.latchup, false)
  assert.equal(semiCheck(wellsL, wr.s).ok, true)

  // Interconnect
  const icL = semiconductors.find(t => t.id === 'Interconnect')
  const cSim = createFirstPrinciplesSim('Interconnect')
  let cr = simulate(cSim, 'Interconnect', { ...semiInitial('Interconnect', false), contacts: true }, 0.2)
  assert.equal(cr.metrics.shorted, true)
  cr = simulate(cSim, 'Interconnect', { ...cr.s, dielectric: true, liftM2: true, vias: true }, 0.2)
  assert.equal(cr.metrics.clean, true)
  assert.equal(semiCheck(icL, cr.s).ok, true)
})
