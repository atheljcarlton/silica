import React,{useState,useEffect,useMemo,useRef} from 'react'
import {DeviceView} from '../../lab/DeviceView'
import {SvgPlot} from '../../lab/MacroDeviceLab'
import {short} from './model'
import {samples} from '../../physics/deviceFields'
import {solveMosCvSweep} from '../../physics/continuum'

const colors=['#52e2d4','#ff779c','#ffd178','#a9baff']
const sci=(v:number)=>v.toExponential(2)
export function Devices({initial='PN',onDiscovery}: {initial?:string,onDiscovery?:(a:any)=>void}){
  const [type,choose]=useState(initial),[probe,inspect]=useState(.5)
  const [q,set]=useState({va:0,vg:0,logNa:16,logNd:16,vds:1.2,toxNm:6,fine:false})
  const [mode,show]=useState('Bands')
  const [ivLog,setIvLog]=useState(false)
  const [data,setData]=useState<any>(),[msg,say]=useState('Solving'),[frame,seek]=useState(0),[play,run]=useState(false)
  const [retry,again]=useState(0)
  const ref=useRef<Worker|null>(null),discover=useRef(onDiscovery);discover.current=onDiscovery
  const step=type==='Step',pn=type==='PN'||step,flat=type==='Capacitor'||type==='NMOS'
  const Na=10**q.logNa,Nd=10**q.logNd
  const m=data?.frames?.[frame]||data?.state
  const mosCv=useMemo(()=>{
    if(type!=='MOS 1D')return null
    return solveMosCvSweep({Na,toxNm:q.toxNm,tempK:300})
  },[type,Na,q.toxNm])
  useEffect(()=>{
    say('Solving…');run(false);setData(null);seek(0)
    const worker=new Worker(new URL('./transport.worker.ts',import.meta.url),{type:'module'})
    ref.current=worker
    worker.onerror=e=>say(e.message||'Worker stopped')
    worker.onmessage=({data})=>{
      if(data.progress){say('Relaxation · '+Math.round(data.progress*100)+'%');return}
      if(data.error){say(data.error);return}
      say('');setData(data)
      const s=data.state
      if(!s)return
      if(type==='PN'&&s.observables.maxPoissonResV<1e-5)discover.current?.({kind:'pn',va:q.va,Na,Nd,wPdeUm:s.observables.wPdeUm,jTotalAcm2:s.jTotalAcm2})
      if(type==='MOS 1D')discover.current?.({kind:'mos',vg:q.vg,Na,toxNm:q.toxNm,psiS:s.psiSurfaceV??s.psiS,nSurface:s.nSurface,pSurface:s.pSurface})
    }
    const t=setTimeout(()=>worker.postMessage({...q,type,Na,Nd}),65)
    return ()=>{clearTimeout(t);worker.terminate()}
  },[q,type,retry])
  useEffect(()=>{
    if(!play)return
    const t=setInterval(()=>seek(i=>Math.min(i+1,30)),140)
    return ()=>clearInterval(t)
  },[play])
  useEffect(()=>{if(frame===30)run(false)},[frame])
  function slider(key:keyof typeof q,name:string,min:number,max:number,stride:number,units:string){
    return <label>{name} <code>{q[key]} {units}</code><input type="range" min={min} max={max} step={stride} aria-label={name} value={+q[key]} onChange={e=>set({...q,[key]:+e.target.value})}/></label>
  }
  const n=flat?m?.nx:m?.phi.length
  const idx=m?Math.round(probe*(n-1)):0
  const abscissa=m?(flat?Array.from({length:n},(_,i)=>i*m.dx*1e7):pn?m.xUm:m.xNm):[]
  const field=m?samples(m,'Field',Na)?.field:[]
  function plot(title:string,unit:string,arrays:any[],logY=false,x=abscissa,xUnit=pn?'µm':'nm',linked=true){
    const values=arrays.flatMap(a=>Array.from(a[1].slice(0,x.length)) as number[])
    const hi=Math.max(...values),lo=Math.min(...values),pad=Math.max(1e-7,(hi-lo)*.06)
    return <SvgPlot title={title} units={unit} xArr={x} xUnit={xUnit} probe={linked?probe:undefined} setProbe={linked?inspect:undefined}
      yMin={logY?10:lo-pad} yMax={logY?hi*1.5:hi+pad} logY={logY}
      series={arrays.map(([name,y],i)=>({name,y,color:colors[i]}))}/>
  }
  function renderTerminalIv(){
    const pts:(number[])[] = data?.curve ?? []
    if(!pts.length)return null
    const w=440,h=168,padL=52,padR=14,padT=14,padB=24
    const xs=pts.map(a=>a[0]),ys=pts.map(a=>a[1])
    const x0=Math.min(xs[0],q.va),x1=Math.max(xs[xs.length-1],q.va)
    const mapY=(j:number)=>ivLog?Math.log10(Math.max(1e-12,Math.abs(j))):j
    const mapped=ys.map(mapY)
    const curY=mapY(m.jTotalAcm2)
    const rawLo=Math.min(...mapped,curY),rawHi=Math.max(...mapped,curY)
    const lo=ivLog?Math.floor(rawLo):rawLo-Math.max(1e-5,(rawHi-rawLo)*.08)
    const hi=ivLog?Math.ceil(rawHi+.4):rawHi+Math.max(1e-5,(rawHi-rawLo)*.10)
    const px=(v:number)=>padL+((v-x0)/Math.max(1e-9,x1-x0))*(w-padL-padR)
    const py=(j:number)=>{
      const t=(mapY(j)-lo)/Math.max(1e-12,hi-lo)
      return h-padB-Math.max(0,Math.min(1,t))*(h-padT-padB)
    }
    const d=pts.map(([v,j],i)=>(i?'L':'M')+px(v).toFixed(1)+' '+py(j).toFixed(1)).join(' ')
    return <div className="qPlotCard glass">
      <div className="qPlotHead">
        <strong>Terminal I–V</strong>
        <div className="qPlotLegend">
          <div className="refSwitch" style={{padding:1}}>
            <button className={!ivLog?'chosen':''} style={{padding:'2px 6px',fontSize:10}} onClick={()=>setIvLog(false)}>Linear</button>
            <button className={ivLog?'chosen':''} style={{padding:'2px 6px',fontSize:10}} onClick={()=>setIvLog(true)}>Log₁₀ |J|</button>
          </div>
          <small>{ivLog?'log₁₀ A/cm²':'A/cm²'}</small>
        </div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="qSvg">
        {[0,.25,.5,.75,1].map((f,k)=>{
          const yVal=lo+f*(hi-lo),yPos=h-padB-f*(h-padT-padB)
          const lbl=ivLog?`1e${Math.round(yVal)}`:(Math.abs(yVal)>=10?yVal.toFixed(0):Math.abs(yVal)>=.1?yVal.toFixed(2):yVal.toExponential(0))
          return <g key={k}><line x1={padL} y1={yPos} x2={w-padR} y2={yPos} stroke="#2a2c3e" strokeWidth="1"/>
            <text x={padL-6} y={yPos+3} textAnchor="end" fill="#8b8ea8" fontSize="9.5" fontFamily="IBM Plex Mono">{lbl}</text></g>
        })}
        {x0<0&&x1>0&&<line x1={px(0)} y1={padT} x2={px(0)} y2={h-padB} stroke="#505472" strokeDasharray="3 3"/>}
        <path d={d} fill="none" stroke="#52e2d4" strokeWidth="2.1"/>
        <circle cx={px(q.va)} cy={py(m.jTotalAcm2)} r={4.5} fill="#ffd178" stroke="#0c1019" strokeWidth="1.5"/>
        <text x={padL} y={h-6} fill="#8b8ea8" fontSize="9.5" fontFamily="IBM Plex Mono">{x0.toFixed(2)} V</text>
        <text x={(padL+w-padR)/2} y={h-6} textAnchor="middle" fill="#8b8ea8" fontSize="9.5" fontFamily="IBM Plex Mono">Applied Bias Vₐ (V)</text>
        <text x={w-padR} y={h-6} textAnchor="end" fill="#8b8ea8" fontSize="9.5" fontFamily="IBM Plex Mono">{x1.toFixed(2)} V</text>
      </svg>
    </div>
  }
  function renderMosCv(){
    if(!mosCv)return null
    const {vgAxis,cLfNorm,cHfNorm,vfbV,vthV}=mosCv
    const w=440,h=168,padL=48,padR=14,padT=14,padB=24
    const x0=vgAxis[0],x1=vgAxis[vgAxis.length-1]
    const px=(v:number)=>padL+((Math.max(x0,Math.min(x1,v))-x0)/Math.max(1e-9,x1-x0))*(w-padL-padR)
    const py=(c:number)=>h-padB-Math.max(0,Math.min(1.08,c))/1.08*(h-padT-padB)
    const mk=(arr:Float64Array)=>Array.from(vgAxis,(v,i)=>(i?'L':'M')+px(v).toFixed(1)+' '+py(arr[i]).toFixed(1)).join(' ')
    let curLf=cLfNorm[0],curHf=cHfNorm[0]
    for(let i=0;i<vgAxis.length-1;i++){
      if(q.vg>=vgAxis[i]&&q.vg<=vgAxis[i+1]){
        const t=(q.vg-vgAxis[i])/Math.max(1e-9,vgAxis[i+1]-vgAxis[i])
        curLf=cLfNorm[i]+t*(cLfNorm[i+1]-cLfNorm[i])
        curHf=cHfNorm[i]+t*(cHfNorm[i+1]-cHfNorm[i])
        break
      }
    }
    return <div className="qPlotCard glass">
      <div className="qPlotHead">
        <strong>MOS C–V Curve · LF vs HF</strong>
        <div className="qPlotLegend">
          <span><i style={{background:'#52e2d4'}}/>C_LF</span>
          <span><i style={{background:'#ff779c'}}/>C_HF</span>
          <small>C / C_ox</small>
        </div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="qSvg">
        {[0,.25,.5,.75,1].map((c,k)=>{
          const yPos=py(c)
          return <g key={k}><line x1={padL} y1={yPos} x2={w-padR} y2={yPos} stroke="#2a2c3e" strokeWidth="1"/>
            <text x={padL-6} y={yPos+3} textAnchor="end" fill="#8b8ea8" fontSize="9.5" fontFamily="IBM Plex Mono">{c.toFixed(2)}</text></g>
        })}
        {vfbV>=x0&&vfbV<=x1&&<g><line x1={px(vfbV)} y1={padT} x2={px(vfbV)} y2={h-padB} stroke="#8f98b8" strokeDasharray="3 3"/>
          <text x={px(vfbV)+3} y={padT+10} fill="#8f98b8" fontSize="8.5" fontFamily="IBM Plex Mono">V_FB</text></g>}
        {vthV>=x0&&vthV<=x1&&<g><line x1={px(vthV)} y1={padT} x2={px(vthV)} y2={h-padB} stroke="#ffd178" strokeDasharray="3 3"/>
          <text x={px(vthV)+3} y={padT+10} fill="#ffd178" fontSize="8.5" fontFamily="IBM Plex Mono">V_th={vthV.toFixed(2)}V</text></g>}
        <path d={mk(cLfNorm)} fill="none" stroke="#52e2d4" strokeWidth="2.1"/>
        <path d={mk(cHfNorm)} fill="none" stroke="#ff779c" strokeWidth="2.1" strokeDasharray="5 3"/>
        <circle cx={px(q.vg)} cy={py(curLf)} r={4.2} fill="#52e2d4" stroke="#0c1019" strokeWidth="1.4"/>
        <circle cx={px(q.vg)} cy={py(curHf)} r={4.2} fill="#ff779c" stroke="#0c1019" strokeWidth="1.4"/>
        <text x={padL} y={h-6} fill="#8b8ea8" fontSize="9.5" fontFamily="IBM Plex Mono">{x0.toFixed(1)} V</text>
        <text x={(padL+w-padR)/2} y={h-6} textAnchor="middle" fill="#8b8ea8" fontSize="9.5" fontFamily="IBM Plex Mono">Gate Voltage V_G (V)</text>
        <text x={w-padR} y={h-6} textAnchor="end" fill="#8b8ea8" fontSize="9.5" fontFamily="IBM Plex Mono">{x1.toFixed(1)} V</text>
      </svg>
    </div>
  }
  function plots(){
    const J=(arr:any)=>arr.map((v:number,i:number)=>v+m.Jp[i]+m.displacement[i])
    if(type==='MOS 1D'){
      const ec=m.ecEv??m.Ec
      const ev=m.evEv??m.Ev
      const ei=m.eiEv??Array.from(m.phi,(v:number)=>-v)
      const ef=m.efEv??Array.from(m.phi,()=>0)
      return <>
        {plot('MOS Energy Band Diagram','eV',[['Ec',ec],['Ev',ev],['Ei',ei],['Ef',ef]])}
        {renderMosCv()}
        {plot('Mobile charge carriers','cm⁻³',[['n',m.n],['p',m.p]],true)}
        {plot('Electrostatic potential','V',[['φ',m.phi]])}
      </>
    }
    if(!pn)return <>
      {plot('Mobile charge carriers','cm⁻³',[['n',m.n],['p',m.p]],true)}
      {plot('Electrostatic potential','V',[['φ',m.phi]])}
    </>
    if(mode==='Current')return <>
      {plot('Conventional current','A/cm²',[['Jn',m.Jn],['Jp',m.Jp],['Total',J(m.Jn)],...(step?[['Displacement',m.displacement]]:[])])}
      {plot('Drift and diffusion','A/cm²',[['n drift',m.driftN],['n diff.',m.diffN],['p drift',m.driftP],['p diff.',m.diffP]])}
    </>
    if(mode==='Charge')return <>
      {plot('Mobile and fixed charge','cm⁻³',[['n',m.n],['p',m.p],['ND⁺',m.C.map((v:number)=>Math.max(0,v))],['NA⁻',m.C.map((v:number)=>Math.max(0,-v))]],true)}
      {plot('Space charge','C/cm³',[['ρ',m.rhoCcm3]])}
    </>
    if(mode==='Voltage')return <>
      {plot('Potential and electron energy','V · eV',[['φ',m.phi],['−eφ',m.phi.map((v:number)=>-v)]])}
      {plot('Electric field','kV/cm',[['Eₓ',field]])}
    </>
    return <>
      {plot('Band edges and quasi-Fermi levels','eV',[['Ec',m.Ec],['Ev',m.Ev],['Fn',m.Efn],['Fp',m.Efp]])}
      {step?plot('Step response','A/cm²',[['Total',data.frames.map((s:any)=>s.jTotalAcm2)]],false,data.frames.map((_:any,i:number)=>i*10),'ps',false):
        renderTerminalIv()}
    </>
  }
  return <div className="instrument devices">
    <div className="refToolbar">
      {!onDiscovery&&<div className="refSwitch">{Object.entries({PN:'PN junction',Step:'Bias step','MOS 1D':'MOS 1D',Capacitor:'MOS 2D',NMOS:'NMOS 2D'}).map(([k,title])=><button className={k===type?'chosen':''} key={k} onClick={()=>{setData(null);choose(k);set({...q,va:k==='Step'?.4:0});inspect(.5)}}>{title}</button>)}</div>}
      {pn&&<div className="refSwitch">{['Bands','Charge','Voltage','Current'].map(t=><button key={t} onClick={()=>show(t)} className={mode===t?'chosen':''}>{t}</button>)}</div>}
      {flat&&<span>Profiles along the silicon surface</span>}
      <span className="refGrow"/><span>300 K · {step?'Backward Euler':'Steady state'}</span>
    </div>
    <div className="deviceMain">
      {m?<><DeviceView m={m} id={flat?type:undefined} Na={Na} b={flat?{fabGate:true,fabContacts:type==='NMOS',fabSd:type==='NMOS'}:undefined} probe={probe} onProbe={flat?undefined:inspect}/>
      <div className="devicePlots">{plots()}</div></>:<div className="refWaiting">{msg}<button onClick={()=>{ref.current?.terminate();say('Cancelled')}}>Cancel</button><button onClick={()=>again(v=>v+1)}>Retry</button></div>}
    </div>
    <aside className="refInspector">
      <div className="refKicker">{step?'Switch from equilibrium':pn?'Ohmic contacts':'Gate controls'}</div>
      {pn?slider('va',step?'Step voltage':'Applied bias',step?-.4:-1.25,step?.45:.80,.05,'V'):slider('vg','Gate voltage',-.75,1.8,.05,'V')}
      {type==='NMOS'&&slider('vds','Drain voltage',0,1.8,.05,'V')}
      {!pn&&type!=='NMOS'&&slider('toxNm','Oxide thickness',2,12,.5,'nm')}
      {!step&&type!=='NMOS'&&slider('logNa','log₁₀ NA',15.5,17,.1,'cm⁻³')}
      {type==='PN'&&slider('logNd','log₁₀ ND',15.5,17,.1,'cm⁻³')}
      {!step&&type!=='MOS 1D'&&<label><input type="checkbox" checked={q.fine} onChange={e=>set({...q,fine:e.target.checked})}/> Refine mesh</label>}
      {step&&<><p>10¹⁶ cm⁻³ on both sides. Apply an instantaneous bias step at 0 ps. The initial sample shows the pre-step state.</p>
        <button disabled={!m} onClick={()=>{if(frame===30)seek(0);run(!play)}}>{play?'Pause':'Play response'}</button>
        <label>Elapsed {frame*10} ps<input type="range" aria-label="Relaxation time" value={frame} min="0" max="30" onChange={e=>seek(+e.target.value)}/></label></>}
      {m&&<>
        <div className="refKicker">Probe · {short(abscissa[idx],pn?3:1)} {pn?'µm':'nm'}</div>
        <input type="range" aria-label="Probe node" min="0" max={n-1} value={idx} onChange={e=>inspect(+e.target.value/(n-1))}/>
        <div className="refLine">Electrons<code>{sci(m.n[idx])} cm⁻³</code></div>
        <div className="refLine">Holes<code>{sci(m.p[idx])} cm⁻³</code></div>
        <div className="refLine">Potential<code>{short(m.phi[idx],4)} V</code></div>
        <div className="refLine">Field Eₓ<code>{short(field[idx])} kV/cm</code></div>
        <div className="refLine">Charge<code>{sci((m.rhoCcm3||m.rho||samples(m,'Charge',Na).values)[idx])} C/cm³</code></div>
        {pn?<><div className="refLine">Current<code>{sci(m.jTotalAcm2)} A/cm²</code></div>
          <div className="refLine">Depletion<code>{short(m.observables.wPdeUm)} µm</code></div>
          {!step&&<div className="refLine">Abrupt limit<code>{short(m.observables.wAnalyticalUm)} µm</code></div>}
          <p>Teal and pink sheets mark band edges. Amber arrows indicate electric field. Current is positive along +x. Drift uses the integrated SG flux minus diffusion.</p>
          <p className={m.observables.maxPoissonResV>1e-6?'isBad':''}>Poisson residual {sci(m.observables.maxPoissonResV)} V · continuity spread {sci(m.observables.currentConservationErr)} A/cm²</p>
          <p>{n} nodes · TB band parameters · SRH lifetime 100 ns · fully ionized dopants.</p>
        </>:flat?<><div className="refLine">Vertical field<code>{short(m.fieldY[n+idx])} kV/cm</code></div>
          {type==='NMOS'&&<div className="refLine">Drain current<code>{short(m.idMa,5)} mA</code></div>}
          <p>Choose Field for electric field lines. Arrows on other views show the lateral component. Finite gate with ideal oxide boundary. Vertical geometry exaggerated.</p>
          <p className={m.converged?'positive':'isBad'}>{m.nx} × {m.ny} · {m.converged?'Converged':'Iteration limit'} · update {sci(m.residual)}</p>
          <p>Classical statistics · 10¹⁰ cm⁻³ intrinsic · {type==='NMOS'?'fixed 4 nm oxide and 1.2 µm width, constant mobility':'insulating side walls, grounded body'}</p>
        </>:<><div className="refLine">Band bending ψ_s<code>{short(m.psiSurfaceV??m.psiS)} V</code></div>
          {mosCv&&<><div className="refLine">Threshold V_th<code>{short(m.vthV??mosCv.vthV,3)} V</code></div>
          <div className="refLine">Oxide C_ox<code>{(mosCv.coxFcm2*1e6).toFixed(2)} µF/cm²</code></div></>}
          <p>{m.regime}</p><p>1D Poisson–Boltzmann · uniform oxide · grounded bulk · LF vs HF C–V</p></>}
        <button onClick={()=>{
          const a=document.createElement('a')
          a.download='device.json';a.href=URL.createObjectURL(new Blob([JSON.stringify({type,q,frame,data},(_,v)=>ArrayBuffer.isView(v)?Array.from(v as any):v)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
        }}>Export data</button>
      </>}
    </aside>
  </div>
}
