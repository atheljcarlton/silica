// Wave 1B: Effective Mass, Bloch Oscillations & Emergent Holes Laboratory
//
// Zero cartoon positive balls! Visually & numerically proves:
//   1. Negative Effective Mass (m* < 0) near the valence-band maximum: pushing an electron
//      with electric field E causes its real-space wavepacket to reverse direction (Bloch oscillation!).
//   2. Valence-Band Sea Proof: all N-1 occupied valence k-states march together across the BZ
//      leaving 1 vacant state k_vac — proving to < 1e-13 that:
//        Sum_{j != vac} (-e) v_g(k_j)  ===  (+e) v_g(k_vac)  (an effective +e hole with +m_h*!)
//   3. Includes sub-tabs to the exact PySCF 3D Valence Vacancy Projector & Thermal Ionization labs.

import React, { useEffect, useMemo, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import {
  DEFAULT_BLOCH_HOLE_PARAMS,
  evaluateBlochHoles,
  type BlochHoleParams,
  type BlochHoleSnapshot,
} from '../physics/blochHoles'
import { LinkedStudy } from '../experiment/Microscopic'

export function BlochHolesLab({
  onSnapshot,
  onSolveMystery,
}: {
  onSnapshot: (snap: BlochHoleSnapshot) => void
  onSolveMystery?: (id: string) => void
}) {
  const [subTab, setSubTab] = useState<'bloch' | 'projector' | 'thermal'>('bloch')
  const [params, setParams] = useState<BlochHoleParams>(DEFAULT_BLOCH_HOLE_PARAMS)
  const [timeFs, setTimeFs] = useState(0)
  const [playing, setPlaying] = useState(true)

  const snap = useMemo(() => evaluateBlochHoles(params, timeFs), [params, timeFs])
  const maxTimeFs = snap.blochPeriodFs * 1.25

  useEffect(() => {
    setTimeFs((t) => (t > maxTimeFs ? t % Math.max(1e-3, maxTimeFs) : t))
  }, [maxTimeFs])

  useEffect(() => {
    onSnapshot(snap)
    if (
      onSolveMystery &&
      params.band === 'valence' &&
      timeFs >= snap.blochPeriodFs * 0.32 &&
      snap.holeIdentityResidual < 1e-11
    ) {
      onSolveMystery('negative-mass-hole')
    }
  }, [snap, params.band, timeFs, onSnapshot, onSolveMystery])

  useEffect(() => {
    if (!playing || subTab !== 'bloch') return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      setTimeFs((t) => {
        const next = t + dt * 11
        return next > maxTimeFs ? 0 : next
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, subTab, maxTimeFs])

  // Effective mass display formatting (handles ±infinity divergence at inflection points k = ±π/2a)
  const isInflection = Math.abs(snap.mEffCurrentRatio) > 50 || !Number.isFinite(snap.mEffCurrentRatio)
  const mEffDisplay = isInflection
    ? '±∞ (inflection)'
    : `${snap.mEffCurrentRatio >= 0 ? '+' : ''}${snap.mEffCurrentRatio.toFixed(2)} m₀`
  const mHoleDisplay = isInflection
    ? '±∞ (inflection)'
    : `${-snap.mEffCurrentRatio >= 0 ? '+' : ''}${(-snap.mEffCurrentRatio).toFixed(2)} m₀`
  const mEffColor = isInflection
    ? '#ffbe6b'
    : snap.mEffCurrentRatio < 0
      ? '#f468a2'
      : '#55f5de'

  // SVG coordinates for E(k) + Valence Sea plot
  const ekW = 390
  const ekH = 236
  const pL = 44
  const pR = 14
  const pT = 20
  const pB = 34
  const eSpan = 4.2 * params.hoppingEv
  const eMin = params.band === 'valence' ? -eSpan : -0.35
  const eMax = params.band === 'valence' ? 0.35 : eSpan
  const kxPx = (kf: number) => pL + ((kf + 1) / 2) * (ekW - pL - pR)
  const eyPx = (e: number) => pT + ((eMax - e) / Math.max(1e-6, eMax - eMin)) * (ekH - pT - pB)
  const eTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => eMin + f * (eMax - eMin))

  // Real-space wavepacket & trajectory SVG
  const rxW = 390
  const rxH = 236

  return (
    <div className="sciBuilderWrap">
      <div className="sciSegBtns">
        <button className={subTab === 'bloch' ? 'on' : ''} onClick={() => setSubTab('bloch')}>
          Bloch Oscillations &amp; Valence-Sea Hole Proof
        </button>
        <button className={subTab === 'projector' ? 'on' : ''} onClick={() => setSubTab('projector')}>
          3D PySCF Valence Vacancy Projector
        </button>
        <button className={subTab === 'thermal' ? 'on' : ''} onClick={() => setSubTab('thermal')}>
          Thermal Dopant Ionization (20–900 K)
        </button>
      </div>

      {subTab === 'projector' && <LinkedStudy thermal={false} />}
      {subTab === 'thermal' && <LinkedStudy thermal={true} />}

      {subTab === 'bloch' && (
        <>
          <div className="sciCard">
            <div className="sciPlotHead">
              <div>
                <strong>
                  {params.band === 'valence'
                    ? 'Effective Mass Reversal (m* < 0) & Exact Valence-Sea Hole Identity'
                    : 'Conduction-Band Effective Mass m*(k) & Ballistic Bloch Oscillations'}
                </strong>
                <span className="sciSubline">
                  {params.band === 'valence'
                    ? 'Under electric field E, every crystal momentum state shifts together at ħ dk/dt = −eE. Watch the wavepacket reverse direction at k = 0 & ±π/a (v_g = 0), while 23 valence electrons + 1 empty seat produce the EXACT current of a +e hole!'
                    : 'Under electric field E, a conduction-band electron shifts at ħ dk/dt = −eE: it accelerates while m* > 0 (|k| < π/2a), flips to m* < 0 past the inflection k = ±π/2a, and reverses at the Bragg zone edge k = ±π/a!'}
                </span>
              </div>
              <div className="sciBtnRow">
                <button className="sciPrimaryBtn" onClick={() => setPlaying((v) => !v)}>
                  {playing ? <Pause size={13} /> : <Play size={13} />}
                  {playing ? 'Pause' : 'Play'}
                </button>
                <button className="sciMiniBtn" onClick={() => setTimeFs(0)}>
                  <RotateCcw size={13} /> t = 0
                </button>
                <button
                  className="sciMiniBtn"
                  onClick={() =>
                    setParams((p) => ({
                      ...p,
                      band: p.band === 'valence' ? 'conduction' : 'valence',
                    }))
                  }
                >
                  Band: {params.band === 'valence' ? 'Valence (m*<0 top)' : 'Conduction (m*>0 bottom)'}
                </button>
              </div>
            </div>

            {/* Live Effective Mass & Semiclassical Dynamics Metric Pills */}
            <div className="sciMetricPills" style={{ marginBottom: 10 }}>
              <div>
                <span>Effective Mass m*(t) / m₀</span>
                <strong style={{ color: mEffColor }}>{mEffDisplay}</strong>
              </div>
              <div>
                <span>Group Velocity v_g(t)</span>
                <strong>
                  {snap.vgCurrentAFs >= 0 ? '+' : ''}
                  {snap.vgCurrentAFs.toFixed(2)} Å/fs
                </strong>
              </div>
              <div>
                <span>{params.band === 'valence' ? 'Vacancy k_vac(t)' : 'Crystal k(t)'}</span>
                <strong>
                  {snap.kCurrentFrac >= 0 ? '+' : ''}
                  {snap.kCurrentFrac.toFixed(2)} π/a
                </strong>
              </div>
              {params.band === 'valence' ? (
                <div>
                  <span>Hole Mass m_h* = −m_e*</span>
                  <strong style={{ color: isInflection ? '#ffbe6b' : -snap.mEffCurrentRatio > 0 ? '#55f5de' : '#f468a2' }}>
                    {mHoleDisplay}
                  </strong>
                </div>
              ) : (
                <div>
                  <span>Bloch Period T_B</span>
                  <strong>{snap.blochPeriodFs.toFixed(1)} fs</strong>
                </div>
              )}
            </div>

            <div className="sciTwoCol">
              {/* Plot 1: Brillouin Zone Band E(k) + Valence-Band Sea (23 filled electrons + 1 empty seat!) */}
              <div className="sciPlotCard">
                <div className="sciPlotHead">
                  <strong>
                    {params.band === 'valence'
                      ? 'Valence-Band Sea in k-Space (23 e⁻ + 1 Vacancy)'
                      : 'Conduction Band E(k) & Wavepacket k(t)'}
                  </strong>
                  <code>k(t) = {snap.kCurrentFrac.toFixed(2)} π/a</code>
                </div>
                <svg viewBox={`0 0 ${ekW} ${ekH}`} className="sciSvgPlot">
                  {/* Horizontal eV gridlines & y-axis ticks */}
                  {eTicks.map((ev, ti) => {
                    const y = eyPx(ev)
                    return (
                      <g key={ti}>
                        <line x1={pL} y1={y} x2={ekW - pR} y2={y} stroke="#1d253d" strokeWidth={0.9} />
                        <text x={pL - 5} y={y + 3} textAnchor="end" fill="#8f98b8" fontSize="8.5">
                          {ev.toFixed(1)}
                        </text>
                      </g>
                    )
                  })}
                  <text
                    x={11}
                    y={(pT + ekH - pB) / 2}
                    textAnchor="middle"
                    fill="#8f98b8"
                    fontSize="8.5"
                    transform={`rotate(-90 11 ${(pT + ekH - pB) / 2})`}
                  >
                    Energy E (eV)
                  </text>

                  {/* Shaded Negative-Curvature (m* < 0) zone! */}
                  {params.band === 'valence' ? (
                    <rect
                      x={kxPx(-0.5)}
                      y={pT}
                      width={kxPx(0.5) - kxPx(-0.5)}
                      height={ekH - pT - pB}
                      fill="rgba(244, 104, 162, 0.11)"
                    />
                  ) : (
                    <>
                      <rect
                        x={kxPx(-1)}
                        y={pT}
                        width={kxPx(-0.5) - kxPx(-1)}
                        height={ekH - pT - pB}
                        fill="rgba(244, 104, 162, 0.11)"
                      />
                      <rect
                        x={kxPx(0.5)}
                        y={pT}
                        width={kxPx(1) - kxPx(0.5)}
                        height={ekH - pT - pB}
                        fill="rgba(244, 104, 162, 0.11)"
                      />
                    </>
                  )}
                  <text
                    x={kxPx(0)}
                    y={pT + 11}
                    textAnchor="middle"
                    fill={params.band === 'valence' ? '#f468a2' : '#55f5de'}
                    fontSize="8.8"
                  >
                    {params.band === 'valence'
                      ? 'Negative Curvature (m_e* < 0 ⇒ m_h* > 0)'
                      : 'Positive Curvature (m_e* > 0) · pink edges: m_e* < 0'}
                  </text>

                  {/* Inflection dashed lines at k = ±0.5 pi/a */}
                  {[-0.5, 0, 0.5].map((kf) => (
                    <line
                      key={kf}
                      x1={kxPx(kf)}
                      y1={pT}
                      x2={kxPx(kf)}
                      y2={ekH - pB}
                      stroke={kf === 0 ? '#3a466b' : '#4a3d66'}
                      strokeDasharray={kf === 0 ? undefined : '3 3'}
                    />
                  ))}

                  {/* Band curve E(k) */}
                  <path
                    d={Array.from(
                      snap.kFracGrid,
                      (kf, i) => `${i ? 'L' : 'M'}${kxPx(kf).toFixed(1)} ${eyPx(snap.bandE[i]).toFixed(1)}`,
                    ).join(' ')}
                    fill="none"
                    stroke="#7b96d4"
                    strokeWidth={2}
                  />

                  {/* ALL 24 states in the valence sea: 23 solid cyan electrons + 1 glowing hollow vacancy ring! */}
                  {params.band === 'valence' &&
                    Array.from(snap.seaKFrac, (kf, m) => {
                      const cx = kxPx(kf)
                      const cy = eyPx(snap.seaEnergyEv[m])
                      if (m === snap.vacantIdx) {
                        return (
                          <g key={m}>
                            <circle cx={cx} cy={cy} r={7.5} fill="#0a0d16" stroke="#ffbe6b" strokeWidth={2.4} />
                            <text x={cx} y={cy - 11} textAnchor="middle" fill="#ffbe6b" fontSize="8.5" fontWeight="700">
                              VACANCY (k_vac)
                            </text>
                          </g>
                        )
                      }
                      return <circle key={m} cx={cx} cy={cy} r={3.6} fill="#55f5de" opacity={0.86} />
                    })}

                  {/* Active wavepacket k-marker when in conduction mode */}
                  {params.band === 'conduction' && (
                    <g>
                      <circle
                        cx={kxPx(snap.kCurrentFrac)}
                        cy={eyPx(snap.eCurrentEv)}
                        r={6.5}
                        fill={mEffColor}
                        stroke="#ffffff"
                        strokeWidth={1.8}
                      />
                      <text
                        x={kxPx(snap.kCurrentFrac)}
                        y={eyPx(snap.eCurrentEv) - 10}
                        textAnchor="middle"
                        fill="#ffffff"
                        fontSize="8.5"
                        fontWeight="700"
                      >
                        e⁻
                      </text>
                    </g>
                  )}

                  {/* Axes & BZ + Inflection Ticks */}
                  <line x1={pL} y1={ekH - pB} x2={ekW - pR} y2={ekH - pB} stroke="#363e5c" />
                  <line x1={pL} y1={pT} x2={pL} y2={ekH - pB} stroke="#363e5c" />
                  <text x={kxPx(-1)} y={ekH - 17} textAnchor="middle" fill="#8f98b8" fontSize="8.5">−π/a</text>
                  <text x={kxPx(-0.5)} y={ekH - 17} textAnchor="middle" fill="#b48cd8" fontSize="8">−π/2a</text>
                  <text x={kxPx(0)} y={ekH - 17} textAnchor="middle" fill="#8f98b8" fontSize="8.5">0</text>
                  <text x={kxPx(0.5)} y={ekH - 17} textAnchor="middle" fill="#b48cd8" fontSize="8">+π/2a</text>
                  <text x={kxPx(1)} y={ekH - 17} textAnchor="middle" fill="#8f98b8" fontSize="8.5">+π/a</text>
                  <text x={(pL + ekW - pR) / 2} y={ekH - 4} textAnchor="middle" fill="#8f98b8" fontSize="8.5">
                    Crystal Momentum k (shifts ← under E &gt; 0)
                  </text>
                </svg>
              </div>

              {/* Plot 2: Real-Space Peierls Quantum Wavepacket Reversing Direction (Non-Wrapping Extended Crystal!) */}
              <div className="sciPlotCard">
                <div className="sciPlotHead">
                  <strong>Real-Space Unitary Wavepacket |ψ_j(t)|² ({snap.siteProb.length}-Cell Open Crystal)</strong>
                  <code>
                    v_g = {snap.vgCurrentAFs >= 0 ? '+' : ''}
                    {snap.vgCurrentAFs.toFixed(2)} Å/fs
                  </code>
                </div>
                <svg viewBox={`0 0 ${rxW} ${rxH}`} className="sciSvgPlot">
                  {/* Top half: real-space |psi_j(t)|^2 across extended non-wrapping crystal */}
                  {(() => {
                    const nPts = snap.siteProb.length
                    let pPeak = 0.02
                    for (let j = 0; j < nPts; j++) if (snap.siteProb[j] > pPeak) pPeak = snap.siteProb[j]
                    const barW = (rxW - pL - pR) / nPts
                    const d = Array.from(snap.siteProb, (prob, j) => {
                      const x = pL + (j + 0.5) * barW
                      const y = 106 - Math.min(68, (prob / pPeak) * 64)
                      return `${j ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`
                    }).join(' ')
                    const fillPath = `${d} L${(rxW - pR).toFixed(1)} 106 L${pL} 106 Z`
                    return (
                      <g>
                        <path d={fillPath} fill={snap.mEffCurrentRatio < 0 ? 'rgba(244, 104, 162, 0.35)' : 'rgba(85, 245, 222, 0.35)'} />
                        <path d={d} fill="none" stroke={snap.mEffCurrentRatio < 0 ? '#f468a2' : '#55f5de'} strokeWidth={2} />
                      </g>
                    )
                  })()}
                  <line x1={pL} y1={106} x2={rxW - pR} y2={106} stroke="#363e5c" />
                  <text x={pL + 4} y={17} fill="#cfd8f5" fontSize="8.8">
                    Wavepacket |ψ_j(t)|² · reverses at k = 0 &amp; ±π/a (v_g = 0)
                  </text>
                  <text x={pL + 4} y={29} fill="#b48cd8" fontSize="8.2">
                    At k = ±π/2a (inflection): |v_g| peaks &amp; effective mass m* flips sign
                  </text>

                  {/* Bottom half: Bloch Oscillation center trajectory <x(t)> over 1.25 T_B */}
                  {(() => {
                    const { tFs, xSites } = snap.trajectory
                    const tMax = tFs[tFs.length - 1] || maxTimeFs || 1
                    let xMin = Infinity
                    let xMax = -Infinity
                    for (let i = 0; i < xSites.length; i++) {
                      if (xSites[i] < xMin) xMin = xSites[i]
                      if (xSites[i] > xMax) xMax = xSites[i]
                    }
                    const xSpan = Math.max(2, xMax - xMin)
                    const tx = (t: number) => pL + (Math.min(t, tMax) / tMax) * (rxW - pL - pR)
                    const ty = (x: number) => 206 - ((x - xMin) / xSpan) * 68
                    const d = Array.from(
                      tFs,
                      (t, i) => `${i ? 'L' : 'M'}${tx(t).toFixed(1)} ${ty(xSites[i]).toFixed(1)}`,
                    ).join(' ')
                    const curIdx = Math.min(
                      tFs.length - 1,
                      Math.round((Math.min(timeFs, tMax) / tMax) * (tFs.length - 1)),
                    )
                    return (
                      <g>
                        <text x={pL + 4} y={125} fill="#ffbe6b" fontSize="8.8">
                          Bloch Oscillation Trajectory ⟨x(t)⟩ · Period T_B = {snap.blochPeriodFs.toFixed(1)} fs
                        </text>
                        <path d={d} fill="none" stroke="#ffbe6b" strokeWidth={2} />
                        <circle
                          cx={tx(timeFs)}
                          cy={ty(xSites[curIdx])}
                          r={4.5}
                          fill="#ffffff"
                          stroke={mEffColor}
                          strokeWidth={2}
                        />
                        <line x1={pL} y1={208} x2={rxW - pR} y2={208} stroke="#363e5c" />
                        <text x={(pL + rxW - pR) / 2} y={225} textAnchor="middle" fill="#8f98b8" fontSize="8.5">
                          Time t [0 … {tMax.toFixed(1)} fs]
                        </text>
                      </g>
                    )
                  })()}
                </svg>
              </div>
            </div>

            {/* Valence Band: Exact Hole Identity Proof Bar + k_vac vs k_h vs v_g Bridge Note.
                Conduction Band: Dedicated Conduction-Electron Effective-Mass Card! */}
            {params.band === 'valence' ? (
              <>
                <div className="sciHoleProofBox">
                  <div>
                    <span>Sum of all 23 occupied valence electrons</span>
                    <code>Σ_(j≠vac) (−e)·v_g(k_j) = {snap.netSeaCurrent.toFixed(5)} e·Å/fs</code>
                  </div>
                  <div className="sciEquals">≡</div>
                  <div>
                    <span>Single effective +e hole at empty seat k_vac</span>
                    <code>(+e)·v_g(k_vac) = {snap.holeQuasiparticleCurrent.toFixed(5)} e·Å/fs</code>
                  </div>
                  <div className="sciEquals">|Δ|</div>
                  <div>
                    <span>Exact Proof Residual</span>
                    <strong className="good">{snap.holeIdentityResidual.toExponential(1)}</strong>
                  </div>
                </div>
                <div className="sciInsightBox" style={{ marginTop: 8 }}>
                  <strong>Momentum vs Velocity Bridge:</strong> Under <code>E &gt; 0</code>, every electron shifts left (<code>ħ dk/dt = −eE</code>), so the empty seat <code>k_vac</code> moves left. Because a full band sums to zero crystal momentum (<code>Σ k = 0</code>), the hole carries opposite crystal momentum <code>k_h = −k_vac</code> (shifting right at <code>+eE</code>), while its <b>real-space group velocity</b> equals the vacant electron state’s velocity <code>v_h = v_g(k_vac)</code> (since <code>E_h(k_h) = −E_v(−k_h)</code>). Near the valence dome (<code>m_e* &lt; 0</code>), <code>m_h* = −m_e* &gt; 0</code> so the hole accelerates along <code>+E</code>!
                </div>
              </>
            ) : (
              <div className="sciHoleProofBox">
                <div>
                  <span>Conduction Electron Effective Mass m_e*(k) = ħ²/(∂²E_c/∂k²)</span>
                  <code style={{ color: mEffColor }}>{mEffDisplay}</code>
                </div>
                <div>
                  <span>Semiclassical Acceleration a = (−eE) / m_e*</span>
                  <code>
                    {isInflection
                      ? '0 (inflection peak |v_g|)'
                      : snap.mEffCurrentRatio > 0
                        ? '← Accelerating along −E (m_e* > 0)'
                        : '→ Bragg decelerating (m_e* < 0!)'}
                  </code>
                </div>
                <div>
                  <span>Bloch Reversal &amp; Inflection</span>
                  <code style={{ color: '#9debe2' }}>v_g = 0 at k = 0, ±π/a · m* flips at ±π/2a</code>
                </div>
              </div>
            )}

            <div className="sciThreeSliders" style={{ marginTop: 10 }}>
              <label>
                <span>
                  Time t <code>{Math.min(timeFs, maxTimeFs).toFixed(1)} / {maxTimeFs.toFixed(1)} fs</code>
                </span>
                <input
                  type="range"
                  min={0}
                  max={maxTimeFs}
                  step={Math.max(0.1, Number((maxTimeFs / 200).toFixed(2)))}
                  value={Math.min(timeFs, maxTimeFs)}
                  onChange={(e) => {
                    setPlaying(false)
                    setTimeFs(Number(e.target.value))
                  }}
                />
              </label>
              <label>
                <span>
                  Applied Electric Field E <code>{params.fieldMvCm.toFixed(1)} MV/cm</code>
                </span>
                <input
                  type="range"
                  min={0.5}
                  max={5.0}
                  step={0.1}
                  value={params.fieldMvCm}
                  onChange={(e) => setParams((p) => ({ ...p, fieldMvCm: Number(e.target.value) }))}
                />
              </label>
              <label>
                <span>
                  Bandwidth Hopping t <code>{params.hoppingEv.toFixed(2)} eV</code>
                </span>
                <input
                  type="range"
                  min={0.3}
                  max={1.4}
                  step={0.05}
                  value={params.hoppingEv}
                  onChange={(e) => setParams((p) => ({ ...p, hoppingEv: Number(e.target.value) }))}
                />
              </label>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
