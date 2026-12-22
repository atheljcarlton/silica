// Flagship End-to-End Experiment: Intrinsic Silicon -> MOSFET -> CMOS Inverter -> Digital Logic
//
// Walks the learner through all 15 physical milestones without hardcoding transistor switching:
//   Steps 1-5:   Intrinsic Si -> p-body doping -> n+ S/D -> 4nm SiO2 gate dielectric -> contacts
//   Steps 6-10:  Apply V_GS & V_DS -> observe accumulation, depletion, inversion, channel, pinch-off
//   Steps 11-13: Measure real 2D PDE I_D-V_GS & I_D-V_DS curves for NMOS & complementary PMOS
//   Steps 14-15: Explicit transition to PDE-extracted compact MNA CMOS Inverter VTC & transient switching

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, CheckCircle2, Layers, Cpu, Zap } from 'lucide-react'
import { solveDevice } from '../../physics/transport2d.js'
import {
  compactMosCurrentMa,
  solveCmosInverterMNA,
  type CmosInverterResult,
} from '../physics/cmosCircuit'
import type { MaterialId } from '../physics/materials'
import type { ExplorationDepth } from '../types'

interface StageDef {
  id: number
  title: string
  milestone: string
  regime: '2D Poisson + Scharfetter–Gummel PDE' | '2D PDE → Compact Extraction → Circuit MNA'
  guidance: string
  fabSd: boolean
  fabGate: boolean
  fabContacts: boolean
  vgs: number
  vds: number
  showCmos?: boolean
}

const BUILD_STAGES: StageDef[] = [
  {
    id: 1,
    title: '1. Intrinsic / p-Body Substrate',
    milestone: 'Steps 1–2: Silicon substrate & acceptor doping',
    regime: '2D Poisson + Scharfetter–Gummel PDE',
    guidance:
      'Uniform p-type silicon body (N_A = 8×10¹⁶ cm⁻³). Holes dominate everywhere and no conducting n-type source/drain path exists.',
    fabSd: false,
    fabGate: false,
    fabContacts: false,
    vgs: 0,
    vds: 0,
  },
  {
    id: 2,
    title: '2. n⁺ Source & Drain Implants',
    milestone: 'Step 3: Forming back-to-back p–n junctions',
    regime: '2D Poisson + Scharfetter–Gummel PDE',
    guidance:
      'High-dose donor implants (N_D = 4×10¹⁸ cm⁻³) create n⁺ source and drain pockets separated by a p-type potential barrier — equilibrium depletion zones emerge automatically from Poisson.',
    fabSd: true,
    fabGate: false,
    fabContacts: false,
    vgs: 0,
    vds: 0,
  },
  {
    id: 3,
    title: '3. Gate Dielectric & Electrode',
    milestone: 'Steps 4–6: 4 nm SiO₂ + Gate Robin BC (Off State)',
    regime: '2D Poisson + Scharfetter–Gummel PDE',
    guidance:
      'Adding the 4 nm SiO₂ gate oxide (ε_ox = 3.9) and metal contacts establishes the MOS electrostatics. At V_GS = 0 V, V_DS = 1.8 V, the body stays depleted and drain current is negligible.',
    fabSd: true,
    fabGate: true,
    fabContacts: true,
    vgs: 0.0,
    vds: 1.8,
  },
  {
    id: 4,
    title: '4. Inversion Channel & Pinch-Off',
    milestone: 'Steps 7–10: Inversion channel formation & drift–diffusion transport',
    regime: '2D Poisson + Scharfetter–Gummel PDE',
    guidance:
      'Raising V_GS above V_th bends the surface potential downward until electrons flood the Si/SiO₂ interface (inversion), bridging source to drain. High V_DS pinches off the drain end (saturation).',
    fabSd: true,
    fabGate: true,
    fabContacts: true,
    vgs: 1.5,
    vds: 1.8,
  },
  {
    id: 5,
    title: '5. NMOS + PMOS → CMOS Inverter',
    milestone: 'Steps 11–15: PDE Characterization → MNA Inverter VTC & Transient',
    regime: '2D PDE → Compact Extraction → Circuit MNA',
    guidance:
      'Explicit abstraction boundary: we sweep the 2D PDE for both NMOS and PMOS, extract (V_th, k, λ), and solve KCL + C_L dV_out/dt = I_p − I_n to witness continuous semiconductor physics yield crisp digital logic!',
    fabSd: true,
    fabGate: true,
    fabContacts: true,
    vgs: 1.8,
    vds: 1.8,
    showCmos: true,
  },
]

function DeviceHeatmap2D({
  sol,
  field,
}: {
  sol: ReturnType<typeof solveDevice>
  field: 'n' | 'p' | 'phi' | 'rho'
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const cvs = canvasRef.current
    if (!cvs) return
    const ctx = cvs.getContext('2d')
    if (!ctx) return
    const { nx, ny } = sol
    const img = ctx.createImageData(nx, ny)
    const vals = new Float64Array(nx * ny)
    let lo = Infinity
    let hi = -Infinity
    for (let i = 0; i < vals.length; i++) {
      let v = 0
      if (field === 'n') v = Math.log10(Math.max(1e6, sol.n[i]))
      else if (field === 'p') v = Math.log10(Math.max(1e6, sol.p[i]))
      else if (field === 'phi') v = sol.phi[i]
      else v = Math.sign(sol.rho[i]) * Math.log10(1 + Math.abs(sol.rho[i]) * 1e4)
      vals[i] = v
      if (v < lo) lo = v
      if (v > hi) hi = v
    }
    const span = Math.max(1e-9, hi - lo)
    for (let i = 0; i < vals.length; i++) {
      const t = (vals[i] - lo) / span
      let r = 0
      let g = 0
      let b = 0
      if (field === 'n') {
        // Dark indigo -> cyan -> bright gold
        r = Math.round(16 + 235 * Math.pow(t, 1.8))
        g = Math.round(20 + 215 * Math.pow(t, 0.85))
        b = Math.round(48 + 195 * Math.sin(t * Math.PI * 0.85))
      } else if (field === 'p') {
        // Dark slate -> magenta -> rose
        r = Math.round(25 + 225 * Math.pow(t, 0.75))
        g = Math.round(18 + 120 * Math.pow(t, 1.6))
        b = Math.round(52 + 165 * Math.sin(t * Math.PI * 0.85))
      } else {
        // Diverging cool-warm
        r = Math.round(28 + 220 * t)
        g = Math.round(38 + 170 * (1 - Math.abs(2 * t - 1)))
        b = Math.round(235 - 185 * t)
      }
      img.data[i * 4] = r
      img.data[i * 4 + 1] = g
      img.data[i * 4 + 2] = b
      img.data[i * 4 + 3] = 255
    }
    const off = document.createElement('canvas')
    off.width = nx
    off.height = ny
    off.getContext('2d')?.putImageData(img, 0, 0)
    ctx.imageSmoothingEnabled = true
    ctx.clearRect(0, 0, cvs.width, cvs.height)
    ctx.drawImage(off, 0, 0, cvs.width, cvs.height)

    // Overlay clean physical region annotations (Source, Gate SiO2, Drain, p-Body)
    ctx.font = '600 11px "IBM Plex Mono", monospace'
    ctx.fillStyle = 'rgba(245, 248, 255, 0.92)'
    ctx.fillText('n⁺ Source', 12, 18)
    ctx.fillText('SiO₂ Gate Channel', cvs.width * 0.36, 18)
    ctx.fillText('n⁺ Drain', cvs.width - 74, 18)
    ctx.fillStyle = 'rgba(200, 210, 240, 0.7)'
    ctx.fillText('p-Si Substrate (Body = 0 V)', 12, cvs.height - 10)
  }, [sol, field])

  return <canvas ref={canvasRef} width={520} height={220} className="sciHeatmap2d" />
}

function SvgLinePlot({
  title,
  xLabel,
  yLabel,
  xVals,
  series,
  markers,
  width = 320,
  height = 172,
}: {
  title: string
  xLabel: string
  yLabel: string
  xVals: Float64Array
  series: Array<{ label: string; yVals: Float64Array; color: string; dashed?: boolean }>
  markers?: Array<{ x: number; label: string; color: string }>
  width?: number
  height?: number
}) {
  const padL = 38
  const padR = 14
  const padT = 14
  const padB = 26
  const xMin = xVals[0]
  const xMax = xVals[xVals.length - 1] || 1
  let yMin = Infinity
  let yMax = -Infinity
  for (const s of series) {
    for (let i = 0; i < s.yVals.length; i++) {
      if (s.yVals[i] < yMin) yMin = s.yVals[i]
      if (s.yVals[i] > yMax) yMax = s.yVals[i]
    }
  }
  if (!Number.isFinite(yMin)) {
    yMin = 0
    yMax = 1
  }
  if (yMax - yMin < 1e-6) yMax = yMin + 1
  const px = (x: number) => padL + ((x - xMin) / Math.max(1e-9, xMax - xMin)) * (width - padL - padR)
  const py = (y: number) => height - padB - ((y - yMin) / (yMax - yMin)) * (height - padT - padB)

  return (
    <div className="sciPlotCard">
      <div className="sciPlotHead">
        <strong>{title}</strong>
        <div className="sciLegendRow">
          {series.map((s) => (
            <span key={s.label} style={{ color: s.color }}>
              {s.dashed ? '┄' : '━'} {s.label}
            </span>
          ))}
        </div>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="sciSvgPlot">
        <line x1={padL} y1={padT} x2={padL} y2={height - padB} stroke="#363e5c" />
        <line x1={padL} y1={height - padB} x2={width - padR} y2={height - padB} stroke="#363e5c" />
        <text x={padL - 5} y={padT + 6} textAnchor="end" fill="#8f98b8" fontSize="9">
          {yMax.toFixed(2)}
        </text>
        <text x={padL - 5} y={height - padB} textAnchor="end" fill="#8f98b8" fontSize="9">
          {yMin.toFixed(2)}
        </text>
        <text x={(padL + width - padR) / 2} y={height - 5} textAnchor="middle" fill="#8f98b8" fontSize="9">
          {xLabel}
        </text>
        <text
          x={11}
          y={(padT + height - padB) / 2}
          textAnchor="middle"
          fill="#8f98b8"
          fontSize="9"
          transform={`rotate(-90 11 ${(padT + height - padB) / 2})`}
        >
          {yLabel}
        </text>

        {markers?.map((m) => (
          <g key={m.label}>
            <line
              x1={px(m.x)}
              y1={padT}
              x2={px(m.x)}
              y2={height - padB}
              stroke={m.color}
              strokeDasharray="3 2"
              strokeWidth="1"
            />
            <text x={px(m.x) + 3} y={padT + 10} fill={m.color} fontSize="8.5">
              {m.label}
            </text>
          </g>
        ))}

        {series.map((s) => {
          const d = Array.from(s.yVals, (y, i) => `${i ? 'L' : 'M'}${px(xVals[i]).toFixed(1)} ${py(y).toFixed(1)}`).join(' ')
          return (
            <path
              key={s.label}
              d={d}
              fill="none"
              stroke={s.color}
              strokeWidth={s.dashed ? 1.4 : 2.1}
              strokeDasharray={s.dashed ? '4 3' : undefined}
            />
          )
        })}
      </svg>
    </div>
  )
}

export function TransistorBuilder({
  depth,
  globalMaterial,
  globalTempK,
  globalToxNm,
  onCmosResult,
  onOpenChip,
  onOpenFullDie,
  initialStageIdx = 3,
}: {
  depth: ExplorationDepth
  globalMaterial?: MaterialId
  globalTempK?: number
  globalToxNm?: number
  onCmosResult: (res: CmosInverterResult) => void
  onOpenChip?: (id: string) => void
  onOpenFullDie?: () => void
  initialStageIdx?: number
}) {
  const [stageIdx, setStageIdx] = useState(initialStageIdx)
  useEffect(() => {
    setStageIdx(initialStageIdx)
  }, [initialStageIdx])
  const stage = BUILD_STAGES[stageIdx]

  const [vgs, setVgs] = useState(stage.vgs)
  const [vds, setVds] = useState(stage.vds)
  const [field, setField] = useState<'n' | 'p' | 'phi' | 'rho'>('n')
  const [wpRatio, setWpRatio] = useState(2.2)
  const [loadCapFf, setLoadCapFf] = useState(25)
  const [vinProbe, setVinProbe] = useState(0.9)

  useEffect(() => {
    setVgs(stage.vgs)
    setVds(stage.vds)
  }, [stageIdx])

  // Live 2D Poisson + Scharfetter-Gummel solve for current fabrication & bias
  const deviceSol = useMemo(
    () =>
      solveDevice(
        'NMOS',
        {
          fabSd: stage.fabSd,
          fabGate: stage.fabGate,
          fabContacts: stage.fabContacts,
          vgs,
          vds,
          width: 1.2,
        },
        { nx: 41, ny: 21, maxIter: 1100, tolerance: 5e-5 },
      ),
    [stage.fabSd, stage.fabGate, stage.fabContacts, vgs, vds],
  )

  // Live 2D PDE characterization & MNA CMOS Inverter coupled to active Material / T / t_ox!
  const env = useMemo(
    () =>
      globalMaterial !== undefined || globalTempK !== undefined || globalToxNm !== undefined
        ? { material: globalMaterial ?? 'Si', tempK: globalTempK ?? 300, toxNm: globalToxNm ?? 4.0 }
        : undefined,
    [globalMaterial, globalTempK, globalToxNm],
  )
  const cmos = useMemo(
    () => solveCmosInverterMNA(1.8, wpRatio, loadCapFf, env),
    [wpRatio, loadCapFf, env],
  )
  const charData = cmos.extracted

  // Graphical Load-Line Curves I_D,n(V_out) vs I_D,p(V_DD - V_out) synced to draggable V_in slider!
  const loadLine = useMemo(() => {
    const vdd = cmos.vdd
    const nPts = 73
    const voutGrid = new Float64Array(nPts)
    const iNmos = new Float64Array(nPts)
    const iPmos = new Float64Array(nPts)
    let iMax = 0.05
    for (let i = 0; i < nPts; i++) {
      const vo = (i / (nPts - 1)) * vdd
      voutGrid[i] = vo
      const inVal = compactMosCurrentMa(vinProbe, vo, charData.nmos)
      const ipVal = compactMosCurrentMa(vdd - vinProbe, vdd - vo, charData.pmos)
      iNmos[i] = inVal
      iPmos[i] = ipVal
      if (inVal > iMax) iMax = inVal
      if (ipVal > iMax) iMax = ipVal
    }
    // Exact KCL operating intersection I_Dp(V_DD - V_in, V_DD - V_out) === I_Dn(V_in, V_out)
    let lo = 0
    let hi = vdd
    for (let it = 0; it < 42; it++) {
      const mid = 0.5 * (lo + hi)
      const diff =
        compactMosCurrentMa(vdd - vinProbe, vdd - mid, charData.pmos) -
        compactMosCurrentMa(vinProbe, mid, charData.nmos)
      if (diff > 0) lo = mid
      else hi = mid
    }
    const voutEq = 0.5 * (lo + hi)
    const idEq = compactMosCurrentMa(vinProbe, voutEq, charData.nmos)
    // Also scale axis smoothly against peak full-rail drive so curve movement is dramatic & legible
    const fullDriveMax = Math.max(
      iMax,
      compactMosCurrentMa(vdd, vdd, charData.nmos) * 0.35,
      compactMosCurrentMa(vdd, vdd, charData.pmos) * 0.35,
      0.1,
    )
    return { voutGrid, iNmos, iPmos, voutEq, idEq, iMax: fullDriveMax * 1.12 }
  }, [cmos.vdd, vinProbe, charData.nmos, charData.pmos])

  useEffect(() => {
    onCmosResult(cmos)
  }, [cmos, onCmosResult])

  // Compute channel midpoint surface electron concentration to detect actual physical inversion!
  const mid = Math.floor(deviceSol.nx / 2)
  const nSurf = deviceSol.n[mid]
  const pSurf = deviceSol.p[mid]
  const regimeLabel = !stage.fabGate
    ? 'No Gate Structure'
    : nSurf > 8e16
      ? 'Strong Inversion (n_surf > N_A)'
      : nSurf > pSurf
        ? 'Weak Inversion'
        : pSurf > 1.2e17
          ? 'Accumulation'
          : 'Depletion'

  return (
    <div className="sciBuilderWrap">
      {/* 5-stage milestone stepper */}
      <div className="sciStepper">
        {BUILD_STAGES.map((st, idx) => (
          <button
            key={st.id}
            className={'sciStepBtn' + (idx === stageIdx ? ' active' : idx < stageIdx ? ' done' : '')}
            onClick={() => setStageIdx(idx)}
          >
            {idx < stageIdx ? <CheckCircle2 size={13} /> : <span className="sciStepNum">{st.id}</span>}
            <span>{st.title}</span>
          </button>
        ))}
      </div>

      {/* Stage banner & explicit abstraction disclosure */}
      <div className="sciStageBanner">
        <div>
          <div className="sciTinyHead">
            {stage.milestone} · <span className="sciAccent">{stage.regime}</span>
          </div>
          {depth !== 'research' && <p className="sciGuidance">{stage.guidance}</p>}
        </div>
        <div className="sciMetricPills">
          <div>
            <span>Channel Regime</span>
            <strong>{regimeLabel}</strong>
          </div>
          <div>
            <span>2D PDE I_D</span>
            <strong>{deviceSol.idMa.toFixed(3)} mA</strong>
          </div>
          <div>
            <span>PDE Residual</span>
            <strong>{deviceSol.residual.toExponential(1)}</strong>
          </div>
        </div>
      </div>

      {!stage.showCmos ? (
        <div className="sciTwoCol">
          <div className="sciCard">
            <div className="sciPlotHead">
              <strong>Live 2D Cross-Section · Poisson + Scharfetter–Gummel</strong>
              <div className="sciSegBtns">
                {(
                  [
                    ['n', 'log₁₀ n (e⁻)'],
                    ['p', 'log₁₀ p (h⁺)'],
                    ['phi', 'φ(x,y) [V]'],
                    ['rho', 'ρ(x,y)'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    className={field === k ? 'on' : ''}
                    onClick={() => setField(k)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <DeviceHeatmap2D sol={deviceSol} field={field} />
            <div className="sciReadoutStrip">
              <span>
                Surface n(x_mid): <code>{nSurf.toExponential(2)} cm⁻³</code>
              </span>
              <span>
                Surface p(x_mid): <code>{pSurf.toExponential(2)} cm⁻³</code>
              </span>
              <span>
                Flux spread: <code>{deviceSol.spreadMa.toExponential(1)} mA</code>
              </span>
              <span>
                Iters: <code>{deviceSol.iterations}</code>
              </span>
            </div>
          </div>

          <div className="sciCard">
            <div className="sciPlotHead">
              <strong>Interactive Bias &amp; 2D PDE Characterization</strong>
            </div>
            <div className="sciSliders">
              <label>
                <span>
                  Gate Voltage V_GS <code>{vgs.toFixed(2)} V</code>
                </span>
                <input
                  type="range"
                  min={-0.6}
                  max={1.8}
                  step={0.05}
                  value={vgs}
                  disabled={!stage.fabGate}
                  onChange={(e) => setVgs(Number(e.target.value))}
                />
              </label>
              <label>
                <span>
                  Drain Voltage V_DS <code>{vds.toFixed(2)} V</code>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1.8}
                  step={0.05}
                  value={vds}
                  disabled={!stage.fabContacts}
                  onChange={(e) => setVds(Number(e.target.value))}
                />
              </label>
            </div>
            <SvgLinePlot
              title="2D PDE Output Family I_D(V_DS)"
              xLabel="Drain-Source Voltage V_DS [V]"
              yLabel="I_D [mA]"
              xVals={charData.outputNmos.vds}
              series={charData.outputNmos.curves.map((c, idx) => ({
                label: `V_GS=${c.vgs.toFixed(1)}V`,
                yVals: c.idMa,
                color: ['#8f98ff', '#55f5de', '#ffbe6b'][idx],
              }))}
            />
          </div>
        </div>
      ) : (
        <div className="sciCmosGrid">
          <div className="sciCard">
            <div className="sciPlotHead">
              <strong>
                Stage A→B: 2D PDE Transfer Curves &amp; Compact Fit ({globalMaterial ?? 'Si'} · {globalTempK ?? 300} K)
              </strong>
              <code>RMS err: {Math.max(charData.nmos.fitRmsMa, charData.pmos.fitRmsMa).toFixed(3)} mA</code>
            </div>
            <SvgLinePlot
              title="Extracted I_D(|V_GS|) at V_DS = 1.8 V"
              xLabel="|V_GS| [V]"
              yLabel="I_D [mA]"
              xVals={charData.transfer.vgs}
              series={[
                { label: 'NMOS PDE', yVals: charData.transfer.idNmosMa, color: '#55f5de' },
                { label: 'NMOS Fit', yVals: charData.transfer.fitNmosMa, color: '#55f5de', dashed: true },
                { label: 'PMOS PDE', yVals: charData.transfer.idPmosMa, color: '#f468a2' },
                { label: 'PMOS Fit', yVals: charData.transfer.fitPmosMa, color: '#f468a2', dashed: true },
              ]}
              markers={[
                { x: charData.nmos.vthV, label: `Vth,n=${charData.nmos.vthV.toFixed(2)}V`, color: '#55f5de' },
              ]}
            />
            <div className="sciSliders" style={{ marginTop: 8 }}>
              <label>
                <span>
                  PMOS/NMOS Width Ratio W_p/W_n <code>{wpRatio.toFixed(1)}×</code>
                </span>
                <input
                  type="range"
                  min={1.0}
                  max={3.5}
                  step={0.1}
                  value={wpRatio}
                  onChange={(e) => setWpRatio(Number(e.target.value))}
                />
              </label>
              <label>
                <span>
                  Load Capacitance C_L <code>{loadCapFf} fF</code>
                </span>
                <input
                  type="range"
                  min={5}
                  max={80}
                  step={5}
                  value={loadCapFf}
                  onChange={(e) => setLoadCapFf(Number(e.target.value))}
                />
              </label>
            </div>
          </div>

          {/* Dual-Axis DC VTC: Left Y = V_out [V], Dedicated Right Y = I_DD [mA], Unity Diagonal, Shaded NM_L / NM_H! */}
          <div className="sciCard">
            <div className="sciPlotHead">
              <strong>Stage C: CMOS Inverter DC VTC (KCL Bisection)</strong>
              <code>
                V_M = {cmos.vtc.vmV.toFixed(2)} V · |A_v| = {cmos.vtc.maxGain.toFixed(1)}
              </code>
            </div>
            {(() => {
              const W = 360
              const H = 192
              const pL = 38
              const pR = 42
              const pT = 16
              const pB = 28
              const vdd = cmos.vdd
              const iPeak = Math.max(0.05, cmos.vtc.peakShortCircuitMa * 1.12)
              const px = (v: number) => pL + (Math.max(0, Math.min(vdd, v)) / vdd) * (W - pL - pR)
              const pyV = (v: number) => H - pB - (Math.max(0, Math.min(vdd, v)) / vdd) * (H - pT - pB)
              const pyI = (mA: number) => H - pB - (Math.max(0, Math.min(iPeak, mA)) / iPeak) * (H - pT - pB)

              const voutPath = Array.from(
                cmos.vtc.vin,
                (v, i) => `${i ? 'L' : 'M'}${px(v).toFixed(1)} ${pyV(cmos.vtc.vout[i]).toFixed(1)}`,
              ).join(' ')
              const iddPath = Array.from(
                cmos.vtc.vin,
                (v, i) => `${i ? 'L' : 'M'}${px(v).toFixed(1)} ${pyI(cmos.vtc.iddMa[i]).toFixed(1)}`,
              ).join(' ')

              return (
                <div className="sciPlotCard">
                  <div className="sciPlotHead">
                    <strong>V_out(V_in) + Dedicated Right Axis I_DD</strong>
                    <div className="sciLegendRow">
                      <span style={{ color: '#b794ff' }}>━ V_out [V]</span>
                      <span style={{ color: '#ffbe6b' }}>┄ I_DD [mA]</span>
                    </div>
                  </div>
                  <svg
                    viewBox={`0 0 ${W} ${H}`}
                    className="sciSvgPlot"
                    style={{ cursor: 'crosshair' }}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect()
                      const frac = ((e.clientX - rect.left) * W / rect.width - pL) / (W - pL - pR)
                      const nextV = Math.max(0, Math.min(vdd, Math.round(frac * vdd * 50) / 50))
                      setVinProbe(nextV)
                    }}
                  >
                    {/* Shaded NM_L [0 .. V_IL] and NM_H [V_IH .. V_DD] Noise Margin Bands */}
                    <rect
                      x={px(0)}
                      y={pT}
                      width={Math.max(0, px(cmos.vtc.vilV) - px(0))}
                      height={H - pT - pB}
                      fill="rgba(85, 245, 222, 0.09)"
                    />
                    <rect
                      x={px(cmos.vtc.vihV)}
                      y={pT}
                      width={Math.max(0, px(vdd) - px(cmos.vtc.vihV))}
                      height={H - pT - pB}
                      fill="rgba(183, 148, 255, 0.10)"
                    />
                    <text x={(px(0) + px(cmos.vtc.vilV)) * 0.5} y={pT + 11} textAnchor="middle" fill="#55f5de" fontSize="8">
                      NM_L
                    </text>
                    <text x={(px(cmos.vtc.vihV) + px(vdd)) * 0.5} y={pT + 11} textAnchor="middle" fill="#b794ff" fontSize="8">
                      NM_H
                    </text>

                    {/* Horizontal gridlines + Left (V) & Right (mA) Y-axis ticks */}
                    {[0, 0.5, 1].map((f, yi) => {
                      const y = H - pB - f * (H - pT - pB)
                      return (
                        <g key={yi}>
                          <line x1={pL} y1={y} x2={W - pR} y2={y} stroke="#1c243b" strokeWidth={0.9} />
                          <text x={pL - 4} y={y + 3} textAnchor="end" fill="#b794ff" fontSize="8.2">
                            {(f * vdd).toFixed(1)}V
                          </text>
                          <text x={W - pR + 4} y={y + 3} textAnchor="start" fill="#ffbe6b" fontSize="8.2">
                            {(f * iPeak).toFixed(2)}
                          </text>
                        </g>
                      )
                    })}

                    {/* Unity diagonal V_out = V_in */}
                    <line
                      x1={px(0)}
                      y1={pyV(0)}
                      x2={px(vdd)}
                      y2={pyV(vdd)}
                      stroke="#5d6b94"
                      strokeDasharray="3 3"
                      strokeWidth={1.1}
                    />
                    <text x={px(vdd * 0.84)} y={pyV(vdd * 0.87)} fill="#7f8eb8" fontSize="7.8">
                      V_out=V_in
                    </text>

                    {/* V_M switching threshold vertical guide */}
                    <line
                      x1={px(cmos.vtc.vmV)}
                      y1={pT}
                      x2={px(cmos.vtc.vmV)}
                      y2={H - pB}
                      stroke="#55f5de"
                      strokeDasharray="2 3"
                      opacity={0.55}
                    />

                    {/* Dedicated right-axis I_DD(V_in) short-circuit spike */}
                    <path d={iddPath} fill="none" stroke="#ffbe6b" strokeWidth={1.7} strokeDasharray="4 3" />
                    {/* Left-axis V_out(V_in) VTC curve */}
                    <path d={voutPath} fill="none" stroke="#b794ff" strokeWidth={2.3} />

                    {/* Live synced V_in operating cursor & dot */}
                    <line
                      x1={px(vinProbe)}
                      y1={pT}
                      x2={px(vinProbe)}
                      y2={H - pB}
                      stroke="#ffffff"
                      strokeDasharray="2 2"
                      opacity={0.45}
                    />
                    <circle
                      cx={px(vinProbe)}
                      cy={pyV(loadLine.voutEq)}
                      r={4.8}
                      fill="#55f5de"
                      stroke="#090d17"
                      strokeWidth={1.5}
                    />

                    {/* Axes */}
                    <line x1={pL} y1={pT} x2={pL} y2={H - pB} stroke="#363e5c" />
                    <line x1={W - pR} y1={pT} x2={W - pR} y2={H - pB} stroke="#5c4928" />
                    <line x1={pL} y1={H - pB} x2={W - pR} y2={H - pB} stroke="#363e5c" />
                    <text x={(pL + W - pR) / 2} y={H - 6} textAnchor="middle" fill="#8f98b8" fontSize="8.5">
                      Input Voltage V_in [0 … {vdd.toFixed(1)} V] (Click to probe)
                    </text>
                    <text x={W - 6} y={(pT + H - pB) / 2} textAnchor="middle" fill="#ffbe6b" fontSize="8" transform={`rotate(90 ${W - 6} ${(pT + H - pB) / 2})`}>
                      I_DD (mA)
                    </text>
                  </svg>
                </div>
              )
            })()}
            <div className="sciReadoutStrip">
              <span>
                NM_L: <code>{cmos.vtc.nmlV.toFixed(2)} V</code>
              </span>
              <span>
                NM_H: <code>{cmos.vtc.nmhV.toFixed(2)} V</code>
              </span>
              <span>
                Peak I_sc: <code>{cmos.vtc.peakShortCircuitMa.toFixed(2)} mA</code>
              </span>
            </div>
          </div>

          {/* Interactive Graphical Load-Line Intersection Plot synced to draggable V_in slider! */}
          <div className="sciCard sciFullSpan">
            <div className="sciPlotHead">
              <div>
                <strong>Graphical Load-Line Operating Point · I_D,n(V_out) vs I_D,p(V_DD − V_out)</strong>
                <span className="sciSubline">
                  Drag <b>V_in</b> from 0 V → 1.8 V to watch the cyan NMOS pull-down curve rise, the pink PMOS
                  pull-up load line fall, and their KCL intersection (I_n = I_p) trace out the digital VTC!
                </span>
              </div>
              <div className="sciBtnRow">
                <button className="sciMiniBtn" onClick={() => setVinProbe(0.0)}>V_in = 0 V (Logic 0)</button>
                <button className="sciMiniBtn" onClick={() => setVinProbe(Number(cmos.vtc.vmV.toFixed(2)))}>
                  V_in = V_M ({cmos.vtc.vmV.toFixed(2)} V)
                </button>
                <button className="sciMiniBtn" onClick={() => setVinProbe(cmos.vdd)}>V_in = 1.8 V (Logic 1)</button>
              </div>
            </div>

            <div className="sciTwoCol">
              {(() => {
                const W = 380
                const H = 174
                const pL = 44
                const pR = 16
                const pT = 16
                const pB = 28
                const vdd = cmos.vdd
                const px = (v: number) => pL + (v / vdd) * (W - pL - pR)
                const py = (mA: number) => H - pB - (Math.min(loadLine.iMax, mA) / loadLine.iMax) * (H - pT - pB)
                const nPath = Array.from(
                  loadLine.voutGrid,
                  (v, i) => `${i ? 'L' : 'M'}${px(v).toFixed(1)} ${py(loadLine.iNmos[i]).toFixed(1)}`,
                ).join(' ')
                const pPath = Array.from(
                  loadLine.voutGrid,
                  (v, i) => `${i ? 'L' : 'M'}${px(v).toFixed(1)} ${py(loadLine.iPmos[i]).toFixed(1)}`,
                ).join(' ')
                const eqX = px(loadLine.voutEq)
                const eqY = py(loadLine.idEq)

                return (
                  <div className="sciPlotCard">
                    <div className="sciPlotHead">
                      <strong>KCL Intersection at V_in = {vinProbe.toFixed(2)} V</strong>
                      <div className="sciLegendRow">
                        <span style={{ color: '#55f5de' }}>━ I_D,n(V_out)</span>
                        <span style={{ color: '#f468a2' }}>━ I_D,p(V_DD−V_out)</span>
                      </div>
                    </div>
                    <svg viewBox={`0 0 ${W} ${H}`} className="sciSvgPlot">
                      {[0, 0.5, 1].map((f, yi) => {
                        const y = H - pB - f * (H - pT - pB)
                        return (
                          <g key={yi}>
                            <line x1={pL} y1={y} x2={W - pR} y2={y} stroke="#1c243b" strokeWidth={0.9} />
                            <text x={pL - 5} y={y + 3} textAnchor="end" fill="#8f98b8" fontSize="8.2">
                              {(f * loadLine.iMax).toFixed(2)}
                            </text>
                          </g>
                        )
                      })}
                      <path d={nPath} fill="none" stroke="#55f5de" strokeWidth={2.2} />
                      <path d={pPath} fill="none" stroke="#f468a2" strokeWidth={2.2} />
                      {/* Dashed drop lines from KCL intersection to V_out and I_DD axes */}
                      <line x1={eqX} y1={eqY} x2={eqX} y2={H - pB} stroke="#ffbe6b" strokeDasharray="3 2" />
                      <line x1={pL} y1={eqY} x2={eqX} y2={eqY} stroke="#ffbe6b" strokeDasharray="3 2" />
                      <circle cx={eqX} cy={eqY} r={5.4} fill="#ffbe6b" stroke="#090d17" strokeWidth={1.6} />
                      <text
                        x={eqX + (eqX > W - 110 ? -8 : 8)}
                        y={Math.max(pT + 11, eqY - 7)}
                        textAnchor={eqX > W - 110 ? 'end' : 'start'}
                        fill="#ffbe6b"
                        fontSize="8.8"
                        fontWeight="700"
                      >
                        V_out={loadLine.voutEq.toFixed(2)}V
                      </text>
                      <line x1={pL} y1={pT} x2={pL} y2={H - pB} stroke="#363e5c" />
                      <line x1={pL} y1={H - pB} x2={W - pR} y2={H - pB} stroke="#363e5c" />
                      <text x={pL} y={H - 10} textAnchor="start" fill="#8f98b8" fontSize="8">0 V</text>
                      <text x={(pL + W - pR) / 2} y={H - 5} textAnchor="middle" fill="#8f98b8" fontSize="8.5">
                        Output Voltage V_out [V]
                      </text>
                      <text x={W - pR} y={H - 10} textAnchor="end" fill="#8f98b8" fontSize="8">{vdd.toFixed(1)} V</text>
                      <text x={11} y={(pT + H - pB) / 2} textAnchor="middle" fill="#8f98b8" fontSize="8.2" transform={`rotate(-90 11 ${(pT + H - pB) / 2})`}>
                        I_D (mA)
                      </text>
                    </svg>
                  </div>
                )
              })()}

              <div className="sciControlsCol" style={{ justifyContent: 'space-between' }}>
                <div className="sciSliders">
                  <label>
                    <span>
                      Interactive Input Voltage V_in (Synced to VTC!) <code>{vinProbe.toFixed(2)} V</code>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={cmos.vdd}
                      step={0.02}
                      value={vinProbe}
                      onChange={(e) => setVinProbe(Number(e.target.value))}
                    />
                  </label>
                </div>
                <div className="sciMetricPills">
                  <div style={{ flex: 1 }}>
                    <span>Settled Output V_out</span>
                    <strong style={{ color: '#55f5de' }}>{loadLine.voutEq.toFixed(3)} V</strong>
                  </div>
                  <div style={{ flex: 1 }}>
                    <span>Branch Current I_DD</span>
                    <strong style={{ color: '#ffbe6b' }}>{loadLine.idEq.toFixed(3)} mA</strong>
                  </div>
                  <div style={{ flex: 1 }}>
                    <span>Logic Output</span>
                    <strong>{loadLine.voutEq > cmos.vdd * 0.65 ? 'HIGH (1)' : loadLine.voutEq < cmos.vdd * 0.35 ? 'LOW (0)' : 'TRANSITION'}</strong>
                  </div>
                </div>
                <div className="sciInsightBox">
                  <strong>Why Static CMOS Draws ~Zero Power:</strong> At <code>V_in = 0 V</code> or <code>1.8 V</code>,
                  one transistor is completely OFF so the two curves cross right on the <code>I_D = 0</code> axis.
                  Current flows <em>only</em> while <code>V_in</code> sweeps through the middle transition near <code>V_M</code>!
                </div>
              </div>
            </div>
          </div>

          {/* Transient Switching Waveform with Overlaid iNmosMa & iPmosMa Current Spikes! */}
          <div className="sciCard sciFullSpan">
            <div className="sciPlotHead">
              <strong>Stage C: Implicit Backward-Euler MNA Transient Switching (Voltages + Transistor Current Spikes)</strong>
              <code>
                t_PHL = {cmos.transient.tPhlPs.toFixed(1)} ps · t_PLH = {cmos.transient.tPlhPs.toFixed(1)} ps · E_sw ={' '}
                {cmos.transient.switchingEnergyFj.toFixed(1)} fJ (C_L·V_DD² ={' '}
                {cmos.transient.idealCapEnergyFj.toFixed(1)} fJ)
              </code>
            </div>
            {(() => {
              const W = 720
              const H = 182
              const pL = 42
              const pR = 46
              const pT = 16
              const pB = 28
              const tr = cmos.transient
              const tMax = tr.timePs[tr.timePs.length - 1] || 120
              const vdd = cmos.vdd
              let iPeak = 0.05
              for (let i = 0; i < tr.iNmosMa.length; i++) {
                if (tr.iNmosMa[i] > iPeak) iPeak = tr.iNmosMa[i]
                if (tr.iPmosMa[i] > iPeak) iPeak = tr.iPmosMa[i]
              }
              iPeak *= 1.15
              const px = (t: number) => pL + (t / tMax) * (W - pL - pR)
              const pyV = (v: number) => H - pB - (Math.max(0, Math.min(vdd, v)) / vdd) * (H - pT - pB)
              const pyI = (mA: number) => H - pB - (Math.max(0, Math.min(iPeak, mA)) / iPeak) * (H - pT - pB)
              const mkV = (arr: Float64Array) =>
                Array.from(tr.timePs, (t, i) => `${i ? 'L' : 'M'}${px(t).toFixed(1)} ${pyV(arr[i]).toFixed(1)}`).join(' ')
              const mkI = (arr: Float64Array) =>
                Array.from(tr.timePs, (t, i) => `${i ? 'L' : 'M'}${px(t).toFixed(1)} ${pyI(arr[i]).toFixed(1)}`).join(' ')
              const nSpikeLine = mkI(tr.iNmosMa)
              const pSpikeLine = mkI(tr.iPmosMa)

              return (
                <div className="sciPlotCard">
                  <div className="sciPlotHead">
                    <strong>Digital Logic Rails + Switching Current Pulses I_NMOS(t), I_PMOS(t)</strong>
                    <div className="sciLegendRow">
                      <span style={{ color: '#7e89b8' }}>┄ V_in [V]</span>
                      <span style={{ color: '#55f5de' }}>━ V_out [V]</span>
                      <span style={{ color: '#ffbe6b' }}>━ I_NMOS [mA]</span>
                      <span style={{ color: '#f468a2' }}>━ I_PMOS [mA]</span>
                    </div>
                  </div>
                  <svg viewBox={`0 0 ${W} ${H}`} className="sciSvgPlot">
                    {[0, 0.5, 1].map((f, yi) => {
                      const y = H - pB - f * (H - pT - pB)
                      return (
                        <g key={yi}>
                          <line x1={pL} y1={y} x2={W - pR} y2={y} stroke="#1c243b" strokeWidth={0.9} />
                          <text x={pL - 5} y={y + 3} textAnchor="end" fill="#55f5de" fontSize="8.5">
                            {(f * vdd).toFixed(1)}V
                          </text>
                          <text x={W - pR + 5} y={y + 3} textAnchor="start" fill="#ffbe6b" fontSize="8.5">
                            {(f * iPeak).toFixed(2)}mA
                          </text>
                        </g>
                      )
                    })}
                    {/* Shaded current spike pulses */}
                    <path
                      d={`${nSpikeLine} L${px(tMax).toFixed(1)} ${H - pB} L${pL} ${H - pB} Z`}
                      fill="rgba(255, 190, 107, 0.16)"
                    />
                    <path
                      d={`${pSpikeLine} L${px(tMax).toFixed(1)} ${H - pB} L${pL} ${H - pB} Z`}
                      fill="rgba(244, 104, 162, 0.16)"
                    />
                    <path d={nSpikeLine} fill="none" stroke="#ffbe6b" strokeWidth={1.6} />
                    <path d={pSpikeLine} fill="none" stroke="#f468a2" strokeWidth={1.6} />
                    {/* Voltage waveforms */}
                    <path d={mkV(tr.vin)} fill="none" stroke="#7e89b8" strokeWidth={1.6} strokeDasharray="4 3" />
                    <path d={mkV(tr.vout)} fill="none" stroke="#55f5de" strokeWidth={2.4} />
                    <line x1={pL} y1={pT} x2={pL} y2={H - pB} stroke="#363e5c" />
                    <line x1={W - pR} y1={pT} x2={W - pR} y2={H - pB} stroke="#5c4928" />
                    <line x1={pL} y1={H - pB} x2={W - pR} y2={H - pB} stroke="#363e5c" />
                    <text x={(pL + W - pR) / 2} y={H - 6} textAnchor="middle" fill="#8f98b8" fontSize="8.5">
                      Time [0 … {tMax.toFixed(0)} ps] · Current spikes only during 0→1 &amp; 1→0 edges!
                    </text>
                  </svg>
                </div>
              )
            })()}
            <div className="sciBridgeBar">
              <span>
                <Zap size={14} /> Continuous quantum &amp; drift–diffusion physics now regenerates binary
                logic rails (0 V / 1.8 V). Continue up the abstraction stack:
              </span>
              <div className="sciBridgeBtns">
                {onOpenChip && (
                  <button className="sciPrimaryBtn" onClick={() => onOpenChip('Inverter')}>
                    <Layers size={13} /> Wire 3D CMOS Inverter <ArrowRight size={13} />
                  </button>
                )}
                {onOpenFullDie && (
                  <button className="sciMiniBtn" onClick={onOpenFullDie}>
                    <Cpu size={13} /> Explore 92.9M-MOSFET Full Die
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
