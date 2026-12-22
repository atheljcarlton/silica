// Steps 01 & 02 Progressive Graph Build-Up Stage (Zero Assumed Quantum Mechanics!)
//
// Builds up the 1D quantum wavefunction plot layer-by-layer on top of our exact open-boundary
// Crank-Nicolson TDSE solver (src/sci/physics/tdse.ts):
//   - Step 01 ('waves'): Starts showing ONLY the probability cloud |ψ|², then lets the learner
//     progressively layer on Wave Ripples Re(ψ) (revealing wavelength λ and wavenumber k) and
//     Probability Flow J(x) (revealing group velocity v_g).
//   - Step 02 ('tunneling'): Adds ONE amber insulating barrier wall V₀ to the exact same graph
//     and contrasts the classical 0% prediction (E₀ < V₀) against live quantum tunneling!

import React, { useEffect, useRef, useState } from 'react'
import { Layers, Pause, Play, RotateCcw, StepForward } from 'lucide-react'
import {
  createTdseState,
  DEFAULT_TDSE_PARAMS,
  stepTdseState,
  type TdseParams,
  type TdseState,
} from '../physics/tdse'

const HBAR2_OVER_2M0_EV_NM2 = 0.0380998212

export function WaveIntroStage({
  mode,
  onStateChange,
  onCompleteGoal,
}: {
  mode: 'waves' | 'tunneling'
  onStateChange: (st: TdseState) => void
  onCompleteGoal?: () => void
}) {
  const initialParams: TdseParams =
    mode === 'waves'
      ? {
          ...DEFAULT_TDSE_PARAMS,
          preset: 'free',
          boundary: 'absorbing',
          x0Nm: 5.5,
          sigma0Nm: 1.5,
          kineticEv: 0.16,
          barrierEv: 0,
        }
      : {
          ...DEFAULT_TDSE_PARAMS,
          preset: 'barrier',
          boundary: 'absorbing',
          x0Nm: 6.0,
          sigma0Nm: 1.4,
          kineticEv: 0.22,
          barrierEv: 0.34,
          barrierWidthNm: 1.2,
        }

  const [params, setParams] = useState<TdseParams>(initialParams)
  const [state, setState] = useState<TdseState>(() => createTdseState(initialParams))
  const [playing, setPlaying] = useState(false)
  // Progressive layer buildup: Step 1 starts ultra-clean with ONLY probability cloud!
  const [showRipples, setShowRipples] = useState(mode === 'tunneling')
  const [showFlow, setShowFlow] = useState(false)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  // Reset cleanly when switching between Step 01 and Step 02
  useEffect(() => {
    setParams(initialParams)
    setState(createTdseState(initialParams))
    setPlaying(false)
    setShowRipples(mode === 'tunneling')
    setShowFlow(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  useEffect(() => {
    onStateChange(state)
    if (!onCompleteGoal) return
    if (mode === 'waves' && showRipples && params.kineticEv >= 0.30 && state.timeFs >= 4.0) {
      onCompleteGoal()
    }
    if (
      mode === 'tunneling' &&
      params.kineticEv < params.barrierEv &&
      state.transmittedProb >= 0.10 &&
      state.timeFs >= 6.0
    ) {
      onCompleteGoal()
    }
  }, [state, mode, showRipples, params.kineticEv, params.barrierEv, onStateChange, onCompleteGoal])

  useEffect(() => {
    if (!playing) return
    let raf = 0
    const loop = () => {
      setState((cur) => {
        if (cur.insideProb < 0.04 || cur.timeFs > 46) {
          return createTdseState(cur.params)
        }
        return stepTdseState(cur, 3)
      })
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  // Intuitive physical derived numbers (plain language!)
  const kInvNm = Math.sqrt(Math.max(0.01, params.kineticEv) / (HBAR2_OVER_2M0_EV_NM2 / params.mEffRatio))
  const wavelengthNm = (2 * Math.PI) / kInvNm
  const speedNmPerFs = (2 * HBAR2_OVER_2M0_EV_NM2 * kInvNm) / (params.mEffRatio * 0.6582119569)

  // Clean, plain-English annotated 1D canvas
  useEffect(() => {
    const cvs = canvasRef.current
    if (!cvs) return
    const ctx = cvs.getContext('2d')
    if (!ctx) return
    const W = cvs.width
    const H = cvs.height
    const padL = 62
    const padR = 18
    const padT = 26
    const padB = 34
    const plotW = W - padL - padR
    const plotH = H - padT - padB
    const N = state.xNm.length
    const L = state.params.lengthNm

    ctx.fillStyle = '#090d17'
    ctx.fillRect(0, 0, W, H)

    // Subtle horizontal guide lines
    ctx.strokeStyle = '#182036'
    ctx.lineWidth = 1
    for (let g = 1; g < 4; g++) {
      const y = padT + (g / 4) * plotH
      ctx.beginPath()
      ctx.moveTo(padL, y)
      ctx.lineTo(padL + plotW, y)
      ctx.stroke()
    }

    const mapX = (x: number) => padL + (x / L) * plotW
    const vScale = Math.max(0.48, state.params.barrierEv * 1.4, state.params.kineticEv * 1.55)
    const mapY = (v: number) => padT + plotH - (v / vScale) * plotH

    // Step 02: Energy barrier wall V(x) + dashed electron energy line E_0
    if (mode === 'tunneling') {
      ctx.fillStyle = 'rgba(255, 190, 107, 0.22)'
      ctx.strokeStyle = '#ffbe6b'
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.moveTo(padL, padT + plotH)
      for (let i = 0; i < N; i++) {
        ctx.lineTo(mapX(state.xNm[i]), Math.max(padT, mapY(state.potentialEv[i])))
      }
      ctx.lineTo(padL + plotW, padT + plotH)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()

      // Electron Energy dashed violet line
      const yE = Math.max(padT, Math.min(padT + plotH, mapY(params.kineticEv)))
      ctx.setLineDash([6, 4])
      ctx.strokeStyle = '#b794ff'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(padL, yE)
      ctx.lineTo(padL + plotW, yE)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = '#d3beff'
      ctx.font = '600 10.5px "IBM Plex Mono", monospace'
      ctx.textAlign = 'left'
      ctx.fillText(`Electron Energy E₀ = ${params.kineticEv.toFixed(2)} eV`, padL + 8, yE - 6)

      // Label barrier wall directly on the wall
      const xBar = mapX(0.52 * L)
      const yBarTop = Math.max(padT + 14, mapY(params.barrierEv) - 6)
      ctx.fillStyle = '#ffd18a'
      ctx.textAlign = 'center'
      ctx.fillText(`Wall V₀ = ${params.barrierEv.toFixed(2)} eV`, xBar, yBarTop)
    }

    // Layer 1: Clean Probability Cloud |psi(x, t)|^2
    const rhoScale = 0.36
    const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH)
    grad.addColorStop(0, 'rgba(85, 245, 222, 0.52)')
    grad.addColorStop(1, 'rgba(85, 245, 222, 0.04)')
    ctx.fillStyle = grad
    ctx.strokeStyle = '#55f5de'
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.moveTo(padL, padT + plotH)
    for (let i = 0; i < N; i++) {
      const y = padT + plotH - Math.min(1, state.probDensity[i] / rhoScale) * (plotH * 0.86)
      ctx.lineTo(mapX(state.xNm[i]), y)
    }
    ctx.lineTo(padL + plotW, padT + plotH)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    // Layer 2: Underlying Wave Ripples Re(psi) — visibly reveals wavelength λ!
    if (showRipples) {
      const yMid = padT + plotH * 0.62
      const ampScale = Math.sqrt(rhoScale) * 1.15
      ctx.strokeStyle = 'rgba(130, 178, 255, 0.92)'
      ctx.lineWidth = 1.65
      ctx.beginPath()
      for (let i = 0; i < N; i++) {
        const y = yMid - (state.psiRe[i] / ampScale) * (plotH * 0.34)
        if (i === 0) ctx.moveTo(mapX(state.xNm[i]), y)
        else ctx.lineTo(mapX(state.xNm[i]), y)
      }
      ctx.stroke()
    }

    // Layer 3: Probability Flow J(x) — crisp directional flow arrows showing which way the wave moves!
    if (showFlow) {
      let maxJ = 0.05
      for (let i = 0; i < N; i++) if (Math.abs(state.probCurrent[i]) > maxJ) maxJ = Math.abs(state.probCurrent[i])
      const yBase = padT + plotH * 0.56
      ctx.setLineDash([4, 3])
      ctx.strokeStyle = 'rgba(102, 255, 153, 0.52)'
      ctx.lineWidth = 1.25
      ctx.beginPath()
      for (let i = 0; i < N; i++) {
        const y = yBase - (state.probCurrent[i] / maxJ) * (plotH * 0.22)
        if (i === 0) ctx.moveTo(mapX(state.xNm[i]), y)
        else ctx.lineTo(mapX(state.xNm[i]), y)
      }
      ctx.stroke()
      ctx.setLineDash([])

      // Crisp directional arrows along the wavepacket (right for +J, left for reflected -J!)
      ctx.strokeStyle = '#66ff99'
      ctx.fillStyle = '#66ff99'
      ctx.lineWidth = 1.8
      const stride = Math.max(8, Math.floor(N / 22))
      for (let i = stride; i < N - stride; i += stride) {
        const jNorm = state.probCurrent[i] / maxJ
        if (Math.abs(jNorm) < 0.14) continue
        const x0 = mapX(state.xNm[i])
        const yProb = padT + plotH - Math.min(1, state.probDensity[i] / rhoScale) * (plotH * 0.86)
        const yArrow = Math.min(padT + plotH - 18, Math.max(padT + 18, yProb - 10))
        const dir = jNorm >= 0 ? 1 : -1
        const len = 10 + 22 * Math.min(1, Math.abs(jNorm))
        const x1 = x0 + dir * len
        ctx.beginPath()
        ctx.moveTo(x0, yArrow)
        ctx.lineTo(x1, yArrow)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(x1, yArrow)
        ctx.lineTo(x1 - dir * 6, yArrow - 3.8)
        ctx.lineTo(x1 - dir * 6, yArrow + 3.8)
        ctx.closePath()
        ctx.fill()
      }
    }

    // Open-edge indicators
    ctx.fillStyle = 'rgba(120, 142, 190, 0.55)'
    ctx.font = '500 9.5px "IBM Plex Mono", monospace'
    ctx.textAlign = 'left'
    ctx.fillText('← Open exit', padL + 4, padT + 12)
    ctx.textAlign = 'right'
    ctx.fillText('Open exit →', padL + plotW - 4, padT + 12)

    // Axes & plain-English labels
    ctx.strokeStyle = '#384263'
    ctx.lineWidth = 1.1
    ctx.strokeRect(padL, padT, plotW, plotH)
    ctx.fillStyle = '#aeb8d9'
    ctx.font = '500 10.5px "Inter Variable", Inter, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(`Position along Silicon Strip [0 … ${L} nm] →`, padL + plotW / 2, H - 10)
    ctx.save()
    ctx.translate(16, padT + plotH / 2)
    ctx.rotate(-Math.PI / 2)
    ctx.fillText(mode === 'waves' ? 'Likelihood |ψ|²' : 'Energy / Likelihood', 0, 0)
    ctx.restore()
  }, [state, mode, showRipples, showFlow, params.kineticEv, params.barrierEv])

  const updateParam = (patch: Partial<TdseParams>) => {
    const next = { ...params, ...patch }
    setParams(next)
    setState(createTdseState(next))
    setPlaying(false)
  }

  const belowWall = params.kineticEv < params.barrierEv

  return (
    <div className="sciCard">
      <div className="sciPlotHead">
        <div>
          <strong>
            {mode === 'waves'
              ? 'Interactive 1D Electron Wave · Build Up the Plot Layer by Layer'
              : 'Interactive 1D Quantum Tunneling · Fire an Electron Wave at a Wall'}
          </strong>
          <span className="sciSubline">
            {mode === 'waves'
              ? 'Start with just the probability cloud, then click the Build-Up buttons below to reveal the hidden wave ripples and flow.'
              : 'Notice: when E₀ < V₀, a classical ball bounces 100%. Shrink the wall thickness L_b to watch the quantum wave tunnel straight through!'}
          </span>
        </div>
        <div className="sciBtnRow">
          <button className="sciPrimaryBtn" onClick={() => setPlaying((v) => !v)}>
            {playing ? <Pause size={13} /> : <Play size={13} />}
            {playing ? 'Pause' : 'Propagate'}
          </button>
          <button className="sciMiniBtn" onClick={() => setState((s) => stepTdseState(s, 6))}>
            <StepForward size={13} /> +Step
          </button>
          <button
            className="sciMiniBtn"
            onClick={() => {
              setPlaying(false)
              setState(createTdseState(params))
            }}
          >
            <RotateCcw size={13} /> Reset
          </button>
        </div>
      </div>

      {/* Progressive Graph Build-Up Layer Toggles */}
      <div className="sciBuildLayersBar">
        <span className="sciEnvTag"><Layers size={12} /> Build Up Graph:</span>
        <span className="sciLayerPill on">1. Probability Cloud |ψ|²</span>
        <button
          className={'sciLayerPill' + (showRipples ? ' on' : '')}
          onClick={() => setShowRipples((v) => !v)}
        >
          {showRipples ? '✓ ' : '+ '}2. Wave Ripples Re(ψ)
        </button>
        <button
          className={'sciLayerPill' + (showFlow ? ' on' : '')}
          onClick={() => setShowFlow((v) => !v)}
        >
          {showFlow ? '✓ ' : '+ '}3. Flow Velocity J(x)
        </button>
      </div>

      <canvas ref={canvasRef} width={920} height={245} className="sciTdseCanvas" />

      {/* Plain-English Live Metrics */}
      {mode === 'waves' ? (
        <div className="sciReadoutStrip">
          <span>Wavelength λ: <code>{wavelengthNm.toFixed(2)} nm</code></span>
          <span>Wave Tightness k = 2π/λ: <code>{kInvNm.toFixed(2)} rad/nm</code></span>
          <span>Wave Speed v_g: <code>{speedNmPerFs.toFixed(2)} nm/fs</code></span>
          <span>Time t: <code>{state.timeFs.toFixed(1)} fs</code></span>
        </div>
      ) : (
        <div className="sciReadoutStrip">
          <span>
            Classical Prediction:{' '}
            <code style={{ color: belowWall ? '#ffbe6b' : '#5ef5d8' }}>
              {belowWall ? '0.0% (Blocked — E₀ < V₀)' : '100% (Over wall)'}
            </code>
          </span>
          <span>
            Quantum Tunneled (T):{' '}
            <code style={{ color: '#5ef5d8' }}>{(state.transmittedProb * 100).toFixed(1)}%</code>
          </span>
          <span>Reflected (R): <code>{(state.reflectedProb * 100).toFixed(1)}%</code></span>
          <span>Time t: <code>{state.timeFs.toFixed(1)} fs</code></span>
        </div>
      )}

      {/* Clean Focused Controls (ONLY the controls relevant to THIS step!) */}
      <div className={mode === 'waves' ? 'sciSliders' : 'sciThreeSliders'} style={{ marginTop: 12 }}>
        <label>
          <span>
            Electron Kinetic Energy E₀ (tighter ripples &amp; faster speed){' '}
            <code>{params.kineticEv.toFixed(2)} eV</code>
          </span>
          <input
            type="range"
            min={0.06}
            max={0.50}
            step={0.02}
            value={params.kineticEv}
            onChange={(e) => updateParam({ kineticEv: Number(e.target.value) })}
          />
        </label>
        {mode === 'tunneling' && (
          <>
            <label>
              <span>Wall Height V₀ <code>{params.barrierEv.toFixed(2)} eV</code></span>
              <input
                type="range"
                min={0.14}
                max={0.55}
                step={0.02}
                value={params.barrierEv}
                onChange={(e) => updateParam({ barrierEv: Number(e.target.value) })}
              />
            </label>
            <label>
              <span>Wall Thickness L_b (shrink to boost tunneling!) <code>{params.barrierWidthNm.toFixed(2)} nm</code></span>
              <input
                type="range"
                min={0.4}
                max={2.4}
                step={0.1}
                value={params.barrierWidthNm}
                onChange={(e) => updateParam({ barrierWidthNm: Number(e.target.value) })}
              />
            </label>
          </>
        )}
      </div>
    </div>
  )
}
