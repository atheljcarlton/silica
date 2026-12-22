import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { buildFullDie, BUILTIN_PROGRAMS, disassembleHack } from '../src/fullDie.js'
import { buildAllFloorplans } from '../src/floorplanner.js'
import { queryVisibleLOD, locateMemoryBit } from '../src/dieHierarchy.js'
import { chips } from '../src/hardware.js'
import { boardFor } from '../src/board.js'
import { assemble } from '../src/engine.js'

test('Full Die flattens Hack CPU to 2,856 CMOS NAND cells (11,424 live MOSFETs) with valid spatial layout', () => {
  const die = buildFullDie({})
  assert.deepEqual(die.problems, [], 'Expected zero netlist or CMOS NAND problems')
  const st = die.stats()
  assert.equal(st.cellCount, 2856)
  assert.equal(st.mosfetCount, 11424)
  assert.ok(die.wires.length > 2000, `Expected >2000 inter-cell routes, got ${die.wires.length}`)
  // Every cell has finite non-NaN 2D die coordinates within CPU core bounds
  const regionCounts = {}
  for (const c of die.cells) {
    assert.ok(Number.isFinite(c.x) && Number.isFinite(c.z), `Invalid coord on cell ${c.index}`)
    assert.ok(c.x >= -13 && c.x <= 20, `Cell x out of CPU core: ${c.x}`)
    assert.ok(c.z >= -28 && c.z <= 28, `Cell z out of CPU core: ${c.z}`)
    regionCounts[c.region] = (regionCounts[c.region] || 0) + 1
  }
  for (const reg of ['CTRL', 'PC', 'AREG', 'DREG', 'ALU_PREP', 'ALU_ADD', 'ALU_FLAGS']) {
    assert.ok(regionCounts[reg] > 20, `Region ${reg} should be populated, got ${regionCounts[reg] || 0}`)
  }
  assert.equal(regionCounts.ALU_ADD, 240, 'Add16 should contain 16 * 15 = 240 NAND cells across 16 bit slices')
})

test('Full Die runs Fibonacci through flattened CMOS gates with real causal ripple-carry depth', async () => {
  const die = buildFullDie({})
  const words = await die.loadAsmProgram(BUILTIN_PROGRAMS.fibonacci.asm)
  assert.ok(words > 15)
  let maxSeenPass = 0
  for (let i = 0; i < 120; i++) {
    die.tick()
    const p = die.stats().maxPass
    if (p > maxSeenPass) maxSeenPass = p
  }
  assert.deepEqual(
    Array.from(die.ram.slice(0, 8)),
    [1, 1, 2, 3, 5, 8, 13, 21],
    'Flattened 11,424-MOSFET CPU should compute exact Fibonacci sequence into RAM'
  )
  assert.ok(
    maxSeenPass >= 10,
    `Expected multi-stage causal ripple-carry depth >= 10, got ${maxSeenPass}`
  )
})

test('Full Die runs Counter and Screen Sweep writing live pixels into embedded Screen memory', async () => {
  const die = buildFullDie({})
  await die.loadAsmProgram(BUILTIN_PROGRAMS.counter.asm)
  for (let i = 0; i < 40; i++) die.tick()
  assert.ok(die.ram[0] >= 3, `Counter RAM[0] should increment, got ${die.ram[0]}`)
  assert.ok(die.screen[0] > 0, `Counter should write live bits to screen[0], got ${die.screen[0]}`)

  await die.loadAsmProgram(BUILTIN_PROGRAMS.wave.asm)
  for (let i = 0; i < 80; i++) die.tick()
  const nonZeroWords = die.screen.slice(0, 32).filter(w => w !== 0).length
  assert.ok(nonZeroWords >= 3, `Screen Sweep should populate multiple screen words, got ${nonZeroWords}`)
})

test('VLSI Floorplanner generates non-overlapping layouts with true M3/M4 routes & vias and real SA optimization savings', () => {
  const plans = buildAllFloorplans(185, 1337)
  for (const fp of Object.values(plans)) {
    assert.equal(fp.placed.length, 6, `${fp.id} should place all 6 Hack macro blocks`)
    assert.ok(fp.routes.length > 50, `${fp.id} should route multi-bit M3/M4 buses`)
    assert.ok(fp.vias.length > 50, `${fp.id} should place physical M2/M3/M4 vias`)
    // Strict non-overlap check between all pairs of placed blocks
    for (let i = 0; i < fp.placed.length; i++) {
      for (let j = i + 1; j < fp.placed.length; j++) {
        const a = fp.placed[i], b = fp.placed[j]
        const overlap = !(a.x1 <= b.x0 + 0.01 || b.x1 <= a.x0 + 0.01 || a.z1 <= b.z0 + 0.01 || b.z1 <= a.z0 + 0.01)
        assert.equal(overlap, false, `Blocks ${a.id} and ${b.id} overlap in floorplan ${fp.id}`)
      }
    }
  }
  // Simulated Annealing & Timing-Driven SA must genuinely outperform Naive Linear baseline!
  assert.ok(plans.annealed.savings.wirePct > 25, `Expected SA wirelength savings > 25%, got ${plans.annealed.savings.wirePct}%`)
  assert.ok(plans.annealed.savings.areaPct > 10, `Expected SA area savings > 10%, got ${plans.annealed.savings.areaPct}%`)
  assert.ok(plans.timing.metrics.maxClockMhz > plans.linear.metrics.maxClockMhz * 1.15, 'Timing-driven SA must improve f_max significantly over linear baseline')
})

test('92.9M-MOSFET Hierarchical LOD expands RAM[0] Bit 0 down 7 levels to 17 live CMOS NANDs (68 MOSFETs)', async () => {
  const die = buildFullDie({})
  const plans = buildAllFloorplans(185, 1337)
  const fp = plans.harvard
  die.relayoutCpu(fp.blockMap.CPU)
  await die.loadAsmProgram(BUILTIN_PROGRAMS.fibonacci.asm)
  for (let i = 0; i < 40; i++) die.tick()
  assert.equal(die.ram[0], 1, 'Fibonacci RAM[0] should be 1')

  // Locate RAM16K address 0, Bit 0 and aim a PerspectiveCamera directly at it at deep zoom
  const loc = locateMemoryBit(fp, 'RAM16K', 0, 0)
  assert.ok(loc && loc.w > 0 && loc.h > 0)
  const zoom = 115 / Math.max(loc.w, loc.h)
  const dist = 148 / zoom
  const cam = new T.PerspectiveCamera(34, 16 / 9, Math.max(1e-5, dist * 0.008), 600)
  cam.position.set(loc.cx, dist, loc.cz + dist * 0.05)
  cam.lookAt(loc.cx, 0, loc.cz)
  cam.updateMatrixWorld()

  const lod = queryVisibleLOD(fp, die, cam, 1280, 720, zoom)
  assert.ok(lod.telemetry.maxDepth >= 7, `Expected LOD depth >= 7, got ${lod.telemetry.maxDepth}`)
  assert.ok(lod.leafNands.length >= 17, `Expected expanded Bit cell to yield >= 17 live NANDs (68 MOSFETs), got ${lod.leafNands.length}`)
  // Verify the expanded DFF final NAND reflects the actual stored bit RAM[0] bit 0 = 1!
  const bit0Nands = lod.leafNands.filter(n => n.path.includes('Bit[0]/DFF'))
  assert.equal(bit0Nands.length, 9, 'DFF inside RAM[0] Bit[0] must expand into 9 CMOS NANDs')
  assert.equal(bit0Nands[7].valOut, 1, 'Expanded DFF Q output must match live RAM[0] bit 0 = 1')
})

test('Recursive CPU/ALU hierarchy decomposes CPU -> ALU -> Add16 -> FullAdder -> HalfAdder -> Xor with hierarchical buses', () => {
  const die = buildFullDie({})
  const plans = buildAllFloorplans(185, 1337)
  const fp = plans.harvard
  die.relayoutCpu(fp.blockMap.CPU)

  const cpu = die.cpuTree
  assert.ok(cpu && cpu.children.length === 7, 'CPU should decompose into 7 architectural subsystems')
  assert.ok(cpu.buses.length >= 10, `CPU should have >=10 inter-subsystem buses, got ${cpu.buses.length}`)

  const alu = cpu.childMap.get('u7:ALU')
  assert.ok(alu && alu.children.length === 15, 'ALU should decompose into all 15 official Nand2Tetris sub-chips')
  assert.ok(alu.buses.length >= 18, `ALU should have >=18 internal buses, got ${alu.buses.length}`)

  const add16 = alu.childMap.get('u7:Add16')
  assert.ok(add16 && add16.children.length === 16, 'Add16 should decompose into 16 bit slices')
  assert.equal(add16.buses.length, 15, 'Add16 should have 15 ripple-carry interconnects between bits 0..15')

  const fa5 = add16.children[5]
  assert.equal(fa5.children.length, 3, 'FullAdder[5] should decompose into HalfAdder[0], HalfAdder[1], Or[2]')
  assert.ok(fa5.buses.length >= 2, 'FullAdder[5] should route internal wires between HalfAdders and Or')

  // Aim PerspectiveCamera right at ALU and confirm LOD emits ALU sub-chips + hierarchical buses!
  const cx = 0.5 * (alu.x0 + alu.x1), cz = 0.5 * (alu.z0 + alu.z1)
  const zoom = 72 / Math.max(alu.x1 - alu.x0, alu.z1 - alu.z0)
  const dist = 148 / zoom
  const cam = new T.PerspectiveCamera(34, 16 / 9, Math.max(1e-5, dist * 0.008), 600)
  cam.position.set(cx, dist, cz + dist * 0.05)
  cam.lookAt(cx, 0, cz)
  cam.updateMatrixWorld()

  const lod = queryVisibleLOD(fp, die, cam, 1280, 720, zoom)
  assert.ok(lod.centerChain.some(c => c.kind === 'ALU'), 'Center breadcrumb must include ALU')
  assert.ok(lod.tiles.some(t => t.path.includes('u7:ALU/u7:Add16')), 'Zooming into ALU must reveal Add16 sub-chip')
  assert.ok(lod.internalRoutes.some(r => r.isBus && r.depth >= 2), 'Zooming into ALU must emit hierarchical inter-chip buses')
})

test('Mid-build unwired learner boards never crash Full Die or dieFabric and report fallback chips cleanly', () => {
  const midBuildBoards = {
    Nand: boardFor(chips.Nand, false),
    Not: boardFor(chips.Not, false),
    And: { parts: [{ id: 'u171234', type: 'Nand', pins: [{ pin: 'a', net: 'a' }, { pin: 'b', net: '' }, { pin: 'out', net: 'out' }] }] },
    ALU: boardFor(chips.ALU, false),
    CPU: boardFor(chips.CPU, false)
  }
  const die = buildFullDie(midBuildBoards)
  assert.ok(die.cells.length === 2856, `Expected fallback full CPU cells, got ${die.cells.length}`)
  assert.ok(die.fallbackChips.includes('Nand'), 'Unfinished Nand should be listed in fallbackChips')
  assert.ok(die.fallbackChips.includes('CPU'), 'Unfinished CPU should be listed in fallbackChips')
  assert.ok(die.fallbackChips.includes('ALU'), 'Unfinished ALU should be listed in fallbackChips')
  assert.ok(die.fallbackChips.includes('Not'), 'Unfinished Not should be listed in fallbackChips')

  const fp = buildAllFloorplans(185, 1337).harvard
  die.relayoutCpu(fp.blockMap.CPU)
  die.tick()
  const cam = new T.PerspectiveCamera(34, 16 / 9, 0.1, 600)
  cam.position.set(0, 60, 20)
  cam.lookAt(0, 0, 0)
  cam.updateMatrixWorld()
  const lod = queryVisibleLOD(fp, die, cam, 1280, 720, 2.2)
  assert.ok(lod.tiles.length > 0, 'LOD query should succeed cleanly on mid-build fallback die')
})

test('Custom-ID and reordered learner CPU/ALU/PC lay out cleanly with finite coordinates and full execution', async () => {
  const scramble = b => {
    const cloned = structuredClone(b)
    cloned.parts.reverse()
    cloned.parts.forEach((p, i) => { p.id = 'u17123456' + String(i).padStart(2, '0') })
    return cloned
  }
  const learnerBoards = {
    CPU: scramble(boardFor(chips.CPU, true)),
    ALU: scramble(boardFor(chips.ALU, true)),
    PC: scramble(boardFor(chips.PC, true))
  }
  const die = buildFullDie(learnerBoards)
  assert.deepEqual(die.fallbackChips, [], 'Valid custom-ID learner CPU/ALU/PC should NOT need fallback')
  assert.deepEqual(die.problems, [], 'Valid custom-ID learner CPU/ALU/PC should have zero netlist problems')
  assert.equal(die.cells.length, 2856)

  for (const c of die.cells) {
    assert.ok(Number.isFinite(c.x) && Number.isFinite(c.z), `Cell ${c.index} (${c.path}) has invalid coord (${c.x}, ${c.z})`)
    assert.ok(c.cw > 0 && c.ch > 0, `Cell ${c.index} has non-positive size`)
    assert.ok(c.x >= -13 && c.x <= 20 && c.z >= -28 && c.z <= 28, `Cell ${c.index} out of CPU bounds: (${c.x}, ${c.z})`)
  }
  for (const key of ['CTRL', 'PC', 'AREG', 'DREG', 'ALU', 'ALU_ADD']) {
    const r = die.regions[key]
    assert.ok(r && r.x1 > r.x0 && r.z1 > r.z0, `Region ${key} must have positive box dimensions`)
  }

  await die.loadAsmProgram(BUILTIN_PROGRAMS.fibonacci.asm)
  let maxCrit = 0
  for (let i = 0; i < 120; i++) {
    die.tick()
    maxCrit = Math.max(maxCrit, die.stats().critPathLen)
  }
  assert.deepEqual(Array.from(die.ram.slice(0, 8)), [1, 1, 2, 3, 5, 8, 13, 21])
  assert.ok(maxCrit >= 10, `Critical-path causal chain should trace >= 10 gates, got ${maxCrit}`)
})

test('Hack instruction disassembler accurately round-trips A-instructions and C-instructions', async () => {
  const cases = [
    '@0', '@16', '@16384', '@24576',
    'D=A', 'M=M+1', 'D=M', 'M=!D', 'M=D+1;JGT',
    'MD=M+1', 'D=D-A', 'A=M-1', 'D;JLT', '0;JMP',
    'AMD=D|M;JNE', 'A=A-1', 'D=D+M', 'M=-1', 'D=0', 'M=1'
  ]
  const words = await assemble(cases.join('\n'))
  assert.equal(words.length, cases.length)
  cases.forEach((expected, i) => {
    assert.equal(disassembleHack(words[i]), expected, `Disassembly mismatch for word 0x${words[i].toString(16)}`)
  })
})
