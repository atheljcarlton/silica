// Transistor2Tetris / Silica — Frontier Multiscale Semiconductor Physics Laboratory
//
// Zero hidden layers from quantum wavepackets to the 92.9M-MOSFET Hack Computer:
//   1. 2D Wave Sandbox (2D Split-Step FFT TDSE: Bragg Bandgaps, Paint-a-Device, Gate Tunneling + 1D CN TDSE)
//   2. Bands & 3D BZ   (Push Atoms Together sp³ Band Opening + Linked 3D Truncated-Octahedron BZ ↔ 3D Bloch Crystal)
//   3. Substitution    (3D DFT/TB Doped Crystal Comparison + 216-Atom Phosphorus Donor Bohr-Radius ARPACK)
//   4. Bloch & Holes   (Negative Effective Mass m*<0, Bloch Oscillations, Exact N−1 Valence-Sea Hole Proof, PySCF)
//   5. NEGF & Ohm's Law(Open-System RGF NEGF + Büttiker Electron–Phonon Dephasing Probes + R(L) Ohm's Law Sweep)
//   6. P–N Formation   ("Snap Two Crystals Together" Transient Poisson–SG + Hoverable Drift vs Diffusion Causal View)
//   7. TCAD & FinFET   (Paintable 2D MOSFET + Virtual Multimeter + 3D Planar/FinFET/GAA + CMOS MNA + Full-Die Microscope)

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  Atom,
  Cpu,
  FlaskConical,
  Layers,
  Magnet,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  Waves,
  X,
} from 'lucide-react'
import { detectHardware, tdseObservablesWebGPU } from '../gpu/webgpuEngine'
import {
  computeOhmsLawLengthSweep,
  DEFAULT_NEGF_PARAMS,
  solveNegfTransport,
  type NegfImpurity,
  type NegfParams,
} from '../physics/negf'
import {
  createTdseState,
  DEFAULT_TDSE_PARAMS,
  stepTdseState,
  type PotentialPreset,
  type TdseParams,
  type TdseState,
} from '../physics/tdse'
import type { Tdse2DState } from '../physics/tdse2d'
import type { BlochHoleSnapshot } from '../physics/blochHoles'
import type { PnTransientState } from '../physics/pnTransient'
import type { TcadSolution } from '../physics/tcadSculptor'
import type { CmosInverterResult } from '../physics/cmosCircuit'
import {
  getGlobalPhysicsEnv,
  getMicroscopeTarget,
  setGlobalPhysicsEnv,
  setMicroscopeTarget,
  subscribeMicroscopeTarget,
  subscribePhysicsEnv,
  type GlobalPhysicsEnv,
  type MicroscopeTarget,
} from '../physics/materials'
import {
  loadSolvedMysteries,
  saveSolvedMysteries,
  type MysteryLabTarget,
} from '../physics/mysteries'
import {
  checkPythonBackend,
  verifyNegfWithPython,
  type CrossBackendComparison,
  type PythonBackendHealth,
} from '../backends/pythonClient'
import type { EquationTerm, ExplorationDepth, HardwareCapabilities } from '../types'
import { UniversalInspector } from './UniversalInspector'
import { WaveSandbox2D } from './WaveSandbox2D'
import { BrillouinBlochView } from '../viz/BrillouinBlochView'
import { BlochHolesLab } from './BlochHolesLab'
import { PnTransientLab } from './PnTransientLab'
import { TcadSculptorLab } from './TcadSculptorLab'
import { DonorSupercellCard } from './DonorSupercellCard'
import { PhysicsMysteriesBar } from './PhysicsMysteriesBar'
import { Guide } from '../guide/Guide'
import { Bands,LinkedStudy } from '../experiment/Microscopic'
import { Devices } from '../experiment/Devices'
import { Comparison } from '../experiment/Comparison'
import './sciencelab.css'

type LabModuleId = MysteryLabTarget

const LAB_MODULES: Array<{
  id: LabModuleId
  title: string
  scale: string
  icon: React.ComponentType<{ size?: number }>
}> = [
  { id: 'sandbox2d', title: 'Wave Sandbox', scale: '2D/1D TDSE', icon: Waves },
  { id: 'bands', title: 'Bands & 3D BZ', scale: 'sp³d⁵s* · Bloch', icon: Atom },
  { id: 'crystal', title: 'Substitution', scale: 'DFT · 216-Atom', icon: Cpu },
  { id: 'bloch', title: 'Bloch & Holes', scale: 'm*<0 · Sea Proof', icon: Magnet },
  { id: 'negf', title: 'NEGF & Ohm’s Law', scale: 'Büttiker Probes', icon: Activity },
  { id: 'pn', title: 'P–N Formation', scale: 'Transient PDE', icon: FlaskConical },
  { id: 'transistor', title: 'TCAD & FinFET', scale: '2D/3D → CMOS', icon: Layers },
]

/**
 * Interactive Space-Energy LDOS A(x, E) Heatmap for Open-System NEGF Transport,
 * now also overlaying the Büttiker local electrochemical potential μ(x) across the channel!
 */
function NegfLdosCanvas({
  res,
  onClickSite,
}: {
  res: ReturnType<typeof solveNegfTransport>
  onClickSite: (site: number) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const cvs = canvasRef.current
    if (!cvs) return
    const ctx = cvs.getContext('2d')
    if (!ctx) return
    const W = cvs.width
    const H = cvs.height
    const nE = res.energiesEv.length
    const N = res.xNm.length
    const padL = 44
    const padR = 14
    const padT = 14
    const padB = 26
    const plotW = W - padL - padR
    const plotH = H - padT - padB

    ctx.fillStyle = '#0b0e18'
    ctx.fillRect(0, 0, W, H)

    let maxLdos = 1e-6
    for (let i = 0; i < res.ldosMap.length; i++) {
      if (res.ldosMap[i] > maxLdos) maxLdos = res.ldosMap[i]
    }
    const off = document.createElement('canvas')
    off.width = N
    off.height = nE
    const octx = off.getContext('2d')!
    const img = octx.createImageData(N, nE)
    for (let k = 0; k < nE; k++) {
      const row = nE - 1 - k
      for (let i = 0; i < N; i++) {
        const val = res.ldosMap[k * N + i]
        const norm = Math.log1p(14 * (val / maxLdos)) / Math.log(15)
        const p = (row * N + i) * 4
        img.data[p] = Math.round(12 + 240 * Math.pow(norm, 2.0))
        img.data[p + 1] = Math.round(16 + 218 * Math.pow(norm, 0.95))
        img.data[p + 2] = Math.round(38 + 185 * Math.sin(norm * Math.PI * 0.85))
        img.data[p + 3] = 255
      }
    }
    octx.putImageData(img, 0, 0)
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(off, padL, padT, plotW, plotH)

    const eMin = res.energiesEv[0]
    const eMax = res.energiesEv[nE - 1]
    const mapX = (i: number) => padL + (i / Math.max(1, N - 1)) * plotW
    const mapY = (e: number) => padT + (1 - (e - eMin) / Math.max(1e-6, eMax - eMin)) * plotH

    // Channel potential profile U(x)
    ctx.strokeStyle = '#ffcb6b'
    ctx.lineWidth = 2.1
    ctx.beginPath()
    for (let i = 0; i < N; i++) {
      const x = mapX(i)
      const y = Math.max(padT, Math.min(padT + plotH, mapY(res.potentialEv[i])))
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()

    // Local Büttiker electrochemical potential μ(x): flat step in ballistic mode -> linear Ohmic ramp with scattering!
    ctx.setLineDash([4, 3])
    ctx.strokeStyle = '#66ff99'
    ctx.lineWidth = 1.9
    ctx.beginPath()
    for (let i = 0; i < N; i++) {
      const x = mapX(i)
      const y = Math.max(padT, Math.min(padT + plotH, mapY(res.localMuEv[i])))
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
    ctx.setLineDash([])

    // Impurity markers
    for (const d of res.params.impurities) {
      const x = mapX(d.site)
      ctx.fillStyle = d.species === 'P' ? '#ffb84d' : '#f468a2'
      ctx.beginPath()
      ctx.arc(x, padT + plotH - 8, 5, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#090c14'
      ctx.font = '700 8px "IBM Plex Mono", monospace'
      ctx.textAlign = 'center'
      ctx.fillText(d.species, x, padT + plotH - 5.5)
    }

    ctx.strokeStyle = '#38405e'
    ctx.lineWidth = 1
    ctx.strokeRect(padL, padT, plotW, plotH)
    ctx.fillStyle = '#9aa3c2'
    ctx.font = '500 10px "IBM Plex Mono", monospace'
    ctx.textAlign = 'right'
    ctx.fillText(`${eMax.toFixed(2)}`, padL - 5, padT + 9)
    ctx.fillText(`${((eMin + eMax) * 0.5).toFixed(2)}`, padL - 5, padT + plotH * 0.5 + 3)
    ctx.fillText(`${eMin.toFixed(2)}`, padL - 5, padT + plotH)
    ctx.textAlign = 'center'
    ctx.fillText(
      `Position x [0 … ${res.xNm[N - 1].toFixed(1)} nm] · Green dashed = local μ(x) (click to dope P/B)`,
      padL + plotW / 2,
      H - 7,
    )
  }, [res])

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const frac = ((e.clientX - rect.left) / rect.width - 44 / 520) / ((520 - 58) / 520)
    const site = Math.max(3, Math.min(res.xNm.length - 4, Math.round(frac * (res.xNm.length - 1))))
    onClickSite(site)
  }

  return (
    <canvas
      ref={canvasRef}
      width={520}
      height={260}
      className="sciLdosCanvas"
      onClick={handleClick}
      title="Click along the silicon channel to insert/cycle a Phosphorus donor (P) or Boron acceptor (B)"
    />
  )
}

/**
 * Interactive 1D TDSE Wavepacket Canvas (available inside Wave Sandbox -> 1D Crank–Nicolson mode).
 */
function TdseCanvas({
  state,
  showComponents,
  showCurrent,
}: {
  state: TdseState
  showComponents: boolean
  showCurrent: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const cvs = canvasRef.current
    if (!cvs) return
    const ctx = cvs.getContext('2d')
    if (!ctx) return
    const W = cvs.width
    const H = cvs.height
    const padL = 54
    const padR = 16
    const padT = 18
    const padB = 28
    const plotW = W - padL - padR
    const plotH = H - padT - padB
    const N = state.xNm.length
    const L = state.params.lengthNm

    ctx.fillStyle = '#0b0e18'
    ctx.fillRect(0, 0, W, H)

    const mapX = (x: number) => padL + (x / L) * plotW
    const vScale = Math.max(0.45, state.params.barrierEv * 1.45, state.params.kineticEv * 1.6)
    const mapY = (v: number) => padT + plotH - (v / vScale) * plotH

    ctx.fillStyle = 'rgba(255, 190, 107, 0.16)'
    ctx.strokeStyle = '#ffbe6b'
    ctx.lineWidth = 1.8
    ctx.beginPath()
    ctx.moveTo(padL, padT + plotH)
    for (let i = 0; i < N; i++) {
      ctx.lineTo(mapX(state.xNm[i]), Math.max(padT, mapY(state.potentialEv[i])))
    }
    ctx.lineTo(padL + plotW, padT + plotH)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    let maxRho = 0.05
    for (let i = 0; i < N; i++) if (state.probDensity[i] > maxRho) maxRho = state.probDensity[i]
    const rhoScale = Math.max(maxRho * 1.15, 0.32)

    const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH)
    grad.addColorStop(0, 'rgba(85, 245, 222, 0.55)')
    grad.addColorStop(1, 'rgba(85, 245, 222, 0.03)')
    ctx.fillStyle = grad
    ctx.strokeStyle = '#55f5de'
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.moveTo(padL, padT + plotH)
    for (let i = 0; i < N; i++) {
      const y = padT + plotH - (state.probDensity[i] / rhoScale) * (plotH * 0.88)
      ctx.lineTo(mapX(state.xNm[i]), y)
    }
    ctx.lineTo(padL + plotW, padT + plotH)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    if (showComponents) {
      const ampScale = Math.sqrt(rhoScale) * 1.15
      const yMid = padT + plotH * 0.62
      ctx.strokeStyle = 'rgba(130, 178, 255, 0.8)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      for (let i = 0; i < N; i++) {
        const y = yMid - (state.psiRe[i] / ampScale) * (plotH * 0.34)
        if (i === 0) ctx.moveTo(mapX(state.xNm[i]), y)
        else ctx.lineTo(mapX(state.xNm[i]), y)
      }
      ctx.stroke()
    }

    if (showCurrent) {
      let maxJ = 1e-4
      for (let i = 0; i < N; i++) if (Math.abs(state.probCurrent[i]) > maxJ) maxJ = Math.abs(state.probCurrent[i])
      const yBase = padT + plotH * 0.5
      ctx.strokeStyle = '#66ff99'
      ctx.lineWidth = 1.4
      ctx.beginPath()
      for (let i = 0; i < N; i++) {
        const y = yBase - (state.probCurrent[i] / maxJ) * (plotH * 0.25)
        if (i === 0) ctx.moveTo(mapX(state.xNm[i]), y)
        else ctx.lineTo(mapX(state.xNm[i]), y)
      }
      ctx.stroke()
    }

    ctx.strokeStyle = '#38405e'
    ctx.strokeRect(padL, padT, plotW, plotH)
    ctx.fillStyle = '#9aa3c2'
    ctx.font = '500 10px "IBM Plex Mono", monospace'
    ctx.fillText(`t = ${state.timeFs.toFixed(2)} fs · ⟨H⟩ = ${state.expectEnergyEv.toFixed(3)} eV`, padL + 10, padT + 15)
  }, [state, showComponents, showCurrent])

  return <canvas ref={canvasRef} width={660} height={270} className="sciTdseCanvas" />
}

function ActiveTermPill({
  equations,
  activeTermId,
  onClear,
}: {
  equations: EquationTerm[]
  activeTermId: string | null
  onClear: () => void
}) {
  if (!activeTermId) return null
  const term = equations.find((t) => t.id === activeTermId)
  if (!term) return null
  const accent = term.highlightColor || '#55f5de'
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        flexWrap: 'wrap',
        padding: '7px 11px',
        borderRadius: 8,
        background: '#131b30',
        border: '1px solid #2b3a63',
        borderLeft: `3px solid ${accent}`,
        fontSize: 12,
        color: '#dce4fb',
      }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, color: accent }}>
        <span style={{ width: 7, height: 7, borderRadius: '50%', background: accent, display: 'inline-block' }} />
        <code>{term.symbol}</code>
      </span>
      <strong style={{ fontFamily: '"IBM Plex Mono", monospace', color: '#f3f7ff' }}>{term.value}</strong>
      <span style={{ color: '#9aa6c9', flex: 1, minWidth: 160 }}>{term.meaning}</span>
      <button
        type="button"
        className="sciMiniBtn"
        onClick={onClear}
        aria-label="Clear highlighted equation term"
        style={{ padding: '2px 6px' }}
      >
        <X size={12} />
      </button>
    </div>
  )
}

type LabProps={
  onDownload:(name:string,content:string)=>void
  onOpenChip?:(id:string)=>void
  onOpenFullDie?:()=>void
}
// Keep the learner's current measurement intact while they inspect a full instrument.
// Only mount the sandbox (and its independent numerical backends) on demand.
export function ScienceLab(props:LabProps){
  const [active,select]=useState<LabModuleId|null>(()=>getMicroscopeTarget()?'transistor':null)
  const [mounted,keep]=useState(!active)
  const [desk,inspect]=useState('')
  const back=()=>{select(null);inspect('');keep(true)}
  const open=(id:LabModuleId,lesson?:string)=>{
    const custom=['heat','hole','bond','split','gate','channel','bias','balance','junction']
    if(lesson&&custom.includes(lesson))inspect(lesson)
    else select(id)
  }
  useEffect(()=>{
    const sync=()=>{
      if(getMicroscopeTarget()){
        inspect('')
        select('transistor')
      }
    }
    sync()
    return subscribeMicroscopeTarget(sync)
  },[])
  return <>
    {mounted&&<div className="sciShell" style={{display:active||desk?'none':'flex'}}><Guide {...props} explore={open}/></div>}
    {active&&<Sandbox {...props} start={active} back={back}/>}
    {desk&&<div className="sciShell">
      <div className="sciTopBar"><div className="sciSegBtns"><button className="on" onClick={back}>← Guided course</button>
        <button onClick={()=>{select(['gate','channel'].includes(desk)?'transistor':['junction','balance','bias'].includes(desk)?'pn':desk==='heat'?'crystal':desk==='hole'?'bloch':'bands');inspect('')}}>More experiments →</button></div>
        <span>Independent parameters · Return to resume your measurement</span>
      </div>
      {['heat','hole'].includes(desk)?<LinkedStudy thermal={desk==='heat'}/>:['bond','split'].includes(desk)?<Bands/>:<Devices initial={desk==='gate'?'Capacitor':desk==='channel'?'NMOS':'PN'}/>}
    </div>}
  </>
}

function Sandbox({start,back,
  onDownload,
  onOpenChip,
  onOpenFullDie,
}: LabProps & {start:LabModuleId,back:()=>void}) {
  // Synchronized Global Material/Temp/Oxide & Full-Die Microscope Bridge!
  const [globalEnv, setGlobalEnvState] = useState<GlobalPhysicsEnv>(() => getGlobalPhysicsEnv())
  const [microTarget, setMicroTargetState] = useState<MicroscopeTarget | null>(() => getMicroscopeTarget())

  const [activeLab, setActiveLab] = useState<LabModuleId>(start)
  const [depth, setDepth] = useState<ExplorationDepth>('guided')
  const [hardware, setHardware] = useState<HardwareCapabilities | null>(null)
  const [pythonHealth, setPythonHealth] = useState<PythonBackendHealth>({ online: false })
  const [activeTermId, setActiveTermId] = useState<string | null>(null)
  const [solvedMysteries, setSolvedMysteries] = useState<Record<string, boolean>>(() => loadSolvedMysteries())

  const markMysterySolved = useCallback((id: string) => {
    setSolvedMysteries((prev) => {
      if (prev[id]) return prev
      const next = { ...prev, [id]: true }
      saveSolvedMysteries(next)
      return next
    })
  }, [])

  useEffect(() => {
    const unsubEnv = subscribePhysicsEnv(() => setGlobalEnvState(getGlobalPhysicsEnv()))
    const unsubMic = subscribeMicroscopeTarget(() => {
      const t = getMicroscopeTarget()
      setMicroTargetState(t)
      if (t) {
        setTransistorMode('sculptor')
        setActiveLab('transistor')
      }
    })
    return () => {
      unsubEnv()
      unsubMic()
    }
  }, [])

  useEffect(() => {
    detectHardware().then(setHardware)
  }, [])

  // ---- Wave Sandbox (2D Split-Step FFT + 1D Crank–Nicolson toggle) ----
  const [waveDim, setWaveDim] = useState<'2d' | '1d'>('2d')
  const [tdse2dState, setTdse2dState] = useState<Tdse2DState | null>(null)
  const [tdseParams, setTdseParams] = useState<TdseParams>(DEFAULT_TDSE_PARAMS)
  const [tdseState, setTdseState] = useState<TdseState>(() => createTdseState(DEFAULT_TDSE_PARAMS))
  const [tdsePlaying, setTdsePlaying] = useState(false)
  const [showPsiComp, setShowPsiComp] = useState(true)
  const [showProbJ, setShowProbJ] = useState(true)
  const [gpuTdseCheck, setGpuTdseCheck] = useState<{
    gpuTimeMs: number
    maxDiff: number
    backendLabel: string
  } | null>(null)

  const resetTdse = useCallback((next: TdseParams) => {
    setTdsePlaying(false)
    setTdseParams(next)
    setTdseState(createTdseState(next))
  }, [])

  useEffect(() => {
    if (!tdsePlaying || activeLab !== 'sandbox2d' || waveDim !== '1d') return
    let raf = 0
    const tick = () => {
      setTdseState((cur) => stepTdseState(cur, 3))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [tdsePlaying, activeLab, waveDim])

  useEffect(() => {
    if (activeLab !== 'sandbox2d' || waveDim !== '1d' || !hardware?.webgpu) return
    let cancelled = false
    const re32 = Float32Array.from(tdseState.psiRe)
    const im32 = Float32Array.from(tdseState.psiIm)
    const hbarOverM = (2 * 0.0380998212) / (tdseState.params.mEffRatio * 0.6582119569)
    tdseObservablesWebGPU(re32, im32, tdseState.dxNm, hbarOverM).then((res) => {
      if (cancelled || !res) return
      let maxDiff = 0
      for (let i = 0; i < tdseState.probDensity.length; i++) {
        const d = Math.abs(res.prob[i] - tdseState.probDensity[i])
        if (d > maxDiff) maxDiff = d
      }
      setGpuTdseCheck({
        gpuTimeMs: res.gpuKernelMs,
        maxDiff,
        backendLabel: `WGSL tdseObservablesWebGPU (FP32, ∫|ψ|²dx = ${res.norm.toFixed(6)})`,
      })
    })
    return () => {
      cancelled = true
    }
  }, [activeLab, waveDim, hardware?.webgpu, tdseState.stepCount])

  // ---- Crystal Substitution + 216-Atom Donor sub-view ----
  const [crystalSub, setCrystalSub] = useState<'dft' | 'donor216'>('dft')

  // ---- Bloch & Holes Inspector Snapshot ----
  const [blochSnap, setBlochSnap] = useState<BlochHoleSnapshot | null>(null)

  // ---- Transient P–N Inspector Snapshot ----
  const [pnState, setPnState] = useState<PnTransientState | null>(null)

  // ---- Open-System NEGF + Büttiker Dephasing Probes + Ohm's Law R(L) Sweep ----
  const [negfParams, setNegfParams] = useState<NegfParams>({ ...DEFAULT_NEGF_PARAMS, dephasingEv: 0 })
  const negfResult = useMemo(() => solveNegfTransport(negfParams), [negfParams])
  const ohmsSweep = useMemo(
    () => computeOhmsLawLengthSweep(negfParams.dephasingEv ?? 0, negfParams.efEv, negfParams.spacingNm, negfParams.mEffRatio),
    [negfParams.dephasingEv, negfParams.efEv, negfParams.spacingNm, negfParams.mEffRatio],
  )
  const [crossCompare, setCrossCompare] = useState<CrossBackendComparison | null>(null)
  const [crossBusy, setCrossBusy] = useState(false)

  // Track Mystery 4 (Emergence of Ohm's Law R(L) via Büttiker dephasing!)
  useEffect(() => {
    if (
      (negfParams.dephasingEv ?? 0) >= 0.06 &&
      ohmsSweep.ohmicSlopeKOhmPerNm > 0.5 &&
      ohmsSweep.linearityR2 > 0.95
    ) {
      markMysterySolved('ohms-law-emergence')
    }
  }, [negfParams.dephasingEv, ohmsSweep.ohmicSlopeKOhmPerNm, ohmsSweep.linearityR2, markMysterySolved])

  const toggleNegfImpurity = useCallback((site: number) => {
    setNegfParams((prev) => {
      const existing = prev.impurities.find((d) => Math.abs(d.site - site) <= 1)
      let nextImps: NegfImpurity[]
      if (!existing) {
        nextImps = [...prev.impurities, { site, species: 'P', strengthEv: 0.24, screeningNm: 1.1 }]
      } else if (existing.species === 'P') {
        nextImps = prev.impurities.map((d) => (d === existing ? { ...d, species: 'B', strengthEv: 0.24 } : d))
      } else {
        nextImps = prev.impurities.filter((d) => d !== existing)
      }
      return { ...prev, impurities: nextImps }
    })
    setCrossCompare(null)
  }, [])

  const runNegfCrossCheck = useCallback(async () => {
    setCrossBusy(true)
    const health = await checkPythonBackend()
    setPythonHealth(health)
    if (health.online) {
      const cmp = await verifyNegfWithPython(negfResult)
      setCrossCompare(cmp)
    } else {
      setCrossCompare(null)
    }
    setCrossBusy(false)
  }, [negfResult])

  // ---- TCAD & CMOS Inspector State ----
  const [transistorMode, setTransistorMode] = useState<'sculptor' | 'finfet' | 'cmos'>('sculptor')
  const [tcadSol, setTcadSol] = useState<TcadSolution | null>(null)
  const [cmosResult, setCmosResult] = useState<CmosInverterResult | null>(null)

  const handleCmosResult = useCallback((res: CmosInverterResult) => {
    setCmosResult(res)
    setTransistorMode('cmos')
  }, [])

  const handleTransistorPaneClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const btn = (e.target as HTMLElement | null)?.closest('button')
    if (!btn) return
    const text = btn.textContent || ''
    if (text.includes('CMOS Inverter MNA')) setTransistorMode('cmos')
    else if (text.includes('FinFET') || text.includes('GAA Nanosheet')) setTransistorMode('finfet')
    else if (text.includes('TCAD Sculptor')) setTransistorMode('sculptor')
  }, [])

  const transistorInspector =
    transistorMode === 'cmos' && cmosResult ? cmosResult : tcadSol ?? cmosResult

  useEffect(() => {
    setActiveTermId(null)
  }, [activeLab, waveDim, transistorMode])

  const handleExportActiveJson = useCallback(() => {
    if (activeLab === 'sandbox2d' && waveDim === '2d' && tdse2dState) {
      onDownload(
        'silica-tdse2d-experiment.json',
        JSON.stringify(
          {
            provenance: tdse2dState.provenance,
            params: tdse2dState.params,
            timeFs: tdse2dState.timeFs,
            norm: tdse2dState.norm,
            braggRatio: tdse2dState.braggWavevectorRatio,
            leftProb: tdse2dState.leftProb,
            rightProb: tdse2dState.rightProb,
            checks: tdse2dState.diagnostics.checks,
          },
          null,
          2,
        ),
      )
    } else if (activeLab === 'sandbox2d' && waveDim === '1d') {
      onDownload(
        'silica-tdse1d-experiment.json',
        JSON.stringify(
          {
            provenance: tdseState.provenance,
            params: tdseState.params,
            timeFs: tdseState.timeFs,
            transmittedProb: tdseState.transmittedProb,
            reflectedProb: tdseState.reflectedProb,
            normDrift: tdseState.normDrift,
            checks: tdseState.diagnostics.checks,
          },
          null,
          2,
        ),
      )
    } else if (activeLab === 'bloch' && blochSnap) {
      onDownload(
        'silica-bloch-holes.json',
        JSON.stringify(
          {
            provenance: blochSnap.provenance,
            checks: blochSnap.diagnostics.checks,
            equations: blochSnap.equations,
          },
          null,
          2,
        ),
      )
    } else if (activeLab === 'negf') {
      onDownload(
        'silica-negf-ohms-law.json',
        JSON.stringify(
          {
            provenance: negfResult.provenance,
            params: negfResult.params,
            currentUa: negfResult.currentUa,
            conductanceG0: negfResult.conductanceG0,
            ohmsLawSlopeKOhmPerNm: ohmsSweep.ohmicSlopeKOhmPerNm,
            linearityR2: ohmsSweep.linearityR2,
            checks: negfResult.diagnostics.checks,
          },
          null,
          2,
        ),
      )
    } else if (activeLab === 'pn' && pnState) {
      onDownload(
        'silica-pn-transient.json',
        JSON.stringify(
          {
            provenance: pnState.provenance,
            params: pnState.params,
            timePs: pnState.timePs,
            builtInPotentialV: pnState.builtInPotentialV,
            analyticalVbiV: pnState.analyticalVbiV,
            measuredDepletionUm: pnState.measuredDepletionUm,
            checks: pnState.diagnostics.checks,
          },
          null,
          2,
        ),
      )
    } else if (activeLab === 'transistor' && transistorMode === 'cmos' && cmosResult) {
      onDownload(
        'silica-cmos-inverter.json',
        JSON.stringify(
          {
            provenance: cmosResult.provenance,
            vtc: {
              vdd: cmosResult.vtc.vdd,
              vmV: cmosResult.vtc.vmV,
              maxGain: cmosResult.vtc.maxGain,
              nmhV: cmosResult.vtc.nmhV,
              nmlV: cmosResult.vtc.nmlV,
            },
            checks: cmosResult.diagnostics.checks,
          },
          null,
          2,
        ),
      )
    } else if (activeLab === 'transistor' && tcadSol) {
      onDownload(
        'silica-tcad-experiment.json',
        JSON.stringify(
          {
            provenance: tcadSol.provenance,
            params: tcadSol.params,
            idMaPerUm: tcadSol.idMaPerUm,
            diblMvPerV: tcadSol.diblMvPerV,
            subthresholdSwingMvDec: tcadSol.subthresholdSwingMvDec,
            iGateUaPerUm: tcadSol.iGateUaPerUm,
            checks: tcadSol.diagnostics.checks,
          },
          null,
          2,
        ),
      )
    }
  }, [activeLab, waveDim, tdse2dState, tdseState, blochSnap, negfResult, ohmsSweep, pnState, transistorMode, cmosResult, tcadSol, onDownload])

  // NEGF T(E) & R(L) Ohm's Law SVG helpers
  const negfTransmissionSvg = useMemo(() => {
    const w = 290
    const h = 152
    const padL = 34
    const padR = 12
    const padT = 12
    const padB = 24
    const nE = negfResult.energiesEv.length
    const eMin = negfResult.energiesEv[0]
    const eMax = negfResult.energiesEv[nE - 1]
    const px = (e: number) => padL + ((e - eMin) / Math.max(1e-6, eMax - eMin)) * (w - padL - padR)
    const py = (t: number) => h - padB - Math.max(0, Math.min(1, t)) * (h - padT - padB)
    const tPath = Array.from(
      negfResult.transmission,
      (v, i) => `${i ? 'L' : 'M'}${px(negfResult.energiesEv[i]).toFixed(1)} ${py(v).toFixed(1)}`,
    ).join(' ')
    const tEffPath = Array.from(
      negfResult.dephasedTransmission,
      (v, i) => `${i ? 'L' : 'M'}${px(negfResult.energiesEv[i]).toFixed(1)} ${py(v).toFixed(1)}`,
    ).join(' ')
    return { w, h, padL, padR, padT, padB, px, py, tPath, tEffPath }
  }, [negfResult])

  const ohmsSvg = useMemo(() => {
    const w = 290
    const h = 152
    const padL = 38
    const padR = 12
    const padT = 12
    const padB = 24
    const L = ohmsSweep.lengthsNm
    const lMin = L[0]
    const lMax = L[L.length - 1] || 10
    let rMax = 22
    for (let i = 0; i < ohmsSweep.diffusiveR_kOhm.length; i++) {
      if (ohmsSweep.diffusiveR_kOhm[i] > rMax) rMax = ohmsSweep.diffusiveR_kOhm[i]
    }
    rMax *= 1.12
    const px = (x: number) => padL + ((x - lMin) / Math.max(1e-6, lMax - lMin)) * (w - padL - padR)
    const py = (r: number) => h - padB - (r / rMax) * (h - padT - padB)
    const balPath = Array.from(
      ohmsSweep.ballisticR_kOhm,
      (r, i) => `${i ? 'L' : 'M'}${px(L[i]).toFixed(1)} ${py(r).toFixed(1)}`,
    ).join(' ')
    const difPath = Array.from(
      ohmsSweep.diffusiveR_kOhm,
      (r, i) => `${i ? 'L' : 'M'}${px(L[i]).toFixed(1)} ${py(r).toFixed(1)}`,
    ).join(' ')
    return { w, h, padL, padR, padT, padB, rMax, balPath, difPath }
  }, [ohmsSweep])

  const showInspector =
    activeLab === 'sandbox2d' ||
    activeLab === 'bloch' ||
    activeLab === 'negf' ||
    activeLab === 'pn' ||
    activeLab === 'transistor'

  return (
    <div className="sciShell">

      <div className="sciTopBar">
        <div className="sciTopLeft">
          {/* Primary Mode Switch: Linear Zero-Prerequisite Course vs Open Research Sandbox */}
          <div className="sciModeSwitch" role="group" aria-label="Laboratory Mode">
            <button onClick={back}>← Guided course</button>
          </div>

          {(
            <div className="sciLabTabs" role="tablist" aria-label="Semiconductor Physics Laboratories">
              {LAB_MODULES.map((m) => {
                const Icon = m.icon
                const active = activeLab === m.id
                return (
                  <button
                    key={m.id}
                    role="tab"
                    aria-selected={active}
                    className={'sciLabTab' + (active ? ' active' : '')}
                    onClick={() => setActiveLab(m.id)}
                  >
                    <Icon size={15} />
                    <div>
                      <strong>{m.title}</strong>
                      <span>{m.scale}</span>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="sciTopRight">
          {showInspector && (
            <div className="sciDepthSwitch" role="group" aria-label="Exploration depth">
              {(
                [
                  ['guided', 'Guided'],
                  ['mathematical', 'Mathematical'],
                  ['research', 'Research & Debug'],
                ] as const
              ).map(([k, lbl]) => (
                <button key={k} className={depth === k ? 'on' : ''} onClick={() => setDepth(k)}>
                  {lbl}
                </button>
              ))}
            </div>
          )}

          <div className="sciHwPill" title="Detected numerical compute backends">
            <Cpu size={13} />
            <span>{hardware?.webgpu ? 'WebGPU · CPU FP64' : 'FP64 CPU'}</span>
            {pythonHealth.online && <em className="sciPyDot">SciPy</em>}
          </div>
        </div>
      </div>

      {/* Shared Global Silicon Physics Strip + 8 Guided Physics Mysteries */}
          {activeLab!=='crystal'&&<PhysicsMysteriesBar
            solved={solvedMysteries}
            activeLab={activeLab}
            env={globalEnv}
            onChangeEnv={(patch) => setGlobalPhysicsEnv(patch)}
            onJumpLab={setActiveLab}
            onOpenChip={onOpenChip}
            onOpenFullDie={onOpenFullDie}
          />}

      {/* LAB 1: 2D QUANTUM WAVE SANDBOX (+ 1D CRANK-NICOLSON TOGGLE) */}
      {activeLab === 'sandbox2d' && (
        <div className="sciWorkspace">
          <div className="sciMainPane">
            <div className="sciSegBtns">
              <button className={waveDim === '2d' ? 'on' : ''} onClick={() => setWaveDim('2d')}>
                2D Quantum Wave Sandbox (Bragg, Paint-a-Device, Phase &amp; J)
              </button>
              <button className={waveDim === '1d' ? 'on' : ''} onClick={() => setWaveDim('1d')}>
                1D Crank–Nicolson TDSE (Analytical Gaussian &amp; WebGPU Check)
              </button>
            </div>
            <ActiveTermPill
              equations={waveDim === '2d' ? (tdse2dState?.equations ?? []) : tdseState.equations}
              activeTermId={activeTermId}
              onClear={() => setActiveTermId(null)}
            />

            {waveDim === '2d' ? (
              <WaveSandbox2D
                depth={depth}
                onStateChange={setTdse2dState}
                onSolveMystery={markMysterySolved}
              />
            ) : (
              <>
                <div className="sciCard">
                  <div className="sciPlotHead">
                    <div>
                      <strong>Unitary 1D Crank–Nicolson TDSE · Tunneling &amp; Analytical Validation</strong>
                    </div>
                    <div className="sciBtnRow">
                      <button className="sciPrimaryBtn" onClick={() => setTdsePlaying((v) => !v)}>
                        {tdsePlaying ? <Pause size={13} /> : <Play size={13} />}
                        {tdsePlaying ? 'Pause' : 'Propagate'}
                      </button>
                      <button className="sciMiniBtn" onClick={() => setTdseState((s) => stepTdseState(s, 5))}>
                        <StepForward size={13} /> +5 Steps
                      </button>
                      <button className="sciMiniBtn" onClick={() => resetTdse(tdseParams)}>
                        <RotateCcw size={13} /> Reset
                      </button>
                    </div>
                  </div>
                  <TdseCanvas state={tdseState} showComponents={showPsiComp} showCurrent={showProbJ} />
                  <div className="sciReadoutStrip">
                    <span>Transmitted T: <code>{(tdseState.transmittedProb * 100).toFixed(2)}%</code></span>
                    <span>Reflected R: <code>{(tdseState.reflectedProb * 100).toFixed(2)}%</code></span>
                    <span>Norm drift: <code>{tdseState.normDrift.toExponential(1)}</code></span>
                  </div>
                </div>
                <div className="sciCard">
                  <div className="sciPlotHead">
                    <strong>1D Potential Presets</strong>
                    <div className="sciSegBtns">
                      {(
                        [
                          ['barrier', 'Single Barrier'],
                          ['double-barrier', 'Double-Barrier RTD'],
                          ['free', 'Free Packet'],
                          ['step', 'Potential Step'],
                          ['harmonic', 'Harmonic Well'],
                        ] as Array<[PotentialPreset, string]>
                      ).map(([preset, lbl]) => (
                        <button
                          key={preset}
                          className={tdseParams.preset === preset ? 'on' : ''}
                          onClick={() => resetTdse({ ...tdseParams, preset })}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="sciThreeSliders">
                    <label>
                      <span>E₀ <code>{tdseParams.kineticEv.toFixed(2)} eV</code></span>
                      <input type="range" min={0.04} max={0.55} step={0.02} value={tdseParams.kineticEv} onChange={(e) => resetTdse({ ...tdseParams, kineticEv: Number(e.target.value) })} />
                    </label>
                    <label>
                      <span>V₀ <code>{tdseParams.barrierEv.toFixed(2)} eV</code></span>
                      <input type="range" min={0.05} max={0.6} step={0.02} value={tdseParams.barrierEv} onChange={(e) => resetTdse({ ...tdseParams, barrierEv: Number(e.target.value) })} />
                    </label>
                    <label>
                      <span>Width L_b <code>{tdseParams.barrierWidthNm.toFixed(2)} nm</code></span>
                      <input type="range" min={0.4} max={3.0} step={0.1} value={tdseParams.barrierWidthNm} onChange={(e) => resetTdse({ ...tdseParams, barrierWidthNm: Number(e.target.value) })} />
                    </label>
                  </div>
                </div>
              </>
            )}
          </div>

          {waveDim === '2d' && tdse2dState && (
            <UniversalInspector
              depth={depth}
              provenance={tdse2dState.provenance}
              diagnostics={tdse2dState.diagnostics}
              equations={tdse2dState.equations}
              hardware={hardware}
              pythonHealth={pythonHealth}
              activeTermId={activeTermId}
              onSelectTerm={setActiveTermId}
              onExportJson={handleExportActiveJson}
            />
          )}
          {waveDim === '1d' && (
            <UniversalInspector
              depth={depth}
              provenance={tdseState.provenance}
              diagnostics={tdseState.diagnostics}
              equations={tdseState.equations}
              hardware={hardware}
              pythonHealth={pythonHealth}
              gpuCheck={gpuTdseCheck}
              activeTermId={activeTermId}
              onSelectTerm={setActiveTermId}
              onExportJson={handleExportActiveJson}
            />
          )}
        </div>
      )}

      {/* LAB 2: PUSH ATOMS TOGETHER & LINKED 3D BRILLOUIN ZONE <-> 3D BLOCH CRYSTAL */}
      {activeLab === 'bands' && (
        <div className="sciEmbedWrap sciScrollWrap">
          <BrillouinBlochView onSolveMystery={markMysterySolved} />
        </div>
      )}

      {/* LAB 3: 3D ATOMISTIC SUBSTITUTION (DFT/TB) + 216-ATOM DONOR BOHR RADIUS */}
      {activeLab === 'crystal' && (
        <div className="sciEmbedWrap">
          <div className="sciSubBar">
            <div className="sciSegBtns">
              <button className={crystalSub === 'dft' ? 'on' : ''} onClick={() => setCrystalSub('dft')}>
                3D Pristine vs Substitutional Doping (DFT &amp; TB-SCF)
              </button>
              <button className={crystalSub === 'donor216' ? 'on' : ''} onClick={() => setCrystalSub('donor216')}>
                216-Atom Phosphorus Donor Giant Bohr Orbit (~21 Å · Sparse ARPACK)
              </button>
            </div>
          </div>
          {crystalSub === 'dft' ? (
            <Comparison onDownload={onDownload} />
          ) : (
            <div className="sciScrollWrap">
              <DonorSupercellCard />
            </div>
          )}
        </div>
      )}

      {/* LAB 4: BLOCH OSCILLATIONS, NEGATIVE EFFECTIVE MASS & EMERGENT HOLES */}
      {activeLab === 'bloch' && (
        <div className="sciWorkspace">
          <div className="sciMainPane">
            <ActiveTermPill
              equations={blochSnap?.equations ?? []}
              activeTermId={activeTermId}
              onClear={() => setActiveTermId(null)}
            />
            <BlochHolesLab onSnapshot={setBlochSnap} onSolveMystery={markMysterySolved} />
          </div>
          {blochSnap && (
            <UniversalInspector
              depth={depth}
              provenance={blochSnap.provenance}
              diagnostics={blochSnap.diagnostics}
              equations={blochSnap.equations}
              hardware={hardware}
              pythonHealth={pythonHealth}
              activeTermId={activeTermId}
              onSelectTerm={setActiveTermId}
              onExportJson={handleExportActiveJson}
            />
          )}
        </div>
      )}

      {/* LAB 5: OPEN-SYSTEM NEGF + BÜTTIKER DEPHASING PROBES (BALLISTIC -> OHM'S LAW!) */}
      {activeLab === 'negf' && (
        <div className="sciWorkspace">
          <div className="sciMainPane">
            <ActiveTermPill
              equations={negfResult.equations}
              activeTermId={activeTermId}
              onClear={() => setActiveTermId(null)}
            />
            <div className="sciCard">
              <div className="sciPlotHead">
                <div>
                  <strong>Open-System NEGF Silicon Channel · Ballistic Quantum → Diffusive Ohm’s Law</strong>
                  {depth === 'guided' && (
                    <span className="sciSubline">
                      At Γ_φ = 0, conductance is quantized (G = 2e²/h) and independent of length L.
                      Raise electron–phonon Büttiker dephasing Γ_φ to watch local μ(x) tilt linearly
                      and Ohm’s Law R(L) ∝ L emerge from quantum scattering!
                    </span>
                  )}
                </div>
                <div className="sciMetricPills">
                  <div>
                    <span>Landauer I_D</span>
                    <strong>{negfResult.currentUa.toFixed(2)} µA</strong>
                  </div>
                  <div>
                    <span>Conductance G</span>
                    <strong>{negfResult.conductanceG0.toFixed(3)} G₀</strong>
                  </div>
                  <div>
                    <span>Mean Free Path λ</span>
                    <strong>
                      {Number.isFinite(ohmsSweep.meanFreePathNm)
                        ? `${ohmsSweep.meanFreePathNm.toFixed(1)} nm`
                        : '∞ (Ballistic)'}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="sciNegfGrid">
                <NegfLdosCanvas res={negfResult} onClickSite={toggleNegfImpurity} />

                <div className="sciControlsCol">
                  <div className="sciSliders">
                    <label>
                      <span>
                        Phonon Dephasing Γ_φ (Büttiker Probes){' '}
                        <code>{((negfParams.dephasingEv ?? 0) * 1000).toFixed(0)} meV</code>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={0.35}
                        step={0.01}
                        value={negfParams.dephasingEv ?? 0}
                        onChange={(e) => {
                          setNegfParams((p) => ({ ...p, dephasingEv: Number(e.target.value) }))
                          setCrossCompare(null)
                        }}
                      />
                    </label>
                    <label>
                      <span>Drain Bias V_DS <code>{negfParams.vds.toFixed(2)} V</code></span>
                      <input
                        type="range"
                        min={0}
                        max={0.6}
                        step={0.02}
                        value={negfParams.vds}
                        onChange={(e) => {
                          setNegfParams((p) => ({ ...p, vds: Number(e.target.value) }))
                          setCrossCompare(null)
                        }}
                      />
                    </label>
                    <label>
                      <span>Gate Barrier U_gate <code>{negfParams.barrierEv.toFixed(2)} eV</code></span>
                      <input
                        type="range"
                        min={0}
                        max={0.55}
                        step={0.02}
                        value={negfParams.barrierEv}
                        onChange={(e) => {
                          setNegfParams((p) => ({ ...p, barrierEv: Number(e.target.value) }))
                          setCrossCompare(null)
                        }}
                      />
                    </label>
                    <label>
                      <span>Source Fermi μ_L <code>{negfParams.efEv.toFixed(2)} eV</code></span>
                      <input
                        type="range"
                        min={0.04}
                        max={0.45}
                        step={0.02}
                        value={negfParams.efEv}
                        onChange={(e) => {
                          setNegfParams((p) => ({ ...p, efEv: Number(e.target.value) }))
                          setCrossCompare(null)
                        }}
                      />
                    </label>
                  </div>

                  <label className="sciToggleRow">
                    <input
                      type="checkbox"
                      checked={negfParams.selfConsistentPoisson}
                      onChange={(e) =>
                        setNegfParams((p) => ({ ...p, selfConsistentPoisson: e.target.checked }))
                      }
                    />
                    <span>Self-Consistent 1D Poisson Coupling</span>
                  </label>

                  <div className="sciBtnRow">
                    <button
                      className="sciMiniBtn"
                      onClick={() =>
                        setNegfParams((p) => ({
                          ...p,
                          barrierEv: 0,
                          dephasingEv: 0,
                          impurities: [],
                        }))
                      }
                    >
                      Pure Ballistic (Γ_φ=0)
                    </button>
                    <button
                      className="sciMiniBtn"
                      onClick={() =>
                        setNegfParams((p) => ({
                          ...p,
                          barrierEv: 0,
                          dephasingEv: 0.16,
                          impurities: [],
                        }))
                      }
                    >
                      Diffusive Ohm’s Law
                    </button>
                    <button
                      className="sciMiniBtn"
                      onClick={() =>
                        setNegfParams((p) => ({
                          ...p,
                          impurities: [{ site: Math.floor(p.nSites * 0.5), species: 'P', strengthEv: 0.28, screeningNm: 1.1 }],
                        }))
                      }
                    >
                      + P Donor
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="sciTwoCol">
              {/* T_coh(E) vs T_eff(E) */}
              <div className="sciCard">
                <div className="sciPlotHead">
                  <strong>Transmission T_eff(E) vs Coherent T(E)</strong>
                  <code>0 ≤ T(E) ≤ 1</code>
                </div>
                <svg viewBox={`0 0 ${negfTransmissionSvg.w} ${negfTransmissionSvg.h}`} className="sciSvgPlot">
                  <line x1={negfTransmissionSvg.padL} y1={negfTransmissionSvg.padT} x2={negfTransmissionSvg.padL} y2={negfTransmissionSvg.h - negfTransmissionSvg.padB} stroke="#38405e" />
                  <line x1={negfTransmissionSvg.padL} y1={negfTransmissionSvg.h - negfTransmissionSvg.padB} x2={negfTransmissionSvg.w - negfTransmissionSvg.padR} y2={negfTransmissionSvg.h - negfTransmissionSvg.padB} stroke="#38405e" />
                  <path d={negfTransmissionSvg.tPath} fill="none" stroke="#55f5de" strokeWidth="1.6" strokeDasharray={(negfParams.dephasingEv ?? 0) > 0 ? '3 3' : undefined} />
                  {(negfParams.dephasingEv ?? 0) > 0 && (
                    <path d={negfTransmissionSvg.tEffPath} fill="none" stroke="#ffbe6b" strokeWidth="2.2" />
                  )}
                  <text x={negfTransmissionSvg.padL - 5} y={negfTransmissionSvg.padT + 8} textAnchor="end" fill="#9aa3c2" fontSize="9">1.0</text>
                  <text x={negfTransmissionSvg.padL - 5} y={negfTransmissionSvg.h - negfTransmissionSvg.padB} textAnchor="end" fill="#9aa3c2" fontSize="9">0.0</text>
                  <text x={negfTransmissionSvg.w / 2} y={negfTransmissionSvg.h - 5} textAnchor="middle" fill="#9aa3c2" fontSize="9">
                    Energy E [eV] (cyan = coherent, gold = dephased T_eff)
                  </text>
                </svg>
              </div>

              {/* LIVE EMERGENCE OF OHM'S LAW: R(L) vs Wire Length L */}
              <div className="sciCard">
                <div className="sciPlotHead">
                  <strong>Emergence of Ohm’s Law: Resistance R(L)</strong>
                  <code>
                    dR/dL = {ohmsSweep.ohmicSlopeKOhmPerNm.toFixed(2)} kΩ/nm · R² = {ohmsSweep.linearityR2.toFixed(3)}
                  </code>
                </div>
                <svg viewBox={`0 0 ${ohmsSvg.w} ${ohmsSvg.h}`} className="sciSvgPlot">
                  <line x1={ohmsSvg.padL} y1={ohmsSvg.padT} x2={ohmsSvg.padL} y2={ohmsSvg.h - ohmsSvg.padB} stroke="#38405e" />
                  <line x1={ohmsSvg.padL} y1={ohmsSvg.h - ohmsSvg.padB} x2={ohmsSvg.w - ohmsSvg.padR} y2={ohmsSvg.h - ohmsSvg.padB} stroke="#38405e" />
                  {/* Flat ballistic quantum resistance h/2e^2 = 12.9 kOhm */}
                  <path d={ohmsSvg.balPath} fill="none" stroke="#55f5de" strokeWidth="1.6" strokeDasharray="4 3" />
                  {/* Dephased R(L) -> linear Ohm's Law R = R_c + rho * L! */}
                  <path d={ohmsSvg.difPath} fill="none" stroke="#ffbe6b" strokeWidth="2.4" />
                  <text x={ohmsSvg.padL - 5} y={ohmsSvg.padT + 8} textAnchor="end" fill="#9aa3c2" fontSize="9">{ohmsSvg.rMax.toFixed(0)}k</text>
                  <text x={ohmsSvg.padL - 5} y={ohmsSvg.h - ohmsSvg.padB} textAnchor="end" fill="#9aa3c2" fontSize="9">0</text>
                  <text x={ohmsSvg.w / 2} y={ohmsSvg.h - 5} textAnchor="middle" fill="#9aa3c2" fontSize="9">
                    Channel Length L [2 … 10 nm] · Cyan = Ballistic (h/2e²), Gold = R(L)
                  </text>
                </svg>
              </div>
            </div>
          </div>

          <UniversalInspector
            depth={depth}
            provenance={negfResult.provenance}
            diagnostics={negfResult.diagnostics}
            equations={negfResult.equations}
            hardware={hardware}
            pythonHealth={pythonHealth}
            hamiltonian={negfResult.hamiltonian}
            hamiltonianDim={negfResult.params.nSites}
            basisLabel={(idx) => `Si site #${idx} (${negfResult.xNm[idx].toFixed(2)} nm)`}
            crossCompare={crossCompare}
            onRunCrossCompare={runNegfCrossCheck}
            crossCompareBusy={crossBusy}
            activeTermId={activeTermId}
            onSelectTerm={setActiveTermId}
            onExportJson={handleExportActiveJson}
          />
        </div>
      )}

      {/* LAB 6: TRANSIENT P–N JUNCTION FORMATION ("SNAP TWO CRYSTALS TOGETHER") & MOS */}
      {activeLab === 'pn' && (
        <div className="sciWorkspace">
          <div className="sciMainPane">
            <ActiveTermPill
              equations={pnState?.equations ?? []}
              activeTermId={activeTermId}
              onClear={() => setActiveTermId(null)}
            />
            <PnTransientLab
              globalMaterial={globalEnv.material}
              globalTempK={globalEnv.tempK}
              onStateChange={setPnState}
              onSolveMystery={markMysterySolved}
            />
          </div>
          {pnState && (
            <UniversalInspector
              depth={depth}
              provenance={pnState.provenance}
              diagnostics={pnState.diagnostics}
              equations={pnState.equations}
              hardware={hardware}
              pythonHealth={pythonHealth}
              activeTermId={activeTermId}
              onSelectTerm={setActiveTermId}
              onExportJson={handleExportActiveJson}
            />
          )}
        </div>
      )}

      {/* LAB 7: 2D PAINTABLE TCAD SCULPTOR + 3D FINFET/GAA + CMOS MNA + LIVE FULL-DIE MICROSCOPE */}
      {activeLab === 'transistor' && (
        <div className="sciWorkspace">
          <div className="sciMainPane" onClick={handleTransistorPaneClick}>
            <ActiveTermPill
              equations={transistorInspector?.equations ?? []}
              activeTermId={activeTermId}
              onClear={() => setActiveTermId(null)}
            />
            <TcadSculptorLab
              depth={depth}
              globalMaterial={globalEnv.material}
              globalTempK={globalEnv.tempK}
              globalToxNm={globalEnv.toxNm}
              microscopeTarget={microTarget}
              onClearMicroscope={() => setMicroscopeTarget(null)}
              onTcadSolution={setTcadSol}
              onCmosResult={handleCmosResult}
              onOpenChip={onOpenChip}
              onOpenFullDie={onOpenFullDie}
              onSolveMystery={markMysterySolved}
            />
          </div>
          {transistorInspector && (
            <UniversalInspector
              depth={depth}
              provenance={transistorInspector.provenance}
              diagnostics={transistorInspector.diagnostics}
              equations={transistorInspector.equations}
              hardware={hardware}
              pythonHealth={pythonHealth}
              activeTermId={activeTermId}
              onSelectTerm={setActiveTermId}
              onExportJson={handleExportActiveJson}
            />
          )}
        </div>
      )}
    </div>
  )
}
