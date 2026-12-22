// Wave 1C: Time-Evolving P–N Junction Formation ("Snap Two Neutral Crystals Together")
//
// Features:
//   - Starts at t = 0 with separated neutral p-Si and n-Si slabs (φ = 0 V, flat bands, split E_F).
//   - Clicking "Join Crystals" runs live coupled transient Poisson + Scharfetter–Gummel PDE!
//   - Equation-to-Field Causal Highlighting: hover/click `J_diff`, `J_drift`, or `Poisson ρ → E`
//     to isolate ONLY diffusion arrows vs ONLY drift arrows vs space-charge ion cores & E(x)!
//   - Synchronized real-space carrier/arrow canvas, live energy-band diagram (Ec, Ev, EFn, EFp),
//     and formation timeline showing V_bi(t) and drift/diffusion convergence!

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link2, Pause, Play, RotateCcw, StepForward } from 'lucide-react'
import {
  computeDiodeIvCurve,
  createPnTransientState,
  DEFAULT_PN_TRANSIENT_PARAMS,
  stepPnTransientState,
  type PnTransientParams,
  type PnTransientState,
} from '../physics/pnTransient'
import type { MaterialId } from '../physics/materials'
import { Devices } from '../experiment/Devices'

type CausalFilter = 'all' | 'diffusion' | 'drift' | 'field'

const BIAS_RANGE: Record<MaterialId, { min: number; max: number; step: number }> = {
  Si: { min: -1.5, max: 0.72, step: 0.02 },
  Ge: { min: -1.0, max: 0.34, step: 0.02 },
  SiC: { min: -2.5, max: 2.5, step: 0.05 },
}

export function PnTransientLab({
  globalMaterial,
  globalTempK,
  onStateChange,
  onSolveMystery,
}: {
  globalMaterial: MaterialId
  globalTempK: number
  onStateChange: (st: PnTransientState) => void
  onSolveMystery?: (id: string) => void
}) {
  const [subTab, setSubTab] = useState<'formation' | 'devices'>('formation')
  const [params, setParams] = useState<PnTransientParams>({
    ...DEFAULT_PN_TRANSIENT_PARAMS,
    material: globalMaterial,
    tempK: globalTempK,
  })
  const [state, setState] = useState<PnTransientState>(() =>
    createPnTransientState({ ...DEFAULT_PN_TRANSIENT_PARAMS, material: globalMaterial, tempK: globalTempK }, false),
  )
  const [playing, setPlaying] = useState(false)
  const [causalFilter, setCausalFilter] = useState<CausalFilter>('all')
  const [ivScale, setIvScale] = useState<'linear' | 'log'>('linear')

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const stateRef = useRef(state)
  stateRef.current = state

  const biasSpec = BIAS_RANGE[params.material] || BIAS_RANGE.Si

  // Sync material / temperature when global silicon strip changes
  useEffect(() => {
    setParams((prev) => {
      if (prev.material === globalMaterial && prev.tempK === globalTempK) return prev
      const spec = BIAS_RANGE[globalMaterial] || BIAS_RANGE.Si
      const clampedBias = Math.max(spec.min, Math.min(spec.max, prev.vBias))
      const next = { ...prev, material: globalMaterial, tempK: globalTempK, vBias: clampedBias }
      const init = createPnTransientState(next, false)
      stateRef.current = init
      setState(init)
      setPlaying(false)
      return next
    })
  }, [globalMaterial, globalTempK])

  useEffect(() => {
    onStateChange(state)
    if (
      onSolveMystery &&
      state.joined &&
      state.builtInPotentialV >= 0.62 &&
      state.driftDiffBalanceRatio >= 0.72
    ) {
      onSolveMystery('pn-equilibrium-birth')
    }
  }, [state, onStateChange, onSolveMystery])

  // Real-time transient integration playback — cleanly terminates at steady-state for BOTH V_A = 0 and V_A != 0!
  useEffect(() => {
    if (!playing || subTab !== 'formation') return
    let raf = 0
    let active = true
    const tick = () => {
      if (!active) return
      const cur = stateRef.current
      const next = stepPnTransientState(cur, 2)
      const dvBi = Math.abs(next.builtInPotentialV - cur.builtInPotentialV)
      const dJ = Math.abs(next.midNetCurrentACm2 - cur.midNetCurrentACm2)
      const jTol = 1e-3 * Math.max(1, Math.abs(next.midNetCurrentACm2))
      const zeroBiasDone =
        Math.abs(next.params.vBias) < 1e-6 &&
        next.stepCount >= 16 &&
        Math.abs(next.builtInPotentialV - next.analyticalVbiV) < 0.005 &&
        dvBi < 1e-4
      const steadyDone =
        next.stepCount >= 180 ||
        next.timePs > 5e9 ||
        (next.stepCount >= 18 && dvBi < 1e-4 && dJ < jTol)

      stateRef.current = next
      setState(next)
      if (zeroBiasDone || steadyDone) {
        setPlaying(false)
        return
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      active = false
      cancelAnimationFrame(raf)
    }
  }, [playing, subTab])

  // Live Diode I–V Curve Tracer (memoized on doping/material/temperature so dragging V_A is instant!)
  const diodeIv = useMemo(
    () =>
      computeDiodeIvCurve({
        ...params,
        vBias: 0,
      }),
    [params.material, params.tempK, params.naCm3, params.ndCm3, params.lengthUm, params.tauPs, params.nx],
  )

  // Interpolate I–V curve at current applied bias V_A for the live operating-point dot
  const operatingCurrentACm2 = useMemo(() => {
    const vs = diodeIv.voltagesV
    const js = diodeIv.currentsACm2
    if (!vs.length) return state.midNetCurrentACm2
    const v = params.vBias
    if (v <= vs[0]) return js[0]
    if (v >= vs[vs.length - 1]) return js[js.length - 1]
    for (let i = 0; i < vs.length - 1; i++) {
      if (v >= vs[i] && v <= vs[i + 1]) {
        const t = (v - vs[i]) / Math.max(1e-9, vs[i + 1] - vs[i])
        return js[i] + t * (js[i + 1] - js[i])
      }
    }
    return state.midNetCurrentACm2
  }, [diodeIv, params.vBias, state.midNetCurrentACm2])

  // Draw the live physical junction slab: fixed +/- ion cores, carrier densities, decade y-ticks, and Drift vs Diffusion arrows!
  useEffect(() => {
    const cvs = canvasRef.current
    if (!cvs) return
    const ctx = cvs.getContext('2d')
    if (!ctx) return
    const W = cvs.width
    const H = cvs.height
    const nx = state.xUm.length
    const padL = 52
    const padR = 16
    const padT = 22
    const padB = 26
    const pW = W - padL - padR
    const pH = H - padT - padB
    const gapPx = state.joined ? 0 : 18

    ctx.fillStyle = '#090d17'
    ctx.fillRect(0, 0, W, H)

    const mapX = (i: number) => {
      const f = i / (nx - 1)
      const base = padL + f * pW
      if (state.joined) return base
      return i < nx / 2 ? base - gapPx * 0.5 : base + gapPx * 0.5
    }

    // Background p-Si (subtle rose tint) and n-Si (subtle cyan tint) crystal slabs
    const midPx = padL + pW * 0.5
    ctx.fillStyle = 'rgba(244, 104, 162, 0.08)'
    ctx.fillRect(padL, padT, pW * 0.5 - gapPx * 0.5, pH)
    ctx.fillStyle = 'rgba(85, 245, 222, 0.08)'
    ctx.fillRect(midPx + gapPx * 0.5, padT, pW * 0.5 - gapPx * 0.5, pH)

    // Uncovered space-charge depletion zone ρ(x) shading + fixed ion symbols (⊖ acceptor / ⊕ donor)
    let maxRho = 1e-12
    for (let i = 0; i < nx; i++) if (Math.abs(state.rhoCCm3[i]) > maxRho) maxRho = Math.abs(state.rhoCCm3[i])
    const fieldAlpha = causalFilter === 'all' || causalFilter === 'field' ? 1 : 0.22

    for (let i = 0; i < nx - 1; i++) {
      if (!state.joined && i === Math.floor(nx / 2) - 1) continue
      const rNorm = state.rhoCCm3[i] / maxRho
      if (Math.abs(rNorm) < 0.08) continue
      const x0 = mapX(i)
      const x1 = mapX(i + 1)
      ctx.fillStyle =
        rNorm < 0
          ? `rgba(244, 104, 162, ${(Math.abs(rNorm) * 0.34 * fieldAlpha).toFixed(3)})`
          : `rgba(85, 245, 222, ${(Math.abs(rNorm) * 0.34 * fieldAlpha).toFixed(3)})`
      ctx.fillRect(x0, padT, Math.max(1, x1 - x0 + 0.5), pH)
    }

    // Decade Y-axis gridlines & labels for log10 carrier concentration [cm⁻³]
    const logMin = 4
    const logMax = 18.5
    const mapLogY = (val: number) => {
      const lg = Math.max(logMin, Math.min(logMax, Math.log10(Math.max(1e3, val))))
      return padT + pH - ((lg - logMin) / (logMax - logMin)) * (pH * 0.88)
    }
    const decades = [6, 9, 12, 15, 18]
    ctx.font = '500 9px "IBM Plex Mono", monospace'
    ctx.textAlign = 'right'
    for (const dec of decades) {
      const y = mapLogY(Math.pow(10, dec))
      ctx.strokeStyle = 'rgba(130, 150, 200, 0.14)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(padL, y)
      ctx.lineTo(padL + pW, y)
      ctx.stroke()
      ctx.fillStyle = '#8b96ba'
      ctx.fillText(`10^${dec}`, padL - 5, y + 3)
    }

    // Draw fixed uncovered ion cores (⊖ and ⊕) where depletion |ρ| > 22% of doping
    ctx.font = '700 10px "IBM Plex Mono", monospace'
    ctx.textAlign = 'center'
    for (let i = 4; i < nx - 4; i += 4) {
      const rNorm = state.rhoCCm3[i] / maxRho
      if (Math.abs(rNorm) < 0.22) continue
      const x = mapX(i)
      ctx.fillStyle =
        rNorm < 0
          ? `rgba(255, 130, 178, ${(0.88 * fieldAlpha).toFixed(2)})`
          : `rgba(110, 248, 232, ${(0.88 * fieldAlpha).toFixed(2)})`
      ctx.fillText(rNorm < 0 ? '⊖' : '⊕', x, padT + pH - 12)
      ctx.fillText(rNorm < 0 ? '⊖' : '⊕', x, padT + 18)
    }

    // Plot log10(n(x)) in cyan and log10(p(x)) in rose — NEVER bridge across the t = 0 air gap!
    const curveAlpha = causalFilter === 'all' ? 0.92 : 0.32
    const midIdx = Math.floor(nx / 2)

    const drawCurve = (arr: Float64Array, stroke: string) => {
      ctx.strokeStyle = stroke
      ctx.lineWidth = 2.0
      ctx.globalAlpha = curveAlpha
      ctx.beginPath()
      for (let i = 0; i < nx; i++) {
        const x = mapX(i)
        const y = mapLogY(arr[i])
        if (i === 0 || (!state.joined && i === midIdx)) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    drawCurve(state.pCm3, '#f468a2')
    drawCurve(state.nCm3, '#55f5de')

    // Helper for crisp horizontal causal force/flux arrows
    const drawArrow = (x: number, y: number, lenSigned: number, color: string, alpha: number, label?: string) => {
      if (Math.abs(lenSigned) < 4) return
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.strokeStyle = color
      ctx.fillStyle = color
      ctx.lineWidth = 2.4
      const x2 = x + lenSigned
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x2, y)
      ctx.stroke()
      const s = Math.sign(lenSigned)
      ctx.beginPath()
      ctx.moveTo(x2, y)
      ctx.lineTo(x2 - s * 6, y - 4)
      ctx.lineTo(x2 - s * 6, y + 4)
      ctx.closePath()
      ctx.fill()
      if (label) {
        ctx.font = '700 9.5px "IBM Plex Mono", monospace'
        ctx.textAlign = 'center'
        ctx.fillText(label, (x + x2) * 0.5, y - 6)
      }
      ctx.restore()
    }

    if (state.joined) {
      const refJ = Math.max(1, state.peakDiffACm2, state.peakDriftACm2)
      const diffA = causalFilter === 'all' || causalFilter === 'diffusion' ? 0.96 : 0.1
      const driftA = causalFilter === 'all' || causalFilter === 'drift' ? 0.96 : 0.1
      const eA = causalFilter === 'all' || causalFilter === 'field' ? 0.96 : 0.1

      for (let i = Math.floor(nx * 0.22); i <= Math.ceil(nx * 0.78); i += 7) {
        const x = mapX(i)
        const jDiff = state.jNDiff[i] + state.jPDiff[i]
        const jDrift = state.jNDrift[i] + state.jPDrift[i]
        const lenDiff = Math.sign(jDiff) * Math.min(34, Math.sqrt(Math.abs(jDiff) / refJ) * 32)
        const lenDrift = Math.sign(jDrift) * Math.min(34, Math.sqrt(Math.abs(jDrift) / refJ) * 32)
        const eNorm = state.eFieldKVcm[i] / Math.max(1, state.peakFieldKVcm)
        const lenE = Math.sign(eNorm) * Math.min(30, Math.abs(eNorm) * 28)

        drawArrow(x, padT + pH * 0.34, lenDiff, '#55f5de', diffA)
        drawArrow(x, padT + pH * 0.54, lenDrift, '#ffbe6b', driftA)
        drawArrow(x, padT + pH * 0.74, lenE, '#f468a2', eA)
      }

      // Row legend tags on left edge
      ctx.font = '600 9.5px "IBM Plex Mono", monospace'
      ctx.textAlign = 'left'
      ctx.fillStyle = `rgba(85, 245, 222, ${diffA})`
      ctx.fillText('J_diff (Concentration →)', padL + 6, padT + pH * 0.34 - 7)
      ctx.fillStyle = `rgba(255, 190, 107, ${driftA})`
      ctx.fillText('J_drift (Opposing E-field ←)', padL + 6, padT + pH * 0.54 - 7)
      ctx.fillStyle = `rgba(244, 104, 162, ${eA})`
      ctx.fillText('Electric Field E(x) = −∇φ', padL + 6, padT + pH * 0.74 - 7)
    } else {
      // Clear air gap between separated crystals at t = 0
      ctx.fillStyle = '#05070e'
      ctx.fillRect(midPx - gapPx * 0.5, padT, gapPx, pH)
      ctx.strokeStyle = '#ffbe6b'
      ctx.setLineDash([4, 3])
      ctx.strokeRect(midPx - gapPx * 0.5, padT, gapPx, pH)
      ctx.setLineDash([])
      ctx.fillStyle = '#ffbe6b'
      ctx.font = '700 10px "IBM Plex Mono", monospace'
      ctx.textAlign = 'center'
      ctx.fillText('SEPARATED (t = 0)', midPx, padT + pH * 0.5)
    }

    // Frame & labels
    ctx.strokeStyle = '#363e5c'
    ctx.lineWidth = 1
    ctx.strokeRect(padL, padT, pW, pH)
    ctx.fillStyle = '#9aa3c2'
    ctx.font = '600 10px "IBM Plex Mono", monospace'
    ctx.textAlign = 'left'
    ctx.fillText(`p-${params.material} (N_A = ${params.naCm3.toExponential(0)})`, padL + 6, padT - 6)
    ctx.textAlign = 'right'
    ctx.fillText(`n-${params.material} (N_D = ${params.ndCm3.toExponential(0)})`, padL + pW - 6, padT - 6)
    ctx.textAlign = 'center'
    ctx.fillText(
      `Position x [−${(params.lengthUm / 2).toFixed(2)} … +${(params.lengthUm / 2).toFixed(2)} µm] · y: cm⁻³ (log₁₀)`,
      padL + pW / 2,
      H - 7,
    )
  }, [state, causalFilter, params.naCm3, params.ndCm3, params.lengthUm, params.material])

  const resetCrystals = (patch: Partial<PnTransientParams> = {}, joinNow = false) => {
    const next = { ...params, ...patch }
    setParams(next)
    setPlaying(joinNow)
    const init = createPnTransientState(next, joinNow)
    const st = joinNow ? stepPnTransientState(init, 2) : init
    stateRef.current = st
    setState(st)
  }

  // Smoothly apply external bias V_A WITHOUT resetting back to separated t = 0 slabs if already joined!
  const applyBiasSmoothly = (vBias: number) => {
    const nextParams = { ...params, vBias }
    setParams(nextParams)
    const cur = stateRef.current
    if (!cur.joined) {
      // Join first and begin evolving under the requested bias
      const init = createPnTransientState(nextParams, true)
      let st = stepPnTransientState(init, 3)
      stateRef.current = st
      setState(st)
      setPlaying(true)
      return
    }
    // Already joined: smoothly evolve directly from the existing joined junction state to the new bias!
    setPlaying(false)
    let st: PnTransientState = { ...cur, params: nextParams, joined: true }
    for (const dt of [1.5, 15, 150, 2000, 5e4, 5e6]) {
      st = stepPnTransientState(st, 1, dt)
    }
    stateRef.current = st
    setState(st)
  }

  const snapTogether = () => {
    if (!stateRef.current.joined) {
      const next = stepPnTransientState({ ...stateRef.current, joined: true }, 2)
      stateRef.current = next
      setState(next)
    }
    setPlaying(true)
  }

  // Energy Band SVG coordinates (with eV y-ticks AND clean air gap break when separated at t = 0!)
  const bW = 360
  const bH = 205
  const bL = 44
  const bR = 14
  const bT = 16
  const bB = 26
  const bGap = state.joined ? 0 : 12
  let eMin = Infinity
  let eMax = -Infinity
  for (let i = 0; i < state.ecEv.length; i++) {
    eMin = Math.min(eMin, state.evEv[i], state.eFpEv[i])
    eMax = Math.max(eMax, state.ecEv[i], state.eFnEv[i])
  }
  eMin -= 0.18
  eMax += 0.18
  const midBandIdx = Math.floor(state.xUm.length / 2)
  const bx = (i: number) => {
    const base = bL + (i / Math.max(1, state.xUm.length - 1)) * (bW - bL - bR)
    if (state.joined) return base
    return i < midBandIdx ? base - bGap * 0.5 : base + bGap * 0.5
  }
  const by = (e: number) => bT + ((eMax - e) / Math.max(0.2, eMax - eMin)) * (bH - bT - bB)
  const pathOf = (arr: Float64Array) =>
    Array.from(
      arr,
      (v, i) => `${i === 0 || (!state.joined && i === midBandIdx) ? 'M' : 'L'}${bx(i).toFixed(1)} ${by(v).toFixed(1)}`,
    ).join(' ')
  const bandETicks = [0, 0.25, 0.5, 0.75, 1].map((f) => eMin + f * (eMax - eMin))

  return (
    <div className="sciBuilderWrap">
      <div className="sciSegBtns">
        <button className={subTab === 'formation' ? 'on' : ''} onClick={() => setSubTab('formation')}>
          Snap Two Crystals Together (Live Transient PDE)
        </button>
        <button className={subTab === 'devices' ? 'on' : ''} onClick={() => setSubTab('devices')}>
          Equilibrium P–N &amp; MOS Capacitor C–V Study
        </button>
      </div>

      {subTab === 'devices' && <Devices />}

      {subTab === 'formation' && (
        <>
          <div className="sciCard">
            <div className="sciPlotHead">
              <div>
                <strong>Transient P–N Junction Birth · Coupled Poisson + Scharfetter–Gummel PDE</strong>
                <span className="sciSubline">
                  At t = 0, both slabs are completely neutral with flat bands. Click{' '}
                  <b>Join Crystals</b> to watch diffusion uncover fixed ions, generate an internal
                  electric field, and grow opposing drift until E_F snaps flat!
                </span>
              </div>
              <div className="sciBtnRow">
                {!state.joined ? (
                  <button className="sciPrimaryBtn" onClick={snapTogether}>
                    <Link2 size={13} /> Join Crystals!
                  </button>
                ) : (
                  <button className="sciPrimaryBtn" onClick={() => setPlaying((v) => !v)}>
                    {playing ? <Pause size={13} /> : <Play size={13} />}
                    {playing ? 'Pause' : 'Resume'}
                  </button>
                )}
                <button
                  className="sciMiniBtn"
                  onClick={() => {
                    setPlaying(false)
                    const next = stepPnTransientState({ ...stateRef.current, joined: true }, 4)
                    stateRef.current = next
                    setState(next)
                  }}
                >
                  <StepForward size={13} /> +Step
                </button>
                <button className="sciMiniBtn" onClick={() => resetCrystals({}, false)}>
                  <RotateCcw size={13} /> Separate (t = 0)
                </button>
              </div>
            </div>

            {/* Equation-to-Field Causal Highlighting Bar! */}
            <div className="sciCausalBar">
              <span>Hover / click an equation term to isolate its vectors:</span>
              {(
                [
                  ['all', 'All Fields', '#cfd8f8'],
                  ['diffusion', 'J_diff = q D ∇n (Diffusion Surge)', '#55f5de'],
                  ['drift', 'J_drift = q μ n E (Opposing Drift)', '#ffbe6b'],
                  ['field', '−ε ∇²φ = ρ (Ion Cores & E-Field)', '#f468a2'],
                ] as Array<[CausalFilter, string, string]>
              ).map(([k, lbl, col]) => (
                <button
                  key={k}
                  className={causalFilter === k ? 'on' : ''}
                  style={{ borderColor: causalFilter === k ? col : undefined, color: col }}
                  onMouseEnter={() => setCausalFilter(k)}
                  onClick={() => setCausalFilter(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <canvas ref={canvasRef} width={680} height={248} className="sciTdseCanvas" />

            <div className="sciReadoutStrip">
              <span>
                Elapsed t:{' '}
                <code>
                  {state.timePs < 1
                    ? `${(state.timePs * 1000).toFixed(0)} fs`
                    : state.timePs < 1e3
                      ? `${state.timePs.toFixed(1)} ps`
                      : state.timePs < 1e6
                        ? `${(state.timePs / 1e3).toFixed(1)} ns`
                        : state.timePs < 1e9
                          ? `${(state.timePs / 1e6).toFixed(1)} µs`
                          : `${(state.timePs / 1e9).toFixed(2)} ms`}
                </code>
              </span>
              <span>
                Emergent Δφ: <code>{state.builtInPotentialV.toFixed(3)} V</code> (ref{' '}
                <code>{(state.analyticalVbiV - params.vBias).toFixed(3)} V</code>)
              </span>
              <span>
                Depletion W: <code>{state.measuredDepletionUm.toFixed(3)} µm</code> (ref{' '}
                <code>{state.analyticalDepletionUm.toFixed(3)} µm</code>)
              </span>
              <span>
                Peak |E|: <code>{state.peakFieldKVcm.toFixed(1)} kV/cm</code>
              </span>
              <span>
                Drift / Diff balance: <code>{(state.driftDiffBalanceRatio * 100).toFixed(0)}%</code>
              </span>
            </div>
          </div>

          <div className="sciTwoCol">
            {/* Live Band Bending & Quasi-Fermi Alignment (with eV y-axis ticks & clean t = 0 air gap) */}
            <div className="sciCard">
              <div className="sciPlotHead">
                <strong>Emergent Band Bending &amp; Quasi-Fermi Levels</strong>
                <code>
                  {state.joined ? `Δφ = ${state.builtInPotentialV.toFixed(3)} V` : 'Flat (separated)'}
                </code>
              </div>
              <svg viewBox={`0 0 ${bW} ${bH}`} className="sciSvgPlot">
                {bandETicks.map((ev, ti) => (
                  <g key={ti}>
                    <line x1={bL} y1={by(ev)} x2={bW - bR} y2={by(ev)} stroke="#1c243b" strokeWidth={0.9} />
                    <text x={bL - 5} y={by(ev) + 3} textAnchor="end" fill="#8f98b8" fontSize="8.2">
                      {ev.toFixed(1)}
                    </text>
                  </g>
                ))}
                <text
                  x={11}
                  y={(bT + bH - bB) / 2}
                  textAnchor="middle"
                  fill="#8f98b8"
                  fontSize="8.2"
                  transform={`rotate(-90 11 ${(bT + bH - bB) / 2})`}
                >
                  Energy (eV)
                </text>
                {!state.joined && (
                  <rect
                    x={bL + (bW - bL - bR) * 0.5 - bGap * 0.5}
                    y={bT}
                    width={bGap}
                    height={bH - bT - bB}
                    fill="#070a13"
                    stroke="#ffbe6b"
                    strokeDasharray="3 2"
                    strokeWidth={0.9}
                  />
                )}
                <path d={pathOf(state.ecEv)} fill="none" stroke="#55f5de" strokeWidth={2.2} />
                <path d={pathOf(state.evEv)} fill="none" stroke="#f468a2" strokeWidth={2.2} />
                <path d={pathOf(state.eFnEv)} fill="none" stroke="#ffbe6b" strokeWidth={1.5} strokeDasharray="4 3" />
                <path d={pathOf(state.eFpEv)} fill="none" stroke="#b794ff" strokeWidth={1.5} strokeDasharray="2 3" />
                <text x={bL + 5} y={by(state.ecEv[2]) - 4} fill="#55f5de" fontSize="9">E_c</text>
                <text x={bL + 5} y={by(state.evEv[2]) + 11} fill="#f468a2" fontSize="9">E_v</text>
                <text x={bW - bR - 26} y={by(state.eFnEv[state.eFnEv.length - 3]) - 5} fill="#ffbe6b" fontSize="8.5">E_Fn</text>
                <text x={bL + 5} y={by(state.eFpEv[2]) - 5} fill="#b794ff" fontSize="8.5">E_Fp</text>
                <line x1={bL} y1={bT} x2={bL} y2={bH - bB} stroke="#363e5c" />
                <line x1={bL} y1={bH - bB} x2={bW - bR} y2={bH - bB} stroke="#363e5c" />
                <text x={(bL + bW - bR) / 2} y={bH - 6} textAnchor="middle" fill="#8f98b8" fontSize="8.5">
                  {state.joined
                    ? Math.abs(params.vBias) < 1e-4
                      ? 'Watch E_Fn & E_Fp snap flat into equilibrium!'
                      : `Quasi-Fermi split q·V_A = ${params.vBias >= 0 ? '+' : ''}${params.vBias.toFixed(2)} eV`
                    : 'Separated neutral crystals — click Join Crystals!'}
                </text>
              </svg>
            </div>

            {/* Interactive Controls & Bias (Forward / Reverse Diode — Material-Adaptive Range!) */}
            <div className="sciCard">
              <div className="sciPlotHead">
                <strong>Doping Profile &amp; External Diode Bias ({params.material})</strong>
                <code>Net J(0) = {state.midNetCurrentACm2.toExponential(1)} A/cm²</code>
              </div>
              <div className="sciSliders">
                <label>
                  <span>
                    Applied Bias V_A (+Forward / −Reverse){' '}
                    <code>
                      {params.vBias >= 0 ? '+' : ''}
                      {params.vBias.toFixed(2)} V
                    </code>
                  </span>
                  <input
                    type="range"
                    min={biasSpec.min}
                    max={biasSpec.max}
                    step={biasSpec.step}
                    value={params.vBias}
                    onChange={(e) => applyBiasSmoothly(Number(e.target.value))}
                  />
                </label>
                <label>
                  <span>
                    Acceptor Doping N_A (p-side) <code>{params.naCm3.toExponential(1)} cm⁻³</code>
                  </span>
                  <input
                    type="range"
                    min={15.5}
                    max={17.5}
                    step={0.25}
                    value={Math.log10(params.naCm3)}
                    onChange={(e) => resetCrystals({ naCm3: Math.pow(10, Number(e.target.value)) }, false)}
                  />
                </label>
                <label>
                  <span>
                    Donor Doping N_D (n-side) <code>{params.ndCm3.toExponential(1)} cm⁻³</code>
                  </span>
                  <input
                    type="range"
                    min={15.5}
                    max={17.5}
                    step={0.25}
                    value={Math.log10(params.ndCm3)}
                    onChange={(e) => resetCrystals({ ndCm3: Math.pow(10, Number(e.target.value)) }, false)}
                  />
                </label>
              </div>
              <div className="sciReadoutStrip">
                <span>Bias Range ({params.material}): <code>[{biasSpec.min} V … +{biasSpec.max} V]</code></span>
                <span>Turn-On Knee: <code>{diodeIv.vTurnOnV.toFixed(2)} V</code></span>
              </div>
            </div>
          </div>

          {/* Synchronized Formation History Plot + Live Diode I–V Curve Tracer! */}
          <div className="sciTwoCol">
            {/* 1. Formation History Plot: V_bi(t) climbing alongside J_diff(t) & J_drift(t) converging */}
            <div className="sciCard">
              <div className="sciPlotHead">
                <strong>Formation History · V_bi(t) &amp; Drift–Diffusion Convergence</strong>
                <div className="sciLegendRow">
                  <span style={{ color: '#b794ff' }}>━ V_bi [V]</span>
                  <span style={{ color: '#55f5de' }}>━ log J_diff</span>
                  <span style={{ color: '#ffbe6b' }}>┄ log J_drift</span>
                </div>
              </div>
              {(() => {
                const W = 360
                const H = 178
                const pL = 40
                const pR = 42
                const pT = 16
                const pB = 26
                const hist = state.history
                const nPts = hist.tPs.length
                const vTarget = Math.max(0.1, state.analyticalVbiV - params.vBias)
                let vMax = Math.max(1.0, vTarget * 1.15)
                let jLogLo = Infinity
                let jLogHi = -Infinity
                for (let i = 0; i < nPts; i++) {
                  if (hist.vBuiltIn[i] > vMax) vMax = hist.vBuiltIn[i] * 1.1
                  if (hist.peakDiff[i] > 1e-6) {
                    const lg = Math.log10(hist.peakDiff[i])
                    if (lg < jLogLo) jLogLo = lg
                    if (lg > jLogHi) jLogHi = lg
                  }
                  if (hist.peakDrift[i] > 1e-6) {
                    const lg = Math.log10(hist.peakDrift[i])
                    if (lg < jLogLo) jLogLo = lg
                    if (lg > jLogHi) jLogHi = lg
                  }
                }
                if (!Number.isFinite(jLogLo)) {
                  jLogLo = 0
                  jLogHi = 5
                } else {
                  jLogLo = Math.floor(jLogLo - 0.5)
                  jLogHi = Math.ceil(jLogHi + 0.5)
                }
                const px = (i: number) =>
                  pL + (nPts > 1 ? (i / (nPts - 1)) * (W - pL - pR) : 0)
                const pyV = (v: number) =>
                  H - pB - (Math.max(0, Math.min(vMax, v)) / Math.max(0.1, vMax)) * (H - pT - pB)
                const pyJ = (j: number) => {
                  const lg = Math.max(jLogLo, Math.min(jLogHi, Math.log10(Math.max(1e-6, j))))
                  return H - pB - ((lg - jLogLo) / Math.max(1, jLogHi - jLogLo)) * (H - pT - pB)
                }
                const vPath =
                  nPts > 1
                    ? hist.vBuiltIn.map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)} ${pyV(v).toFixed(1)}`).join(' ')
                    : ''
                const diffPath =
                  nPts > 1
                    ? hist.peakDiff
                        .map((j, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)} ${pyJ(j).toFixed(1)}`)
                        .join(' ')
                    : ''
                const driftPath =
                  nPts > 1
                    ? hist.peakDrift
                        .map((j, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)} ${pyJ(j).toFixed(1)}`)
                        .join(' ')
                    : ''

                return (
                  <svg viewBox={`0 0 ${W} ${H}`} className="sciSvgPlot">
                    {/* Horizontal grid */}
                    {[0, 0.5, 1].map((f, gi) => {
                      const y = H - pB - f * (H - pT - pB)
                      return (
                        <g key={gi}>
                          <line x1={pL} y1={y} x2={W - pR} y2={y} stroke="#1c243b" strokeWidth={0.9} />
                          <text x={pL - 4} y={y + 3} textAnchor="end" fill="#b794ff" fontSize="8">
                            {(f * vMax).toFixed(2)}V
                          </text>
                          <text x={W - pR + 4} y={y + 3} textAnchor="start" fill="#55f5de" fontSize="8">
                            10^{(jLogLo + f * (jLogHi - jLogLo)).toFixed(0)}
                          </text>
                        </g>
                      )
                    })}
                    {/* Analytical target V_bi dashed reference */}
                    <line
                      x1={pL}
                      y1={pyV(vTarget)}
                      x2={W - pR}
                      y2={pyV(vTarget)}
                      stroke="#b794ff"
                      strokeDasharray="3 3"
                      opacity={0.45}
                    />
                    {nPts > 1 ? (
                      <>
                        <path d={diffPath} fill="none" stroke="#55f5de" strokeWidth={1.7} />
                        <path d={driftPath} fill="none" stroke="#ffbe6b" strokeWidth={1.7} strokeDasharray="4 3" />
                        <path d={vPath} fill="none" stroke="#b794ff" strokeWidth={2.2} />
                      </>
                    ) : (
                      <text x={W / 2} y={H / 2} textAnchor="middle" fill="#8895bc" fontSize="9.5">
                        Click “Join Crystals!” to record V_bi(t), J_diff(t), and J_drift(t)
                      </text>
                    )}
                    <line x1={pL} y1={pT} x2={pL} y2={H - pB} stroke="#363e5c" />
                    <line x1={W - pR} y1={pT} x2={W - pR} y2={H - pB} stroke="#363e5c" />
                    <line x1={pL} y1={H - pB} x2={W - pR} y2={H - pB} stroke="#363e5c" />
                    <text x={W / 2} y={H - 6} textAnchor="middle" fill="#8f98b8" fontSize="8.5">
                      Formation Step (Log-Adaptive Time) · {nPts} samples
                    </text>
                  </svg>
                )
              })()}
            </div>

            {/* 2. Live Diode I–V Curve Tracer (Linear / Log10 |J| + Operating Point + Ideality n) */}
            <div className="sciCard">
              <div className="sciPlotHead">
                <strong>Live Diode I–V Curve Tracer ({params.material})</strong>
                <div className="sciSegBtns">
                  <button className={ivScale === 'linear' ? 'on' : ''} onClick={() => setIvScale('linear')}>
                    Linear J
                  </button>
                  <button className={ivScale === 'log' ? 'on' : ''} onClick={() => setIvScale('log')}>
                    Log₁₀ |J|
                  </button>
                </div>
              </div>
              {(() => {
                const W = 360
                const H = 178
                const pL = 46
                const pR = 14
                const pT = 16
                const pB = 26
                const vs = diodeIv.voltagesV
                const js = diodeIv.currentsACm2
                const vLo = vs.length ? vs[0] : biasSpec.min
                const vHi = vs.length ? vs[vs.length - 1] : biasSpec.max
                const px = (v: number) =>
                  pL + ((Math.max(vLo, Math.min(vHi, v)) - vLo) / Math.max(1e-6, vHi - vLo)) * (W - pL - pR)

                let yLo = 0
                let yHi = 1
                const mapJVal = (j: number) =>
                  ivScale === 'log' ? Math.log10(Math.max(1e-12, Math.abs(j))) : j
                if (ivScale === 'log') {
                  let minLg = Infinity
                  let maxLg = -Infinity
                  for (let i = 0; i < js.length; i++) {
                    const lg = mapJVal(js[i])
                    if (lg < minLg) minLg = lg
                    if (lg > maxLg) maxLg = lg
                  }
                  yLo = Number.isFinite(minLg) ? Math.floor(minLg) : -12
                  yHi = Number.isFinite(maxLg) ? Math.ceil(maxLg + 0.4) : 2
                } else {
                  let minJ = 0
                  let maxJ = 1e-3
                  for (let i = 0; i < js.length; i++) {
                    if (js[i] < minJ) minJ = js[i]
                    if (js[i] > maxJ) maxJ = js[i]
                  }
                  yLo = minJ - maxJ * 0.06
                  yHi = maxJ * 1.08
                }
                const py = (j: number) => {
                  const val = mapJVal(j)
                  const t = (val - yLo) / Math.max(1e-12, yHi - yLo)
                  return H - pB - Math.max(0, Math.min(1, t)) * (H - pT - pB)
                }
                const curvePath = Array.from(
                  vs,
                  (v, i) => `${i ? 'L' : 'M'}${px(v).toFixed(1)} ${py(js[i]).toFixed(1)}`,
                ).join(' ')
                const opX = px(params.vBias)
                const opY = py(operatingCurrentACm2)
                const fmtTick = (val: number) =>
                  ivScale === 'log'
                    ? `10^${Math.round(val)}`
                    : Math.abs(val) >= 100
                      ? val.toFixed(0)
                      : Math.abs(val) >= 1
                        ? val.toFixed(1)
                        : val.toExponential(0)

                return (
                  <svg
                    viewBox={`0 0 ${W} ${H}`}
                    className="sciSvgPlot"
                    style={{ cursor: 'crosshair' }}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect()
                      const frac = ((e.clientX - rect.left) * W / rect.width - pL) / (W - pL - pR)
                      const targetV = Math.max(biasSpec.min, Math.min(biasSpec.max, vLo + frac * (vHi - vLo)))
                      applyBiasSmoothly(Math.round(targetV / biasSpec.step) * biasSpec.step)
                    }}
                  >
                    {[0, 0.5, 1].map((f, yi) => {
                      const yVal = yLo + f * (yHi - yLo)
                      const yPos = H - pB - f * (H - pT - pB)
                      return (
                        <g key={yi}>
                          <line x1={pL} y1={yPos} x2={W - pR} y2={yPos} stroke="#1c243b" strokeWidth={0.9} />
                          <text x={pL - 5} y={yPos + 3} textAnchor="end" fill="#8f98b8" fontSize="8">
                            {fmtTick(yVal)}
                          </text>
                        </g>
                      )
                    })}
                    {/* V = 0 vertical axis */}
                    {vLo < 0 && vHi > 0 && (
                      <line x1={px(0)} y1={pT} x2={px(0)} y2={H - pB} stroke="#2f3b5c" strokeDasharray="3 3" />
                    )}
                    {/* Turn-on knee marker */}
                    {diodeIv.vTurnOnV >= vLo && diodeIv.vTurnOnV <= vHi && (
                      <g>
                        <line
                          x1={px(diodeIv.vTurnOnV)}
                          y1={pT}
                          x2={px(diodeIv.vTurnOnV)}
                          y2={H - pB}
                          stroke="#ffbe6b"
                          strokeDasharray="3 3"
                          opacity={0.6}
                        />
                        <text x={px(diodeIv.vTurnOnV) - 3} y={pT + 10} textAnchor="end" fill="#ffbe6b" fontSize="8">
                          V_on≈{diodeIv.vTurnOnV.toFixed(2)}V
                        </text>
                      </g>
                    )}
                    <path d={curvePath} fill="none" stroke="#55f5de" strokeWidth={2.2} />
                    {/* Live Operating Point Dot at Current V_A */}
                    <circle cx={opX} cy={opY} r={5.2} fill="#ffbe6b" stroke="#090d17" strokeWidth={1.6} />
                    <line x1={pL} y1={pT} x2={pL} y2={H - pB} stroke="#363e5c" />
                    <line x1={pL} y1={H - pB} x2={W - pR} y2={H - pB} stroke="#363e5c" />
                    <text x={pL} y={H - 9} textAnchor="start" fill="#8f98b8" fontSize="8">{vLo.toFixed(1)}V</text>
                    <text x={(pL + W - pR) / 2} y={H - 6} textAnchor="middle" fill="#8f98b8" fontSize="8.5">
                      Applied Bias V_A [V] (Click curve to set V_A)
                    </text>
                    <text x={W - pR} y={H - 9} textAnchor="end" fill="#8f98b8" fontSize="8">+{vHi.toFixed(2)}V</text>
                  </svg>
                )
              })()}
              <div className="sciReadoutStrip">
                <span>Ideality Factor n: <code>{diodeIv.idealityN.toFixed(2)}</code></span>
                <span>J₀: <code>{diodeIv.j0ACm2.toExponential(1)} A/cm²</code></span>
                <span>V_A: <code>{params.vBias >= 0 ? '+' : ''}{params.vBias.toFixed(2)} V</code></span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
