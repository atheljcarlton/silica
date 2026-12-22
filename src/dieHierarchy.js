import { fabric } from './dieFabric.js'
// Full 92,909,120-MOSFET Hierarchical Spatial LOD Engine & Semantic Zoom Color Decomposer
//
// Represents EVERY single transistor of the entire Hack Computer (ROM32K, CPU, RAM16K, Screen,
// Keyboard, MemCtrl) in an exact deterministic recursive spatial hierarchy:
//   Computer (92,909,120)
//     ├─ ROM32K (53,083,488)  → 8×RAM4K + Mux8Way16 → 8×RAM512 → 8×RAM64 → 8×RAM8 → 8×Register → 16×Bit → Mux(8)+DFF(9) → Nand(4)
//     ├─ CPU    (11,424)      → CTRL | PC | AReg | DReg | ALU_PREP | ALU_ADD(b0..b15) | ALU_FLAGS → 2,856 live Nand(4)
//     ├─ RAM16K (26,541,548)  → 4×RAM4K + DMux4Way + Mux4Way16 → RAM512 → RAM64 → RAM8 → Register → Bit → Mux+DFF → Nand(4)
//     ├─ Screen (13,270,508)  → 2×RAM4K + DMux + Mux16 → RAM512 → RAM64 → RAM8 → Register → Bit → Mux+DFF → Nand(4)
//     ├─ Keyboard (1,088)     → 16×Bit → Mux+DFF → Nand(4)
//     └─ MemCtrl  (1,064)     → DMux×2 + Mux16×2 → Nand(4)
//
// At every frame, frustum-culls and dynamically expands ONLY visible nodes whose screen-space size
// exceeds the LOD threshold — keeping rendering locked at 60 fps from 0.6× (all 92.9M MOSFETs) all
// the way down to 25,000× (4 individual MOSFETs inside RAM[0] Bit 0 or ROM[PC] Bit 15)!

import * as T from 'three'

// Distinct semantic palettes for automatic hierarchical color-coding breakdown!
const PALETTE_CHILDREN = [
  '#60a5fa', '#4ade80', '#f59e0b', '#c084fc',
  '#f472b6', '#2dd4bf', '#fb7185', '#a3e635'
]
const PALETTE_GLUE = '#c084fc'
const PALETTE_MUX = '#38bdf8'
const PALETTE_DFF = '#f472b6'

export const CPU_REGION_COLORS = {
  CTRL:      '#f59e0b',
  PC:        '#38bdf8',
  AREG:      '#a78bfa',
  DREG:      '#f472b6',
  ALU_PREP:  '#34d399',
  ALU_ADD:   '#22d3ee',
  ALU_FLAGS: '#fb7185'
}

// Memory hierarchy tree specification — strictly matching the exact chips built in the course (src/hardware.js)!
const MEM_SPEC = {
  ROM32K:  { childKind: 'RAM4K',    n: 8, cols: 2, rows: 4, dmuxKind: null,       dmuxMos: 0,   muxKind: 'Mux8Way16', muxMos: 3584, glueLabel: 'Mux8Way16', glueMos: 3584, mosfets: 53083488, addrShift: 12 },
  RAM16K:  { childKind: 'RAM4K',    n: 4, cols: 2, rows: 2, dmuxKind: 'DMux4Way', dmuxMos: 60,  muxKind: 'Mux4Way16', muxMos: 1536, glueLabel: 'DMux4Way + Mux4Way16', glueMos: 1596, mosfets: 26541548, addrShift: 12 },
  Screen:  { childKind: 'RAM4K',    n: 2, cols: 2, rows: 1, dmuxKind: 'DMux',     dmuxMos: 20,  muxKind: 'Mux16',     muxMos: 512,  glueLabel: 'DMux + Mux16', glueMos: 532, mosfets: 13270508, addrShift: 12 },
  RAM4K:   { childKind: 'RAM512',   n: 8, cols: 4, rows: 2, dmuxKind: 'DMux8Way', dmuxMos: 140, muxKind: 'Mux8Way16', muxMos: 3584, glueLabel: 'DMux8Way + Mux8Way16', glueMos: 3724, mosfets: 6634988,  addrShift: 9 },
  RAM512:  { childKind: 'RAM64',    n: 8, cols: 2, rows: 4, dmuxKind: 'DMux8Way', dmuxMos: 140, muxKind: 'Mux8Way16', muxMos: 3584, glueLabel: 'DMux8Way + Mux8Way16', glueMos: 3724, mosfets: 828908,   addrShift: 6 },
  RAM64:   { childKind: 'RAM8',     n: 8, cols: 4, rows: 2, dmuxKind: 'DMux8Way', dmuxMos: 140, muxKind: 'Mux8Way16', muxMos: 3584, glueLabel: 'DMux8Way + Mux8Way16', glueMos: 3724, mosfets: 103148,   addrShift: 3 },
  RAM8:    { childKind: 'Register', n: 8, cols: 2, rows: 4, dmuxKind: 'DMux8Way', dmuxMos: 140, muxKind: 'Mux8Way16', muxMos: 3584, glueLabel: 'DMux8Way + Mux8Way16', glueMos: 3724, mosfets: 12428,    addrShift: 0 },
  Register:{ childKind: 'Bit',      n: 16, cols: 4, rows: 4, dmuxKind: null,      dmuxMos: 0,   muxKind: null,        muxMos: 0,    glueLabel: null,        glueMos: 0,   mosfets: 1088,     addrShift: -1 },
  Keyboard:{ childKind: 'Bit',      n: 16, cols: 4, rows: 4, dmuxKind: null,      dmuxMos: 0,   muxKind: null,        muxMos: 0,    glueLabel: null,        glueMos: 0,   mosfets: 1088,     addrShift: -1 }
}

/**
 * Evaluate exact 17-NAND (68-MOSFET) electrical truth states of a live Nand2Tetris Bit cell:
 *   Mux(a=q, b=inBit, sel=loadBit, out=d)  -> 8 CMOS NANDs (Not + 2×And + Or)
 *   DFF(in=d, out=q)                       -> 9 CMOS NANDs (master-slave latch)
 */
function bitNandStates(inBit, loadBit, q) {
  const nSel = 1 - loadBit
  // Mux = Or(And(q, Not(sel)), And(in, sel)) built strictly from NAND gates:
  const m0 = [loadBit, loadBit, nSel]             // Not(sel)
  const m1 = [q, nSel, 1 - (q & nSel)]            // Nand(q, nSel)
  const m2 = [m1[2], m1[2], q & nSel]             // And(q, nSel)
  const m3 = [inBit, loadBit, 1 - (inBit & loadBit)] // Nand(in, sel)
  const m4 = [m3[2], m3[2], inBit & loadBit]      // And(in, sel)
  const m5 = [m2[2], m2[2], 1 - m2[2]]            // Or step 1
  const m6 = [m4[2], m4[2], 1 - m4[2]]            // Or step 2
  const d = (m2[2] | m4[2]) & 1
  const m7 = [m5[2], m6[2], d]                    // Or out = d

  // DFF = 9-NAND master-slave latch
  const qb = 1 - q
  const dff = [
    [0, 0, 1], [d, 1, 1 - d], [1 - d, 1, d],
    [1 - d, 1 - d, d], [d, d, 1 - d], [d, 0, 1], [1, 0, 1], [1, qb, q], [1, q, qb]
  ]
  return [
    ...([m0, m1, m2, m3, m4, m5, m6, m7].map((s, k) => ({ sub: 'Mux', idx: k, a: s[0], b: s[1], out: s[2], color: PALETTE_MUX }))),
    ...(dff.map((s, k) => ({ sub: 'DFF', idx: k, a: s[0], b: s[1], out: s[2], color: PALETTE_DFF })))
  ]
}

/**
 * Determine if a memory hierarchy node is on the LIVE active addressed path for the current clock cycle!
 */
function isNodeAddressed(domain, addrBase, addrSpan, st) {
  if (domain === 'ROM32K') {
    return st.pc >= addrBase && st.pc < addrBase + addrSpan
  }
  if (domain === 'RAM16K') {
    return st.addrM < 16384 && st.addrM >= addrBase && st.addrM < addrBase + addrSpan
  }
  if (domain === 'Screen') {
    const sAddr = st.addrM - 16384
    return st.addrM >= 16384 && st.addrM < 24576 && sAddr >= addrBase && sAddr < addrBase + addrSpan
  }
  if (domain === 'Keyboard') {
    return st.addrM === 24576
  }
  return false
}

/**
 * Read the live 16-bit word stored at an address in ROM32K, RAM16K, Screen, or Keyboard.
 */
function readDomainWord(die, domain, addr) {
  if (domain === 'ROM32K') return die.rom[addr & 32767] || 0
  if (domain === 'RAM16K') return die.ram[addr & 16383] || 0
  if (domain === 'Screen') return die.screen[addr & 8191] || 0
  if (domain === 'Keyboard') return die.stats().key || 0
  return 0
}

const _ray = new T.Raycaster()
const _plane = new T.Plane(new T.Vector3(0, 1, 0), 0)
const _pt = new T.Vector3()

/**
 * Compute the exact visible 2D ground-plane AABB [visX0, visX1, visZ0, visZ1] and camera focus center
 * on the silicon die plane (y = 0). Works identically from 0.5x all the way to 1,000,000x zoom
 * with ZERO behind-camera corner clipping bugs!
 */
function computeGroundFrustum(camera, vpW, vpH) {
  const corners = [[-1.15, -1.15], [1.15, -1.15], [-1.15, 1.15], [1.15, 1.15]]
  let visX0 = Infinity, visX1 = -Infinity, visZ0 = Infinity, visZ1 = -Infinity
  let hits = 0
  for (const [nx, ny] of corners) {
    _ray.setFromCamera({ x: nx, y: ny }, camera)
    if (_ray.ray.intersectPlane(_plane, _pt)) {
      if (_pt.x < visX0) visX0 = _pt.x
      if (_pt.x > visX1) visX1 = _pt.x
      if (_pt.z < visZ0) visZ0 = _pt.z
      if (_pt.z > visZ1) visZ1 = _pt.z
      hits++
    }
  }
  let centerX = camera.position.x, centerZ = camera.position.z
  _ray.setFromCamera({ x: 0, y: 0 }, camera)
  if (_ray.ray.intersectPlane(_plane, _pt)) {
    centerX = _pt.x
    centerZ = _pt.z
  }
  const distToCenter = Math.hypot(camera.position.x - centerX, camera.position.y, camera.position.z - centerZ)
  const fovRad = (camera.fov * Math.PI) / 180
  const worldHAtCenter = 2 * Math.max(1e-5, distToCenter) * Math.tan(fovRad * 0.5)
  const pxPerUnit = vpH / worldHAtCenter
  if (hits < 4) {
    // Low grazing tilt fallback: generous ground box around look-at point
    const halfSpan = Math.max(1, worldHAtCenter * 2.5)
    visX0 = Math.min(visX0, centerX - halfSpan)
    visX1 = Math.max(visX1, centerX + halfSpan)
    visZ0 = Math.min(visZ0, centerZ - halfSpan)
    visZ1 = Math.max(visZ1, centerZ + halfSpan)
  }
  return { visX0, visX1, visZ0, visZ1, centerX, centerZ, pxPerUnit }
}

function projectBoxPx(x0, z0, x1, z1, frust) {
  if (x1 < frust.visX0 || x0 > frust.visX1 || z1 < frust.visZ0 || z0 > frust.visZ1) {
    return { visible: false, pxW: 0, pxH: 0, maxPx: 0, minPx: 0, containsCenter: false }
  }
  const pxW = (x1 - x0) * frust.pxPerUnit
  const pxH = (z1 - z0) * frust.pxPerUnit
  const containsCenter = frust.centerX >= x0 && frust.centerX <= x1 && frust.centerZ >= z0 && frust.centerZ <= z1
  return { visible: true, pxW, pxH, maxPx: Math.max(pxW, pxH), minPx: Math.min(pxW, pxH), containsCenter }
}

/**
 * Compute exact visible LOD hierarchy across the ENTIRE 92,909,120-MOSFET die for the current camera!
 *
 * Returns:
 *   - tiles: hierarchical component slabs currently at leaf-of-LOD (with semantic color, activity, live bit/word)
 *   - leafNands: dynamically expanded Memory/ROM/Screen/Keyboard/MemCtrl 4-MOSFET CMOS NAND cells!
 *   - internalRoutes: live intra-macro Manhattan M1/M2 routing segments + vias for expanded blocks!
 *   - hudLabels: clean, non-overlapping labels ONLY for the currently visible decomposition level!
 *   - centerChain: breadcrumb of hierarchy nodes under camera center + active constituent legend!
 *   - telemetry: { expandedNodes, visibleLeafNands, visibleMosfets, maxDepth }
 */
export function queryVisibleLOD(floorplan, die, camera, vpW, vpH, zoom) {
  const frust = computeGroundFrustum(camera, vpW, vpH)
  const st = die.stats()
  const six=floorplan.storage==='6T'
  const bitCost=six?6:68
  const count=(kind,span)=>kind==='Bit'?bitCost:(MEM_SPEC[kind]?.mosfets||0)-(68-bitCost)*16*span
  const tiles = []
  const leafNands = []
  const internalRoutes = []
  const internalVias = []
  const hudLabels = []
  let centerChain = [{ name: 'Computer', mosfets: floorplan.count||92909120, color: '#ae94ff', depth: 0 }]
  let legendItems = []
  let maxDepth = 1
  const MAX_TILES = 3600
  const MAX_LEAF_NANDS = Infinity

  const layout=fabric(floorplan,die,frust,leafNands,internalRoutes,internalVias)
  function expandMemoryNode(node,p=layout.ports(node)) {
    const { kind, domain, label, path, x0, z0, x1, z1, addrBase, addrSpan, depth, color, bitIdx } = node
    if (depth > maxDepth) maxDepth = depth
    const proj = projectBoxPx(x0, z0, x1, z1, frust)
    if (!proj.visible) return

    const active = isNodeAddressed(domain, addrBase, addrSpan, st)
    const writing = active && domain !== 'ROM32K' && domain !== 'Keyboard' && st.writeM === 1
    const wordVal = addrSpan === 1 ? readDomainWord(die, domain, addrBase) : 0
    const bitVal = kind === 'Bit' ? ((wordVal >> bitIdx) & 1) : 0

    if (proj.containsCenter) {
      centerChain.push({ name: label, kind, path, mosfets: count(kind,addrSpan), color, depth, bounds: { x0, z0, x1, z1 } })
    }

    // Decide whether to split this node into its true constituent sub-components based on screen size!
    // At full-chip overview (~80% zoom), depth-1 macros (ROM32K, RAM16K, Screen) stay unified under their
    // own single top-level translucent color, and systematically break down into color-coded constituents as you zoom in!
    const splitThresh = depth === 1 ? 265 : depth === 2 ? 145 : depth === 3 ? 125 : depth === 4 ? 110 : depth === 5 ? 95 : 80
    const bitSplitThresh = 44
    const canSplit =
      (kind === 'Bit' && proj.minPx > bitSplitThresh && leafNands.length + 17 <= MAX_LEAF_NANDS) ||
      (MEM_SPEC[kind] && proj.minPx > splitThresh && tiles.length < MAX_TILES)

    // Special case: Leaf Bit expands into its ACTUAL 17 CMOS NAND standard cells (8 Mux + 9 DFF = 68 MOSFETs)!
    if (kind === 'Bit' && canSplit && six) {
      layout.sram(node,p,bitVal,active)
      if(proj.containsCenter)legendItems=[{label:'6T · Q / Q̅',color}]
      return
    }
    if (kind === 'Bit' && canSplit) {
      const nands = bitNandStates(p.in0.v, p.load0.v, bitVal)
      const w = x1 - x0, h = z1 - z0
      const padX = w * 0.06, padZ = h * 0.08
      const innerW = w - padX * 2, innerH = h - padZ * 2
      // Upper half: Mux (8 NANDs in 4×2), Lower half: DFF (9 NANDs in 5×2)
      const muxZ0 = z0 + padZ, muxZ1 = z0 + padZ + innerH * 0.44
      const dffZ0 = z0 + padZ + innerH * 0.54, dffZ1 = z1 - padZ

      // Constituent course sub-gates inside Bit: Mux (= Not + And + And + Or) and DFF (9 NANDs)!
      tiles.push({
        x0: x0 + padX * 0.5, z0: muxZ0, x1: x1 - padX * 0.5, z1: muxZ1,
        depth: depth + 1, label: 'Mux (Not + 2×And + Or)', path: path + '/Mux', kind: 'Mux',
        color: PALETTE_MUX, active, writing, bitVal, mosfets: 32, isSubFrame: true
      })
      tiles.push({
        x0: x0 + padX * 0.5, z0: dffZ0, x1: x1 - padX * 0.5, z1: dffZ1,
        depth: depth + 1, label: 'DFF (9 NANDs)', path: path + '/DFF', kind: 'DFF',
        color: PALETTE_DFF, active, writing, bitVal, mosfets: 36, isSubFrame: true
      })

      nands.forEach((nd, k) => {
        const isMux = nd.sub === 'Mux'
        const cols = isMux ? 4 : 5
        const rows = 2
        const localIdx = isMux ? k : (k - 8)
        const c = localIdx % cols, r = Math.floor(localIdx / cols)
        const cw = innerW / cols
        const ch = (isMux ? (muxZ1 - muxZ0) : (dffZ1 - dffZ0)) / rows
        const cx = x0 + padX + (c + 0.5) * cw
        const cz = (isMux ? muxZ0 : dffZ0) + (r + 0.5) * ch
        leafNands.push({
          x: cx, z: cz, cw: cw * 0.84, ch: ch * 0.78,
          valA: nd.a, valB: nd.b, valOut: nd.out,
          active, writing,
          color: nd.color,
          chip: nd.sub,
          regionLabel: `${domain}[${addrBase}] Bit ${bitIdx} · ${nd.sub}`,
          path: `${path}/${nd.sub}/Nand[${nd.idx + 1}]`
        })
      })
      layout.bit(leafNands.slice(-17),p)

      if (proj.containsCenter) {
        legendItems = [
          { label: 'Mux (8 NANDs · 32 MOSFETs)', color: PALETTE_MUX },
          { label: 'DFF (9 NANDs · 36 MOSFETs)', color: PALETTE_DFF }
        ]
      }
      if (proj.maxPx > 100 && hudLabels.length < 28) {
        hudLabels.push({ x: (x0 + x1) / 2, z: muxZ0 + (muxZ1 - muxZ0) * 0.12, text: 'Mux · 32 MOSFETs', color: PALETTE_MUX })
        hudLabels.push({ x: (x0 + x1) / 2, z: dffZ0 + (dffZ1 - dffZ0) * 0.12, text: 'DFF · 36 MOSFETs', color: PALETTE_DFF })
      }
      return
    }

    // If not splitting further, emit this node as a visible LOD tile!
    if (!canSplit) {
      // Sample live activity / bit fill for memory arrays
      let fillFrac = 0
      if (kind === 'Bit') fillFrac = bitVal
      else if (kind === 'Register' || kind === 'Keyboard') {
        let bits = 0
        for (let b = 0; b < 16; b++) if ((wordVal >> b) & 1) bits++
        fillFrac = bits / 16
      } else {
        // Sample first word in bank for visual liveness
        const sampleW = readDomainWord(die, domain, addrBase)
        fillFrac = sampleW ? 0.45 : 0.08
      }

      tiles.push({
        x0, z0, x1, z1,
        depth, kind, domain, label, path,
        addrBase, addrSpan, bitIdx,
        mosfets: count(kind,addrSpan),
        color, active, writing, bitVal, fillFrac, wordVal
      })

      if (proj.maxPx > 46 && hudLabels.length < 30) {
        const txt = kind === 'Bit' ? `b${bitIdx}=${bitVal}` : kind === 'Register' ? `${label} (${wordVal})` : label
        hudLabels.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, text: txt, color })
      }
      return
    }

    // OTHERWISE: Split into real constituent sub-components + glue decoder/mux + internal bus routes!
    const spec = MEM_SPEC[kind]
    const w = x1 - x0, h = z1 - z0
    const padX = w * 0.035, padZ = h * 0.035
    const hasGlue = !!spec.glueLabel
    const glueH = hasGlue ? h * 0.11 : 0
    const subX0 = x0 + padX, subX1 = x1 - padX
    const subZ0 = z0 + padZ + glueH, subZ1 = z1 - padZ
    const cellW = (subX1 - subX0) / spec.cols
    const cellH = (subZ1 - subZ0) / spec.rows
    const gapX = cellW * 0.06, gapZ = cellH * 0.06

    // Course-accurate address decoder (DMux / DMux4Way / DMux8Way) & output selector (Mux16 / Mux4Way16 / Mux8Way16)
    const glue=hasGlue?layout.bank(node,spec,p,{x0:subX0,x1:subX1,z0:z0+padZ,z1:z0+padZ+glueH*.82}):null
    if (hasGlue) {
      const gz0 = z0 + padZ, gz1 = z0 + padZ + glueH * 0.82
      if (spec.dmuxKind && spec.muxKind) {
        const splitX = subX0 + (subX1 - subX0) * 0.24
        const gxGap = (subX1 - subX0) * 0.015
        tiles.push({
          x0: subX0, z0: gz0, x1: splitX - gxGap, z1: gz1,
          depth: depth + 1, kind: spec.dmuxKind, domain, label: spec.dmuxKind, path: path + '/' + spec.dmuxKind,
          mosfets: spec.dmuxMos, color: '#f59e0b', active, writing, fillFrac: active ? 0.9 : 0.2
        })
        tiles.push({
          x0: splitX + gxGap, z0: gz0, x1: subX1, z1: gz1,
          depth: depth + 1, kind: spec.muxKind, domain, label: spec.muxKind, path: path + '/' + spec.muxKind,
          mosfets: spec.muxMos, color: PALETTE_GLUE, active, writing, fillFrac: active ? 0.9 : 0.2
        })
        if (proj.maxPx > 140 && hudLabels.length < 32) {
          hudLabels.push({ x: 0.5 * (subX0 + splitX - gxGap), z: 0.5 * (gz0 + gz1), text: spec.dmuxKind, color: '#f59e0b' })
          hudLabels.push({ x: 0.5 * (splitX + gxGap + subX1), z: 0.5 * (gz0 + gz1), text: spec.muxKind, color: PALETTE_GLUE })
        }
      } else {
        const onlyKind = spec.muxKind || spec.dmuxKind || 'Mux8Way16'
        tiles.push({
          x0: subX0, z0: gz0, x1: subX1, z1: gz1,
          depth: depth + 1, kind: onlyKind, domain, label: onlyKind, path: path + '/' + onlyKind,
          mosfets: spec.glueMos, color: PALETTE_GLUE, active, writing, fillFrac: active ? 0.9 : 0.2
        })
      }
    }

    const childSpan = spec.childKind === 'Bit' ? 1 : Math.max(1, addrSpan / spec.n)
    const subLegend = []

    // Sort children by distance to camera center so the center of the viewport ALWAYS gets full L7 transistor expansion first!
    const childOrder = Array.from({ length: spec.n }, (_, k) => {
      const col = k % spec.cols, row = Math.floor(k / spec.cols)
      const cx = subX0 + (col + 0.5) * cellW
      const cz = subZ0 + (row + 0.5) * cellH
      const d2 = (cx - frust.centerX) ** 2 + (cz - frust.centerZ) ** 2
      return { k, col, row, d2 }
    }).sort((a, b) => a.d2 - b.d2)

    for (const { k, col, row } of childOrder) {
      const cx0 = subX0 + col * cellW + gapX * 0.5
      const cx1 = subX0 + (col + 1) * cellW - gapX * 0.5
      const cz0 = subZ0 + row * cellH + gapZ * 0.5
      const cz1 = subZ0 + (row + 1) * cellH - gapZ * 0.5

      const childAddr = spec.childKind === 'Bit' ? addrBase : addrBase + k * childSpan
      const childBit = spec.childKind === 'Bit' ? k : bitIdx
      const childColor = PALETTE_CHILDREN[k % PALETTE_CHILDREN.length]
      const childLabel = spec.childKind === 'Bit' ? `Bit[${k}]` : `${spec.childKind}[${k}]`


      if (k < 4) subLegend.push({ label: childLabel, color: childColor })

      const child={
        kind: spec.childKind,
        domain,
        label: childLabel,
        path: `${path}/${childLabel}`,
        x0: cx0, z0: cz0, x1: cx1, z1: cz1,
        addrBase: childAddr,
        addrSpan: childSpan,
        depth: depth + 1,
        color: childColor,
        bitIdx: childBit
      }
      const q=layout.ports(child)
      layout.child(p,q,k,glue)
      expandMemoryNode(child,q)
    }

    if (proj.containsCenter && legendItems.length === 0) {
      if (spec.muxKind) subLegend.unshift({ label: spec.muxKind, color: PALETTE_GLUE })
      if (spec.dmuxKind) subLegend.unshift({ label: spec.dmuxKind, color: '#f59e0b' })
      legendItems = subLegend
    }
  }

  // Top-level dispatch over ALL 6 macro blocks placed by the active Floorplan!
  for (const box of floorplan.placed) {
    if(floorplan.custom){
      const {x0,z0,x1,z1,w,h,def,id}=box
      const proj=projectBoxPx(x0,z0,x1,z1,frust)
      if(!proj.visible)continue
      const info={x0,z0,x1,z1,depth:1,label:id,kind:def.storage||'Macro',color:def.color,domain:id,path:id,mosfets:def.mosfets}
      if(proj.containsCenter)centerChain=[{name:floorplan.title,mosfets:floorplan.count,color:'#c3afff',depth:0},{...info,name:id}]
      const nx=def.bits,ny=def.words
      const cols=nx&&nx*Math.max(1,Math.ceil(Math.sqrt(ny*w/(nx*h))))
      const rows=nx&&Math.ceil(nx*ny/cols)
      const dx=w/cols,dz=h/rows
      if(!nx || Math.min(dx,dz)*frust.pxPerUnit<45) {
        tiles.push(info)
        hudLabels.push({x:(x0+x1)/2,z:(z0+z1)/2,color:def.color,text:id+(nx?' · '+ny+'×'+nx+' '+def.storage:'')})
      }else{
        const colMin=Math.max(0,Math.floor((frust.visX0-x0)/dx)),rowMin=Math.max(0,Math.floor((frust.visZ0-z0)/dz))
        for(let j=rowMin;j<rows&&z0+j*dz<=frust.visZ1;j++)for(let i=colMin;i<cols&&x0+i*dx<=frust.visX1;i++){
          const idx=j*cols+i
          if(idx>=nx*ny)continue
          const node={...info,domain:'Custom',kind:'Bit',addrBase:Math.floor(idx/nx),addrSpan:1,depth:2,bitIdx:idx%nx,
            path:id+'/word['+Math.floor(idx/nx)+']/bit['+idx%nx+']',x0:x0+i*dx,x1:x0+(i+1)*dx,z0:z0+j*dz,z1:z0+(j+1)*dz}
          expandMemoryNode(node)
        }
      }
      const ends=floorplan.terminals.filter(p=>p.block===id)
      ends.forEach((t,i)=>{
        const z=z0+h*(.06+.88*i/ends.length)
        const dest={x:x0+w*(t.end==='sink'?.18:.82),z,y:.02,v:0}
        layout.wire({...t,y:.295,v:0},dest,.016,t.color)
      })
      continue
    }
    if (box.id === 'CPU') {
      const proj = projectBoxPx(box.x0, box.z0, box.x1, box.z1, frust)
      if (!proj.visible) continue
      // Keep macro overview (zoom < 1.5) crystal clear; route microscopic CPU terminal wires once zoomed in (or when tracing a bus)!
      if (zoom >= 1.5 || floorplan.traceLane) {
        layout.cpu(box)
      }

      // Helper: emit clean, laterally separated Manhattan multi-bit bus routes for an expanded CPU node's
      // sibling-to-sibling wire bundles (so you see EXACTLY how sub-components are wired at every depth!).
      function emitHierarchicalBuses(parentNode) {
        if (!parentNode.buses || !parentNode.buses.length) return
        const pW = parentNode.x1 - parentNode.x0
        const pH = parentNode.z1 - parentNode.z0
        const unit = Math.min(pW, pH)
        // Scale bus thickness & Y-height cleanly by hierarchy depth so higher-level buses ride cleanly above lower-level ones!
        const depthY = Math.max(0.27, 0.48 - (parentNode.depth - 1) * 0.036)
        const baseWidth = Math.max(0.008, Math.min(0.065, unit * 0.009))

        parentNode.buses.forEach((bundle, bIdx) => {
          const a = bundle.fromNode
          const b = bundle.toNode
          const aCx = 0.5 * (a.x0 + a.x1), aCz = 0.5 * (a.z0 + a.z1)
          const bCx = 0.5 * (b.x0 + b.x1), bCz = 0.5 * (b.z0 + b.z1)
          // Cap visual lanes per bundle to 6 representative bits (evenly spaced across 16-bit buses)
          // so every bit has its own dedicated physical parallel track with ZERO overlap!
          const totalW = bundle.wires.length
          const maxLanes = Math.min(totalW, parentNode.depth <= 2 ? 6 : parentNode.depth === 3 ? 6 : 4)
          const lanePitch = Math.max(baseWidth * 2.2, Math.min(unit * 0.022, (Math.min(a.x1 - a.x0, b.x1 - b.x0) * 0.48) / Math.max(1, maxLanes)))

          for (let l = 0; l < maxLanes; l++) {
            const wIdx = Math.floor((l * totalW) / maxLanes)
            const wire = bundle.wires[wIdx]
            const srcCell = die.cells[wire.from]
            const bitActive = wire.node?.v ? 1 : 0
            const bitHot = !!(srcCell?.toggled && bitActive)
            const waveMeta = {
              srcArrival: srcCell?.arrival ?? 0,
              srcToggled: !!srcCell?.toggled,
              prevActive: srcCell ? (srcCell.prevOut ? 1 : 0) : bitActive,
              onCritPath: !!wire.onCritPath
            }
            const laneOff = (l - (maxLanes - 1) * 0.5) * lanePitch
            const busOff = ((bIdx % 5) - 2) * lanePitch * 0.45

            const dx = bCx - aCx, dz = bCz - aCz
            // Deterministic per-lane Y micro-stagger prevents crossing active buses from EVER Z-fighting!
            const yH = depthY + ((bIdx * 3 + l) % 7) * 0.0022
            const yV = yH + 0.014

            if (Math.abs(dz) >= Math.abs(dx)) {
              const dirZ = dz >= 0 ? 1 : -1
              const sx = Math.max(a.x0 + baseWidth, Math.min(a.x1 - baseWidth, aCx + laneOff))
              const sz = dirZ > 0 ? a.z1 : a.z0
              const ex = Math.max(b.x0 + baseWidth, Math.min(b.x1 - baseWidth, bCx + laneOff))
              const ez = dirZ > 0 ? b.z0 : b.z1
              const midZ = 0.5 * (sz + ez) + busOff

              internalRoutes.push({ x0: sx, z0: sz, x1: sx, z1: midZ, y: yV, width: baseWidth, active: bitActive, hot: bitHot, color: bundle.color, depth: parentNode.depth, isBus: true, ...waveMeta })
              if (Math.abs(ex - sx) > 1e-4) {
                internalRoutes.push({ x0: sx, z0: midZ, x1: ex, z1: midZ, y: yH, width: baseWidth, active: bitActive, hot: bitHot, color: bundle.color, depth: parentNode.depth, isBus: true, ...waveMeta })
                internalVias.push({ x: sx, z: midZ, y0: yH, y1: yV, width: baseWidth, active: bitActive, hot: bitHot, ...waveMeta })
                internalVias.push({ x: ex, z: midZ, y0: yH, y1: yV, width: baseWidth, active: bitActive, hot: bitHot, ...waveMeta })
              }
              internalRoutes.push({ x0: ex, z0: midZ, x1: ex, z1: ez, y: yV, width: baseWidth, active: bitActive, hot: bitHot, color: bundle.color, depth: parentNode.depth, isBus: true, ...waveMeta })
              internalVias.push({ x: sx, z: sz, y0: 0.21, y1: yV, width: baseWidth, active: bitActive, hot: bitHot, ...waveMeta })
              internalVias.push({ x: ex, z: ez, y0: 0.21, y1: yV, width: baseWidth, active: bitActive, hot: bitHot, ...waveMeta })
            } else {
              const dirX = dx >= 0 ? 1 : -1
              const sx = dirX > 0 ? a.x1 : a.x0
              const sz = Math.max(a.z0 + baseWidth, Math.min(a.z1 - baseWidth, aCz + laneOff))
              const ex = dirX > 0 ? b.x0 : b.x1
              const ez = Math.max(b.z0 + baseWidth, Math.min(b.z1 - baseWidth, bCz + laneOff))
              const midX = 0.5 * (sx + ex) + busOff

              internalRoutes.push({ x0: sx, z0: sz, x1: midX, z1: sz, y: yH, width: baseWidth, active: bitActive, hot: bitHot, color: bundle.color, depth: parentNode.depth, isBus: true, ...waveMeta })
              if (Math.abs(ez - sz) > 1e-4) {
                internalRoutes.push({ x0: midX, z0: sz, x1: midX, z1: ez, y: yV, width: baseWidth, active: bitActive, hot: bitHot, color: bundle.color, depth: parentNode.depth, isBus: true, ...waveMeta })
                internalVias.push({ x: midX, z: sz, y0: yH, y1: yV, width: baseWidth, active: bitActive, hot: bitHot, ...waveMeta })
                internalVias.push({ x: midX, z: ez, y0: yH, y1: yV, width: baseWidth, active: bitActive, hot: bitHot, ...waveMeta })
              }
              internalRoutes.push({ x0: midX, z0: ez, x1: ex, z1: ez, y: yH, width: baseWidth, active: bitActive, hot: bitHot, color: bundle.color, depth: parentNode.depth, isBus: true, ...waveMeta })
              internalVias.push({ x: sx, z: sz, y0: 0.21, y1: yH, width: baseWidth, active: bitActive, hot: bitHot, ...waveMeta })
              internalVias.push({ x: ex, z: ez, y0: 0.21, y1: yH, width: baseWidth, active: bitActive, hot: bitHot, ...waveMeta })
            }
          }
        })
      }

      // Recursive CPU semantic zoom decomposer:
      //   CPU -> (CTRL | PC | A-Mux16 | A/M-Mux16 | ARegister | DRegister | ALU)
      //   ALU -> (zx | !x | nx | zy | !y | ny | And16 | Add16 | f | !out | no | Or8Way×2 | Or | Not)
      //   Add16 -> 16× FullAdder -> (HalfAdder[0] | HalfAdder[1] | Or) -> (Xor | And) -> CMOS Nand (4 MOSFETs)!
      function expandCpuNode(node) {
        const nProj = projectBoxPx(node.x0, node.z0, node.x1, node.z1, frust)
        if (!nProj.visible) return
        if (node.depth > maxDepth) maxDepth = node.depth

        const padC = Math.max(0.02, Math.min(node.x1 - node.x0, node.z1 - node.z0) * 0.08)
        const nearCenter = frust.centerX >= node.x0 - padC && frust.centerX <= node.x1 + padC && frust.centerZ >= node.z0 - padC && frust.centerZ <= node.z1 + padC
        if (nProj.containsCenter || (nearCenter && !centerChain.some(c => c.depth === node.depth))) {
          centerChain.push({
            name: node.label,
            kind: node.kind,
            path: node.path,
            mosfets: node.mosfets,
            color: node.color,
            depth: node.depth,
            bounds: { x0: node.x0, z0: node.z0, x1: node.x1, z1: node.z1 }
          })
        }

        const splitThresh =
          node.depth === 1 ? 230 :
          node.depth === 2 ? 155 :
          node.depth === 3 ? 138 :
          node.depth === 4 ? 90 :
          node.depth === 5 ? 68 : 54

        const canSplit = node.children.length > 0 && nProj.minPx > splitThresh && tiles.length < MAX_TILES

        if (!canSplit) {
          tiles.push({
            x0: node.x0, z0: node.z0, x1: node.x1, z1: node.z1,
            depth: node.depth, kind: node.kind, domain: 'CPU',
            label: node.label, path: node.path,
            mosfets: node.mosfets, color: node.color,
            active: true, writing: false, isCpuOverlay: true
          })
          if (node.children.length === 0 && nProj.minPx > 95) {
            if (nProj.containsCenter) {
              legendItems = [{ label: `${node.label} (${node.cells.length} NANDs · ${node.mosfets}T)`, color: node.color }]
            }
            if (hudLabels.length < 34) {
              for (let ci = 0; ci < Math.min(node.cells.length, 6); ci++) {
                const c = node.cells[ci]
                hudLabels.push({ x: c.x, z: c.z - c.ch * 0.35, text: `Nand=${c.valOut}`, color: node.color })
              }
            }
          } else if (nProj.maxPx > 46 && hudLabels.length < 34) {
            const labelText = node.depth === 1 ? 'CPU · 11,424 MOSFETs' : node.shortLabel || node.label
            hudLabels.push({ x: 0.5 * (node.x0 + node.x1), z: node.z0 + Math.min(0.65, (node.z1 - node.z0) * 0.18), text: labelText, color: node.color })
          }
          return
        }

        // Emit clean sibling-to-sibling inter-block buses at this abstraction level!
        emitHierarchicalBuses(node)

        for (const ch of node.children) {
          expandCpuNode(ch)
        }

        if (nProj.containsCenter && legendItems.length === 0) {
          legendItems = node.children.slice(0, 10).map(ch => ({
            label: `${ch.shortLabel} (${ch.mosfets}T)`,
            color: ch.color
          }))
        }
      }

      if (die.cpuTree) {
        expandCpuNode(die.cpuTree)
      }
    } else if (box.id === 'MemCtrl') {
      const proj = projectBoxPx(box.x0, box.z0, box.x1, box.z1, frust)
      if (!proj.visible) continue
      // Hide microscopic MemCtrl NAND cells & wires at macro overview (zoom < 1.5) so overview slabs stay crystal clear
      if (zoom >= 1.5) layout.controller(box)
      if (proj.containsCenter) {
        centerChain.push({ name: 'MemCtrl (DMux + Mux16)', kind: 'MemCtrl', path: 'Computer/Memory/Ctrl', mosfets: 1064, color: box.def.color, depth: 1 })
      }
      if (proj.minPx > 120) {
        const subs = [
          { kind: 'DMux', label: 'DMux (ramLoad)', color: '#f59e0b', mos: 20 },
          { kind: 'DMux', label: 'DMux (screenLoad)', color: '#fb7185', mos: 20 },
          { kind: 'Mux16', label: 'Mux16 (io)', color: '#38bdf8', mos: 512 },
          { kind: 'Mux16', label: 'Mux16 (out)', color: '#a78bfa', mos: 512 }
        ]
        const w = box.x1 - box.x0, h = box.z1 - box.z0
        subs.forEach((s, k) => {
          const r = Math.floor(k / 2), c = k % 2
          const sx0 = box.x0 + c * (w / 2) + 0.3, sx1 = box.x0 + (c + 1) * (w / 2) - 0.3
          const sz0 = box.z0 + r * (h / 2) + 0.3, sz1 = box.z0 + (r + 1) * (h / 2) - 0.3
          tiles.push({
            x0: sx0, z0: sz0, x1: sx1, z1: sz1,
            depth: 2, kind: s.kind, domain: 'MemCtrl', label: s.label, path: 'Computer/Memory/' + s.label,
            mosfets: s.mos, color: s.color, active: true, writing: st.writeM === 1, fillFrac: 0.6
          })
          if (hudLabels.length < 30) hudLabels.push({ x: (sx0 + sx1) / 2, z: (sz0 + sz1) / 2, text: s.label, color: s.color })
        })
        if (proj.containsCenter) legendItems = subs.map(s => ({ label: s.label, color: s.color }))
      } else {
        tiles.push({
          x0: box.x0, z0: box.z0, x1: box.x1, z1: box.z1,
          depth: 1, kind: 'Memory', domain: 'MemCtrl', label: 'Memory Ctrl', path: 'Computer/Memory',
          mosfets: 1064, color: box.def.color, active: true, writing: st.writeM === 1, fillFrac: 0.5
        })
        if (hudLabels.length < 30) hudLabels.push({ x: (box.x0 + box.x1) / 2, z: (box.z0 + box.z1) / 2, text: 'Memory Ctrl', color: box.def.color })
      }
    } else {
      // ROM32K, RAM16K, Screen, Keyboard — full recursive spatial hierarchy down to every single Bit & 4-MOSFET NAND!
      const span = box.id === 'ROM32K' ? 32768 : box.id === 'RAM16K' ? 16384 : box.id === 'Screen' ? 8192 : 1
      expandMemoryNode({
        kind: box.id,
        domain: box.id,
        label: box.def.label,
        path: 'Computer/' + box.id,
        x0: box.x0, z0: box.z0, x1: box.x1, z1: box.z1,
        addrBase: 0,
        addrSpan: span,
        depth: 1,
        color: box.def.color,
        bitIdx: 0
      })
    }
  }

  // Default top-level legend when zoomed out at Computer level
  if (legendItems.length === 0) {
    legendItems = floorplan.placed.map(b => ({ label: b.def.label, color: b.def.color }))
  }

  return {
    tiles,
    leafNands,
    internalRoutes,
    internalVias,
    hudLabels,
    centerChain,
    legendItems,
    telemetry: {
      totalMosfets: floorplan.count||92909120,
      visibleTiles: tiles.length,
      visibleLeafNands: (floorplan.custom?0:die.cells.length) + leafNands.filter(n=>!n.sram).length,
      maxDepth
    }
  }
}

/**
 * Compute exact world-space bounding box of ANY specific address & bit inside ROM32K, RAM16K, or Screen!
 * Lets the user click "Zoom to RAM[0] Bit 0 (68 MOSFETs)" or "Zoom to ROM[PC] Bit 0" and fly
 * straight down 7 hierarchy levels directly onto those live switching transistors!
 */
export function locateMemoryBit(floorplan, domain, addr, bitIdx = 0) {
  const root = floorplan.blockMap[domain]
  if (!root) return null
  let kind = domain
  let x0 = root.x0, z0 = root.z0, x1 = root.x1, z1 = root.z1
  let localAddr = addr

  while (MEM_SPEC[kind]) {
    const spec = MEM_SPEC[kind]
    const w = x1 - x0, h = z1 - z0
    const padX = w * 0.035, padZ = h * 0.035
    const glueH = spec.glueLabel ? h * 0.11 : 0
    const subX0 = x0 + padX, subX1 = x1 - padX
    const subZ0 = z0 + padZ + glueH, subZ1 = z1 - padZ
    const cellW = (subX1 - subX0) / spec.cols
    const cellH = (subZ1 - subZ0) / spec.rows
    const gapX = cellW * 0.06, gapZ = cellH * 0.06

    const k = spec.childKind === 'Bit'
      ? Math.max(0, Math.min(15, bitIdx))
      : Math.max(0, Math.min(spec.n - 1, (localAddr >>> spec.addrShift) & (spec.n - 1)))
    if (spec.childKind !== 'Bit') localAddr &= ((1 << spec.addrShift) - 1)

    const col = k % spec.cols
    const row = Math.floor(k / spec.cols)
    x0 = subX0 + col * cellW + gapX * 0.5
    x1 = subX0 + (col + 1) * cellW - gapX * 0.5
    z0 = subZ0 + row * cellH + gapZ * 0.5
    z1 = subZ0 + (row + 1) * cellH - gapZ * 0.5
    kind = spec.childKind
  }

  return {
    cx: 0.5 * (x0 + x1),
    cz: 0.5 * (z0 + z1),
    w: x1 - x0,
    h: z1 - z0
  }
}
