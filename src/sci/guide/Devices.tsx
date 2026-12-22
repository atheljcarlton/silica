import React from 'react'
import {Axes,Bars,Frame,Text,blue,faint,gold,mint,path,pink,type VisualProps} from './Plot'
import {field} from './meter'

function Section({id,data:m,q}:VisualProps){
  const cap=id==='gate',cell=13.2,left=83,top=75
  return <Frame label="Two-dimensional silicon cross-section. Each tile is one solved grid cell.">
    <rect x={left} y={54} width={cell*m.nx} height={21} fill="#38415b"/>
    <rect x={left+9*cell} y={23} width={27*cell} height={30} fill="#aa93ef"/>
    <Text x={380} y={43} color="#14122a">Gate · {q.x.toFixed(2)} V</Text>
    <Text x={380} y={70} color="#efeafa" size={13}>Insulating oxide</Text>
    {!cap&&<><Text x={142} y={45} color={mint}>Source</Text><Text x={618} y={45} color={mint}>Drain</Text></>}
    {Array.from(m.n as Float64Array,(n,i)=>{
      const delta=n-m.p[i],t=Math.min(1,Math.log10(1+Math.abs(delta)/1e11)/8)
      return <rect key={i} x={left+cell*(i%m.nx)} y={top+cell*Math.floor(i/m.nx)} width={cell+.1} height={cell+.1} fill={delta>=0?mint:pink} opacity={t}><title>Electrons {n.toExponential(2)} · Holes {m.p[i].toExponential(2)} cm⁻³</title></rect>
    })}
    <rect x={left+22*cell} y={top} width={cell} height={cell} stroke="white" strokeWidth={2} fill="none"/>
    <Text x={70} y={86} align="end">0</Text><Text x={70} y={377} align="end">132 nm</Text>
    <Text x={380} y={409}>More holes</Text>
    <Text x={83} y={409} align="start" color={mint}>More electrons</Text>
    <Text x={677} y={409} align="end">Width · 264 nm</Text>
    <rect x={308} y={398} width="11" height="11" fill={pink}/>
  </Frame>
}
export function Devices(p:VisualProps){
  const {id,q,data}=p
  if(['gate','channel'].includes(id))return <Section {...p}/>
  if(id==='balance'){
    const X=(v:number)=>75+642*v/.8,Y=(v:number)=>207-.035*v,k=60+Math.round((q.x-.01)*50)
    return <Frame label="Opposing electron current densities">
      <Axes x={X} y={Y} levels={[-4000,-2000,0,2000,4000]} ticks={[0,.2,.4,.6,.8]} xt="Distance into the n side (µm)" yt="Electron current density (A/cm²)"/>
      <Text x={568} y={31} color={mint}>Diffusion</Text>{!!q.y&&<Text x={682} y={31} color={gold}>Drift</Text>}
      {[data.diffN,...q.y?[data.driftN]:[]].map((row,i)=><g key={i}>
        <path d={path(40,j=>[X(.01+j*.02),Y(row[60+j])])} stroke={i?gold:mint} strokeWidth="3" fill="none"/>
        <circle cx={X(q.x)} cy={Y(row[k])} r="5" fill={i?gold:mint}/>
      </g>)}
      <path d={'M'+X(q.x)+' 54V360'} stroke="#fff" strokeDasharray="3 4"/>
    </Frame>
  }
  if(id==='volts'){
    const X=(v:number)=>75+6.42*v,Y=(v:number)=>210-147*v
    return <Frame label="Potential or potential energy across planar contacts">
      <Axes x={X} y={Y} ticks={[0,25,50,75,100]} levels={[-1,-.5,0,.5,1]} xt="Position (nm)" yt={q.y?'Electron potential energy (eV)':'Electric potential (V)'}/>
      <path d={'M75 210L717 '+Y(q.y?field(q.x).energy:q.x)} stroke={q.y?mint:gold} strokeWidth={4}/>
      {!!q.x&&<><path d="M530 173H270l11-8m-11 8 11 8" stroke={gold} strokeWidth="2"/>
        <Text x={397} y={159} color={gold}>Field</Text></>}
      {!!q.y&&<><path d="M270 245H530l-11-8m11 8-11 8" stroke={mint} strokeWidth="2"/>
        <Text x={397} y={270} color={mint}>Force on an electron</Text></>}
    </Frame>
  }
  if(id==='resist'){
    const X=(n:number)=>75+64.2*n,Y=(n:number)=>360-10*n
    return <Frame label="Ballistic and scattering resistance against wire length">
      <Axes x={X} y={Y} levels={[0,10,20,30]} ticks={[0,2,4,6,8,10]} xt="Length (nm)" yt="Resistance (kΩ)"/>
      {[data.ballisticR_kOhm,...q.y?[data.diffusiveR_kOhm]:[]].map((vs,k)=><g key={k}>
        <path d={path(vs.length,i=>[X(data.lengthsNm[i]),Y(vs[i])])} stroke={k?gold:mint} strokeWidth={2} fill="none"/>
        {Array.from(vs as Float64Array,(v,i)=><circle key={i} cx={X(data.lengthsNm[i])} cy={Y(v)} r={i===q.x?7:4} fill={k?gold:mint} stroke={i===q.x?'#fff':'none'}/>)}
      </g>)}
    </Frame>
  }
  if(id==='logic'){
    const out=data.vout[Math.round(q.x*50)],X=(x:number)=>75+x*350,Y=(v:number)=>360-165*v
    return <Frame label="CMOS input and output voltages">
      {!q.y?<Bars y={160} max={1.8} format={n=>n.toFixed(2)} suffix=" V" rows={[['Input · both gates',q.x,blue],['Output · shared contact',out,mint]]}/>:<>
        <Axes x={X} y={Y} levels={[0,.45,.9,1.35,1.8]} ticks={[0,.45,.9,1.35,1.8]} xt="Input voltage (V)" yt="Output voltage (V)"/>
        <path d={path(data.vin.length,i=>[X(data.vin[i]),Y(data.vout[i])])} stroke={mint} strokeWidth={3} fill="none"/>
        <path d={'M'+X(q.x)+' 360V'+Y(out)+'H75'} stroke={blue} strokeDasharray="6 5" fill="none"/>
        <circle cx={X(q.x)} cy={Y(out)} r={7} fill={blue} stroke="white"/>
      </>}
    </Frame>
  }
  const charge=id==='junction'&&!!q.y,bias=id==='bias'
  const X=(v:number)=>396+267.5*v,Y=(v:number)=>charge?205-140*v:bias?220-163*v:360-290*v
  const rows=bias?[data.phi]:charge?[data.rhoCcm3]:[data.n,data.p]
  const probe=Math.round(60+q.x*50)
  return <Frame label="Junction cross-section with shared position axis">
    <Axes x={X} y={Y} levels={charge?[-1,-.5,0,.5,1]:bias?[-.5,0,.5,1]:[0,.25,.5,.75,1]} ticks={[-1.2,-.6,0,.6,1.2]} xt="Position across the junction (µm)" yt={bias?'Potential (V)':charge?'Net charge (10¹⁶ e/cm³)':'Mobile carriers (10¹⁶/cm³)'}/>
    <Text x={530} y={31} color={pink}>p on left</Text><Text x={657} y={31} color={mint}>n on right</Text>
    {rows.map((row,i)=>{
      const val=(k:number)=>row[k]/(bias?1:charge?1.602176634e-3:1e16)
      const line=path(row.length,k=>[X(data.xUm[k]),Y(val(k))]),color=bias||charge?gold:i?pink:mint
      return <g key={i}>
        <path d={line+'L717 '+Y(0)+'H75Z'} fill={color} opacity=".1"/>
        <path d={line} stroke={color} strokeWidth={3} fill="none"/>
        {!bias&&<circle cx={X(q.x)} cy={Y(val(probe))} r={6} fill={color} stroke="white"/>}
      </g>
    })}
    {!bias&&<path d={'M'+X(q.x)+' 54V360'} stroke="#fff" strokeDasharray="4 5"/>}
  </Frame>
}
