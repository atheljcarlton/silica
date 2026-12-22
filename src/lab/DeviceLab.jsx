import React,{useEffect,useRef,useState} from 'react'
import {semiTrack} from '../semiconductors'
import {metalStack} from '../physics/transport2d'
import {DeviceView} from './DeviceView'
const actions={
  NMOS:[['fabGate','1. Gate & oxide'],['fabSd','2. Implant n+ S/D'],['fabContacts','3. Add contacts']],
  PMOS:[['fabWell','1. Implant N-Well'],['fabGateSd','2. Gate & p+ S/D']],
  Wells:[['pulse','Test Switching Pulse'],['wellTap','Tie N+ Tap → VDD'],['subTap','Tie P+ Tap → GND'],['sti','Add STI Trenches']],
  Interconnect:[['contacts','1. Place Contacts'],['dielectric','2. Deposit SiO₂'],['liftM2','3. Lift Net B to M2'],['vias','4. Punch Via 1'],['showOxide','Show dielectric']]
}
export function DeviceLab({id,b,update}){
  const metal=id==='Interconnect',wells=id==='Wells'
  const [solution,set]=useState(null)
  const {achieved,...s}=b
  const signature=JSON.stringify(s)
  const current=useRef()
  current.current={b,update}
  useEffect(()=>{
    const accept=result=>{
      const {b,update}=current.current
      set({signature,result})
      const tracked=semiTrack(id,b,result)
      if(b!==tracked)update(tracked)
    }
    if(metal){accept(metalStack(s));return}
    const w=new Worker(new URL('../physics/device.worker.js',import.meta.url),{type:'module'})
    w.onmessage=e=>accept(e.data.result)
    const t=setTimeout(()=>w.postMessage({id,s}),45)
    return ()=>{clearTimeout(t);w.terminate()}
  },[id,signature])
  const r=solution?.result,busy=signature!==solution?.signature
  const change=(k,v)=>update({...b,[k]:v})
  const slider=(k,label,min,max,unit)=><label>{label}<code>{b[k].toFixed(2)} {unit}</code><input aria-label={label} type="range" value={b[k]} min={min} max={max} step=".05" onChange={e=>change(k,+e.target.value)}/></label>
  return <div className="twoDLab">
    <DeviceView m={metal?null:r} id={id} b={s}/>
    <div className="twoDControls glass">
      <div className="eyebrow">{metal?'Interconnect':'Device process'}</div>
      {actions[id].map(([k,t],i)=><button className={b[k]?'on':''} key={k} disabled={!wells&&k!=='showOxide'&&i>0&&!b[actions[id][i-1][0]]} onClick={()=>{
        const next={...b,[k]:!b[k]}
        if(b[k]&&!wells)actions[id].slice(i+1).forEach(([n])=>{if(n!=='showOxide')next[n]=false})
        update(next)
      }}>{b[k]?'✓ ':''}{t}</button>)}
      {id==='NMOS'&&<>{slider('vds','Drain voltage',0,1.8,'V')}{slider('vgs','Gate voltage',0,1.8,'V')}{slider('width','Width',.4,3,'µm')}</>}
      {id==='PMOS'&&<>{slider('vg','Gate voltage',0,1.8,'V')}{slider('wp','Width',.4,3,'µm')}</>}
      {metal&&slider('explode','Layer spacing',0,1,'')}
      <div className="eyebrow">{metal?'Connectivity':'Poisson + SG · 2D'}</div>
      <output>{busy?'Solving…':metal?r.clean?'Connected':r.shorted?'Short circuit':'Open circuit':wells?r.latchup?'Injection risk':'Body bias':r.ready?r.idMa.toFixed(4)+' mA':'No contacts'}</output>
      {r&&!metal&&!busy&&<>{wells?<span>Body shift {r.injected.toFixed(3)} V · Pulse treated as a static bias. Injection indicates risk, not a transient latch-up prediction.</span>:<span>Current imbalance across the channel {r.spreadMa.toExponential(1)} mA</span>}
      <span>{r.nx} × {r.ny} nodes · 300 K<br/>{r.converged?'Converged':'Iteration limit'} · {r.iterations} sweeps<br/>Relative update {r.residual.toExponential(2)}</span>
      <span>Constant mobilities · Ideal contacts · Amber arrows show lateral field. Blue shows negative values.</span></>}
    </div>
  </div>
}
