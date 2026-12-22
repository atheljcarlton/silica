import React,{useEffect,useMemo,useRef,useState} from 'react'
import {ArrowRight,Pause,Play,RotateCcw,ScanLine} from 'lucide-react'
import type {Setting} from './meter'
import {inputFor,section,type Kind,type Solution,type DeviceInput} from './deviceDiveModel'
import './deviceDive.css'

const mint='#63e7d1',rose='#ff92ac',gold='#ffca80',violet='#b7a1ff'
const labels={junction:'Junction',cap:'MOS capacitor',fet:'NMOS',logic:'Inverter'}
const kinds=Object.keys(labels) as Kind[]
type Case={data:Solution,params:DeviceInput}
type Profile={name:string,color:string,v:Float64Array}
type PlotProps={x:Float64Array,rows:Profile[],index:number,setIndex:(i:number)=>void,unit:string,log?:boolean,
  leftLabel:string,bounds?:number[],base?:Profile[],summary?:string}
const line=(name:string,color:string,v:Float64Array):Profile=>({name,color,v})
const clamp=(v:number,l:number,h:number)=>Math.min(h,Math.max(l,v))
const fmt=(v:number,precision=3)=>{
  const a=Math.abs(v)
  if(a===0)return '0'
  if(a<.001||a>=1e4)return v.toExponential(precision-1).replace('e+','e')
  return String(+v.toPrecision(precision))
}
const exp=(n:number)=>'10'+Array.from(String(n),c=>c==='-'?'⁻':'⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]).join('')
const current=(v:number)=>Math.abs(v)<1e-9?'≈ 0':fmt(v)
const position=(x:Float64Array,i:number)=>+x[clamp(i,0,x.length-1)].toFixed(3)
function useModel(params:DeviceInput){
  const worker=useRef<Worker|null>(null)
  const [item,store]=useState<Case>(),[failure,fail]=useState('')
  const latest=useRef(params)
  latest.current=params
  useEffect(()=>{
    const w=new Worker(new URL('./deviceDive.worker.ts',import.meta.url),{type:'module'})
    worker.current=w
    w.onmessage=({data})=>{
      if(data.key!==JSON.stringify(latest.current))return
      if(data.error)fail(data.error)
      else store({params:latest.current,data:data.result})
    }
    w.onerror=e=>fail(e.message||'Solver worker could not start')
    return ()=>w.terminate()
  },[])
  useEffect(()=>{
    fail('')
    const t=window.setTimeout(()=>worker.current?.postMessage({params,key:JSON.stringify(params)}),85)
    return ()=>clearTimeout(t)
  },[params])
  return {item,failure,busy:!failure&&item?.params!==params}
}
function Slider({name,v,min,max,step,change,value}:{name:string,v:number,min:number,max:number,step:number,change:(v:number)=>void,value:string}){
  return <label className="ddSlider"><span>{name}<output>{value}</output></span>
    <input type="range" value={v} min={min} max={max} step={step} aria-label={name} aria-valuetext={value} onChange={e=>change(+e.target.value)}/></label>
}
function Switches({names,active,select}:{names:string[],active:number,select:(v:number)=>void}){
  return <div className="ddToggle">{names.map((s,i)=><button key={s} aria-pressed={i===active} onClick={()=>select(i)}>{s}</button>)}</div>
}
function Plot({x,rows,index,setIndex,log=false,unit,leftLabel,bounds,base,summary}:PlotProps){
  const W=740,H=140,X=(i:number)=>70+i*650/(x.length-1)
  const val=(v:number)=>log?Math.log10(Math.max(1e-60,v)):v
  const [lo,hi]=useMemo(()=>{
    if(bounds)return bounds
    const all=[...rows,...(base||[])].flatMap(r=>Array.from(r.v,val))
    const l=Math.min(...all),h=Math.max(...all)
    if(log)return [Math.floor(l),Math.max(Math.ceil(h),Math.floor(l)+1)]
    const peak=Math.max(Math.abs(l),Math.abs(h),1e-8)*1.06
    return [l< -peak*.001?-peak:0,h>peak*.001?peak:l<0?0:peak]
  },[rows,base,log,bounds])
  const Y=(v:number)=>113-100*(v-lo)/(hi-lo)
  const ticks=log?[lo,Math.round((lo+hi)/2),hi]:[lo,(lo+hi)/2,hi]
  const pin=clamp(index,0,x.length-1)
  function probe(e:React.PointerEvent<SVGSVGElement>){
    const r=e.currentTarget.getBoundingClientRect()
    setIndex(clamp(Math.round(((e.clientX-r.left)/r.width*W-70)/650*(x.length-1)),0,x.length-1))
  }
  return <div className="ddPlot">
    <div className="ddLegend"><span>{leftLabel} · {unit}</span>
      {rows.map(r=><strong key={r.name} style={{color:r.color}}>{r.name} <b>{fmt(r.v[pin])}</b></strong>)}</div>
    <svg viewBox={'0 0 '+W+' '+H} className="ddFigure" preserveAspectRatio="none" aria-label={leftLabel+'. '+(summary||'Drag to measure.')}
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);probe(e)}}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))probe(e)}}>
      {[...new Set(ticks)].map(n=><g key={n}><path d={'M70 '+Y(n)+'H720'} stroke={n===0?'#515673':'#292e40'}/>
        <text x="61" y={Y(n)+4} textAnchor="end">{log?exp(n):fmt(n,2)}</text></g>)}
      {[0,1,2,3,4].map(t=>{
        const i=Math.round(t*(x.length-1)/4)
        return <g key={t}><path d={'M'+X(i)+' 13V113'} stroke="#292e40"/><text x={X(i)} y="134" textAnchor="middle">{fmt(x[i],3)}</text></g>})}
      {[...(base||[]).map(r=>({...r,ghost:true})),...rows.map(r=>({...r,ghost:false}))].map((r,j)=><path key={j}
        d={Array.from(r.v,(v,i)=>(i?'L':'M')+X(i).toFixed(1)+' '+Y(val(v)).toFixed(2)).join(' ')}
        stroke={r.color} strokeWidth="2" fill="none" strokeDasharray={r.ghost?'5 4':undefined} opacity={r.ghost?.48:1}/>)}
      <path d={'M'+X(pin)+' 3V116'} stroke="#eeedff" strokeDasharray="3 3"/>
      {rows.map(r=><circle key={r.name} cx={X(pin)} cy={Y(val(r.v[pin]))} fill={r.color} stroke="#0a0e18" strokeWidth={1.5} r="4.7"/>)}
    </svg>
  </div>
}
function Equation({children,title,reading}:{children:React.ReactNode,title:string,reading:string}){
  return <div className="ddEquation"><div>{title}</div><strong>{reading}</strong><p>{children}</p></div>
}
function details(entry:Case){
  const d=entry.data
  if(d.kind==='junction'){
    const s=d.state
    return <>The 2.4 µm silicon bar has {s.n.length} nodes. An abrupt doping step at x = 0 separates fully ionized regions. Ohmic contacts fix the end populations. The p contact is raised relative to the grounded n contact. Poisson and carrier continuity are solved together with Scharfetter–Gummel fluxes, doping-dependent mobility and a 100 ns Shockley–Read–Hall lifetime. At 300 K, the sp³d⁵s* tight-binding model gives a gap of {s.micro.Eg.toFixed(3)} eV and intrinsic density {fmt(s.micro.ni)} cm⁻³. Band edges use the model’s symmetric midgap convention. Tunneling and reverse breakdown are excluded. Current is measured on cell faces. Diffusion uses the concentration difference. Drift is the remaining flux.<br/><br/>
    {s.observables.gummelIters} coupled iterations · maximum Gauss-law error {fmt(d.errors.gauss)} C/cm³ · current variation {fmt(d.errors.continuity)} A/cm². Values below 10⁻⁹ A/cm² are shown as approximately zero in summaries.</>
  }
  if(d.kind==='logic')return <>Nine-point transistor sweeps from a coarse 29 × 15 drift–diffusion mesh set the compact current models. Supply 1.8 V. Width ratio p/n = 2.2. Fit RMS errors are {fmt(d.nRms)} mA for n and {fmt(d.pRms)} mA for p. The fits are approximate and the circuit uses one lumped load. No process-level delay prediction is implied. The input ramps up from 15 to 21 ps and down from 65 to 71 ps. Backward Euler with a {fmt(d.t.timePs[1])} ps step conserves node current. Maximum DC residual {fmt(d.dc)} mA, dynamic residual {fmt(d.dynamic)} mA. These checks test the circuit solution, not the compact fit.</>
  const m=d.state
  return <>Silicon, 300 K, {m.nx} × {m.ny} grid, {fmt(m.dx*1e7)} nm pitch. The map displays individual cells. The oxide is represented by a gate capacitance boundary. The gate and contact labels show lateral extents. Their thickness is schematic. The body contact is at the bottom. The intrinsic density is fixed at 10¹⁰ cm⁻³ in this model. {d.kind==='fet'?'Source and drain are doped at 4 × 10¹⁸ cm⁻³ in a p body of 8 × 10¹⁶ cm⁻³. Device width 1.2 µm. Flat-band offset −0.47 V, oxide 4 nm. Mobilities are fixed at 420 and 165 cm²/Vs for electrons and holes. Drain current is the magnitude of the integrated Scharfetter–Gummel flux.':'The p body is doped at 10¹⁶ cm⁻³. Flat-band offset 0 V. Carrier densities obey equilibrium Boltzmann statistics.'} The classical model omits quantum confinement, tunneling and velocity saturation. High carrier densities and steep surface profiles limit accuracy. Compare grid sizes before interpreting magnitudes.<br/><br/>{m.iterations} iterations · maximum dimensionless update {fmt(m.residual)}{d.kind==='fet'?' · current mismatch between two interior cuts '+fmt(m.spreadMa)+' mA':''}.</>
}

type ViewProps={entry:Case,base?:Case,mode:number,spot:number,probe:(n:number)=>void}
type J=Extract<Solution,{kind:'junction'}>
function jRows(d:J,mode:number,hole:boolean):[Profile[],Profile[]]{
  const s=d.state
  const charge=[line('Space charge',gold,d.charge)]
  const potential=[line('Potential',gold,s.phi)]
  switch(mode){
    case 0:return [[line('Electrons',mint,s.n),line('Holes',rose,s.p)],charge]
    case 1:return [potential,[line('Field',violet,s.eFieldKVcm)]]
    case 2:return [[line('Conduction',mint,s.Ec),line('Valence',rose,s.Ev)],[line('Electron',mint,s.Efn),line('Hole',rose,s.Efp)]]
    default:return [
      [line('Diffusion',mint,(hole?s.diffP:s.diffN).slice(0,-1)),line('Drift',gold,(hole?s.driftP:s.driftN).slice(0,-1))],
      [line('Electron',mint,s.Jn.slice(0,-1)),line('Hole',rose,s.Jp.slice(0,-1))]
    ]
  }
}
function JunctionView({entry,base,mode,spot,probe}:ViewProps){
  const d=entry.data as J,s=d.state,[species,pick]=useState(0)
  const flux=mode===3,X=flux?d.faces:s.xUm
  const i=clamp(Math.round(spot*(X.length-1)),0,X.length-1)
  const rows=jRows(d,mode,!!species),ghost=base&&jRows(base.data as J,mode,!!species)
  const shared={x:X,index:i,setIndex:(k:number)=>probe(k/(X.length-1))}
  const drop=s.phi.at(-1)!-s.phi[0]
  const dn=species?s.diffP[i]:s.diffN[i],dr=species?s.driftP[i]:s.driftN[i]
  const titles=[['Mobile carriers · log','Net charge'],['Electric potential','Electric field'],['Band edges','Quasi-Fermi energies'],['Current terms','Conventional current']][mode]
  const units=[['cm⁻³','e/cm³'],['V','kV/cm'],['eV','eV'],['A/cm²','A/cm²']][mode]
  return <>
    <div className="ddContact"><span>p · 10¹⁶ acceptors/cm³</span><span>n · {fmt(10**entry.params.exponent)} donors/cm³</span>
      <i style={{left:(50+position(X,i)*100/2.4)+'%'}}/></div>
    {flux&&<Switches names={['Electron terms','Hole terms']} active={species} select={pick}/>}
    {[0,1].map(k=><Plot key={k} {...shared} rows={rows[k]} leftLabel={titles[k]} unit={units[k]} base={ghost?.[k]} log={mode===0&&k===0}/>)}
    <Slider name="Position from the junction" v={i} min={0} max={X.length-1} step={1} change={shared.setIndex} value={position(X,i)+' µm'}/>
    {mode===0?<Equation title="Net charge in units of the positive elementary charge" reading={'ρ / q = p − n + Nᴅ − Nᴀ = '+fmt(d.charge[i])+' cm⁻³'}>
      Holes and donors contribute positive charge. Electrons and acceptors contribute negative charge. Each equal vertical step on the upper plot multiplies the count. The lower plot is linear.</Equation>:
    mode===1?<Equation title="The field is the negative slope of potential" reading={'E = −Δφ / Δx = '+fmt(s.eFieldKVcm[i])+' kV/cm'}>
      A rising potential gives a leftward field. Negative electrons feel a force opposite the field. Here the potential rises by {fmt(drop)} V across the entire bar.</Equation>:
    mode===2?<Equation title="Electron energy falls when voltage rises" reading={'E꜀ − Eᵥ = '+fmt(s.Ec[i]-s.Ev[i],4)+' eV  ·  Fₙ − Fₚ = '+fmt(s.Efn[i]-s.Efp[i])+' eV'}>
      The gap stays fixed as both edges bend. Each quasi-Fermi energy encodes how full one carrier population is. The two coincide at equilibrium and split under injection.</Equation>:
    <Equation title={species?'Hole diffusion plus drift':'Electron diffusion plus drift'} reading={fmt(dn,5)+' + ('+fmt(dr,5)+') = '+current(dn+dr)+' A/cm²'}>
      Positive current points right. Electrons move in the opposite direction. The lower graph adds each carrier’s drift and diffusion before rounding. Summing both signed currents gives {current(s.jTotalAcm2)} A/cm² throughout the bar.</Equation>}
  </>
}
type SiliconResult=Extract<Solution,{kind:'cap'|'fet'}>
function SiliconView({entry,base,spot,probe,mode}:ViewProps){
  const d=entry.data as SiliconResult,m=d.state,depth=d.kind==='cap'
  const canvas=useRef<HTMLCanvasElement>(null),[cut,move]=useState(depth?.5:0)
  const col=Math.round((depth?m.nx-1:m.ny-1)*cut)
  const axis=depth?d.depth:d.along
  const idx=Math.round((axis.length-1)*spot),x=depth?col:idx,y=depth?idx:col,k=y*m.nx+x
  const shift=(i:number)=>probe(i/(axis.length-1))
  const potential=mode===1
  useEffect(()=>{
    const ctx=canvas.current!.getContext('2d')!
    const img=ctx.createImageData(m.nx,m.ny)
    for(let i=0;i<m.n.length;i++){
      const v=potential?m.phi[i]:d.diff[i]
      const r=potential?Math.min(1,Math.abs(v)/1.2):clamp(Math.log10(1+Math.abs(v)/1e11)/8,0,1)
      const color=potential?v<0?[175,148,255]:[255,197,106]:v<0?[249,105,136]:[64,233,209]
      for(let j=0;j<3;j++)img.data[i*4+j]=[12,18,31][j]+r*(color[j]-[12,18,31][j])
      img.data[i*4+3]=255
    }
    ctx.putImageData(img,0,0)
  },[m,d,potential])
  function select(e:React.PointerEvent<HTMLCanvasElement>){
    const r=e.currentTarget.getBoundingClientRect()
    const a=clamp(Math.floor((e.clientX-r.left)/r.width*m.nx),0,m.nx-1)/(m.nx-1)
    const b=clamp(Math.floor((e.clientY-r.top)/r.height*m.ny),0,m.ny-1)/(m.ny-1)
    move(depth?a:b);probe(depth?b:a)
  }
  const traces=(r:SiliconResult)=>{
    const a=section(r.state,col,depth)
    return potential?[line('Potential',gold,a.phi)]:[line('Electrons',mint,a.n),line('Holes',rose,a.p)]
  }
  const a=(x+.5)/m.nx*100,b=(y+.5)/m.ny*100
  const surf=m.n[Math.floor(m.nx/2)],ph=m.p[Math.floor(m.nx/2)]
  return <>
    <div className="ddLegend"><span>{potential?'Potential · V':'Mobile imbalance · log intensity'}</span>
      <strong style={{color:potential?violet:rose}}>{potential?'−1.2 V':'More holes'}</strong>
      <strong style={{color:potential?gold:mint}}>{potential?'+1.2 V':'More electrons'}</strong></div>
    <div className="ddMap">
      <div className="ddMetal"><span>{!depth&&'Source'}</span><span>Gate · {entry.params.gate.toFixed(2)} V</span><span>{!depth&&'Drain'}</span></div>
      <div className="ddSlice">
        <canvas width={m.nx} height={m.ny} ref={canvas} aria-label="Silicon device. Drag to move the measurement."
          onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);select(e)}}
          onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))select(e)}}/>
        <i className={depth?'ddVertical':'ddHorizontal'} style={depth?{left:a+'%'}:{top:b+'%'}}/>
        <b style={{top:b+'%',left:a+'%'}}/>
        <small>132 nm</small>
      </div>
      <div className="ddMapLegend"><span>{fmt(d.along[x])} nm across · {fmt(d.depth[y])} nm deep</span>
        <button onClick={()=>{move(depth?.5:0);probe(depth?0:.5)}}>Probe surface center</button>
      </div>
    </div>
    <Plot x={axis} rows={traces(d)} base={base&&traces(base.data as SiliconResult)} index={idx} setIndex={shift}
      unit={potential?'V':'cm⁻³'} log={!potential} leftLabel={potential?'Along the white line':'On the line · log'}/>
    <Slider name={depth?'Depth below oxide':'Distance from left'} v={idx} min={0} max={axis.length-1} step={1} change={shift} value={fmt(axis[idx])+' nm'}/>
    <Equation title={'At probe · '+fmt(m.phi[k])+' V · net '+fmt(m.rho[k]/1.602176634e-19)+' e/cm³'}
      reading={depth?'At center surface · n / p = '+fmt(surf/ph):'Drain current · '+fmt(m.idMa*1000)+' µA'}>
      {depth?'A ratio above one means electrons outnumber holes at the surface. Move the probe down to see where the p-type body dominates again.':
      'Set drain bias to zero while preserving the channel. A path for charge and a driving voltage are different requirements.'}
      {!potential&&' Dark means similar mobile counts or few carriers. Brightness follows log₁₀(1 + |n − p| / 10¹¹ cm⁻³), capped at 8.'}</Equation>
  </>
}
type CircuitResult=Extract<Solution,{kind:'logic'}>
function CircuitView({entry,base,spot,probe,mode}:ViewProps){
  const d=entry.data as CircuitResult,wave=mode===1
  const X=wave?d.t.timePs:d.vtc.vin
  const i=Math.round(spot*(X.length-1)),change=(k:number)=>probe(k/(X.length-1))
  const [play,run]=useState(false)
  useEffect(()=>{
    if(!play||!wave)return
    if(i>=X.length-1){run(false);return}
    const t=window.setTimeout(()=>change(i+1),35)
    return ()=>clearTimeout(t)
  },[i,play,wave])
  const rows=(a:CircuitResult,k:number)=>wave?
    k?[line('Into output',rose,a.t.iPmosMa),line('Out to ground',mint,a.t.iNmosMa)]:
      [line('Input',gold,a.t.vin),line('Output',violet,a.t.vout)]:
    k?[line('Supply',mint,a.vtc.iddMa)]:[line('Output',violet,a.vtc.vout)]
  return <>
    <div className="ddNode"><span style={{color:rose}}>Supply · 1.8 V</span><span>↓ pMOS</span><strong>{fmt(wave?d.t.vout[i]:d.vtc.vout[i])} V</strong><span>↓ nMOS</span><span style={{color:mint}}>Ground</span></div>
    {[0,1].map(k=><Plot key={k} x={X} rows={rows(d,k)} index={i} setIndex={j=>{run(false);change(j)}} unit={k?'mA':'V'}
      leftLabel={k?'Conventional current':wave?'Pulse':'Transfer curve'} bounds={k?undefined:[0,1.8]}
      base={base&&rows(base.data as CircuitResult,k)}/>)}
    <div className="ddPlayback">{wave&&<button onClick={()=>{if(i===X.length-1)change(0);run(!play)}}>{play?<Pause/>:<Play/>}{play?'Pause':'Play'}</button>}
      <Slider name={wave?'Time':'Input'} v={i} min={0} max={X.length-1} step={1} change={k=>{run(false);change(k)}} value={fmt(X[i])+(wave?' ps':' V')}/></div>
    {wave?<Equation title="The load stores charge at the output" reading={'C ΔV / Δt = Iₚ − Iₙ = '+current(d.net[i])+' mA'}>
      Current through pMOS charges the capacitor. Current through nMOS drains it. For the same current, increasing the load slows the voltage change.</Equation>:
      <Equation title="Equal currents hold a steady voltage" reading={'Iₚ = Iₙ = '+fmt(d.vtc.iddMa[i])+' mA · slope '+fmt(d.gain[i])+' V/V'}>
      At each input, the output settles where incoming and outgoing currents match. A steep negative slope makes a small increase in input cause a large drop in output.</Equation>}
  </>
}
const prompts={
  junction:[
    ['Where did the carriers go?','Drag across the two curves. Locate the sparse middle, then look below it. The remaining charged dopants create a field.'],
    ['Which way does the field point?','Drag to the steepest part of the voltage curve. Compare its slope with the field directly below. Raise the p contact to shrink the step.'],
    ['Why do the bands bend?','The potential changes electron energy. Try forward bias and watch the two population markers split. A larger separation means stronger departure from equilibrium.'],
    ['How can a field give zero current?','Probe the large opposing peaks at zero bias. Raise the p contact and compare the much smaller net currents below. Positive means toward the right.']
  ],
  cap:[
    ['Can the surface change type?','Start at zero gate voltage. Raise it slowly. Follow the white line from surface to body. The topmost cell loses holes before electrons dominate.'],
    ['How far does the field reach?','Keep a positive gate voltage. Increase oxide thickness to weaken coupling. Look for a flatter potential deep inside the silicon.']
  ],
  fet:[
    ['Where does a channel start?','Follow the surface between the two electron-rich contacts. Turn the gate down until the center darkens. Then restore the channel and vary only the drain.'],
    ['What drives the current?','Compare zero and positive drain voltage at the same gate setting. The lateral potential drop changes the force along the channel.']
  ],
  logic:[
    ['Where is a bit decided?','Move the input near 0.9 V. Follow the drop above the supply-current peak. Both transistors conduct near the switching point.'],
    ['How fast can the output follow?','Press play and look for the output lagging the input. Pin this trace and increase the capacitance. A picosecond is one trillionth of a second.']
  ]
}
const modes={junction:['Carriers','Field','Bands','Current'],cap:['Carriers','Potential'],fet:['Carriers','Potential'],logic:['Steady input','Pulse']}
function defaultMode(id:string){
  return id==='volts'?1:id==='bias'?2:['balance','resist'].includes(id)?3:0
}
function start(id:string,q:Setting,kind:Kind){
  const p=inputFor(kind)
  if(id==='gate'||id==='channel')p.gate=q.x
  if(id==='bias')p.bias=q.x
  return p
}
function summary(p:DeviceInput){
  if(p.kind==='junction')return p.bias+' V · '+fmt(10**p.exponent)+' donors/cm³'
  if(p.kind==='logic')return p.load+' fF'
  return p.gate+' V gate · '+(p.kind==='cap'?p.oxide+' nm oxide':p.drain+' V drain')
}
export function DeviceDive({id,q}:{id:string,q:Setting}){
  const init:Kind=id==='gate'?'cap':id==='channel'?'fet':id==='logic'?'logic':'junction'
  const [params,request]=useState(()=>start(id,q,init)),[base,pin]=useState<Case>()
  const [mode,choose]=useState(defaultMode(id))
  const [spot,probe]=useState(id==='balance'?(.5+q.x/2.4):id==='junction'?(.5+q.x/2.4):init==='cap'?0:init==='logic'?q.x/1.8:.5)
  const {kind}=params
  const [title,help]=prompts[kind][mode]
  function set(p:Partial<DeviceInput>){
    if('fine' in p)pin(undefined)
    request({...params,...p})
  }
  function changeMode(i:number){
    choose(i)
    if(kind==='logic')probe(i?0:.5)
    if(kind==='junction'&&i===3)probe(.577)
  }
  function switchKind(k:Kind){
    pin(undefined);request(inputFor(k));choose(0);probe(k==='cap'?0:.5)
  }
  const {item,busy,failure}=useModel(params)
  const ready=item&&item.params.kind===kind&&item.params.fine===params.fine&&!failure
  const controls=kind==='junction'?<>
    <Slider name="p contact relative to n" min={-.5} max={.5} step={.025} v={params.bias} value={params.bias.toFixed(3)+' V'} change={bias=>set({bias})}/>
    <div className="ddPresets">{[-.45,0,.45].map((v,i)=><button key={i} onClick={()=>set({bias:v})}>{['Reverse','Equilibrium','Forward'][i]}</button>)}</div>
    <Slider name="Donors on n side" min={15.5} max={16.5} step={.1} v={params.exponent} value={fmt(10**params.exponent)+' cm⁻³'} change={exponent=>set({exponent})}/>
  </>:kind==='logic'?mode===1?<Slider name="Load capacitance" min={2} max={25} step={1} v={params.load} value={params.load+' fF'} change={load=>set({load})}/>:<button onClick={()=>changeMode(1)}>Apply an input pulse <ArrowRight/></button>:<>
    <Slider name="Gate voltage" min={kind==='cap'?-.4:0} max={1.2} step={.05} v={params.gate} value={params.gate.toFixed(2)+' V'} change={gate=>set({gate})}/>
    {kind==='cap'?<Slider name="Oxide thickness" min={3} max={10} step={1} v={params.oxide} value={params.oxide+' nm'} change={oxide=>set({oxide})}/>:
      <Slider name="Drain voltage" min={0} max={.2} step={.025} v={params.drain} value={params.drain.toFixed(3)+' V'} change={drain=>set({drain})}/>}
  </>
  const Body=kind==='logic'?CircuitView:kind==='junction'?JunctionView:SiliconView
  return <div className="ddLab">
    <div className="ddNav">
      <Switches active={kinds.indexOf(kind)} names={Object.values(labels)} select={i=>switchKind(kinds[i])}/>
      <span>{busy?'Solving…':failure?'Check settings':mode===1&&kind==='logic'?'Transient · 300 K':'Steady state · 300 K'}</span>
      <button onClick={()=>switchKind(kind)}><RotateCcw/>Reset</button>
    </div>
    <div className="ddLayout">
      <div className="ddMain">
        <div className="ddTab"><Switches names={modes[kind]} active={mode} select={changeMode}/>
          <span><ScanLine/> Drag to probe</span></div>
        {base&&<div className="ddTrace">Dashed trace · {summary(base.params)}</div>}
        {busy&&item&&<div role="status" className="ddTrace">Previous solve · {summary(item.params)}</div>}
        {ready&&item?<Body entry={item} base={base} spot={spot} probe={probe} mode={mode}/>:<div role="status" className="ddWait">{failure||'Solving the device equations…'}</div>}
      </div>
      <div className="ddSide">
        <h3>{title}</h3><p>{help}</p>
        {controls}
        {(kind!=='logic'||mode===1)&&<div className="ddPin"><button disabled={!ready||busy} onClick={()=>pin(base?undefined:item)}>{base?'Remove reference':'Pin current trace'}</button>
          {!base&&<small>Then change one setting to compare.</small>}</div>}
        {kind!=='logic'&&<label className="ddCheck"><input type="checkbox" checked={params.fine} onChange={e=>set({fine:e.target.checked})}/> Refine the mesh</label>}
        {ready&&item&&<details><summary>Model & numerical checks</summary><p>{details(item)}</p></details>}
      </div>
    </div>
  </div>
}
