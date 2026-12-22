// Wave 3 Flagship TCAD Laboratory:
//   Mode 1: Paintable 2D TCAD MOSFET Sculptor + Virtual Multimeter Probe + DIBL & WKB Tunneling
//   Mode 2: 3D Scaling & FinFET / Gate-All-Around (GAA) Nanosheet Electrostatics (Three.js 3D!)
//   Mode 3: 5-Stage MOSFET → Compact Extraction → CMOS Inverter MNA Builder
//
// Also hosts the live Top-Down "Microscope Stack" banner when the user dives into ANY
// live transistor from the running 92.9M-MOSFET Hack Computer Full Die!

import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { ArrowLeft, Brush, ChevronDown, ChevronUp, Cpu, Crosshair, ShieldAlert, Sparkles } from 'lucide-react'
import {
  buildTcadMaterialGrid,
  computeTcadCurves,
  DEFAULT_TCAD_PARAMS,
  paintTcadCell,
  sampleTcadProbe,
  solve3DGateArchitecture,
  solveTcadDevice,
  type Arch3DElectrostatics,
  type GateArch3D,
  type TcadGridParams,
  type TcadMaterial,
  type TcadPresetId,
  type TcadProbeReading,
  type TcadSolution,
} from '../physics/tcadSculptor'
import type { CmosInverterResult } from '../physics/cmosCircuit'
import type { MaterialId, MicroscopeTarget } from '../physics/materials'
import type { ExplorationDepth } from '../types'
import { TransistorBuilder } from './TransistorBuilder'

type NandDeviceSlot = 'nmosA' | 'nmosB' | 'pmosA' | 'pmosB'

const BRUSHES: Array<{ id: TcadMaterial; label: string; color: string }> = [
  { id: 'p-si', label: 'p-Si Body', color: '#40507a' },
  { id: 'n-plus', label: 'n⁺ Donor', color: '#27b8a6' },
  { id: 'p-plus', label: 'p⁺ Acceptor', color: '#c84b7d' },
  { id: 'sio2', label: 'SiO₂ (κ=3.9)', color: '#d89b44' },
  { id: 'hfo2', label: 'HfO₂ (κ=22)', color: '#9c78f2' },
  { id: 'metal-gate', label: 'Metal Gate', color: '#8ba4d6' },
  { id: 'contact-s', label: 'Source (0V)', color: '#5be38c' },
  { id: 'contact-d', label: 'Drain (V_DS)', color: '#ff708e' },
]

// Plot margins for the 2D TCAD heatmap canvas (so nm ticks, region labels, and colorbar stay crisp!)
const HEAT_PAD_L = 44
const HEAT_PAD_R = 56
const HEAT_PAD_T = 22
const HEAT_PAD_B = 26

function computeMeanChannelPhi(sol: Arch3DElectrostatics): number {
  let sum = 0
  let cnt = 0
  for (let i = 0; i < sol.phiCrossV.length; i++) {
    if (sol.maskCross[i] === 1) {
      sum += sol.phiCrossV[i]
      cnt++
    }
  }
  return cnt > 0 ? sum / cnt : 0
}

/**
 * Interactive 3D Three.js Cutaway of Planar vs 3D FinFET vs GAA Nanosheet!
 * Channel glow is driven directly by the solved 3D electrostatic potential & gate-control factor γ_G!
 */
function Finfet3DViewport({
  arch,
  gateLengthNm,
  gateControlFactor,
  meanChannelPhiV,
  diblMvPerV,
  highK,
}: {
  arch: GateArch3D
  gateLengthNm: number
  gateControlFactor: number
  meanChannelPhiV: number
  diblMvPerV: number
  highK: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const cvs = canvasRef.current
    if (!cvs) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas: cvs, antialias: true, alpha: true })
    } catch {
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(cvs.width, cvs.height, false)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#090d17')
    const camera = new THREE.PerspectiveCamera(36, cvs.width / cvs.height, 0.1, 100)
    camera.position.set(6.5, 4.8, 7.6)
    camera.lookAt(0, 0.3, 0)

    scene.add(new THREE.AmbientLight(0xffffff, 0.65))
    const dl = new THREE.DirectionalLight(0xdaf0ff, 1.1)
    dl.position.set(8, 12, 7)
    scene.add(dl)
    const rim = new THREE.DirectionalLight(0x55f5de, 0.45)
    rim.position.set(-6, 4, -5)
    scene.add(rim)

    const root = new THREE.Group()
    scene.add(root)

    // Base substrate pedestal
    const subMat = new THREE.MeshPhongMaterial({ color: 0x1d2740, shininess: 25 })
    const siChanMat = new THREE.MeshPhongMaterial({ color: 0x38d8c8, emissive: 0x0a383a, shininess: 65 })
    const sdMat = new THREE.MeshPhongMaterial({ color: 0x269896, shininess: 50 })
    const oxMat = new THREE.MeshPhongMaterial({
      color: highK ? 0xb48cff : 0xffbe6b,
      transparent: true,
      opacity: 0.60,
      shininess: 90,
    })
    const gateMat = new THREE.MeshPhongMaterial({
      color: 0x9b82f6,
      emissive: 0x1e1345,
      transparent: true,
      opacity: 0.72,
      shininess: 95,
    })

    const addBox = (
      parent: THREE.Group,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
    ) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
      m.position.set(x, y, z)
      parent.add(m)
      return m
    }

    const lgScaled = Math.max(0.85, Math.min(2.6, gateLengthNm / 24))
    // Drive channel glow directly from solved 3D potential φ_channel and electrostatic gate-control γ_G!
    const phiStrength = Math.max(0, Math.min(1, (meanChannelPhiV - 0.12) / 1.15))
    const control = Math.max(0.1, Math.min(1, gateControlFactor))
    const diblAlert = Math.max(0, Math.min(1, (diblMvPerV - 95) / 140))
    siChanMat.emissive.setRGB(
      0.03 + 0.14 * phiStrength + 0.34 * diblAlert * (1 - control),
      0.12 + 0.48 * phiStrength * control,
      0.15 + 0.45 * phiStrength * control,
    )

    if (arch === 'planar') {
      // Wide bulk silicon wafer + n+ source/drain pockets + top 1-sided gate stack
      addBox(root, 6.2, 1.4, 3.2, 0, -0.7, 0, subMat)
      addBox(root, 1.5, 0.45, 3.22, -2.15, -0.2, 0, sdMat)
      addBox(root, 1.5, 0.45, 3.22, 2.15, -0.2, 0, sdMat)
      // Thin surface inversion channel right under top gate (only 1 side controlled!)
      addBox(root, lgScaled + 0.4, 0.14, 3.23, 0, -0.05, 0, siChanMat)
      addBox(root, lgScaled, 0.2, 3.25, 0, 0.12, 0, oxMat)
      addBox(root, lgScaled, 0.75, 3.3, 0, 0.62, 0, gateMat)
    } else if (arch === 'finfet') {
      // Buried oxide substrate + tall vertical Silicon Fin + 3-sided Tri-Gate wrapping left/top/right!
      addBox(root, 6.2, 0.65, 3.6, 0, -0.85, 0, subMat)
      // Tall 3D Silicon Fin running from Source (-x) to Drain (+x)
      addBox(root, 5.4, 1.75, 0.72, 0, 0.35, 0, siChanMat)
      // n+ Source & Drain epi pads on ends of fin
      addBox(root, 1.35, 1.82, 0.95, -2.1, 0.38, 0, sdMat)
      addBox(root, 1.35, 1.82, 0.95, 2.1, 0.38, 0, sdMat)
      // 3-sided Gate Oxide jacket (left, top, right of fin)
      addBox(root, lgScaled + 0.14, 1.92, 1.05, 0, 0.45, 0, oxMat)
      // 3-sided Tri-Gate Metal saddle straddling the fin!
      addBox(root, lgScaled, 2.25, 2.55, 0, 0.62, 0, gateMat)
    } else {
      // Gate-All-Around (GAA) Stacked Nanosheets: 3 horizontal Si channels completely surrounded on ALL 4 SIDES!
      addBox(root, 6.2, 0.55, 3.6, 0, -1.0, 0, subMat)
      // Source & Drain vertical pillars holding the 3 stacked nanosheets
      addBox(root, 1.3, 2.25, 1.65, -2.15, 0.4, 0, sdMat)
      addBox(root, 1.3, 2.25, 1.65, 2.15, 0.4, 0, sdMat)
      for (const ySheet of [-0.25, 0.42, 1.08]) {
        addBox(root, 4.6, 0.3, 1.4, 0, ySheet, 0, siChanMat)
        addBox(root, lgScaled + 0.16, 0.42, 1.56, 0, ySheet, 0, oxMat)
      }
      // 4-sided wrap-around gate metal enclosing EVERY sheet top, bottom, left, right!
      addBox(root, lgScaled, 2.38, 2.55, 0, 0.45, 0, gateMat)
    }

    let rotY = 0.55
    let rotX = 0.2
    let dragging = false
    let lx = 0
    let ly = 0
    const onDown = (e: PointerEvent) => {
      dragging = true
      lx = e.clientX
      ly = e.clientY
    }
    const onMove = (e: PointerEvent) => {
      if (!dragging) return
      rotY += (e.clientX - lx) * 0.01
      rotX = Math.max(-0.9, Math.min(0.9, rotX + (e.clientY - ly) * 0.01))
      lx = e.clientX
      ly = e.clientY
    }
    const onUp = () => {
      dragging = false
    }
    cvs.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)

    let raf = 0
    const render = () => {
      if (!dragging) rotY += 0.0045
      root.rotation.set(rotX, rotY, 0)
      renderer.render(scene, camera)
      raf = requestAnimationFrame(render)
    }
    raf = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(raf)
      cvs.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      renderer.dispose()
    }
  }, [arch, gateLengthNm, gateControlFactor, meanChannelPhiV, diblMvPerV, highK])

  return <canvas ref={canvasRef} width={410} height={260} className="sciThreeCanvas" />
}

/**
 * Transverse Cross-Section Heatmap of Solved 3D Gate Electrostatics φ(y, z).
 * Uses a SHARED fixed potential scale [phiLo, phiHi] across Planar, FinFET, and GAA so
 * Planar DIBL subsurface leakage vs FinFET/GAA electrostatic clamping is visually unmistakable!
 */
function CrossSectionCanvas({
  sol,
  phiRange,
  compact = false,
}: {
  sol: Arch3DElectrostatics
  phiRange: [number, number]
  compact?: boolean
}) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    const cvs = ref.current
    if (!cvs) return
    const ctx = cvs.getContext('2d')
    if (!ctx) return
    const { ny, nz, phiCrossV, maskCross } = sol
    const off = document.createElement('canvas')
    off.width = ny
    off.height = nz
    const octx = off.getContext('2d')!
    const img = octx.createImageData(ny, nz)
    const [lo, hi] = phiRange
    const span = Math.max(0.15, hi - lo)
    for (let i = 0; i < ny * nz; i++) {
      const m = maskCross[i]
      let r = 14
      let g = 18
      let b = 30
      if (m === 3) {
        // Metal gate wrap
        r = 112
        g = 94
        b = 205
      } else if (m === 2) {
        // Gate dielectric
        r = 215
        g = 158
        b = 76
      } else if (m === 1) {
        // Silicon channel electrostatic potential heatmap on SHARED fixed scale!
        const t = Math.max(0, Math.min(1, (phiCrossV[i] - lo) / span))
        r = Math.round(18 + 232 * Math.pow(t, 1.5))
        g = Math.round(32 + 215 * Math.pow(t, 0.85))
        b = Math.round(74 + 175 * Math.sin(t * Math.PI * 0.85))
      }
      img.data[i * 4] = r
      img.data[i * 4 + 1] = g
      img.data[i * 4 + 2] = b
      img.data[i * 4 + 3] = 255
    }
    octx.putImageData(img, 0, 0)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(off, 0, 0, cvs.width, cvs.height)
    if (!compact) {
      ctx.fillStyle = 'rgba(8, 12, 22, 0.72)'
      ctx.fillRect(4, 4, cvs.width - 8, 34)
      ctx.font = '600 10px "IBM Plex Mono", monospace'
      ctx.fillStyle = '#f3f7ff'
      ctx.fillText(`Gate Control γ_G = ${(sol.gateControlFactor * 100).toFixed(1)}%`, 8, 17)
      ctx.fillStyle = sol.diblMvPerV > 110 ? '#ff7c98' : '#5ef5d8'
      ctx.fillText(`DIBL = ${sol.diblMvPerV.toFixed(0)} mV/V`, 8, 31)
      ctx.fillStyle = 'rgba(8, 12, 22, 0.72)'
      ctx.fillRect(4, cvs.height - 20, cvs.width - 8, 16)
      ctx.fillStyle = '#a8b7dc'
      ctx.font = '500 8.5px "IBM Plex Mono", monospace'
      ctx.fillText(`Shared φ scale [${lo.toFixed(2)} … ${hi.toFixed(2)} V]`, 8, cvs.height - 9)
    }
  }, [sol, phiRange, compact])

  return (
    <canvas
      ref={ref}
      width={compact ? 92 : 220}
      height={compact ? 92 : 220}
      className={compact ? 'sciCrossCanvasMini' : 'sciCrossCanvas'}
    />
  )
}

export function TcadSculptorLab({
  depth,
  globalMaterial,
  globalTempK,
  globalToxNm,
  microscopeTarget,
  onClearMicroscope,
  onTcadSolution,
  onCmosResult,
  onOpenChip,
  onOpenFullDie,
  onSolveMystery,
  initialSubMode = 'sculptor',
  initialBuilderStage = 3,
  initialVgs,
  allowedModes,
}: {
  depth: ExplorationDepth
  globalMaterial: MaterialId
  globalTempK: number
  globalToxNm: number
  microscopeTarget: MicroscopeTarget | null
  onClearMicroscope?: () => void
  onTcadSolution: (sol: TcadSolution) => void
  onCmosResult: (res: CmosInverterResult) => void
  onOpenChip?: (id: string) => void
  onOpenFullDie?: () => void
  onSolveMystery?: (id: string) => void
  initialSubMode?: 'sculptor' | 'finfet' | 'cmos'
  initialBuilderStage?: number
  initialVgs?: number
  allowedModes?: Array<'sculptor' | 'finfet' | 'cmos'>
}) {
  const [subMode, setSubMode] = useState<'sculptor' | 'finfet' | 'cmos'>(initialSubMode)

  useEffect(() => {
    setSubMode(initialSubMode)
  }, [initialSubMode])
  const [params, setParams] = useState<TcadGridParams>({
    ...DEFAULT_TCAD_PARAMS,
    vgs: initialVgs ?? DEFAULT_TCAD_PARAMS.vgs,
    material: globalMaterial,
    tempK: globalTempK,
    toxNm: globalToxNm,
  })
  const [materials, setMaterials] = useState<TcadMaterial[]>(() =>
    buildTcadMaterialGrid(DEFAULT_TCAD_PARAMS.nx, DEFAULT_TCAD_PARAMS.ny, 'planar-65nm', false),
  )
  const [toolMode, setToolMode] = useState<'probe' | 'paint'>('probe')
  const [activeBrush, setActiveBrush] = useState<TcadMaterial>('hfo2')
  const [fieldView, setFieldView] = useState<'n' | 'p' | 'phi' | 'E' | 'J' | 'mat'>('n')
  const [probeCoords, setProbeCoords] = useState<[number, number]>([22, 3])
  const [arch3d, setArch3d] = useState<GateArch3D>('finfet')
  const [highK3d, setHighK3d] = useState(false)
  const [showCurveTracer, setShowCurveTracer] = useState(true)
  const [transferLog, setTransferLog] = useState(true)
  const [nandSlot, setNandSlot] = useState<NandDeviceSlot>('nmosA')
  const [sawWkbLeak, setSawWkbLeak] = useState(false)
  const [sawPlanarDibl, setSawPlanarDibl] = useState(false)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const draggingRef = useRef(false)

  // Sync global material, temp, tox
  useEffect(() => {
    setParams((p) =>
      p.material === globalMaterial && p.tempK === globalTempK && Math.abs(p.toxNm - globalToxNm) < 0.01
        ? p
        : { ...p, material: globalMaterial, tempK: globalTempK, toxNm: globalToxNm },
    )
  }, [globalMaterial, globalTempK, globalToxNm])

  // Compute exact terminal |V_GS|, |V_DS| for each of the 4 MOSFETs inside a live 2-input CMOS NAND gate!
  const getNandSlotBias = (t: MicroscopeTarget, slot: NandDeviceSlot) => {
    const vdd = t.vddV
    const a = t.valA
    const b = t.valB
    const out = t.valOut
    if (slot === 'nmosA') {
      return {
        label: 'NMOS A (Pull-Down)',
        vgs: a ? vdd : 0.0,
        vds: out ? vdd : 0.08,
        on: !!a,
        note: `Gate = A (${a ? vdd.toFixed(1) : '0.0'} V) · Pull-down series`,
      }
    }
    if (slot === 'nmosB') {
      return {
        label: 'NMOS B (Pull-Down)',
        vgs: b ? vdd : 0.0,
        vds: out ? (a ? vdd : vdd * 0.5) : 0.08,
        on: !!b,
        note: `Gate = B (${b ? vdd.toFixed(1) : '0.0'} V) · Grounded source`,
      }
    }
    if (slot === 'pmosA') {
      return {
        label: 'PMOS A (Pull-Up)',
        vgs: a ? 0.0 : vdd,
        vds: out ? 0.08 : vdd,
        on: !a,
        note: `|V_GS| = V_DD − A (${a ? '0.0' : vdd.toFixed(1)} V) · Active-low pull-up`,
      }
    }
    return {
      label: 'PMOS B (Pull-Up)',
      vgs: b ? 0.0 : vdd,
      vds: out ? 0.08 : vdd,
      on: !b,
      note: `|V_GS| = V_DD − B (${b ? '0.0' : vdd.toFixed(1)} V) · Active-low pull-up`,
    }
  }

  // If user clicked "Dive Inside Transistor ->" on the live 92.9M-MOSFET Full Die, jump to Sculptor
  // and lock V_GS, V_DS directly to the selected NAND transistor's real terminal voltages!
  useEffect(() => {
    if (!microscopeTarget) return
    setSubMode('sculptor')
    const bias = getNandSlotBias(microscopeTarget, nandSlot)
    setParams((p) => ({
      ...p,
      vgs: bias.vgs,
      vds: bias.vds,
    }))
  }, [microscopeTarget, nandSlot])

  const sol = useMemo(() => solveTcadDevice(params, materials), [params, materials])
  const probe: TcadProbeReading = useMemo(
    () => sampleTcadProbe(sol, probeCoords[0], probeCoords[1]),
    [sol, probeCoords],
  )

  // Live 2D PDE Curve Tracer (Transfer I_D-V_GS at low/high V_DS + Output Family I_D-V_DS)!
  // Memoized on geometry/material/temperature/oxide so dragging V_GS or V_DS moves the live operating dot at 60 FPS!
  const tcadCurves = useMemo(() => {
    if (subMode !== 'sculptor' || !showCurveTracer) return null
    return computeTcadCurves(params, materials)
  }, [
    subMode,
    showCurveTracer,
    params.nx,
    params.ny,
    params.gateLengthNm,
    params.toxNm,
    params.tempK,
    params.material,
    params.highK,
    materials,
  ])

  // 3D Planar vs FinFET vs GAA live electrostatic solves coupled to globalMaterial & high-κ dielectric!
  const solve3d = solve3DGateArchitecture as (
    arch: GateArch3D,
    gateLengthNm: number,
    vgs?: number,
    vds?: number,
    toxNm?: number,
    tempK?: number,
    material?: MaterialId,
    highK?: boolean,
  ) => Arch3DElectrostatics

  const planar3d = useMemo(
    () => solve3d('planar', params.gateLengthNm, params.vgs, params.vds, params.toxNm, params.tempK, globalMaterial, highK3d),
    [params.gateLengthNm, params.vgs, params.vds, params.toxNm, params.tempK, globalMaterial, highK3d],
  )
  const finfet3d = useMemo(
    () => solve3d('finfet', params.gateLengthNm, params.vgs, params.vds, params.toxNm, params.tempK, globalMaterial, highK3d),
    [params.gateLengthNm, params.vgs, params.vds, params.toxNm, params.tempK, globalMaterial, highK3d],
  )
  const gaa3d = useMemo(
    () => solve3d('gaa', params.gateLengthNm, params.vgs, params.vds, params.toxNm, params.tempK, globalMaterial, highK3d),
    [params.gateLengthNm, params.vgs, params.vds, params.toxNm, params.tempK, globalMaterial, highK3d],
  )
  const active3d = arch3d === 'planar' ? planar3d : arch3d === 'finfet' ? finfet3d : gaa3d
  const activeMeanPhiV = useMemo(() => computeMeanChannelPhi(active3d), [active3d])

  // SHARED fixed potential scale across Planar, FinFET, and GAA so Planar DIBL leakage vs FinFET/GAA control is unmistakable!
  const sharedPhiRange = useMemo<[number, number]>(() => {
    let lo = Infinity
    let hi = -Infinity
    for (const s of [planar3d, finfet3d, gaa3d]) {
      for (let i = 0; i < s.phiCrossV.length; i++) {
        if (s.maskCross[i] === 1) {
          if (s.phiCrossV[i] < lo) lo = s.phiCrossV[i]
          if (s.phiCrossV[i] > hi) hi = s.phiCrossV[i]
        }
      }
    }
    if (!Number.isFinite(lo)) return [0, 1.2]
    lo = Math.min(0, lo)
    hi = Math.max(lo + 0.4, hi, params.vgs, params.vds * 0.5)
    return [lo, hi]
  }, [planar3d, finfet3d, gaa3d, params.vgs, params.vds])

  useEffect(() => {
    onTcadSolution(sol)
  }, [sol, onTcadSolution])

  // Track Mysteries 6 (DIBL -> FinFET/GAA rescue) & 7 (WKB oxide tunneling -> High-k HfO2 rescue)
  useEffect(() => {
    if (sol.iGateUaPerUm > 4 && !materials.includes('hfo2')) setSawWkbLeak(true)
    if (sawWkbLeak && materials.includes('hfo2') && sol.iGateUaPerUm < 2 && onSolveMystery) {
      onSolveMystery('oxide-tunneling-wall')
    }
    if (params.gateLengthNm <= 20 && planar3d.diblMvPerV > 110) setSawPlanarDibl(true)
    if (
      sawPlanarDibl &&
      subMode === 'finfet' &&
      (arch3d === 'finfet' || arch3d === 'gaa') &&
      active3d.diblMvPerV < 75 &&
      onSolveMystery
    ) {
      onSolveMystery('dibl-finfet-rescue')
    }
  }, [sol.iGateUaPerUm, materials, sawWkbLeak, params.gateLengthNm, planar3d.diblMvPerV, sawPlanarDibl, subMode, arch3d, active3d.diblMvPerV, onSolveMystery])

  // Render the 2D TCAD field heatmap with nm axis ticks, region labels, colorbar & Multimeter Probe reticle!
  useEffect(() => {
    if (subMode !== 'sculptor') return
    const cvs = canvasRef.current
    if (!cvs) return
    const ctx = cvs.getContext('2d')
    if (!ctx) return
    const W = cvs.width
    const H = cvs.height
    const pL = HEAT_PAD_L
    const pR = HEAT_PAD_R
    const pT = HEAT_PAD_T
    const pB = HEAT_PAD_B
    const plotW = W - pL - pR
    const plotH = H - pT - pB
    const { nx, ny } = sol

    ctx.fillStyle = '#090d17'
    ctx.fillRect(0, 0, W, H)

    const off = document.createElement('canvas')
    off.width = nx
    off.height = ny
    const octx = off.getContext('2d')!
    const img = octx.createImageData(nx, ny)

    const vals = new Float64Array(nx * ny)
    let lo = Infinity
    let hi = -Infinity
    for (let i = 0; i < nx * ny; i++) {
      let v = 0
      if (fieldView === 'n') v = Math.log10(Math.max(1e6, sol.nCm3[i]))
      else if (fieldView === 'p') v = Math.log10(Math.max(1e6, sol.pCm3[i]))
      else if (fieldView === 'phi') v = sol.phiV[i]
      else if (fieldView === 'E') v = Math.log10(1 + Math.hypot(sol.exKVcm[i], sol.eyKVcm[i]))
      else if (fieldView === 'J') v = Math.log10(1 + Math.hypot(sol.jxACm2[i], sol.jyACm2[i]))
      vals[i] = v
      const m = sol.materials[i]
      if (m !== 'sio2' && m !== 'hfo2' && m !== 'metal-gate') {
        if (v < lo) lo = v
        if (v > hi) hi = v
      }
    }
    if (!Number.isFinite(lo)) {
      lo = 0
      hi = 1
    }
    const span = Math.max(1e-6, hi - lo)

    const colorForT = (tRaw: number): [number, number, number] => {
      const t = Math.max(0, Math.min(1, tRaw))
      if (fieldView === 'n' || fieldView === 'J') {
        return [
          Math.round(14 + 236 * Math.pow(t, 1.8)),
          Math.round(20 + 220 * Math.pow(t, 0.85)),
          Math.round(44 + 195 * Math.sin(t * Math.PI * 0.85)),
        ]
      }
      if (fieldView === 'p') {
        return [
          Math.round(24 + 226 * Math.pow(t, 0.78)),
          Math.round(18 + 125 * Math.pow(t, 1.6)),
          Math.round(52 + 165 * Math.sin(t * Math.PI * 0.85)),
        ]
      }
      return [
        Math.round(28 + 220 * t),
        Math.round(38 + 170 * (1 - Math.abs(2 * t - 1))),
        Math.round(235 - 185 * t),
      ]
    }

    const matRgb: Record<TcadMaterial, [number, number, number]> = {
      'p-si': [34, 45, 74],
      'n-plus': [35, 175, 165],
      'p-plus': [185, 68, 120],
      sio2: [216, 156, 68],
      hfo2: [148, 114, 240],
      'metal-gate': [145, 168, 215],
      'contact-s': [82, 224, 134],
      'contact-d': [245, 108, 138],
    }

    for (let i = 0; i < nx * ny; i++) {
      const m = sol.materials[i]
      let r = 0
      let g = 0
      let b = 0
      if (fieldView === 'mat' || m === 'sio2' || m === 'hfo2' || m === 'metal-gate') {
        ;[r, g, b] = matRgb[m]
      } else {
        ;[r, g, b] = colorForT((vals[i] - lo) / span)
      }
      img.data[i * 4] = r
      img.data[i * 4 + 1] = g
      img.data[i * 4 + 2] = b
      img.data[i * 4 + 3] = 255
    }
    octx.putImageData(img, 0, 0)
    ctx.imageSmoothingEnabled = fieldView !== 'mat'
    ctx.drawImage(off, pL, pT, plotW, plotH)

    // Region Labels (n+ Source, Gate, n+ Drain — or p+ Anode / n+ Cathode for diode)
    const hasGate = sol.materials.includes('metal-gate')
    ctx.font = '700 9.5px "IBM Plex Mono", monospace'
    ctx.fillStyle = '#e8f1ff'
    if (hasGate) {
      ctx.textAlign = 'left'
      ctx.fillText('n⁺ Source', pL + 6, pT - 6)
      ctx.textAlign = 'center'
      ctx.fillStyle = '#c9b3ff'
      ctx.fillText(`Gate (L_g=${params.gateLengthNm} nm)`, pL + plotW * 0.5, pT - 6)
      ctx.textAlign = 'right'
      ctx.fillStyle = '#ff9cb2'
      ctx.fillText('n⁺ Drain', pL + plotW - 6, pT - 6)
    } else {
      ctx.textAlign = 'left'
      ctx.fillStyle = '#ff9cb2'
      ctx.fillText('p⁺ Anode', pL + 6, pT - 6)
      ctx.textAlign = 'right'
      ctx.fillStyle = '#6feade'
      ctx.fillText('n⁺ Cathode', pL + plotW - 6, pT - 6)
    }

    // Crisp nm X & Y axis ticks
    const totalXNm = sol.dxNm * (nx - 1)
    const totalYNm = sol.dyNm * (ny - 1)
    ctx.strokeStyle = '#364266'
    ctx.lineWidth = 1
    ctx.strokeRect(pL, pT, plotW, plotH)
    ctx.fillStyle = '#8f9bc2'
    ctx.font = '500 8.5px "IBM Plex Mono", monospace'
    ctx.textAlign = 'right'
    for (const f of [0, 0.5, 1]) {
      const y = pT + f * plotH
      ctx.fillText(`${(f * totalYNm).toFixed(0)}nm`, pL - 4, y + 3)
    }
    ctx.textAlign = 'center'
    for (const f of [0, 0.25, 0.5, 0.75, 1]) {
      const x = pL + f * plotW
      ctx.beginPath()
      ctx.moveTo(x, pT + plotH)
      ctx.lineTo(x, pT + plotH + 3)
      ctx.stroke()
      ctx.fillText(`${(f * totalXNm).toFixed(0)}`, x, pT + plotH + 13)
    }
    ctx.fillText('Lateral Position x (nm)', pL + plotW * 0.5, H - 3)

    // Right-hand Vertical Field Colorbar with min/mid/max scale & units!
    const cbX = pL + plotW + 10
    const cbW = 10
    if (fieldView !== 'mat') {
      for (let py = 0; py < plotH; py++) {
        const t = 1 - py / Math.max(1, plotH - 1)
        const [r, g, b] = colorForT(t)
        ctx.fillStyle = `rgb(${r},${g},${b})`
        ctx.fillRect(cbX, pT + py, cbW, 1.5)
      }
      ctx.strokeStyle = '#364266'
      ctx.strokeRect(cbX, pT, cbW, plotH)
      const unitLbl =
        fieldView === 'n' || fieldView === 'p'
          ? 'log cm⁻³'
          : fieldView === 'phi'
            ? 'V'
            : fieldView === 'E'
              ? 'log kV'
              : 'log A'
      ctx.fillStyle = '#a4b0d4'
      ctx.font = '500 8px "IBM Plex Mono", monospace'
      ctx.textAlign = 'left'
      ctx.fillText(unitLbl, cbX - 2, pT - 6)
      ctx.fillText(hi.toFixed(1), cbX + cbW + 4, pT + 7)
      ctx.fillText(((lo + hi) * 0.5).toFixed(1), cbX + cbW + 4, pT + plotH * 0.5 + 3)
      ctx.fillText(lo.toFixed(1), cbX + cbW + 4, pT + plotH)
    } else {
      const legendItems: Array<[string, [number, number, number]]> = [
        ['Gate', matRgb['metal-gate']],
        ['SiO₂', matRgb.sio2],
        ['HfO₂', matRgb.hfo2],
        ['n⁺', matRgb['n-plus']],
        ['p-Si', matRgb['p-si']],
      ]
      ctx.font = '500 8px "IBM Plex Mono", monospace'
      ctx.textAlign = 'left'
      legendItems.forEach(([lbl, rgb], idx) => {
        const y = pT + 10 + idx * 24
        ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`
        ctx.fillRect(cbX, y, 9, 9)
        ctx.fillStyle = '#b4c0e2'
        ctx.fillText(lbl, cbX + 12, y + 8)
      })
    }

    // Draw interactive Virtual Multimeter Probe crosshair aligned to the framed plot!
    const px = pL + ((probeCoords[0] + 0.5) / nx) * plotW
    const py = pT + ((probeCoords[1] + 0.5) / ny) * plotH
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(px, py, 8, 0, Math.PI * 2)
    ctx.moveTo(px - 13, py)
    ctx.lineTo(px + 13, py)
    ctx.moveTo(px, py - 13)
    ctx.lineTo(px, py + 13)
    ctx.stroke()
  }, [sol, fieldView, probeCoords, subMode, params.gateLengthNm])

  const interactCanvas = (e: React.PointerEvent<HTMLCanvasElement>, allowPaint: boolean) => {
    const cvs = e.currentTarget
    const rect = cvs.getBoundingClientRect()
    const cx = ((e.clientX - rect.left) / rect.width) * cvs.width
    const cy = ((e.clientY - rect.top) / rect.height) * cvs.height
    const plotW = cvs.width - HEAT_PAD_L - HEAT_PAD_R
    const plotH = cvs.height - HEAT_PAD_T - HEAT_PAD_B
    const fx = (cx - HEAT_PAD_L) / plotW
    const fy = (cy - HEAT_PAD_T) / plotH
    const ix = Math.max(0, Math.min(sol.nx - 1, Math.floor(fx * sol.nx)))
    const iy = Math.max(0, Math.min(sol.ny - 1, Math.floor(fy * sol.ny)))
    setProbeCoords([ix, iy])
    if (allowPaint && toolMode === 'paint') {
      setMaterials((cur) => paintTcadCell(cur, sol.nx, sol.ny, ix, iy, activeBrush, 1))
    }
  }

  const applyPreset = (id: TcadPresetId) => {
    const nextParams: TcadGridParams = {
      ...params,
      gateLengthNm: id === 'short-14nm-dibl' ? 14 : 65,
      toxNm: id === 'highk-hfo2' ? 1.0 : id === 'short-14nm-dibl' ? 1.4 : 2.4,
      highK: id === 'highk-hfo2',
    }
    setHighK3d(nextParams.highK)
    setParams(nextParams)
    setMaterials(buildTcadMaterialGrid(nextParams.nx, nextParams.ny, id, nextParams.highK))
  }

  const activeMicroBias = microscopeTarget ? getNandSlotBias(microscopeTarget, nandSlot) : null

  return (
    <div className="sciBuilderWrap">
      {/* Live Full-Die "Powers of Ten" Microscope Banner with 4-Transistor NAND Inspector (NMOS A/B & PMOS A/B)! */}
      {microscopeTarget && activeMicroBias && (
        <div className="sciMicroscopeBanner">
          <div>
            <div className="sciTinyHead">
              <Cpu size={12} /> LIVE FULL-DIE MICROSCOPE · ZERO HIDDEN LAYERS · 4-TRANSISTOR NAND GATE
            </div>
            <strong>
              {microscopeTarget.cellPath} → {activeMicroBias.label} ({activeMicroBias.on ? 'ON' : 'OFF'})
            </strong>
            <span className="sciSubline">
              Live Hack Computer node: <code>A = {microscopeTarget.valA}</code>,{' '}
              <code>B = {microscopeTarget.valB}</code>,{' '}
              <code>OUT = {microscopeTarget.valOut}</code> · {activeMicroBias.note} ·{' '}
              <code>|V_GS| = {activeMicroBias.vgs.toFixed(2)} V</code>,{' '}
              <code>|V_DS| = {activeMicroBias.vds.toFixed(2)} V</code> · Arrival Δt ={' '}
              {microscopeTarget.arrivalPs.toFixed(1)} ps
            </span>
          </div>
          <div className="sciBtnRow">
            <div className="sciSegBtns">
              {(
                [
                  ['nmosA', 'NMOS A'],
                  ['nmosB', 'NMOS B'],
                  ['pmosA', 'PMOS A'],
                  ['pmosB', 'PMOS B'],
                ] as Array<[NandDeviceSlot, string]>
              ).map(([slot, lbl]) => (
                <button key={slot} className={nandSlot === slot ? 'on' : ''} onClick={() => setNandSlot(slot)}>
                  {lbl}
                </button>
              ))}
            </div>
            {onOpenFullDie && (
              <button className="sciPrimaryBtn" onClick={onOpenFullDie}>
                <ArrowLeft size={13} /> Back to 92.9M-MOSFET Full Die
              </button>
            )}
            {onClearMicroscope && (
              <button className="sciMiniBtn" onClick={onClearMicroscope}>
                Detach
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mode Switcher (Filtered in Guided Course to avoid spoiling future steps!) */}
      {(!allowedModes || allowedModes.length > 1) && (
        <div className="sciSegBtns">
          {(!allowedModes || allowedModes.includes('sculptor')) && (
            <button className={subMode === 'sculptor' ? 'on' : ''} onClick={() => setSubMode('sculptor')}>
              2D Paintable TCAD Sculptor &amp; Multimeter
            </button>
          )}
          {(!allowedModes || allowedModes.includes('finfet')) && (
            <button className={subMode === 'finfet' ? 'on' : ''} onClick={() => setSubMode('finfet')}>
              3D Scaling: Planar vs FinFET vs GAA Nanosheet
            </button>
          )}
          {(!allowedModes || allowedModes.includes('cmos')) && (
            <button className={subMode === 'cmos' ? 'on' : ''} onClick={() => setSubMode('cmos')}>
              5-Stage MOSFET → CMOS Inverter MNA
            </button>
          )}
        </div>
      )}

      {/* MODE 3: Existing Verified 5-Stage MOSFET -> CMOS Inverter MNA Builder (coupled to global Material/T/tox!) */}
      {subMode === 'cmos' && (
        <TransistorBuilder
          depth={depth}
          globalMaterial={globalMaterial}
          globalTempK={globalTempK}
          globalToxNm={globalToxNm}
          initialStageIdx={initialBuilderStage}
          onCmosResult={(res) => {
            onCmosResult(res)
            if (onSolveMystery && res.vtc.maxGain > 5 && res.vtc.nmlV > 0.35) {
              onSolveMystery('cmos-to-computer')
            }
          }}
          onOpenChip={onOpenChip}
          onOpenFullDie={onOpenFullDie}
        />
      )}

      {/* MODE 1: PAINTABLE 2D TCAD SCULPTOR + VIRTUAL MULTIMETER PROBE + LIVE 2D PDE CURVE TRACER */}
      {subMode === 'sculptor' && (
        <>
          <div className="sciCard">
            <div className="sciPlotHead">
              <div>
                <strong>Interactive 2D TCAD MOSFET Sculptor · Variable-ε Poisson + Scharfetter–Gummel</strong>
                <span className="sciSubline">
                  Hover anywhere with the Virtual Multimeter to inspect local (φ, E_c, E_v, n, p, |E|, |J|),
                  or switch to Paint Mode to swap SiO₂ → High-κ HfO₂ and sculpt custom junctions!
                </span>
              </div>
              <div className="sciMetricPills">
                <div>
                  <span>2D Drain I_D</span>
                  <strong>{sol.idMaPerUm.toFixed(3)} mA/µm</strong>
                </div>
                <div>
                  <span>2D DIBL</span>
                  <strong style={{ color: sol.diblMvPerV > 120 ? '#ff6b8a' : '#5ef5d8' }}>
                    {sol.diblMvPerV.toFixed(0)} mV/V
                  </strong>
                </div>
                <div>
                  <span>WKB Gate Leak</span>
                  <strong style={{ color: sol.iGateUaPerUm > 5 ? '#ff6b8a' : '#66d9ff' }}>
                    {sol.iGateUaPerUm < 0.01 ? `${(sol.iGateUaPerUm * 1e3).toExponential(1)} nA` : `${sol.iGateUaPerUm.toFixed(2)} µA/µm`}
                  </strong>
                </div>
              </div>
            </div>

            <div className="sciBtnRow" style={{ marginBottom: 8 }}>
              <button className="sciMiniBtn" onClick={() => applyPreset('planar-65nm')}>
                65 nm Planar SiO₂
              </button>
              <button className="sciMiniBtn" onClick={() => applyPreset('short-14nm-dibl')}>
                14 nm Short-Channel (DIBL!)
              </button>
              <button className="sciMiniBtn" onClick={() => applyPreset('highk-hfo2')}>
                <Sparkles size={12} /> High-κ HfO₂ Gate
              </button>
              <button className="sciMiniBtn" onClick={() => applyPreset('pn-diode')}>
                Lateral P–N Diode
              </button>
              <span style={{ flex: 1 }} />
              <div className="sciSegBtns">
                <button className={toolMode === 'probe' ? 'on' : ''} onClick={() => setToolMode('probe')}>
                  <Crosshair size={12} /> Multimeter Probe
                </button>
                <button className={toolMode === 'paint' ? 'on' : ''} onClick={() => setToolMode('paint')}>
                  <Brush size={12} /> Paint Material
                </button>
              </div>
            </div>

            {toolMode === 'paint' && (
              <div className="sciBrushPalette">
                {BRUSHES.map((b) => (
                  <button
                    key={b.id}
                    className={activeBrush === b.id ? 'on' : ''}
                    onClick={() => setActiveBrush(b.id)}
                  >
                    <i style={{ background: b.color }} />
                    {b.label}
                  </button>
                ))}
              </div>
            )}

            <div className="sciNegfGrid" style={{ marginTop: 8 }}>
              <div>
                <div className="sciSegBtns" style={{ marginBottom: 6 }}>
                  {(
                    [
                      ['n', 'log₁₀ n (e⁻)'],
                      ['p', 'log₁₀ p (h⁺)'],
                      ['phi', 'Potential φ'],
                      ['E', '|E| Field'],
                      ['J', '|J| Current'],
                      ['mat', 'Material Map'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button key={k} className={fieldView === k ? 'on' : ''} onClick={() => setFieldView(k)}>
                      {lbl}
                    </button>
                  ))}
                </div>
                <canvas
                  ref={canvasRef}
                  width={540}
                  height={278}
                  className="sciHeatmap2d"
                  style={{ cursor: 'crosshair' }}
                  onPointerDown={(e) => {
                    draggingRef.current = true
                    e.currentTarget.setPointerCapture(e.pointerId)
                    interactCanvas(e, true)
                  }}
                  onPointerMove={(e) => {
                    if (draggingRef.current || toolMode === 'probe') {
                      interactCanvas(e, draggingRef.current)
                    }
                  }}
                  onPointerUp={() => {
                    draggingRef.current = false
                  }}
                />
              </div>

              {/* Virtual Multimeter & Oscilloscope Probe Card + Scaling Sliders */}
              <div className="sciControlsCol">
                <div className="sciProbeCard">
                  <div className="sciPlotHead" style={{ marginBottom: 4 }}>
                    <strong>Virtual Multimeter Probe</strong>
                    <code>
                      ({probe.xNm.toFixed(1)}, {probe.yNm.toFixed(1)}) nm · {probe.material}
                    </code>
                  </div>
                  <div className="sciProbeGrid">
                    <div><span>Potential φ</span><strong>{probe.phiV.toFixed(3)} V</strong></div>
                    <div><span>E_c / E_v</span><strong>{probe.ecEv.toFixed(2)} / {probe.evEv.toFixed(2)} eV</strong></div>
                    <div><span>Electrons n</span><strong>{probe.nCm3.toExponential(2)} cm⁻³</strong></div>
                    <div><span>Holes p</span><strong>{probe.pCm3.toExponential(2)} cm⁻³</strong></div>
                    <div><span>|E| Field</span><strong>{probe.eMagKVcm.toFixed(1)} kV/cm</strong></div>
                    <div><span>|J| Flux</span><strong>{probe.jMagACm2.toExponential(1)} A/cm²</strong></div>
                  </div>
                </div>

                <div className="sciSliders">
                  <label>
                    <span>Gate Voltage V_GS <code>{params.vgs.toFixed(2)} V</code></span>
                    <input type="range" min={-0.4} max={1.8} step={0.05} value={params.vgs} onChange={(e) => setParams((p) => ({ ...p, vgs: Number(e.target.value) }))} />
                  </label>
                  <label>
                    <span>Drain Voltage V_DS <code>{params.vds.toFixed(2)} V</code></span>
                    <input type="range" min={0} max={1.8} step={0.05} value={params.vds} onChange={(e) => setParams((p) => ({ ...p, vds: Number(e.target.value) }))} />
                  </label>
                  <label>
                    <span>Gate Length L_g (watch DIBL!) <code>{params.gateLengthNm} nm</code></span>
                    <input type="range" min={12} max={150} step={2} value={params.gateLengthNm} onChange={(e) => setParams((p) => ({ ...p, gateLengthNm: Number(e.target.value) }))} />
                  </label>
                  <label>
                    <span>Gate Oxide t_ox (watch WKB leak!) <code>{params.toxNm.toFixed(1)} nm</code></span>
                    <input type="range" min={0.8} max={5.0} step={0.1} value={params.toxNm} onChange={(e) => setParams((p) => ({ ...p, toxNm: Number(e.target.value) }))} />
                  </label>
                </div>

                {sol.iGateUaPerUm > 5 && (
                  <div className="sciWarnBox">
                    <ShieldAlert size={14} /> Direct WKB quantum tunneling ({sol.iGateUaPerUm.toFixed(1)} µA/µm) is leaking right through thin SiO₂! Switch to <b>High-κ HfO₂</b> to preserve capacitance with a physically thicker tunneling barrier!
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Collapsible / Live 2D PDE Curve Tracer (Transfer I_D-V_GS + Output Family I_D-V_DS)! */}
          <div className="sciCard">
            <div className="sciPlotHead" style={{ marginBottom: showCurveTracer ? 8 : 0 }}>
              <div>
                <strong>Live 2D PDE MOSFET Curve Tracer · Transfer I_D(V_GS) &amp; Output Family I_D(V_DS)</strong>
                <span className="sciSubline">
                  Solved directly from your sculpted 2D device! Compare low vs high V_DS in Log₁₀ to see
                  subthreshold swing S and DIBL horizontal shift ΔV_th, and watch your live (V_GS, V_DS) dot move!
                </span>
              </div>
              <div className="sciBtnRow">
                {showCurveTracer && (
                  <div className="sciSegBtns">
                    <button className={!transferLog ? 'on' : ''} onClick={() => setTransferLog(false)}>
                      Linear I_D
                    </button>
                    <button className={transferLog ? 'on' : ''} onClick={() => setTransferLog(true)}>
                      Log₁₀ I_D
                    </button>
                  </div>
                )}
                <button className="sciMiniBtn" onClick={() => setShowCurveTracer((v) => !v)}>
                  {showCurveTracer ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  {showCurveTracer ? 'Collapse Curves' : 'Expand 2D Curve Tracer'}
                </button>
              </div>
            </div>

            {showCurveTracer && tcadCurves && (
              <div className="sciTwoCol">
                {/* Transfer Curve I_D vs V_GS (Low V_DS = 0.05 V vs High V_DS = 1.2 V) */}
                {(() => {
                  const W = 370
                  const H = 186
                  const pL = 46
                  const pR = 14
                  const pT = 16
                  const pB = 26
                  const vg = tcadCurves.vgsAxis
                  const loArr = tcadCurves.idLowVdsMaUm
                  const hiArr = tcadCurves.idHighVdsMaUm
                  const x0 = vg[0] ?? -0.2
                  const x1 = vg[vg.length - 1] ?? 1.8
                  const mapYVal = (val: number) =>
                    transferLog ? Math.log10(Math.max(1e-9, val)) : val
                  let yLo = Infinity
                  let yHi = -Infinity
                  for (let i = 0; i < vg.length; i++) {
                    const a = mapYVal(loArr[i])
                    const b = mapYVal(hiArr[i])
                    if (a < yLo) yLo = a
                    if (b < yLo) yLo = b
                    if (a > yHi) yHi = a
                    if (b > yHi) yHi = b
                  }
                  if (transferLog) {
                    yLo = Math.floor(Math.max(-9, yLo))
                    yHi = Math.ceil(yHi + 0.4)
                  } else {
                    yLo = 0
                    yHi = Math.max(0.05, yHi * 1.1)
                  }
                  const px = (v: number) =>
                    pL + ((Math.max(x0, Math.min(x1, v)) - x0) / Math.max(1e-6, x1 - x0)) * (W - pL - pR)
                  const py = (id: number) => {
                    const t = (mapYVal(id) - yLo) / Math.max(1e-6, yHi - yLo)
                    return H - pB - Math.max(0, Math.min(1, t)) * (H - pT - pB)
                  }
                  const mkPath = (arr: Float64Array) =>
                    Array.from(vg, (v, i) => `${i ? 'L' : 'M'}${px(v).toFixed(1)} ${py(arr[i]).toFixed(1)}`).join(' ')
                  return (
                    <div className="sciPlotCard">
                      <div className="sciPlotHead">
                        <strong>Transfer I_D vs V_GS ({transferLog ? 'Log₁₀' : 'Linear'})</strong>
                        <div className="sciLegendRow">
                          <span style={{ color: '#55f5de' }}>━ V_DS=0.05V</span>
                          <span style={{ color: '#f468a2' }}>━ V_DS=1.2V</span>
                        </div>
                      </div>
                      <svg viewBox={`0 0 ${W} ${H}`} className="sciSvgPlot">
                        {[0, 0.5, 1].map((f, yi) => {
                          const v = yLo + f * (yHi - yLo)
                          const y = H - pB - f * (H - pT - pB)
                          return (
                            <g key={yi}>
                              <line x1={pL} y1={y} x2={W - pR} y2={y} stroke="#1c243b" strokeWidth={0.9} />
                              <text x={pL - 5} y={y + 3} textAnchor="end" fill="#8f98b8" fontSize="8">
                                {transferLog ? `10^${Math.round(v)}` : v.toFixed(2)}
                              </text>
                            </g>
                          )
                        })}
                        <path d={mkPath(loArr)} fill="none" stroke="#55f5de" strokeWidth={2.0} />
                        <path d={mkPath(hiArr)} fill="none" stroke="#f468a2" strokeWidth={2.1} />
                        {/* Live operating point at current (V_GS, I_D) */}
                        <circle
                          cx={px(params.vgs)}
                          cy={py(sol.idMaPerUm)}
                          r={5}
                          fill="#ffbe6b"
                          stroke="#090d17"
                          strokeWidth={1.6}
                        />
                        <line x1={pL} y1={pT} x2={pL} y2={H - pB} stroke="#363e5c" />
                        <line x1={pL} y1={H - pB} x2={W - pR} y2={H - pB} stroke="#363e5c" />
                        <text x={pL} y={H - 9} textAnchor="start" fill="#8f98b8" fontSize="8">{x0.toFixed(1)}V</text>
                        <text x={(pL + W - pR) / 2} y={H - 6} textAnchor="middle" fill="#8f98b8" fontSize="8.5">
                          Gate Voltage V_GS [V]
                        </text>
                        <text x={W - pR} y={H - 9} textAnchor="end" fill="#8f98b8" fontSize="8">{x1.toFixed(1)}V</text>
                      </svg>
                      <div className="sciReadoutStrip">
                        <span>Subthreshold S: <code>{tcadCurves.subthresholdSwingMvDec.toFixed(1)} mV/dec</code></span>
                        <span>DIBL ΔV_th: <code>{tcadCurves.diblShiftMvPerV.toFixed(0)} mV/V</code></span>
                      </div>
                    </div>
                  )
                })()}

                {/* Output Family I_D vs V_DS (V_GS = 0.6, 1.0, 1.4, 1.8 V) + live operating dot! */}
                {(() => {
                  const W = 370
                  const H = 186
                  const pL = 46
                  const pR = 14
                  const pT = 16
                  const pB = 26
                  const vd = tcadCurves.vdsAxis
                  const fam = tcadCurves.vgsFamily
                  const curves = tcadCurves.idOutputFamilyMaUm
                  const x0 = vd[0] ?? 0
                  const x1 = vd[vd.length - 1] ?? 1.8
                  let yHi = Math.max(0.05, sol.idMaPerUm * 1.1)
                  for (const arr of curves) {
                    for (let i = 0; i < arr.length; i++) if (arr[i] > yHi) yHi = arr[i]
                  }
                  yHi *= 1.12
                  const px = (v: number) =>
                    pL + ((Math.max(x0, Math.min(x1, v)) - x0) / Math.max(1e-6, x1 - x0)) * (W - pL - pR)
                  const py = (id: number) =>
                    H - pB - (Math.max(0, Math.min(yHi, id)) / yHi) * (H - pT - pB)
                  const famColors = ['#7c8cc4', '#55f5de', '#b794ff', '#ffbe6b']
                  return (
                    <div className="sciPlotCard">
                      <div className="sciPlotHead">
                        <strong>Output Family I_D vs V_DS (Triode → Saturation)</strong>
                        <div className="sciLegendRow">
                          {fam.map((vgVal, fi) => (
                            <span key={vgVal} style={{ color: famColors[fi % famColors.length] }}>
                              ━ {vgVal.toFixed(1)}V
                            </span>
                          ))}
                        </div>
                      </div>
                      <svg viewBox={`0 0 ${W} ${H}`} className="sciSvgPlot">
                        {[0, 0.5, 1].map((f, yi) => {
                          const v = f * yHi
                          const y = H - pB - f * (H - pT - pB)
                          return (
                            <g key={yi}>
                              <line x1={pL} y1={y} x2={W - pR} y2={y} stroke="#1c243b" strokeWidth={0.9} />
                              <text x={pL - 5} y={y + 3} textAnchor="end" fill="#8f98b8" fontSize="8">
                                {v.toFixed(2)}
                              </text>
                            </g>
                          )
                        })}
                        {curves.map((arr, fi) => {
                          const d = Array.from(
                            vd,
                            (v, i) => `${i ? 'L' : 'M'}${px(v).toFixed(1)} ${py(arr[i]).toFixed(1)}`,
                          ).join(' ')
                          return (
                            <path
                              key={fi}
                              d={d}
                              fill="none"
                              stroke={famColors[fi % famColors.length]}
                              strokeWidth={2}
                            />
                          )
                        })}
                        {/* Live Glowing Operating-Point Dot at Current (V_GS, V_DS) */}
                        <circle
                          cx={px(params.vds)}
                          cy={py(sol.idMaPerUm)}
                          r={8.5}
                          fill="rgba(255, 190, 107, 0.25)"
                        />
                        <circle
                          cx={px(params.vds)}
                          cy={py(sol.idMaPerUm)}
                          r={4.8}
                          fill="#ffbe6b"
                          stroke="#ffffff"
                          strokeWidth={1.6}
                        />
                        <line x1={pL} y1={pT} x2={pL} y2={H - pB} stroke="#363e5c" />
                        <line x1={pL} y1={H - pB} x2={W - pR} y2={H - pB} stroke="#363e5c" />
                        <text x={pL} y={H - 9} textAnchor="start" fill="#8f98b8" fontSize="8">{x0.toFixed(1)}V</text>
                        <text x={(pL + W - pR) / 2} y={H - 6} textAnchor="middle" fill="#8f98b8" fontSize="8.5">
                          Drain Voltage V_DS [V] · Gold dot = live ({params.vgs.toFixed(1)}V, {params.vds.toFixed(1)}V)
                        </text>
                        <text x={W - pR} y={H - 9} textAnchor="end" fill="#8f98b8" fontSize="8">{x1.toFixed(1)}V</text>
                      </svg>
                      <div className="sciReadoutStrip">
                        <span>Live I_D: <code>{sol.idMaPerUm.toFixed(3)} mA/µm</code></span>
                        <span>Active Bias: <code>V_GS={params.vgs.toFixed(2)}V, V_DS={params.vds.toFixed(2)}V</code></span>
                      </div>
                    </div>
                  )
                })()}
              </div>
            )}
          </div>
        </>
      )}

      {/* MODE 2: 3D PLANAR VS FINFET VS GAA NANOSHEET SCALING */}
      {subMode === 'finfet' && (
        <div className="sciCard">
          <div className="sciPlotHead">
            <div>
              <strong>Why Modern CPUs Went 3D · Planar (1-Side) vs FinFET (3-Side) vs GAA Nanosheet (4-Side)</strong>
              <span className="sciSubline">
                Drag Gate Length L_g down to 12–14 nm! All three cross-sections share ONE fixed potential
                scale so Planar subsurface DIBL leakage vs FinFET/GAA gate control is immediately unmistakable!
              </span>
            </div>
            <div className="sciBtnRow">
              <div className="sciSegBtns">
                <button className={!highK3d ? 'on' : ''} onClick={() => setHighK3d(false)}>
                  SiO₂ (κ=3.9)
                </button>
                <button className={highK3d ? 'on' : ''} onClick={() => setHighK3d(true)}>
                  High-κ HfO₂ (κ=22)
                </button>
              </div>
              <div className="sciSegBtns">
                {(
                  [
                    ['planar', '1-Side Planar'],
                    ['finfet', '3-Side FinFET'],
                    ['gaa', '4-Side GAA Nanosheet'],
                  ] as Array<[GateArch3D, string]>
                ).map(([id, lbl]) => (
                  <button key={id} className={arch3d === id ? 'on' : ''} onClick={() => setArch3d(id)}>
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="sciFinfetLayout">
            <div className="sciPlotCard">
              <div className="sciPlotHead">
                <strong>3D Device Geometry · {active3d.label} ({globalMaterial})</strong>
                <code>
                  L_g = {params.gateLengthNm} nm · ⟨φ_ch⟩ = {activeMeanPhiV.toFixed(2)} V (Drag to Orbit)
                </code>
              </div>
              <Finfet3DViewport
                arch={arch3d}
                gateLengthNm={params.gateLengthNm}
                gateControlFactor={active3d.gateControlFactor}
                meanChannelPhiV={activeMeanPhiV}
                diblMvPerV={active3d.diblMvPerV}
                highK={highK3d}
              />
            </div>

            <div className="sciPlotCard" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div className="sciPlotHead" style={{ width: '100%' }}>
                <strong>Solved Transverse 3D Poisson Slice φ(y, z)</strong>
                <code>λ_3D = {active3d.naturalLengthNm.toFixed(1)} nm</code>
              </div>
              <CrossSectionCanvas sol={active3d} phiRange={sharedPhiRange} />
              <div className="sciReadoutStrip" style={{ width: '100%', justifyContent: 'center' }}>
                <span>Purple: <code>Gate Metal</code></span>
                <span>Gold: <code>{highK3d ? 'HfO₂' : 'SiO₂'}</code></span>
                <span>Cyan/Glow: <code>{globalMaterial} Channel φ</code></span>
              </div>
            </div>
          </div>

          {/* Quantitative Side-by-Side Architecture Scaling Comparison with SHARED-SCALE Cross-Section Heatmaps! */}
          <div className="sciArchTable">
            {[planar3d, finfet3d, gaa3d].map((a) => (
              <button
                key={a.arch}
                className={'sciArchCard' + (arch3d === a.arch ? ' on' : '')}
                onClick={() => setArch3d(a.arch)}
              >
                <div className="sciArchHead">
                  <strong>{a.label}</strong>
                  <code>{a.gateSides}× Wrap</code>
                </div>
                <div className="sciArchBody">
                  <CrossSectionCanvas sol={a} phiRange={sharedPhiRange} compact />
                  <div className="sciArchMetrics">
                    <span>Gate Control γ_G: <b>{(a.gateControlFactor * 100).toFixed(1)}%</b></span>
                    <span>
                      DIBL:{' '}
                      <b style={{ color: a.diblMvPerV > 110 ? '#ff6b8a' : '#5ef5d8' }}>
                        {a.diblMvPerV.toFixed(0)} mV/V
                      </b>
                    </span>
                    <span>Subthreshold S: <b>{a.subthresholdSwingMvDec.toFixed(1)} mV/dec</b></span>
                    <span>
                      Off-Leakage vs Planar:{' '}
                      <b className="good">
                        {a.arch === 'planar' ? '1.0× (ref)' : `${a.leakageSuppressionVsPlanar.toFixed(1)}× lower`}
                      </b>
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>

          <div className="sciThreeSliders" style={{ marginTop: 10 }}>
            <label>
              <span>Gate Length L_g (Shrink to 12 nm!) <code>{params.gateLengthNm} nm</code></span>
              <input type="range" min={12} max={90} step={2} value={params.gateLengthNm} onChange={(e) => setParams((p) => ({ ...p, gateLengthNm: Number(e.target.value) }))} />
            </label>
            <label>
              <span>Gate Bias V_GS <code>{params.vgs.toFixed(2)} V</code></span>
              <input type="range" min={0} max={1.8} step={0.05} value={params.vgs} onChange={(e) => setParams((p) => ({ ...p, vgs: Number(e.target.value) }))} />
            </label>
            <label>
              <span>Oxide Thickness t_ox <code>{params.toxNm.toFixed(1)} nm</code></span>
              <input type="range" min={1.0} max={4.0} step={0.2} value={params.toxNm} onChange={(e) => setParams((p) => ({ ...p, toxNm: Number(e.target.value) }))} />
            </label>
          </div>
        </div>
      )}
    </div>
  )
}
