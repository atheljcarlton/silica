// Full-die flattened microprocessor netlist, spatial macro floorplanner, and
// gate-delay wavefront simulator for the entire Hack Computer.
// Flattens EVERY gate of the CPU down to individual CMOS NAND standard cells
// (4 MOSFETs each, including all 9 NANDs per DFF!) and couples them to live
// ROM32K, RAM16K, and 512x256 Screen memory macros on one continuous silicon die.

import { chips, portName } from './hardware.js'
import { boardFor, simulate } from './board.js'
import { layout, rc } from './interconnect.js'
import { assemble } from './engine.js'

const alias = t => chips[t]?.id ?? t
const span = p => {
  const m = p.match(/\[(\d+)(?:\.\.(\d+))?\]/)
  return m ? [+m[1], +(m[2] ?? m[1])] : [0, null]
}

export const BUILTIN_PROGRAMS = {
  counter: {
    name: 'Counter & Screen',
    desc: 'Increments RAM[0] and sweeps bits across Screen memory.',
    asm: `// Count in RAM[0] and draw pattern into SCREEN
@0
M=M+1
D=M
@16384
M=D
@16385
M=!D
@16416
M=D
@0
0;JMP`
  },
  fibonacci: {
    name: 'Fibonacci (ALU stress)',
    desc: 'Computes Fibonacci numbers into RAM[0..12], lighting up the 16-bit ALU carry chain.',
    asm: `// Fibonacci: RAM[0]=1, RAM[1]=1, RAM[2..12]=prev+cur
@1
D=A
@0
M=D
@1
M=D
@2
D=A
@20
M=D
(LOOP)
@20
A=M-1
D=M
A=A-1
D=D+M
@20
A=M
M=D
@16384
M=D
@20
MD=M+1
@14
D=D-A
@LOOP
D;JLT
@0
0;JMP`
  },
  wave: {
    name: 'Screen Sweep',
    desc: 'Paints bold glowing stripes vertically across the embedded 512×256 Screen memory macro.',
    asm: `// Paint a bold vertical cyan stripe column down the 512x256 Screen
@16384
D=A
@10
M=D
@21845
D=A
@11
M=D
(DRAW)
@11
D=M
@10
A=M
M=D
A=A+1
M=-1
A=A+1
M=D
A=A+1
M=-1
@32
D=A
@10
M=D+M
@11
M=!M
@10
D=M
@20480
D=D-A
@DRAW
D;JLT
@0
0;JMP`
  }
}

// Synchronous pre-assembled fallback counter program (same as fabric.js) so startup is instant
const DEFAULT_WORDS = [0, 0xfc10, 1, 0xe7d0, 0, 0xe308, 16384, 0xe308, 16385, 0xe348, 0, 0xea87]

const HACK_COMP_A0 = {
  0b101010: '0',   0b111111: '1',   0b111010: '-1',
  0b001100: 'D',   0b110000: 'A',   0b001101: '!D',
  0b110001: '!A',  0b001111: '-D',  0b110011: '-A',
  0b011111: 'D+1', 0b110111: 'A+1', 0b001110: 'D-1',
  0b110010: 'A-1', 0b000010: 'D+A', 0b010011: 'D-A',
  0b000111: 'A-D', 0b000000: 'D&A', 0b010101: 'D|A'
}
const HACK_DEST = ['', 'M', 'D', 'MD', 'A', 'AM', 'AD', 'AMD']
const HACK_JUMP = ['', 'JGT', 'JEQ', 'JGE', 'JLT', 'JNE', 'JLE', 'JMP']

/**
 * Decode any 16-bit Hack ROM machine word into exact Hack Assembly syntax
 * (e.g. 0x0010 -> "@16", 0xEC10 -> "D=A", 0xF789 -> "M=M+1;JGT").
 */
export function disassembleHack(word) {
  const w = (word >>> 0) & 0xffff
  if ((w & 0x8000) === 0) return '@' + (w & 0x7fff)
  const a = (w >> 12) & 1
  const compBits = (w >> 6) & 0x3f
  const baseComp = HACK_COMP_A0[compBits]
  const comp = baseComp
    ? (a ? baseComp.replaceAll('A', 'M') : baseComp)
    : `ALU(${a ? 'M' : 'A'}:${compBits.toString(2).padStart(6, '0')})`
  const dest = HACK_DEST[(w >> 3) & 7]
  const jump = HACK_JUMP[w & 7]
  return (dest ? dest + '=' : '') + comp + (jump ? ';' + jump : '')
}

function isUsableHdlBoard(l, b) {
  if (!b?.parts?.length) return false
  const driven = new Set(['true', 'false', ...Object.keys(l.ins || {})])
  for (const p of b.parts) {
    const typeName = alias(p.type)
    const def = chips[typeName]
    if (!def || !def.ins || typeName === l.id) return false
    for (const { pin, net } of p.pins || []) {
      if (!net) continue
      const pName = portName(pin)
      if (def.outs && def.outs[pName]) driven.add(portName(net))
    }
  }
  for (const outName of Object.keys(l.outs || {})) {
    if (!driven.has(outName)) return false
  }
  for (const p of b.parts) {
    const def = chips[alias(p.type)]
    for (const inName of Object.keys(def.ins || {})) {
      if (inName === 'clk') continue
      const assigned = (p.pins || []).filter(t => portName(t.pin) === inName && t.net)
      if (!assigned.length) return false
      if (assigned.some(t => !driven.has(portName(t.net)))) return false
    }
  }
  return true
}

function getBoard(name, boards, fallbackChips) {
  const l = chips[alias(name)]
  if (!l) return null
  const userBoard = boards[l.id]
  if (userBoard?.parts) {
    if (l.id === 'Nand' || l.id === 'DFF') return userBoard
    if (isUsableHdlBoard(l, userBoard)) return userBoard
    if (fallbackChips) fallbackChips.add(l.id)
  }
  return boardFor(l, true)
}

// Classify which major architectural block a flattened gate belongs to inside CPU
function classifyRegion(pathStr) {
  if (pathStr.includes(':ALU/')) {
    const bitM = pathStr.match(/:Add16\/u(\d+):FullAdder/)
    if (bitM) return { region: 'ALU_ADD', bit: Math.min(15, Number(bitM[1])), label: 'ALU · Add16 Bit ' + Math.min(15, Number(bitM[1])) }
    if (pathStr.includes(':Add16/')) return { region: 'ALU_ADD', bit: 0, label: 'ALU · Add16' }
    if (pathStr.includes(':Or8Way/') || /:ALU\/[^/]+:(?:Or|Not)(?:\/|$)/.test(pathStr)) return { region: 'ALU_FLAGS', bit: 0, label: 'ALU · Flags (zr, ng)' }
    return { region: 'ALU_PREP', bit: 0, label: 'ALU · Shapers & Mux' }
  }
  if (pathStr.includes(':PC/')) return { region: 'PC', bit: 0, label: 'Program Counter' }
  if (pathStr.includes(':ARegister/')) return { region: 'AREG', bit: 0, label: 'A-Register (16-bit)' }
  if (pathStr.includes(':DRegister/')) return { region: 'DREG', bit: 0, label: 'D-Register (16-bit)' }
  return { region: 'CTRL', bit: 0, label: 'Instruction & Jump Decoder' }
}

// Distinct semantic palettes for recursive CPU/ALU hierarchical color-coding
const HIER_PALETTE = [
  '#38bdf8', '#34d399', '#f59e0b', '#a78bfa',
  '#f472b6', '#22d3ee', '#fb7185', '#a3e635',
  '#60a5fa', '#fbbf24', '#c084fc', '#2dd4bf'
]

const CPU_TOP_META = {
  CTRL:      { label: 'Control & Jump',   short: 'CTRL',   color: '#f59e0b' },
  u2_Mux16:  { label: 'A-Input Mux16',    short: 'A-Mux',  color: '#38bdf8' },
  u3_ARegister:{ label: 'A-Register',     short: 'A-Reg',  color: '#a78bfa' },
  u5_DRegister:{ label: 'D-Register',     short: 'D-Reg',  color: '#f472b6' },
  u6_Mux16:  { label: 'A/M Select Mux16', short: 'AM-Mux', color: '#2dd4bf' },
  u17_PC:    { label: 'Program Counter',  short: 'PC',     color: '#60a5fa' },
  u7_ALU:    { label: 'ALU (16-bit)',     short: 'ALU',    color: '#34d399' }
}

const ALU_CHILD_META = {
  'u0:Mux16':  { label: 'zx · Zero X (Mux16)',   short: 'zx',     color: '#38bdf8' },
  'u1:Not16':  { label: '!x · Inv X (Not16)',    short: '!x',     color: '#818cf8' },
  'u2:Mux16':  { label: 'nx · Neg X (Mux16)',    short: 'nx',     color: '#60a5fa' },
  'u3:Mux16':  { label: 'zy · Zero Y (Mux16)',   short: 'zy',     color: '#f472b6' },
  'u4:Not16':  { label: '!y · Inv Y (Not16)',    short: '!y',     color: '#fb7185' },
  'u5:Mux16':  { label: 'ny · Neg Y (Mux16)',    short: 'ny',     color: '#e879f9' },
  'u6:And16':  { label: 'x & y (And16)',         short: 'And16',  color: '#34d399' },
  'u7:Add16':  { label: 'x + y (Add16)',         short: 'Add16',  color: '#22d3ee' },
  'u8:Mux16':  { label: 'f · Op Sel (Mux16)',    short: 'f-Mux',  color: '#f59e0b' },
  'u9:Not16':  { label: '!out · Inv (Not16)',    short: '!out',   color: '#fb923c' },
  'u10:Mux16': { label: 'no · Neg Out (Mux16)',  short: 'no-Mux', color: '#fbbf24' },
  'u11:Or8Way':{ label: 'zr Lo (Or8Way[0..7])',  short: 'Or8Lo',  color: '#fb7185' },
  'u12:Or8Way':{ label: 'zr Hi (Or8Way[8..15])', short: 'Or8Hi',  color: '#f43f5e' },
  'u13:Or':    { label: 'zr Combine (Or)',       short: 'zr-Or',  color: '#c084fc' },
  'u14:Not':   { label: 'zr Invert (Not)',       short: 'zr-Not', color: '#a3e635' }
}

const PC_CHILD_META = {
  'u0:Inc16':    { label: 'Inc16 (+1 Adder)', short: 'Inc16',  color: '#22d3ee' },
  'u1:Mux16':    { label: 'inc Mux16',        short: 'inc',    color: '#38bdf8' },
  'u2:Mux16':    { label: 'load Mux16',       short: 'load',   color: '#a78bfa' },
  'u3:Mux16':    { label: 'reset Mux16',      short: 'reset',  color: '#f472b6' },
  'u4:Register': { label: 'PC Register',      short: 'PC-Reg', color: '#34d399' }
}

const CTRL_SEGMENTS = new Set([
  'u0:Not', 'u1:Or', 'u4:And', 'u8:And', 'u9:Or', 'u10:Not',
  'u11:And', 'u12:And', 'u13:And', 'u14:Or', 'u15:Or', 'u16:And'
])
const CTRL_KINDS = new Set(['Not', 'And', 'Or', 'Nand', 'Xor', 'Mux', 'DMux'])
const CPU_KIND_META = {
  CTRL:      { label: 'Control & Jump',   short: 'CTRL',   color: '#f59e0b' },
  ARegister: { label: 'A-Register',       short: 'A-Reg',  color: '#a78bfa' },
  DRegister: { label: 'D-Register',       short: 'D-Reg',  color: '#f472b6' },
  Register:  { label: 'Register',         short: 'Reg',    color: '#a78bfa' },
  Mux16:     { label: 'Data Mux16',       short: 'Mux16',  color: '#38bdf8' },
  PC:        { label: 'Program Counter',  short: 'PC',     color: '#60a5fa' },
  ALU:       { label: 'ALU (16-bit)',     short: 'ALU',    color: '#34d399' }
}

/**
 * Build the TRUE recursive HDL hierarchy tree directly from all 2,856 flattened CPU NAND cells!
 * Every node (CPU -> ALU -> Add16 -> FullAdder[k] -> HalfAdder -> Xor -> Nand) retains exact
 * children, cell lists, MOSFET counts, semantic labels, and colors.
 */
function buildCpuHierarchy(cells) {
  const root = {
    key: 'CPU',
    kind: 'CPU',
    label: `CPU (${(cells.length * 4).toLocaleString()} MOSFETs)`,
    shortLabel: 'CPU',
    path: 'Computer/CPU',
    depth: 1,
    color: '#38e8d0',
    parent: null,
    children: [],
    childMap: new Map(),
    cells: [],
    mosfets: cells.length * 4,
    buses: [],
    x0: 0, z0: 0, x1: 0, z1: 0
  }

  const cellLeafNode = new Array(cells.length)

  function getOrCreate(parent, rawSeg, idxHint) {
    if (parent.childMap.has(rawSeg)) return parent.childMap.get(rawSeg)
    const parts = rawSeg.split(':')
    const instId = parts[0]
    const chipKind = parts[1] || instId
    const depth = parent.depth + 1
    let label = chipKind
    let shortLabel = chipKind
    let color = HIER_PALETTE[(parent.children.length + idxHint) % HIER_PALETTE.length]

    if (parent.key === 'CPU') {
      const m = CPU_TOP_META[rawSeg.replace(':', '_')] || CPU_KIND_META[chipKind]
      if (m) { label = m.label; shortLabel = m.short; color = m.color }
    } else if (parent.kind === 'ALU') {
      const m = ALU_CHILD_META[rawSeg]
      if (m) { label = m.label; shortLabel = m.short; color = m.color }
    } else if (parent.kind === 'PC') {
      const m = PC_CHILD_META[rawSeg]
      if (m) { label = m.label; shortLabel = m.short; color = m.color }
    } else {
      const numM = instId.match(/^u(\d+)$/)
      if (numM) {
        const k = Number(numM[1])
        label = `${chipKind}[${k}]`
        shortLabel = `${chipKind}[${k}]`
        color = HIER_PALETTE[k % HIER_PALETTE.length]
      }
    }

    const node = {
      key: rawSeg,
      kind: chipKind,
      label,
      shortLabel,
      path: parent.path + '/' + rawSeg,
      depth,
      color,
      parent,
      children: [],
      childMap: new Map(),
      cells: [],
      mosfets: 0,
      buses: [],
      x0: 0, z0: 0, x1: 0, z1: 0
    }
    parent.childMap.set(rawSeg, node)
    parent.children.push(node)
    return node
  }

  for (const c of cells) {
    root.cells.push(c)
    // c.path starts with "Computer/CPU/..."
    const segs = c.path.split('/').slice(2) // e.g. ['u7:ALU', 'u7:Add16', 'u5:FullAdder', ..., 'u0:Nand']
    // Group CPU's 1-bit glue control gates under a single 'CTRL' subsystem regardless of part ID/order
    const firstKind = segs[0]?.split(':')[1] || segs[0]
    const isCtrlSeg = segs.length > 0 && (CTRL_SEGMENTS.has(segs[0]) || CTRL_KINDS.has(firstKind))
    const normSegs = isCtrlSeg ? ['CTRL', ...segs] : segs

    let cur = root
    // Stop one segment before the individual Nand leaf (the parent of Nand is the leaf gate group or DFF,
    // and each individual Nand cell is also stored in its own leaf node if its parent has >1 Nand)
    for (let s = 0; s < normSegs.length - 1; s++) {
      cur = getOrCreate(cur, normSegs[s], s)
      cur.cells.push(c)
      cur.mosfets += 4
    }
    // Register the individual Nand cell as a leaf reference
    c.parentNode = cur
    cellLeafNode[c.index] = cur
  }

  // Ensure composite gates that mix sub-chips with direct Nand leaves (e.g., Or = Not + Not + Nand,
  // And = Nand + Not) give each direct Nand its own sibling leaf node so EVERY cell is placed cleanly!
  function wrapDirectLeaves(n) {
    if (n.children.length > 0) {
      const directCells = n.cells.filter(c => c.parentNode === n)
      for (const c of directCells) {
        const lastSeg = c.path.split('/').at(-1)
        const leaf = getOrCreate(n, lastSeg, n.children.length)
        leaf.cells.push(c)
        leaf.mosfets += 4
        c.parentNode = leaf
        cellLeafNode[c.index] = leaf
      }
      for (const ch of n.children) wrapDirectLeaves(ch)
    }
  }
  wrapDirectLeaves(root)

  // Sort numeric bit-slice children (u0, u1, ... u15) cleanly by index
  function sortTree(n) {
    n.children.sort((a, b) => {
      const ma = a.key.match(/^u(\d+):/)
      const mb = b.key.match(/^u(\d+):/)
      if (ma && mb) return Number(ma[1]) - Number(mb[1])
      return 0
    })
    for (const ch of n.children) sortTree(ch)
  }
  sortTree(root)

  return { root, cellLeafNode }
}

/**
 * Recursively pack any hierarchy node's children cleanly into [x0, z0, x1, z1] with crisp
 * structural gutters so EVERY child sits strictly inside its parent box down to individual NANDs!
 */
function layoutNodeRecursive(node, x0, z0, x1, z1) {
  node.x0 = x0; node.z0 = z0; node.x1 = x1; node.z1 = z1
  const W = x1 - x0, H = z1 - z0
  // Leaf container (no child sub-chips): place its CMOS NAND cells cleanly inside!
  if (node.children.length === 0) {
    const list = node.cells
    if (!list.length) return
    const padX = W * 0.04, padZ = H * 0.04
    const iw = Math.max(1e-4, W - padX * 2), ih = Math.max(1e-4, H - padZ * 2)
    const aspect = iw / Math.max(1e-4, ih)
    const cols = Math.max(1, Math.min(list.length, Math.round(Math.sqrt(list.length * aspect))))
    const rows = Math.max(1, Math.ceil(list.length / cols))
    const cw = iw / cols, ch = ih / rows
    list.forEach((cell, idx) => {
      const col = idx % cols, row = Math.floor(idx / cols)
      cell.x = x0 + padX + (col + 0.5) * cw
      cell.z = z0 + padZ + (row + 0.5) * ch
      cell.cw = Math.min(0.92, cw * 0.84)
      cell.ch = Math.min(0.74, ch * 0.80)
    })
    return
  }

  const padX = W * 0.032, padZ = H * 0.032
  const ix0 = x0 + padX, ix1 = x1 - padX
  const iz0 = z0 + padZ, iz1 = z1 - padZ
  const iw = Math.max(1e-4, ix1 - ix0), ih = Math.max(1e-4, iz1 - iz0)
  const bx = (u0, u1) => [ix0 + u0 * iw, ix0 + u1 * iw]
  const bz = (v0, v1) => [iz0 + v0 * ih, iz0 + v1 * ih]
  const placedChildren = new Set()
  const tryTemplate = slots => {
    const assignments = []
    for (const [key, kind, u0, u1, v0, v1] of slots) {
      let ch = node.childMap.get(key)
      if (ch && placedChildren.has(ch)) ch = null
      if (!ch && kind) {
        ch = node.children.find(c => !placedChildren.has(c) && c.kind === kind) || null
      }
      if (ch) {
        placedChildren.add(ch)
        assignments.push([ch, u0, u1, v0, v1])
      }
    }
    // Only commit fixed architectural template if it covers EVERY child cleanly!
    // Otherwise fall through to general recursive proportional strip partition so zero cells are left unplaced.
    if (assignments.length === node.children.length) {
      for (const [ch, u0, u1, v0, v1] of assignments) {
        const [cx0, cx1] = bx(u0, u1), [cz0, cz1] = bz(v0, v1)
        layoutNodeRecursive(ch, cx0, cz0, cx1, cz1)
      }
      return true
    }
    placedChildren.clear()
    return false
  }

  // Custom architectural floorplans for major blocks (dataflow order, with chip-type fallback for learner part IDs!)
  if (node.kind === 'CPU') {
    const ok = tryTemplate([
      ['CTRL',         'CTRL',      0.00,  1.00, 0.00,  0.085],
      ['u17:PC',       'PC',        0.00,  0.45, 0.11,  0.40],
      ['u2:Mux16',     'Mux16',     0.475, 0.69, 0.11,  0.245],
      ['u6:Mux16',     'Mux16',     0.475, 0.69, 0.265, 0.40],
      ['u3:ARegister', 'ARegister', 0.715, 1.00, 0.11,  0.245],
      ['u5:DRegister', 'DRegister', 0.715, 1.00, 0.265, 0.40],
      ['u7:ALU',       'ALU',       0.00,  1.00, 0.43,  1.00]
    ])
    if (ok) return
  }

  if (node.kind === 'ALU') {
    const ok = tryTemplate([
      ['u0:Mux16',   'Mux16',  0.00,  0.20,  0.00,  0.24],
      ['u1:Not16',   'Not16',  0.21,  0.275, 0.00,  0.24],
      ['u2:Mux16',   'Mux16',  0.285, 0.485, 0.00,  0.24],
      ['u3:Mux16',   'Mux16',  0.515, 0.715, 0.00,  0.24],
      ['u4:Not16',   'Not16',  0.725, 0.79,  0.00,  0.24],
      ['u5:Mux16',   'Mux16',  0.80,  1.00,  0.00,  0.24],
      ['u6:And16',   'And16',  0.00,  1.00,  0.27,  0.365],
      ['u7:Add16',   'Add16',  0.00,  1.00,  0.39,  0.66],
      ['u8:Mux16',   'Mux16',  0.00,  0.42,  0.69,  0.88],
      ['u9:Not16',   'Not16',  0.44,  0.56,  0.69,  0.88],
      ['u10:Mux16',  'Mux16',  0.58,  1.00,  0.69,  0.88],
      ['u11:Or8Way', 'Or8Way', 0.00,  0.38,  0.905, 1.00],
      ['u12:Or8Way', 'Or8Way', 0.40,  0.78,  0.905, 1.00],
      ['u13:Or',     'Or',     0.80,  0.91,  0.905, 1.00],
      ['u14:Not',    'Not',    0.925, 1.00,  0.905, 1.00]
    ])
    if (ok) return
  }

  if (node.kind === 'PC') {
    const ok = tryTemplate([
      ['u0:Inc16',    'Inc16',    0.00, 1.00, 0.00, 0.30],
      ['u1:Mux16',    'Mux16',    0.00, 0.32, 0.33, 0.64],
      ['u2:Mux16',    'Mux16',    0.34, 0.66, 0.33, 0.64],
      ['u3:Mux16',    'Mux16',    0.68, 1.00, 0.33, 0.64],
      ['u4:Register', 'Register', 0.00, 1.00, 0.67, 1.00]
    ])
    if (ok) return
  }

  // 16-bit ripple-carry adders (Add16 / Inc16): strict 16-column horizontal bit-slice datapath!
  if (node.kind === 'Add16' && node.children.length === 16) {
    const sw = iw / 16
    const gap = sw * 0.07
    node.children.forEach((ch, b) => {
      layoutNodeRecursive(ch, ix0 + b * sw + gap * 0.5, iz0, ix0 + (b + 1) * sw - gap * 0.5, iz1)
    })
    return
  }

  // Uniform 16-bit arrays (Mux16, Not16, And16, ARegister, DRegister, Register): aspect-matched grid
  if (node.children.length === 16 && node.children.every(ch => ch.mosfets === node.children[0].mosfets)) {
    const aspect = iw / Math.max(1e-4, ih)
    const [cols, rows] = aspect > 3.2 ? [16, 1] : aspect > 1.35 ? [8, 2] : aspect < 0.6 ? [2, 8] : [4, 4]
    const cw = iw / cols, chH = ih / rows
    const gx = cw * 0.06, gz = chH * 0.06
    node.children.forEach((ch, idx) => {
      const col = idx % cols, row = Math.floor(idx / cols)
      layoutNodeRecursive(
        ch,
        ix0 + col * cw + gx * 0.5,
        iz0 + row * chH + gz * 0.5,
        ix0 + (col + 1) * cw - gx * 0.5,
        iz0 + (row + 1) * chH - gz * 0.5
      )
    })
    return
  }

  // General recursive proportional strip partition (FullAdder -> HalfAdder+HalfAdder+Or, Bit -> Mux+DFF, etc.)
  const totalMos = Math.max(1, node.children.reduce((s, c) => s + c.mosfets, 0))
  const splitHorizontal = iw >= ih
  const gap = (splitHorizontal ? iw : ih) * Math.min(0.06, 0.16 / Math.max(1, node.children.length))
  const avail = (splitHorizontal ? iw : ih) - gap * (node.children.length - 1)
  let cursor = splitHorizontal ? ix0 : iz0
  node.children.forEach((ch, idx) => {
    const frac = Math.max(0.08, ch.mosfets / totalMos)
    const span = idx === node.children.length - 1
      ? ((splitHorizontal ? ix1 : iz1) - cursor)
      : avail * (ch.mosfets / totalMos)
    if (splitHorizontal) {
      layoutNodeRecursive(ch, cursor, iz0, Math.min(ix1, cursor + span), iz1)
    } else {
      layoutNodeRecursive(ch, ix0, cursor, ix1, Math.min(iz1, cursor + span))
    }
    cursor += span + gap
  })
}

/**
 * Attach every real CPU wire to its exact Lowest Common Ancestor (LCA) node in cpuTree,
 * grouping sibling-to-sibling wires into clean hierarchical multi-bit bus bundles!
 */
function attachHierarchicalWires(cpuTree, cellLeafNode, wires, cells) {
  function clearBuses(n) {
    n.buses = []
    for (const ch of n.children) clearBuses(ch)
  }
  clearBuses(cpuTree)

  const ancestorChain = node => {
    const chain = []
    let cur = node
    while (cur) { chain.push(cur); cur = cur.parent }
    return chain.reverse() // [CPU, depth2, depth3, ...]
  }

  const busMaps = new Map() // node -> Map("srcKey->dstKey", bundle)

  for (let i = 0; i < wires.length; i++) {
    const w = wires[i]
    const nA = cellLeafNode[w.from]
    const nB = cellLeafNode[w.to]
    if (!nA || !nB) { w.lcaDepth = 7; continue }
    const cA = ancestorChain(nA)
    const cB = ancestorChain(nB)
    let lcaIdx = 0
    while (lcaIdx + 1 < cA.length && lcaIdx + 1 < cB.length && cA[lcaIdx + 1] === cB[lcaIdx + 1]) {
      lcaIdx++
    }
    const lca = cA[lcaIdx]
    w.lcaDepth = lca.depth
    w.lcaPath = lca.path

    // If the wire connects two distinct children of lca, record it as a sibling-to-sibling bus at lca's level!
    if (lcaIdx + 1 < cA.length && lcaIdx + 1 < cB.length) {
      const childA = cA[lcaIdx + 1]
      const childB = cB[lcaIdx + 1]
      let m = busMaps.get(lca)
      if (!m) { m = new Map(); busMaps.set(lca, m) }
      const bKey = childA.key + '->' + childB.key
      let bundle = m.get(bKey)
      if (!bundle) {
        bundle = {
          fromNode: childA,
          toNode: childB,
          label: `${childA.shortLabel} → ${childB.shortLabel}`,
          color: childA.color,
          wires: []
        }
        m.set(bKey, bundle)
        lca.buses.push(bundle)
      }
      bundle.wires.push(w)
    }
  }
}

// Map every flattened CPU NAND cell onto real hierarchical 2D silicon coordinates inside ANY assigned CPU box!
function placeCells(cells, cpuTree, cpuBox = { x0: -12.5, x1: 19.5, z0: -27.5, z1: 27.5 }) {
  const bx0 = cpuBox.x0 + 0.55, bx1 = cpuBox.x1 - 0.55
  const bz0 = cpuBox.z0 + 0.55, bz1 = cpuBox.z1 - 0.55
  layoutNodeRecursive(cpuTree, bx0, bz0, bx1, bz1)

  // Expose legacy 7-region summary map derived directly from the real hierarchical tree boxes!
  const get = (parent, key, kind, nth = 0) =>
    parent?.childMap?.get(key) || (kind ? parent?.children?.filter(c => c.kind === kind)[nth] : null)
  const alu = get(cpuTree, 'u7:ALU', 'ALU')
  const ctrl = get(cpuTree, 'CTRL', 'CTRL')
  const pc = get(cpuTree, 'u17:PC', 'PC')
  const areg = get(cpuTree, 'u3:ARegister', 'ARegister')
  const dreg = get(cpuTree, 'u5:DRegister', 'DRegister')
  const add16 = get(alu, 'u7:Add16', 'Add16')
  const or8Lo = get(alu, 'u11:Or8Way', 'Or8Way', 0)
  const zrNot = get(alu, 'u14:Not', 'Not', 0)
  const zx = get(alu, 'u0:Mux16', 'Mux16', 0)
  const ny = get(alu, 'u5:Mux16', 'Mux16', 3)

  const boxOf = (n, title) => n
    ? { x0: n.x0, x1: n.x1, z0: n.z0, z1: n.z1, title }
    : { x0: bx0, x1: bx1, z0: bz0, z1: bz1, title }

  return {
    CTRL:      boxOf(ctrl, 'Control & Jump Decoder'),
    PC:        boxOf(pc, 'Program Counter (PC · Inc16 + Reg)'),
    AREG:      boxOf(areg, 'A-Register (16-bit)'),
    DREG:      boxOf(dreg, 'D-Register (16-bit)'),
    ALU:       boxOf(alu, 'ALU (16-bit Arithmetic Logic Unit)'),
    ALU_PREP:  zx && ny ? { x0: zx.x0, x1: ny.x1, z0: zx.z0, z1: ny.z1, title: 'ALU · Input Shapers (zx, nx, zy, ny)' } : boxOf(alu, 'ALU Shapers'),
    ALU_ADD:   boxOf(add16, 'ALU · 16-Bit Ripple-Carry Adder (Bit 0 → 15)'),
    ALU_FLAGS: or8Lo && zrNot ? { x0: or8Lo.x0, x1: zrNot.x1, z0: or8Lo.z0, z1: zrNot.z1, title: 'ALU · Zero / Sign Flags (zr, ng)' } : boxOf(alu, 'ALU Flags')
  }
}

export function buildFullDie(boards = {}, initialProgram = DEFAULT_WORDS) {
  const nodes = []
  const sources = []
  const gates = []      // live combinational NAND gates
  const dffs = []       // live clocked DFFs (each also drives 9 physical NAND display cells!)
  const cells = []      // ALL physical CMOS NAND standard cells on the silicon die (4 MOSFETs each!)
  const wires = []      // inter-cell metal routing segments derived from actual shared nets!
  const problems = new Set()
  const fallbackChips = new Set()
  const library = new Map()
  const visited = new Set()

  const node = () => { const n = { id: nodes.length, v: 0, parent: null, arrival: 0, driverCell: -1 }; nodes.push(n); return n }
  const base = n => { while (n.parent) n = n.parent; return n }
  const merge = (a, b) => { a = base(a); b = base(b); if (a !== b) b.parent = a }
  const lines = n => Array.from({ length: n }, () => node())
  const word = arr => arr?.reduce((acc, n, i) => acc | (base(n).v << i), 0) ?? 0
  const set = (arr, v) => arr?.forEach((n, i) => { base(n).v = (v >>> i) & 1 })
  const board = name => {
    const n = alias(name)
    if (!library.has(n)) library.set(n, getBoard(n, boards, fallbackChips))
    return library.get(n)
  }

  // Evaluate learner's actual CMOS NAND layout truth table & RC gate delay!
  // Fall back cleanly to reference CMOS NAND if the learner's Nand board is unfinished or broken.
  let nandBoard = board('Nand')
  let nandDie = layout(chips.Nand, nandBoard)
  let nandTable = [0, 1, 2, 3].map(i => simulate(chips.Nand, nandBoard, { a: i >> 1, b: i & 1 }, nandDie).out)
  if (nandTable.join('') !== '1110' || nandDie.issues.length) {
    if (boards.Nand?.parts) {
      fallbackChips.add('Nand')
      nandBoard = boardFor(chips.Nand, true)
      nandDie = layout(chips.Nand, nandBoard)
      nandTable = [0, 1, 2, 3].map(i => simulate(chips.Nand, nandBoard, { a: i >> 1, b: i & 1 }, nandDie).out)
    } else {
      problems.add('Check the CMOS NAND layout')
    }
  }
  const nandCap = nandDie.wires.reduce((sum, w) => sum + rc(w.layer, w.length, w.vias.length).capacitance, 0)
  const gateDelayPs = 1.2 + nandCap * 4.5

  const makePorts = c => Object.fromEntries(Object.entries({ ...c.ins, ...c.outs }).map(([k, n]) => [k, lines(n)]))

  // Flatten CPU completely down to every individual CMOS NAND gate & DFF!
  function flatten(type, port, pathStr, chipOrigin) {
    const name = alias(type)
    const l = chips[name]
    if (!l || !l.ins) { problems.add('Missing cell ' + name); return }
    if (visited.has(name)) { problems.add('Recursive part ' + name); return }

    if (name === 'Nand') {
      const reg = classifyRegion(pathStr)
      const cellIdx = cells.length
      const cell = {
        index: cellIdx,
        kind: 'nand',
        path: pathStr,
        chip: chipOrigin,
        region: reg.region,
        bit: reg.bit,
        regionLabel: reg.label,
        a: port.a[0],
        b: port.b[0],
        out: port.out[0],
        valA: 0, valB: 0, valOut: 1,
        prevOut: 1,
        toggled: false,
        arrival: 0,
        activity: 0
      }
      cells.push(cell)
      gates.push(cell)
      return
    }

    if (name === 'DFF') {
      const reg = classifyRegion(pathStr)
      const dff = { path: pathStr, inNode: port.in[0], outNode: port.out[0], stored: 0, cells: [] }
      // Represent each DFF physically as its 9 real master-slave CMOS NAND standard cells on the die!
      for (let k = 0; k < 9; k++) {
        const cell = {
          index: cells.length,
          kind: 'dff',
          dffIndex: dffs.length,
          subNand: k,
          path: pathStr + '/Nand[' + (k + 1) + ']',
          chip: 'DFF',
          region: reg.region,
          bit: reg.bit,
          regionLabel: reg.label,
          valA: 0, valB: 0, valOut: k % 2,
          prevOut: k % 2,
          toggled: false,
          arrival: 0,
          activity: 0
        }
        cells.push(cell)
        dff.cells.push(cell)
      }
      dffs.push(dff)
      return
    }

    const b = board(name)
    if (!b?.parts?.length) { problems.add(name + ' has no parts'); return }
    visited.add(name)
    const nets = { ...port }
    const children = []
    for (const p of b.parts) {
      const def = chips[p.type]
      if (!def) continue
      const ports = makePorts(def)
      for (const { pin, net } of p.pins) {
        if (!net) continue
        const dest = ports[portName(pin)]
        const src = portName(net)
        if (!dest) continue
        const [a, end] = span(pin), [start, stop] = span(net)
        const width = (end ?? dest.length - 1) - a + 1
        if (src === 'true' || src === 'false') {
          for (let k = 0; k < width; k++) if (dest[a + k]) sources.push([dest[a + k], Number(src === 'true')])
          continue
        }
        const signal = nets[src] ??= []
        for (let k = 0; k < width; k++) {
          if (!dest[a + k] || start + k > (stop ?? 15)) continue
          const o = start + k
          signal[o] ??= node()
          merge(dest[a + k], signal[o])
        }
      }
      children.push({ p, ports })
    }
    for (const { p, ports } of children) {
      flatten(p.type, ports, pathStr + '/' + p.id + ':' + p.type, name)
    }
    visited.delete(name)
  }

  // Instantiate the entire Hack CPU flattened to individual CMOS NAND standard cells!
  const cpuPorts = makePorts(chips.CPU)
  flatten('CPU', cpuPorts, 'Computer/CPU', 'CPU')

  // Collapse union-find node pointers once for blazing-fast cycle evaluation
  for (const g of gates) {
    g.a = base(g.a)
    g.b = base(g.b)
    g.out = base(g.out)
    g.out.driverCell = g.index
  }
  for (const d of dffs) {
    d.inNode = base(d.inNode)
    d.outNode = base(d.outNode)
  }

  // Build the true recursive HDL hierarchy tree (CPU -> ALU -> Add16 -> FullAdder -> HalfAdder -> Xor -> Nand)
  const { root: cpuTree, cellLeafNode } = buildCpuHierarchy(cells)

  // Compute physical 2D silicon coordinates for every single one of the 2,856 CPU CMOS NAND cells
  let regions = placeCells(cells, cpuTree)
  function relayoutCpu(cpuBox) {
    regions = placeCells(cells, cpuTree, cpuBox)
    api.regions = regions
    return regions
  }

  // Preserve each load pin, including tied NAND inputs and both latch feedback loops.
  const terminals = [], ports = new Map()
  for (const pin of ['inM','instruction','reset'])
    cpuPorts[pin].forEach((node,bit)=>ports.set(base(node),{pin,bit}))
  for (const [node,v] of sources) ports.set(base(node),{pin:v?'VDD':'GND',bit:0})
  for (const d of dffs) d.outNode.driverCell=d.cells[7].index
  function connect(node,cell,k) {
    if (node.driverCell >= 0) wires.push({from:node.driverCell,to:cell.index,k,node,onCritPath:false})
    else if (ports.has(node)) terminals.push({...ports.get(node),cell:cell.index,k,node})
    else {
      problems.add('No source at '+cell.path+' pin '+k)
      terminals.push({pin:'GND',bit:0,cell:cell.index,k,node})
    }
  }
  for (const g of gates) { connect(g.a,g,0); connect(g.b,g,1) }
  for (const d of dffs) {
    const links=[['clk','clk'],['d',0],[1,0],[1,4],[2,3],[3,'clk'],[5,'clk'],[5,8],[6,7]]
    const internal=d.cells.map(c=>({driverCell:c.index,get v(){return c.valOut}}))
    links.forEach((pair,i)=>pair.forEach((src,k)=>{
      if(src==='clk') terminals.push({pin:'clk',bit:0,cell:d.cells[i].index,k,node:{v:0}})
      else connect(src==='d'?d.inNode:internal[src],d.cells[i],k)
    }))
  }
  for(const pin of ['pc','outM','addressM','writeM']) cpuPorts[pin].forEach((n,bit)=>{
    const node=base(n)
    if (node.driverCell >= 0) terminals.push({pin,bit,cell:node.driverCell,k:2,node})
    else problems.add('Undriven CPU output '+pin+'['+bit+']')
  })
  // Attach every wire to its exact Lowest Common Ancestor (LCA) block in cpuTree for hierarchical bus rendering!
  attachHierarchicalWires(cpuTree, cellLeafNode, wires, cells)

  // Live ROM32K, RAM16K, Screen (512x256 = 8192 words), and Keyboard arrays
  const rom = new Uint16Array(32768)
  const ram = new Uint16Array(16384)
  const screen = new Uint16Array(8192)
  let keyboard = 0
  let cycles = 0
  let maxPass = 1
  let lastToggledCount = 0
  let lastPc = 0
  let lastAddrM = 0
  let lastWriteM = 0
  let lastInstruction = 0
  let lastOutM = 0
  let lastInM = 0
  let critPathLen = 0
  const touchedRam = new Set()
  const touchedScreen = new Set()

  function loadWords(words) {
    rom.fill(0)
    ram.fill(0)
    screen.fill(0)
    touchedRam.clear()
    touchedScreen.clear()
    rom.set(words.slice(0, 32768))
    cycles = 0
    for (const d of dffs) d.stored = 0
    for (const c of cells) { c.activity = 0; c.toggled = false; c.arrival = 0; c.onCritPath = false; c.critParent = -1 }
    for (const w of wires) w.onCritPath = false
    settle(false)
  }

  function readMemory(addr) {
    if (addr < 16384) return ram[addr]
    if (addr < 24576) return screen[addr - 16384]
    if (addr === 24576) return keyboard
    return 0
  }

  function settle(recordToggle = true) {
    for (const [n, v] of sources) base(n).v = v
    for (const d of dffs) d.outNode.v = d.stored
    for (const g of gates) { g.prevOut = g.valOut; g.critParent = -1; g.onCritPath = false }
    for (const d of dffs) for (const c of d.cells) c.onCritPath = false
    for (const w of wires) w.onCritPath = false

    // Drive CPU inputs from ROM[pc] and Memory[addressM]
    const pc = word(cpuPorts.pc) & 32767
    const addr = word(cpuPorts.addressM) & 32767
    const instr = rom[pc] || 0
    set(cpuPorts.reset, 0)
    set(cpuPorts.instruction, instr)
    set(cpuPorts.inM, readMemory(addr))

    // Iterative gate-level propagation tracking EXACT causal gate-delay arrival pass!
    let highestPass = 1
    let maxGate = null
    for (const n of nodes) n.arrival = 0
    for (let pass = 1; pass <= 120; pass++) {
      let changes = 0
      // Update inM if addressM settled to a new value during combinational pass
      const curAddr = word(cpuPorts.addressM) & 32767
      const memWord = readMemory(curAddr)
      if (word(cpuPorts.inM) !== memWord) { set(cpuPorts.inM, memWord); changes++ }

      for (const g of gates) {
        const val = Number(nandTable[2 * g.a.v + g.b.v]) || 0
        if (g.out.v !== val) {
          const depth = Math.max(g.a.arrival, g.b.arrival) + 1
          g.out.v = val
          g.out.arrival = depth
          g.critParent = (g.a.arrival >= g.b.arrival && g.a.driverCell >= 0)
            ? g.a.driverCell
            : (g.b.driverCell >= 0 ? g.b.driverCell : g.a.driverCell)
          if (depth >= highestPass) { highestPass = depth; maxGate = g }
          changes++
        }
      }
      if (!changes) break
    }
    maxPass = Math.max(1, highestPass)

    // Trace exact causal critical-path chain backwards from the deepest-arriving gate!
    let chainLen = 0
    if (maxGate && highestPass > 1) {
      const seen = new Set()
      let cur = maxGate
      while (cur && !seen.has(cur.index) && chainLen <= highestPass + 2) {
        seen.add(cur.index)
        cur.onCritPath = true
        chainLen++
        const pIdx = cur.critParent
        cur = pIdx >= 0 ? cells[pIdx] : null
      }
      for (const w of wires) {
        if (cells[w.from]?.onCritPath && cells[w.to]?.onCritPath && cells[w.to].critParent === w.from) {
          w.onCritPath = true
        }
      }
    }
    critPathLen = chainLen

    let toggled = 0
    for (const g of gates) {
      g.valA = g.a.v
      g.valB = g.b.v
      g.valOut = g.out.v
      g.arrival = g.out.arrival
      g.toggled = recordToggle && g.valOut !== g.prevOut
      if (g.toggled) {
        g.activity = Math.min(1, g.activity * 0.72 + 0.65)
        toggled++
      } else {
        g.activity *= 0.88
      }
    }

    // Update DFF internal 9-NAND visual states from each latch's real (in, q) state
    for (const d of dffs) {
      const inp = d.inNode.v, q = d.stored, qb = 1 - q
      const states = [
        [0, 0, 1], [inp, 1, 1 - inp], [1 - inp, 1, inp],
        [1 - inp, 1 - inp, inp], [inp, inp, 1 - inp], [inp, 0, 1], [1, 0, 1], [1, qb, q], [1, q, qb]
      ]
      for (let k = 0; k < 9; k++) {
        const c = d.cells[k]
        const [a, b, o] = states[k]
        c.prevOut = c.valOut
        c.valA = a; c.valB = b; c.valOut = o
        c.toggled = recordToggle && c.valOut !== c.prevOut
        c.arrival = 0
        c.activity = c.toggled ? Math.min(1, c.activity * 0.7 + 0.7) : c.activity * 0.88
        if (c.toggled) toggled++
      }
    }

    lastToggledCount = toggled
    lastPc = word(cpuPorts.pc) & 32767
    lastAddrM = word(cpuPorts.addressM) & 32767
    lastWriteM = word(cpuPorts.writeM) & 1
    lastInstruction = rom[lastPc] || 0
    lastOutM = word(cpuPorts.outM) & 65535
    lastInM = word(cpuPorts.inM) & 65535
  }

  function tick() {
    settle(true)
    const addr = word(cpuPorts.addressM) & 32767
    const write = word(cpuPorts.writeM) & 1
    const outVal = word(cpuPorts.outM) & 65535
    if (write) {
      if (addr < 16384) { ram[addr] = outVal; touchedRam.add(addr) }
      else if (addr < 24576) { const si = addr - 16384; screen[si] = outVal; touchedScreen.add(si) }
    }
    // Latch all 48 DFFs simultaneously on the rising clock edge
    const nextBits = dffs.map(d => d.inNode.v)
    for (let i = 0; i < dffs.length; i++) dffs[i].stored = nextBits[i]
    cycles++
    settle(true)
  }

  /**
   * Inject a realistic single-event thermal/tunneling bit-flip across active CPU latches,
   * active RAM words, or active Screen words (instead of hardcoded RAM[0..1]).
   */
  function injectThermalFlip() {
    const roll = Math.random()
    if (roll < 0.38 && dffs.length > 0) {
      const idx = Math.floor(Math.random() * dffs.length)
      dffs[idx].stored = 1 - dffs[idx].stored
      settle(true)
      const label = dffs[idx].path.includes('PC') ? 'PC' : dffs[idx].path.includes('ARegister') ? 'A-Reg' : 'D-Reg'
      return `CPU ${label} DFF[${idx}]`
    }
    if (roll < 0.68 && touchedScreen.size > 0) {
      const list = [...touchedScreen]
      const si = list[Math.floor(Math.random() * list.length)]
      const b = Math.floor(Math.random() * 16)
      screen[si] = (screen[si] ^ (1 << b)) & 0xffff
      return `Screen[${si}] b${b}`
    }
    const ramPool = touchedRam.size > 0 ? [...touchedRam] : [lastAddrM < 16384 ? lastAddrM : 0, 0, 1]
    const ri = ramPool[Math.floor(Math.random() * ramPool.length)] & 16383
    const b = Math.floor(Math.random() * 16)
    ram[ri] = (ram[ri] ^ (1 << b)) & 0xffff
    return `RAM[${ri}] b${b}`
  }

  async function loadAsmProgram(src) {
    const words = await assemble(src)
    loadWords(words)
    return words.length
  }

  loadWords(initialProgram)

  const api = {
    cells,
    wires, terminals,
    regions,
    cpuTree,
    relayoutCpu,
    rom,
    ram,
    screen,
    gateDelayPs,
    problems: [...problems],
    fallbackChips: [...fallbackChips],
    tick,
    injectThermalFlip,
    loadWords,
    loadAsmProgram,
    setKey: k => { keyboard = k },
    stats: () => ({
      cycles,
      cellCount: cells.length,
      mosfetCount: cells.length * 4,
      totalComputerMosfets: 92909120,
      maxPass,
      critPathLen,
      delayPs: maxPass * gateDelayPs,
      toggledCount: lastToggledCount,
      pc: lastPc,
      addrM: lastAddrM,
      writeM: lastWriteM,
      instruction: lastInstruction,
      disasm: disassembleHack(lastInstruction),
      outM: lastOutM,
      inM: lastInM,
      key: keyboard,
      ramOut: ram[lastAddrM & 16383], scrOut: screen[lastAddrM & 8191],
      ramLoad: lastWriteM && lastAddrM<16384, draw:lastWriteM && lastAddrM>=16384 && lastAddrM<24576,
      ram0: ram[0],
      ram1: ram[1],
      ram2: ram[2]
    })
  }
  return api
}
