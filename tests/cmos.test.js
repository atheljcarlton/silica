import test from 'node:test'
import assert from 'node:assert/strict'
import { chips } from '../src/hardware.js'
import { boardFor, simulate, checkMos, checkLatch } from '../src/board.js'
import { layout } from '../src/interconnect.js'
import { estimate } from '../src/process.js'
import { inventory, buildFabric } from '../src/fabric.js'

test('CMOS inverter distinguishes valid logic, floating Z, and rail conflict X', () => {
  const starter = boardFor(chips.Inverter, false)
  assert.equal(simulate(chips.Inverter, starter, { in: 0 }).out, 'Z')
  assert.equal(checkMos(chips.Inverter, starter).ok, false)

  const solved = boardFor(chips.Inverter, true)
  assert.equal(simulate(chips.Inverter, solved, { in: 0 }).out, 1)
  assert.equal(simulate(chips.Inverter, solved, { in: 1 }).out, 0)
  assert.equal(checkMos(chips.Inverter, solved).ok, true)

  const shorted = { ...solved, wires: [...solved.wires, ['VDD', 'GND', { layer: 1 }]] }
  const extracted = layout(chips.Inverter, shorted)
  assert.ok(extracted.issues.some(i => i.includes('Short')), 'VDD-GND short must raise an issue')
  assert.equal(simulate(chips.Inverter, shorted, { in: 0 }, extracted).out, 'X')
})

test('CMOS physical process labs validate vias, isolation, sizing, and routing length', () => {
  for (const id of ['Via', 'Short', 'Sizing', 'Route']) {
    const l = chips[id]
    const starter = boardFor(l, false)
    const solved = boardFor(l, true)
    assert.equal(checkMos(l, starter).ok, false, `${id} starter should fail`)
    assert.equal(checkMos(l, solved).ok, true, `${id} solution should pass`)
  }
  const viaStarter = layout(chips.Via, boardFor(chips.Via, false))
  assert.ok(viaStarter.issues.some(i => i.includes('Open route')))
  assert.equal(simulate(chips.Via, boardFor(chips.Via, false), { in: 0 }, viaStarter).out, 'Z')

  const sizingSolved = estimate(boardFor(chips.Sizing, true), layout(chips.Sizing, boardFor(chips.Sizing, true)))
  assert.ok(Math.abs(sizingSolved.rise / sizingSolved.fall - 1) <= 0.05)

  const routeStarter = layout(chips.Route, boardFor(chips.Route, false))
  const routeSolved = layout(chips.Route, boardFor(chips.Route, true))
  assert.ok(routeStarter.length >= 19)
  assert.ok(routeSolved.length < 19)
})

test('CMOS NAND and master-slave DFF latch pass reference checks', () => {
  assert.equal(checkMos(chips.Nand, boardFor(chips.Nand, false)).ok, false)
  assert.equal(checkMos(chips.Nand, boardFor(chips.Nand, true)).ok, true)
  assert.throws(() => checkLatch(boardFor(chips.DFF, false)))
  assert.equal(checkLatch(boardFor(chips.DFF, true)).ok, true)
})

test('hierarchical CMOS fabric boots Computer and drills down to a single latch and NAND', () => {
  const counts = inventory({})
  assert.equal(counts.cells.Nand, 4)
  assert.equal(counts.cells.CPU, 11424)
  assert.ok(counts.total > 90_000_000, `Expected >90M MOSFETs, got ${counts.total}`)

  const paths = [
    [{ name: 'Computer' }],
    [{ name: 'Computer' }, { name: 'CPU', instance: 'u1' }],
    [{ name: 'Computer' }, { name: 'Memory', instance: 'u2' }, { name: 'RAM16K', instance: 'u2' }, { name: 'RAM4K', instance: 'u1' }, { name: 'RAM512', instance: 'u1' }, { name: 'RAM64', instance: 'u1' }, { name: 'RAM8', instance: 'u1' }, { name: 'Register', instance: 'u1' }, { name: 'Bit', instance: 'u0' }, { name: 'DFF', instance: 'u1' }, { name: 'Nand', instance: 'u4' }],
  ]
  for (const path of paths) {
    const f = buildFabric({}, path)
    for (let i = 0; i < 10; i++) f.tick()
    const snap = f.read()
    assert.deepEqual(snap.problems, [], `Unexpected problems at ${path.map(p => p.name).join('/')}`)
    assert.equal(snap.words.get('Computer/u2/u2')[0], 1, 'RAM[0] should increment to 1')
    assert.equal(snap.words.get('Computer/u2/u3')[0], 1, 'SCREEN[0] should increment to 1')
  }
})
