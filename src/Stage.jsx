import {estimate} from './process'
import React,{useState,useLayoutEffect,useRef,useMemo,useEffect} from 'react'
import {MousePointer2,Hand,Waypoints,Eraser,Plus,Minus,Scan,Box,Orbit,RotateCcw,Undo2,Redo2,ChevronDown,Maximize,Minimize,Rotate3D,Focus,Cpu,Unplug,ArrowUpRight,Move3D,RotateCw} from 'lucide-react'
import {circuit,simulate,simulateHdl,connect,cut,unwiredBoardFor} from './board'
import {chips,pinList,requiredPartTypes} from './hardware'
import {defaultView,projection,background,overlay,tracePoints,pinProject,level} from './render'
import {microscope} from './die'
import {placement,metalTop,routePath,covers,rc} from './interconnect'
import {Layers,Slice,Activity,Pause,Play,PlusCircle,Eye,EyeOff,ArrowDownToLine,ChevronUp,StepForward} from 'lucide-react'
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
export const IconButton=({title,children,active=false,...props})=><button type="button" title={title} aria-label={title} className={'iconbtn'+(active?' active':'')} {...props}>{children}</button>
const tools=[['select','Select','S',MousePointer2],['pan','Pan','H',Hand],['wire','Wire','W',Waypoints],['erase','Erase','E',Eraser]]
function chipIcon(p){return <span className={'tinychip '+(p?'violet':'mint')}><i/><i/><i/></span>}
const direction=t=>t.kind==='input'?'Input':t.kind==='output'?'Output':t.kind==='power'?'Supply':({G:'Gate',S:'Source',D:'Drain'})[t.label]||t.label
const fmtBus=(v,w=1)=>{
  if(v==='Z'||v==='X'||v==null)return String(v??'Z')
  if(w<=1)return String(v&1)
  const mask=w>=16?0xffff:((1<<w)-1)
  const n=(v>>>0)&mask
  const digits=Math.ceil(w/4)
  return '0x'+n.toString(16).toUpperCase().padStart(digits,'0')
}
export function Stage({l,b,done={},update,undo,redo,canUndo,canRedo,reset,settings,notify,open,showDialog,floor=false,drill,readOnly=false,signal,playback}){
  const el=useRef(),canvas=useRef(),drag=useRef(),camera=useRef(),anim=useRef()
  const [size,setSize]=useState([800,600]),[view,setView]=useState({...defaultView,...(floor?{tilt:1.48,rot:0,zoom:1.05}:readOnly?{zoom:.86}:{})})
  const [inputs,input]=useState({}),[seqState,setSeqState]=useState({}),[busEdit,setBusEdit]=useState(null),[hover,setHover]=useState(''),[chosen,choose]=useState(''),[tool,setTool]=useState('select'),[pointer,point]=useState(),[moving,move]=useState(),[menu,setMenu]=useState(false),[focus,setFocus]=useState(''),[partInfo,inspect]=useState(''),[expanded,expand]=useState(false)
  const [pop,setPop]=useState(null),[layers,showLayers]=useState(false)
  const [layer,setLayer]=useState(2),[bends,setBends]=useState([]),[hide,setHide]=useState({oxide:true}),[spread,setSpread]=useState(0),[cutName,setCut]=useState('Full')
  const [flow,setFlow]=useState(Boolean(readOnly&&signal)),[speed,setSpeed]=useState(.5),[measure,setMeasure]=useState(null)
  const scene=useRef(),gpu=useRef(),bg=useRef(),phase=useRef(0),paint=useRef(),phases=useRef(null)
  const board=useMemo(()=>moving?{...b,parts:b.parts.map(p=>moving.id===p.id?{...p,...moving}:p)}:b,[b,moving])
  const c=useMemo(()=>circuit(l,board),[board,l])
  const pr=projection(...size,c,view)
  const cut=cutName==='Full'?Infinity:(c.devices.find(p=>p.type===cutName)?.z??Infinity)
  const showFlow=playback?.playing??flow,rate=playback?.speed??speed
  const toggleFlow=()=>playback?playback.toggle():setFlow(!flow)
  const chooseLayer=v=>{setLayer(v);setBends([]);setHide({...hide,[v]:false})}
  const sim=useMemo(()=>b.wires?simulate(l,board,signal||inputs,c):null,[l,board,inputs,c,signal])
  const hdlSim=useMemo(()=>!b.wires?simulateHdl(l,board,signal||inputs,seqState):null,[l,board,inputs,signal,seqState])
  const {allIssues,faultPins}=useMemo(()=>{
    if(!c.mos)return {allIssues:[],faultPins:new Set()}
    const list=[...(c.issues||[])]
    const fp=new Set(c.faultPins||[])
    if(sim&&c.devices.length>0){
      if(sim.short&&!list.some(s=>s.includes('Short'))){
        list.push('Rail conflict (X) — conducting path joins VDD and GND')
        fp.add('out');fp.add('VDD');fp.add('GND')
      }
      if(sim.out==='Z'&&!list.some(s=>s.includes('Floating output'))){
        list.push('Hi-Z floating output (Z) on OUT for current input')
        fp.add('out')
      }
      for(const p of c.devices){
        const gid=p.id+'.G'
        if(sim.read(gid)==='Z'&&!list.some(s=>s.includes(gid))){
          list.push('Floating gate (Z) on '+p.type+' U'+p.index+' ('+gid+')')
          fp.add(gid)
        }
      }
    }
    return {allIssues:[...new Set(list)],faultPins:fp}
  },[c,sim])
  const selected=c.pins[chosen],over=c.pins[hover],activePart=c.devices.find(p=>p.id===partInfo)
  const placing=tool!=='via'&&!tools.some(([t])=>t===tool)
  const available=l.type==='latch'?['Nand']:Object.keys(chips).filter(t=>t!=='Inverter'&&!chips[t].physical&&t!==l.id&&t!=='Computer')
  const neededTypes=useMemo(()=>requiredPartTypes(l),[l])
  const isChipBuilt=t=>t==='ARegister'||t==='DRegister'?!!done.Register:t==='ROM32K'||t==='Screen'||t==='Keyboard'?true:!!done[t]
  const toWorld=([x,y],h=0)=>pr.back(x,y,h)
  const snapped=([x,z],t,id)=>{
    if(c.mos)return placement(c,t,x,z,id)
    const def=chips[t],inC=Object.keys(def?.ins||{}).length,outC=Object.keys(def?.outs||{}).length
    const myH=Math.max(1.5,.37*Math.max(inC,outC)+.23)
    x=clamp(Math.round(x*4)/4,-c.w/2+2,c.w/2-2)
    z=clamp(Math.round(z*4)/4,-c.d/2+Math.max(1.53,myH/2+.4),c.d/2-Math.max(1.53,myH/2+.4))
    return {x,z,id,type:t,valid:!c.devices.some(p=>p.id!==id&&Math.abs(x-p.x)<3.65&&Math.abs(z-p.z)<(myH+(p.h||1.5))/2+.32)}
  }
  const ghost=placing&&pointer&&!menu?snapped(toWorld(pointer),tool):null
  const end=pointer&&toWorld(pointer,metalTop(layer,spread))
  const preview=selected&&pointer?c.mos?routePath(selected,over||{x:end[0],z:end[1]},{layer,bends}):over?tracePoints(selected,over):[[selected.x,selected.z],toWorld(pointer)]:null
  function animate(target){
    cancelAnimationFrame(camera.current)
    const start=performance.now(),from=view
    function frame(now){
      const t=settings.motion===false?1:Math.min(1,(now-start)/230)
      setView(Object.fromEntries(Object.keys(from).map(k=>[k,from[k]+((target[k]??from[k])-from[k])*(1-(1-t)**3)])))
      if(t<1)camera.current=requestAnimationFrame(frame)
    }
    camera.current=requestAnimationFrame(frame)
  }
  function zoom(factor,pt=[size[0]/2,size[1]/2],smooth=true){
    const z=clamp(view.zoom*factor,.45,6)
    const target={...view,zoom:z,dx:view.dx+(pt[0]-pr.cx)*(1-z/view.zoom),dz:view.dz+(pt[1]-pr.cy)*(1-z/view.zoom)}
    if(smooth)animate(target);else {cancelAnimationFrame(camera.current);setView(target)}
  }
  useLayoutEffect(()=>{
    const dom=el.current
    const res=new ResizeObserver(()=>setSize([dom.clientWidth,dom.clientHeight]))
    res.observe(dom)
    return ()=>{res.disconnect();cancelAnimationFrame(camera.current);cancelAnimationFrame(anim.current)}
  },[])
  useLayoutEffect(()=>{
    try{scene.current=microscope(gpu.current)}catch(e){console.warn('WebGL unavailable. Using projected solids.',e.message)}
    let last=0
    const frame=t=>{
      const args=paint.current
      if(args?.st.flow){
        phase.current+=Math.min(60,t-last)*.0015*args.rate
        overlay(args.ctx,args.ratio,args.pr,args.c,args.st,phase.current)
      }
      last=t
      phases.current=requestAnimationFrame(frame)
    }
    phases.current=requestAnimationFrame(frame)
    return ()=>{scene.current?.dispose();cancelAnimationFrame(phases.current)}
  },[])
  useLayoutEffect(()=>{
    const ratio=Math.min(window.devicePixelRatio||1,2)
    const width=Math.round(size[0]*ratio),height=Math.round(size[1]*ratio)
    for(const dom of [bg.current,canvas.current])if(dom.width!==width||dom.height!==height){dom.width=width;dom.height=height}
    if(!width||!height)return
    const st={sim,hdlSim,faultPins,selected:chosen||partInfo,hover,labels:settings.labels,ghost,preview,focus,inputs,spread,hide,cut,pop,layer,flow:showFlow,signal}
    const ctx=canvas.current.getContext('2d')
    const last=paint.current
    if(!last||last.c!==c||last.view!==view||last.pr.width!==pr.width||last.pr.height!==pr.height||last.grid!==settings.grid||!scene.current||last.st.cut!==cut||last.st.spread!==spread||last.st.hide!==hide||last.st.sim!==sim||last.st.hdlSim!==hdlSim||last.st.focus!==focus||last.st.pop!==pop||last.st.selected!==st.selected){
      background(bg.current.getContext('2d'),ratio,pr,c,settings.grid,!scene.current,st)
      scene.current?.draw(pr,c,st,ratio)
    }
    paint.current={ctx,ratio,pr,c,st,rate,view,grid:settings.grid}
    overlay(ctx,ratio,pr,c,st,phase.current)
  })
  function mode(t){setTool(t);choose('');setMenu(false);inspect('');setFocus('');point(null);setBends([]);setMeasure(null)}
  function drop(obj){
    if(!obj?.valid)return notify(c.mos?'Place PMOS in the upper well and NMOS below. Leave space between active areas.':'Choose a clear space on the board.')
    if(b.parts.length>=80)return notify('This board can hold up to 80 parts.')
    const id='u'+Date.now(),type=obj.type
    const p={id,type,x:obj.x,z:obj.z}
    if(!c.mos)p.pins=pinList(type).map(pin=>({pin,net:''}))
    update({...b,raw:undefined,parts:[...b.parts,p]})
    mode('select')
    if(settings.motion){
      const start=performance.now()
      function step(now){
        const q=Math.min(1,(now-start)/260)
        setPop(q===1?null:{id,lift:1.8*(1-q)**3})
        if(q<1)anim.current=requestAnimationFrame(step)
      }
      anim.current=requestAnimationFrame(step)
    }
  }
  function pinClick(t){
    if(readOnly)return
    if(tool==='erase'){
      if(b.wires||t.part)update(cut(b,t))
      else notify('Erase the connection at the component pin.')
      return
    }
    inspect('')
    if(selected){
      try{update(connect(l,b,selected,t,{layer,bends}))}catch(e){notify(e.message)}
      choose('');setFocus('');setBends([])
    }else{choose(t.id);setFocus(c.mos?t.id:t.net);setTool('wire')}
  }
  function erase(id){
    update({...b,raw:undefined,parts:b.parts.filter(p=>p.id!==id),...(b.wires?{wires:b.wires.filter(pair=>pair.every(p=>!p.startsWith(id+'.')))}:{})})
    inspect('');choose('')
  }
  function target(pt){
    const [x,z]=toWorld(pt,.125),{scale:s}=pr
    let pin=null,min=Infinity
    for(const t of Object.values(c.pins)){
      if(t.z>cut||t.kind==='tap'||hide[t.layer])continue
      const [px,py]=pinProject(t,c,pr,spread)
      const dist=Math.hypot(pt[0]-px,pt[1]-py)
      if(dist<min&&dist<Math.max(t.part&&!c.mos?7:14,s*(t.part?.24:.3))){min=dist;pin=t}
    }
    if(pin)return pin.id
    if(c.mos){
      if(tool==='erase'||tool==='via')for(const [i,t] of c.vias.entries()){
        if(t.fixed)continue
        const [a,b]=pr.at(t.x,t.z,(metalTop(1,spread)+metalTop(2,spread))/2)
        if(Math.hypot(a-pt[0],b-pt[1])<11)return 'via:'+i
      }
      for(const seg of c.segments.slice().reverse()){
        if(hide[seg.layer]||seg.kind!=='route')continue
        const [u,v]=toWorld(pt,metalTop(seg.layer,spread))
        if(v<=cut&&covers(seg,u,v,.042))return 'wire:'+seg.wire
      }
    }
    const [xx,zz]=toWorld(pt,c.mos?.06:.235)
    const dev=c.devices.findLast(p=>Math.abs(xx-p.x)<p.width/2+.09&&Math.abs(zz-p.z)<p.h/2+.13)
    if(dev)return dev.id
    if(!c.mos&&(tool==='erase'||tool==='select'))for(const [i,w] of c.wires.entries()){
      const ps=tracePoints(w.from,w.to)
      if(ps.slice(1).some(([a,b],j)=>{
        const [X,Z]=ps[j]
        return Math.hypot(x-clamp(x,Math.min(a,X),Math.max(a,X)),z-clamp(z,Math.min(b,Z),Math.max(b,Z)))<Math.max(.1,6/s)
      }))return 'wire:'+i
    }
    return ''
  }
  function pos(e){const r=canvas.current.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
  function down(e){
    if(e.button>2)return
    e.currentTarget.setPointerCapture(e.pointerId)
    cancelAnimationFrame(camera.current)
    const pt=pos(e),id=target(pt),dev=c.devices.find(p=>p.id===id)
    const action=e.button===1||tool==='pan'||e.shiftKey?'pan':e.button===2||e.altKey?'orbit':placing?'place':dev&&tool==='select'&&!readOnly?'move':c.pins[id]?'pin':'orbit'
    drag.current={pt,id,view,action,dev,button:e.button}
    setMenu(false);point(pt)
  }
  function motion(e){
    const pt=pos(e),g=drag.current
    if(g&&g.pt){
      const x=pt[0]-g.pt[0],z=pt[1]-g.pt[1]
      if(Math.hypot(x,z)<4&&!g.moved)return
      g.moved=true
      if(g.action==='orbit'){setView({...g.view,rot:g.view.rot+x*.008,tilt:clamp(g.view.tilt+z*.007,.43,PI2)});setHover('');return}
      if(g.action==='pan'){setView({...g.view,dx:g.view.dx+x,dz:g.view.dz+z});return}
      if(g.action==='move'){
        const [ox,oz]=toWorld(g.pt),[px,pz]=toWorld(pt)
        move(snapped([g.dev.x+px-ox,g.dev.z+pz-oz],g.dev.type,g.id));return
      }
      if(g.action==='pin'&&!selected&&tool!=='erase'&&!readOnly){choose(g.id);setTool('wire')}
    }
    setHover(target(pt))
    if(selected||placing||g)point(pt)
  }
  function up(e){
    const g=drag.current;drag.current=null
    if(!g)return
    if(g.button!==0){if(!g.moved&&g.button===2)mode('select');return}
    if(moving){
      if(moving.valid)update(board)
      else notify(c.mos?'Leave space between devices.':'Leave space between components.')
      move(null);return
    }
    const pt=pos(e),id=target(pt)
    if(g.moved&&g.action!=='place'&&g.action!=='pin')return
    if(g.action==='place'){drop(snapped(toWorld(pt),tool));return}
    if(tool==='pan')return
    if(readOnly){
      if(id.startsWith('wire:')){
        const w=c.wires[Number(id.split(':')[1])]
        const r=c.mos?rc(w.layer,w.length,w.vias.length):null
        setFocus(c.mos?'route'+w.i:w.net)
        if(r)setMeasure('M'+w.layer+'  ·  '+w.length.toFixed(2)+' µm  ·  '+r.resistance.toFixed(2)+' Ω  ·  '+(r.capacitance*1000).toFixed(1)+' aF')
      }else{setFocus('');setMeasure(null)}
      return
    }
    if(tool==='via'||id.startsWith('via:')){
      const v=c.vias[Number(id.split(':')[1])]
      if(v?.custom!=null)return update({...b,vias:b.vias.filter((_,i)=>i!==v.custom)})
      const p=c.pins[id],pin=v?.pin||p?.id
      if(pin){
        const off=b.wires.some(([a,z,t])=>(a===pin||z===pin)&&t?.omit?.includes(pin))
        const wires=b.wires.map(([a,z,t={}])=>[a,z,(a===pin||z===pin)?{...t,omit:off?(t.omit||[]).filter(n=>n!==pin):[...(t.omit||[]),pin]}:t])
        return update({...b,wires})
      }
      const [x,z]=toWorld(pt,metalTop(2,spread))
      if([1,2].every(k=>c.segments.some(s=>s.layer===k&&covers(s,x,z))))return update({...b,vias:[...b.vias||[],{x,z}]})
      return notify('Click an M1 / M2 crossing or a terminal with a via.')
    }
    if(c.pins[id]){pinClick(c.pins[id]);return}
    if(c.mos&&selected&&tool==='wire'){
      const [x,z]=toWorld(pt,metalTop(layer,spread))
      setBends([...bends,[Math.round(x*8)/8,Math.round(z*8)/8]])
      return
    }
    if(id.startsWith('wire:')){
      const w=c.wires[Number(id.split(':')[1])]
      if(tool==='erase'){
        if(c.mos)update({...b,wires:b.wires.filter((_,i)=>i!==w.i)})
        else update(cut(b,w.to.part?w.to:w.from))
      }else if(!chosen){
        const r=c.mos?rc(w.layer,w.length,w.vias.length):null
        setFocus(c.mos?'route'+w.i:w.net)
        if(r)setMeasure('M'+w.layer+'  ·  '+w.length.toFixed(2)+' µm  ·  '+r.resistance.toFixed(2)+' Ω  ·  '+(r.capacitance*1000).toFixed(1)+' aF')
        else notify('Net · '+w.net+(signal?' = '+(signal[w.net]??'—'):''))
      }
    }else if(id&&tool==='erase')erase(id)
    else if(id){inspect(id);choose('')}
    else{choose('');inspect('');setFocus('');setMeasure(null)}
  }
  const PI2=Math.PI/2
  useEffect(()=>{
    const dom=canvas.current
    const wheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0015),pos(e),false)}
    const key=e=>{
      if(readOnly)return
      if(document.querySelector('.scrim')||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return
      if(e.metaKey||e.ctrlKey){
        const k=e.key.toLowerCase()
        if(k==='z'){e.preventDefault();e.shiftKey?redo():undo()}
        else if(k==='y'){e.preventDefault();redo()}
        return
      }
      const ku=e.key.toUpperCase()
      if(c.mos&&e.key==='1'){e.preventDefault();chooseLayer(1);return}
      if(c.mos&&e.key==='2'){e.preventDefault();chooseLayer(2);return}
      if(ku==='V'){
        if(c.mos)mode('via')
        else mode('select')
        return
      }
      if(e.key===' '||e.code==='Space'){e.preventDefault();toggleFlow();return}
      if(e.key==='Backspace'){
        if(c.mos&&selected&&bends.length>0){e.preventDefault();setBends(bends.slice(0,-1));return}
        if(activePart){e.preventDefault();erase(partInfo);return}
      }
      const found=tools.find(t=>t[2]===ku)
      if(found)mode(found[0])
      if(e.key==='Escape'){mode('select');setBusEdit(null);expand(false)}
      if(e.key.toLowerCase()==='f')animate(defaultView)
      if(e.key==='Delete'&&activePart)erase(partInfo)
      if(e.key==='+'||e.key==='=')zoom(1.2)
      if(e.key==='-')zoom(.82)
    }
    dom.addEventListener('wheel',wheel,{passive:false});window.addEventListener('keydown',key)
    return ()=>{dom.removeEventListener('wheel',wheel);window.removeEventListener('keydown',key)}
  })
  const [sizing,setSizing]=useState(l.id==='Sizing')
  const m=c.mos&&estimate(b,c)
  function resizeDevice(type,value){
    update({...b,parts:b.parts.map(p=>p.type===type?{...p,widthUm:Number(value)}:p)})
  }
  const tags=Object.values(c.pins).filter(t=>!t.part&&t.kind!=='tap'&&t.z<=cut&&!hide[t.layer])
  const pinAt=t=>pinProject(t,c,pr,spread)
  const imbalance=m?Math.abs(m.rise/m.fall-1)*100:0
  return <div className={'stageWrap'+(expanded?' expanded':'')+(readOnly?' readOnly':'')}>
    <div ref={el} className="scene">
      <canvas ref={bg}/><canvas ref={gpu}/>
      <canvas aria-label={l.title+' interactive 3D circuit board'} ref={canvas} style={{cursor:tool==='pan'?'grab':placing||selected?'crosshair':hover?'pointer':'grab'}}
        onContextMenu={e=>e.preventDefault()} onPointerDown={down} onPointerMove={motion} onPointerUp={up}
        onPointerLeave={()=>{setHover('');point(null)}} onPointerCancel={()=>{drag.current=null;move(null)}} onDoubleClick={e=>{const t=c.devices.find(p=>p.id===target(pos(e)));if(t&&drill&&chips[t.type]?.title)drill(t.type,t.id)}}/>
      {tags.map(t=>{
        const [x,z]=pinAt(t)
        const side=t.side
        const along=Math.abs(side)===1
        const dir=along?Math.sign(side*pr.a):Math.sign(-side*pr.b)
        const v=along?Math.sign(side*pr.b):Math.sign(side*pr.a)
        const X=x+(along?dir*(c.mos?Math.min(60,size[0]*.115):40):0),Y=z+(along?0:v*39)
        const co=t.id==='GND'?'blue':t.id==='VDD'?'red':t.kind==='output'?'green':'purple'
        const width=t.width||1
        const value=t.kind==='input'?((signal||inputs)[t.id]??0):c.mos?sim?.out:(signal?.[t.id]??hdlSim?.outs?.[t.id]??'Z')
        const valCls=value==='X'?'valX':value==='Z'?'valZ':(typeof value==='number'&&value!==0)?'val1':'val0'
        const isBus=width>1
        return <div key={t.id} style={{left:X,top:Y}} className={'pinTag '+co+(chosen===t.id?' chosen':'')+(!c.mos?' small':'')}>
          <button onClick={()=>pinClick(t)} title={'Wire '+t.label+(isBus?`[${width}]`:'')} className="pinLabel">{t.kind==='power'&&<i/>}{t.label.toUpperCase()}{isBus&&!c.mos?`[${width}]`:''}</button>
          {t.kind!=='power'&&<button
            title={t.kind==='input'?(isBus?`Set ${t.label}[${width}] bus value`:`Toggle ${t.label.toUpperCase()} (0/1)`):`Live ${t.label} output`}
            className={'pinBit '+valCls+(isBus?' busBit':'')}
            onClick={()=>{
              if(t.kind==='input'&&!signal){
                if(isBus){
                  setBusEdit({id:t.id,label:t.label,width,text:fmtBus(value,width)})
                }else{
                  input({...inputs,[t.id]:1-(Number(value)&1)})
                  if(!c.mos&&!flow)setFlow(true)
                }
              }else pinClick(t)
            }}
          >{fmtBus(value,width)}</button>}
        </div>
      })}
      {busEdit&&!signal&&<div className="busPopover glass" style={{left:'50%',top:86}}>
        <div className="busPopHead"><strong>{busEdit.label}[{busEdit.width}]</strong><button type="button" onClick={()=>setBusEdit(null)}>×</button></div>
        <div className="busPopRow">
          <input
            autoFocus
            type="text"
            aria-label={'Value for '+busEdit.label}
            value={busEdit.text}
            onChange={e=>setBusEdit({...busEdit,text:e.target.value})}
            onKeyDown={e=>{
              if(e.key==='Enter'){
                const raw=busEdit.text.trim()
                const parsed=/^0x/i.test(raw)?parseInt(raw,16):Number(raw)
                const mask=busEdit.width>=16?0xffff:((1<<busEdit.width)-1)
                if(Number.isFinite(parsed)){
                  input({...inputs,[busEdit.id]:(parsed|0)&mask})
                  if(!flow)setFlow(true)
                }
                setBusEdit(null)
              }else if(e.key==='Escape')setBusEdit(null)
            }}
          />
          <button type="button" className="miniToolBtn" onClick={()=>{
            const raw=busEdit.text.trim()
            const parsed=/^0x/i.test(raw)?parseInt(raw,16):Number(raw)
            const mask=busEdit.width>=16?0xffff:((1<<busEdit.width)-1)
            if(Number.isFinite(parsed)){
              input({...inputs,[busEdit.id]:(parsed|0)&mask})
              if(!flow)setFlow(true)
            }
            setBusEdit(null)
          }}>Set</button>
        </div>
        <div className="busPopPresets">
          {[0,1,42,0x5555,0xffff].map(v=>{
            const mask=busEdit.width>=16?0xffff:((1<<busEdit.width)-1)
            const mv=v&mask
            return <button type="button" key={v} onClick={()=>{input({...inputs,[busEdit.id]:mv});if(!flow)setFlow(true);setBusEdit(null)}}>{fmtBus(mv,busEdit.width)}</button>
          })}
        </div>
      </div>}
      {over&&over.part&&!moving&&!placing&&<div className="pinTip" style={{left:pinAt(over)[0],top:pinAt(over)[1]-25}}>
        {over.number?'U'+over.number+' · ':''}{direction(over)}{!c.mos&&over.width>1?`[${over.width}]`:''}{!c.mos?` (${over.side<0?'in':'out'})`:''}{over.net?' → '+over.net+(signal?' = '+fmtBus(signal[over.net],over.width):hdlSim?' = '+fmtBus(hdlSim.readNet(over.net),over.width):''):''}{c.mos?' · '+sim.read(over.id):''}</div>}
    </div>
    {!readOnly&&<div className="editTools glass">
      <IconButton title="Undo (Ctrl Z)" onClick={undo} disabled={!canUndo}><Undo2/></IconButton>
      <IconButton title="Redo (Ctrl Shift Z)" disabled={!canRedo} onClick={redo}><Redo2/></IconButton>
      <i/>
      {!l.physical&&<button type="button" className="miniToolBtn" title="Place the required sub-components (unwired) so you can wire every connection from start" onClick={()=>{update(unwiredBoardFor(l));notify('Placed unwired parts — wire the board from start!')}}>Place parts</button>}
      {!l.physical&&b.parts.length>0&&<button type="button" className="miniToolBtn" title="Clear board to place every part manually from scratch" onClick={()=>{update(c.mos?{parts:[],wires:[]}:{parts:[]});notify('Board cleared — place parts from your library.')}}>Clear</button>}
      <IconButton title="Reset board" onClick={reset}><RotateCcw/></IconButton>
    </div>}
    <div className="cameraTools">
      <div className="glass"><IconButton title="Zoom in (+)" onClick={()=>zoom(1.23)}><Plus/></IconButton><button className="pct" title="Reset zoom" onClick={()=>zoom(1/view.zoom)}>{Math.round(view.zoom*100)}%</button><IconButton title="Zoom out (-)" onClick={()=>zoom(.81)}><Minus/></IconButton><i/><IconButton title="Fit board (F)" onClick={()=>animate(defaultView)}><Scan/></IconButton></div>
      <div className="glass"><IconButton title="Toggle top view" active={view.tilt>1.54} onClick={()=>animate(view.tilt>1.54?defaultView:{...defaultView,rot:0,tilt:PI2})}><Box/></IconButton><IconButton title={expanded?'Exit full view':'Full view'} onClick={()=>expand(!expanded)}>{expanded?<Minimize/>:<Maximize/>}</IconButton></div>
    </div>
    <div className="processPanel">
      {sizing&&c.simple&&!readOnly&&<div className="layerMenu glass sizing">
        <div className="eyebrow">Device sizing</div>
        {['PMOS','NMOS'].map((t,i)=><label key={t}>{t} · {(i?m.wn:m.wp).toFixed(2)} µm<input aria-label={t+' width'} type="range" min={i?1:1.4} max={i?1.8:2.65} step=".05" value={i?m.wn:m.wp} onChange={e=>resizeDevice(t,e.target.value)}/></label>)}
        <label>Load · {m.load} fF<input aria-label="Output load" type="range" min="1" max="40" value={m.load} onChange={e=>update({...b,load:+e.target.value})}/></label>
        <small className={imbalance<=5?'good':''}>Rise {m.rise.toFixed(1)} ps · Fall {m.fall.toFixed(1)} ps (Δ {imbalance.toFixed(1)}%)</small>
        <small>Estimated RC delay</small>
      </div>}
      {layers&&c.mos&&<div className="layerMenu glass">
        <div className="eyebrow">Process stack</div>
        {[[2,'Metal 2'],['vias','Via 1'],[1,'Metal 1'],['contacts','Contacts'],['oxide','Dielectric'],['gate','Gate & oxide'],['active','Diffusion']].map(([k,t])=><button key={k} onClick={()=>setHide({...hide,[k]:!hide[k]})}>{hide[k]?<EyeOff/>:<Eye/>}{t}</button>)}
        <label>Separate layers<input aria-label="Separate layers" type="range" value={spread} min="0" max="1.05" step=".035" onChange={e=>setSpread(+e.target.value)}/></label>
        <label>Section<select aria-label="Section" value={cutName} onChange={e=>{setCut(e.target.value);animate(e.target.value==='Full'?defaultView:{...defaultView,tilt:.43,rot:.12})}}>{['Full','PMOS','NMOS'].map(t=><option key={t}>{t}</option>)}</select></label>
      </div>}
      <div className="glass stackBar">
        {c.mos&&<IconButton active={layers} title="Process layers and section" onClick={()=>{showLayers(!layers);setSizing(false)}}><Layers/></IconButton>}
        {c.simple&&!readOnly&&<IconButton active={sizing} title="Device sizing" onClick={()=>{setSizing(!sizing);showLayers(false)}}><Move3D/></IconButton>}
        {!c.mos&&!readOnly&&!signal&&(l.ch>=4||l.type==='latch')&&hdlSim&&<IconButton title="Clock pulse (↑) — latch sequential state" onClick={()=>{setSeqState(hdlSim.stepClock());if(!flow)setFlow(true)}}><StepForward/></IconButton>}
        <IconButton active={showFlow} title={showFlow?'Pause signals (Space)':'Play signals (Space)'} onClick={toggleFlow}>{showFlow?<Pause/>:<Activity/>}</IconButton>
        <select title="Signal playback speed" aria-label="Signal playback speed" value={rate} onChange={e=>playback?playback.setSpeed(+e.target.value):setSpeed(+e.target.value)}>{[.05,.1,.25,.5,1,2].map(n=><option value={n} key={n}>{n}×</option>)}</select>
      </div>
    </div>
    {!readOnly&&<div className="dockWrap">
      {c.mos&&<div className="metalBar glass">{[1,2].map(n=><button title={`Route on metal ${n} (${n})`} key={n} onClick={()=>chooseLayer(n)} className={layer===n?'active':''}><i/>M{n}</button>)}<button title="Add or remove a via (V)" className={tool==='via'?'active':''} onClick={()=>mode('via')}><ArrowDownToLine/>Via</button></div>}
      {c.mos&&allIssues.length>0&&<div className="warning drcList">{allIssues.map((msg,idx)=><div key={idx}>{msg}</div>)}</div>}
      {measure&&!selected&&<div className="floatingHelp">{measure}</div>}
      {(selected||placing||tool==='erase'||tool==='pan')&&!menu&&<div className="floatingHelp">{selected?(c.mos&&bends.length?'Choose a terminal, click to bend, or Backspace to undo bend':'Choose a terminal or click to bend'):placing?'Click the board to place '+tool:tool==='pan'?'Drag to pan':'Click a part or wire to remove it'} <kbd onClick={()=>mode('select')}>Esc</kbd></div>}
      {activePart&&<div className="inspector glass"><strong>{activePart.type}</strong><span>{isDevice(activePart)?activePart.type==='PMOS'?'Conducts when G = 0':'Conducts when G = 1':'U'+activePart.index}</span>
        {chips[activePart.type]?.title&&<button onClick={()=>drill(activePart.type,activePart.id)}>Open chip <ArrowUpRight size={14}/></button>}
        <button onClick={()=>erase(activePart.id)}>Remove</button><button onClick={()=>inspect('')}>×</button></div>}
      {menu&&<div className="partsMenu glass">
        {neededTypes.length>0&&<>
          <div className="partsHead">Used in {l.title}</div>
          {neededTypes.filter(t=>available.includes(t)).map(type=><button key={'req-'+type} className="reqPart" onClick={()=>mode(type)}>{type}{isChipBuilt(type)&&<em>✓</em>}</button>)}
          <div className="partsHead">All components</div>
        </>}
        {available.map(type=><button key={type} onClick={()=>mode(type)}>{type}{isChipBuilt(type)&&<em>✓</em>}</button>)}
      </div>}
      <div className="dock glass">
        {tools.slice(0,3).map(([name,title,key,I])=><IconButton title={title+' ('+(name==='select'&&!c.mos?'S / V':key)+')'} key={name} active={tool===name} onClick={()=>mode(name)}><I fill={name==='select'?'currentColor':'none'}/></IconButton>)}
        <i/>
        {c.mos?['PMOS','NMOS'].map(t=><button key={t} className={'addChip '+(tool===t?'active':'')} title={'Place '+t} onClick={()=>mode(t)}>{chipIcon(t==='PMOS')}{t}</button>):
        <button className="addChip" onClick={()=>setMenu(!menu)}><Plus size={18}/>{placing?tool:'Add part'}<ChevronDown size={14}/></button>}
        <i/>
        <IconButton title="Erase (E)" active={tool==='erase'} onClick={()=>mode('erase')}><Eraser/></IconButton>
      </div>
    </div>}
    {expanded&&<div className="expandedTitle">{l.title}</div>}
  </div>
}
const isDevice=p=>p.type==='PMOS'||p.type==='NMOS'
