import React,{useCallback,useState,useEffect,useRef} from 'react'
import {ArrowRight,ArrowLeft,FlaskConical,ChevronRight,ChevronDown,Check,RotateCcw,BookOpen,Atom,Waves,Layers3,ScanLine,Microchip,Zap,PanelLeft,Eye,EyeOff,Download,X,Maximize2} from 'lucide-react'
import type {MysteryLabTarget} from '../physics/mysteries'
import {course,units,type Lesson} from './course'
import {pointer,tour} from './pointers'
import {initial,type Reading,type Setting} from './meter'
import {useBench} from './useBench'
import {Detections,Waves as WaveFigure, type VisualProps} from './Plot'
import {Matter} from './Matter'
import {Devices} from './Devices'
import {Controls} from './Controls'
import {Introduction} from './Language'
import {DeepLab} from './DeepLab'
import './guide.css'
const KEY='silica.guide.1'
type Book={current:string,records:Record<string,{settings:Setting[],notes:string[]}>}
function restore():Book{
  try{
    const b=JSON.parse(localStorage.getItem(KEY)||'null')
    if(b?.records&&course.some(l=>l.id===b.current))return b
  }catch{}
  return {current:course[0].id,records:{}}
}
const num=(i:number)=>String(i+1).padStart(2,'0')
const icons=[ScanLine,Waves,Layers3,Atom,Zap,Microchip]
type Props={explore:(id:MysteryLabTarget,lesson?:string)=>void,onOpenChip?:(id:string)=>void,onOpenFullDie?:()=>void,onDownload:(n:string,s:string)=>void}
const titles:Record<string,string>={
  spectrum:'Phosphorus · available states',amplitude:'Two detector outcomes',outer:'Neutral atom · electron count',balance:'Electron current · n side',detect:'Electron detector',count:'Detection positions',area:'Measured distribution',phase:'Two paths',wave:'Amplitude along a wire',barrier:'Energy barrier',bond:'Orbital slice',split:'Orbital & energy',bands:'Silicon crystal',states:'Available energies',swap:'Silicon · periodic cell',hole:'Electron deficit',heat:'Phosphorus in silicon',volts:'Two contacts',resist:'One conducting mode',junction:'Junction at equilibrium',bias:'Junction under bias',gate:'Silicon cross-section',channel:'Silicon cross-section',logic:'Complementary transistors'
}
function Pin({pin}:{pin:[number,number,string]}){
  const [x,y,title]=pin,w=title.length*7.55+32
  const end=x>389?x-64:x+64,cy=y<208?y+82:y-82
  const left=Math.min(749-w,Math.max(11,x>389?end-w:end))
  return <svg viewBox="0 0 760 430" className="gPin" aria-hidden="true">
    <circle cx={x} cy={y} r={14} fill="#b7a0ff15" stroke="#d2c0ff" strokeWidth="1.7"/>
    <path d={'M'+x+' '+(y+(y<208?14:-14))+' L'+x+' '+(cy+(y<208?-25:25))+' Q'+x+' '+cy+' '+(x+(x>389?-20:20))+' '+cy+'H'+end} fill="none" stroke="#cfbaff" strokeWidth="1.6"/>
    <rect x={left} y={cy-17} width={w} height={34} rx={7} fill="#302550" stroke="#ac90ff"/>
    <text x={left+w/2} y={cy+5} fill="#f6f3ff" textAnchor="middle" fontSize={14} fontWeight="560">{title}</text>
  </svg>
}
function Experiment({lesson,record,next,details,completed,prev,first,go,missing,onDeep,onSyncSetting,...props}:Props&{
  lesson:Lesson,record:(v:Book['records'][string])=>void,next:()=>void,details:()=>void,completed:boolean,prev:()=>void,first:boolean,go:(id:string)=>void,missing?:Lesson,onDeep:(q:Setting)=>void,onSyncSetting:(q:Setting)=>void
}){
  const {id,unit}=lesson,initialTour=tour[id]
  const [view,look]=useState(0),[stage,step]=useState(0),[q,change]=useState(()=>initial(id))
  const [notes,note]=useState<string[]>([]),[history,log]=useState<Setting[]>([]),[choice,choose]=useState(-1)
  const [pins,show]=useState(true),[nonce,reset]=useState(0)
  const {data,result,error}=useBench(id,q)
  useEffect(()=>{onSyncSetting(q)},[q,onSyncSetting])
  const touring=view<initialTour.length,checked=stage===2,solved=choice===lesson.answer
  const met=result?.ok[stage],final=id==='logic',slot=Math.min(stage,1)
  const set=(patch:Partial<Setting>)=>{if(!touring&&!checked&&!(id==="detect"&&stage===1&&patch.x!=null))change(v=>({...v,...patch}))}
  const p:VisualProps={id,q,data,set,stage:slot,view:touring?view:undefined}
  const annotation=touring?initialTour[view][0]:data&&!checked?pointer(p):null
  const restart=()=>{look(0);step(0);change(initial(id));note([]);log([]);choose(-1);reset(v=>v+1);show(true)}
  function advance(){
    if(touring){look(i=>i+1);return}
    if(!result||!met||stage>1)return
    note([...notes,result.label+' · '+result.value+' · '+result.detail])
    log([...history,q]);step(stage+1)
  }
  function answer(i:number){
    choose(i)
    if(i===lesson.answer)record({settings:history,notes})
  }
  const inspect=useRef<HTMLDivElement>(null)
  useEffect(()=>{if(inspect.current)inspect.current.scrollTop=0},[stage,view])
  const Figure=unit===0?Detections:unit===1?WaveFigure:unit<=3?Matter:Devices
  return <div className="gExercise">
    <div className="gIntro">
      <div className="gOverline">Lesson {num(course.indexOf(lesson))}<i/> {units[unit]} {completed&&<span>✓ Completed</span>}</div>
      <h1>{lesson.title}</h1><Introduction id={id} text={lesson.intro}/>
      {missing&&<button className="gMiss" onClick={()=>go(missing.id)}>Builds on {missing.name} <ArrowRight/></button>}
    </div>
    <div className="gLab">
      <div className="gStage">
        <div className="gTools"><span className="gKey"/>{titles[id]}
          <div/><button onClick={()=>show(!pins)} aria-pressed={pins} title="Toggle figure pointers">{pins?<Eye/>:<EyeOff/>} Pointers</button>
          <button onClick={restart} title="Replay lesson" aria-label="Replay lesson"><RotateCcw/></button>
        </div>
        <div className="gPlot">
          {data?<><Figure key={nonce} {...p}/>{pins&&annotation&&<Pin pin={annotation}/>}</>:<div className="gLoading">{error||'Calculating…'}</div>}
        </div>
        <div className="gControls">
          {touring?<><span className="gKey violet"/> Follow the pointer <span className="gDash"/><small>View {view+1} of {initialTour.length}</small></>:checked?<><Check/> Both observations recorded</>:data?<Controls {...p}/>:error?<button className="gAction" onClick={()=>location.reload()}>Reload</button>:'Solving…'}
        </div>
      </div>
      <div className="gTeacher" ref={inspect}>
        <div className="gSteps">{['Look','Try','Compare','Explain'].map((s,i)=>{
          const current=touring?0:stage+1
          return <button key={s} className={i===current?'active':i<current||solved?'past':''} disabled={i>=current} onClick={()=>{if(!i){restart();return}change(history[i-1]||initial(id));note(notes.slice(0,i-1));log(history.slice(0,i-1));step(i-1);choose(-1)}}>{s}</button>
        })}</div>
        <div className="gTeachBody" aria-live="polite">
          {touring?<><div className="gTiny">Look closely · {view+1}/{initialTour.length}</div>
            <h2>{initialTour[view][0][2]}</h2>
            <p>{initialTour[view][1]}</p>
            {id==='detect'&&!view&&<div className="gKeyText"><span className="gKey"/> 384 simulated detections</div>}
          </>:!checked?<>
            <div className="gTiny">Experiment · {slot+1}/2</div><h3>{lesson.steps[slot]}</h3>
            <p>{lesson.clues[slot]}</p>
            {result&&<Meter reading={result} met={!!met}/>}
            {!!slot&&<div className="gLast">First reading<br/>{notes[0]}</div>}
          </>:<>
            <div className="gTiny">{solved?'Lesson complete':'Use your observations'}</div>
            <h3>{lesson.question}</h3>
            {lesson.choices.map((s,i)=><button key={s} onClick={()=>answer(i)} disabled={solved} className={'gChoice'+(choice===i?solved?' right':' wrong':'')}><b>{choice===i?solved?<Check/>:<X/>:i?'B':'A'}</b>{s}</button>)}
            {choice!==-1&&<p className={solved?'success':''}>{solved?lesson.insight:lesson.clues[1]+' Check the figure and try again.'}</p>}
            {solved&&final&&<button className="gAction" onClick={props.onOpenFullDie}>Explore the full die <Maximize2/></button>}
          </>}
        </div>
        <div className="gBottom">
          {touring&&view>0&&<button className="gBack" aria-label="Previous pointer" onClick={()=>look(view-1)}><ArrowLeft/></button>}
          {checked?solved?<button className="gMain" onClick={final?()=>props.onOpenChip?.('Inverter'):next}>{final?'Build an inverter':'Next lesson'} <ArrowRight/></button>:<button className="gSecondary" onClick={restart}><RotateCcw/> Repeat experiment</button>:
            <button className="gMain" disabled={!data||(!touring&&!met)} onClick={advance}>
              {touring?(view+1===initialTour.length?'Try it':'Next pointer'):stage===0?'Compare':'Check understanding'} <ArrowRight/></button>}
        </div>
      </div>
    </div>
    <div className="gFoot">
      <button onClick={prev} disabled={first}><ArrowLeft/> Previous</button>
      <button onClick={details}><BookOpen/> Model & sources</button>
      <button className="gDive" style={{marginLeft:'auto'}} onClick={()=>onDeep(q)}><Layers3/> Deep explorer</button>
      <button style={{marginLeft:0}} onClick={()=>props.explore(lesson.lab,id)}><FlaskConical/> Open full lab <ArrowRight/></button>
    </div>
  </div>
}
function Meter({reading,met}:{reading:Reading,met:boolean}){
  return <div className={'gMeter'+(met?' met':'')}><span>{reading.label}{met&&<Check/>}</span><strong>{reading.value}</strong><span>{reading.detail}</span></div>
}
export function Guide(props:Props){
  const [book,save]=useState(restore),[drawer,open]=useState(''),[collapsed,fold]=useState(()=>window.innerWidth<930)
  const current=course.find(l=>l.id===book.current)!,idx=course.indexOf(current)
  const [expand,expandUnit]=useState(current.unit)
  const [deepOpen,setDeepOpen]=useState(false)
  const [deepQ,setDeepQ]=useState<Setting>(()=>initial(current.id))
  const liveQ=useRef<Setting>(initial(current.id))
  const syncSetting=useCallback((next:Setting)=>{liveQ.current=next},[])
  const openDeep=useCallback((setting?:Setting)=>{setDeepQ(setting??liveQ.current);setDeepOpen(true)},[])
  const count=course.filter(l=>book.records[l.id]).length
  const nextMissing=course.find(l=>!book.records[l.id])
  function go(current:string){
    const lesson=course.find(l=>l.id===current)
    if(!lesson)return
    liveQ.current=initial(lesson.id);setDeepOpen(false)
    expandUnit(lesson.unit);open('');save(v=>({...v,current}))
    if(window.innerWidth<930)fold(true)
  }
  useEffect(()=>{
    const mobile=matchMedia('(max-width:929px)')
    const resize=()=>fold(mobile.matches)
    mobile.addEventListener('change',resize)
    return ()=>mobile.removeEventListener('change',resize)
  },[])
  const main=useRef<HTMLDivElement>(null)
  useEffect(()=>{try{localStorage.setItem(KEY,JSON.stringify(book))}catch{}},[book])
  useEffect(()=>{if(main.current)main.current.scrollTop=0},[idx])
  useEffect(()=>{
    const handler=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!deepOpen){open('');if(innerWidth<930)fold(true)}}
    window.addEventListener('keydown',handler)
    return ()=>window.removeEventListener('keydown',handler)
  },[deepOpen])
  return <div className={'gGuide'+(collapsed?' folded':'')}>
    <aside className="gRail">
      <div className="gRailHead"><button className="gHideRail" aria-label="Close lesson list" onClick={()=>fold(true)}><X/></button><h2>Semiconductor physics</h2>
        <div className="gTrack"><i style={{width:count/course.length*100+'%'}}/></div>
        <small>{count} of {course.length} lessons complete</small>
      </div>
      <div className="gUnits">{units.map((name,i)=>{
        const Icon=icons[i],group=course.filter(l=>l.unit===i),active=i===expand
        return <section key={name}><button onClick={()=>expandUnit(active?-1:i)} aria-expanded={active} className={'gUnit'+(active?' open':'')}><Icon/>{name}{active?<ChevronDown/>:<ChevronRight/>}</button>
          {active&&group.map(l=><button key={l.id} className={'gTopic'+(l===current?' current':'')+(book.records[l.id]?' complete':'')} onClick={()=>go(l.id)}><i>{book.records[l.id]?<Check/>:num(course.indexOf(l))}</i>{l.name}</button>)}</section>
      })}</div>
      {nextMissing&&nextMissing!==current&&<button className="gResume" onClick={()=>go(nextMissing.id)}>Continue in order <ArrowRight/></button>}
      <button className="gNotebook" onClick={()=>open('notes')}><BookOpen/> Lab notebook <span>{count}</span></button>
    </aside>
    <div className="gCenter">
      <div className="gNav"><button aria-label="Toggle lesson list" onClick={()=>fold(!collapsed)}><PanelLeft/></button><span>Guided course</span><ChevronRight/>{current.name}
        <div style={{marginLeft:'auto',display:'flex',alignItems:'center',gap:8}}>
          <button className="gDive" onClick={()=>openDeep()}><Layers3/> Deep explorer</button>
          <button className="gExplore" style={{marginLeft:0}} onClick={()=>props.explore(current.lab)}><FlaskConical/> Sandbox</button>
        </div>
      </div>
      <div className="gScroll" ref={main}>
        <Experiment {...props} key={current.id} lesson={current} details={()=>open('model')} first={idx===0} completed={!!book.records[current.id]}
          missing={course.find(l=>current.depends.includes(l.id)&&!book.records[l.id])} go={go}
          prev={()=>go(course[idx-1]?.id)} next={()=>go(course[idx+1]?.id)}
          onDeep={openDeep} onSyncSetting={syncSetting}
          record={r=>save(b=>({...b,records:{...b.records,[current.id]:r}}))}/>
      </div>
    </div>
    {deepOpen&&<DeepLab lesson={current} q={deepQ} close={()=>setDeepOpen(false)}/>}
    {drawer&&<div className="gShade" onClick={()=>open('')}><div className="gDrawer" role="dialog" aria-label={drawer==='model'?'Model and sources':'Lab notebook'} onClick={e=>e.stopPropagation()}>
      <button className="gClose" autoFocus aria-label="Close" onClick={()=>open('')}><X/></button>
      {drawer==='model'?<>
        <div className="gTiny">Method · Lesson {num(idx)}</div><h2>{current.name}</h2>
        <p>{current.method}</p>
        {current.depends.length>0&&<><h3>Builds on</h3>{current.depends.map(id=><button className="gReference" key={id} onClick={()=>go(id)}>{course.find(l=>l.id===id)?.name}<ChevronRight/></button>)}</>}
        <h3>Further reading</h3>
        {current.unit<2?<a href="https://openstax.org/books/university-physics-volume-3/pages/7-introduction" target="_blank" rel="noreferrer">OpenStax · Quantum mechanics ↗</a>:<>
          <a href="https://www.ioffe.ru/SVA/NSM/Semicond/Si/bandstr.html" target="_blank" rel="noreferrer">Ioffe · Silicon parameters ↗</a>
          {current.unit<4?<><a href="https://doi.org/10.1103/PhysRevB.69.115201" target="_blank" rel="noreferrer">Boykin et al. · Silicon tight binding ↗</a>
            <a href="/reference/validation.json" target="_blank" rel="noreferrer">Numerical comparison · Si, P, B ↗</a>
            <a href="/reference/sensitivity.json" target="_blank" rel="noreferrer">DFT basis and mesh checks ↗</a></>:<a href="https://sesame.readthedocs.io/en/latest/physics/discretization.html" target="_blank" rel="noreferrer">Drift–diffusion discretization ↗</a>}
        </>}
      </>:<>
        <div className="gTiny">Local observations</div><h2>Lab notebook</h2>
        {!count?<p>Finish an experiment and answer its question to save both readings here.</p>:<>
          <button className="gSecondary" onClick={()=>props.onDownload('silica-notebook.json',JSON.stringify(book,null,2))}><Download/> Save measurements</button>
          {course.filter(l=>book.records[l.id]).map(l=><section key={l.id}><button className="gReference" onClick={()=>go(l.id)}>{l.name}<ChevronRight/></button>
          {book.records[l.id].notes.map((n,i)=><small key={i}>{n}</small>)}<p>{l.insight}</p></section>)}</>}
      </>}
    </div></div>}
  </div>
}
