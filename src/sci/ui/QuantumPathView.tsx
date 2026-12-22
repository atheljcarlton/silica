// Linear 12-Step Topological Semiconductor Physics Course (Zero Assumed Quantum Mechanics)
//
// Guides any learner step-by-step from "Electrons Are Waves" -> "CMOS Logic & 92.9M-MOSFET CPU"
// in strict prerequisite order, teaching how to read EVERY axis, color, and curve on screen
// before introducing the next physical layer!

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  Sigma,
  Sparkles,
} from 'lucide-react'
import {
  loadCompletedTopoSteps,
  saveCompletedTopoSteps,
  TOPO_CURRICULUM,
  type TopoStep,
} from '../curriculum/topology'
import type { GlobalPhysicsEnv } from '../physics/materials'
import type { HardwareCapabilities } from '../types'
import type { PythonBackendHealth } from '../backends/pythonClient'
import type { TdseState } from '../physics/tdse'
import type { Tdse2DState } from '../physics/tdse2d'
import type { BlochHoleSnapshot } from '../physics/blochHoles'
import type { PnTransientState } from '../physics/pnTransient'
import type { TcadSolution } from '../physics/tcadSculptor'
import type { CmosInverterResult } from '../physics/cmosCircuit'
import {
  computeOhmsLawLengthSweep,
  DEFAULT_NEGF_PARAMS,
  solveNegfTransport,
  type NegfParams,
} from '../physics/negf'
import { WaveIntroStage } from './WaveIntroStage'
import { WaveSandbox2D } from './WaveSandbox2D'
import { BrillouinBlochView } from '../viz/BrillouinBlochView'
import { DonorSupercellCard } from './DonorSupercellCard'
import { Comparison } from '../experiment/Comparison'
import { BlochHolesLab } from './BlochHolesLab'
import { PnTransientLab } from './PnTransientLab'
import { TcadSculptorLab } from './TcadSculptorLab'
import { UniversalInspector } from './UniversalInspector'

const PARTS: TopoStep['part'][] = [
  'I. Quantum Waves',
  'II. Crystals & Carriers',
  'III. Currents & Junctions',
  'IV. Transistors → Computer',
]

export function QuantumPathView({
  globalEnv,
  hardware,
  pythonHealth,
  onDownload,
  onOpenChip,
  onOpenFullDie,
  onSolveMystery,
}: {
  globalEnv: GlobalPhysicsEnv
  hardware: HardwareCapabilities | null
  pythonHealth: PythonBackendHealth
  onDownload: (name: string, content: string) => void
  onOpenChip?: (id: string) => void
  onOpenFullDie?: () => void
  onSolveMystery?: (id: string) => void
}) {
  const [stepIdx, setStepIdx] = useState(0)
  const [completed, setCompleted] = useState<Record<string, boolean>>(() => loadCompletedTopoSteps())
  const [showGraphGuide, setShowGraphGuide] = useState(true)
  const [showMathDrawer, setShowMathDrawer] = useState(false)
  const [dopingTab, setDopingTab] = useState<'donor' | 'compare'>('donor')
  const [activeTermId, setActiveTermId] = useState<string | null>(null)

  // Active solver snapshots for the optional "Equations & Proof" drawer
  const [tdse1d, setTdse1d] = useState<TdseState | null>(null)
  const [tdse2d, setTdse2d] = useState<Tdse2DState | null>(null)
  const [blochSnap, setBlochSnap] = useState<BlochHoleSnapshot | null>(null)
  const [pnState, setPnState] = useState<PnTransientState | null>(null)
  const [tcadSol, setTcadSol] = useState<TcadSolution | null>(null)
  const [cmosRes, setCmosRes] = useState<CmosInverterResult | null>(null)

  // Dedicated simplified NEGF state for Step 09 (Ohm's Law Emergence)
  const [negfP, setNegfP] = useState<NegfParams>({
    ...DEFAULT_NEGF_PARAMS,
    barrierEv: 0,
    dephasingEv: 0,
    impurities: [],
  })
  const negfRes = useMemo(() => (stepIdx === 8 ? solveNegfTransport(negfP) : null), [stepIdx, negfP])
  const ohmsSweep = useMemo(
    () =>
      stepIdx === 8
        ? computeOhmsLawLengthSweep(negfP.dephasingEv ?? 0, negfP.efEv, negfP.spacingNm, negfP.mEffRatio)
        : null,
    [stepIdx, negfP.dephasingEv, negfP.efEv, negfP.spacingNm, negfP.mEffRatio],
  )

  const step = TOPO_CURRICULUM[stepIdx]
  const isDone = !!completed[step.id]
  const doneCount = TOPO_CURRICULUM.filter((s) => completed[s.id]).length

  const markDone = useCallback((id: string) => {
    setCompleted((prev) => {
      if (prev[id]) return prev
      const next = { ...prev, [id]: true }
      saveCompletedTopoSteps(next)
      return next
    })
  }, [])

  // Auto-check Step 03 (2D Double-Slit), Step 04 (Bragg), Step 07 (Doping), Step 09 (Ohm's Law), Step 10 (P-N), Step 11 (MOSFET/FinFET)
  useEffect(() => {
    if (step.id === 'interference-2d' && tdse2d && tdse2d.params.preset === 'double-slit' && tdse2d.timeFs >= 14) {
      markDone('interference-2d')
    }
    if (
      step.id === 'bragg-bandgap' &&
      tdse2d &&
      tdse2d.params.preset === 'bragg-crystal' &&
      tdse2d.timeFs >= 12 &&
      tdse2d.leftProb >= 0.45
    ) {
      markDone('bragg-bandgap')
      onSolveMystery?.('bragg-bandgap')
    }
  }, [step.id, tdse2d, markDone, onSolveMystery])

  useEffect(() => {
    if (step.id === 'doping-silicon' && dopingTab === 'compare') {
      markDone('doping-silicon')
    }
  }, [step.id, dopingTab, markDone])

  useEffect(() => {
    if (
      step.id === 'ohms-law-emergence' &&
      ohmsSweep &&
      (negfP.dephasingEv ?? 0) >= 0.06 &&
      ohmsSweep.ohmicSlopeKOhmPerNm > 0.5 &&
      ohmsSweep.linearityR2 > 0.95
    ) {
      markDone('ohms-law-emergence')
      onSolveMystery?.('ohms-law-emergence')
    }
  }, [step.id, negfP.dephasingEv, ohmsSweep, markDone, onSolveMystery])

  useEffect(() => {
    if (step.id === 'pn-junction-birth' && pnState && pnState.joined && pnState.builtInPotentialV >= 0.62) {
      markDone('pn-junction-birth')
      onSolveMystery?.('pn-equilibrium-birth')
    }
  }, [step.id, pnState, markDone, onSolveMystery])

  useEffect(() => {
    if (step.id === 'mosfet-finfet' && tcadSol && tcadSol.idMaPerUm > 0.5) {
      markDone('mosfet-finfet')
    }
  }, [step.id, tcadSol, markDone])

  // Choose active solver diagnostics for the optional Math & Proof drawer
  const activeInspectorData = useMemo(() => {
    if ((stepIdx === 0 || stepIdx === 1) && tdse1d) {
      return { provenance: tdse1d.provenance, diagnostics: tdse1d.diagnostics, equations: tdse1d.equations }
    }
    if ((stepIdx === 2 || stepIdx === 3) && tdse2d) {
      return { provenance: tdse2d.provenance, diagnostics: tdse2d.diagnostics, equations: tdse2d.equations }
    }
    if (stepIdx === 7 && blochSnap) {
      return { provenance: blochSnap.provenance, diagnostics: blochSnap.diagnostics, equations: blochSnap.equations }
    }
    if (stepIdx === 8 && negfRes) {
      return { provenance: negfRes.provenance, diagnostics: negfRes.diagnostics, equations: negfRes.equations }
    }
    if (stepIdx === 9 && pnState) {
      return { provenance: pnState.provenance, diagnostics: pnState.diagnostics, equations: pnState.equations }
    }
    if (stepIdx === 10 && tcadSol) {
      return { provenance: tcadSol.provenance, diagnostics: tcadSol.diagnostics, equations: tcadSol.equations }
    }
    if (stepIdx === 11 && cmosRes) {
      return { provenance: cmosRes.provenance, diagnostics: cmosRes.diagnostics, equations: cmosRes.equations }
    }
    return null
  }, [stepIdx, tdse1d, tdse2d, blochSnap, negfRes, pnState, tcadSol, cmosRes])

  const handleExportJson = useCallback(() => {
    if (!activeInspectorData) return
    onDownload(
      `silica-step-${String(step.num).padStart(2, '0')}-${step.id}.json`,
      JSON.stringify(
        {
          step: step.id,
          title: step.title,
          provenance: activeInspectorData.provenance,
          equations: activeInspectorData.equations,
          checks: activeInspectorData.diagnostics.checks,
        },
        null,
        2,
      ),
    )
  }, [activeInspectorData, onDownload, step.id, step.num, step.title])

  // SVG helper for Step 09 clean Ohm's Law R(L) comparison
  const ohmsSvg = useMemo(() => {
    if (!ohmsSweep) return null
    const w = 360
    const h = 175
    const padL = 42
    const padR = 14
    const padT = 16
    const padB = 28
    const L = ohmsSweep.lengthsNm
    const lMin = L[0]
    const lMax = L[L.length - 1] || 10
    let rMax = 24
    for (let i = 0; i < ohmsSweep.diffusiveR_kOhm.length; i++) {
      if (ohmsSweep.diffusiveR_kOhm[i] > rMax) rMax = ohmsSweep.diffusiveR_kOhm[i]
    }
    rMax *= 1.14
    const px = (x: number) => padL + ((x - lMin) / Math.max(1e-6, lMax - lMin)) * (w - padL - padR)
    const py = (r: number) => h - padB - (r / rMax) * (h - padT - padB)
    const balPath = Array.from(ohmsSweep.ballisticR_kOhm, (r, i) => `${i ? 'L' : 'M'}${px(L[i]).toFixed(1)} ${py(r).toFixed(1)}`).join(' ')
    const difPath = Array.from(ohmsSweep.diffusiveR_kOhm, (r, i) => `${i ? 'L' : 'M'}${px(L[i]).toFixed(1)} ${py(r).toFixed(1)}`).join(' ')
    return { w, h, padL, padR, padT, padB, rMax, balPath, difPath }
  }, [ohmsSweep])

  return (
    <div className={'sciPathShell' + (showMathDrawer && activeInspectorData ? ' withMath' : '')}>
      {/* LEFT RAIL: Strict Topological Prerequisite Ladder (01 -> 12) */}
      <aside className="sciPathRail">
        <div className="sciRailHead">
          <div>
            <strong>Semiconductor Physics Path</strong>
            <span>{doneCount} / {TOPO_CURRICULUM.length} concepts mastered</span>
          </div>
          <progress value={doneCount} max={TOPO_CURRICULUM.length} />
        </div>

        <div className="sciRailList">
          {PARTS.map((part) => (
            <div key={part} className="sciRailGroup">
              <div className="sciRailGroupTitle">{part}</div>
              {TOPO_CURRICULUM.filter((s) => s.part === part).map((s) => {
                const active = s.num === step.num
                const done = !!completed[s.id]
                return (
                  <button
                    key={s.id}
                    className={'sciRailItem' + (active ? ' active' : '') + (done ? ' done' : '')}
                    onClick={() => setStepIdx(s.num - 1)}
                  >
                    <span className="sciRailNum">
                      {done ? <CheckCircle2 size={13} /> : String(s.num).padStart(2, '0')}
                    </span>
                    <span className="sciRailLabel">{s.shortTitle}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </aside>

      {/* CENTER STAGE: Single Linear Concept + Graph Decoder + Live Interactive Lab */}
      <div className="sciPathMain">
        {/* Step Narrative & Prerequisite Lineage Header */}
        <div className="sciConceptHeader">
          <div className="sciConceptTopRow">
            <div className="sciPrereqTrail">
              <span className="sciStepBadge">STEP {String(step.num).padStart(2, '0')} OF 12</span>
              {step.prereqs.length === 0 ? (
                <span className="sciPrereqPill">No quantum prerequisites — start here!</span>
              ) : (
                <span className="sciPrereqPill">
                  Builds on:{' '}
                  {step.prereqs.map((pn, i) => {
                    const pr = TOPO_CURRICULUM[pn - 1]
                    return (
                      <React.Fragment key={pn}>
                        {i > 0 && ' + '}
                        <button className="sciInlineLink" onClick={() => setStepIdx(pn - 1)}>
                          #{String(pn).padStart(2, '0')} {pr.shortTitle}
                        </button>
                      </React.Fragment>
                    )
                  })}
                </span>
              )}
            </div>

            <div className="sciBtnRow">
              <button
                className="sciMiniBtn"
                onClick={() => setShowGraphGuide((v) => !v)}
              >
                <Eye size={13} /> {showGraphGuide ? 'Hide Graph Guide' : 'How to Read This Graph'}
                {showGraphGuide ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
              {activeInspectorData && (
                <button
                  className={showMathDrawer ? 'sciPrimaryBtn' : 'sciMiniBtn'}
                  onClick={() => setShowMathDrawer((v) => !v)}
                  title="Optional: inspect underlying differential equations, residuals & numerical proof"
                >
                  <Sigma size={13} /> {showMathDrawer ? 'Hide Equations' : 'Equations & Proof'}
                </button>
              )}
            </div>
          </div>

          <h2 className="sciConceptTitle">{step.title}</h2>
          <p className="sciConceptHook">{step.hook}</p>
          <p className="sciConceptStory">{step.story}</p>

          {/* Plain-English "How to Read This Graph" Decoder */}
          {showGraphGuide && (
            <div className="sciGraphGuide">
              <div className="sciGraphGuideHead">
                <BookOpen size={13} />
                <strong>How to Read the Graph Below</strong>
              </div>
              <div className="sciGraphGuideGrid">
                <div>
                  <span>Horizontal Axis (→)</span>
                  <p>{step.graphGuide.xAxis}</p>
                </div>
                <div>
                  <span>Vertical Axis (↑)</span>
                  <p>{step.graphGuide.yAxis}</p>
                </div>
                <div>
                  <span>Colors &amp; Visuals</span>
                  <div className="sciGuideColors">
                    {step.graphGuide.colors.map((c, i) => (
                      <div key={i}>
                        <i style={{ background: c.swatch }} />
                        <span>{c.meaning}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <span>What to Watch For</span>
                  <p>{step.graphGuide.watchFor}</p>
                </div>
              </div>
            </div>
          )}

          {/* Single Clear Interactive Checkpoint */}
          <div className={'sciTryBanner' + (isDone ? ' done' : '')}>
            <div className="sciTryText">
              {isDone ? <CheckCircle2 size={15} className="good" /> : <Sparkles size={15} className="sciAccent" />}
              <div>
                <strong>{isDone ? 'Observed! Key Takeaway:' : 'Try This Experiment:'}</strong>{' '}
                <span>{isDone ? step.takeaway : step.tryThis}</span>
              </div>
            </div>
            <div className="sciBtnRow">
              {!isDone && (
                <button
                  className="sciMiniBtn"
                  onClick={() => markDone(step.id)}
                  title="Mark this concept understood and continue"
                >
                  Mark Understood
                </button>
              )}
              {stepIdx > 0 && (
                <button className="sciMiniBtn" onClick={() => setStepIdx(stepIdx - 1)}>
                  <ArrowLeft size={13} /> Prev
                </button>
              )}
              {stepIdx < TOPO_CURRICULUM.length - 1 ? (
                <button className="sciPrimaryBtn" onClick={() => setStepIdx(stepIdx + 1)}>
                  Next: #{String(step.num + 1).padStart(2, '0')} {TOPO_CURRICULUM[stepIdx + 1].shortTitle}{' '}
                  <ArrowRight size={13} />
                </button>
              ) : (
                onOpenChip && (
                  <button className="sciPrimaryBtn" onClick={() => onOpenChip('Inverter')}>
                    Start Wiring Chapter 01 CMOS Inverter <ArrowRight size={13} />
                  </button>
                )
              )}
            </div>
          </div>
        </div>

        {/* LIVE INTERACTIVE SIMULATION FOR THIS EXACT TOPOLOGICAL STEP */}
        <div className="sciPathStage">
          {step.id === 'waves-not-balls' && (
            <WaveIntroStage
              mode="waves"
              onStateChange={setTdse1d}
              onCompleteGoal={() => markDone('waves-not-balls')}
            />
          )}

          {step.id === 'quantum-tunneling' && (
            <WaveIntroStage
              mode="tunneling"
              onStateChange={setTdse1d}
              onCompleteGoal={() => markDone('quantum-tunneling')}
            />
          )}

          {step.id === 'interference-2d' && (
            <WaveSandbox2D
              depth="guided"
              initialPreset="double-slit"
              lockedPreset
              onStateChange={setTdse2d}
            />
          )}

          {step.id === 'bragg-bandgap' && (
            <WaveSandbox2D
              depth="guided"
              initialPreset="bragg-crystal"
              lockedPreset
              onStateChange={setTdse2d}
              onSolveMystery={onSolveMystery}
            />
          )}

          {step.id === 'atoms-to-bands' && (
            <BrillouinBlochView
              section="opening"
              initialBondA={5.4}
              initialClusterN={2}
              onProgress={({ bondA, gapEv, clusterN }) => {
                if (bondA <= 2.45 && gapEv > 0.9 && clusterN >= 8) {
                  markDone('atoms-to-bands')
                }
              }}
            />
          )}

          {step.id === 'reading-ek-3d' && (
            <BrillouinBlochView
              section="bloch3d"
              onSolveMystery={onSolveMystery}
              onProgress={({ visitedDelta, visitedMidBand }) => {
                if (visitedDelta && visitedMidBand) {
                  markDone('reading-ek-3d')
                }
              }}
            />
          )}

          {step.id === 'doping-silicon' && (
            <div className="sciBuilderWrap">
              <div className="sciSegBtns">
                <button className={dopingTab === 'donor' ? 'on' : ''} onClick={() => setDopingTab('donor')}>
                  1. Giant ~21 Å Phosphorus Donor Cloud (741-Atom Open Crystal)
                </button>
                <button className={dopingTab === 'compare' ? 'on' : ''} onClick={() => setDopingTab('compare')}>
                  2. Side-by-Side: Pristine vs Phosphorus (n) vs Boron (p)
                </button>
              </div>
              {dopingTab === 'donor' ? (
                <DonorSupercellCard />
              ) : (
                <div style={{ minHeight: 540 }}>
                  <Comparison onDownload={onDownload} />
                </div>
              )}
            </div>
          )}

          {step.id === 'emergent-holes' && (
            <BlochHolesLab
              onSnapshot={setBlochSnap}
              onSolveMystery={(id) => {
                onSolveMystery?.(id)
                markDone('emergent-holes')
              }}
            />
          )}

          {step.id === 'ohms-law-emergence' && negfRes && ohmsSweep && ohmsSvg && (
            <div className="sciCard">
              <div className="sciPlotHead">
                <div>
                  <strong>Quantum Wire Resistance: Ballistic (No Scattering) → Diffusive Ohm’s Law (R ∝ L)</strong>
                  <span className="sciSubline">
                    Toggle between zero scattering (Γ_φ = 0) and vibrating-atom phonon scattering (Γ_φ = 160 meV) to watch flat quantum resistance turn into Ohm’s Law!
                  </span>
                </div>
                <div className="sciBtnRow">
                  <button
                    className={(negfP.dephasingEv ?? 0) === 0 ? 'sciPrimaryBtn' : 'sciMiniBtn'}
                    onClick={() => setNegfP((p) => ({ ...p, dephasingEv: 0 }))}
                  >
                    1. Pure Ballistic (Γ_φ = 0)
                  </button>
                  <button
                    className={(negfP.dephasingEv ?? 0) >= 0.12 ? 'sciPrimaryBtn' : 'sciMiniBtn'}
                    onClick={() => setNegfP((p) => ({ ...p, dephasingEv: 0.16 }))}
                  >
                    2. Turn On Phonon Scattering (Ohm’s Law!)
                  </button>
                </div>
              </div>

              <div className="sciTwoCol">
                <div className="sciPlotCard">
                  <div className="sciPlotHead">
                    <strong>Resistance R vs Wire Length L</strong>
                    <code>
                      Slope = {ohmsSweep.ohmicSlopeKOhmPerNm.toFixed(2)} kΩ/nm · R² = {ohmsSweep.linearityR2.toFixed(3)}
                    </code>
                  </div>
                  <svg viewBox={`0 0 ${ohmsSvg.w} ${ohmsSvg.h}`} className="sciSvgPlot">
                    <line x1={ohmsSvg.padL} y1={ohmsSvg.padT} x2={ohmsSvg.padL} y2={ohmsSvg.h - ohmsSvg.padB} stroke="#38405e" />
                    <line x1={ohmsSvg.padL} y1={ohmsSvg.h - ohmsSvg.padB} x2={ohmsSvg.w - ohmsSvg.padR} y2={ohmsSvg.h - ohmsSvg.padB} stroke="#38405e" />
                    <path d={ohmsSvg.balPath} fill="none" stroke="#55f5de" strokeWidth="1.8" strokeDasharray="5 3" />
                    <path d={ohmsSvg.difPath} fill="none" stroke="#ffbe6b" strokeWidth="2.6" />
                    <text x={ohmsSvg.padL - 5} y={ohmsSvg.padT + 8} textAnchor="end" fill="#9aa3c2" fontSize="9">{ohmsSvg.rMax.toFixed(0)} kΩ</text>
                    <text x={ohmsSvg.padL - 5} y={ohmsSvg.h - ohmsSvg.padB} textAnchor="end" fill="#9aa3c2" fontSize="9">0</text>
                    <text x={ohmsSvg.w / 2} y={ohmsSvg.h - 6} textAnchor="middle" fill="#9aa3c2" fontSize="9.5">
                      Silicon Wire Length L [2 … 10 nm] (Cyan = Ballistic 12.9 kΩ · Gold = Actual R)
                    </text>
                  </svg>
                </div>

                <div className="sciPlotCard">
                  <div className="sciPlotHead">
                    <strong>Local Voltage Drop μ(x) Along the Wire</strong>
                    <code>
                      Mean Free Path λ ={' '}
                      {Number.isFinite(ohmsSweep.meanFreePathNm)
                        ? `${ohmsSweep.meanFreePathNm.toFixed(1)} nm`
                        : '∞ (Ballistic)'}
                    </code>
                  </div>
                  <svg viewBox="0 0 360 175" className="sciSvgPlot">
                    {(() => {
                      const N = negfRes.localMuEv.length
                      const muHi = negfP.efEv + 0.04
                      const muLo = negfP.efEv - negfP.vds - 0.04
                      const px = (i: number) => 42 + (i / (N - 1)) * 304
                      const py = (m: number) => 16 + ((muHi - m) / Math.max(0.05, muHi - muLo)) * 131
                      const d = Array.from(negfRes.localMuEv, (m, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)} ${py(m).toFixed(1)}`).join(' ')
                      return (
                        <>
                          <line x1={42} y1={16} x2={42} y2={147} stroke="#38405e" />
                          <line x1={42} y1={147} x2={346} y2={147} stroke="#38405e" />
                          <path d={d} fill="none" stroke="#66ff99" strokeWidth="2.4" />
                          <text x={48} y={28} fill="#66ff99" fontSize="9.5">
                            {(negfP.dephasingEv ?? 0) < 0.01
                              ? 'Flat inside wire (ballistic — drops only at contacts!)'
                              : 'Linear voltage ramp inside wire (macroscopic Ohm’s Law!)'}
                          </text>
                          <text x={190} y={168} textAnchor="middle" fill="#9aa3c2" fontSize="9.5">
                            Position x from Source (left) → Drain (right)
                          </text>
                        </>
                      )
                    })()}
                  </svg>
                </div>
              </div>

              <div className="sciSliders" style={{ marginTop: 10 }}>
                <label>
                  <span>
                    Atomic-Vibration Scattering Strength Γ_φ (Büttiker Probes){' '}
                    <code>{((negfP.dephasingEv ?? 0) * 1000).toFixed(0)} meV</code>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={0.30}
                    step={0.01}
                    value={negfP.dephasingEv ?? 0}
                    onChange={(e) => setNegfP((p) => ({ ...p, dephasingEv: Number(e.target.value) }))}
                  />
                </label>
              </div>
            </div>
          )}

          {step.id === 'pn-junction-birth' && (
            <PnTransientLab
              globalMaterial={globalEnv.material}
              globalTempK={globalEnv.tempK}
              onStateChange={setPnState}
              onSolveMystery={onSolveMystery}
            />
          )}

          {step.id === 'mosfet-finfet' && (
            <TcadSculptorLab
              depth="guided"
              initialSubMode="sculptor"
              initialVgs={0.0}
              allowedModes={['sculptor', 'finfet']}
              globalMaterial={globalEnv.material}
              globalTempK={globalEnv.tempK}
              globalToxNm={globalEnv.toxNm}
              microscopeTarget={null}
              onTcadSolution={setTcadSol}
              onCmosResult={setCmosRes}
              onOpenChip={onOpenChip}
              onOpenFullDie={onOpenFullDie}
              onSolveMystery={(id) => {
                onSolveMystery?.(id)
                markDone('mosfet-finfet')
              }}
            />
          )}

          {step.id === 'cmos-to-computer' && (
            <TcadSculptorLab
              depth="guided"
              initialSubMode="cmos"
              initialBuilderStage={4}
              allowedModes={['cmos']}
              globalMaterial={globalEnv.material}
              globalTempK={globalEnv.tempK}
              globalToxNm={globalEnv.toxNm}
              microscopeTarget={null}
              onTcadSolution={setTcadSol}
              onCmosResult={(res) => {
                setCmosRes(res)
                if (res.vtc.maxGain > 5 && res.vtc.nmlV > 0.35) {
                  markDone('cmos-to-computer')
                  onSolveMystery?.('cmos-to-computer')
                }
              }}
              onOpenChip={onOpenChip}
              onOpenFullDie={onOpenFullDie}
              onSolveMystery={onSolveMystery}
            />
          )}
        </div>
      </div>

      {/* OPTIONAL RIGHT DRAWER: Exact Governing Equations & Numerical Proof (Hidden by Default!) */}
      {showMathDrawer && activeInspectorData && (
        <UniversalInspector
          depth="mathematical"
          provenance={activeInspectorData.provenance}
          diagnostics={activeInspectorData.diagnostics}
          equations={activeInspectorData.equations}
          hardware={hardware}
          pythonHealth={pythonHealth}
          activeTermId={activeTermId}
          onSelectTerm={setActiveTermId}
          onExportJson={handleExportJson}
        />
      )}
    </div>
  )
}
