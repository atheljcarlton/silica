import React,{useState,useEffect,useRef,useMemo} from 'react'
import {createRoot} from 'react-dom/client'
import '@fontsource-variable/inter/index.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import {Check,ChevronRight,ChevronDown,ChevronLeft,ArrowRight,Keyboard,Lightbulb,Settings,BookOpen,Volume2,VolumeX,Map,Box,LayoutGrid,PanelsTopLeft,Microchip,CircuitBoard,Play,Route,BookMarked,Layers,Waypoints,Grid2x2,Code2,CloudCheck,HardDrive,Monitor,Command,Zap,GraduationCap,Target,Sparkles,X,CircleHelp,Flame,MousePointer2,FileCode,Download,Upload,Trophy,RotateCcw,PanelLeft,PanelLeftClose,PanelLeftOpen,Maximize,Home,Compass,SquareTerminal,BookOpenText,ArrowUpRight,GitFork,Cpu,Copy,Eye,Move3D,Activity,Database,SquareCheckBig,PanelTop,Scan,FolderOpen,CheckCircle2,Info,Atom,Save,Trash2} from 'lucide-react'
import {boardFor,objectives,checkMos,checkLatch,circuit,codeFor,fromCode} from './board'
import {semiSteps,semiCheck} from './semiconductors'
import {chips,hardware} from './hardware'
import {chapters,byId,lessons,fmt,lookup,names} from './course'
import {loadWorkspace,saveWorkspace,listCheckpoints,createCheckpoint,deleteCheckpoint,serializeProject,parseProject,extractProjectExtras,applyProjectExtras} from './saveManager'
import {IconButton,Stage} from './Stage'
import {SemiStage} from './SemiStage'
import {Scope,useScope} from './Scope'
import {FullDiePanel,FullDieCanvas,useFullDie} from './FullDieStage'
import {ScienceLab} from './sci/ui/ScienceLab'
import {Lab} from './Lab'
import './style.css'
const defaults={id:'Silicon',done:{},boards:{},settings:{grid:true,labels:true,sound:false,motion:true}}
const getSave=()=>loadWorkspace(defaults)
function landingPage(data){
  if(location.hash==='#guide')return 'Quantum Lab'
  if(location.hash==='#workspace')return 'Workspace'
  try{
    const last=localStorage.getItem('silica.start')
    if(last==='Workspace'||last==='Quantum Lab')return last
  }catch{}
  return data.id==='Silicon'&&!Object.keys(data.done).length&&!Object.keys(data.boards).length?'Quantum Lab':'Workspace'
}
const HW_TOTAL=hardware.length
let audio
function chime(pass=true){
  try{
    audio??=new AudioContext()
    for(const [i,f] of (pass?[523,659,784,1047]:[311,247]).entries()){
      const tone=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+i*.079
      tone.type='sine';tone.frequency.value=f;tone.connect(g);g.connect(audio.destination)
      g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.06,t+.01);g.gain.exponentialRampToValueAtTime(.0001,t+.35);tone.start(t);tone.stop(t+.4)
    }
  }catch{}
}
function Header({page,setPage,xp,chipsBuilt,savedTime,settings,changeSetting,dialog}){
  return <header>
    <button className="brand" onClick={()=>setPage('Workspace')}><img src="./mark.svg" alt=""/>Silica</button>
    <nav>{[[PanelsTopLeft,'Workspace'],[Atom,'Quantum Lab'],[Route,'Course map'],[BookOpen,'Library']].map(([I,name])=><button key={name} className={page===name?'selected':''} onClick={()=>setPage(name)}><I/>{name}</button>)}</nav>
    <div className="headActions">
      <button className="saveBtn" title="Save work & manage checkpoints (Ctrl+S)" onClick={()=>dialog('saves')}><Save size={14}/>Save <em>{chipsBuilt}/{HW_TOTAL}</em></button>
      <button className="xp" onClick={()=>dialog('progress')}><Zap fill="currentColor"/>{xp.toLocaleString()} XP</button><i/>
      <IconButton title={settings.sound?'Mute sounds':'Enable sounds'} onClick={()=>changeSetting('sound')}>{settings.sound?<Volume2/>:<VolumeX/>}</IconButton>
      <IconButton title="Settings" onClick={()=>dialog('settings')}><Settings/></IconButton>
      <button className="avatar" title="Your progress" onClick={()=>dialog('progress')} aria-label="Your progress"><svg viewBox="0 0 30 30"><path fill="#302057" d="M6 8h3v3h12V8h3v3h-1v3h3v9h-3v-3h-2v3H9v-3H7v3H4v-9h3v-3H6z"/><path fill="#ddcffc" d="M9 14h3v4H9zm9 0h3v4h-3z"/><path fill="#302057" d="M7 23h4v2H7zm12 0h4v2h-4z"/></svg></button>
    </div>
  </header>
}
function Guide({l,b,done,show,dialog,test,running,showHint,setHint,open,mode,setMode}){
  const items=chapters[l.ch].items,idx=lookup(l)
  const steps=l.type==='semi'?semiSteps(l,b).map(s=>[s.title,s.done]):l.tasks?l.tasks.map((t,i)=>[t,done||!!b.code?.includes(l.checks?.[i]||'%%%%')]):objectives(l,b)
  const first=steps.findIndex(s=>!s[1])
  return <aside className="lesson glass">
    <button className="chapterLink" onClick={()=>dialog('chapter')}><span>Chapter {fmt(l.ch)}</span><em>/</em>{names[l.ch]}<ChevronDown/></button>
    <div className="segments" aria-label="Chapter progress">{items.map((t,i)=><button key={t.id} aria-label={t.title} title={t.title} onClick={()=>open(t.id)} className={(i===idx?'now':'')+(show[t.id]?' complete':'')}/>)}</div>
    <div className="lessonMeta">Lesson {fmt(idx+1)} <span>of {fmt(items.length)}</span>{done&&<span className="done"><Check/> Passed</span>}</div>
    <h1>{l.title}</h1>
    <p>{l.goal}</p>
    <button onClick={()=>dialog('learn')} className="learn"><BookOpenText/>Lesson notes<ChevronRight/></button>
    <div className="divider"/>
    <div className="eyebrow">Objectives <span>{steps.filter(t=>t[1]).length}/{steps.length}</span></div>
    <ul>{steps.map(([step,checked],i)=><li key={step} className={checked?'checked':i===first?'next':''}><span className="circle">{checked?<Check strokeWidth={3}/>:i===first?<i/>:null}</span>{step}</li>)}</ul>
    <button className={'hintBtn'+(showHint?' on':'')} onClick={()=>setHint(!showHint)}><Lightbulb/>{showHint?'Hide hint':'Get a hint'}<ChevronDown/></button>
    {showHint&&<div className="hint">{l.hint||l.lesson.split('\n')[0]}{l.type==='hdl'&&<> Use the HDL tab to set bus slices or constants.</>}<button onClick={()=>dialog('solution')}>View solution <ArrowUpRight/></button></div>}
    <button className="primary run" disabled={running} onClick={test}><Play fill="currentColor"/>{running?'Testing…':'Run tests'}<kbd>Ctrl ↵</kbd></button>
    {done&&<button className="more" onClick={()=>open(lessons[lessons.indexOf(l)+1]?.id)}>Next lesson <ArrowRight size={16}/></button>}
  </aside>
}
function Course({library,progress,open,current,inspect}){
  const [chapter,select]=useState(current.ch),[query,change]=useState('')
  const list=library?lessons.filter(t=>(t.title+' '+t.id+' '+names[t.ch]).toLowerCase().includes(query.toLowerCase())):chapters[chapter].items
  return <section className="page">
    <div className="content">
      <div className="kicker">{library?'Field guide':'Your learning path'}</div>
      <div className="pageTitle"><h1>{library?'Library':'Course map'}</h1>{library?<input type="search" placeholder="Search chips and lessons" value={query} onChange={e=>change(e.target.value)}/>:<span>{Object.keys(progress).length} / {lessons.length} lessons complete</span>}</div>
      {!library?<div className="courseLayout"><div className="chapterList glass">{chapters.map(({name,items},i)=><button className={chapter===i?'current':''} key={name} onClick={()=>select(i)}><b>{fmt(i)}</b>{name}<small>{items.filter(t=>progress[t.id]).length}/{items.length}</small></button>)}</div>
      <div className="lessonList"><h2>{names[chapter]}</h2>{list.map((t,i)=><button key={t.id} onClick={()=>open(t.id)} className={'lessonRow glass '+(current===t?'here':'')}><span className={'badge '+(progress[t.id]?'passed':'')}>{progress[t.id]?<Check/>:fmt(i+1)}</span><div><strong>{t.title}</strong><p>{t.goal}</p></div><small>{t.xp} XP</small><ChevronRight/></button>)}</div></div>:
      <div className="library">{list.map(t=><button className="glass" key={t.id} onClick={()=>inspect(t)}>
        {t.ch<=1?<Microchip/>:t.ins?<CircuitBoard/>:<Code2/>}<small>{names[t.ch]}</small>
        <strong>{t.title}</strong><p>{t.goal}</p><span>Read notes <ArrowRight/></span></button>)}{!list.length&&<p>No matching lessons.</p>}</div>}
    </div>
  </section>
}
function Modal({title,close,children,wide=false}){
  return <div className="scrim" onPointerDown={e=>{if(e.target===e.currentTarget)close()}}>
    <section className={'modal glass'+(wide?' wide':'')} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modalHead"><h2>{title}</h2><IconButton title="Close" onClick={close}><X/></IconButton></div>{children}
    </section>
  </div>
}
export function download(name,content){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type:'application/octet-stream'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function App(){
  const [data,setData]=useState(getSave),[page,setPage]=useState(()=>landingPage(data)),[mode,setMode]=useState('Circuit'),[dialog,show]=useState(''),[toast,setToast]=useState(''),[hint,setHint]=useState(false),[collapsed,collapse]=useState(false),[result,setResult]=useState(),[running,run]=useState(false),[reading,read]=useState(),[saved,save]=useState(true)
  const [savedTime,setSavedTime]=useState(()=>new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}))
  const [checkpoints,setCheckpoints]=useState(()=>listCheckpoints()),[cpName,setCpName]=useState('')
  const [history,historySet]=useState({past:[],future:[]}),[path,setPath]=useState([{name:'Computer'}])
  const [rev,bump]=useState(0)
  const timer=useRef(),boardRef=useRef(),testRef=useRef(),dataRef=useRef(data)
  dataRef.current=data
  const floor=mode==='Floorplan'
  const fullDie=mode==='Full Die'
  const {settings,done,boards}=data
  const lesson=byId[data.id]||lessons[0],l=(floor?chips[path.at(-1).name]:lesson)||lesson
  const b=useMemo(()=>boards[l.id]||boardFor(l,floor),[boards,l,floor])
  boardRef.current=b
  const xp=Object.keys(done).reduce((v,id)=>v+(byId[id]?.xp||0),0)
  const chipsBuilt=hardware.filter(h=>done[h.id]).length
  const isSemi=l.type==='semi',isHardware=!!l.ins,mos=l.type==='mos'
  const stats=useMemo(()=>isHardware?circuit(l,b):null,[l,b])
  const semiProgress=useMemo(()=>isSemi?semiSteps(l,b):null,[isSemi,l,b])
  const {past,future}=history
  function notify(s){setToast(s);clearTimeout(timer.current);timer.current=setTimeout(()=>setToast(''),2600)}
  function changeSetting(k){
    if(k==='sound'&&!settings.sound)chime()
    setData(d=>({...d,settings:{...d.settings,[k]:!d.settings[k]}}))
  }
  function assign(obj){setData(d=>({...d,boards:{...d.boards,[l.id]:obj}}))}
  function update(obj){
    if(obj===b)return
    if(isSemi){
      const before=Object.keys(b.achieved||{}).length,after=Object.keys(obj.achieved||{}).length
      if(after>before&&settings.sound)chime(true)
    }
    historySet({past:past.slice(-63).concat(b),future:[]})
    assign(obj)
  }
  function undo(){if(past.length){assign(past.at(-1));historySet({past:past.slice(0,-1),future:[b,...future]})}}
  function redo(){if(future.length){assign(future[0]);historySet({past:past.concat(b),future:future.slice(1)})}}
  function open(id,tab='Circuit'){
    if(!byId[id]){setPage('Course map');show('');return}
    historySet({past:[],future:[]});setHint(false);show('');setResult(null);collapse(false)
    setPage('Workspace');setMode(tab);setData(d=>({...d,id}));bump(n=>n+1)
  }
  function switchMode(next){
    if(floor||next==='Floorplan')historySet({past:[],future:[]})
    setMode(next)
  }
  function drill(t,instance){
    const id=chips[t]?.id
    if(!floor&&byId[id])return open(id)
    historySet({past:[],future:[]})
    if(!t)return setPath(p=>p.slice(0,instance+1))
    if(!id)return
    if(path.some(p=>p.name===id))return notify('A cell cannot contain itself.')
    setPath(p=>[...p,{name:id,instance:instance||b.parts.find(q=>q.type===t)?.id}])
    if(!floor)switchMode('Floorplan')
  }
  async function exportStack(){
    const {zipSync,strToU8}=await import('fflate')
    const files={'layout.json':strToU8(JSON.stringify({boards,path},null,2))}
    for(const lesson of lessons){
      const doc=boards[lesson.id]||boardFor(lesson,true)
      if(lesson.type==='hdl')files[lesson.id+'.hdl']=strToU8(codeFor(lesson,doc))
      if(boards[lesson.id]?.code)files[lesson.id+'/'+(lesson.file||lesson.id+'.'+lesson.type)]=strToU8(doc.code)
    }
    download('Silica.zip',zipSync(files))
  }
  useEffect(()=>{
    document.documentElement.classList.toggle('noMotion',!settings.motion)
  },[settings.motion])
  useEffect(()=>{
    const id=setTimeout(()=>{
      const res=saveWorkspace(dataRef.current)
      save(res.ok)
      if(res.ok)setSavedTime(new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}))
    },300)
    return ()=>clearTimeout(id)
  },[data])
  useEffect(()=>{
    const flush=()=>{saveWorkspace(dataRef.current)}
    const onVis=()=>{if(document.visibilityState==='hidden')flush()}
    window.addEventListener('beforeunload',flush)
    document.addEventListener('visibilitychange',onVis)
    return ()=>{window.removeEventListener('beforeunload',flush);document.removeEventListener('visibilitychange',onVis)}
  },[])
  function autoSafetyCheckpoint(reason){
    const {list}=createCheckpoint(`Safety backup (before ${reason})`,dataRef.current,{chipsBuilt,totalChips:HW_TOTAL,xp})
    setCheckpoints(list)
  }
  function saveCheckpointNow(customLabel){
    const res=saveWorkspace(dataRef.current)
    save(res.ok)
    const {list,ok}=createCheckpoint(customLabel||cpName||`${lesson.title} (${chipsBuilt}/${HW_TOTAL})`,dataRef.current,{chipsBuilt,totalChips:HW_TOTAL,xp})
    setCheckpoints(list);setCpName('')
    if(res.ok)setSavedTime(new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}))
    notify(ok?'Saved checkpoint locally!':'Browser storage full — export a .silica.json project file.')
  }
  function restoreCheckpoint(cp){
    if(!window.confirm(`Restore checkpoint "${cp.name}"? A quick safety backup of your current progress will be saved first.`))return
    autoSafetyCheckpoint('restore')
    setData(cp.data);historySet({past:[],future:[]});bump(n=>n+1);show('')
    notify(`Restored "${cp.name}" (safety backup saved)`)
  }
  function importProjectText(rawText,label='project file'){
    const ws=parseProject(rawText,byId)
    const extras=extractProjectExtras(rawText)
    if(!window.confirm(`Replace current progress with this ${label}? A quick safety backup of your current progress will be saved first.`))return false
    autoSafetyCheckpoint('import')
    applyProjectExtras(extras)
    setData(ws);historySet({past:[],future:[]});bump(n=>n+1);show('')
    notify(`Loaded ${label}! (safety backup saved)`)
    return true
  }
  const test=async()=>{
    if(running)return
    if(floor||l.type==='device'){notify('Return to Circuit or Code to run lesson tests.');return}
    run(true)
    let r
    try{
      if(isSemi)r=semiCheck(l,b)
      else if(mos)r=checkMos(l,b)
      else if(l.type==='latch')r=checkLatch(b)
      else {
        const {check}=await import('./engine')
        r=await check(l,b)
      }
    }catch(e){r={ok:false,message:e.message||String(e),rows:[]}}
    run(false)
    if(boardRef.current!==b)return
    if(settings.sound)chime(r.ok)
    if(r.ok)setData(d=>({...d,done:{...d.done,[l.id]:true},boards:{...d.boards,[l.id]:b}}))
    setResult({...r,earned:r.ok&&!done[l.id]?l.xp:0});show('test')
  }
  testRef.current=test
  useEffect(()=>{
    const handle=e=>{
      if(e.key==='Escape')show('')
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){
        e.preventDefault()
        const res=saveWorkspace(dataRef.current)
        save(res.ok)
        if(res.ok)setSavedTime(new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}))
        notify(res.ok?'Work saved locally (open Save for checkpoints).':'Browser storage full — export project file.')
      }
      if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!dialog&&page==='Workspace'&&!fullDie&&!floor){e.preventDefault();testRef.current()}
      if(e.key==='?'&&!/INPUT|TEXTAREA/.test(e.target.tagName))show('help')
    }
    window.addEventListener('keydown',handle);return ()=>window.removeEventListener('keydown',handle)
  },[dialog,page,fullDie,floor])
  useEffect(()=>{if(page==='Workspace'||page==='Quantum Lab'){try{localStorage.setItem('silica.start',page)}catch{}}},[page])
  const scope=useScope(boards,path,floor&&page==='Workspace')
  const fd=useFullDie(boards,fullDie&&page==='Workspace')
  function bootOnFullDie(name,words){
    const count=fd.loadProgramWords(name,words)
    switchMode('Full Die')
    notify(`Booted "${name}" (${count} ROM words) onto the 92.9M-MOSFET die!`)
  }
  const stageProps={l,b,done,boards,switchMode,bootOnFullDie,signal:floor?scope.signals:null,playback:floor?scope:null,settings,update,undo,redo,canUndo:!!past.length,canRedo:!!future.length,notify,reset:()=>show('reset'),open,showDialog:show,floor,drill}
  const title={settings:'Workspace settings',saves:'Save work & checkpoints',reset:'Reset this lesson?',learn:l.title,notes:reading?.title,solution:'Reference solution',test:result?.ok?'Lesson complete':'Test results',chapter:names[l.ch],progress:'Your progress',help:'Workbench controls'}[dialog]
  const ref=dialog==='notes'?reading:l
  const next=lessons[lessons.indexOf(l)+1]
  const close=()=>show('')
  const labMode=isHardware?'HDL':'Code'
  const modes=isHardware?[[Box,'Circuit'],[Layers,'Floorplan'],[Grid2x2,'Full Die'],[Code2,'HDL']]:isSemi?[[Box,'Lab'],[Layers,'Floorplan'],[Grid2x2,'Full Die']]:[[Code2,'Code'],[Layers,'Floorplan'],[Grid2x2,'Full Die']]
  const visibleMode=fullDie?'Full Die':floor?'Floorplan':isSemi?'Lab':!isHardware?'Code':mode
  return <>
    <Header {...{page,setPage,xp,chipsBuilt,savedTime,settings,changeSetting}} dialog={show}/>
    {page==='Quantum Lab'?<section className="page qLabPage"><ScienceLab onDownload={download} onOpenChip={id=>open(id,'Circuit')} onOpenFullDie={()=>{setPage('Workspace');switchMode('Full Die')}}/></section>:page!=='Workspace'?<Course key={page} current={lesson} library={page==='Library'} progress={done} open={open} inspect={t=>{read(t);show('notes')}}/>:
    <>
      <main className={(collapsed?'collapsed ':'')+(floor?'floor ':'')+(fullDie?'fullDie ':'')+(!fullDie&&(!isHardware&&!isSemi||mode==='HDL')?'labMode':'')}>
        {!collapsed&&!floor&&!fullDie&&<Guide {...{l,b,done:done[l.id],show:done,dialog:show,test,running,showHint:hint,setHint,open,mode,setMode:switchMode}}/>}
        {floor&&<Scope {...{path,l,b,drill,scope,boards,open,switchMode,lesson,notify,exportStack}}/>}
        {!collapsed&&fullDie&&<FullDiePanel {...{fd,done,lesson,open,switchMode,notify}} onDiveQuantumLab={()=>setPage('Quantum Lab')}/>}
        <div className="work">
          {!floor&&<IconButton title={collapsed?(fullDie?'Show die controls':'Show lesson'):(fullDie?'Hide die controls':'Hide lesson')} onClick={()=>collapse(!collapsed)} active={collapsed}>{collapsed?<PanelLeftOpen/>:<PanelLeftClose/>}</IconButton>}
          <div className="modes glass">{(floor&&lesson.type==='semi'?[[Box,'Lab'],[Layers,'Floorplan'],[Grid2x2,'Full Die']]:floor&&!lesson.ins?[[Code2,'Code'],[Layers,'Floorplan'],[Grid2x2,'Full Die']]:modes).map(([I,t])=><button className={visibleMode===t?'active':''} key={t} onClick={()=>switchMode(t)}><I/>{t}</button>)}</div>
          {fullDie?<FullDieCanvas fd={fd} done={done} settings={settings}/>:isSemi&&!floor?<SemiStage openGuide={()=>setPage('Quantum Lab')} {...stageProps} key={l.id+rev} test={test} done={done[l.id]}/>:isHardware&&mode!=='HDL'?<Stage {...stageProps} key={l.id+mode+rev+path.at(-1).instance}/>:<Lab {...stageProps} key={l.id+rev} download={download} test={test}/>}
        </div>
        {toast&&<div className="toast">{toast}</div>}
      </main>
      <footer><span className="live"><i/>Simulator live</span><i/>
        {fullDie?<>
          <span><Microchip/>{fd.activeFloorplan?.count.toLocaleString()} MOSFETs · {fd.activeFloorplan?.name || 'Harvard'} ({(fd.activeFloorplan?.metrics?.maxClockMhz || 0).toFixed(0)} MHz)</span>
          <span><Waypoints/>{fd.activeFloorplan?.metrics?.totalWireMm?.toFixed(1) || '—'} mm routed · {fd.activeFloorplan?.metrics?.totalVias || 0} global vias</span>
        </>:<>
          <span>{isHardware||isSemi?<Microchip/>:<FileCode/>}{isSemi?'3D Semiconductor Lab':isHardware?b.parts.length+(mos?' transistors':' parts'):l.type.toUpperCase()}</span>
          {isSemi&&<span><Waypoints/>{semiProgress.filter(s=>s.done).length}/{semiProgress.length} steps complete</span>}
          {isHardware&&<span><Waypoints/>{stats.wires.length} wires</span>}
          {mos&&<span>{stats.vias.length} vias · {stats.length.toFixed(2)} µm routed</span>}
        </>}
        <button className="save" onClick={()=>show('saves')} title="Manage saves & checkpoints (Ctrl+S)"><CloudCheck/>{saved?`Saved ${savedTime}`:'Storage full'}</button><i/>
        <button onClick={()=>show('help')}><Keyboard/>Shortcuts</button><button title="Help" onClick={()=>show('help')}><CircleHelp/></button>
      </footer>
    </>}
    {!!dialog&&<Modal title={title} close={close} wide={dialog==='saves'||dialog==='solution'||dialog==='test'&&result?.rows?.length>4}>
      {dialog==='saves'&&<div className="savesModal">
        <div className="saveSummary">
          <div><small>Transistor-to-Computer Progress</small><strong>{chipsBuilt} / {HW_TOTAL} hardware chips wired &amp; verified</strong></div>
          <div><small>Auto-save</small><strong className="good">{saved?`Saved ${savedTime}`:'Storage full'}</strong></div>
        </div>
        <progress value={chipsBuilt} max={HW_TOTAL}/>
        <p className="fine">Every wire, chip placement, and code edit auto-saves locally. Create named checkpoints as you build from transistors to the full Hack Computer, or export a project file.</p>
        <div className="cpForm">
          <input type="text" placeholder={`Checkpoint name (e.g. "${lesson.title} wired")`} value={cpName} onChange={e=>setCpName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')saveCheckpointNow()}}/>
          <button className="primary" onClick={()=>saveCheckpointNow()}><Save size={14}/>Save checkpoint</button>
        </div>
        <div className="cpList">
          {checkpoints.length===0?<p className="fine">No named checkpoints yet. Save one above to snapshot your progress.</p>:checkpoints.map(cp=><div key={cp.id} className="cpRow">
            <div><strong>{cp.name}</strong><small>{new Date(cp.savedAt).toLocaleString()} · {cp.chipsBuilt}/{cp.totalChips} chips · {cp.xp} XP</small></div>
            <div className="cpBtns">
              <button className="secondary" onClick={()=>restoreCheckpoint(cp)}>Restore</button>
              <IconButton title="Delete checkpoint" onClick={()=>setCheckpoints(deleteCheckpoint(cp.id))}><Trash2 size={14}/></IconButton>
            </div>
          </div>)}
        </div>
        <div className="row" style={{marginTop:10}}>
          <button className="secondary" onClick={()=>download('silica-project.silica.json',serializeProject(data,{chipsBuilt,totalChips:HW_TOTAL,xp}))}><Download/>Export project file</button>
          <label className="secondary"><Upload/>Load project file<input type="file" hidden accept=".json" onChange={async e=>{try{
            const f=e.target.files?.[0];if(!f)return
            importProjectText(await f.text(),'project file')
          }catch{notify('Could not open that Silica project file.')}e.target.value=''}}/></label>
          <button className="secondary" onClick={exportStack}><FolderOpen/>Export HDL .zip</button>
        </div>
      </div>}
      {dialog==='settings'&&<>
        {Object.entries({grid:'Show alignment grid',labels:'Show pin labels',motion:'Animate controls',sound:'Sound effects'}).map(([k,t])=><button key={k} className="setting" onClick={()=>changeSetting(k)}>{t}<span className={'switch '+(settings[k]?'on':'')}><i/></span></button>)}
        <p>Your courses, physics guide progress, mysteries, and layouts are saved in this browser.</p>
        <div className="row"><button className="secondary" onClick={()=>download('silica-project.silica.json',serializeProject(data,{chipsBuilt,totalChips:HW_TOTAL,xp}))}><Download/>Save backup</button>
        <label className="secondary"><Upload/>Restore backup<input type="file" hidden accept=".json" onChange={async e=>{try{
          const f=e.target.files?.[0];if(!f)return
          importProjectText(await f.text(),'backup file')
        }catch{notify('That backup could not be opened.')}e.target.value=''}}/></label></div>
        <a href="https://www.nand2tetris.org/course" target="_blank" rel="noreferrer">Official Nand2Tetris projects <ArrowUpRight/></a>
      </>}
      {dialog==='chapter'&&<>{chapters[l.ch].items.map((t,i)=><button className="jump" key={t.id} onClick={()=>open(t.id)}><b>{fmt(i+1)}</b>{t.title}{done[t.id]?<Check/>:<ChevronRight/>}</button>)}<button className="secondary" onClick={()=>open(null)}>All chapters <Route/></button></>}
      {(dialog==='learn'||dialog==='notes')&&<>
        <div className="kicker">Chapter {fmt(ref.ch)} · {names[ref.ch]}</div>
        {ref.lesson.split('\n\n').map(s=><p key={s}>{s}</p>)}
        {ref.type==='mos'&&<div className="truth">{checkMos(ref,boardFor(ref,true)).rows.map(r=><div key={r.input}><code>{r.input}</code><ArrowRight/><code>OUT = {r.expected}</code></div>)}</div>}
        {ref.type==='hdl'&&<><pre>{ref.solution.split('PARTS:')[0].trim()+'\n}'}</pre><p>Click two terminals to join them. Use the HDL editor for constants and bus slices. The circuit view follows the parts in your code.</p></>}
        <button className="primary" onClick={()=>dialog==='notes'?open(ref.id):close()}>{dialog==='notes'?'Open lesson':'Back to work'} <ArrowRight/></button>
      </>}
      {dialog==='solution'&&<><p>{l.hint||l.goal}</p>
        {!mos&&!isSemi&&<pre>{l.type==='latch'?l.solution.split('PARTS:')[1].slice(0,-1):l.solution}</pre>}
        <p>Load the reference into this lesson. You can undo this change.</p>
        <button className="primary" onClick={()=>{update(boardFor(l,true));setHint(false);close();bump(n=>n+1)}}>Load solution <ArrowRight/></button></>}
      {dialog==='reset'&&<><p>Restore the starter for {l.title}. Your XP and other lessons will stay intact.</p><div className="row"><button className="secondary" onClick={close}>Cancel</button><button className="primary" onClick={()=>{update(boardFor(l,floor));close();bump(n=>n+1)}}>Reset {floor?'layout':'lesson'}</button></div></>}
      {dialog==='progress'&&<><div className="reward"><Trophy/> {xp.toLocaleString()} XP</div>
        <h3>{Object.keys(done).length} of {lessons.length} lessons complete</h3><progress value={Object.keys(done).length} max={lessons.length}/>
        <p>Pass a lesson’s tests to collect XP. Finish every lesson in a chapter to earn its badge.</p>
        <div className="badges">{chapters.map((c,i)=><span key={c.name} title={c.name} className={c.items.length&&c.items.every(t=>done[t.id])?'earned':''}>{fmt(i)}</span>)}</div>
        <button className="primary" onClick={()=>open(null)}>Course map <Route/></button></>}
      {dialog==='help'&&<>{[['Orbit','Drag empty space'],['Pan','Shift + drag'],['Zoom','Scroll / + / −'],['Connect terminals','Click or drag between pins'],['Move a component','Drag in Select mode'],['Select / Pan / Wire / Erase','S / H / W / E'],['Metal 1 / Metal 2 / Via (CMOS)','1 / 2 / V'],['Undo bend / Delete part','Backspace / Delete'],['Play / Pause signals or Full Die','Space'],['Step Full Die clock',' . '],['Fit board / die','F'],['Cancel tool / Clear selection','Esc'],['Save work','Ctrl S'],['Undo / Redo','Ctrl Z / Ctrl Y'],['Run tests','Ctrl Enter']].map(([a,h])=><div className="setting" key={a}>{a}<kbd>{h}</kbd></div>)}</>}
      {dialog==='test'&&result&&<>
        {result.ok?<div className="reward"><Trophy/>{result.earned?' +'+result.earned+' XP':'Passed'}<small>{l.title}</small></div>:<p className="error">{result.message||'Compare your output to the expected values below.'}</p>}
        {!!result.rows?.length&&<>
          <p>{result.rows.filter(r=>r.ok).length} of {result.rows.length} checks passed</p>
          <div className="tableWrap"><table><thead><tr><th>Case</th><th>Expected</th><th>Actual</th><th/></tr></thead><tbody>{result.rows.slice().sort((a,b)=>Number(a.ok)-Number(b.ok)).map((r,i)=><tr key={i}><td>{r.input}</td><td>{r.expected}</td><td>{r.actual}</td><td>{r.ok?<Check className="good"/>:<X className="bad"/>}</td></tr>)}</tbody></table></div></>}
        <div className="row"><button className="secondary" onClick={close}>Back to work</button>{result.ok?<button className="primary" onClick={()=>open(next?.id)}>{next?'Next lesson':'Course map'}<ArrowRight/></button>:<button className="primary" onClick={()=>{close();setHint(true);collapse(false)}}>Show hint<Lightbulb/></button>}</div>
      </>}
    </Modal>}
  </>
}
createRoot(document.getElementById('root')).render(<App/>)
