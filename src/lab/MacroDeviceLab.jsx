import {DeviceView} from './DeviceView'
import React, { useMemo, useState, useEffect } from 'react'
import { Download, CheckCircle2, AlertTriangle, Activity, Layers, Sliders } from 'lucide-react'
import { solvePNJunction, solveMOSCapacitor } from '../physics/continuum'

export function SvgPlot({ probe, setProbe, title, units, xArr, xUnit, series, yMin, yMax, logY = false, zeroLine = false, height = 162 }) {
  const w = 440, h = height, padL = 48, padR = 14, padT = 12, padB = 24
  const x0 = xArr[0], x1 = xArr[xArr.length - 1]
  const px = x => padL + ((x - x0) / Math.max(1e-12, x1 - x0)) * (w - padL - padR)
  const mapY = v => logY ? Math.log10(Math.max(1e1, v)) : v
  const lo = logY ? Math.log10(Math.max(1e1, yMin)) : yMin
  const hi = logY ? Math.log10(Math.max(1e2, yMax)) : yMax
  const py = v => {
    const t = (mapY(v) - lo) / Math.max(1e-12, hi - lo)
    return h - padB - Math.max(0, Math.min(1, t)) * (h - padT - padB)
  }

  const yTicks = 4
  return (
    <div className="qPlotCard glass">
      <div className="qPlotHead">
        <strong>{title}</strong>
        <div className="qPlotLegend">
          {series.map(s => (
            <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>
          ))}
          <small>{units}</small>
        </div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="qSvg" onPointerMove={e=>{
        const rect=e.currentTarget.getBoundingClientRect()
        setProbe?.(Math.min(1,Math.max(0,((e.clientX-rect.left)/rect.width*w-padL)/(w-padL-padR))))
      }}>
        {probe!=null&&<line x1={px(x0+(x1-x0)*probe)} x2={px(x0+(x1-x0)*probe)} y1={padT} y2={h-padB} stroke="#dedaff" strokeDasharray="2 3"/>}
        {/* Horizontal grid & y-ticks */}
        {Array.from({ length: yTicks + 1 }, (_, k) => {
          const frac = k / yTicks
          const yVal = lo + frac * (hi - lo)
          const yPos = h - padB - frac * (h - padT - padB)
          const lbl = logY ? `1e${Math.round(yVal)}` : (Math.abs(yVal) >= 100 ? yVal.toFixed(0) : yVal.toFixed(2))
          return (
            <g key={k}>
              <line x1={padL} y1={yPos} x2={w - padR} y2={yPos} stroke="#2a2c3e" strokeWidth="1" />
              <text x={padL - 6} y={yPos + 3} textAnchor="end" fill="#8b8ea8" fontSize="9.5" fontFamily="IBM Plex Mono">{lbl}</text>
            </g>
          )
        })}
        {/* Junction seam x=0 if inside domain */}
        {x0 < 0 && x1 > 0 && (
          <line x1={px(0)} y1={padT} x2={px(0)} y2={h - padB} stroke="#505472" strokeDasharray="3 3" strokeWidth="1" />
        )}
        {zeroLine && !logY && lo < 0 && hi > 0 && (
          <line x1={padL} y1={py(0)} x2={w - padR} y2={py(0)} stroke="#4a4e6a" strokeWidth="1" />
        )}
        {series.map(s => {
          const d = Array.from(xArr, (xv, i) => (i ? 'L' : 'M') + px(xv).toFixed(1) + ' ' + py(s.y[i]).toFixed(1)).join(' ')
          return (
            <path
              key={s.name}
              d={d}
              fill="none"
              stroke={s.color}
              strokeWidth={s.width || 2}
              strokeDasharray={s.dash || undefined}
            />
          )
        })}
        <text x={padL} y={h - 6} fill="#8b8ea8" fontSize="9.5" fontFamily="IBM Plex Mono">{x0.toFixed(2)} {xUnit}</text>
        <text x={(padL + w - padR) / 2} y={h - 6} textAnchor="middle" fill="#8b8ea8" fontSize="9.5" fontFamily="IBM Plex Mono">{x0 < 0 ? 'x = 0 (junction)' : `Depth (${xUnit})`}</text>
        <text x={w - padR} y={h - 6} textAnchor="end" fill="#8b8ea8" fontSize="9.5" fontFamily="IBM Plex Mono">{x1.toFixed(2)} {xUnit}</text>
      </svg>
    </div>
  )
}

export function MacroDeviceLab({
  guided=false,initialDevice = 'pn', // 'pn' | 'mos'
  modelId = 'sp3d5s*',
  onDeviceMetrics = null,
  onDownload = null
}) {
  const [probe,setProbe]=useState(.5)
  const [device, setDevice] = useState(initialDevice)
  const [tbModel, setTbModel] = useState(modelId)

  // PN Junction physical parameters (SI/CGS)
  const [logNa, setLogNa] = useState(16.0) // 10^16 cm⁻³
  const [logNd, setLogNd] = useState(16.0)
  const [va, setVa] = useState(0.0)
  const [tempK, setTempK] = useState(300)

  // MOS Capacitor physical parameters
  const [vg, setVg] = useState(0.0)
  const [toxNm, setToxNm] = useState(6.0)
  const [mosLogNa, setMosLogNa] = useState(16.7) // 5e16 cm⁻³

  useEffect(() => { setDevice(initialDevice) }, [initialDevice])

  const Na = Math.pow(10, logNa)
  const Nd = Math.pow(10, logNd)
  const mosNa = Math.pow(10, mosLogNa)

  const pn = useMemo(() => (
    device === 'pn' ? solvePNJunction({ Na, Nd, va, tempK, modelId: tbModel }) : null
  ), [device, Na, Nd, va, tempK, tbModel])

  // Compute real Scharfetter-Gummel I-V curve across [-1.5 V, +0.65 V] whenever doping/T/model changes!
  const ivCurve = useMemo(() => {
    if (device !== 'pn') return null
    const vs = [-1.5, -1.0, -0.5, 0, 0.2, 0.35, 0.45, 0.52, 0.58, 0.63]
    const x = Float64Array.from(vs)
    const j = Float64Array.from(vs, v => solvePNJunction({ Na, Nd, va: v, tempK, modelId: tbModel, gridN: 81 }).jTotalAcm2)
    return { x, j }
  }, [device, Na, Nd, tempK, tbModel])

  const mos = useMemo(() => (
    device === 'mos' ? solveMOSCapacitor({ vg, Na: mosNa, toxNm, tempK, modelId: tbModel }) : null
  ), [device, vg, mosNa, toxNm, tempK, tbModel])

  useEffect(() => {
    if (!onDeviceMetrics) return
    if (device === 'pn' && pn) {
      onDeviceMetrics({
        kind: 'pn',
        va,
        Na,
        Nd,
        wPdeUm: pn.observables.wPdeUm,
        jTotalAcm2: pn.jTotalAcm2,
        vbiPde: pn.observables.vbiPde
      })
    } else if (device === 'mos' && mos) {
      onDeviceMetrics({
        kind: 'mos',
        vg,
        toxNm,
        psiS: mos.psiS,
        nSurface: mos.nSurface,
        pSurface: mos.pSurface,
        Na: mosNa,
        regime: mos.regime
      })
    }
  }, [device, pn, mos, va, Na, Nd, vg, toxNm, mosNa, onDeviceMetrics])

  function exportData() {
    const payload = device === 'pn'
      ? {
          scale: 'Macroscopic Continuum (Coupled 1D Poisson + Scharfetter-Gummel Drift-Diffusion + SRH)',
          microscopicCoupling: pn.micro,
          params: pn.params,
          observables: pn.observables,
          jTotalAcm2: pn.jTotalAcm2,
          profiles: {
            xUm: Array.from(pn.xUm),
            phiV: Array.from(pn.phi),
            eFieldKVcm: Array.from(pn.eFieldKVcm),
            n_cm3: Array.from(pn.n),
            p_cm3: Array.from(pn.p),
            Ec_eV: Array.from(pn.Ec),
            Ev_eV: Array.from(pn.Ev)
          }
        }
      : {
          scale: 'Macroscopic Continuum (Coupled SiO2/Si 1D Nonlinear Poisson-Boltzmann)',
          microscopicCoupling: mos.micro,
          params: { vg, toxNm, Na: mosNa, tempK },
          psiS: mos.psiS,
          eOxMVcm: mos.eOxMVcm,
          regime: mos.regime,
          profiles: {
            xNm: Array.from(mos.xNm),
            phiV: Array.from(mos.phi),
            n_cm3: Array.from(mos.n),
            p_cm3: Array.from(mos.p),
            Ec_eV: Array.from(mos.Ec),
            Ev_eV: Array.from(mos.Ev)
          }
        }
    const text = JSON.stringify(payload, null, 2)
    if (onDownload) onDownload(`silica_${device}_pde.json`, text)
    else {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
      a.download = `silica_${device}_pde.json`
      a.click()
    }
  }

  return (
    <div className="macroLab">
      <div className="macroSide glass">
        <div className="eyebrow">Macroscopic Scale <span>CONTINUUM PDE</span></div>
        {!guided&&<div className="segGroup" style={{ width: '100%' }}>
          <button className={device === 'pn' ? 'cyanBtn on' : ''} style={{ flex: 1 }} onClick={() => setDevice('pn')}>PN Junction</button>
          <button className={device === 'mos' ? 'violetBtn on' : ''} style={{ flex: 1 }} onClick={() => setDevice('mos')}>MOS Gate</button>
        </div>}

        <div className="macroCoupling">
          <div className="eyebrow">Multiscale Coupling From Microscopic TB</div>
          <div className="qParamRow">
            <span>TB Band Model</span>
            <select value={tbModel} onChange={e => setTbModel(e.target.value)}>
              <option value="sp3d5s*">sp³d⁵s* (Boykin 2004)</option>
              <option value="sp3s*">sp³s* (Vogl 1983)</option>
            </select>
          </div>
          {(() => {
            const m = (device === 'pn' ? pn : mos)?.micro
            if (!m) return null
            return (
              <div className="microBridgeGrid">
                <div><span>E_g (TB)</span><code>{m.Eg.toFixed(3)} eV</code></div>
                <div><span>m*_DOS,e</span><code>{m.mDosE.toFixed(2)} m₀</code></div>
                <div><span>m*_DOS,h</span><code>{m.mDosH.toFixed(2)} m₀</code></div>
                <div><span>n_i(T)</span><code>{m.ni.toExponential(2)}</code></div>
              </div>
            )
          })()}
        </div>

        {device === 'pn' && pn && (
          <>
            <div className="eyebrow"><Sliders /> PN Junction Parameters</div>
            <label className="qSlider">
              <span>Applied Bias V_a <code>{va >= 0 ? '+' : ''}{va.toFixed(2)} V</code></span>
              <input type="range" min={-2.0} max={0.68} step={0.02} value={va} onChange={e => setVa(Number(e.target.value))} />
            </label>
            <label className="qSlider">
              <span>P-Side Acceptor N_A <code>{Na.toExponential(1)} cm⁻³</code></span>
              <input type="range" min={15.0} max={17.2} step={0.1} value={logNa} onChange={e => setLogNa(Number(e.target.value))} />
            </label>
            <label className="qSlider">
              <span>N-Side Donor N_D <code>{Nd.toExponential(1)} cm⁻³</code></span>
              <input type="range" min={15.0} max={17.2} step={0.1} value={logNd} onChange={e => setLogNd(Number(e.target.value))} />
            </label>
            <label className="qSlider">
              <span>Temperature T <code>{tempK} K</code></span>
              <input type="range" min={200} max={450} step={10} value={tempK} onChange={e => setTempK(Number(e.target.value))} />
            </label>

            <div className="eyebrow">PDE vs Analytical Depletion Theory</div>
            <div className="valTable">
              <div className="valRow"><span>Built-in V_bi</span><code>{pn.observables.vbiPde.toFixed(4)} V</code><small>ana {pn.observables.vbiAnalytical.toFixed(4)} V</small></div>
              <div className="valRow"><span>Depletion W</span><code>{pn.observables.wPdeUm.toFixed(3)} µm</code><small>ana {pn.observables.wAnalyticalUm.toFixed(3)} µm</small></div>
              <div className="valRow"><span>Peak |E_max|</span><code>{pn.observables.eMaxPdeKVcm.toFixed(1)} kV/cm</code><small>ana {pn.observables.eMaxAnalyticalKVcm.toFixed(1)}</small></div>
              <div className="valRow"><span>Current J_tot</span><code className="cyan">{pn.jTotalAcm2.toExponential(2)} A/cm²</code><small>{pn.observables.gummelIters} Gummel</small></div>
              <div className="valRow">
                <span>Poisson Residual</span>
                <code className={pn.observables.maxPoissonResV < 1e-8 ? 'good' : 'bad'}>{pn.observables.maxPoissonResV.toExponential(1)} V</code>
                <small>{pn.observables.solveMs.toFixed(1)} ms</small>
              </div>
            </div>
          </>
        )}

        {device === 'mos' && mos && (
          <>
            <div className="eyebrow"><Sliders /> MOS Gate Parameters</div>
            <label className="qSlider">
              <span>Gate Voltage V_G <code>{vg >= 0 ? '+' : ''}{vg.toFixed(2)} V</code></span>
              <input type="range" min={-1.5} max={2.0} step={0.05} value={vg} onChange={e => setVg(Number(e.target.value))} />
            </label>
            <label className="qSlider">
              <span>Oxide Thickness t_ox <code>{toxNm.toFixed(1)} nm</code></span>
              <input type="range" min={2.0} max={14.0} step={0.5} value={toxNm} onChange={e => setToxNm(Number(e.target.value))} />
            </label>
            <label className="qSlider">
              <span>Substrate N_A <code>{mosNa.toExponential(1)} cm⁻³</code></span>
              <input type="range" min={15.5} max={17.5} step={0.1} value={mosLogNa} onChange={e => setMosLogNa(Number(e.target.value))} />
            </label>
            <label className="qSlider">
              <span>Temperature T <code>{tempK} K</code></span>
              <input type="range" min={200} max={450} step={10} value={tempK} onChange={e => setTempK(Number(e.target.value))} />
            </label>

            <div className="eyebrow">Emergent MOS Observables</div>
            <div className="valTable">
              <div className="valRow"><span>Regime</span><code className="good">{mos.regime.split(' ')[0]}</code><small>{mos.regime}</small></div>
              <div className="valRow"><span>Band Bending ψ_s</span><code>{mos.psiS.toFixed(3)} V</code><small>2φ_F = {mos.twoPhiF.toFixed(3)} V</small></div>
              <div className="valRow"><span>Surface n(0)</span><code className="cyan">{mos.nSurface.toExponential(2)}</code><small>cm⁻³</small></div>
              <div className="valRow"><span>Surface p(0)</span><code className="violet">{mos.pSurface.toExponential(2)}</code><small>cm⁻³</small></div>
              <div className="valRow"><span>Oxide Field E_ox</span><code>{mos.eOxMVcm.toFixed(2)} MV/cm</code><small>Zero gate current</small></div>
            </div>
          </>
        )}

        <div className="qProvBox">
          <strong>Governing Equations</strong>
          <p>{device === 'pn'
            ? '−ε d²φ/dx² = q(p − n + N_D − N_A) coupled to Scharfetter–Gummel continuity dJ_n/dx = q R_SRH, dJ_p/dx = −q R_SRH with Caughey–Thomas Si mobility.'
            : 'Coupled SiO₂ dielectric Gauss boundary condition + nonlinear silicon Poisson–Boltzmann −ε_Si d²φ/dx² = q(p(φ) − n(φ) − N_A). Zero hardcoded V_th.'}
          </p>
        </div>
        <button className="secondary" onClick={exportData}><Download size={14} /> Export PDE Data (JSON)</button>
      </div>

      <div className="macroCharts">
        <DeviceView m={pn||mos} Na={mosNa} probe={probe} onProbe={setProbe}/>
        <div style={{gridColumn:'1/-1',fontSize:12,color:'#bfc2db'}}>The 1D solution extends across the bar. Teal and pink sheets show the band edges. Amber arrows follow the electric field. Move across a plot to position the probe.</div>
        {device === 'pn' && pn && (
          <>
            <SvgPlot
              title="Self-Consistent Energy Band Diagram"
              units="eV"
              probe={probe} setProbe={setProbe} xArr={pn.xUm}
              xUnit="µm"
              yMin={Math.min(...pn.Ev) - 0.15}
              yMax={Math.max(...pn.Ec) + 0.15}
              series={[
                { name: 'E_c(x)', y: pn.Ec, color: '#55f5de' },
                { name: 'E_v(x)', y: pn.Ev, color: '#c484ff' },
                { name: 'E_Fn', y: pn.Efn, color: '#ffd166', dash: '4 3', width: 1.5 },
                { name: 'E_Fp', y: pn.Efp, color: '#ff70a6', dash: '2 2', width: 1.5 }
              ]}
            />
            <SvgPlot
              title="Carrier Densities n(x), p(x) (Log₁₀)"
              units="cm⁻³"
              probe={probe} setProbe={setProbe} xArr={pn.xUm}
              xUnit="µm"
              logY
              yMin={1e3}
              yMax={Math.max(Na, Nd) * 4}
              series={[
                { name: 'Electrons n(x)', y: pn.n, color: '#55f5de' },
                { name: 'Holes p(x)', y: pn.p, color: '#e67aff' }
              ]}
            />
            <SvgPlot
              title="Emergent Space Charge ρ(x) & Electric Field E(x)"
              units="kV/cm"
              probe={probe} setProbe={setProbe} xArr={pn.xUm}
              xUnit="µm"
              zeroLine
              yMin={-Math.max(5, pn.observables.eMaxPdeKVcm) * 1.15}
              yMax={Math.max(5, pn.observables.eMaxPdeKVcm) * 0.9}
              series={[
                { name: 'E(x) [kV/cm]', y: pn.eFieldKVcm, color: '#ffcb6b' },
                {
                  name: 'ρ(x) [norm]',
                  y: Float64Array.from(pn.rhoCcm3, r => {
                    const maxR = Math.max(1e-20, Math.max(Na, Nd) * 1.602e-19)
                    const maxE = Math.max(5, pn.observables.eMaxPdeKVcm)
                    return (r / maxR) * maxE * 0.72
                  }),
                  color: '#ff6b8b',
                  dash: '3 2',
                  width: 1.6
                }
              ]}
            />
            {ivCurve && (
              <SvgPlot
                title="Scharfetter–Gummel Diode I–V Curve"
                units="A/cm²"
                xArr={ivCurve.x}
                xUnit="V"
                zeroLine
                yMin={Math.min(-1e-6, ...ivCurve.j) * 1.1}
                yMax={Math.max(1e-3, ...ivCurve.j) * 1.08}
                series={[
                  { name: 'J_total(V_a)', y: ivCurve.j, color: '#59dfbb', width: 2.2 }
                ]}
              />
            )}
          </>
        )}

        {device === 'mos' && mos && (
          <>
            <SvgPlot
              title="MOS Depth Energy Band Bending (SiO₂ Interface at x=0)"
              units="eV"
              probe={probe} setProbe={setProbe} xArr={mos.xNm}
              xUnit="nm"
              yMin={Math.min(...mos.Ev) - 0.2}
              yMax={Math.max(...mos.Ec) + 0.2}
              series={[
                { name: 'E_c(x)', y: mos.Ec, color: '#55f5de' },
                { name: 'E_v(x)', y: mos.Ev, color: '#c484ff' },
                { name: 'E_F = 0', y: new Float64Array(mos.xNm.length), color: '#59dfbb', dash: '4 3', width: 1.5 }
              ]}
            />
            <SvgPlot
              title="Emergent Surface Carrier Density n(x), p(x) (Log₁₀)"
              units="cm⁻³"
              probe={probe} setProbe={setProbe} xArr={mos.xNm}
              xUnit="nm"
              logY
              yMin={1e3}
              yMax={Math.max(mosNa * 10, mos.nSurface * 2, mos.pSurface * 2)}
              series={[
                { name: 'Electrons n(x)', y: mos.n, color: '#55f5de' },
                { name: 'Holes p(x)', y: mos.p, color: '#e67aff' }
              ]}
            />
            <SvgPlot
              title="Electrostatic Potential φ(x)"
              units="V"
              probe={probe} setProbe={setProbe} xArr={mos.xNm}
              xUnit="nm"
              zeroLine
              yMin={Math.min(-0.6, ...mos.phi) - 0.1}
              yMax={Math.max(0.6, ...mos.phi) + 0.1}
              series={[
                { name: 'φ(x) [V]', y: mos.phi, color: '#ffcb6b' }
              ]}
            />
          </>
        )}
      </div>
    </div>
  )
}
