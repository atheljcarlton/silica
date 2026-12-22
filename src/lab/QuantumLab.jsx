import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Atom, Layers, Play, Pause, StepForward, RotateCcw, Download,
  CheckCircle2, XCircle, Eye, EyeOff, Sparkles, Activity, Sliders,
  Plus, Minus, LocateFixed, ShieldCheck, FlaskConical
} from 'lucide-react'
import { buildDiamondLattice, applySubstitutions } from '../physics/lattice'
import { TB_MODELS, IMPURITY_PARAMS, computeBulkBandStructure } from '../physics/tightBinding'
import { solveEquilibriumSCF, fermiDirac } from '../physics/scf'
import { buildValenceProjector, computeObservables, buildVolumeField, FIELD_META } from '../physics/observables'
import { createQuantumDynamics } from '../physics/dynamics'
import { validateMicroscopicState, runFullValidationSuite } from '../physics/validation'
import { createFieldRenderer } from './fieldScene'
import { cssGradientForPalette } from './colormaps'
import { MacroDeviceLab } from './MacroDeviceLab'

const FIELD_ORDER = [
  'diffDensity',
  'holeDensity',
  'electronDensity',
  'eigenstate',
  'conductionDensity',
  'potential',
  'electricField',
  'totalCharge',
  'ldos',
  'orbital',
  'impurityLoc',
  'currentDensity'
]

const SUPERCELL_PRESETS = {
  '16-pbc': { label: '16-atom PBC (2×1×1)', cellType: 'conventional', size: [2, 1, 1], bc: 'PBC' },
  '8-pbc':  { label: '8-atom PBC (1×1×1)', cellType: 'conventional', size: [1, 1, 1], bc: 'PBC' },
  '8-obc':  { label: '8-atom Finite OBC', cellType: 'conventional', size: [1, 1, 1], bc: 'OBC' }
}

const DEFAULT_CAM = { rot: 0.42, tilt: 0.34, zoom: 1.0, dx: 0, dy: 0 }

/**
 * Bulk Silicon E_n(k) Band Structure Plot (L -> Γ -> X -> K -> Γ)
 */
function BulkBandPlot({ bs, muRel }) {
  const w = 310, h = 132, padL = 32, padR = 10, padT = 10, padB = 20
  const eMin = -2.6, eMax = 3.6
  const px = u => padL + u * (w - padL - padR)
  const py = e => h - padB - (Math.max(0, Math.min(1, (e - eMin) / (eMax - eMin)))) * (h - padT - padB)
  const nBands = bs.points[0].bands.length

  return (
    <div className="qPanelCard">
      <div className="qCardHead">
        <strong>Bulk Si E_n(k) · {bs.modelId}</strong>
        <code>E_g = {bs.gapEv.toFixed(3)} eV</code>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="qSvg">
        {/* Bandgap shading */}
        <rect x={padL} y={py(bs.ec)} width={w - padL - padR} height={Math.max(1, py(bs.ev) - py(bs.ec))} fill="#8b6eff18" />
        {/* Symmetry vertical ticks */}
        {bs.ticks.map((tk, i) => (
          <g key={i}>
            <line x1={px(tk.u)} y1={padT} x2={px(tk.u)} y2={h - padB} stroke="#2c2f44" strokeDasharray="2 2" strokeWidth="1" />
            <text x={px(tk.u)} y={h - 6} textAnchor="middle" fill="#9ca0bc" fontSize="9.5" fontFamily="IBM Plex Mono">{tk.label}</text>
          </g>
        ))}
        {/* E=0 reference */}
        <line x1={padL} y1={py(0)} x2={w - padR} y2={py(0)} stroke="#3e4159" strokeWidth="1" />
        <text x={padL - 4} y={py(0) + 3} textAnchor="end" fill="#8b8ea8" fontSize="8.5" fontFamily="IBM Plex Mono">0</text>
        <text x={padL - 4} y={py(bs.ec) + 3} textAnchor="end" fill="#55f5de" fontSize="8.5" fontFamily="IBM Plex Mono">{bs.ec.toFixed(1)}</text>

        {/* Valence & conduction bands */}
        {Array.from({ length: nBands }, (_, bi) => {
          const isVb = bi <= bs.vbIdx
          const isEdge = bi === bs.vbIdx || bi === bs.cbIdx
          const d = bs.points.map((pt, i) => (i ? 'L' : 'M') + px(pt.u).toFixed(1) + ' ' + py(pt.bands[bi]).toFixed(1)).join(' ')
          return (
            <path
              key={bi}
              d={d}
              fill="none"
              stroke={isVb ? '#c580ff' : '#52ffec'}
              strokeWidth={isEdge ? 1.8 : 0.9}
              opacity={isEdge ? 0.95 : 0.42}
            />
          )
        })}

        {/* Chemical potential μ */}
        <line x1={padL} y1={py(muRel)} x2={w - padR} y2={py(muRel)} stroke="#59dfbb" strokeDasharray="4 2" strokeWidth="1.4" />
        <text x={w - padR - 2} y={Math.max(padT + 9, py(muRel) - 3)} textAnchor="end" fill="#59dfbb" fontSize="8.5" fontFamily="IBM Plex Mono">μ = {muRel.toFixed(2)} eV</text>
      </svg>
      <div className="qMassStrip">
        <span>k_min = <b>{bs.kMinX.toFixed(2)} X</b></span>
        <span>m_l* = <b>{bs.effectiveMasses.ml.toFixed(2)}</b></span>
        <span>m_t* = <b>{bs.effectiveMasses.mt.toFixed(2)}</b></span>
        <span>m_hh = <b>{bs.effectiveMasses.mhh.toFixed(2)}</b></span>
      </div>
    </div>
  )
}

/**
 * Interactive Synchronized Supercell Eigenvalue Spectrum + DOS(E) + Atom LDOS(E) + Fermi-Dirac f(E)
 * Clicking ANY eigenstate bar selects that eigenstate and renders |ψ_k(r)|² in 3D!
 */
function SpectrumDosPanel({ obs, sol, selectedAtom, selectedState, onSelectState, tempK }) {
  const w = 310, h = 196, padL = 32, padR = 46, padT = 12, padB = 22
  const eMin = -2.4, eMax = 3.4
  const py = e => h - padB - Math.max(0, Math.min(1, (e - eMin) / (eMax - eMin))) * (h - padT - padB)

  const { dos, energiesRel, muRel, ecRef, impurityWeight, ipr } = obs
  let maxDos = 0.1
  for (let i = 0; i < dos.total.length; i++) if (dos.total[i] > maxDos) maxDos = dos.total[i]
  const pxDos = v => padL + (Math.min(v, maxDos) / maxDos) * (w - padL - padR - 14)

  const dosPath = arr => Array.from(dos.E, (e, i) => (i ? 'L' : 'M') + pxDos(arr[i]).toFixed(1) + ' ' + py(e).toFixed(1)).join(' ')
  const ldosArr = selectedAtom != null ? dos.ldosPerAtom[selectedAtom] : null
  // Scale single-atom LDOS by nAtoms/2 so its local peaks are directly comparable to total DOS
  const nAtoms = sol.lattice.atoms.length
  const ldosScaled = ldosArr ? Float64Array.from(ldosArr, v => v * Math.min(nAtoms * 0.55, 6)) : null

  // Fermi-Dirac f(E; μ, T) curve in right margin
  const fX0 = w - padR + 4, fW = padR - 10
  const fermiPath = Array.from(dos.E, (e, i) => {
    const f = fermiDirac(e, muRel, tempK)
    return (i ? 'L' : 'M') + (fX0 + f * fW).toFixed(1) + ' ' + py(e).toFixed(1)
  }).join(' ')

  const stE = energiesRel[selectedState]
  const stOcc = obs.occupations[selectedState]

  return (
    <div className="qPanelCard">
      <div className="qCardHead">
        <strong>Supercell Spectrum, DOS &amp; LDOS</strong>
        <small>Click any state → 3D |ψ_k|²</small>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="qSvg" style={{ cursor: 'pointer' }}>
        {/* Reference pristine Si bandgap shading */}
        <rect x={padL} y={py(ecRef)} width={w - padL - padR - 10} height={Math.max(1, py(0) - py(ecRef))} fill="#8b6eff16" />

        {/* Energy axis ticks */}
        {[-2, -1, 0, 1, 2, 3].map(ev => (
          <g key={ev}>
            <line x1={padL} y1={py(ev)} x2={w - padR - 10} y2={py(ev)} stroke="#25283a" strokeWidth="1" />
            <text x={padL - 4} y={py(ev) + 3} textAnchor="end" fill="#8b8ea8" fontSize="8.5" fontFamily="IBM Plex Mono">{ev}</text>
          </g>
        ))}

        {/* Total DOS & Occupied DOS fill */}
        <path d={dosPath(dos.total)} fill="none" stroke="#6f759c" strokeWidth="1.2" />
        <path d={dosPath(dos.occupied) + ` L${padL} ${py(dos.E[dos.E.length - 1]).toFixed(1)} L${padL} ${py(dos.E[0]).toFixed(1)} Z`} fill="#8b6eff28" stroke="#a68bff" strokeWidth="1.2" />

        {/* Selected-atom LDOS overlay */}
        {ldosScaled && (
          <path d={dosPath(ldosScaled)} fill="none" stroke="#ffbe55" strokeWidth="1.6" />
        )}

        {/* Clickable discrete eigenvalue lines along left rail */}
        {Array.from(energiesRel, (e, idx) => {
          if (e < eMin || e > eMax) return null
          const y = py(e)
          const isSel = idx === selectedState
          const impW = impurityWeight[idx]
          const isImpState = impW > 0.22
          const col = isSel ? '#64ffe8' : isImpState ? '#ffbd59' : obs.occupations[idx] > 0.5 ? '#b38aff' : '#586182'
          return (
            <g key={idx} onMouseEnter={() => onSelectState(idx)} onClick={() => onSelectState(idx)}>
              <line
                x1={padL}
                y1={y}
                x2={padL + (isSel ? 34 : isImpState ? 24 : 13)}
                y2={y}
                stroke={col}
                strokeWidth={isSel ? 2.6 : isImpState ? 2.0 : 1.1}
              />
              <rect x={padL - 2} y={y - 3} width={38} height={6} fill="transparent" />
            </g>
          )
        })}

        {/* Chemical potential μ line */}
        <line x1={padL} y1={py(muRel)} x2={w - 6} y2={py(muRel)} stroke="#59dfbb" strokeDasharray="3 2" strokeWidth="1.3" />

        {/* Right rail: Fermi-Dirac f(E; μ, T) */}
        <line x1={fX0} y1={padT} x2={fX0} y2={h - padB} stroke="#2f3246" strokeWidth="1" />
        <path d={fermiPath} fill="none" stroke="#59dfbb" strokeWidth="1.5" />
        <text x={fX0 + fW / 2} y={h - 6} textAnchor="middle" fill="#59dfbb" fontSize="8.5" fontFamily="IBM Plex Mono">f(E)</text>
        <text x={padL + 4} y={h - 6} fill="#9ca0bc" fontSize="8.5" fontFamily="IBM Plex Mono">DOS / {selectedAtom != null ? `LDOS(#${selectedAtom})` : 'States'}</text>
      </svg>

      <div className="qStateMeta">
        <span>State <b>#{selectedState}</b></span>
        <span>E = <b>{stE >= 0 ? '+' : ''}{stE.toFixed(3)} eV</b></span>
        <span>f = <b>{stOcc.toFixed(3)}</b></span>
        <span>IPR = <b>{ipr[selectedState].toFixed(3)}</b></span>
        <span>Imp = <b>{(impurityWeight[selectedState] * 100).toFixed(0)}%</b></span>
      </div>
    </div>
  )
}

function AdvancedLab({
  initialScale = 'micro',    // 'micro' | 'macro'
  initialMacroDevice = 'pn', // 'pn' | 'mos'
  initialExperiment = 'pristine', // 'pristine' | 'P' | 'B'
  embedded = false,
  onDiscovery = null,        // optional callback for Chapter 00 lesson milestone tracking
  onDownload = null
}) {
  const [scale, setScale] = useState(initialScale)
  const [modelId, setModelId] = useState('sp3s*')
  const [cellPreset, setCellPreset] = useState('16-pbc')
  const [tempK, setTempK] = useState(300)
  const [enableScf, setEnableScf] = useState(true)
  const [substitutions, setSubstitutions] = useState(() => (
    initialExperiment === 'P' ? { 4: 'P' } : initialExperiment === 'B' ? { 4: 'B' } : {}
  ))

  const [fieldId, setFieldId] = useState(initialExperiment === 'B' ? 'holeDensity' : initialExperiment === 'P' ? 'diffDensity' : 'electronDensity')
  const [orbitalFilter, setOrbitalFilter] = useState('px')
  const [selectedAtom, setSelectedAtom] = useState(4)
  const [selectedState, setSelectedState] = useState(null)

  const [sliceAxis, setSliceAxis] = useState('z')
  const [sliceFrac, setSliceFrac] = useState(0.5)
  const [showSlice, setShowSlice] = useState(true)
  const [showIso, setShowIso] = useState(true)
  const [isoLevel, setIsoLevel] = useState(0.32)
  const [showVectors, setShowVectors] = useState(true)
  const [showLabels, setShowLabels] = useState(true)
  const [showQuasi, setShowQuasi] = useState(false) // OFF by default per spec Section 5!
  const [highRes, setHighRes] = useState(false)

  // Right inspector tab: 'spectrum' | 'holes' | 'provenance'
  const [rightTab, setRightTab] = useState('spectrum')
  const [benchResults, setBenchResults] = useState(null)

  // Quantum Dynamics state
  const [dynMode, setDynMode] = useState('equilibrium') // 'equilibrium' | 'unitary' | 'relaxation'
  const [extEx, setExtEx] = useState(0.02) // V/Å
  const [tauPhFs, setTauPhFs] = useState(20)
  const [dynPlaying, setDynPlaying] = useState(false)
  const [dynSnap, setDynSnap] = useState(null)
  const dynRef = useRef(null)

  // 3D Camera & Renderer refs
  const wrapRef = useRef()
  const glRef = useRef()
  const hudRef = useRef()
  const rendererRef = useRef(null)
  const viewRef = useRef({ ...DEFAULT_CAM })
  const dragRef = useRef(null)

  // Sync if lesson changes
  useEffect(() => { setScale(initialScale) }, [initialScale])

  // 1. Build base diamond-cubic lattice + substituted crystal
  const preset = SUPERCELL_PRESETS[cellPreset]
  const baseLattice = useMemo(() => buildDiamondLattice(preset), [cellPreset])
  const lattice = useMemo(() => applySubstitutions(baseLattice, substitutions), [baseLattice, substitutions])

  // 2. Solve Pristine Si Reference (cached per lattice + model + T) & Build Valence-Band Projector P_v
  const pristineSol = useMemo(() => (
    solveEquilibriumSCF(baseLattice, { modelId, tempK, enableScf: true })
  ), [baseLattice, modelId, tempK])
  const Pv = useMemo(() => buildValenceProjector(pristineSol), [pristineSol])
  const pristineObs = useMemo(() => computeObservables(pristineSol, pristineSol, Pv), [pristineSol, Pv])

  // 3. Solve Current Crystal via Self-Consistent TB + Poisson-Hartree SCF
  const sol = useMemo(() => {
    const hasSub = Object.keys(substitutions).length > 0
    if (!hasSub && enableScf) return pristineSol
    return solveEquilibriumSCF(lattice, {
      modelId,
      tempK,
      enableScf,
      refSiteOcc: pristineSol.nSite
    })
  }, [lattice, substitutions, modelId, tempK, enableScf, pristineSol])

  // 4. Compute ALL Physical Observables (including occupation-derived hole density matrix!)
  const obs = useMemo(() => (
    computeObservables(sol, pristineSol, Pv, { selectedState })
  ), [sol, pristineSol, Pv, selectedState])

  // Reset dynamics engine whenever equilibrium solution changes
  useEffect(() => {
    setDynPlaying(false)
    if (dynMode === 'equilibrium') {
      dynRef.current = null
      setDynSnap(null)
    } else {
      const eng = createQuantumDynamics(sol, Pv, {
        mode: dynMode,
        electricField: [extEx, 0, 0],
        tauPhFs,
        tempK
      })
      dynRef.current = eng
      setDynSnap(eng.snapshot())
    }
  }, [sol, Pv, dynMode])

  useEffect(() => {
    if (dynRef.current && dynMode !== 'equilibrium') {
      dynRef.current.setConfig({ mode: dynMode, electricField: [extEx, 0, 0], tauPhFs, tempK })
    }
  }, [dynMode, extEx, tauPhFs, tempK])

  // Separate simulation step timer from rendering rAF (Section 11)
  useEffect(() => {
    if (!dynPlaying || !dynRef.current) return
    const timer = setInterval(() => {
      if (dynRef.current) setDynSnap(dynRef.current.step(0.25))
    }, 90)
    return () => clearInterval(timer)
  }, [dynPlaying])

  // Merge live dynamical density / holes / currents into active observables when running dynamics
  const activeObs = useMemo(() => {
    if (!dynSnap) return obs
    const diff = Float64Array.from(dynSnap.nSite, (v, i) => v - pristineSol.nSite[i])
    return {
      ...obs,
      electronNumber: dynSnap.nSite,
      diffDensity: diff,
      holeDensity: dynSnap.holeSite,
      conductionDensity: dynSnap.condSite,
      totalHoles: dynSnap.totalHoles,
      totalCondElectrons: dynSnap.totalCondElectrons,
      currents: dynSnap.currents
    }
  }, [obs, dynSnap, pristineSol])

  // 5. Reconstruct 3D Continuous Volumetric Field for active observable
  const volume = useMemo(() => (
    buildVolumeField(fieldId, activeObs, sol, { resolution: highRes ? 28 : 18, orbitalFilter })
  ), [fieldId, activeObs, sol, highRes, orbitalFilter])

  // 6. Bulk Band Structure & Live Validation Residuals
  const bulkBands = useMemo(() => computeBulkBandStructure(modelId, modelId === 'sp3d5s*'), [modelId])
  const liveChecks = useMemo(() => validateMicroscopicState(sol, obs), [sol, obs])

  // Notify embedded Chapter 00 lesson tracker of authentic physics discoveries
  useEffect(() => {
    if (!onDiscovery) return
    const impSpecies = lattice.atoms.filter(a => a.species !== 'Si').map(a => a.species)
    onDiscovery({
      kind: 'micro',
      hasP: impSpecies.includes('P'),
      hasB: impSpecies.includes('B'),
      isPristine: impSpecies.length === 0,
      muRel: obs.muRel,
      muPristine: pristineObs.muRel,
      totalHoles: obs.totalHoles,
      totalCondElectrons: obs.totalCondElectrons,
      tempK,
      fieldId,
      dynMode
    })
  }, [lattice, obs, pristineObs, tempK, fieldId, dynMode, onDiscovery])

  // Initialize & drive pure Layer 3 WebGL Renderer
  useEffect(() => {
    if (scale !== 'micro' || !glRef.current || !hudRef.current) return
    const engine = createFieldRenderer(glRef.current, hudRef.current)
    rendererRef.current = engine
    engine.syncCrystal(lattice, selectedAtom)
    engine.syncField(volume, activeObs, lattice, { sliceAxis, sliceFrac, showSlice, showIso, isoLevel, showVectors, showQuasiparticleOverlay: showQuasi })

    let raf = 0
    const renderLoop = () => {
      const rect = wrapRef.current?.getBoundingClientRect()
      if (rect && rect.width > 4 && rect.height > 4) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        engine.render(viewRef.current, Math.round(rect.width), Math.round(rect.height), dpr, showLabels, selectedAtom)
      }
      raf = requestAnimationFrame(renderLoop)
    }
    raf = requestAnimationFrame(renderLoop)
    return () => {
      cancelAnimationFrame(raf)
      engine.dispose()
      rendererRef.current = null
    }
  }, [scale])

  // Incrementally sync crystal & field tensors to GPU without rebuilding WebGL context
  useEffect(() => {
    rendererRef.current?.syncCrystal(lattice, selectedAtom)
  }, [lattice])

  useEffect(() => {
    rendererRef.current?.updateSelection(selectedAtom)
  }, [selectedAtom])

  useEffect(() => {
    rendererRef.current?.syncField(volume, activeObs, lattice, {
      sliceAxis, sliceFrac, showSlice, showIso, isoLevel, showVectors, showQuasiparticleOverlay: showQuasi
    })
  }, [volume, activeObs, lattice, sliceAxis, sliceFrac, showSlice, showIso, isoLevel, showVectors, showQuasi])

  // Pointer orbit / pan / click-to-pick atom
  function onPointerDown(e) {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, pan: e.shiftKey || e.button === 2 }
  }
  function onPointerMove(e) {
    const d = dragRef.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x, dy = e.clientY - d.y
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) d.moved = true
    d.x = e.clientX; d.y = e.clientY
    const v = viewRef.current
    if (d.pan) {
      v.dx = Math.max(-8, Math.min(8, v.dx - dx * 0.015 / v.zoom))
      v.dy = Math.max(-6, Math.min(6, v.dy + dy * 0.015 / v.zoom))
    } else {
      v.rot -= dx * 0.008
      v.tilt = Math.max(-1.2, Math.min(1.45, v.tilt + dy * 0.007))
    }
  }
  function onPointerUp(e) {
    const d = dragRef.current
    if (!d || d.id !== e.pointerId) return
    dragRef.current = null
    if (!d.moved && rendererRef.current && wrapRef.current) {
      const rect = wrapRef.current.getBoundingClientRect()
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1
      const hit = rendererRef.current.pickAtom(nx, ny)
      if (hit >= 0) setSelectedAtom(hit)
    }
  }
  function onWheel(e) {
    e.preventDefault()
    viewRef.current.zoom = Math.max(0.5, Math.min(3.5, viewRef.current.zoom * Math.exp(-e.deltaY * 0.0014)))
  }

  function applyPresetExp(kind) {
    setSelectedState(null)
    if (kind === 'pristine') {
      setSubstitutions({})
      setFieldId('electronDensity')
    } else if (kind === 'P') {
      setSubstitutions({ 4: 'P' })
      setSelectedAtom(4)
      setFieldId('diffDensity')
    } else if (kind === 'B') {
      setSubstitutions({ 4: 'B' })
      setSelectedAtom(4)
      setFieldId('holeDensity')
    } else if (kind === 'PB') {
      const other = baseLattice.atoms.length > 12 ? 12 : 1
      setSubstitutions({ 4: 'P', [other]: 'B' })
      setSelectedAtom(4)
      setFieldId('potential')
    }
  }

  function setAtomSpecies(atomId, sp) {
    setSelectedState(null)
    setSubstitutions(prev => {
      const next = { ...prev }
      if (sp === 'Si') delete next[atomId]
      else next[atomId] = sp
      return next
    })
  }

  function exportMicroData(fmt) {
    const rows = lattice.atoms.map((at, i) => ({
      id: at.id,
      species: at.species,
      x_A: +at.x.toFixed(4),
      y_A: +at.y.toFixed(4),
      z_A: +at.z.toFixed(4),
      electronNumber: +activeObs.electronNumber[i].toFixed(6),
      diffDensity: +activeObs.diffDensity[i].toFixed(6),
      totalCharge: +activeObs.totalCharge[i].toFixed(6),
      derivedHoleDensity: +activeObs.holeDensity[i].toFixed(6),
      conductionDensity: +activeObs.conductionDensity[i].toFixed(6),
      phiTotal_V: +activeObs.phiTotal[i].toFixed(6)
    }))
    let content, name
    if (fmt === 'csv') {
      const cols = Object.keys(rows[0])
      content = [cols.join(','), ...rows.map(r => cols.map(c => r[c]).join(','))].join('\n')
      name = 'silica_quantum_atoms.csv'
    } else {
      content = JSON.stringify({
        model: TB_MODELS[modelId],
        supercell: preset,
        tempK,
        enableScf,
        muRel_eV: obs.muRel,
        totalHoles: activeObs.totalHoles,
        totalCondElectrons: activeObs.totalCondElectrons,
        validation: liveChecks,
        eigenvalues_rel_eV: Array.from(obs.energiesRel, e => +e.toFixed(6)),
        atoms: rows
      }, null, 2)
      name = 'silica_quantum_scf.json'
    }
    if (onDownload) onDownload(name, content)
    else {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([content], { type: 'text/plain' }))
      a.download = name
      a.click()
    }
  }

  const selAtomObj = selectedAtom != null && lattice.atoms[selectedAtom] ? lattice.atoms[selectedAtom] : lattice.atoms[0]
  const selId = selAtomObj.id
  const activeFieldMeta = FIELD_META[fieldId]
  const modelInfo = TB_MODELS[modelId]
  const allChecksPass = liveChecks.every(c => c.pass)
  const impCountP = lattice.atoms.filter(a => a.species === 'P').length
  const impCountB = lattice.atoms.filter(a => a.species === 'B').length

  return (
    <div className={'qLabRoot' + (embedded ? ' embedded' : '')}>
      {/* Top Multiscale Regime Bar */}
      <div className="qTopBar glass">
        <div className="qScaleTabs">
          <button className={scale === 'micro' ? 'active' : ''} onClick={() => setScale('micro')}>
            <Atom size={15} /> Microscopic · Atomistic TB-SCF
          </button>
          <button className={scale === 'macro' ? 'active' : ''} onClick={() => setScale('macro')}>
            <Layers size={15} /> Macroscopic · Continuum PN &amp; MOS PDE
          </button>
        </div>
        {scale === 'micro' && (
          <div className="qTopStatus">
            <span className="qRegimeBadge">
              {dynMode === 'equilibrium' ? 'Static Equilibrium (TB-SCF)' : dynMode === 'unitary' ? 'Coherent Unitary (Bloch · No Dissipation)' : `Dissipative RTA (τ_ph = ${tauPhFs} fs)`}
            </span>
            <span className="qStatChip">N_e = <b>{sol.totalElectrons}</b></span>
            <span className="qStatChip">μ = <b>{obs.muRel.toFixed(3)} eV</b></span>
            <span className="qStatChip violet">Tr[ρ_h] = <b>{activeObs.totalHoles.toFixed(3)}</b></span>
            <span className="qStatChip cyan">Tr[ρ_c] = <b>{activeObs.totalCondElectrons.toFixed(3)}</b></span>
            <span className={'qStatChip ' + (allChecksPass ? 'good' : 'bad')}>
              {allChecksPass ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
              {sol.solveMs.toFixed(0)} ms
            </span>
          </div>
        )}
      </div>

      {scale === 'macro' ? (
        <MacroDeviceLab
          initialDevice={initialMacroDevice}
          modelId={modelId === 'sp3' ? 'sp3d5s*' : modelId}
          onDeviceMetrics={onDiscovery}
          onDownload={onDownload}
        />
      ) : (
        <div className="qMicroGrid">
          {/* LEFT: Experiment, Hamiltonian, Observable Fields & Dynamics Console */}
          <aside className="qLeftCol glass">
            <div className="eyebrow"><FlaskConical size={13} /> Controlled Doping Experiment</div>
            <div className="qPresetRow">
              <button className={impCountP === 0 && impCountB === 0 ? 'on' : ''} onClick={() => applyPresetExp('pristine')}>Pristine Si</button>
              <button className={impCountP === 1 && impCountB === 0 ? 'amber on' : ''} onClick={() => applyPresetExp('P')}>+ P (Donor)</button>
              <button className={impCountB === 1 && impCountP === 0 ? 'rose on' : ''} onClick={() => applyPresetExp('B')}>+ B (Acceptor)</button>
              <button className={impCountP >= 1 && impCountB >= 1 ? 'on' : ''} onClick={() => applyPresetExp('PB')}>P + B</button>
            </div>

            <div className="eyebrow">Hamiltonian &amp; Boundary Conditions</div>
            <div className="qParamRow">
              <span>TB Model</span>
              <select value={modelId} onChange={e => { setSelectedState(null); setModelId(e.target.value) }}>
                <option value="sp3s*">sp³s* · Vogl (1983) [fast]</option>
                <option value="sp3d5s*">sp³d⁵s* · Boykin (2004)</option>
                <option value="sp3">sp³ · Chadi (1975) [teaching]</option>
              </select>
            </div>
            <div className="qParamRow">
              <span>Supercell</span>
              <select value={cellPreset} onChange={e => { setSubstitutions({}); setSelectedAtom(0); setSelectedState(null); setCellPreset(e.target.value) }}>
                {Object.entries(SUPERCELL_PRESETS).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
              </select>
            </div>
            <div className="qParamRow">
              <span>SCF Electrostatics</span>
              <button className={'qToggle ' + (enableScf ? 'on' : '')} onClick={() => setEnableScf(v => !v)}>
                {enableScf ? 'Coupled (Poisson)' : 'Bare (Non-SCF)'}
              </button>
            </div>
            <label className="qSlider">
              <span>Temperature T <code>{tempK} K</code></span>
              <input type="range" min={50} max={600} step={10} value={tempK} onChange={e => setTempK(Number(e.target.value))} />
            </label>

            <div className="eyebrow">Quantum Observable Field (12)</div>
            <div className="qFieldGrid">
              {FIELD_ORDER.map(fid => (
                <button
                  key={fid}
                  className={fieldId === fid ? 'on' : ''}
                  title={FIELD_META[fid].label}
                  onClick={() => setFieldId(fid)}
                >
                  {FIELD_META[fid].shortLabel}
                </button>
              ))}
            </div>
            {fieldId === 'orbital' && (
              <div className="qParamRow">
                <span>Orbital Channel</span>
                <select value={orbitalFilter} onChange={e => setOrbitalFilter(e.target.value)}>
                  {['s', 'px', 'py', 'pz', 'd', 's*'].map(o => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
            )}

            <div className="eyebrow">3D Slice, Isosurface &amp; Overlays</div>
            <div className="qSliceControls">
              <div className="segGroup">
                {['z', 'y', 'x'].map(ax => (
                  <button key={ax} className={sliceAxis === ax ? 'on' : ''} onClick={() => setSliceAxis(ax)}>{ax.toUpperCase()}</button>
                ))}
              </div>
              <button className={'qMiniBtn ' + (showSlice ? 'on' : '')} onClick={() => setShowSlice(v => !v)}>Slice</button>
              <button className={'qMiniBtn ' + (showIso ? 'on' : '')} onClick={() => setShowIso(v => !v)}>Iso</button>
              <button className={'qMiniBtn ' + (showVectors ? 'on' : '')} onClick={() => setShowVectors(v => !v)}>Vec</button>
              <button className={'qMiniBtn ' + (highRes ? 'on' : '')} onClick={() => setHighRes(v => !v)} title="Toggle higher 3D grid resolution">Hi-Res</button>
            </div>
            <label className="qSlider">
              <span>Slice Plane ({sliceAxis.toUpperCase()}) <code>{Math.round(sliceFrac * 100)}%</code></span>
              <input type="range" min={0} max={1} step={0.02} value={sliceFrac} onChange={e => setSliceFrac(Number(e.target.value))} />
            </label>
            <label className="qSlider">
              <span>Isosurface Threshold <code>{Math.round(isoLevel * 100)}% max</code></span>
              <input type="range" min={0.1} max={0.85} step={0.02} value={isoLevel} onChange={e => setIsoLevel(Number(e.target.value))} />
            </label>
            <label className="qCheckRow">
              <input type="checkbox" checked={showQuasi} onChange={e => setShowQuasi(e.target.checked)} />
              <span>Educational Quasiparticle Overlay (off by default)</span>
            </label>

            <div className="eyebrow"><Activity size={13} /> Electronic Dynamics</div>
            <div className="segGroup" style={{ width: '100%' }}>
              <button className={dynMode === 'equilibrium' ? 'on' : ''} style={{ flex: 1 }} onClick={() => setDynMode('equilibrium')}>Static</button>
              <button className={dynMode === 'unitary' ? 'cyanBtn on' : ''} style={{ flex: 1 }} onClick={() => setDynMode('unitary')}>Unitary</button>
              <button className={dynMode === 'relaxation' ? 'violetBtn on' : ''} style={{ flex: 1 }} onClick={() => setDynMode('relaxation')}>e–ph RTA</button>
            </div>
            {dynMode !== 'equilibrium' && (
              <div className="qDynBox">
                <div className="qDynControls">
                  <button className="qMiniBtn on" onClick={() => setDynPlaying(p => !p)}>
                    {dynPlaying ? <Pause size={13} /> : <Play size={13} />} {dynPlaying ? 'Pause' : 'Evolve'}
                  </button>
                  <button className="qMiniBtn" onClick={() => { setDynPlaying(false); if (dynRef.current) setDynSnap(dynRef.current.step(0.25)) }}>
                    <StepForward size={13} /> +0.25 fs
                  </button>
                  <button className="qMiniBtn" onClick={() => { setDynPlaying(false); if (dynRef.current) setDynSnap(dynRef.current.reset()) }}>
                    <RotateCcw size={13} />
                  </button>
                  <code>t = {(dynSnap?.tFs || 0).toFixed(2)} fs</code>
                </div>
                <label className="qSlider">
                  <span>Applied E_x (Peierls) <code>{extEx.toFixed(3)} V/Å</code></span>
                  <input type="range" min={0} max={0.06} step={0.005} value={extEx} onChange={e => setExtEx(Number(e.target.value))} />
                </label>
                {dynMode === 'relaxation' && (
                  <label className="qSlider">
                    <span>Phonon τ_ph <code>{tauPhFs} fs</code></span>
                    <input type="range" min={5} max={60} step={5} value={tauPhFs} onChange={e => setTauPhFs(Number(e.target.value))} />
                  </label>
                )}
                {dynSnap && (
                  <div className="qDynStats">
                    <span>J_x = <b>{dynSnap.currents.netCurrentUA[0].toFixed(2)} µA</b></span>
                    <span>ΔTr = <b>{dynSnap.traceError.toExponential(1)}</b></span>
                    <span>Cont. = <b>{dynSnap.maxContinuityErr.toExponential(1)}</b></span>
                  </div>
                )}
              </div>
            )}
          </aside>

          {/* CENTER: 3D Volumetric Field Viewport + Calibrated Colorbar + Atom Inspector */}
          <section className="qCenterCol">
            <div
              ref={wrapRef}
              className="qViewport glass"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={() => { dragRef.current = null }}
              onContextMenu={e => e.preventDefault()}
              onWheel={onWheel}
            >
              <canvas ref={glRef} />
              <canvas ref={hudRef} className="qHudCanvas" />

              {/* Top-left Active Field & Units Pill */}
              <div className="qFieldBadge glass">
                <strong>{activeFieldMeta.label}</strong>
                <span>{activeFieldMeta.disclosure}</span>
              </div>

              {/* Top-right Quick Camera Controls */}
              <div className="qCamMini glass">
                <button title="Zoom in" onClick={() => { viewRef.current.zoom = Math.min(3.5, viewRef.current.zoom * 1.25) }}><Plus size={14} /></button>
                <button title="Zoom out" onClick={() => { viewRef.current.zoom = Math.max(0.5, viewRef.current.zoom / 1.25) }}><Minus size={14} /></button>
                <button title="Reset camera" onClick={() => { viewRef.current = { ...DEFAULT_CAM } }}><LocateFixed size={14} /></button>
                <button title="Toggle labels" onClick={() => setShowLabels(v => !v)}>{showLabels ? <Eye size={14} /> : <EyeOff size={14} />}</button>
              </div>

              {/* Bottom-left Numerical Colorbar Legend */}
              <div className="qColorbar glass">
                <div className="qCbHead">
                  <span>{activeFieldMeta.shortLabel}</span>
                  <code>{activeFieldMeta.units}</code>
                </div>
                <div className="qCbBar" style={{ background: cssGradientForPalette(activeFieldMeta.palette) }} />
                <div className="qCbTicks">
                  <code>{activeFieldMeta.signed ? (-volume.absMax).toExponential(1) : volume.minVal.toExponential(1)}</code>
                  <code>{activeFieldMeta.signed ? '0.0' : (0.5 * (volume.minVal + volume.maxVal)).toExponential(1)}</code>
                  <code>{activeFieldMeta.signed ? '+' + volume.absMax.toExponential(1) : volume.maxVal.toExponential(1)}</code>
                </div>
              </div>

              {/* Bottom-right Clicked Atom Live Inspector + Instant Substitution */}
              <div className="qAtomCard glass">
                <div className="qAtomHead">
                  <span>Atom <b>#{selId}</b> · <b>{selAtomObj.species}</b> (Z={selAtomObj.Zval})</span>
                  <div className="qSubBtns">
                    {['Si', 'P', 'B'].map(sp => (
                      <button
                        key={sp}
                        className={selAtomObj.species === sp ? ('on ' + (sp === 'P' ? 'amber' : sp === 'B' ? 'rose' : '')) : ''}
                        onClick={() => setAtomSpecies(selId, sp)}
                      >{sp}</button>
                    ))}
                  </div>
                </div>
                <div className="qAtomMetrics">
                  <div><span>n_i</span><code>{activeObs.electronNumber[selId].toFixed(3)} e⁻</code></div>
                  <div><span>Δn_i</span><code className={activeObs.diffDensity[selId] >= 0 ? 'cyan' : 'rose'}>{activeObs.diffDensity[selId] >= 0 ? '+' : ''}{activeObs.diffDensity[selId].toFixed(3)}</code></div>
                  <div><span>Hole p_i</span><code className="violet">{activeObs.holeDensity[selId].toFixed(3)} h⁺</code></div>
                  <div><span>φ_tot</span><code>{activeObs.phiTotal[selId].toFixed(3)} V</code></div>
                </div>
                <div className="qOrbStrip">
                  {Object.entries(obs.orbitalPop[selId]).filter(([k, v]) => v > 0.001 || k === 's' || k.startsWith('p')).map(([k, v]) => (
                    <span key={k}>{k}:<b>{v.toFixed(2)}</b></span>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* RIGHT: Synchronized Spectrum/Bands, Hole Derivation/Compare, & Provenance/Validation */}
          <aside className="qRightCol glass">
            <div className="segGroup" style={{ width: '100%' }}>
              <button className={rightTab === 'spectrum' ? 'on' : ''} style={{ flex: 1 }} onClick={() => setRightTab('spectrum')}>Spectrum</button>
              <button className={rightTab === 'holes' ? 'violetBtn on' : ''} style={{ flex: 1 }} onClick={() => setRightTab('holes')}>Holes &amp; Δ</button>
              <button className={rightTab === 'provenance' ? 'cyanBtn on' : ''} style={{ flex: 1 }} onClick={() => setRightTab('provenance')}>Validation</button>
            </div>

            {rightTab === 'spectrum' && (
              <div className="qRightBody">
                <BulkBandPlot bs={bulkBands} muRel={obs.muRel} />
                <SpectrumDosPanel
                  obs={obs}
                  sol={sol}
                  selectedAtom={selId}
                  selectedState={obs.stateIdx}
                  onSelectState={idx => { setSelectedState(idx); setFieldId('eigenstate') }}
                  tempK={tempK}
                />
                {obs.bestImpState >= 0 && (
                  <div className="qCallout">
                    <strong>Emergent Impurity State #{obs.bestImpState}</strong>
                    <p>
                      E = <code>{obs.energiesRel[obs.bestImpState].toFixed(3)} eV</code> ·
                      {(obs.impurityWeight[obs.bestImpState] * 100).toFixed(1)}% weight on impurity site ·
                      IPR = <code>{obs.ipr[obs.bestImpState].toFixed(3)}</code> (vs {(1 / lattice.atoms.length).toFixed(3)} uniform).
                    </p>
                    <button className="qMiniBtn on" onClick={() => { setSelectedState(obs.bestImpState); setFieldId('eigenstate') }}>
                      Inspect |ψ_imp(r)|² in 3D
                    </button>
                  </div>
                )}
              </div>
            )}

            {rightTab === 'holes' && (
              <div className="qRightBody">
                <div className="qPanelCard">
                  <div className="qCardHead">
                    <strong>Valence-Hole Derivation (No Hole Particles!)</strong>
                    <code>ρ_h = g_s P_v(I−ρ)P_v</code>
                  </div>
                  <div className="holeSteps">
                    <div className="holeStep">
                      <span>1. Reference Full VB · Tr[g_s P_v]</span>
                      <code>{(4 * lattice.atoms.length).toFixed(2)} e⁻</code>
                    </div>
                    <div className="holeStep">
                      <span>2. Actual VB Occupation · Tr[g_s P_v ρ P_v]</span>
                      <code>{(4 * lattice.atoms.length - activeObs.totalHoles).toFixed(3)} e⁻</code>
                    </div>
                    <div className="holeStep hi">
                      <span>3. Missing VB Occupation → Derived Holes</span>
                      <code className="violet">{activeObs.totalHoles.toFixed(4)} h⁺</code>
                    </div>
                    <div className="holeStep">
                      <span>4. Conduction Subspace · Tr[g_s P_c ρ P_c]</span>
                      <code className="cyan">{activeObs.totalCondElectrons.toFixed(4)} e⁻</code>
                    </div>
                  </div>
                  <div className="holeAtomBars">
                    {lattice.atoms.slice(0, 16).map(at => {
                      const hVal = activeObs.holeDensity[at.id]
                      const pct = Math.min(100, (hVal / Math.max(0.15, ...activeObs.holeDensity)) * 100)
                      return (
                        <button key={at.id} className={'holeBarRow ' + (at.id === selId ? 'sel' : '')} onClick={() => setSelectedAtom(at.id)}>
                          <span>{at.species}#{at.id}</span>
                          <div className="holeTrack"><i style={{ width: `${pct}%` }} /></div>
                          <code>{hVal.toFixed(3)}</code>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="qPanelCard">
                  <div className="qCardHead">
                    <strong>Synchronized Before / After Comparison</strong>
                    <small>Pristine vs Current</small>
                  </div>
                  <div className="valTable">
                    <div className="valRow"><span>Electrons N_e</span><code>{pristineSol.totalElectrons}</code><small>→ {sol.totalElectrons}</small></div>
                    <div className="valRow"><span>Chemical Pot. μ</span><code>{pristineObs.muRel.toFixed(3)} eV</code><small>→ {obs.muRel.toFixed(3)} eV</small></div>
                    <div className="valRow"><span>Derived Holes</span><code>{pristineObs.totalHoles.toFixed(4)}</code><small>→ {activeObs.totalHoles.toFixed(4)}</small></div>
                    <div className="valRow"><span>Cond. Electrons</span><code>{pristineObs.totalCondElectrons.toFixed(4)}</code><small>→ {activeObs.totalCondElectrons.toFixed(4)}</small></div>
                    <div className="valRow"><span>Site #{selId} n_i</span><code>{pristineObs.electronNumber[selId].toFixed(3)}</code><small>→ {activeObs.electronNumber[selId].toFixed(3)}</small></div>
                  </div>
                </div>
              </div>
            )}

            {rightTab === 'provenance' && (
              <div className="qRightBody">
                <div className="qProvBox">
                  <strong>Active Observable Provenance</strong>
                  <div><b>Observable:</b> {activeFieldMeta.label} ({activeFieldMeta.units})</div>
                  <div><b>Equation:</b> <code>{activeFieldMeta.equation}</code></div>
                  <div><b>Method:</b> {activeFieldMeta.method}</div>
                  <div><b>Disclosure:</b> {activeFieldMeta.disclosure}</div>
                </div>
                <div className="qProvBox">
                  <strong>Tight-Binding Model · {modelInfo.name}</strong>
                  <div><b>Citation:</b> {modelInfo.citation}</div>
                  <div><b>Reproduces:</b> {modelInfo.capabilities}</div>
                  <div><b>Limitations:</b> {modelInfo.limitations}</div>
                  {(impCountP > 0 || impCountB > 0) && (
                    <div><b>Impurity Potential:</b> {impCountP > 0 ? IMPURITY_PARAMS.P.provenance : IMPURITY_PARAMS.B.provenance}</div>
                  )}
                </div>

                <div className="qPanelCard">
                  <div className="qCardHead">
                    <strong><ShieldCheck size={14} /> Live Solver Verification</strong>
                    <code>{sol.solveMs.toFixed(1)} ms</code>
                  </div>
                  <div className="valTable">
                    {liveChecks.map(c => (
                      <div className="valRow" key={c.id}>
                        <span>{c.label}</span>
                        <code className={c.pass ? 'good' : 'bad'}>{c.measured}</code>
                        <small>{c.pass ? 'PASS' : 'FAIL'}</small>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="qActionRow">
                  <button className="secondary" onClick={() => setBenchResults(runFullValidationSuite())}>Run Full Benchmarks</button>
                  <button className="secondary" onClick={() => exportMicroData('json')}><Download size={13} /> JSON</button>
                  <button className="secondary" onClick={() => exportMicroData('csv')}><Download size={13} /> CSV</button>
                </div>

                {benchResults && (
                  <div className="qPanelCard">
                    <div className="qCardHead">
                      <strong>Reference Benchmarks</strong>
                      <code>{benchResults.filter(r => r.pass).length}/{benchResults.length} PASS</code>
                    </div>
                    <div className="valTable">
                      {benchResults.map(r => (
                        <div className="valRow" key={r.id}>
                          <span title={r.note}>{r.label}</span>
                          <code className={r.pass ? 'good' : 'bad'}>{r.measured}</code>
                          <small>{r.reference}</small>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}

import {ArrowLeft, ArrowRight, Settings2, SplitSquareHorizontal, Rotate3D, MousePointer2, ChartNoAxesColumn, Camera} from 'lucide-react'
import {exportPublicationFigure} from '../sci/viz/scientificViz'
import './discovery.css'
const crystalSizes={...SUPERCELL_PRESETS,
  '32-pbc':{label:'32 atoms · periodic',cellType:'conventional',size:[2,2,1],bc:'PBC'},
  '64-pbc':{label:'64 atoms · periodic',cellType:'conventional',size:[2,2,2],bc:'PBC'}}
const formats=['Crystal','Surface','Volume','Slice']
const defaultEye={rot:.47,tilt:.28,zoom:1,dx:0,dy:0}
function CrystalPane({lattice,selected,pick,view,change,volume,style,cut,threshold,caption,busy,state,scientificMode,logScale,canvasExportRef}){
  const host=useRef(),gl=useRef(),hud=useRef(),engine=useRef(),drag=useRef(),paint=useRef()
  const [failure,fail]=useState('')
  useEffect(()=>{
    if(canvasExportRef)canvasExportRef.current={gl:gl.current,hud:hud.current}
  })
  useEffect(()=>{
    try{engine.current=createFieldRenderer(gl.current,hud.current)}catch(e){fail(e.message);return}
    const ro=new ResizeObserver(()=>paint.current?.())
    ro.observe(host.current)
    const el=host.current
    function wheel(e){e.preventDefault();change(v=>({...v,zoom:Math.max(.55,Math.min(4,v.zoom*Math.exp(-e.deltaY*.0015)))}))}
    el.addEventListener('wheel',wheel,{passive:false})
    return ()=>{engine.current?.dispose();engine.current=null;ro.disconnect();el.removeEventListener('wheel',wheel)}
  },[])
  useEffect(()=>{engine.current?.syncCrystal(lattice,selected)},[lattice])
  useEffect(()=>{engine.current?.updateSelection(selected)},[selected])
  useEffect(()=>{
    engine.current?.syncField(style==='Crystal'?null:volume,null,lattice,{
      sliceAxis:'z',sliceFrac:cut,showSlice:style==='Slice',showIso:style==='Surface',
      isoLevel:threshold,showVectors:false,raymarch:style==='Volume',
      scientificMode,logScale
    })
  },[volume,style,cut,lattice,threshold,scientificMode,logScale])
  paint.current=()=>{
    if(!engine.current||!host.current)return
    const w=host.current.clientWidth,h=host.current.clientHeight
    if(w<5||h<5)return
    const wide=lattice.atoms.length>8,large=lattice.atoms.length>=32
    const distance=Math.max(large?26:wide?17:13,(wide?24:16)*h/w)
    engine.current.render({...view,distance},w,h,Math.min(2,window.devicePixelRatio),true,selected)
  }
  useEffect(()=>{paint.current()})
  function down(e){drag.current={x:e.clientX,y:e.clientY,view};e.currentTarget.setPointerCapture(e.pointerId)}
  function move(e){
    if(!drag.current)return
    const d=drag.current,x=e.clientX-d.x,y=e.clientY-d.y
    if(Math.hypot(x,y)>4)d.moved=true
    if(!d.moved)return
    change({...d.view,rot:d.view.rot-x*.009,tilt:Math.max(-1.42,Math.min(1.42,d.view.tilt+y*.008))})
  }
  function up(e){
    const d=drag.current;drag.current=null
    if(!d||d.moved)return
    const r=host.current.getBoundingClientRect()
    const id=engine.current?.pickAtom((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height)
    if(id>=0)pick(id)
  }
  return <section ref={host} className="crystalPane" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={()=>drag.current=null}>
    <canvas ref={gl}/><canvas ref={hud}/>
    {caption&&<div className="caption">{caption}</div>}
    {busy&&<span className="computing">Solving crystal…</span>}
    {failure&&<div className="error">{failure}</div>}
    {state!=null&&<span className="stateCaption">ψ{state+1} · orbital probability</span>}
  </section>
}

function Discover({onDiscovery,onDownload,initialExperiment}){
  const [cell,setCell]=useState('16-pbc'),[model,setModel]=useState('sp3s*'),[temp,setTemp]=useState(300)
  const [dopant,setDopant]=useState(initialExperiment==='pristine'?null:initialExperiment),[atom,select]=useState(4),[brush,setBrush]=useState('P')
  const [style,setStyle]=useState('Crystal'),[field,show]=useState('diffDensity'),[cut,section]=useState(.5),[threshold,thresholdAt]=useState(.3)
  const [scientificMode,setScientificMode]=useState(false),[logScale,setLogScale]=useState(false)
  const [view,change]=useState(defaultEye),[pane,reveal]=useState(null),[comparison,compare]=useState(true)
  const [metrics,measure]=useState(),[fields,setFields]=useState({}),[error,report]=useState(''),[pending,setPending]=useState(false)
  const [hover,point]=useState(null),[pinned,pin]=useState(null)
  const state=hover??pinned,worker=useRef(),serial=useRef(0),event=useRef(onDiscovery),exportRef=useRef(null)
  event.current=onDiscovery
  const base=useMemo(()=>buildDiamondLattice(crystalSizes[cell]),[cell])
  const lattice=useMemo(()=>dopant?applySubstitutions(base,{[atom]:dopant}):base,[atom,dopant,base])
  const split=dopant&&comparison&&state==null
  const fmt=state==null?style:'Surface'
  useEffect(()=>{
    const w=new Worker(new URL('./crystal.worker.js',import.meta.url),{type:'module'})
    worker.current=w
    report('');measure(null);setFields({});setPending(true)
    w.onerror=e=>{report(e.message);setPending(false)}
    w.onmessage=({data:d})=>{
      if(d.kind==='error'){report(d.error);setPending(false)}
      if(d.kind==='ready'){
        const m=d.metrics
        measure(m);setPending(false)
        event.current?.({kind:'micro',hasP:dopant==='P',hasB:dopant==='B',isPristine:!dopant,
          muRel:m.mu,muPristine:m.mu0,totalHoles:m.holes,totalCondElectrons:m.electrons,tempK:temp,fieldId:field,dynMode:'equilibrium'})
      }else if(d.id===serial.current){setFields(d);setPending(false)}
    }
    w.postMessage({kind:'solve',preset:crystalSizes[cell],config:{modelId:model,tempK:temp,enableScf:true},atom,substitutions:dopant?{[atom]:dopant}:{}})
    return ()=>{w.terminate();worker.current=null}
  },[cell,model,temp,dopant,atom])
  useEffect(()=>{
    if(!metrics||fmt==='Crystal')return
    const id=++serial.current
    const timer=setTimeout(()=>{
      setPending(true);worker.current?.postMessage({kind:'field',id,field,state,threshold,compare:!!split,res:cell==='64-pbc'?52:44})
    },state!=null?45:20)
    return ()=>{clearTimeout(timer);serial.current++}
  },[metrics,field,state,split,threshold,fmt])
  function swap(id,species){
    select(id);setDopant(species);pin(null);point(null)
    show(species==='B'?'holeDensity':species==='P'?'diffDensity':'electronDensity')
    setStyle(species?'Surface':'Crystal');compare(true)
  }
  const pick=id=>swap(id,brush)
  function choose(s){setBrush(s);swap(atom,s)}
  const activeField=state!=null?'eigenstate':field
  const species=dopant==='P'?'Phosphorus':'Boron'
  const exp=metrics&&dopant?dopant==='P'?metrics.electrons:metrics.holes:null
  const m=metrics
  const mass=m?.energies.length||0
  const [center,focus]=useState()
  const band=Math.min(mass-1,Math.max(0,center??m?.nVb??0))
  const start=Math.max(0,Math.min(mass-9,band-4))
  const configButton=(key,I,t)=><button className={pane===key?'active':''} onClick={()=>{reveal(pane===key?null:key);pin(null);point(null)}}><I/>{t}</button>
  return <div className="discovery">
    <div className="discoverHero">
      <div><div className="eyebrow">{lattice.atoms.length} atoms · Diamond cubic</div>
        <h2>{!dopant?'What changes when one atom is replaced?':species+' at site #'+atom}</h2>
        <p>{!dopant?'Click a silicon atom to replace it with '+(brush==='P'?'phosphorus.':'boron.'):dopant==='P'?'A donor adds one valence electron. Compare the change in electron density.':'An acceptor has one fewer valence electron. Look for missing valence occupation.'}</p></div>
      <div className="discoverOptions">{configButton('energy',ChartNoAxesColumn,'Energy levels')}{configButton('settings',Settings2,'Model')}</div>
    </div>
    <div className="discoverBody">
      <div className="discoverViewport">
        <div className={'crystalGrid'+(split?' split':'')}>
          {split&&<CrystalPane {...{lattice:base,selected:atom,pick,view,change,volume:fields.ref,style:fmt,cut,threshold,caption:'Pristine Si',scientificMode,logScale}}/>}
          <CrystalPane {...{lattice,selected:dopant?atom:null,pick,view,change,volume:fields.vol,style:fmt,cut,threshold,busy:pending,caption:dopant?'Si + '+dopant:'',state,scientificMode,logScale,canvasExportRef:exportRef}}/>
        </div>
        <div className="crystalControls">
          <button onClick={()=>change(defaultEye)} title="Reset camera"><RotateCcw/></button>
          {dopant&&<button title="Compare pristine and doped" className={split?'active':''} onClick={()=>compare(!comparison)}><SplitSquareHorizontal/></button>}
          <button title="Scientific minimal-aesthetic rendering mode" className={scientificMode?'active':''} onClick={()=>setScientificMode(v=>!v)}><Eye/></button>
          <button title="Export publication PNG figure with colorbar" onClick={()=>{
            if(!exportRef.current?.gl)return
            const meta=FIELD_META[activeField]||FIELD_META.electronDensity
            exportPublicationFigure(exportRef.current.gl,exportRef.current.hud,{
              title:dopant?`Si + ${species} (Site #${atom}) · ${meta.shortLabel}`:`Pristine Si · ${meta.shortLabel}`,
              subtitle:`${lattice.atoms.length}-atom Diamond Cubic · ${model} · T = ${temp} K · ${fmt}${logScale?' (log10)':''}`,
              fieldName:meta.shortLabel,units:meta.units||'a.u.',
              minLabel:meta.signed?'-max':'0',maxLabel:'+max',signed:!!meta.signed,
              provenanceLine:`Silica TB-SCF (${model}) · ${scientificMode?'Scientific mode':'Gradient-lit'}`
            },`silica-crystal-${activeField}.png`)
          }}><Camera/></button>
        </div>
        {error&&<p className="error">{error}</p>}
        <div className="crystalDock">
          <button className={!dopant?'on':''} onClick={()=>swap(4,null)}><b>Si</b>Pristine</button>
          <button className={dopant==='P'?'on':''} onClick={()=>choose('P')}><b>P</b>Donor</button>
          <button className={dopant==='B'?'on':''} onClick={()=>choose('B')}><b>B</b>Acceptor</button>
        </div>
      </div>
      {pane&&<aside className="probePanel">
        {pane==='energy'&&<><h3>Energy levels</h3><p>Hover to see each state in the crystal. Click to pin it.</p>
          <div className="spectrumList" onMouseLeave={()=>point(null)}>
            {Array.from({length:Math.min(mass,9)},(_,i)=>start+Math.min(mass,9)-1-i).map(k=><button key={k} className={state===k?'active':''}
              onFocus={()=>point(k)} onBlur={()=>point(null)} onMouseEnter={()=>point(k)} onClick={()=>{pin(k===pinned?null:k);point(null)}}>
              <small>ψ{k+1}</small><i style={{'--occ':100*m.occupations[k]+'%'}}/><code>{m.energies[k].toFixed(3)}</code></button>)}
          </div>
          <input aria-label="Energy window" type="range" min="0" max={Math.max(1,mass-1)} value={band} onChange={e=>focus(+e.target.value)}/>
          <p>Energy in eV relative to the pristine valence edge. Bar length gives occupation.</p>
          <button className="secondary" onClick={()=>{pin(null);point(null);reveal(null)}}>Return to density</button></>}
        {pane==='settings'&&<><h3>Crystal model</h3>
          <label>Cell<select value={cell} onChange={e=>{setCell(e.target.value);select(4);focus(undefined)}}>{Object.entries(crystalSizes).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select></label>
          <label>Orbitals<select value={model} onChange={e=>setModel(e.target.value)}><option value="sp3s*">sp³s* · Vogl</option><option value="sp3d5s*">sp³d⁵s* · Boykin</option><option value="sp3">sp³ · Chadi</option></select></label>
          <label>Temperature · {temp} K<input type="range" min="50" max="600" step="10" value={temp} onChange={e=>setTemp(+e.target.value)}/></label>
          <label style={{display:'flex',gap:6,alignItems:'center'}}><input type="checkbox" checked={logScale} onChange={e=>setLogScale(e.target.checked)}/>Log₁₀ volumetric scaling</label>
          <label style={{display:'flex',gap:6,alignItems:'center'}}><input type="checkbox" checked={scientificMode} onChange={e=>setScientificMode(e.target.checked)}/>Scientific flat rendering mode</label>
          <p>Atomic positions in Å. Tight-binding populations are reconstructed with smooth envelopes. State views use orbital weights and approximate angular shapes.</p>
          {m&&<details><summary>Numerical checks · {m.validation.filter(t=>t.pass).length}/{m.validation.length}</summary>{m.validation.map(t=><p key={t.label} className={t.pass?'good':'bad'}>{t.label}</p>)}
            <p>{m.probe.moments.length} Chebyshev moments · {m.probe.diagonal.length} Lanczos steps for the local s orbital.</p></details>}
          {onDownload&&m&&<button className="secondary" onClick={()=>onDownload('crystal.json',JSON.stringify({cell,model,temp,atom,dopant,...m},null,2))}>Export data <Download/></button>}
          {pending&&<button className="secondary" onClick={()=>{setCell('16-pbc');setModel('sp3s*')}}>Return to 16 atoms</button>}
        </>}
      </aside>}
    </div>
    <div className="discoverFoot">
      <div className="fieldModes">{formats.map(t=><button key={t} className={fmt===t?'on':''} onClick={()=>{pin(null);point(null);setStyle(t);if(!dopant&&field==='diffDensity')show('electronDensity')}}>{t}</button>)}</div>
      {fmt!=='Crystal'&&state==null&&<div className="fieldSetting">
        <select aria-label="Quantity" value={field} onChange={e=>show(e.target.value)}>
          {['diffDensity','holeDensity','conductionDensity','electronDensity','orbital','potential','totalCharge'].map(k=><option value={k} key={k}>{FIELD_META[k].shortLabel}</option>)}
        </select>
        <input aria-label={fmt==='Slice'?'Section depth':'Field threshold'} type="range" value={fmt==='Slice'?cut:threshold} min=".04" max=".95" step=".01" onChange={e=>(fmt==='Slice'?section:thresholdAt)(+e.target.value)}/>
      </div>}
      {m&&<div className="discoverStat">{exp!=null?<><b>{exp.toFixed(3)}</b> {dopant==='P'?'conduction e⁻':'holes'} · Δμ {(m.mu-m.mu0).toFixed(3)} eV</>:<>Egap {m.gap.toFixed(2)} eV · {m.holes.toFixed(3)} holes</>}</div>}
    </div>
  </div>
}
export function QuantumLab(props){
  const [tab,switchTab]=useState(props.initialScale==='macro'?props.initialMacroDevice||'pn':'micro')
  if(tab==='advanced')return <div className="qLabRoot"><button className="discoverBack" onClick={()=>switchTab('micro')}><ArrowLeft/> Guided lab</button><AdvancedLab {...props} initialScale="micro"/></div>
  return <div className={'qLabRoot discoverRoot'+(props.embedded?' embedded':'')}>
    <div className="discoveryTabs">{[['micro','Crystal'],['pn','PN junction'],['mos','MOS capacitor']].map(([k,t])=><button key={k} className={tab===k?'active':''} onClick={()=>switchTab(k)}>{t}</button>)}<button onClick={()=>switchTab('advanced')}><Sliders/> Advanced</button></div>
    {tab==='micro'?<Discover {...props}/>:<MacroDeviceLab guided key={tab} initialDevice={tab} modelId="sp3d5s*" onDeviceMetrics={props.onDiscovery} onDownload={props.onDownload}/>}
  </div>
}
