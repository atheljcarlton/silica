// Generic VLSI Floorplanner, Simulated Annealing Optimizer, Multi-Layer Manhattan Router,
// and Elmore RC Interconnect Timing / Power Analyzer.
//
// Operates on ANY architecture described as (blocks, nets) — built for Hack Computer today
// (92,909,120 MOSFETs) and scalable to arbitrarily larger computer architectures.
// Computes REAL wirelengths, via counts, die area, Elmore RC delay, max clock MHz, and dynamic
// interconnect power savings across different physical floorplans performing the exact same computation!

// Official Nand2Tetris Hack Computer top-level architectural macro blocks.
// Physical dimensions (1 scene unit = 100 µm = 0.1 mm):
// Sized so every macro has realistic aspect & room to render its hierarchical internals clearly.
export const HACK_BLOCKS = [
  {
    id: 'ROM32K',
    label: 'ROM32K',
    subtitle: '32K×16 Instruction Memory',
    mosfets: 53083488,
    w: 32, h: 52,
    color: '#f2b84b',
    pins: {
      address: [1.0, 0.72], // right-bottom edge (fraction of w, h)
      out:     [1.0, 0.28]  // right-top edge
    }
  },
  {
    id: 'CPU',
    label: 'CPU',
    subtitle: 'ALU · PC · A/D Regs · Control',
    mosfets: 11424,
    w: 32, h: 52,
    color: '#38e8d0',
    pins: {
      instruction: [0.0, 0.28],
      pc:          [0.0, 0.72],
      outM:        [1.0, 0.24],
      writeM:      [1.0, 0.42],
      addressM:    [1.0, 0.56],
      inM:         [1.0, 0.76]
    }
  },
  {
    id: 'RAM16K',
    label: 'RAM16K',
    subtitle: '16K×16 Main Data Memory',
    mosfets: 26541548,
    w: 28, h: 30,
    color: '#639bff',
    pins: {
      in:      [0.0, 0.25],
      load:    [0.0, 0.45],
      address: [0.0, 0.62],
      out:     [0.0, 0.82]
    }
  },
  {
    id: 'Screen',
    label: 'Screen',
    subtitle: '8K×16 (512×256) Display Memory',
    mosfets: 13270508,
    w: 28, h: 17,
    color: '#4be39b',
    pins: {
      in:      [0.0, 0.25],
      load:    [0.0, 0.48],
      address: [0.0, 0.66],
      out:     [0.0, 0.84]
    }
  },
  {
    id: 'MemCtrl',
    label: 'MemCtrl',
    subtitle: 'Memory DMux / Mux16 Glue',
    mosfets: 1064,
    w: 11, h: 12,
    color: '#b682ff',
    pins: {
      in:      [0.0, 0.25],
      load:    [0.0, 0.50],
      address: [0.0, 0.75],
      out:     [0.0, 0.90],
      addr_ram:[1,.09], addr_scr:[1,.25], ramLoad:[1,.36], draw:[1,.40],
      ramOut:[1,.51], scrOut:[1,.68], keyOut:[1,.87]
    }
  },
  {
    id: 'Keyboard',
    label: 'Keyboard',
    subtitle: '16-Bit Memory-Mapped Register',
    mosfets: 1088,
    w: 11, h: 7,
    color: '#ff749c',
    pins: {
      out: [0.0, 0.50]
    }
  }
]

// Exact official Nand2Tetris Computer.hdl + Memory.hdl inter-macro bus netlist!
// criticalWeight reflects timing sensitivity on the single-cycle Hack critical feedback loop.
export const HACK_NETS = [
  { id: 'instruction', label: 'instruction[16]', width: 16, from: ['ROM32K', 'out'],     to: ['CPU', 'instruction'], critical: 2.5, signal: 'instruction', color: '#ffd166' },
  { id: 'pc',          label: 'pc[15]',          width: 15, from: ['CPU', 'pc'],         to: ['ROM32K', 'address'],  critical: 2.0, signal: 'pc',          color: '#52e8ce' },
  { id: 'outM',        label: 'outM[16]',        width: 16, from: ['CPU', 'outM'],       to: ['RAM16K', 'in'],       critical: 2.0, signal: 'outM',        color: '#ff9266' },
  { id: 'outM_scr',    label: 'outM→Screen[16]', width: 16, from: ['CPU', 'outM'],       to: ['Screen', 'in'],       critical: 1.0, signal: 'outM',        color: '#ff9266' },
  { id: 'addressM',    label: 'addressM[15]',    width: 15, from: ['CPU', 'addressM'],   to: ['MemCtrl', 'address'], critical: 2.2, signal: 'addrM',       color: '#c688ff' },
  { id: 'addr_ram',    label: 'addr→RAM[14]',    width: 14, from: ['MemCtrl', 'addr_ram'],  to: ['RAM16K', 'address'],  critical: 2.0, signal: 'addrM',       color: '#c688ff' },
  { id: 'addr_scr',    label: 'addr→Scr[13]',    width: 13, from: ['MemCtrl', 'addr_scr'],  to: ['Screen', 'address'],  critical: 1.0, signal: 'addrM',       color: '#c688ff' },
  { id: 'writeM',      label: 'writeM',          width: 1,  from: ['CPU', 'writeM'],     to: ['MemCtrl', 'load'],    critical: 2.0, signal: 'writeM',      color: '#ff6b8b' },
  { id: 'ramLoad',     label: 'ramLoad',         width: 1,  from: ['MemCtrl', 'ramLoad'],  to: ['RAM16K', 'load'],     critical: 1.8, signal: 'ramLoad',      color: '#ff6b8b' },
  { id: 'draw',        label: 'screenLoad',      width: 1,  from: ['MemCtrl', 'draw'],  to: ['Screen', 'load'],     critical: 1.0, signal: 'draw',      color: '#ff6b8b' },
  { id: 'ramOut',      label: 'ramOut[16]',      width: 16, from: ['RAM16K', 'out'],     to: ['MemCtrl', 'ramOut'],   critical: 2.2, signal: 'ramOut',         color: '#63b3ff' },
  { id: 'scrOut',      label: 'pixels[16]',      width: 16, from: ['Screen', 'out'],     to: ['MemCtrl', 'scrOut'],   critical: 1.0, signal: 'scrOut',         color: '#4be39b' },
  { id: 'keyOut',      label: 'key[16]',         width: 16, from: ['Keyboard', 'out'],   to: ['MemCtrl', 'keyOut'],   critical: 0.6, signal: 'key',         color: '#ff749c' },
  { id: 'inM',         label: 'inM[16]',         width: 16, from: ['MemCtrl', 'out'],    to: ['CPU', 'inM'],         critical: 2.5, signal: 'inM',         color: '#63e6ff' }
]

function makeRng(seed = 424242) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/**
 * Resolve absolute (x, z) pin position on a placed block (handles optional 90° rotation).
 */
function pinPos(box, pinKey) {
  const rel = box.def.pins?.[pinKey] || [0.5, 0.5]
  const u = box.rotated ? rel[1] : rel[0]
  const v = box.rotated ? 1 - rel[0] : rel[1]
  return [box.x0 + u * (box.x1 - box.x0), box.z0 + v * (box.z1 - box.z0)]
}

/**
 * Route all multi-bit inter-macro buses using true Manhattan M3 (horizontal) / M4 (vertical)
 * metal layers with physical Copper Vias at every layer transition + endpoint contact vias!
 * Also computes exact physical wirelength, via count, Elmore RC delay, max clock MHz, and wire energy.
 */
export function routeAndEvaluate(rawPlacements, blocks = HACK_BLOCKS, nets = HACK_NETS, gateDelayPs = 185, scoreOnly = false, center = true) {
  // Center the entire floorplan around (0, 0)
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const p of rawPlacements) {
    if (p.x0 < minX) minX = p.x0
    if (p.x1 > maxX) maxX = p.x1
    if (p.z0 < minZ) minZ = p.z0
    if (p.z1 > maxZ) maxZ = p.z1
  }
  const cx = center ? .5*(minX+maxX) : 0, cz = center ? .5*(minZ+maxZ) : 0
  const blockMap = Object.create(null)
  const placed = rawPlacements.map(p => {
    const def = blocks.find(b => b.id === p.id)
    const box = {
      id: p.id,
      def,
      x0: p.x0 - cx,
      x1: p.x1 - cx,
      z0: p.z0 - cz,
      z1: p.z1 - cz,
      w: p.x1 - p.x0,
      h: p.z1 - p.z0,
      rotated: !!p.rotated
    }
    blockMap[p.id] = box
    return box
  })

  if (!center) {maxX = Math.max(Math.abs(minX),maxX); minX=-maxX; maxZ=Math.max(Math.abs(minZ),maxZ); minZ=-maxZ}
  const pad = 4.5
  const dieW = (maxX - minX) + pad * 2
  const dieH = (maxZ - minZ) + pad * 2
  const totalBlockArea = placed.reduce((s, b) => s + b.w * b.h, 0)
  const coreArea = (maxX - minX) * (maxZ - minZ)
  const utilizationPct = (totalBlockArea / Math.max(1, coreArea)) * 100

  // Multi-layer Manhattan router: M3 = horizontal (y=0.56), M4 = vertical (y=0.72), Vias bridge M3<->M4!
  const routes = [] // individual rendered wire segments: { x0, z0, x1, z1, layer: 'M3'|'M4', netId, signal, bit, busIdx }
  const vias = []   // physical 3D via pillars: { x, z, fromLayer, toLayer, netId, signal, bit }

  const terminals = [], rows = new Map(), columns = new Map(), pads = new Map()
  // Allocate separate tracks even when two unrelated macro pin centres line up.
  function track(occupied, pos, owner, step) {
    let j = Math.round(pos/step)
    while (occupied.has(j) && occupied.get(j)!==owner) j++
    occupied.set(j, owner)
    return j*step
  }
  let totalWireUnits = 0
  let maxCritNetUnits = 0
  let totalVias = 0
  let hpwlWeighted = 0

  nets.forEach((net, netIdx) => {
    const bA = blockMap[net.from[0]]
    const bB = blockMap[net.to[0]]
    if (!bA || !bB) return
    const [ax, az] = pinPos(bA, net.from[1])
    const [bx, bz] = pinPos(bB, net.to[1])

    if (scoreOnly) {
      const L = Math.abs(bx-ax)+Math.abs(bz-az)
      totalWireUnits += L*net.width
      hpwlWeighted += L*net.width*(net.critical||1)
      if (net.critical>=2) maxCritNetUnits=Math.max(maxCritNetUnits,L)
      return
    }
    for (let bit=0;bit<net.width;bit++) {
      const meta = {netId:net.id, signal:net.signal, bit, color:net.color}
      const owner=net.from.join('.')+'['+bit+']'
      function pad([block,pin],x,z,end) {
        const key = block+'.'+pin+'['+bit+']'
        let p=pads.get(key)
        if (!p) {
          const offset=(bit-(net.width-1)/2)*.089
          p={x,z:track(rows,z+offset,owner,.044),block,pin,owner}
          pads.set(key,p)
          vias.push({...meta,...p,fromLayer:'M2',toLayer:'M3'})
        }
        terminals.push({...meta,...p,end})
        return p
      }
      const a=pad(net.from,ax,az,'source'), b=pad(net.to,bx,bz,'sink')
      const add=(x0,z0,x1,z1,layer)=>routes.push({...meta,x0,z0,x1,z1,layer})
      let L = Math.abs(a.z-b.z)
      if (a.z===b.z) {
        add(ax,a.z,bx,b.z,'M3')
        L+=Math.abs(ax-bx)
      } else {
        const x=track(columns,(ax+bx)/2+(bit-net.width*.5)*.087,net.id+':'+bit,.044)
        add(ax,a.z,x,a.z,'M3')
        add(x,a.z,x,b.z,'M4')
        add(x,b.z,bx,b.z,'M3')
        for(const z of [a.z,b.z]) vias.push({...meta,x,z,fromLayer:'M3',toLayer:'M4'})
        L+=Math.abs(ax-x)+Math.abs(bx-x)
      }
      totalWireUnits+=L
      hpwlWeighted+=L*(net.critical||1)
      if(net.critical>=2) maxCritNetUnits=Math.max(maxCritNetUnits,L)
    }
  })

  // Physical unit conversion (1 unit = 0.1 mm = 100 µm; 45nm/65nm-class global copper RC: R = 75 Ω/mm, C = 180 fF/mm)
  const mmPerUnit = 0.1
  const dieWidthMm = dieW * mmPerUnit
  const dieHeightMm = dieH * mmPerUnit
  const areaMm2 = dieWidthMm * dieHeightMm
  const totalWireMm = totalWireUnits * mmPerUnit
  const critWireMm = maxCritNetUnits * mmPerUnit

  // Elmore distributed RC delay: τ_wire = 0.5 * R_mm * C_mm * L² + R_driver * C_mm * L (plus via resistance)
  const R_mm = 75       // Ω/mm
  const C_mm = 0.18     // pF/mm
  const R_drv = 120     // Ω output driver
  const wireDelayPs = 0.5 * R_mm * C_mm * (critWireMm * critWireMm) + R_drv * C_mm * critWireMm + 12 // ps
  // Two global crossings on Hack critical path (ROM->CPU + CPU->RAM->CPU):
  const totalCritDelayPs = gateDelayPs + wireDelayPs * 2.1
  const maxClockMhz = 1e6 / Math.max(10, totalCritDelayPs) // 1 / (ps * 1e-12) in MHz = 1e6 / ps
  // Dynamic bus switching energy per cycle (0.25 activity factor * C_total * V_dd², V_dd = 1.8 V)
  const wireEnergyPj = 0.25 * (totalWireMm * C_mm) * (1.8 * 1.8)

  return {
    dieW,
    dieH,
    placed,
    blockMap,
    routes,
    vias, terminals, nets, blocks,
    metrics: {
      dieWidthMm,
      dieHeightMm,
      areaMm2,
      utilizationPct,
      totalWireMm,
      critWireMm,
      hpwlWeighted,
      totalVias: vias.length,
      gateDelayPs,
      wireDelayPs: wireDelayPs * 2.1,
      criticalDelayPs: totalCritDelayPs,
      maxClockMhz,
      wireEnergyPj
    }
  }
}

/**
 * Shelf/skyline deterministic packer from a permutation + rotation array (used by Simulated Annealing).
 * Guarantees ZERO overlapping blocks while respecting exact macro dimensions!
 */
function packOrder(order, rotations, blocks, gap = 3.2) {
  // Pack into 2 or 3 compact horizontal shelves / B*-tree style skyline
  const targetW = Math.sqrt(blocks.reduce((s, b) => s + (b.w + gap) * (b.h + gap), 0)) * 1.18
  const placed = []
  let curX = 0, curZ = 0, shelfH = 0

  for (let i = 0; i < order.length; i++) {
    const def = blocks[order[i]]
    const rot = !!rotations[order[i]]
    const w = rot ? def.h : def.w
    const h = rot ? def.w : def.h
    if (curX > 0 && curX + w > targetW) {
      curX = 0
      curZ += shelfH + gap
      shelfH = 0
    }
    placed.push({ id: def.id, x0: curX, x1: curX + w, z0: curZ, z1: curZ + h, rotated: rot })
    curX += w + gap
    if (h > shelfH) shelfH = h
  }
  return placed
}

/**
 * Check if two axis-aligned boxes overlap (with min clearance gap).
 */
function overlaps(a, b, gap = 2.4) {
  return !(a.x1 + gap <= b.x0 || b.x1 + gap <= a.x0 || a.z1 + gap <= b.z0 || b.z1 + gap <= a.z0)
}

/**
 * Compact 2D bottom-left skyline packer for arbitrary macro sequences — produces tight,
 * genuinely non-overlapping silicon floorplans where small blocks (MemCtrl, Keyboard) tuck cleanly
 * beside large blocks (CPU, RAM16K, Screen)!
 */
function packSkyline(order, rotations, blocks, gap = 3.0) {
  const items = order.map(idx => {
    const def = blocks[idx]
    const rot = !!rotations[idx]
    return { id: def.id, w: rot ? def.h : def.w, h: rot ? def.w : def.h, rotated: rot }
  })
  const totalArea = items.reduce((s, b) => s + (b.w + gap) * (b.h + gap), 0)
  const maxRowW = Math.sqrt(totalArea) * 1.32
  const placed = []

  for (const it of items) {
    // Candidate bottom-left corners: (0,0) plus right-edges and bottom-edges of already-placed blocks
    const cands = [[0, 0]]
    for (const p of placed) {
      cands.push([p.x1 + gap, p.z0])
      cands.push([p.x0, p.z1 + gap])
      cands.push([p.x1 + gap, 0])
      cands.push([0, p.z1 + gap])
    }
    let best = null, bestScore = Infinity
    for (const [cx, cz] of cands) {
      if (cx + it.w > maxRowW && placed.length > 0 && cz === 0) continue
      const box = { id: it.id, x0: cx, x1: cx + it.w, z0: cz, z1: cz + it.h, rotated: it.rotated }
      let hit = false
      for (const p of placed) {
        if (overlaps(box, p, gap - 0.05)) { hit = true; break }
      }
      if (hit) continue
      // Score candidate corner by resulting bounding box area + compactness
      let mx = box.x1, mz = box.z1
      for (const p of placed) { if (p.x1 > mx) mx = p.x1; if (p.z1 > mz) mz = p.z1 }
      const sc = mx * mz + 12 * (cz + cx * 0.35)
      if (sc < bestScore) { bestScore = sc; best = box }
    }
    placed.push(best || { id: it.id, x0: 0, x1: it.w, z0: 0, z1: it.h, rotated: it.rotated })
  }
  return placed
}

/**
 * Run a real Simulated Annealing VLSI Floorplanner optimizing:
 *   Cost = wArea * Area + wWire * Wirelength + wCrit * CriticalWirelength + wAspect * |W/H - 1.45|
 * Returns the converged optimal floorplan + optimization trace!
 */
export function runSimulatedAnnealing(blocks = HACK_BLOCKS, nets = HACK_NETS, {
  timingDriven = false,
  iterations = 420,
  seed = 1337,
  gateDelayPs = 185
} = {}) {
  const rand = makeRng(seed)
  const n = blocks.length
  let curOrder = Array.from({ length: n }, (_, i) => i)
  let curRot = Array.from({ length: n }, () => false)

  const evalCost = (order, rot) => {
    const raw = packSkyline(order, rot, blocks, 3.0)
    const res = routeAndEvaluate(raw, blocks, nets, gateDelayPs,true)
    const m = res.metrics
    const aspect = m.dieWidthMm / Math.max(0.1, m.dieHeightMm)
    const aspectPen = Math.abs(aspect - 1.45) * 28
    const cost = timingDriven
      ? m.areaMm2 * 0.45 + m.totalWireMm * 0.14 + m.critWireMm * 28.0 + aspectPen
      : m.areaMm2 * 0.85 + m.totalWireMm * 0.32 + m.critWireMm * 7.5 + aspectPen
    return { cost, res }
  }

  let cur = evalCost(curOrder, curRot)
  let best = { cost: cur.cost, order: curOrder.slice(), rot: curRot.slice(), res: cur.res }
  const trace = [{ iter: 0, cost: cur.cost, wireMm: cur.res.metrics.totalWireMm, areaMm2: cur.res.metrics.areaMm2 }]

  let temp = 45.0
  const cool = Math.pow(0.08 / temp, 1 / iterations)

  for (let it = 1; it <= iterations; it++) {
    const nextOrder = curOrder.slice()
    const nextRot = curRot.slice()
    const move = rand()
    if (move < 0.62) {
      // Swap two macro blocks in packing sequence
      const a = Math.floor(rand() * n)
      let b = Math.floor(rand() * n)
      if (b === a) b = (a + 1) % n
      const tmp = nextOrder[a]; nextOrder[a] = nextOrder[b]; nextOrder[b] = tmp
    } else if (move < 0.86) {
      // Rotate a non-CPU block 90° (keep CPU upright so Bit 0->15 adder stays horizontal)
      const a = Math.floor(rand() * n)
      if (blocks[a].id !== 'CPU') nextRot[a] = !nextRot[a]
      else {
        const b = (a + 1) % n
        const tmp = nextOrder[a]; nextOrder[a] = nextOrder[b]; nextOrder[b] = tmp
      }
    } else {
      // Shift / rotate slice of sequence
      const a = Math.floor(rand() * n)
      const item = nextOrder.splice(a, 1)[0]
      nextOrder.splice(Math.floor(rand() * n), 0, item)
    }

    const cand = evalCost(nextOrder, nextRot)
    const dE = cand.cost - cur.cost
    if (dE < 0 || rand() < Math.exp(-dE / temp)) {
      curOrder = nextOrder
      curRot = nextRot
      cur = cand
      if (cand.cost < best.cost) {
        best = { cost: cand.cost, order: curOrder.slice(), rot: curRot.slice(), res: cand.res }
      }
    }
    if (it % 20 === 0 || it === iterations) {
      trace.push({ iter: it, cost: best.cost, wireMm: best.res.metrics.totalWireMm, areaMm2: best.res.metrics.areaMm2 })
    }
    temp *= cool
  }

  return { ...routeAndEvaluate(best.res.placed,blocks,nets,gateDelayPs), trace, iterations }
}

/**
 * Build all 4 comparable floorplan strategies for the Hack Computer so the learner can switch
 * between them live and inspect exact hardware savings for the EXACT same running computation!
 */
export function buildAllFloorplans(gateDelayPs = 185, saSeed = 1337) {
  // 1. Naive Linear (HDL declaration order left-to-right — long cross-chip buses!)
  const linearRaw = [
    { id: 'ROM32K',   x0: 0,   x1: 32,  z0: 0,  z1: 52, rotated: false },
    { id: 'Screen',   x0: 36,  x1: 64,  z0: 0,  z1: 17, rotated: false },
    { id: 'Keyboard', x0: 36,  x1: 47,  z0: 21, z1: 28, rotated: false },
    { id: 'MemCtrl',  x0: 51,  x1: 62,  z0: 21, z1: 33, rotated: false },
    { id: 'RAM16K',   x0: 68,  x1: 96,  z0: 0,  z1: 30, rotated: false },
    { id: 'CPU',      x0: 100, x1: 132, z0: 0,  z1: 52, rotated: false }
  ]
  const linear = {
    id: 'linear',
    name: 'Naive Linear',
    algo: 'Unoptimized linear strip placement (baseline)',
    ...routeAndEvaluate(linearRaw, HACK_BLOCKS, HACK_NETS, gateDelayPs)
  }

  // 2. Classic Harvard 3-Column (ROM left, CPU center, MemCtrl + RAM16K + Screen + Keyboard right)
  const harvardRaw = [
    { id: 'ROM32K',   x0: 0,  x1: 32,  z0: 0,  z1: 52, rotated: false },
    { id: 'CPU',      x0: 37, x1: 69,  z0: 0,  z1: 52, rotated: false },
    { id: 'MemCtrl',  x0: 73, x1: 84,  z0: 14, z1: 26, rotated: false },
    { id: 'Keyboard', x0: 73, x1: 84,  z0: 30, z1: 37, rotated: false },
    { id: 'RAM16K',   x0: 88, x1: 116, z0: 0,  z1: 30, rotated: false },
    { id: 'Screen',   x0: 88, x1: 116, z0: 35, z1: 52, rotated: false }
  ]
  const harvard = {
    id: 'harvard',
    name: 'Harvard 3-Col',
    algo: 'Balanced Harvard bus layout (ROM | CPU | Memory)',
    ...routeAndEvaluate(harvardRaw, HACK_BLOCKS, HACK_NETS, gateDelayPs)
  }

  // 3. Simulated Annealing (Area + Total Wirelength Minimization)
  const annealed = {
    id: 'annealed',
    name: 'Sim. Annealing',
    algo: 'Simulated Annealing (B*-Skyline min Area + HPWL)',
    ...runSimulatedAnnealing(HACK_BLOCKS, HACK_NETS, { timingDriven: false, iterations: 440, seed: saSeed, gateDelayPs })
  }

  // 4. Timing-Driven Simulated Annealing (Critical-Path Elmore RC Minimization)
  const timing = {
    id: 'timing',
    name: 'Timing-Driven',
    algo: 'Timing-Driven SA (4× critical-bus Elmore RC weight)',
    ...runSimulatedAnnealing(HACK_BLOCKS, HACK_NETS, { timingDriven: true, iterations: 440, seed: saSeed + 99, gateDelayPs })
  }

  // Attach exact % savings relative to Naive Linear baseline
  const base = linear.metrics
  const plans = { linear, harvard, annealed, timing }
  for (const p of Object.values(plans)) {
    const m = p.metrics
    p.savings = {
      wirePct: ((base.totalWireMm - m.totalWireMm) / base.totalWireMm) * 100,
      areaPct: ((base.areaMm2 - m.areaMm2) / base.areaMm2) * 100,
      viasPct: ((base.totalVias - m.totalVias) / base.totalVias) * 100,
      speedupPct: ((m.maxClockMhz - base.maxClockMhz) / base.maxClockMhz) * 100,
      powerPct: ((base.wireEnergyPj - m.wireEnergyPj) / base.wireEnergyPj) * 100
    }
  }
  return plans
}
