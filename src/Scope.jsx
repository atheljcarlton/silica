import React,{useState,useMemo,useRef,useEffect} from 'react'
import {initialState,inventory,buildFabric} from './fabric'
import {chips} from './hardware'
import {Play,Pause,ChevronRight,Cpu,SkipForward,RotateCcw,Upload,ArrowRight,Activity,FileDown} from 'lucide-react'
import {IconButton} from './Stage'
export function useScope(boards,path,enabled){
  const state=useRef(initialState())
  const [frame,redraw]=useState(0),[playing,play]=useState(false),[speed,setSpeed]=useState(.5),[generation,setGen]=useState(0)
  const model=useMemo(()=>{
    if(!enabled)return null
    try{return buildFabric(boards,path,state.current)}
    catch(e){return {error:e.message}}
  },[path,boards,enabled,generation])
  const summary=useMemo(()=>enabled?inventory(boards):{},[boards,enabled])
  const data=useMemo(()=>!model?{}:model.error?{problems:[model.error],signals:{}}:model.read(),[model,frame])
  function tick(){
    if(!model?.tick)return
    model.tick();redraw(n=>n+1)
  }
  function reset(program=state.current.program){
    state.current=initialState(program)
    play(false);setGen(n=>n+1)
  }
  useEffect(()=>{
    if(!enabled){play(false);return}
    if(!playing||!model?.tick)return
    const timer=setInterval(tick,350/speed)
    return ()=>clearInterval(timer)
  },[model,playing,speed,enabled])
  useEffect(()=>{
    if(!enabled)return
    const key=e=>{
      if(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA')return
      const eventVal=e.key.length===1?e.key.toUpperCase().charCodeAt(0):({Enter:128,ArrowLeft:130,ArrowUp:131,ArrowRight:132,ArrowDown:133})[e.key]||0
      for(const [k,mem] of state.current.memory)if(mem.length===1)mem[0]=e.type==='keyup'?0:eventVal
    }
    window.addEventListener('keydown',key);window.addEventListener('keyup',key)
    return ()=>{window.removeEventListener('keydown',key);window.removeEventListener('keyup',key)}
  },[enabled])
  return {...data,...summary,playing,speed,setSpeed,tick,toggle:()=>play(!playing),reset}
}
export function Scope({path,l,b,drill,scope,boards,open,switchMode,lesson,notify,exportStack}){
  const [probe,choose]=useState(''),[trace,setTrace]=useState([])
  const current=probe in scope.signals?probe:Object.keys(scope.signals).find(k=>k==='pc'||k==='out')||Object.keys(scope.signals)[0]
  useEffect(()=>{setTrace([])},[current,l])
  useEffect(()=>{setTrace(t=>[...t.slice(-22),scope.signals[current]||0])},[scope.cycles,current,l])
  const load=async e=>{
    try{
      const file=e.target.files[0]
      if(!file)return
      const src=await file.text()
      const words=await (await import('./engine')).assemble(src)
      if(words.length>32768)throw Error('ROM holds 32,768 words.')
      scope.reset(words);notify('Loaded '+file.name+' into ROM')
    }catch(e){notify(e.message)}
    finally{e.target.value=''}
  }
  const device=l.type==='device'
  return <aside className="lesson glass tree">
    <div className="eyebrow">Global floorplan <button title="Export hardware" onClick={exportStack}><FileDown/></button></div>
    <h1>{l.id}</h1>
    <div className="treeMeta">{(scope.cells?.[l.id]||0).toLocaleString('en-US')} MOSFETs · {boards[l.id]?'Custom':'Reference'}</div>
    <div className="trail">{path.map(({name,instance},i)=><button key={i} onClick={()=>drill(null,i)}>{i>0&&<ChevronRight/>}{name}{i>0?' · '+(Number(instance.slice(1))+1):''}</button>)}</div>
    <div className="scopePanel">
      <div className="scopeControls">
        <IconButton title={scope.playing?'Pause clock':'Run clock'} active={scope.playing} onClick={scope.toggle}>{scope.playing?<Pause/>:<Play/>}</IconButton>
        <IconButton title="Step one cycle" onClick={scope.tick}><SkipForward/></IconButton>
        <IconButton title="Reset clock and memory" onClick={()=>scope.reset()}><RotateCcw/></IconButton>
        <label title="Load .asm or .hack into ROM"><Upload/><input hidden type="file" accept=".hack,.asm,.txt" onChange={load}/></label>
        <code>t = {scope.cycles||0}</code>
      </div>
      {scope.problems?.length>0?<p className="bad">{scope.problems[0]}</p>:<>
        <div className="probe"><select aria-label="Signal probe" value={current||''} onChange={e=>choose(e.target.value)}>{Object.keys(scope.signals).map(k=><option key={k}>{k}</option>)}</select><code>{scope.signals[current]??'—'}</code></div>
        <svg viewBox="0 0 240 44" className="wave" preserveAspectRatio="none">{[6,22,38].map(y=><path key={y} d={'M0 '+y+'h240'} stroke="#323544" strokeWidth="1"/>)}
          <path stroke="#70eac9" fill="none" d={trace.map((n,i)=>(i?'V':'M0 ')+(n?6:38)+'h'+(i===trace.length-1?240-i*10:10)).join(' ')}/></svg>
      </>}
    </div>
    <div className="eyebrow">Instances<span>{b.parts.length}</span></div>
    <div className="treeList">{b.parts.map((p,i)=><button disabled={!chips[p.type]?.title} key={p.id} onClick={()=>drill(p.type,p.id)}><Cpu/> {p.type}<small>U{i+1}</small>{chips[p.type]?.title&&<ChevronRight/>}</button>)}</div>
    {!device&&<button className="primary" onClick={()=>open(l.id)}>Open lesson <ArrowRight/></button>}
    <button className="secondary" onClick={()=>switchMode('Circuit')}>Return to {lesson.title}</button>
    <p className="fine">The default ROM increments RAM[0] and the first screen word. Probe a net and step the clock. Repeated cells share a layout. State belongs to each instance. Memory and I/O use word arrays outside the expanded branch.</p>
  </aside>
}
