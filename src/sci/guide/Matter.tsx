import React,{useEffect,useMemo,useRef,useState} from 'react'
import {Crystal} from '../experiment/Crystal'
import {fieldGrid,dos} from '../experiment/observe'
import type {Study} from '../experiment/model'
import {Axes,Bars,Frame,Text,blue,faint,gold,mint,path,pink,seq,type VisualProps} from './Plot'
import {exp,groupLevels} from './meter'

function Orbital({data,q,id,set,stage}:VisualProps){
  const canvas=useRef<HTMLCanvasElement>(null),split=id==='split'
  useEffect(()=>{
    const c=canvas.current!,ctx=c.getContext('2d')!,n=c.width
    const img=ctx.createImageData(n,n)
    for(let y=0,i=0;y<n;y++)for(let x=0;x<n;x++,i+=4){
      const u=(x+.5)/n-.5,v=(y+.5)/n-.5
      const rho=data.wave(9*u,9*v)**2
      const t=Math.min(1,Math.log1p(1200*rho)/Math.log1p(1200*.25))
      img.data[i]=8+60*t*t+151*t**7
      img.data[i+1]=14+212*t**1.4+28*t
      img.data[i+2]=26+184*t+39*t**.5
      img.data[i+3]=255
    }
    ctx.putImageData(img,0,0)
  },[data])
  const en=(v:number)=>209-v*33
  return <Frame label="Calculated probability density in a plane through both centers">
    <g transform={'translate('+(split?16:182)+' 17)'}>
      <foreignObject width="396" height="396"><canvas className="gOrbital" ref={canvas} width={512} height={512}/></foreignObject>
      {[-1,1].map(s=><g key={s}><circle cx={198+22*q.x*s} cy={198} r={6} stroke="white" fill="#10152a"/>
        <path d={'M'+(198+22*q.x*s)+' 218V323'} stroke="#b9dbe6" strokeDasharray="4 5"/></g>)}
      <path d={'M'+(198-22*q.x)+' 312h'+44*q.x} stroke="#b9dbe6"/>
      <Text x={198} y={340} color="#cad5e5">{q.x.toFixed(1)} Å</Text>
      <Text x={198} y={31} color={mint}>Density · electrons / Å³</Text>
      {[0,.001,.01,.1].map((v,i)=><g key={v}><circle cx={49+i*87} cy="374" r={5} stroke="#616e85" fill={['#080e1a','#0a223e','#166689','#75e7f2'][i]}/><Text x={60+i*87} y={379} align="start">{v}</Text></g>)}
    </g>
    {split&&<>
      <Text x={570} y={46}>Energy (eV)</Text>
      {[-4,-2,0,2,4].map(v=><g key={v}><path d={'M492 '+en(v)+'H712'} stroke="#383e52"/>
        <Text x={476} y={en(v)+5} align="end">{v}</Text></g>)}
      {[data.bonding,data.antibonding].map((e,i)=><g key={i} onClick={()=>stage===1&&set({y:i})} style={{cursor:stage===1?'pointer':'default'}}>
        <path d={'M509 '+en(e)+'H695'} stroke={q.y===i?mint:faint} strokeWidth={q.y===i?5:2}/>
        <Text x={600} y={en(e)+(i?-13:26)} color={q.y===i?mint:faint}>{i?'Higher':'Lower'} · {e.toFixed(2)}</Text>
      </g>)}
    </>}
  </Frame>
}
function BandDiagram({data,q,id}:VisualProps){
  const grouped=id==='states'&&q.x>0,filled=id==='bands'&&q.y
  const hi=data.valence,lo=hi+data.gap
  const y=(e:number)=>360-306*(e+14)/30
  const bins=grouped?groupLevels(data.path,q.x):[]
  const max=Math.max(10,...bins)
  const x=(i:number)=>75+642*i/(grouped?max:80)
  return <Frame label="Band energies and counts along a silicon wave-vector path">
    <Axes x={x} y={y} levels={[-12,-8,-4,0,4,8,12,16]} ticks={grouped?[0,Math.floor(max/2),max]:[]} xt={grouped?'Sampled states per bin':'Wave pattern in the crystal'} yt="Energy (eV)"/>
    {!grouped&&<>
      {[0,32,80].map((i,j)=><g key={i}><path d={'M'+x(i)+' 54V360'} stroke="#353a50" strokeDasharray="4 5"/><Text x={x(i)} y={381}>{['L','Γ','X'][j]}</Text></g>)}
      {seq(8).map(k=><path key={k} d={path(81,i=>[x(i),y(data.path[i][k])])} fill="none" stroke={filled&&k>3?blue:mint} strokeWidth={2.1}/>)}
    </>}
    {grouped&&bins.map((count,i)=><rect key={i} x={75} y={y(-14+(i+1)*q.x)} width={x(count)-75} height={q.x*10.2-.1} fill={mint}/>)}
    {(!!filled||grouped)&&<>
      <rect x={75} y={y(lo)} width={642} height={y(hi)-y(lo)} fill={gold} fillOpacity=".28"/>
      {[lo,hi].map((e,i)=><path key={i} d={'M75 '+y(e)+'H717'} stroke={gold} strokeDasharray="4 5"/>)}
      <Text x={717} y={31} align="end" color={gold}>Gap · {data.gap.toFixed(3)} eV</Text>
      {!!filled&&[3,4].map(k=>{
        const i=data.path.findIndex((r:number[])=>Math.abs(r[k]-(k===3?hi:lo))<1e-7)
        return <circle key={k} cx={x(i)} cy={y(data.path[i][k])} r={5} fill={gold} stroke="#181826"/>
      })}
    </>}
  </Frame>
}
function Cell({data,q,id,set,stage}:VisualProps){
  const [pose,turn]=useState({yaw:.38,pitch:.26,zoom:.94})
  const hole=id==='hole',study:Study=data,index=hole?0:q.x,run=study.runs[index]
  const g=useMemo(()=>hole?undefined:fieldGrid(run,study.runs[0],index?'delta':'density',0),[study.runs,run,hole,index])
  const limit=useMemo(()=>{
    if(!g)return 1
    if(index)return .55
    let peak=0
    for(const v of g.values)peak=Math.max(peak,Math.abs(v))
    return peak
  },[g,index])
  const values=hole?(q.x?data.hole:Array(8).fill(0)):run.site
  return <div className="gCell">
    <Crystal run={run} values={values} grid={g} max={hole?1:limit} site={q.site} probe={q.site}
      signed={!!index} pose={pose} turn={turn} pick={site=>{if(!hole&&stage===0)set({site,x:0})}}
      display={hole?'Sites':'Surface'} iso={index?.055:.2} cut={.5} axis="z" clip={false} edges={study.edges}/>
    <div className="gLegend">{hole?'Missing occupation per site':index?'Density change · ±'+(.055*limit).toFixed(3)+' e⁻/Å³':'Silicon density · '+(.2*limit).toFixed(3)+' e⁻/Å³'}<br/>Drag to orbit · Scroll to zoom</div>
    {hole&&<div className="gCellNumbers">Site {q.site+1} · originally {run.site[q.site].toFixed(2)} e⁻ · remaining {(run.site[q.site]-values[q.site]).toFixed(2)} e⁻</div>}
  </div>
}
function SpectrumLesson({data,q,set}:VisualProps){
  const run=(data as Study).runs[1],k=q.x-1,grid=run.stateGrids![k]
  const [pose,turn]=useState({yaw:.38,pitch:.26,zoom:.99})
  const points=useMemo(()=>dos(run,4,[run.mu-1.5,run.mu+1.95],.09,401),[run])
  const limit=useMemo(()=>{
    let max=0
    for(const i of [15,16,17])for(const v of run.stateGrids![i].values)max=Math.max(max,v)
    return max
  },[run])
  const X=(e:number)=>75+642*(e+1.5)/3.45
  const select=(e:React.MouseEvent<SVGRectElement>)=>{
    const r=e.currentTarget.getBoundingClientRect(),energy=run.mu-1.5+3.45*(e.clientX-r.left)/r.width
    const distance=(k:number)=>Math.abs(run.energies[k-1]-energy)
    set({x:[16,17,18].sort((a,b)=>distance(a)-distance(b))[0]})
  }
  return <Frame label="Phosphorus cell state probability and spectrum">
    <foreignObject width="760" height="252"><div className="gCell">
      <Crystal run={run} values={run.weights[k]} grid={grid} max={limit} site={4} probe={4}
        signed={false} pose={pose} turn={turn} pick={()=>{}} display="Surface" iso={.13} cut={.5} axis="z" clip={false} edges={data.edges}/>
    </div></foreignObject>
    <Text x={36} y={29} align="start" color={mint}>State {q.x}</Text>
    <Text x={36} y={54} align="start">Surface · {(.13*limit).toFixed(4)} Å⁻³</Text>
    <Text x={75} y={272} align="start">Available states per eV</Text>
    {[0,10,20,30].map(v=><g key={v}><Text x={62} y={365-v*2.5} align="end">{v}</Text><path d={'M75 '+(360-v*2.5)+'H717'} stroke="#34394e"/></g>)}
    <path d={path(points.length,i=>[X(points[i].e-run.mu),360-points[i].all*2.5])+'V360H75Z'} stroke={mint} strokeWidth="2" fill="#65edd526"/>
    {[-1,0,1,1.75].map(e=><Text key={e} x={X(e)} y={386}>{e}</Text>)}
    <Text x={396} y={416}>Energy relative to chemical potential (eV)</Text>
    <path d={'M'+X(0)+' 277V362'} stroke={gold} strokeWidth="3" strokeDasharray="5 3"/>
    <path d={'M'+X(run.energies[k]-run.mu)+' 279V362'} stroke="#fff" strokeWidth="1.5"/>
    <rect x="75" y="275" width="642" height="90" fill="transparent" onClick={select} style={{cursor:'crosshair'}}/>
  </Frame>
}
export function Matter(p:VisualProps){
  const {id,q,data,stage}=p
  if(id==='spectrum')return <SpectrumLesson {...p}/>
  if(id==='outer'){
    const n=q.x,core=n===5?2:10
    return <Frame label="Neutral atom electron counts">
      <rect x={47} y={74} width={216} height={98} rx="12" fill="#342c28" stroke={gold}/>
      <Text x={155} y={119} color={gold} size={25}>+{n}</Text>
      <Text x={155} y={148} color={gold}>{n===5?'Boron':n===14?'Silicon':'Phosphorus'}</Text>
      <Text x={320} y={85} align="start">Inner electrons · {core}</Text>
      {seq(core).map(i=><circle key={i} cx={321+i*40} cy={124} r="12" fill={faint}/>)}
      <path d="M47 220H708" stroke="#37354e"/>
      <Text x={47} y={315} align="start" color={mint}>Outer electrons</Text>
      {seq(n-core).map(i=><g key={i}><circle cx={321+i*48} cy={310} r="16" fill={mint}/>
        <Text x={321+i*48} y={315} color="#14323b">−</Text></g>)}
      <Text x={321} y={382} align="start">{core} inner + {n-core} outer = {n} electrons</Text>
    </Frame>
  }
  if(id==='bond'||id==='split')return <Orbital {...p}/>
  if(id==='bands'||id==='states')return <BandDiagram {...p}/>
  if(id==='swap'||id==='hole')return <Cell {...p}/>
  const max=Math.max(1e15,data.n,data.p)
  return <Frame label="Ionized phosphorus and bulk carrier counts">
    <Text x={74} y={46} align="start" color={gold} size={17}>{q.x} K · {stage?'Carriers per cm³':'Donors in a cubic centimeter'}</Text>
    {!stage?<><Bars y={184} rows={[['Ionized donors',data.ionized/1e15,gold],['Bound donors',1-data.ionized/1e15,faint]]}/><Text x={380} y={363}>Together these fractions account for all donors.</Text></>:
      <Bars max={max} format={exp} y={120} rows={[['All donors',1e15,gold],['Mobile electrons',data.n,mint],['Holes',data.p,pink]]}/>}
  </Frame>
}
