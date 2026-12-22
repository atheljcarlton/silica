import React from 'react'
import {type Sample,short} from './model'
import type {dos} from './observe'
export function Spectrum({points,peak,run,site,range,selected,choose,inspect,highlight}:{
  points:ReturnType<typeof dos>,peak:number,run:Sample,site:number,range:[number,number],selected:number|null,choose:(i:number)=>void,inspect:(i:number|null)=>void,highlight:boolean}){
  const W=360,H=146,pL=42,plotW=306,base=106
  const scale=78/peak
  const x=(e:number)=>pL+plotW*(e-range[0])/(range[1]-range[0])
  const curve=(key:'local'|'all')=>points.map((p,i)=>(i?'L':'M')+x(p.e).toFixed(2)+' '+(base-p[key]*(key==='local'?run.site.length:1)*scale).toFixed(2)).join('')
  const select=(ev:React.MouseEvent)=>{
    const rect=ev.currentTarget.getBoundingClientRect()
    const e=range[0]+((ev.clientX-rect.left)*W/rect.width-pL)/plotW*(range[1]-range[0])
    let best=-1,dist=Infinity
    run.energies.forEach((v,k)=>{if(Math.abs(e-v)<dist){best=k;dist=Math.abs(e-v)}})
    return best
  }
  return <div className="specPlot">
    <div>
      <span><i style={{display:'inline-block',width:8,height:8,borderRadius:2,background:'#91a4cf',marginRight:4,verticalAlign:'middle'}}/>Total DOS</span>
      <span><i style={{display:'inline-block',width:8,height:2,background:'#52e2d4',marginRight:4,verticalAlign:'middle'}}/>Site {site+1} LDOS × {run.site.length}</span>
      <b>μ {short(run.mu,2)} eV</b>
    </div>
    <svg viewBox={'0 0 '+W+' '+H} preserveAspectRatio="none" aria-label={'Spectrum '+run.kind} onMouseMove={e=>inspect(select(e))} onMouseLeave={()=>inspect(null)} onClick={e=>choose(select(e))}>
      {[0,peak/2,peak].map(t=><g key={t}><path d={'M'+pL+' '+(base-t*scale)+' h'+plotW} stroke="#293442"/><text x={pL-6} y={base+3-t*scale} textAnchor="end" fontSize="9.5">{t}</text></g>)}
      <text x={11} y={base-39} textAnchor="middle" fontSize="8.5" transform={`rotate(-90 11 ${base-39})`}>DOS (states/eV)</text>
      {Array.from({length:5},(_,i)=>range[0]+i*(range[1]-range[0])/4).map(e=><g key={e}><path d={'M'+x(e)+' 19V'+(base+4)} stroke="#213042"/><text x={x(e)} y={base+17} textAnchor="middle" fontSize="9.5">{short(e,1)}</text></g>)}
      <text x={pL+plotW/2} y={H-4} textAnchor="middle" fontSize="9.5">Energy (eV)</text>
      <path d={curve('all')+' L'+(pL+plotW)+' '+base+'H'+pL+'Z'} fill="#778aca30" stroke="#91a4cf" strokeWidth="1.4"/>
      <path d={curve('local')} fill="none" stroke="#52e2d4" strokeWidth="1.8"/>
      {run.energies.map((e,k)=>e>=range[0]&&e<=range[1]&&<g key={k}>
        <path d={'M'+x(e)+' 3v12'} stroke="#516071" strokeWidth="2"/>
        <path d={'M'+x(e)+' 15v-'+6*run.occ[k]} stroke="#65ded4" strokeWidth="2"/></g>)}
      <path d={'M'+x(run.mu)+' 16V'+base} stroke="#ffd178" strokeDasharray="3 3"/>
      {selected!=null&&<path d={'M'+x(run.energies[selected])+' 0V'+(base+3)} stroke={highlight?'#fff':'#8f9bad'} strokeWidth="1.6"/>}
    </svg>
  </div>
}
