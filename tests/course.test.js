import test from 'node:test'
import assert from 'node:assert/strict'
import { lessons, chapters, byId, names } from '../src/course.js'
import { semiconductors } from '../src/semiconductors.js'
import { hardware, chips, peripherals } from '../src/hardware.js'
import { boardFor, unwiredBoardFor, objectives, simulateHdl } from '../src/board.js'
import { layout } from '../src/interconnect.js'
import {
  saveWorkspace, loadWorkspace, createCheckpoint, listCheckpoints, deleteCheckpoint,
  serializeProject, parseProject, extractProjectExtras, applyProjectExtras,
  GUIDE_KEY, MYSTERIES_KEY
} from '../src/saveManager.js'
import { software } from '../src/software.js'

test('all lessons have unique IDs and do not collide with hardware chips or peripherals', () => {
  const seen = new Set()
  const peripheralIds = new Set(peripherals.map(p => p.id))
  const hardwareIds = new Set(hardware.map(l => l.id))
  for (const l of lessons) {
    assert.ok(!seen.has(l.id), `Duplicate lesson ID: ${l.id}`)
    seen.add(l.id)
    assert.equal(byId[l.id], l, `byId[${l.id}] should reference the exact lesson`)
    if (!l.ins) {
      assert.ok(!hardwareIds.has(l.id), `Software lesson ${l.id} collides with hardware lesson`)
      assert.ok(!peripheralIds.has(l.id), `Software lesson ${l.id} collides with peripheral ${l.id}`)
      assert.ok(!chips[l.id], `Software lesson ${l.id} collides with chip registry entry ${l.id}`)
    }
  }
  assert.equal(lessons.length, semiconductors.length + hardware.length + software.length)
})

test('all 15 chapters are populated and lessons contain required metadata', () => {
  assert.equal(chapters.length, names.length)
  assert.equal(chapters.length, 15)
  for (const [i, ch] of chapters.entries()) {
    assert.ok(ch.items.length > 0, `Chapter ${i} (${ch.name}) must not be empty`)
    for (const l of ch.items) {
      assert.equal(l.ch, i)
      assert.ok(l.title && l.goal && l.lesson, `Lesson ${l.id} is missing copy`)
      assert.ok(l.xp > 0, `Lesson ${l.id} should award XP`)
    }
  }
})

test('build-from-scratch starters begin unwired and Save/Checkpoints manager round-trips state', () => {
  // Core transistor & logic lessons start completely blank so learners place and wire from scratch
  for (const id of ['Inverter', 'Nand', 'Not', 'And', 'Or', 'Xor', 'Mux', 'DMux', 'HalfAdder', 'FullAdder', 'Bit', 'PC', 'Computer']) {
    const b = boardFor(chips[id], false)
    assert.equal(b.parts.length, 0, `${id} should start blank for build-from-scratch placement`)
    if (b.wires) assert.equal(b.wires.length, 0, `${id} should start with 0 wires`)
    const placed = unwiredBoardFor(chips[id])
    assert.ok(placed.parts.length > 0, `unwiredBoardFor(${id}) should provide unwired parts helper`)
  }
  // Larger multi-part chips (ALU, Add16, Register, RAM16K, Memory, CPU, DFF) start 100% unwired
  for (const id of ['DFF', 'Add16', 'ALU', 'Register', 'RAM8', 'RAM16K', 'Memory', 'CPU']) {
    const b = boardFor(chips[id], false)
    assert.ok(b.parts.length > 0)
    const wiredSignals = b.parts.flatMap(p => p.pins).filter(t => t.net && !['true', 'false'].includes(t.net))
    assert.equal(wiredSignals.length, 0, `${id} should start with 0 pre-wired signals, found ${wiredSignals.length}`)
  }

  // Save manager & named checkpoints round-trip using an in-memory mock Storage
  const mem = new Map()
  const mockStore = {
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v))
  }
  const defaults = { id: 'Silicon', done: {}, boards: {}, settings: { grid: true, labels: true, sound: false, motion: true } }
  const ws = { ...defaults, id: 'ALU', done: { Inverter: true, Nand: true }, boards: { Not: boardFor(chips.Not, true) } }
  assert.equal(saveWorkspace(ws, mockStore).ok, true)
  const loaded = loadWorkspace(defaults, mockStore)
  assert.equal(loaded.id, 'ALU')
  assert.equal(loaded.done.Nand, true)

  const { checkpoint } = createCheckpoint('After NAND', ws, { chipsBuilt: 2, totalChips: 38, xp: 200 }, mockStore)
  assert.equal(listCheckpoints(mockStore).length, 1)
  assert.equal(listCheckpoints(mockStore)[0].name, 'After NAND')

  const exported = serializeProject(ws, { chipsBuilt: 2, totalChips: 38, xp: 200 })
  const reimported = parseProject(exported, byId)
  assert.equal(reimported.id, 'ALU')
  assert.equal(reimported.done.Inverter, true)

  deleteCheckpoint(checkpoint.id, mockStore)
  assert.equal(listCheckpoints(mockStore).length, 0)
})

test('Unified .silica.json Save/Restore preserves guide & mysteries extras, legacy backups, and quota-safe checkpoints', () => {
  const mem = new Map()
  const store = {
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v))
  }
  const ws = {
    id: 'ALU',
    done: { Inverter: true, Nand: true, ALU: true },
    boards: { Not: boardFor(chips.Not, true) },
    settings: { grid: true, labels: true, sound: false, motion: true }
  }
  store.setItem(GUIDE_KEY, JSON.stringify({ step: 4, completed: [0, 1, 2, 3] }))
  store.setItem(MYSTERIES_KEY, JSON.stringify({ m1: true, m3: true }))

  // Export .silica.json including silica.guide.1 & silica_physics_mysteries_v1
  const exported = serializeProject(ws, { chipsBuilt: 3, totalChips: 38, xp: 400 }, store)
  const freshMem = new Map()
  const freshStore = {
    getItem: k => (freshMem.has(k) ? freshMem.get(k) : null),
    setItem: (k, v) => freshMem.set(k, String(v))
  }
  const restored = parseProject(exported, byId)
  const extras = extractProjectExtras(exported)
  applyProjectExtras(extras, freshStore)

  assert.equal(restored.id, 'ALU')
  assert.equal(restored.done.ALU, true)
  assert.deepEqual(JSON.parse(freshStore.getItem(GUIDE_KEY)), { step: 4, completed: [0, 1, 2, 3] })
  assert.deepEqual(JSON.parse(freshStore.getItem(MYSTERIES_KEY)), { m1: true, m3: true })

  // Legacy raw backup format also parses cleanly via parseProject
  const legacyRaw = JSON.stringify(ws)
  const fromLegacy = parseProject(legacyRaw, byId)
  assert.equal(fromLegacy.id, 'ALU')
  assert.equal(fromLegacy.done.Inverter, true)

  // Quota-limited storage: createCheckpoint must never throw and returns only saved checkpoints
  let quotaStore = new Map()
  const tightStorage = {
    getItem: k => (quotaStore.has(k) ? quotaStore.get(k) : null),
    setItem: (k, v) => {
      const parsed = JSON.parse(v)
      if (Array.isArray(parsed) && parsed.length > 3) throw new Error('QuotaExceededError')
      quotaStore.set(k, String(v))
    }
  }
  for (let i = 0; i < 8; i++) {
    const res = createCheckpoint('CP ' + i, ws, { chipsBuilt: i, totalChips: 38, xp: i * 100 }, tightStorage)
    assert.equal(res.ok, true)
    assert.ok(res.list.length <= 3, `Expected trimmed saved list <= 3, got ${res.list.length}`)
  }
  assert.equal(listCheckpoints(tightStorage).length, 3)

  // Completely full storage: never throws, reports ok=false
  const fullStorage = {
    getItem: () => null,
    setItem: () => { throw new Error('QuotaExceededError') }
  }
  const fullRes = createCheckpoint('Overflow', ws, {}, fullStorage)
  assert.equal(fullRes.ok, false)
  assert.equal(fullRes.checkpoint, null)
  assert.deepEqual(fullRes.list, [])
})

test('HDL live simulator, objective checks, and CMOS DRC pinpoint issues accurately', () => {
  // Empty Computer must NOT pre-check outputs or components as green
  const emptyComp = boardFor(chips.Computer, false)
  const compObjs = objectives(chips.Computer, emptyComp)
  assert.equal(compObjs.every(([, ok]) => !ok), true, 'Empty Computer should have 0 checked objectives')

  // Partial And (1/2 parts) must NOT mark Place components green
  const partialAnd = { parts: [boardFor(chips.And, true).parts[0]] }
  assert.equal(objectives(chips.And, partialAnd)[0][1], false, 'Partial And (1/2 parts) must not pass component count')

  // Live HDL simulation on Xor, Add16, and ALU
  const xorSim = simulateHdl(chips.Xor, boardFor(chips.Xor, true), { a: 1, b: 0 })
  assert.equal(xorSim.outs.out, 1)
  assert.equal(simulateHdl(chips.Xor, boardFor(chips.Xor, true), { a: 1, b: 1 }).outs.out, 0)
  assert.equal(simulateHdl(chips.Xor, boardFor(chips.Xor, false), { a: 1, b: 0 }).outs.out, 'Z')

  const addSim = simulateHdl(chips.Add16, boardFor(chips.Add16, true), { a: 1234, b: 4321 })
  assert.equal(addSim.outs.out, 5555)

  const aluSim = simulateHdl(chips.ALU, boardFor(chips.ALU, true), { x: 10, y: 25, zx: 0, nx: 0, zy: 0, ny: 0, f: 1, no: 0 })
  assert.equal(aluSim.outs.out, 35)
  assert.equal(aluSim.outs.zr, 0)
  assert.equal(aluSim.outs.ng, 0)

  // CMOS DRC catches IN-OUT short, floating gate, and floating output with pin labels
  const shortBoard = boardFor(chips.Short, false)
  const shortLayout = layout(chips.Short, shortBoard)
  assert.ok(shortLayout.issues.some(i => i.includes('Short between IN and OUT')), `Expected IN-OUT short, got ${shortLayout.issues}`)

  const unWiredInv = unwiredBoardFor(chips.Inverter)
  const unWiredLayout = layout(chips.Inverter, unWiredInv)
  assert.ok(unWiredLayout.issues.some(i => i.includes('Floating gate (Z)')), 'Must flag floating gates')
  assert.ok(unWiredLayout.issues.some(i => i.includes('Floating output (Z)')), 'Must flag floating output')
})
