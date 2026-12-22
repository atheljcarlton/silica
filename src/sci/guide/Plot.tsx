import React,{useId,useMemo,useEffect,useRef} from 'react'
import {area,bins,density,hits,interference,pct,transmission,type Setting} from './meter'

export const mint='#61e6d0',pink='#ff91a9',gold='#ffca7f',blue='#a799ff',faint='#8c96ae'
export const seq=(n:number)=>Array.from({length:n},(_,i)=>i)
export const path=(n:number,f:(i:number)=>number[])=>seq(n).map(i=>(i?'L':'M')+f(i).map(v=>v.toFixed(3)).join(' ')).join(' ')
export type VisualProps={id:string,q:Setting,data:any,set:(patch:Partial<Setting>)=>void,stage:number,view?:number}
export function Frame({children,label}:{children:React.ReactNode,label:string}){
  return <svg className="gFigure" viewBox="0 0 760 430" role="img" aria-label={label}>{children}</svg>
}
export function Text({x,y,children,color=faint,align='middle',size=14}:{x:number,y:number,children:React.ReactNode,color?:string,align?:'middle'|'start'|'end',size?:number}){
  return <text x={x} y={y} fontSize={size} textAnchor={align} fill={color}>{children}</text>
}
export function Axes({x,y,ticks,levels,xt,yt,format=(n:number)=>String(+n.toFixed(3))}:{
  x:(n:number)=>number,y:(n:number)=>number,ticks:number[],levels:number[],xt:string,yt:string,format?:(n:number)=>string}){
  return <>
    <Text x={75} y={31} align="start">{yt}</Text>
    {levels.map(v=><g key={v}><path d={'M75 '+y(v)+'H717'} stroke={v===0?'#444a61':'#24293b'}/><Text x={62} y={y(v)+5} align="end">{format(v)}</Text></g>)}
    {ticks.map(v=><g key={v}><path d={'M'+x(v)+' 54V360'} stroke="#24293b"/><Text x={x(v)} y={383}>{+v.toFixed(2)}</Text></g>)}
    <Text x={397} y={415}>{xt}</Text>
  </>
}
export function Bars({rows,max=1,suffix='',format=pct,y=130}:{rows:[string,number,string][],max?:number,suffix?:string,format?:(v:number)=>string,y?:number}){
  return <>{rows.map(([name,v,c],i)=><g key={name} transform={'translate(74 '+(y+i*94)+')'}>
    <Text x={0} y={-15} align="start" size={16} color={c}>{name}</Text>
    <Text x={611} y={-15} align="end" size={16} color="#eeeefa">{format(v)+suffix}</Text>
    <rect width={612} height={20} rx={3} fill="#22263a"/><rect width={612*Math.max(0,v/max)} height={20} rx={3} fill={c}/>
  </g>)}</>
}
const px=(x:number)=>44+28*x
const py=(y:number)=>352-21*y
const ticks=seq(9).map(i=>3*i)
function Detector({q,set,groups,view}:{view?:number,q:Setting,set:VisualProps['set'],groups:boolean}){
  const n=groups||q.y?2048:384,center=px(q.x),glow=useId().replaceAll(':','')
  const dots=useMemo(()=>hits.slice(0,n).map(([x,y],i)=><circle key={i} cx={px(x)} cy={py(y)} r={n>1000?1.55:2.3}/>),[n])
  function move(e:React.PointerEvent<SVGRectElement>){
    const r=e.currentTarget.getBoundingClientRect()
    set({x:Math.round(10*Math.max(1.5,Math.min(22.5,24*(e.clientX-r.left)/r.width)))/10})
  }
  return <Frame label="Detector positions in nanometers">
    <defs>
      <filter id={glow} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4.2"/></filter>
      <clipPath id={glow+'clip'}><rect x={44} y={58} width={672} height={294}/></clipPath>
      <g id={glow+'dots'}>{dots}</g>
    </defs>
    <rect x={44} y={58} width={672} height={294} fill="#090e19" stroke="#373f54"/>
    {view!==0&&<>{seq(25).map(i=><g key={i}><path d={'M'+px(i)+' 58V352'} stroke={i%3?'#131b2b':'#222e41'}/><path d={'M'+px(i)+' 352v'+(i%3?5:10)} stroke="#5c6a84"/></g>)}
    {seq(15).map(i=><path key={i} d={'M44 '+py(i)+'H716'} stroke={i%2?'#131b2b':'#222e41'}/>)}
    {ticks.map(i=><Text key={i} x={px(i)} y={382}>{i}</Text>)}
    {[0,7,14].map(i=><Text key={i} x={31} y={py(i)+4} align="end" size={12}>{i}</Text>)}
    <Text x={44} y={31} align="start">y (nm)</Text>
    <Text x={380} y={417}>Horizontal position (nm)</Text></>}
    <g clipPath={'url(#'+glow+'clip)'}>
      <use href={'#'+glow+'dots'} fill="#1de6dd" filter={'url(#'+glow+')'}/>
      <use href={'#'+glow+'dots'} fill="#8bfff2" opacity={.96}/>
    </g>
    {(view==null||view>=2||groups)&&(groups?ticks.map(i=><path key={i} d={'M'+px(i)+' 58V352'} stroke={blue} strokeDasharray="5 6"/>):<>
      <rect x={center-42} y={58} width={84} height={294} fill={blue} fillOpacity=".15"/>
      <path d={'M'+(center-42)+' 352V58h84v294'} fill="none" stroke={blue} strokeWidth="1.7"/>
      <g transform={'translate('+center+' 33)'}>
        <path d="M-42 18v-6h84v6" fill="none" stroke={blue}/>
        <Text x={0} y={2} color="#c4baff">3 nm</Text>
        <rect x={-24} y={164} width={48} height={28} rx={14} fill="#312957" stroke={blue}/>
        <path d="M-7 173l-5 5 5 5m14 0 5-5-5-5M0 171v14" fill="none" stroke="#eee9ff" strokeWidth="1.6"/>
      </g>
      <rect x={44} y={58} width={672} height={294} fill="transparent" style={{cursor:'ew-resize',touchAction:'none'}} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);move(e)}} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))move(e)}}/>
    </>)}
  </Frame>
}
// A chart transition only. Identical detection records move into their assigned bins.
// No trajectory or physical time is implied by this display operation.
function Regroup({width}:{width:number}){
  const canvas=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    if(matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.classList.contains('noMotion'))return
    const ctx=canvas.current!.getContext('2d')!
    function layout(size:number){
      const count=new Array(size?24/size:0).fill(0)
      return hits.map(([v,h])=>{
        if(!size)return [px(v),py(h)]
        const i=Math.floor(v/size),rank=count[i]++
        return [75+642*v/24,360-.3*(rank+.5)]
      })
    }
    const from=layout(width===3?0:3),to=layout(width)
    const t0=performance.now()
    let handle=0
    function paint(t:number){
      const p=Math.min(1,(t-t0)/900),f=p*p*(3-2*p)
      ctx.clearRect(0,0,760,430)
      if(p>=1)return
      ctx.fillStyle=mint
      ctx.globalAlpha=Math.min(.88,(1-p)*5)
      for(let i=0;i<to.length;i++){
        const [a,b]=from[i],[c,d]=to[i]
        ctx.fillRect(a+(c-a)*f-1.1,b+(d-b)*f-1.1,2.2,2.2)
      }
      handle=requestAnimationFrame(paint)
    }
    handle=requestAnimationFrame(paint)
    return ()=>cancelAnimationFrame(handle)
  },[width])
  return <foreignObject width={760} height={430}><canvas ref={canvas} width={760} height={430}/></foreignObject>
}
export function Detections({id,q,set,view}:VisualProps){
  if(id==='detect'||(id==='count'&&!q.x))return <Detector q={q} set={set} groups={id==='count'} view={view}/>
  const prob=id==='area',width=prob?1:q.x,counts=bins(width)
  const x=(v:number)=>75+642*v/24,y=(v:number)=>360-300*v/(prob?.2:1000)
  const left=12-q.x/2,right=12+q.x/2
  return <Frame label={prob?'Horizontal probability density':'Histogram of detection counts'}>
    <Axes x={x} y={y} ticks={ticks} levels={prob?[0,.05,.1,.15,.2]:[0,250,500,750,1000]} xt="Horizontal position (nm)" yt={prob?'Probability per nm':'Hits in each bin'}/>
    {!prob&&<Regroup width={width}/>}
    <g key={width} className={prob?undefined:"gStacked"}>{counts.map((k,i)=>{
      const top=y(prob?k/hits.length:k)
      return <g key={i}><rect x={x(i*width)+1.5} y={top} width={642/counts.length-3} height={360-top} rx={2} fill={mint} opacity={prob?.4:.86}/>
        {!prob&&k>0&&<Text x={x((i+.5)*width)} y={top-9} color={mint} size={width===1?12:15}>{k}</Text>}
      </g>
    })}
    </g>
    {prob&&!!q.y&&<>
      <path d={path(101,i=>[x(left+q.x*i/100),y(density(left+q.x*i/100))])+'L'+x(right)+' 360H'+x(left)+'Z'} fill={blue} fillOpacity=".47"/>
      <path d={path(241,i=>[x(i/10),y(density(i/10))])} stroke="#c4b4ff" fill="none" strokeWidth={3}/>
      <Text x={x(12)} y={223} color="white" size={22}>{pct(area(q.x))}</Text>
    </>}
  </Frame>
}
export function Waves({id,q:{x,y}}:VisualProps){
  if(id==='amplitude'){
    const size=x*204
    return <Frame label="Arrow length and its squared probability">
      <circle cx={185} cy={195} r={115} stroke="#48506b" strokeDasharray="4 4" fill="none"/>
      <path d="M62 195h248 M185 72v246" stroke="#31364c"/>
      <g transform={'rotate('+(-y)+' 185 195)'}>
        <path d={'M185 195h'+x*115} stroke={blue} strokeWidth="5"/>
        {x>0&&<path d={'M'+(185+115*x)+' 195l-13-8v16Z'} fill={blue}/>}
      </g>
      <circle cx="185" cy="195" r="5" fill="#fff"/>
      <Text x={185} y={43} color={blue}>Length · {x.toFixed(2)}</Text>
      <Text x={185} y={356}>Angle · {y}°</Text>
      <rect x={444} y={93} width={204} height={204} fill="#1c2336" stroke={faint}/>
      <rect x={444} y={297-size} width={size} height={size} fill={mint} fillOpacity=".65" stroke={mint}/>
      <path d="M546 93v204 M444 195h204" stroke="#ffffff66" strokeDasharray="4 6"/>
      <Text x={546} y={43} color={mint}>Chance at A</Text>
      <Text x={546} y={356} color={mint}>{x.toFixed(2)} × {x.toFixed(2)} = {pct(x*x)}</Text>
    </Frame>
  }
  if(id==='phase'){
    const a=x*Math.PI/180,dx=110*Math.cos(a),dy=-110*Math.sin(a),p=interference(x)
    return <Frame label="Complex amplitude addition and two detector probabilities">
      <circle cx={380} cy={142} r={110} stroke="#404966" strokeDasharray="4 6" fill="none"/>
      <path d="M270 142h110" stroke={mint} strokeWidth={5} strokeLinecap="round"/>
      <path d={'M380 142l'+dx+' '+dy} stroke={blue} strokeWidth={5} strokeLinecap="round" strokeDasharray="9 5"/>
      <path d={'M270 142l'+(110+dx)+' '+dy} stroke={gold} strokeWidth={2.2}/>
      {[[270,142,mint],[380,142,mint],[380+dx,142+dy,blue]].map(([cx,cy,c],i)=><circle key={i} cx={cx} cy={cy} r={6} fill={String(c)}/>)}
      <path d="M380 142l-14-9v18z" fill={mint}/>
      <path d="M490 142l-14-9v18z" transform={'rotate('+(-x)+' 380 142)'} fill={blue}/>
      <Text x={85} y={100} color={mint} align="start">First path</Text>
      <Text x={85} y={137} color={blue} align="start">Second path</Text>
      <Text x={85} y={174} color={gold} align="start">Sum at A</Text>
      <Text x={609} y={146} size={23} color="#efeafa">{x}°</Text>
      <Bars rows={[['Detector A',p,gold],['Detector B',1-p,faint]]} y={275}/>
    </Frame>
  }
  if(id==='wave'){
    const curve=(sin:boolean)=>path(481,i=>[65+i*1.3125,142-74*(sin?Math.sin:Math.cos)(i*x*Math.PI/240)])
    return <Frame label="Two wave components and their squared sum">
      <path d="M65 142H695" stroke="#45506a"/>
      <Text x={65} y={29} align="start" color={blue}>Real component</Text>
      {!!y&&<Text x={695} y={29} align="end" color={pink}>Imaginary component</Text>}
      <path d={curve(false)} stroke={blue} fill="none" strokeWidth={3}/>
      {!!y&&<path d={curve(true)} stroke={pink} strokeDasharray="6 4" strokeWidth={2} fill="none"/>}
      <path d={'M65 64V49h'+630/x+'v15'} stroke={gold} fill="none"/>
      <Text x={65+315/x} y={42} color={gold}>{24/x} nm</Text>
      {[0,12,24].map(k=><Text key={k} x={65+k*630/24} y={246}>{k} nm</Text>)}
      {!!y&&<><Text x={65} y={310} align="start" color={mint}>Probability density · 1/24 per nm</Text>
        <path d="M65 341H695V392H65Z" fill={mint} opacity=".2"/><path d="M65 341H695" stroke={mint} strokeWidth={3}/></>}
    </Frame>
  }
  const T=transmission(x,y),sx=(n:number)=>75+n*64.2,sy=(n:number)=>230-n*285
  return <Frame label="Barrier energy and fractions of incoming probability current">
    <Text x={75} y={33} align="start">Energy (eV)</Text>
    {[0,.2,.4,.6].map(e=><g key={e}><Text x={55} y={sy(e)+5} align="end">{e}</Text><path d={'M75 '+sy(e)+'H717'} stroke="#293146"/></g>)}
    <path d={'M75 230H'+sx(5-y/2)+'V'+sy(x)+'H'+sx(5+y/2)+'V230H717'} stroke={gold} strokeWidth={2} fill={gold} fillOpacity=".13"/>
    <path d={'M75 '+sy(.2)+'H717'} stroke={mint} strokeWidth={2} strokeDasharray="6 6"/>
    <Text x={84} y={sy(.2)-10} color={mint} align="start">Incoming</Text>
    <Text x={396} y={sy(x)-12} color={gold}>{y} nm</Text>
    <Text x={396} y={263}>Position along the wire (0–10 nm)</Text>
    <Bars rows={[['Reflected',1-T,blue],['Transmitted',T,mint]]} y={311}/>
  </Frame>
}
