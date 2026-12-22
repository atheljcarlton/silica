import {DieTools} from './DieTools'
import {customPlans,relocate,storageCount} from './architecture'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Play, Pause, StepForward, RotateCcw, Upload, Flame, Activity,
  CheckCircle2, Plus, Minus, LocateFixed, Maximize, Minimize, Move,
  Orbit, Eye, EyeOff, Layers, ArrowRight, Sparkles, Compass, LayoutGrid,
  Shuffle, Cpu, Palette, Search, Zap
} from 'lucide-react'
import { buildFullDie, BUILTIN_PROGRAMS, disassembleHack } from './fullDie'
import { buildAllFloorplans, routeAndEvaluate } from './floorplanner'
import { locateMemoryBit } from './dieHierarchy'
import { createFullDieRenderer } from './fullDieScene'
import { byId, lessons } from './course'
import { IconButton } from './Stage'
import {
  getGlobalPhysicsEnv,
  setGlobalPhysicsEnv,
  subscribePhysicsEnv,
  computeStackPhysics,
  setMicroscopeTarget,
  MATERIALS
} from './sci/physics/materials'

const SPEEDS = [
  { label: '0.1×', cps: 0.15 },
  { label: '0.25×', cps: 0.35 },
  { label: '0.5×', cps: 0.7 },
  { label: '1×', cps: 1.4 },
  { label: '3×', cps: 4.5 },
  { label: '10×', cps: 18 },
  { label: '50×', cps: 90 }
]

const HW_LESSONS = lessons.filter(l => !!l.ins)
const hex16 = v => '0x' + ((v >>> 0) & 0xffff).toString(16).toUpperCase().padStart(4, '0')
const signed16 = v => (v & 0x8000 ? v - 0x10000 : v)

function fitViewForFloorplan(fp) {
  const maxSpan = Math.max(fp.dieW * 0.72, fp.dieH * 1.15)
  const zoom = Math.max(0.06, Math.min(1.15, 76 / Math.max(40, maxSpan)))
  return { rot: 0, tilt: 1.15, zoom, dx: 0, dz: 1.2 }
}

function rotateBlockOnPlan(fp, id, baseMetrics) {
  const b = fp.placed.find(p => p.id === id)
  if (!b) return null
  const cx = 0.5 * (b.x0 + b.x1), cz = 0.5 * (b.z0 + b.z1)
  const nw = b.h, nh = b.w
  const snap4 = v => Math.round(v * 4) / 4
  const nudges = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [3, 0], [-3, 0], [0, 3], [0, -3], [6, 0], [-6, 0], [0, 6], [0, -6]]
  for (const [ox, oz] of nudges) {
    const x0 = snap4(cx - nw / 2 + ox), z0 = snap4(cz - nh / 2 + oz)
    const cand = { ...b, x0, x1: x0 + nw, z0, z1: z0 + nh, w: nw, h: nh, rotated: !b.rotated }
    const hit = fp.placed.some(p => p.id !== id && p.x0 < cand.x1 + 0.25 && p.x1 > cand.x0 - 0.25 && p.z0 < cand.z1 + 0.25 && p.z1 > cand.z0 - 0.25)
    if (!hit) {
      const nextPlaced = fp.placed.map(p => (p.id === id ? cand : p))
      const res = routeAndEvaluate(nextPlaced, fp.blocks, fp.nets, fp.metrics.gateDelayPs, false, false)
      const diff = k => 100 * (1 - res.metrics[k] / Math.max(1e-9, baseMetrics[k]))
      return {
        ...res,
        custom: !!fp.custom,
        id: 'manual',
        name: 'Manual',
        algo: 'Grid placement · 0.25 clearance',
        savings: {
          areaPct: diff('areaMm2'),
          powerPct: diff('wireEnergyPj'),
          wirePct: diff('totalWireMm'),
          speedupPct: ((res.metrics.maxClockMhz - baseMetrics.maxClockMhz) / Math.max(1e-9, baseMetrics.maxClockMhz)) * 100
        }
      }
    }
  }
  return null
}

function collectCpuSearchNodes(root, out = []) {
  if (!root) return out
  out.push({
    label: root.label,
    short: root.shortLabel || root.kind,
    kind: root.kind,
    path: root.path,
    color: root.color,
    depth: root.depth,
    bounds: { x0: root.x0, z0: root.z0, x1: root.x1, z1: root.z1 }
  })
  if (root.depth < 5) {
    for (const ch of root.children || []) collectCpuSearchNodes(ch, out)
  }
  return out
}

export function useFullDie(boards, active) {
  const die = useMemo(() => (active ? buildFullDie(boards) : null), [active, boards])
  const [saSeed, setSaSeed] = useState(1337)
  const [design,setDesign]=useState(null), [storage,setStorage]=useState("register")
  const [manual,setManual]=useState(null),[editing,setEditing]=useState(false)
  const [selectedBlockId, setSelectedBlockId] = useState('CPU')
  const [layers,setLayers]=useState("all"),[lane,setLane]=useState(null),[wireMode,setWireMode]=useState("dim")
  const [showCritPath, setShowCritPath] = useState(false)
  const floorplans = useMemo(() => (
    active ? design ? customPlans(design,storage,saSeed) : buildAllFloorplans(die?.stats()?.delayPs || 185, saSeed) : null
  ), [active, die, saSeed, design,storage])

  const [planId, setPlanId] = useState('harvard')
  const [playing, setPlaying] = useState(true)
  const [speedIdx, setSpeedIdx] = useState(3) // 1×
  const [lens, setLens] = useState('signals') // 'signals' | 'hierarchy' | 'activity' | 'progress'
  const [hierarchyTint, setHierarchyTint] = useState(true)
  const [progId, setProgId] = useState('fibonacci')
  const [progLabel, setProgLabel] = useState(BUILTIN_PROGRAMS.fibonacci.name)
  const [selectedTarget, setSelectedTarget] = useState(null)
  const [waveUi, setWaveUi] = useState(0)
  const [snap, setSnap] = useState(() => die?.stats() || null)
  const [lodInfo, setLodInfo] = useState({
    centerChain: [{ name: 'Computer', mosfets: 92909120, color: '#ae94ff', depth: 0 }],
    legendItems: [],
    telemetry: { totalMosfets: 92909120, visibleTiles: 0, visibleLeafNands: 2856, maxDepth: 1 }
  })
  const [camSeq, setCamSeq] = useState(0)
  const camTargetRef = useRef({ rot: 0, tilt: 1.15, zoom: 0.78, dx: 0, dz: 1.2 })
  const waveRef = useRef(0)
  const scrubbingRef = useRef(false)
  const customWordsRef = useRef(null)

  // Live Bidirectional Quantum Physics Coupling (Material Si/Ge/SiC, Die Temp T, Gate Oxide t_ox)
  const [physEnv, setPhysEnv] = useState(() => getGlobalPhysicsEnv())
  const [thermalFaults, setThermalFaults] = useState(0)
  const [lastFault, setLastFault] = useState('')
  useEffect(() => subscribePhysicsEnv(() => setPhysEnv(getGlobalPhysicsEnv())), [])

  const current=manual||floorplans?.[planId]||floorplans?.annealed
  const count=design?(current?.blocks.reduce((v,b)=>v+b.mosfets,0)||0):storageCount(storage)
  const stackPhys = useMemo(() => computeStackPhysics(physEnv, current?.metrics?.maxClockMhz || 160), [physEnv, current?.metrics?.maxClockMhz])
  const activeFloorplan=useMemo(()=>{
    if(!current)return null
    const scale = Math.max(0.12, stackPhys.clockScale || 1)
    const effGateDelayPs = current.metrics.gateDelayPs / scale
    const effCritDelayPs = effGateDelayPs + current.metrics.wireDelayPs
    const effMaxClockMhz = 1e6 / Math.max(10, effCritDelayPs)
    return {
      ...current,
      metrics: {
        ...current.metrics,
        gateDelayPs: effGateDelayPs,
        criticalDelayPs: effCritDelayPs,
        maxClockMhz: effMaxClockMhz
      },
      storage,layers,wireMode,traceLane:lane,showCritPath,count,title:design?.name||'Hack Computer'
    }
  },[current,layers,wireMode,lane,showCritPath,storage,design,count,stackPhys])
  function configure(desc,type){
    setPlaying(!desc);setDesign(desc);setStorage(type);setSelectedTarget(null)
    setManual(null);setEditing(false);setLane(null);setPlanId(desc?'annealed':'harvard')
  }
  useEffect(()=>{if(floorplans?.[planId])jumpTo(fitViewForFloorplan(floorplans[planId]))},[floorplans])

  // Load active program whenever die is built (preserving custom booted ROM words if present!)
  useEffect(() => {
    if (!die) return
    let cancelled = false
    if (progId === 'custom' && customWordsRef.current) {
      die.loadWords(Array.from(customWordsRef.current))
      die.tick(); die.tick()
      waveRef.current = 0; setWaveUi(0); setSnap(die.stats())
      return
    }
    const preset = BUILTIN_PROGRAMS[progId] || BUILTIN_PROGRAMS.fibonacci
    die.loadAsmProgram(preset.asm).then(() => {
      if (cancelled) return
      die.tick(); die.tick()
      waveRef.current = 0
      setWaveUi(0)
      setSnap(die.stats())
    }).catch(() => { if (!cancelled) setSnap(die.stats()) })
    return () => { cancelled = true }
  }, [die])

  async function selectProgram(id) {
    if (!die || !BUILTIN_PROGRAMS[id]) return
    const p = BUILTIN_PROGRAMS[id]
    customWordsRef.current = null
    setProgId(id); setProgLabel(p.name)
    await die.loadAsmProgram(p.asm)
    die.tick()
    waveRef.current = 0; setWaveUi(0); setSnap(die.stats())
  }

  function loadProgramWords(name, words) {
    const copy = Uint16Array.from(words.slice(0, 32768))
    customWordsRef.current = copy
    setProgId('custom')
    setProgLabel(name)
    setPlaying(true)
    if (die) {
      die.loadWords(Array.from(copy))
      die.tick()
      waveRef.current = 0; setWaveUi(0); setSnap(die.stats())
    }
    return copy.length
  }

  async function loadProgramText(name, text) {
    if (!die) return 0
    const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
    const isBinary = lines.length > 0 && lines.every(s => /^[01]{16}$/.test(s))
    let count = 0
    if (isBinary) {
      const words = lines.map(s => parseInt(s, 2))
      customWordsRef.current = Uint16Array.from(words.slice(0, 32768))
      die.loadWords(words)
      count = words.length
    } else {
      count = await die.loadAsmProgram(text)
      customWordsRef.current = Uint16Array.from(die.rom)
    }
    setProgId('custom')
    setProgLabel(name.replace(/\.(asm|hack)$/i, ''))
    waveRef.current = 0; setWaveUi(0); setSnap(die.stats())
    return count
  }

  function stepOnce() {
    if (!die) return
    setPlaying(false)
    die.tick()
    waveRef.current = 0.02; setWaveUi(0.02); setSnap(die.stats())
  }

  function resetRun() {
    if (!die) return
    setThermalFaults(0)
    setLastFault('')
    const p = BUILTIN_PROGRAMS[progId]
    if (p) {
      die.loadAsmProgram(p.asm).then(() => { waveRef.current = 0; setWaveUi(0); setSnap(die.stats()) })
    } else {
      // Preserve the ENTIRE loaded ROM program (up to full 32K words!)
      const fullCopy = customWordsRef.current ? Array.from(customWordsRef.current) : Array.from(die.rom)
      die.loadWords(fullCopy)
      waveRef.current = 0; setWaveUi(0); setSnap(die.stats())
    }
  }

  function rotateSelectedBlock(blockId) {
    if (!activeFloorplan || !floorplans?.linear) return false
    const next = rotateBlockOnPlan(activeFloorplan, blockId, floorplans.linear.metrics)
    if (!next) return false
    setManual(next)
    setSelectedBlockId(blockId)
    return true
  }

  function scrubWave(val) {
    setPlaying(false)
    scrubbingRef.current = true
    waveRef.current = val
    setWaveUi(val)
  }

  function jumpTo(targetView) {
    camTargetRef.current = { ...targetView }
    setCamSeq(s => s + 1)
  }

  function selectFloorplan(id) {
    setManual(null);setPlanId(id)
    setSelectedTarget(null)
    const nextFp = floorplans?.[id]
    if (nextFp) jumpTo(fitViewForFloorplan(nextFp))
  }

  function rerunSA() {
    const nextSeed = (saSeed * 1664525 + 1013904223) >>> 0
    setManual(null);setSaSeed(nextSeed)
    if (planId !== 'annealed' && planId !== 'timing') setPlanId('annealed')
  }

  function focusBounds(bounds, extraZoom = 1.0) {
    const span = Math.max(0.004, Math.max(bounds.x1 - bounds.x0, bounds.z1 - bounds.z0))
    const zoom = Math.max(0.06, Math.min(18000, (70 / span) * extraZoom))
    jumpTo({
      rot: 0.06,
      tilt: 1.28,
      zoom,
      dx: 0.5 * (bounds.x0 + bounds.x1),
      dz: 0.5 * (bounds.z0 + bounds.z1)
    })
  }

  function focusMemoryBit(domain, addr, bitIdx = 0) {
    if (!activeFloorplan) return
    const loc = locateMemoryBit(activeFloorplan, domain, addr, bitIdx)
    if (!loc) return
    // Zoom right into the Bit cell so its 17 live CMOS NANDs (68 MOSFETs: Mux + DFF) expand!
    const zoom = Math.max(20, Math.min(18000, 115 / Math.max(loc.w, loc.h)))
    jumpTo({ rot: 0.08, tilt: 1.24, zoom, dx: loc.cx, dz: loc.cz })
  }

  function focusCpuCell(idx) {
    if (!die || !die.cells[idx]) return
    const c = die.cells[idx]
    setSelectedTarget({
      kind: 'cpuCell',
      index: idx,
      cell: c,
      bounds: { x0: c.x - c.cw / 2, z0: c.z - c.ch / 2, x1: c.x + c.cw / 2, z1: c.z + c.ch / 2 }
    })
    jumpTo({ rot: 0.14, tilt: 1.02, zoom: 28, dx: c.x, dz: c.z })
  }

  // Keyboard listener: handle viewer shortcuts cleanly WITHOUT leaking F/Space/./+/- /Esc into Hack Keyboard!
  useEffect(() => {
    if (!active || !die) return
    const down = e => {
      if (document.querySelector('.scrim') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const k = e.key
      if (k === 'f' || k === 'F' || k === ' ' || e.code === 'Space' || k === '.' || k === '+' || k === '=' || k === '-' || k === '_' || k === 'Escape') {
        if (k === ' ' || e.code === 'Space') { e.preventDefault(); setPlaying(p => !p) }
        else if (k === '.') { e.preventDefault(); stepOnce() }
        else if (k === 'Escape') { setSelectedTarget(null) }
        return
      }
      const map = { Enter: 128, Backspace: 129, ArrowLeft: 130, ArrowUp: 131, ArrowRight: 132, ArrowDown: 133 }
      const code = map[k] ?? (k.length === 1 ? k.charCodeAt(0) : 0)
      if (code) die.setKey(code)
    }
    const up = () => die.setKey(0)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      die.setKey(0)
    }
  }, [active, die])

  return {
    die,
    floorplans,design,configure,storage,editing,setEditing,setManual,layers,setLayers,wireMode,setWireMode,lane,setLane,
    selectedBlockId, setSelectedBlockId, rotateSelectedBlock,
    showCritPath, setShowCritPath,
    planId:manual?"manual":planId,
    activeFloorplan,
    selectFloorplan,
    rerunSA,
    playing, setPlaying,
    speedIdx, setSpeedIdx,
    speed: SPEEDS[speedIdx],
    lens, setLens,
    hierarchyTint, setHierarchyTint,
    progId, progLabel,
    selectedTarget, setSelectedTarget,
    waveRef, scrubbingRef, waveUi, setWaveUi,
    snap, setSnap,
    lodInfo, setLodInfo,
    camTargetRef, camSeq,
    physEnv, stackPhys, thermalFaults, setThermalFaults, lastFault, setLastFault,
    selectProgram, loadProgramText, loadProgramWords, stepOnce, resetRun, scrubWave,
    jumpTo, focusBounds, focusMemoryBit, focusCpuCell
  }
}

function fmtSaving(pct) {
  if (!Number.isFinite(pct) || Math.abs(pct) < 0.05) return { text: '0.0%', cls: '' }
  return pct > 0
    ? { text: `−${pct.toFixed(1)}%`, cls: 'good' }
    : { text: `+${Math.abs(pct).toFixed(1)}%`, cls: 'bad' }
}

function fmtSpeedup(pct) {
  if (!Number.isFinite(pct) || Math.abs(pct) < 0.05) return { text: '0.0%', cls: '' }
  return pct > 0
    ? { text: `+${pct.toFixed(1)}%`, cls: 'good' }
    : { text: `−${Math.abs(pct).toFixed(1)}%`, cls: 'bad' }
}

export function FullDiePanel({ fd, done, lesson, open, switchMode, notify, onDiveQuantumLab }) {
  const {
    die, floorplans, planId, activeFloorplan, selectFloorplan, rerunSA,
    playing, setPlaying, speedIdx, setSpeedIdx, lens, setLens, hierarchyTint, setHierarchyTint,
    showCritPath, setShowCritPath,
    progId, progLabel, selectedTarget, setSelectedTarget, waveUi, snap, lodInfo,
    physEnv, stackPhys, thermalFaults, setThermalFaults, lastFault,
    selectProgram, loadProgramText, stepOnce, resetRun, scrubWave,
    jumpTo, focusBounds, focusMemoryBit, focusCpuCell
  } = fd
  const [sideTab, setSideTab] = useState('die') // 'die' | 'floorplanner'
  const [jumpQuery, setJumpQuery] = useState('')

  const searchIndex = useMemo(() => {
    if (!activeFloorplan || !die) return []
    const items = []
    for (const b of activeFloorplan.placed) {
      items.push({
        label: b.id,
        short: b.def.label || b.id,
        kind: b.id,
        path: 'Computer/' + b.id,
        color: b.def.color,
        bounds: { x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1 },
        extraZoom: b.id === 'CPU' ? 1.1 : 1.05
      })
    }
    if (!activeFloorplan.custom && die.cpuTree) {
      for (const n of collectCpuSearchNodes(die.cpuTree)) {
        if (n.depth > 1 && n.bounds.x1 > n.bounds.x0) {
          items.push({ ...n, extraZoom: 1.15 })
        }
      }
    }
    return items
  }, [activeFloorplan, die])

  if (!die || !activeFloorplan) return null
  const st = snap || die.stats()
  const builtHw = HW_LESSONS.filter(l => done[l.id]).length
  const returnTab = lesson.type === 'semi' ? 'Lab' : lesson.ins ? 'Circuit' : 'Code'
  const m = activeFloorplan.metrics
  const sav = activeFloorplan.savings

  function runQuickJump(raw) {
    const q = (raw || jumpQuery).trim()
    if (!q) return
    const memMatch = q.match(/^(ram|rom|screen|scr)\s*\[\s*(pc|\d+)\s*\](?::b?(\d+))?$/i)
    if (memMatch) {
      const domKey = memMatch[1].toLowerCase()
      const domain = domKey === 'rom' ? 'ROM32K' : domKey === 'ram' ? 'RAM16K' : 'Screen'
      const addr = memMatch[2].toLowerCase() === 'pc' ? st.pc : Number(memMatch[2])
      const bit = memMatch[3] != null ? Math.max(0, Math.min(15, Number(memMatch[3]))) : 0
      focusMemoryBit(domain, addr, bit)
      setJumpQuery('')
      return
    }
    const qLow = q.toLowerCase()
    const match = searchIndex.find(it =>
      it.short.toLowerCase() === qLow ||
      it.kind.toLowerCase() === qLow ||
      it.label.toLowerCase() === qLow
    ) || searchIndex.find(it =>
      it.label.toLowerCase().includes(qLow) ||
      it.short.toLowerCase().includes(qLow) ||
      it.path.toLowerCase().includes(qLow)
    )
    if (match) {
      focusBounds(match.bounds, match.extraZoom || 1.15)
      setJumpQuery('')
    } else {
      notify(`No die block matched "${q}". Try ALU, PC, Add16, RAM[0], Screen, ROM[PC].`)
    }
  }

  const jumpSuggestions = jumpQuery.trim()
    ? searchIndex.filter(it => {
        const ql = jumpQuery.trim().toLowerCase()
        return it.label.toLowerCase().includes(ql) || it.short.toLowerCase().includes(ql) || it.kind.toLowerCase().includes(ql)
      }).slice(0, 5)
    : []

  // Inspectable cell (either CPU NAND or dynamically expanded Memory/ROM/Screen NAND or 6T SRAM!)
  const inspCell = selectedTarget?.kind === 'cpuCell' ? die.cells[selectedTarget.index]
    : selectedTarget?.kind === 'memNand' ? selectedTarget.cell : null
  const inspTile = selectedTarget?.kind === 'tile' ? selectedTarget.tile : null
  const canOpenChip = inspCell && byId[inspCell.chip]

  function diveIntoMosfet(spec) {
    if (!inspCell || !onDiveQuantumLab) return
    setMicroscopeTarget({
      cellPath: `${inspCell.path}/${spec.id}`,
      regionLabel: `${inspCell.regionLabel} · ${spec.label}`,
      chip: inspCell.chip,
      mosfetType: spec.type,
      mosfetLabel: spec.label,
      valA: spec.vgsLogic,
      valB: spec.otherLogic,
      valOut: spec.vdsLogic,
      vgsV: spec.vgsV,
      vdsV: spec.vdsV,
      vddV: physEnv.vddV,
      arrivalPs: (inspCell.arrival || 0) * die.gateDelayPs,
      timestamp: Date.now()
    })
    onDiveQuantumLab()
  }

  const wireSav = fmtSaving(sav.wirePct)
  const areaSav = fmtSaving(sav.areaPct)
  const powerSav = fmtSaving(sav.powerPct)
  const speedSav = fmtSpeedup(sav.speedupPct)

  return <aside className="lesson glass tree fullDiePanel">
    <div className="eyebrow">Silicon die <span>{fd.design?'LAYOUT STUDY':'LIVE CMOS'}</span></div>
    <h1>{activeFloorplan.title}</h1>
    <div className="treeMeta">
      {activeFloorplan.count.toLocaleString()} MOSFETs · L{lodInfo.telemetry.maxDepth} · {activeFloorplan.terminals.length/2} bus lanes
    </div>
    {die.fallbackChips?.length > 0 && (
      <div className="fallbackBadge" title={'Unfinished chips using reference silicon: ' + die.fallbackChips.join(', ')}>
        Ref silicon fallback: <b>{die.fallbackChips.slice(0, 4).join(', ')}{die.fallbackChips.length > 4 ? ` +${die.fallbackChips.length - 4}` : ''}</b>
      </div>
    )}

    <div className="segGroup" style={{ width: '100%', margin: '8px 0 6px' }}>
      <button className={sideTab === 'die' ? 'cyanBtn on' : ''} style={{ flex: 1, gap: 5 }} disabled={!!fd.design} onClick={() => {fd.setEditing(false);setSideTab('die')}}>
        <Cpu size={13} /> Live Die
      </button>
      <button className={sideTab === 'floorplanner' ? 'violetBtn on' : ''} style={{ flex: 1, gap: 5 }} onClick={() => setSideTab('floorplanner')}>
        <LayoutGrid size={13} /> Floorplanner
      </button>
    </div>

    <DieTools fd={fd} studio={sideTab==='floorplanner'||!!fd.design} notify={notify}/>
    {sideTab === 'floorplanner'||fd.design ? (
      <div className="fpStudio">
        <div className="eyebrow">Compare placements <span>RC ESTIMATES</span></div>
        <p className="fine" style={{ marginTop: 0 }}>
          {fd.design?'Physical architecture study. Macro dimensions and buses come from the description. No ISA execution.':'Running '+progLabel+'. Wire and via totals cover global nets. Timing and energy are estimates.'}
        </p>

        <div className="fpList">
          {Object.values(planId==="manual"?{manual:activeFloorplan,...floorplans}:floorplans).map(fp => (
            <button
              key={fp.id}
              className={'fpCard ' + (planId === fp.id ? 'on' : '')}
              onClick={() => fp.id==="manual"?jumpTo(fitViewForFloorplan(fp)):selectFloorplan(fp.id)}
            >
              <div className="fpCardHead">
                <strong>{fp.name}</strong>
                <code>{fp.metrics.maxClockMhz.toFixed(0)} MHz</code>
              </div>
              <small>{fp.algo}</small>
              <div className="fpCardMetrics">
                <span>Wire: <b>{fp.metrics.totalWireMm.toFixed(1)} mm</b></span>
                <span>Area: <b>{fp.metrics.areaMm2.toFixed(1)} mm²</b></span>
                <span className={fp.savings.wirePct > 1 ? 'good' : fp.savings.wirePct < -1 ? 'bad' : ''}>
                  {fp.id === 'linear' ? 'Baseline' : `${fp.savings.wirePct >= 0 ? '−' : '+'}${Math.abs(fp.savings.wirePct).toFixed(0)}% wire`}
                </span>
              </div>
            </button>
          ))}
        </div>

        <button className="primary" style={{ minHeight: 34, fontSize: 12.5, marginTop: 6 }} onClick={() => { rerunSA(); notify('Updated annealed layouts.') }}>
          <Shuffle size={14} /> Re-Run Simulated Annealing
        </button>

        <div className="eyebrow">Active Savings vs Naive Linear</div>
        <div className="valTable">
          <div className="valRow"><span>Routed Bus Wire</span><code>{m.totalWireMm.toFixed(1)} mm</code><small className={wireSav.cls}>{wireSav.text}</small></div>
          <div className="valRow"><span>Die Area ({m.utilizationPct.toFixed(0)}% util)</span><code>{m.areaMm2.toFixed(1)} mm²</code><small className={areaSav.cls}>{areaSav.text}</small></div>
          <div className="valRow"><span>Global vias</span><code>{m.totalVias}</code><small>{m.critWireMm.toFixed(1)} mm crit</small></div>
          <div className="valRow"><span>Elmore RC + Gate</span><code>{m.criticalDelayPs.toFixed(0)} ps</code><small>wire {m.wireDelayPs.toFixed(0)} ps</small></div>
          <div className="valRow"><span>Max Clock f_max</span><code className="cyan">{m.maxClockMhz.toFixed(0)} MHz</code><small className={speedSav.cls}>{speedSav.text}</small></div>
          <div className="valRow"><span>Bus Dynamic Energy</span><code>{m.wireEnergyPj.toFixed(1)} pJ</code><small className={powerSav.cls}>{powerSav.text}</small></div>
        </div>

        {activeFloorplan.trace && (
          <div className="qPanelCard" style={{ marginTop: 6 }}>
            <div className="qCardHead">
              <strong>SA Cost Convergence ({activeFloorplan.iterations} steps)</strong>
              <code>{activeFloorplan.trace.at(-1).wireMm.toFixed(1)} mm</code>
            </div>
            <svg viewBox="0 0 240 58" className="qSvg">
              {(() => {
                const tr = activeFloorplan.trace
                const maxC = Math.max(...tr.map(p => p.cost))
                const minC = Math.min(...tr.map(p => p.cost))
                const span = Math.max(1e-3, maxC - minC)
                const d = tr.map((pt, i) => {
                  const x = 8 + (i / (tr.length - 1)) * 224
                  const y = 50 - ((pt.cost - minC) / span) * 40
                  return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)
                }).join(' ')
                return <path d={d} fill="none" stroke="#59dfbb" strokeWidth="1.8" />
              })()}
            </svg>
          </div>
        )}
      </div>
    ) : (
      <>
        <div className="scopePanel dieClock">
          <div className="scopeControls">
            <IconButton title={playing ? 'Pause clock' : 'Run live clock'} onClick={() => setPlaying(p => !p)}>
              {playing ? <Pause /> : <Play />}
            </IconButton>
            <IconButton title="Step 1 clock cycle" onClick={stepOnce}><StepForward /></IconButton>
            <IconButton title="Reset program & registers" onClick={resetRun}><RotateCcw /></IconButton>
            <select aria-label="Simulation speed" value={speedIdx} onChange={e => setSpeedIdx(Number(e.target.value))}>
              {SPEEDS.map((s, i) => <option key={s.label} value={i}>{s.label}</option>)}
            </select>
            <code>t={st.cycles}</code>
          </div>
          <label className="waveScrub">
            <span>Wavefront · {Math.round(waveUi * 100)}% <code>{st.toggledCount} gates · {m.criticalDelayPs.toFixed(0)} ps</code></span>
            <input type="range" min={0} max={1} step={0.01} value={waveUi} onChange={e => scrubWave(Number(e.target.value))} />
          </label>
        </div>

        <div className="eyebrow">Visual Lens &amp; Semantic Overlay</div>
        <div className="segGroup lensGroup" role="group" aria-label="Die visual lens">
          <button className={lens === 'signals' ? 'cyanBtn on' : ''} onClick={() => setLens('signals')}><Activity />Signals</button>
          <button className={lens === 'hierarchy' ? 'violetBtn on' : ''} onClick={() => setLens('hierarchy')}><Palette />Hierarchy</button>
          <button className={lens === 'activity' ? 'on' : ''} onClick={() => setLens('activity')}><Flame />Heat</button>
          <button className={lens === 'progress' ? 'on' : ''} onClick={() => setLens('progress')}><Sparkles />Built</button>
        </div>
        <button
          className={'critToggle' + (showCritPath ? ' on' : '')}
          title="Illuminate the exact max-arrival causal gate chain on the current cycle"
          onClick={() => setShowCritPath(v => !v)}
        >
          <Zap size={13} />
          <span>Critical Path Highlighter</span>
          <code>{st.critPathLen || st.maxPass} gates</code>
        </button>
        {lens === 'signals' && (
          <label className="qCheckRow" style={{ marginTop: 4 }}>
            <input type="checkbox" checked={hierarchyTint} onChange={e => setHierarchyTint(e.target.checked)} />
            <span>Overlay component colors (auto-splits on zoom)</span>
          </label>
        )}

        <div className="eyebrow">Running Program <span>{progId === 'custom' ? progLabel : `${m.maxClockMhz.toFixed(0)} MHz`}</span></div>
        <div className="progRow">
          {Object.entries(BUILTIN_PROGRAMS).map(([id, p]) => (
            <button key={id} className={progId === id ? 'on' : ''} title={p.desc} onClick={() => selectProgram(id)}>
              {id === 'fibonacci' ? 'Fibonacci' : id === 'counter' ? 'Counter' : 'Sweep'}
            </button>
          ))}
          <label className="uploadProg" title="Load Hack .asm or .hack program">
            <Upload />
            <input type="file" hidden accept=".asm,.hack,.txt" onChange={async e => {
              const f = e.target.files?.[0]
              if (!f) return
              try {
                const count = await loadProgramText(f.name, await f.text())
                notify(`Loaded ${count} words from ${f.name} onto the silicon die.`)
              } catch (err) {
                notify(err.message || 'Could not assemble that program.')
              }
              e.target.value = ''
            }} />
          </label>
        </div>

        <div className="eyebrow">Interconnect Clarity <span>NO MESHING</span></div>
        <div className="segGroup" role="group" aria-label="Interconnect active/inactive clarity" style={{ width: '100%' }}>
          {[['dim', 'Dim Off'], ['active', 'Active Only'], ['solid', 'All Solid']].map(([k, lbl]) => (
            <button key={k} className={fd.wireMode === k ? 'cyanBtn on' : ''} style={{ flex: 1 }} onClick={() => fd.setWireMode(k)}>{lbl}</button>
          ))}
        </div>

        <div className="eyebrow">Quick Jump &amp; Deep LOD Bookmarks</div>
        <div className="jumpSearchWrap">
          <Search size={13} />
          <input
            type="search"
            aria-label="Quick jump search"
            placeholder="ALU, PC, Add16, RAM[0], Screen, ROM[PC]…"
            value={jumpQuery}
            onChange={e => setJumpQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); runQuickJump() } }}
          />
          {jumpQuery.trim() && <button type="button" onClick={() => runQuickJump()}>Go</button>}
        </div>
        {jumpSuggestions.length > 0 && (
          <div className="jumpSuggest">
            {jumpSuggestions.map(it => (
              <button key={it.path} type="button" onClick={() => { focusBounds(it.bounds, it.extraZoom || 1.15); setJumpQuery('') }}>
                <i style={{ background: it.color }} />
                <span>{it.short}</span>
                <small>{it.label}</small>
              </button>
            ))}
          </div>
        )}
        <div className="zoomChips">
          <button onClick={() => jumpTo(fitViewForFloorplan(activeFloorplan))}>Full die</button>
          <button onClick={() => {
            const box = die.regions?.ALU || die.regions?.ALU_ADD
            if (box) focusBounds(box, 1.05)
          }}>CPU ALU</button>
          <button onClick={() => {
            const box = die.regions?.ALU_ADD
            if (box) focusBounds(box, 1.15)
          }}>ALU Add16</button>
          <button onClick={() => focusMemoryBit('ROM32K', st.pc, 0)}>ROM[PC] → Bit</button>
          <button onClick={() => focusMemoryBit('RAM16K', 0, 0)}>RAM[0] → Bit</button>
          <button onClick={() => {
            const target = die.cells.find(c => c.region === 'ALU_ADD' && c.toggled) || die.cells.find(c => c.region === 'ALU_ADD') || die.cells[0]
            if (target) focusCpuCell(target.index)
          }}>1 CPU Gate</button>
        </div>

        <div className="eyebrow">Live Buses &amp; SRAM <span>{st.writeM ? 'WRITE' : 'READ'}</span></div>
        <div className="busGrid">
          <div><span>PC</span><code>{st.pc}</code></div>
          <div className="busInstr"><span>ROM[PC]</span><code>{hex16(st.instruction)}</code><code className="disasmCode" title="Live Hack ISA disassembly">{st.disasm || disassembleHack(st.instruction)}</code></div>
          <div><span>AddrM</span><code>{st.addrM}</code></div>
          <div><span>OutM</span><code>{signed16(st.outM)}</code></div>
          <div><span>RAM[0]</span><code>{signed16(st.ram0)}</code></div>
          <div><span>RAM[1]</span><code>{signed16(st.ram1)}</code></div>
        </div>

        <div className="divider" />
        <div className="eyebrow">
          Silicon Physics <span style={{ color: stackPhys.status === 'nominal' ? '#5ef5d8' : '#ff6b8a' }}>{m.maxClockMhz.toFixed(0)} MHz</span>
        </div>
        <div className="diePhysCard">
          <div className="segGroup" style={{ width: '100%' }}>
            {['Si', 'Ge', 'SiC'].map(matId => (
              <button
                key={matId}
                className={physEnv.material === matId ? 'cyanBtn on' : ''}
                style={{ flex: 1 }}
                title={MATERIALS[matId].note}
                onClick={() => { setGlobalPhysicsEnv({ material: matId }); setThermalFaults(0) }}
              >
                {matId} ({MATERIALS[matId].eg0Ev.toFixed(1)}eV)
              </button>
            ))}
          </div>
          <label className="waveScrub" style={{ marginTop: 6 }}>
            <span>Die Temp T <code>{physEnv.tempK} K · n_i={stackPhys.niCm3.toExponential(1)}</code></span>
            <input type="range" min={200} max={600} step={10} value={physEnv.tempK} onChange={e => setGlobalPhysicsEnv({ tempK: Number(e.target.value) })} />
          </label>
          <label className="waveScrub">
            <span>Gate Oxide t_ox <code>{physEnv.toxNm.toFixed(1)} nm · NM={stackPhys.noiseMarginV.toFixed(2)}V</code></span>
            <input type="range" min={0.8} max={4.5} step={0.1} value={physEnv.toxNm} onChange={e => setGlobalPhysicsEnv({ toxNm: Number(e.target.value) })} />
          </label>
          <div className="diePhysRow">
            <span>Leak: <b>{stackPhys.staticLeakageMw < 1 ? `${(stackPhys.staticLeakageMw * 1e3).toFixed(0)} µW` : `${stackPhys.staticLeakageMw.toFixed(1)} mW`}</b></span>
            <span style={{ color: thermalFaults > 0 ? '#ff6b8a' : '#8f98b8' }} title={lastFault ? `Last flip: ${lastFault}` : undefined}>
              Bit-Flips: <b>{thermalFaults}</b>{lastFault ? ` (${lastFault})` : ''}
            </span>
          </div>
          {stackPhys.status !== 'nominal' && (
            <div className="diePhysWarn">
              {stackPhys.statusLabel}! Try switching substrate to <b>SiC</b> or cooling T.
            </div>
          )}
        </div>

        <div className="divider" />
        <div className="eyebrow">Silicon Inspector</div>
        {inspCell ? (
          <div className="cellInspector">
            <div className="cellTitle">
              <strong>{inspCell.regionLabel}</strong>
              <small>
                {inspCell.sram
                  ? (inspCell.access ? '6T SRAM Access (2×NMOS)' : '6T SRAM Latch (2×Inv)')
                  : inspCell.kind === 'dff' ? 'DFF NAND' : 'CMOS NAND2'}
              </small>
            </div>
            <div className="cellPath" title={inspCell.path}>{inspCell.path}</div>
            {inspCell.sram ? (
              <div className="cellIO">
                <span>WL=<b>{inspCell.active ? 1 : 0}</b></span>
                <span>Q=<b className={inspCell.valOut ? 'hi' : 'lo'}>{inspCell.valOut}</b></span>
                <span>Q̄=<b>{1 - inspCell.valOut}</b></span>
                <span><b>{inspCell.writing ? 'WRITE' : 'HOLD'}</b></span>
              </div>
            ) : (
              <div className="cellIO">
                <span>A=<b>{inspCell.valA}</b></span>
                <span>B=<b>{inspCell.valB}</b></span>
                <span>OUT=<b className={inspCell.valOut ? 'hi' : 'lo'}>{inspCell.valOut}</b></span>
                {inspCell.arrival != null && <span>Δt=<b>{(inspCell.arrival * die.gateDelayPs).toFixed(1)} ps</b></span>}
              </div>
            )}
            <div className="mosGrid">
              {(inspCell.sram
                ? (inspCell.access
                    ? [
                        { id: 'Access_NMOS_L', label: 'Access L', type: 'NMOS', on: !!inspCell.active, cls: inspCell.active ? 'onN' : 'off', vgsLogic: inspCell.active ? 1 : 0, otherLogic: inspCell.valOut, vdsLogic: inspCell.valOut, vgsV: (inspCell.active ? 1 : 0) * physEnv.vddV, vdsV: inspCell.valOut * physEnv.vddV },
                        { id: 'Access_NMOS_R', label: 'Access R', type: 'NMOS', on: !!inspCell.active, cls: inspCell.active ? 'onN' : 'off', vgsLogic: inspCell.active ? 1 : 0, otherLogic: 1 - inspCell.valOut, vdsLogic: 1 - inspCell.valOut, vgsV: (inspCell.active ? 1 : 0) * physEnv.vddV, vdsV: (1 - inspCell.valOut) * physEnv.vddV }
                      ]
                    : [
                        { id: 'Inv1_PMOS', label: 'Inv1 PMOS', type: 'PMOS', on: inspCell.valA === 0, cls: inspCell.valA === 0 ? 'onP' : 'off', vgsLogic: 1 - inspCell.valA, otherLogic: inspCell.valB, vdsLogic: 1 - inspCell.valOut, vgsV: -(1 - inspCell.valA) * physEnv.vddV, vdsV: -(1 - inspCell.valOut) * physEnv.vddV },
                        { id: 'Inv2_PMOS', label: 'Inv2 PMOS', type: 'PMOS', on: inspCell.valB === 0, cls: inspCell.valB === 0 ? 'onP' : 'off', vgsLogic: 1 - inspCell.valB, otherLogic: inspCell.valA, vdsLogic: inspCell.valOut, vgsV: -(1 - inspCell.valB) * physEnv.vddV, vdsV: -inspCell.valOut * physEnv.vddV },
                        { id: 'Inv1_NMOS', label: 'Inv1 NMOS', type: 'NMOS', on: inspCell.valA === 1, cls: inspCell.valA === 1 ? 'onN' : 'off', vgsLogic: inspCell.valA, otherLogic: inspCell.valB, vdsLogic: inspCell.valOut, vgsV: inspCell.valA * physEnv.vddV, vdsV: inspCell.valOut * physEnv.vddV },
                        { id: 'Inv2_NMOS', label: 'Inv2 NMOS', type: 'NMOS', on: inspCell.valB === 1, cls: inspCell.valB === 1 ? 'onN' : 'off', vgsLogic: inspCell.valB, otherLogic: inspCell.valA, vdsLogic: 1 - inspCell.valOut, vgsV: inspCell.valB * physEnv.vddV, vdsV: (1 - inspCell.valOut) * physEnv.vddV }
                      ])
                : [
                    { id: 'PMOS_A', label: 'PMOS A', type: 'PMOS', on: inspCell.valA === 0, cls: inspCell.valA === 0 ? 'onP' : 'off', vgsLogic: 1 - inspCell.valA, otherLogic: inspCell.valB, vdsLogic: 1 - inspCell.valOut, vgsV: -(1 - inspCell.valA) * physEnv.vddV, vdsV: -(1 - inspCell.valOut) * physEnv.vddV },
                    { id: 'PMOS_B', label: 'PMOS B', type: 'PMOS', on: inspCell.valB === 0, cls: inspCell.valB === 0 ? 'onP' : 'off', vgsLogic: 1 - inspCell.valB, otherLogic: inspCell.valA, vdsLogic: 1 - inspCell.valOut, vgsV: -(1 - inspCell.valB) * physEnv.vddV, vdsV: -(1 - inspCell.valOut) * physEnv.vddV },
                    { id: 'NMOS_A', label: 'NMOS A', type: 'NMOS', on: inspCell.valA === 1, cls: inspCell.valA === 1 ? 'onN' : 'off', vgsLogic: inspCell.valA, otherLogic: inspCell.valB, vdsLogic: inspCell.valOut, vgsV: inspCell.valA * physEnv.vddV, vdsV: inspCell.valOut * physEnv.vddV },
                    { id: 'NMOS_B', label: 'NMOS B', type: 'NMOS', on: inspCell.valB === 1, cls: inspCell.valB === 1 ? 'onN' : 'off', vgsLogic: inspCell.valB, otherLogic: inspCell.valA, vdsLogic: inspCell.valOut, vgsV: inspCell.valB * physEnv.vddV, vdsV: inspCell.valOut * physEnv.vddV }
                  ]
              ).map(mos => (
                <button
                  type="button"
                  key={mos.id}
                  className={mos.cls}
                  title={`Dive inside ${mos.label} (${mos.type}) in Live 2D PDE · V_GS=${mos.vgsV.toFixed(2)}V, V_DS=${mos.vdsV.toFixed(2)}V`}
                  onClick={() => diveIntoMosfet(mos)}
                >
                  <span>{mos.label}</span>
                  <b>{mos.on ? 'ON' : 'OFF'}</b>
                </button>
              ))}
            </div>
            <div className="cellBtns">
              <button className="secondary" onClick={() => focusBounds(selectedTarget.bounds, 0.35)}><Compass />Zoom in</button>
              {canOpenChip && <button className="secondary" onClick={() => open(inspCell.chip)}>Open {inspCell.chip}<ArrowRight /></button>}
              {onDiveQuantumLab && (
                <button
                  className="primary"
                  style={{ gridColumn: '1 / -1', minHeight: 32, fontSize: 12 }}
                  onClick={() => {
                    setMicroscopeTarget({
                      cellPath: inspCell.path,
                      regionLabel: inspCell.regionLabel,
                      chip: inspCell.chip,
                      valA: inspCell.valA,
                      valB: inspCell.valB,
                      valOut: inspCell.valOut,
                      vddV: physEnv.vddV,
                      arrivalPs: (inspCell.arrival || 0) * die.gateDelayPs,
                      timestamp: Date.now()
                    })
                    onDiveQuantumLab()
                  }}
                >
                  <Sparkles size={13} /> Dive Inside Transistor (Live 2D PDE) <ArrowRight size={13} />
                </button>
              )}
            </div>
          </div>
        ) : inspTile ? (
          <div className="cellInspector">
            <div className="cellTitle">
              <strong>{inspTile.label}</strong>
              <small>L{inspTile.depth} · {(inspTile.mosfets || 0).toLocaleString()} MOSFETs</small>
            </div>
            <div className="cellPath" title={inspTile.path}>{inspTile.path}</div>
            <div className="cellIO">
              <span>Domain=<b>{inspTile.domain}</b></span>
              {inspTile.kind === 'Bit' && <span>Stored=<b>{inspTile.bitVal}</b></span>}
              {inspTile.kind === 'Register' && <span>Word=<b>{signed16(inspTile.wordVal)}</b></span>}
              <span>{inspTile.active ? 'ADDRESSED' : 'IDLE'}</span>
            </div>
            <div className="cellBtns">
              <button className="secondary" onClick={() => focusBounds(selectedTarget.bounds, 1.45)}><Compass />Drill inside</button>
              {byId[inspTile.kind] && <button className="secondary" onClick={() => open(inspTile.kind)}>Open {inspTile.kind}<ArrowRight /></button>}
            </div>
          </div>
        ) : (
          <p className="fine">Zoom anywhere (up to 20,000×) to watch ROM32K, RAM16K, Screen, and CPU systematically break down into sub-banks, Registers, Bits, Mux+DFF, and individual 4-MOSFET NANDs. Click any block or transistor to inspect.</p>
        )}
      </>
    )}

    <button className="secondary" onClick={() => switchMode(returnTab)}>Return to {lesson.title}</button>
  </aside>
}

export function FullDieCanvas({ fd, done, settings }) {
  const {
    die, activeFloorplan, playing, speed, lens, hierarchyTint,
    selectedTarget, setSelectedTarget, waveRef, scrubbingRef,
    setWaveUi, setSnap, lodInfo, setLodInfo, camTargetRef, camSeq, focusBounds,
    physEnv, stackPhys, setThermalFaults, setLastFault
  } = fd
  const wrapRef = useRef()
  const glRef = useRef()
  const hudRef = useRef()
  const rendererRef = useRef()

  const viewRef = useRef(activeFloorplan ? fitViewForFloorplan(activeFloorplan) : { rot: 0, tilt: 1.15, zoom: 0.78, dx: 0, dz: 1.2 })
  const goalRef = useRef(null)
  const dragRef = useRef(null)
  const [zoomPct, setZoomPct] = useState(78)
  const [dragMode, setDragMode] = useState('pan')
  const [topDown, setTopDown] = useState(false)
  const [showLabels, setShowLabels] = useState(true)
  const [expanded, setExpanded] = useState(false)

  const stateRef = useRef({custom:fd.design, playing, speed, lens, hierarchyTint, done, selectedTarget, showLabels: settings.labels && showLabels, physEnv, stackPhys })
  stateRef.current = {custom:fd.design, playing, speed, lens, hierarchyTint, done, selectedTarget, showLabels: settings.labels && showLabels, physEnv, stackPhys }

  useEffect(() => {
    if (camSeq > 0) goalRef.current = { ...camTargetRef.current }
  }, [camSeq])

  // Update renderer floorplan cleanly without restarting WebGL context!
  useEffect(() => {
    if (rendererRef.current && activeFloorplan) {
      rendererRef.current.setFloorplan(activeFloorplan)
    }
  }, [activeFloorplan])

  useEffect(() => {
    const onKey = e => {
      if (document.querySelector('.scrim') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if ((e.key === 'f' || e.key === 'F') && activeFloorplan) {
        e.preventDefault()
        goalRef.current = fitViewForFloorplan(activeFloorplan)
        setTopDown(false)
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault()
        goalRef.current = null
        viewRef.current.zoom = Math.max(0.06, Math.min(20000, viewRef.current.zoom * 1.4))
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault()
        goalRef.current = null
        viewRef.current.zoom = Math.max(0.06, Math.min(20000, viewRef.current.zoom / 1.4))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeFloorplan])

  useEffect(() => {
    if (!die || !activeFloorplan || !glRef.current || !hudRef.current) return
    const engine = createFullDieRenderer(glRef.current, hudRef.current, die, activeFloorplan)
    rendererRef.current = engine

    let rafId = 0
    let lastT = performance.now()
    let lastUiT = 0

    const frame = now => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000))
      lastT = now
      const st = stateRef.current

      if (goalRef.current) {
        const v = viewRef.current, g = goalRef.current
        const k = 1 - Math.exp(-dt * 8.5)
        v.rot += (g.rot - v.rot) * k
        v.tilt += (g.tilt - v.tilt) * k
        // Exponential zoom interpolation so flying from 0.06x to 3,000x feels buttery smooth!
        v.zoom = Math.exp(Math.log(Math.max(0.06, v.zoom)) + (Math.log(Math.max(0.06, g.zoom)) - Math.log(Math.max(0.06, v.zoom))) * k)
        v.dx += (g.dx - v.dx) * k
        v.dz += (g.dz - v.dz) * k
        if (
          Math.abs(g.rot - v.rot) < 0.002 &&
          Math.abs(g.tilt - v.tilt) < 0.002 &&
          Math.abs(Math.log(g.zoom / Math.max(0.06, v.zoom))) < 0.008 &&
          Math.abs(g.dx - v.dx) < 0.001 / Math.max(1, v.zoom * 0.02) &&
          Math.abs(g.dz - v.dz) < 0.001 / Math.max(1, v.zoom * 0.02)
        ) {
          Object.assign(v, g)
          goalRef.current = null
        }
      }

      let ticked = false
      if (st.playing && !st.custom) {
        scrubbingRef.current = false
        const stepPhase = dt * st.speed.cps * Math.max(0.25, Math.min(2.2, st.stackPhys?.clockScale || 1))
        let nextPhase = waveRef.current + stepPhase
        if (nextPhase >= 1) {
          const ticks = Math.min(12, Math.floor(nextPhase))
          let faultsThisFrame = 0
          let faultLoc = ''
          for (let i = 0; i < ticks; i++) {
            die.tick()
            if (st.physEnv?.thermalFaultsEnabled && st.stackPhys?.bitFlipProbPerCycle > 0) {
              if (Math.random() < st.stackPhys.bitFlipProbPerCycle) {
                faultLoc = die.injectThermalFlip()
                faultsThisFrame++
              }
            }
          }
          if (faultsThisFrame > 0) {
            setThermalFaults(f => f + faultsThisFrame)
            if (faultLoc) setLastFault(faultLoc)
          }
          nextPhase -= Math.floor(nextPhase)
          ticked = true
        }
        waveRef.current = nextPhase
      } else if (!scrubbingRef.current && waveRef.current > 0 && waveRef.current < 1) {
        waveRef.current = Math.min(1, waveRef.current + dt * 1.15)
      }

      let lod = null
      const rect = wrapRef.current?.getBoundingClientRect()
      if (rect && rect.width > 4 && rect.height > 4) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        lod = engine.render(
          viewRef.current,
          Math.round(rect.width),
          Math.round(rect.height),
          dpr,
          st.lens,
          st.hierarchyTint,
          waveRef.current,
          st.done,
          st.selectedTarget,
          st.showLabels
        )
      }

      if (ticked || now - lastUiT > 110) {
        lastUiT = now
        setWaveUi(waveRef.current)
        setZoomPct(Math.round(viewRef.current.zoom * 100))
        if (ticked) setSnap(die.stats())
        if (lod) {
          setLodInfo({
            centerChain: lod.centerChain,
            legendItems: lod.legendItems,
            telemetry: lod.telemetry
          })
        }
      }
      rafId = requestAnimationFrame(frame)
    }

    rafId = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(rafId)
      engine.dispose()
      rendererRef.current = null
    }
  }, [die])

  function ndcFromEvent(e) {
    const rect = wrapRef.current.getBoundingClientRect()
    return [
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    ]
  }

  function onPointerDown(e) {
    e.currentTarget.setPointerCapture(e.pointerId)
    goalRef.current = null
    const orbit = dragMode === 'orbit' || e.shiftKey || e.button === 2
    let block=null,origin=null
    if(fd.editing&&e.button===0&&!e.shiftKey){
      origin=rendererRef.current?.point(...ndcFromEvent(e))
      if(origin){
        block=activeFloorplan.placed.find(b=>origin.x>=b.x0&&origin.x<=b.x1&&origin.z>=b.z0&&origin.z<=b.z1)
        if(block)fd.setSelectedBlockId(block.id)
      }
    }
    dragRef.current = { block,origin,fp:activeFloorplan,id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, orbit }
  }

  function onPointerMove(e) {
    const d = dragRef.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x, dy = e.clientY - d.y
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) d.moved = true
    d.x = e.clientX; d.y = e.clientY
    const v = viewRef.current
    if(d.block){
      const pt=rendererRef.current?.point(...ndcFromEvent(e))
      if(pt&&d.moved){
        const next=relocate(d.fp,d.block.id,Math.round((pt.x-d.origin.x)*4)/4,Math.round((pt.z-d.origin.z)*4)/4,fd.floorplans.linear.metrics)
        if(next)fd.setManual(next)
      }
      return
    }
    if (d.orbit) {
      v.rot -= dx * 0.0065
      v.tilt = Math.max(0.24, Math.min(1.52, v.tilt + dy * 0.006))
    } else {
      const scale = 0.145 / Math.max(0.06, v.zoom)
      const cos = Math.cos(v.rot), sin = Math.sin(v.rot)
      v.dx = Math.max(-activeFloorplan.dieW, Math.min(activeFloorplan.dieW, v.dx - (dx * cos + dy * sin) * scale))
      v.dz = Math.max(-activeFloorplan.dieH, Math.min(activeFloorplan.dieH, v.dz - (-dx * sin + dy * cos) * scale))
    }
  }

  function onPointerUp(e) {
    const d = dragRef.current
    if (!d || d.id !== e.pointerId) return
    dragRef.current = null
    if (!d.moved && rendererRef.current) {
      const [nx, ny] = ndcFromEvent(e)
      const hit = rendererRef.current.pickTarget(nx, ny)
      setSelectedTarget(hit)
    }
  }

  function onDoubleClick(e) {
    if (!rendererRef.current) return
    const [nx, ny] = ndcFromEvent(e)
    const hit = rendererRef.current.pickTarget(nx, ny)
    if (hit?.bounds) {
      setSelectedTarget(hit)
      focusBounds(hit.bounds, hit.kind === 'tile' ? 1.55 : 0.45)
    }
  }

  const wheelHandlerRef = useRef()
  wheelHandlerRef.current = e => {
    e.preventDefault()
    goalRef.current = null
    const v = viewRef.current
    const oldZoom = v.zoom
    const factor = Math.exp(-e.deltaY * 0.0016)
    const newZoom = Math.max(0.06, Math.min(20000, oldZoom * factor))
    if (rendererRef.current && wrapRef.current && activeFloorplan) {
      const [nx, ny] = ndcFromEvent(e)
      const pt = rendererRef.current.point(nx, ny)
      if (pt) {
        const ratio = oldZoom / newZoom
        const limX = Math.max(80, activeFloorplan.dieW * 1.4)
        const limZ = Math.max(80, activeFloorplan.dieH * 1.4)
        v.dx = Math.max(-limX, Math.min(limX, pt.x - (pt.x - v.dx) * ratio))
        v.dz = Math.max(-limZ, Math.min(limZ, pt.z - (pt.z - v.dz) * ratio))
      }
    }
    v.zoom = newZoom
  }

  useEffect(() => {
    const dom = wrapRef.current
    if (!dom) return
    const fn = e => wheelHandlerRef.current(e)
    dom.addEventListener('wheel', fn, { passive: false })
    return () => dom.removeEventListener('wheel', fn)
  }, [])

  function stepZoom(mult) {
    goalRef.current = null
    viewRef.current.zoom = Math.max(0.06, Math.min(20000, viewRef.current.zoom * mult))
  }

  function toggleTopDown() {
    const next = !topDown
    setTopDown(next)
    const v = viewRef.current
    goalRef.current = { ...v, rot: next ? 0 : 0.12, tilt: next ? 1.52 : 1.08 }
  }

  const zoomLabel = zoomPct >= 10000 ? `${(zoomPct / 100).toFixed(0)}×` : `${zoomPct}%`

  return <div className={'stageWrap fullDieWrap' + (expanded ? ' expanded' : '')}>
    {expanded && <div className="expandedTitle">{activeFloorplan.title} · {activeFloorplan.count.toLocaleString()} MOSFETs</div>}
    <div
      ref={wrapRef}
      className="fullDieScene"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { dragRef.current = null }}
      onDoubleClick={onDoubleClick}
      onContextMenu={e => e.preventDefault()}
    >
      <canvas ref={glRef} />
      <canvas ref={hudRef} className="fullDieHud" />
    </div>

    {/* Bottom-center Adaptive Hierarchical Zoom Breadcrumb + Constituent Color Legend */}
    <div className="dieLegend glass dieLegendCol">
      <div className="hierCrumb">
        {lodInfo.centerChain.map((n, i) => (
          <span
            key={i}
            style={{ cursor: i === 0 || n.bounds ? 'pointer' : 'default' }}
            title={i === 0 ? 'Zoom out to full die' : n.bounds ? `Focus ${n.name}` : undefined}
            onClick={() => {
              if (i === 0 && activeFloorplan) goalRef.current = fitViewForFloorplan(activeFloorplan)
              else if (n.bounds) focusBounds(n.bounds, 1.08)
            }}
          >
            {i > 0 && <em>›</em>}
            <i style={{ background: n.color }} />
            <b>{n.name}</b>
          </span>
        ))}
        <small>L{lodInfo.telemetry.maxDepth} · {zoomLabel}</small>
      </div>
      <div className="dieLegendRow">
        {(lens === 'hierarchy' || (lens === 'signals' && hierarchyTint)) && lodInfo.legendItems.length > 0 ? (
          lodInfo.legendItems.slice(0, 7).map((it, i) => (
            <span key={i}><i style={{ background: it.color }} />{it.label}</span>
          ))
        ) : lens === 'signals' ? (
          <>
            <span><i className="swP" />PMOS ON</span>
            <span><i className="swN" />NMOS ON</span>
            <span><i className="swPoly" />Poly=1</span>
            <span><i className="swWire" />M1–M4 High</span>
            <span><i className="swFlash" />Wavefront</span>
          </>
        ) : lens === 'activity' ? (
          <><span>Idle</span><i className="heatBar" /><span>High Switching Activity</span></>
        ) : (
          <><span><i className="swBuilt" />Built by You</span><span><i className="swRef" />Reference Silicon</span></>
        )}
      </div>
    </div>

    <div className="cameraTools">
      <div className="glass">
        <IconButton title="Zoom in" onClick={() => stepZoom(1.65)}><Plus /></IconButton>
        <div className="pct">{zoomLabel}</div>
        <IconButton title="Zoom out" onClick={() => stepZoom(1 / 1.65)}><Minus /></IconButton>
        <i />
        <IconButton title="Fit entire die (F)" onClick={() => { if (activeFloorplan) goalRef.current = fitViewForFloorplan(activeFloorplan); setTopDown(false) }}><LocateFixed /></IconButton>
      </div>
      <div className="glass">
        <IconButton title={dragMode === 'pan' ? 'Left-drag: Pan (switch to Orbit)' : 'Left-drag: Orbit (switch to Pan)'} active={dragMode === 'orbit'} onClick={() => setDragMode(m => m === 'pan' ? 'orbit' : 'pan')}>
          {dragMode === 'pan' ? <Move /> : <Orbit />}
        </IconButton>
        <IconButton title={topDown ? 'Switch to 3D angled view' : 'Switch to top-down wafer view'} active={topDown} onClick={toggleTopDown}><Layers /></IconButton>
        <IconButton title={showLabels ? 'Hide labels' : 'Show labels'} active={showLabels} onClick={() => setShowLabels(v => !v)}>
          {showLabels ? <Eye /> : <EyeOff />}
        </IconButton>
        <i />
        <IconButton title={expanded ? 'Exit fullscreen' : 'Fullscreen die'} onClick={() => setExpanded(v => !v)}>
          {expanded ? <Minimize /> : <Maximize />}
        </IconButton>
      </div>
    </div>
  </div>
}
