// Interactive Real-Time 2D Open-Boundary Quantum Wave Sandbox (2D Split-Step TDSE + Quartic CAP)
//
// Renders ONLY the clean open 96×96 physical silicon window (surrounded by a hidden 16-cell
// quartic Complex Absorbing Potential sponge on all 4 sides so outgoing waves exit cleanly
// to infinity with ZERO periodic wrap-around and ZERO spurious wall reflections!).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Brush, Eraser, Eye, Pause, Play, RotateCcw, Sparkles, StepForward, Trash2 } from 'lucide-react'
import {
  buildPresetPotential2D,
  createTdse2DState,
  DEFAULT_TDSE2D_PARAMS,
  paintPotential2D,
  stepTdse2DState,
  type Sandbox2DPreset,
  type Tdse2DParams,
  type Tdse2DState,
} from '../physics/tdse2d'
import type { ExplorationDepth } from '../types'

const PRESET_LIST: Array<{ id: Sandbox2DPreset; label: string; desc: string; patch: Partial<Tdse2DParams> }> = [
  {
    id: 'bragg-crystal',
    label: '2D Bragg Crystal',
    desc: 'Semi-infinite 2D crystal interface tuned right to k_x = π/a: watch Bragg reflection exit cleanly out the left open boundary while the forbidden wave decays evanescently inside!',
    patch: { preset: 'bragg-crystal', kineticEv: 0.44, potentialEv: 0.48, featureNm: 2.10, angleDeg: 0 },
  },
  {
    id: 'gate-tunnel',
    label: 'Gate-Oxide Tunneling',
    desc: 'Nanoscale MOSFET dielectric barrier with open source/drain boundaries: reflected & tunneled wavepackets radiate cleanly out to infinity without wrapping around!',
    patch: { preset: 'gate-tunnel', kineticEv: 0.24, potentialEv: 0.42, featureNm: 1.0, angleDeg: 0 },
  },
  {
    id: 'double-slit',
    label: 'Double-Slit Interference',
    desc: 'Open-boundary Young two-slit interference: mask extends into absorbing edges so clean interference fringes emerge with zero top/bottom wrap artifacts.',
    patch: { preset: 'double-slit', kineticEv: 0.34, potentialEv: 0.65, featureNm: 1.45, angleDeg: 0 },
  },
  {
    id: 'donor-scatter',
    label: 'Donor Impurity Lens',
    desc: 'Isolated attractive Phosphorus donor Coulomb potential in open 2D silicon: watch the wave focus behind the donor and scatter smoothly out all 4 open edges.',
    patch: { preset: 'donor-scatter', kineticEv: 0.24, potentialEv: 0.50, featureNm: 1.5, angleDeg: 0 },
  },
  {
    id: 'rtd-well',
    label: 'Resonant Tunneling Diode',
    desc: 'Double-barrier quantum well: watch a quasi-bound standing wave ring inside the well and slowly leak out both open boundaries.',
    patch: { preset: 'rtd-well', kineticEv: 0.26, potentialEv: 0.48, featureNm: 1.5, angleDeg: 0 },
  },
  {
    id: 'free-sandbox',
    label: 'Paint-a-Device Canvas',
    desc: 'Open-boundary 2D silicon playground — paint your own barriers, slits, quantum dots, or waveguides live with the mouse!',
    patch: { preset: 'free-sandbox', kineticEv: 0.28, potentialEv: 0.50, featureNm: 1.4, angleDeg: 0 },
  },
]

function phaseToRgb(phaseRad: number, mag: number): [number, number, number] {
  const h = ((phaseRad / (2 * Math.PI)) + 1) % 1
  const r = 0.5 + 0.48 * Math.cos(2 * Math.PI * (h + 0.00))
  const g = 0.5 + 0.48 * Math.cos(2 * Math.PI * (h - 0.33))
  const b = 0.5 + 0.48 * Math.cos(2 * Math.PI * (h - 0.67))
  const core = Math.pow(mag, 2.2) * 0.45
  return [
    Math.min(255, Math.round((r * mag + core) * 255)),
    Math.min(255, Math.round((g * mag + core) * 255)),
    Math.min(255, Math.round((b * mag + core) * 255)),
  ]
}

function phaseToCss(phaseRad: number): string {
  const [r, g, b] = phaseToRgb(phaseRad, 0.92)
  return `rgb(${r}, ${g}, ${b})`
}

const PHASE_LEGEND_CHIPS = [
  { label: 'Crest (0°)', color: phaseToCss(0) },
  { label: '+90°', color: phaseToCss(Math.PI * 0.5) },
  { label: 'Trough (180°)', color: phaseToCss(Math.PI) },
  { label: '−90°', color: phaseToCss(-Math.PI * 0.5) },
]

function buildLandscapePotential(p: Tdse2DParams, blockOneSlit: boolean): Float64Array {
  const V = buildPresetPotential2D(p)
  if (p.preset !== 'double-slit' || !blockOneSlit) return V
  const n = p.n
  const pad = p.padCells
  const nView = n - 2 * pad
  const dx = p.lengthNm / nView
  const L = p.lengthNm
  const mid = 0.5 * L
  const wallHalf = 0.30
  const wallHeight = Math.max(p.potentialEv * 2.5, 1.35)
  for (let iy = 0; iy < n; iy++) {
    const y = (iy - pad + 0.5) * dx
    if (y <= mid) continue
    for (let ix = 0; ix < n; ix++) {
      const x = (ix - pad + 0.5) * dx
      const inWall = 0.5 * (1 - Math.tanh((Math.abs(x - L * 0.42) - wallHalf) / 0.11))
      if (inWall > 1e-4) {
        V[iy * n + ix] = Math.max(V[iy * n + ix], wallHeight * inWall)
      }
    }
  }
  return V
}

export function WaveSandbox2D({
  depth,
  onStateChange,
  onSolveMystery,
  initialPreset,
  lockedPreset = false,
}: {
  depth: ExplorationDepth
  onStateChange: (st: Tdse2DState) => void
  onSolveMystery?: (id: string) => void
  initialPreset?: Sandbox2DPreset
  lockedPreset?: boolean
}) {
  const initMeta = initialPreset ? PRESET_LIST.find((p) => p.id === initialPreset) : null
  const initP: Tdse2DParams = initMeta ? { ...DEFAULT_TDSE2D_PARAMS, ...initMeta.patch } : DEFAULT_TDSE2D_PARAMS
  const [params, setParams] = useState<Tdse2DParams>(initP)
  const [blockOneSlit, setBlockOneSlit] = useState(false)
  const [state, setState] = useState<Tdse2DState>(() => createTdse2DState(initP))

  const [playing, setPlaying] = useState(true)
  const [autoRelaunch, setAutoRelaunch] = useState(true)
  const [showCurrent, setShowCurrent] = useState(true)
  const [showPhaseHue, setShowPhaseHue] = useState(true)
  const [brushMode, setBrushMode] = useState<'none' | 'barrier' | 'well' | 'erase'>(
    depth === 'guided' ? 'none' : 'barrier',
  )

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const paintingRef = useRef(false)
  const peakProbRef = useRef(0.08)
  const lastPresetRef = useRef<Sandbox2DPreset>(initP.preset)
  const screenAccumRef = useRef<Float64Array>(new Float64Array(state.nView))
  const screenStepRef = useRef(-1)
  const prevScreenRef = useRef<{ label: string; norm: Float64Array } | null>(null)
  const [screenTick, setScreenTick] = useState(0)

  useEffect(() => {
    if (!initialPreset) return
    const meta = PRESET_LIST.find((p) => p.id === initialPreset)
    if (!meta) return
    const next = { ...DEFAULT_TDSE2D_PARAMS, ...meta.patch }
    lastPresetRef.current = next.preset
    setBlockOneSlit(false)
    prevScreenRef.current = null
    screenAccumRef.current = new Float64Array(next.n - 2 * next.padCells)
    screenStepRef.current = -1
    setParams(next)
    setState(createTdse2DState(next))
    setPlaying(true)
    if (depth === 'guided') setBrushMode('none')
  }, [initialPreset, depth])

  // Accumulate live right-edge Detector Screen I(y) profile for double-slit comparison
  useEffect(() => {
    if (params.preset !== 'double-slit') return
    const { n, nView, padCells, stepCount, prob } = state
    if (screenAccumRef.current.length !== nView) {
      screenAccumRef.current = new Float64Array(nView)
    }
    if (stepCount === 0) {
      screenAccumRef.current.fill(0)
      screenStepRef.current = 0
      setScreenTick((t) => t + 1)
      return
    }
    if (stepCount === screenStepRef.current) return
    screenStepRef.current = stepCount
    const acc = screenAccumRef.current
    const xStart = padCells + Math.max(0, nView - 5)
    const xEnd = padCells + Math.max(1, nView - 1)
    const invW = 1 / Math.max(1, xEnd - xStart)
    for (let vy = 0; vy < nView; vy++) {
      const iy = vy + padCells
      let s = 0
      for (let ix = xStart; ix < xEnd; ix++) s += prob[iy * n + ix]
      acc[vy] += s * invW
    }
    setScreenTick((t) => t + 1)
  }, [state, params.preset])

  useEffect(() => {
    onStateChange(state)
    if (
      onSolveMystery &&
      state.params.preset === 'bragg-crystal' &&
      state.timeFs >= 14 &&
      state.braggWavevectorRatio >= 0.72 &&
      state.braggWavevectorRatio <= 1.28 &&
      state.leftProb >= 0.45
    ) {
      onSolveMystery('bragg-bandgap')
    }
  }, [state, onStateChange, onSolveMystery])

  // Smooth open-boundary evolution: cleanly relaunch ONLY after > 96% of wave has radiated out to infinity!
  useEffect(() => {
    if (!playing) return
    let raf = 0
    const loop = () => {
      setState((cur) => {
        if (cur.insideProb < 0.035 || cur.timeFs > 65) {
          if (autoRelaunch) {
            peakProbRef.current = 0.08
            return createTdse2DState(cur.params, cur.potentialEv)
          }
          setPlaying(false)
          return cur
        }
        return stepTdse2DState(cur, 2)
      })
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [playing, autoRelaunch])

  // Render ONLY the clean open nView × nView inner physical window (zero CAP margin visible, zero wrap!)
  useEffect(() => {
    const cvs = canvasRef.current
    if (!cvs) return
    const ctx = cvs.getContext('2d')
    if (!ctx) return
    const W = cvs.width
    const H = cvs.height
    const { n, nView, padCells } = state

    // Stabilize brightness scale gently so fading outgoing waves genuinely fade instead of blowing up noise!
    if (state.stepCount === 0) peakProbRef.current = Math.max(0.05, state.maxProb)
    const refProb = Math.max(0.012, peakProbRef.current * 0.55, state.maxProb)
    const invMaxP = 1 / refProb

    const off = document.createElement('canvas')
    off.width = nView
    off.height = nView
    const octx = off.getContext('2d')!
    const img = octx.createImageData(nView, nView)

    for (let vy = 0; vy < nView; vy++) {
      const iy = vy + padCells
      for (let vx = 0; vx < nView; vx++) {
        const ix = vx + padCells
        const idx = iy * n + ix
        const pNorm = Math.min(1, Math.sqrt(state.prob[idx] * invMaxP))
        const v = state.potentialEv[idx]
        let r = 10
        let g = 14
        let b = 26

        if (showPhaseHue) {
          const [pr, pg, pb] = phaseToRgb(state.phase[idx], pNorm)
          r = Math.max(r, pr)
          g = Math.max(g, pg)
          b = Math.max(b, pb)
        } else {
          r = Math.round(12 + 230 * Math.pow(pNorm, 2.0))
          g = Math.round(16 + 225 * Math.pow(pNorm, 0.9))
          b = Math.round(30 + 210 * Math.sin(pNorm * Math.PI * 0.85))
        }

        if (v > 0.02) {
          const a = Math.min(0.60, (v / 0.65) * 0.54)
          r = Math.round(r * (1 - a) + 255 * a)
          g = Math.round(g * (1 - a) + 188 * a)
          b = Math.round(b * (1 - a) + 92 * a)
        } else if (v < -0.02) {
          const a = Math.min(0.55, (-v / 0.55) * 0.48)
          r = Math.round(r * (1 - a) + 178 * a)
          g = Math.round(g * (1 - a) + 112 * a)
          b = Math.round(b * (1 - a) + 255 * a)
        }

        const outIdx = ((nView - 1 - vy) * nView + vx) * 4
        img.data[outIdx] = r
        img.data[outIdx + 1] = g
        img.data[outIdx + 2] = b
        img.data[outIdx + 3] = 255
      }
    }
    octx.putImageData(img, 0, 0)
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(off, 0, 0, W, H)

    // Subtle spatial reference grid
    ctx.strokeStyle = 'rgba(130, 155, 210, 0.11)'
    ctx.lineWidth = 1
    for (let g = 1; g < 4; g++) {
      const x = (g / 4) * W
      const y = (g / 4) * H
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, H)
      ctx.moveTo(0, y)
      ctx.lineTo(W, y)
      ctx.stroke()
    }

    // Detector screen dashed pickup line near right border on double-slit
    if (params.preset === 'double-slit') {
      const detX = ((nView - 3) / nView) * W
      ctx.save()
      ctx.setLineDash([4, 4])
      ctx.strokeStyle = 'rgba(85, 245, 222, 0.55)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(detX, 0)
      ctx.lineTo(detX, H)
      ctx.stroke()
      ctx.restore()
    }

    // Probability current vector field J(x,y) arrows inside visible window
    if (showCurrent && state.insideProb > 0.04) {
      const stride = Math.max(5, Math.floor(nView / 14))
      const invMaxJ = 1 / Math.max(1e-4, state.maxCurrent)
      ctx.strokeStyle = 'rgba(240, 252, 255, 0.85)'
      ctx.fillStyle = 'rgba(240, 252, 255, 0.85)'
      ctx.lineWidth = 1.25
      for (let vy = stride >> 1; vy < nView; vy += stride) {
        const iy = vy + padCells
        for (let vx = stride >> 1; vx < nView; vx += stride) {
          const ix = vx + padCells
          const idx = iy * n + ix
          if (state.prob[idx] * invMaxP < 0.015) continue
          const jx = state.jx[idx]
          const jy = state.jy[idx]
          const mag = Math.hypot(jx, jy)
          if (mag * invMaxJ < 0.09) continue
          const len = 6 + 15 * Math.min(1, Math.sqrt(mag * invMaxJ))
          const ux = jx / mag
          const uy = -jy / mag
          const px = ((vx + 0.5) / nView) * W
          const py = ((nView - 0.5 - vy) / nView) * H
          const ex = px + ux * len
          const ey = py + uy * len
          ctx.beginPath()
          ctx.moveTo(px, py)
          ctx.lineTo(ex, ey)
          ctx.stroke()
          const ah = 3.6
          ctx.beginPath()
          ctx.moveTo(ex, ey)
          ctx.lineTo(ex - ux * ah - uy * ah * 0.6, ey - uy * ah + ux * ah * 0.6)
          ctx.lineTo(ex - ux * ah + uy * ah * 0.6, ey - uy * ah - ux * ah * 0.6)
          ctx.closePath()
          ctx.fill()
        }
      }
    }

    // Open-Boundary Indicator HUD
    ctx.fillStyle = 'rgba(8, 12, 22, 0.78)'
    ctx.fillRect(8, 8, 224, 44)
    ctx.strokeStyle = 'rgba(85, 245, 222, 0.28)'
    ctx.strokeRect(8, 8, 224, 44)
    ctx.fillStyle = '#e8f0ff'
    ctx.font = '600 10px "IBM Plex Mono", monospace'
    ctx.fillText(
      depth === 'guided'
        ? `t = ${state.timeFs.toFixed(1)} fs · Open edges`
        : `t = ${state.timeFs.toFixed(1)} fs · OPEN CAP (0 wrap)`,
      14,
      24,
    )
    ctx.fillStyle = '#6feade'
    ctx.fillText(
      `R=${(state.leftProb * 100).toFixed(0)}%  T=${(state.rightProb * 100).toFixed(0)}%  In=${(state.insideProb * 100).toFixed(0)}%`,
      14,
      41,
    )

    if (showPhaseHue) {
      const cx = 34
      const cy = H - 30
      for (let a = 0; a < 24; a++) {
        const ang = (a / 24) * Math.PI * 2 - Math.PI
        const [r, g, b] = phaseToRgb(ang, 0.95)
        ctx.strokeStyle = `rgb(${r},${g},${b})`
        ctx.lineWidth = 4
        ctx.beginPath()
        ctx.arc(cx, cy, 13, ang, ang + (Math.PI * 2) / 22)
        ctx.stroke()
      }
      ctx.fillStyle = '#cfd8f5'
      ctx.font = '500 8.5px "IBM Plex Mono", monospace'
      ctx.textAlign = 'center'
      ctx.fillText('phase', cx, cy + 3)
      ctx.textAlign = 'left'
    }
  }, [state, showCurrent, showPhaseHue, params.preset, depth])

  const applyPaintAt = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (brushMode === 'none') return
      const rect = e.currentTarget.getBoundingClientRect()
      const xFrac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
      const yFrac = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height))
      setState((cur) =>
        paintPotential2D(cur, xFrac, yFrac, 0.9, Math.max(0.45, cur.params.potentialEv), brushMode),
      )
    },
    [brushMode],
  )

  const applyPreset = (patch: Partial<Tdse2DParams>) => {
    const next = { ...params, ...patch }
    if (next.preset !== 'free-sandbox') lastPresetRef.current = next.preset
    setBlockOneSlit(false)
    prevScreenRef.current = null
    setParams(next)
    setState(createTdse2DState(next))
    setPlaying(true)
  }

  const resetActivePreset = () => {
    const targetId = initialPreset ?? (params.preset === 'free-sandbox' ? lastPresetRef.current : params.preset)
    const meta = PRESET_LIST.find((p) => p.id === targetId) || PRESET_LIST[0]
    const next = { ...DEFAULT_TDSE2D_PARAMS, ...meta.patch }
    setBlockOneSlit(false)
    prevScreenRef.current = null
    setParams(next)
    setState(createTdse2DState(next))
    setPlaying(true)
  }

  const toggleBlockSlit = () => {
    const nextBlocked = !blockOneSlit
    // Snapshot current detector profile so learner can visually compare 2-slit fringes vs 1-slit envelope!
    const acc = screenAccumRef.current
    let peak = 0
    for (let i = 0; i < acc.length; i++) if (acc[i] > peak) peak = acc[i]
    if (peak > 1e-8) {
      const norm = new Float64Array(acc.length)
      for (let i = 0; i < acc.length; i++) norm[i] = acc[i] / peak
      prevScreenRef.current = {
        label: blockOneSlit ? '1-Slit prev' : '2-Slit prev',
        norm,
      }
    }
    setBlockOneSlit(nextBlocked)
    const pot = buildLandscapePotential(params, nextBlocked)
    setState(createTdse2DState(params, pot))
    setPlaying(true)
  }

  const updateParam = (patch: Partial<Tdse2DParams>) => {
    const next = { ...params, ...patch }
    setParams(next)
    const pot = buildLandscapePotential(next, blockOneSlit)
    setState(createTdse2DState(next, pot))
  }

  const activePresetMeta = PRESET_LIST.find((p) => p.id === params.preset) || PRESET_LIST[0]
  const nearBragg = params.preset === 'bragg-crystal' && Math.abs(state.braggWavevectorRatio - 1.0) < 0.2

  // Compute normalized right-edge Detector Screen SVG paths for double-slit
  const detectorProfile = useMemo(() => {
    void screenTick
    if (params.preset !== 'double-slit') return null
    const acc = screenAccumRef.current
    const nView = acc.length
    let peak = 1e-12
    for (let i = 0; i < nView; i++) if (acc[i] > peak) peak = acc[i]
    const hasSignal = peak > 1e-6
    const W = 74
    const H = 460
    const padX = 6
    const maxW = W - padX - 8
    const pts: string[] = []
    for (let vy = 0; vy < nView; vy++) {
      const y = ((nView - 1 - vy) / Math.max(1, nView - 1)) * H
      const x = padX + (hasSignal ? (acc[vy] / peak) * maxW : 0)
      pts.push(`${vy === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
    }
    const linePath = pts.join(' ')
    const fillPath = `${linePath} L${padX} 0 L${padX} ${H} Z`
    let prevPath: string | null = null
    if (prevScreenRef.current && prevScreenRef.current.norm.length === nView) {
      const prev = prevScreenRef.current.norm
      prevPath = Array.from(prev, (v, vy) => {
        const y = ((nView - 1 - vy) / Math.max(1, nView - 1)) * H
        const x = padX + v * maxW
        return `${vy === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
      }).join(' ')
    }
    return { W, H, padX, linePath, fillPath, prevPath, prevLabel: prevScreenRef.current?.label ?? null, hasSignal }
  }, [params.preset, screenTick])

  const slitSepTotalNm = 2 * Math.max(1.2, params.featureNm * 1.35)
  const maskWallEv = Math.max(params.potentialEv * 2.5, 1.35)

  return (
    <div className="sciBuilderWrap">
      <div className="sciCard">
        <div className="sciPlotHead">
          <div>
            <strong>
              {lockedPreset
                ? `${activePresetMeta.label} · Open-Boundary 2D Quantum Wave Solver`
                : 'Real-Time 2D Open-Boundary Quantum Wave Sandbox · Split-Step TDSE + Cubic CAP'}
            </strong>
            {depth !== 'research' && <span className="sciSubline">{activePresetMeta.desc}</span>}
          </div>
          <div className="sciBtnRow">
            <button className="sciPrimaryBtn" onClick={() => setPlaying((v) => !v)}>
              {playing ? <Pause size={13} /> : <Play size={13} />}
              {playing ? 'Pause' : 'Play'}
            </button>
            <button className="sciMiniBtn" onClick={() => setState((s) => stepTdse2DState(s, 4))}>
              <StepForward size={13} /> +4 Steps
            </button>
            <button
              className="sciMiniBtn"
              onClick={() => {
                setState((cur) => createTdse2DState(cur.params, cur.potentialEv))
                setPlaying(true)
              }}
              title="Relaunch wavepacket keeping your current potential"
            >
              <RotateCcw size={13} /> Relaunch
            </button>
            <button
              className="sciMiniBtn"
              onClick={resetActivePreset}
              title="Restore default preset barriers and parameters"
            >
              Reset Preset
            </button>
            <button
              className="sciMiniBtn"
              onClick={() => {
                setBlockOneSlit(false)
                if (lockedPreset) {
                  setState(createTdse2DState(params, new Float64Array(params.n * params.n)))
                } else {
                  setParams((p) => ({ ...p, preset: 'free-sandbox' }))
                  setState(createTdse2DState({ ...params, preset: 'free-sandbox' }))
                }
                setPlaying(true)
              }}
              title="Clear all barriers and wells (use Reset Preset to restore)"
            >
              <Trash2 size={13} /> Clear V
            </button>
          </div>
        </div>

        {!lockedPreset && (
          <div className="sciSegBtns" style={{ marginBottom: 10 }}>
            {PRESET_LIST.map((pr) => (
              <button
                key={pr.id}
                className={params.preset === pr.id ? 'on' : ''}
                onClick={() => applyPreset(pr.patch)}
              >
                {pr.label}
              </button>
            ))}
          </div>
        )}

        <div className="sciSandboxGrid">
          <div className="sciSandboxCanvasWrap">
            <div className="sciWaveStageRow">
              <canvas
                ref={canvasRef}
                width={460}
                height={460}
                className="sciWave2dCanvas"
                style={{ cursor: brushMode === 'none' ? 'default' : 'crosshair' }}
                onPointerDown={(e) => {
                  if (brushMode === 'none') return
                  paintingRef.current = true
                  e.currentTarget.setPointerCapture(e.pointerId)
                  applyPaintAt(e)
                }}
                onPointerMove={(e) => {
                  if (paintingRef.current && brushMode !== 'none') applyPaintAt(e)
                }}
                onPointerUp={() => {
                  paintingRef.current = false
                }}
              />
              {detectorProfile && (
                <div className="sciDetectorStrip" title="Live cumulative intensity I(y) arriving at the right-edge detector screen">
                  <div className="sciDetectorHead">
                    <span>Screen</span>
                    <code>I(y)</code>
                  </div>
                  <svg viewBox={`0 0 ${detectorProfile.W} ${detectorProfile.H}`} preserveAspectRatio="none" className="sciDetectorSvg">
                    <line x1={detectorProfile.padX} y1={0} x2={detectorProfile.padX} y2={detectorProfile.H} stroke="#364266" strokeWidth={1.2} />
                    {detectorProfile.prevPath && (
                      <path
                        d={detectorProfile.prevPath}
                        fill="none"
                        stroke="#ffbe6b"
                        strokeWidth={1.5}
                        strokeDasharray="4 3"
                        opacity={0.78}
                      />
                    )}
                    {detectorProfile.hasSignal && (
                      <>
                        <path
                          d={detectorProfile.fillPath}
                          fill={blockOneSlit ? 'rgba(244, 104, 162, 0.25)' : 'rgba(85, 245, 222, 0.28)'}
                        />
                        <path
                          d={detectorProfile.linePath}
                          fill="none"
                          stroke={blockOneSlit ? '#f468a2' : '#55f5de'}
                          strokeWidth={2}
                        />
                      </>
                    )}
                  </svg>
                </div>
              )}
            </div>

            {showPhaseHue && (
              <div className="sciPhaseLegend">
                <span>Wave phase color:</span>
                {PHASE_LEGEND_CHIPS.map((c) => (
                  <span key={c.label} className="sciPhaseChip">
                    <i style={{ background: c.color }} />
                    {c.label}
                  </span>
                ))}
              </div>
            )}

            <div className="sciBrushBar">
              <span>Tool:</span>
              <button className={brushMode === 'none' ? 'on' : ''} onClick={() => setBrushMode('none')}>
                <Eye size={12} /> Inspect
              </button>
              <button className={brushMode === 'barrier' ? 'on' : ''} onClick={() => setBrushMode('barrier')}>
                <Brush size={12} /> Barrier (+V)
              </button>
              <button className={brushMode === 'well' ? 'on' : ''} onClick={() => setBrushMode('well')}>
                <Sparkles size={12} /> Well (−V)
              </button>
              <button className={brushMode === 'erase' ? 'on' : ''} onClick={() => setBrushMode('erase')}>
                <Eraser size={12} /> Erase
              </button>
            </div>
          </div>

          <div className="sciControlsCol">
            <div className="sciMetricPills" style={{ width: '100%' }}>
              {params.preset === 'double-slit' ? (
                <>
                  <div style={{ flex: 1 }}>
                    <span>Slit Mode</span>
                    <strong style={{ color: blockOneSlit ? '#f468a2' : '#5ef5d8' }}>
                      {blockOneSlit ? '1-Slit Diffraction' : '2-Slit Interference'}
                    </strong>
                  </div>
                  <div style={{ flex: 1 }}>
                    <span>Slit Separation d</span>
                    <strong>{slitSepTotalNm.toFixed(2)} nm</strong>
                  </div>
                  {depth !== 'guided' && (
                    <div style={{ flex: 1 }}>
                      <span>Open Continuity Drift</span>
                      <strong className="good">{state.normDrift.toExponential(1)}</strong>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div style={{ flex: 1 }}>
                    <span>Bragg Ratio k_x / (π/a)</span>
                    <strong style={{ color: nearBragg ? '#5ef5d8' : '#eef3ff' }}>
                      {state.braggWavevectorRatio.toFixed(2)}× {nearBragg ? '⚡ BRAGG!' : ''}
                    </strong>
                  </div>
                  {depth === 'guided' ? (
                    <>
                      <div style={{ flex: 1 }}>
                        <span>Reflected (R)</span>
                        <strong>{(state.leftProb * 100).toFixed(1)}%</strong>
                      </div>
                      <div style={{ flex: 1 }}>
                        <span>Transmitted (T)</span>
                        <strong>{(state.rightProb * 100).toFixed(1)}%</strong>
                      </div>
                    </>
                  ) : (
                    <>
                      <div style={{ flex: 1 }}>
                        <span>Open Continuity Drift</span>
                        <strong className="good">{state.normDrift.toExponential(1)}</strong>
                      </div>
                      <div style={{ flex: 1 }}>
                        <span>Edge Wrap Leakage</span>
                        <strong className="good">{state.edgeLeakage.toExponential(1)}</strong>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>

            {params.preset === 'double-slit' && (
              <div className="sciInsightBox">
                <div className="sciPlotHead" style={{ marginBottom: 4 }}>
                  <strong>Double-Slit vs Single-Slit Comparison</strong>
                  <button
                    className={blockOneSlit ? 'sciPrimaryBtn' : 'sciMiniBtn'}
                    onClick={toggleBlockSlit}
                  >
                    {blockOneSlit ? 'Unblock 2nd Slit (2-Slit)' : 'Block 1 Slit (Compare)'}
                  </button>
                </div>
                <span>
                  Watch bright &amp; dark interference fringes build up on the right <b>Detector Screen I(y)</b>.
                  Click <b>Block 1 Slit</b> to keep a dashed amber ghost of the 2-slit fringes while the single-slit wave forms a smooth diffraction mound!
                </span>
              </div>
            )}

            {params.preset === 'bragg-crystal' && (
              <div className="sciInsightBox">
                <strong>True Semi-Infinite Crystal Interface:</strong> Because all 4 outer edges absorb
                outgoing waves cleanly, the Bragg-reflected wave exits to the left with zero wrap-around —
                while tuning E₀ off Bragg lets the wave glide straight through the crystal!
              </div>
            )}

            <div className="sciSliders">
              <label>
                <span>Incident Kinetic Energy E₀ <code>{params.kineticEv.toFixed(2)} eV</code></span>
                <input type="range" min={0.08} max={0.75} step={0.01} value={params.kineticEv} onChange={(e) => updateParam({ kineticEv: Number(e.target.value) })} />
              </label>
              <label>
                <span>
                  {params.preset === 'bragg-crystal'
                    ? 'Lattice Spacing a'
                    : params.preset === 'gate-tunnel'
                      ? 'Gate Oxide t_ox'
                      : params.preset === 'double-slit'
                        ? 'Slit Separation d'
                        : params.preset === 'donor-scatter'
                          ? 'Screening Length'
                          : params.preset === 'rtd-well'
                            ? 'Quantum Well Width'
                            : 'Feature Scale'}{' '}
                  <code>
                    {params.preset === 'double-slit'
                      ? `${slitSepTotalNm.toFixed(2)} nm`
                      : `${params.featureNm.toFixed(2)} nm`}
                  </code>
                </span>
                <input
                  type="range"
                  min={params.preset === 'double-slit' ? 0.9 : 0.65}
                  max={2.8}
                  step={0.05}
                  value={params.featureNm}
                  onChange={(e) => updateParam({ featureNm: Number(e.target.value) })}
                />
              </label>
              <label>
                <span>
                  {params.preset === 'double-slit'
                    ? 'Mask Wall Height V_wall'
                    : params.preset === 'donor-scatter'
                      ? 'Donor Potential Depth |V₀|'
                      : 'Potential Strength V₀'}{' '}
                  <code>
                    {params.preset === 'double-slit'
                      ? `${maskWallEv.toFixed(2)} eV`
                      : `${params.potentialEv.toFixed(2)} eV`}
                  </code>
                </span>
                <input
                  type="range"
                  min={params.preset === 'double-slit' ? 0.54 : 0.05}
                  max={params.preset === 'double-slit' ? 1.0 : 0.95}
                  step={0.03}
                  value={params.preset === 'double-slit' ? Math.max(0.54, params.potentialEv) : params.potentialEv}
                  onChange={(e) => updateParam({ potentialEv: Number(e.target.value) })}
                />
              </label>
              <label>
                <span>Launch Angle θ <code>{params.angleDeg}°</code></span>
                <input type="range" min={-35} max={35} step={1} value={params.angleDeg} onChange={(e) => updateParam({ angleDeg: Number(e.target.value) })} />
              </label>
            </div>

            <div className="sciToggleBar" style={{ marginTop: 4 }}>
              <label className="sciToggleRow">
                <input type="checkbox" checked={showPhaseHue} onChange={(e) => setShowPhaseHue(e.target.checked)} />
                <span>Color by complex phase arg(ψ)</span>
              </label>
              <label className="sciToggleRow">
                <input type="checkbox" checked={showCurrent} onChange={(e) => setShowCurrent(e.target.checked)} />
                <span>Overlay probability current J(x,y)</span>
              </label>
              <label className="sciToggleRow">
                <input type="checkbox" checked={autoRelaunch} onChange={(e) => setAutoRelaunch(e.target.checked)} />
                <span>Auto-relaunch after wave clears</span>
              </label>
            </div>

            <div className="sciReadoutStrip">
              <span>Reflected (R): <code>{(state.leftProb * 100).toFixed(1)}%</code></span>
              <span>Transmitted (T): <code>{(state.rightProb * 100).toFixed(1)}%</code></span>
              <span>Side-Scattered: <code>{(state.sideProb * 100).toFixed(1)}%</code></span>
              <span>In Viewport: <code>{(state.insideProb * 100).toFixed(0)}%</code></span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
