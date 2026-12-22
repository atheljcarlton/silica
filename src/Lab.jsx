import React,{useRef,useState,useEffect} from 'react'
import {FileCode,Upload,Download,Play,Pause,SkipForward,RotateCcw,ArrowLeft,ArrowRight,ArrowUp,ArrowDown,ArrowUpRight,Maximize,Check,Cpu} from 'lucide-react'
import {codeFor,fromCode,boardFor,circuit} from './board'
import {chips} from './hardware'
import {Stage,IconButton} from './Stage'
const reference=boardFor(chips.Nand,true)
function spice(l,b){
  const c=circuit(l,b),nets={},shorts=[]
  const ports=[...Object.keys(l.ins),'out','VDD']
  const order=['GND','VDD',...Object.keys(l.ins),'out',...Object.keys(c.pins)]
  for(const k of order){
    if(!c.pins[k])continue
    const root=c.find(k)
    const label=k==='GND'?'0':k.replaceAll('.','_')
    if(!(root in nets))nets[root]=label
    else if(ports.includes(k)&&nets[root]!==label){
      shorts.push(`Rshort_${shorts.length+1} ${label} ${nets[root]} 0`)
    }
  }
  const name=k=>nets[c.find(k)]
  const deck=['* Silica extracted switch topology','* Supply device models in the testbench.', '.SUBCKT '+l.id+' '+ports.join(' ')]
  for(const p of b.parts){
    const pm=p.type==='PMOS'
    deck.push(['M'+p.id,name(p.id+'.D'),name(p.id+'.G'),name(p.id+'.S'),pm?'VDD':'0',p.type,'W='+(p.widthUm??(pm?2.05:1.55))+'u L=0.466u'].join(' '))
  }
  return [...deck,...shorts,'.ENDS '+l.id].join('\n')
}

// Compact Nand2Tetris VM -> Hack Assembly translator so VM & Jack programs can boot directly
// onto the 92.9M-MOSFET flattened CMOS silicon die!
function vmToHackAsm(vmText){
  const lines=vmText.split(/\r?\n/).map(s=>s.replace(/\/\/.*/,'').trim()).filter(Boolean)
  const out=[],called=new Set(),defined=new Set()
  for(const ln of lines){
    const parts=ln.split(/\s+/)
    if(parts[0]==='function')defined.add(parts[1])
    if(parts[0]==='call')called.add(parts[1])
  }
  const emit=(...xs)=>out.push(...xs)
  const pushD=()=>emit('@SP','A=M','M=D','@SP','M=M+1')
  const popD=()=>emit('@SP','AM=M-1','D=M')
  const segBase={local:'LCL',argument:'ARG',this:'THIS',that:'THAT'}
  let uid=0,curFn=''

  emit('@256','D=A','@SP','M=D','@300','D=A','@LCL','M=D','@400','D=A','@ARG','M=D','@3000','D=A','@THIS','M=D','@3010','D=A','@THAT','M=D','@2048','D=A','@R15','M=D','D=-1','@R14','M=D')
  if(defined.has('Main.main')){
    const ret='SILICA_BOOT_RET'
    emit('@'+ret,'D=A');pushD()
    for(const s of ['LCL','ARG','THIS','THAT']){emit('@'+s,'D=M');pushD()}
    emit('@SP','D=M','@5','D=D-A','@ARG','M=D','@SP','D=M','@LCL','M=D','@Main.main','0;JMP','('+ret+')','(SILICA_HALT)','@SILICA_HALT','0;JMP')
  }

  for(const ln of lines){
    const [op,a,b]=ln.split(/\s+/)
    if(op==='push'){
      const off=Number(b)||0
      if(a==='constant'){emit('@'+off,'D=A');pushD()}
      else if(segBase[a]){emit('@'+off,'D=A','@'+segBase[a],'A=D+M','D=M');pushD()}
      else if(a==='temp'){emit('@'+(5+off),'D=M');pushD()}
      else if(a==='pointer'){emit('@'+(off===0?'THIS':'THAT'),'D=M');pushD()}
      else if(a==='static'){emit('@'+(16+off),'D=M');pushD()}
    }else if(op==='pop'){
      const off=Number(b)||0
      if(segBase[a]){emit('@'+off,'D=A','@'+segBase[a],'D=D+M','@R13','M=D');popD();emit('@R13','A=M','M=D')}
      else if(a==='temp'){popD();emit('@'+(5+off),'M=D')}
      else if(a==='pointer'){popD();emit('@'+(off===0?'THIS':'THAT'),'M=D')}
      else if(a==='static'){popD();emit('@'+(16+off),'M=D')}
    }else if(op==='add'){popD();emit('A=A-1','M=D+M')}
    else if(op==='sub'){popD();emit('A=A-1','M=M-D')}
    else if(op==='and'){popD();emit('A=A-1','M=D&M')}
    else if(op==='or'){popD();emit('A=A-1','M=D|M')}
    else if(op==='neg'){emit('@SP','A=M-1','M=-M')}
    else if(op==='not'){emit('@SP','A=M-1','M=!M')}
    else if(op==='eq'||op==='lt'||op==='gt'){
      const t='CMP_T_'+(++uid),e='CMP_E_'+uid,jmp=op==='eq'?'JEQ':op==='lt'?'JLT':'JGT'
      popD();emit('A=A-1','D=M-D','@'+t,'D;'+jmp,'@SP','A=M-1','M=0','@'+e,'0;JMP','('+t+')','@SP','A=M-1','M=-1','('+e+')')
    }else if(op==='label'){emit('('+(curFn?curFn+'$'+a:a)+')')}
    else if(op==='goto'){emit('@'+(curFn?curFn+'$'+a:a),'0;JMP')}
    else if(op==='if-goto'){popD();emit('@'+(curFn?curFn+'$'+a:a),'D;JNE')}
    else if(op==='function'){
      curFn=a;const nv=Number(b)||0
      emit('('+a+')')
      for(let i=0;i<nv;i++)emit('@SP','A=M','M=0','@SP','M=M+1')
    }else if(op==='call'){
      const ret='RET_'+(++uid),na=Number(b)||0
      emit('@'+ret,'D=A');pushD()
      for(const s of ['LCL','ARG','THIS','THAT']){emit('@'+s,'D=M');pushD()}
      emit('@SP','D=M','@'+(na+5),'D=D-A','@ARG','M=D','@SP','D=M','@LCL','M=D','@'+a,'0;JMP','('+ret+')')
    }else if(op==='return'){
      emit('@LCL','D=M','@R13','M=D','@5','A=D-A','D=M','@R14','M=D')
      popD();emit('@ARG','A=M','M=D','@ARG','D=M+1','@SP','M=D')
      for(const [k,s] of [[1,'THAT'],[2,'THIS'],[3,'ARG'],[4,'LCL']]){emit('@R13','D=M','@'+k,'A=D-A','D=M','@'+s,'M=D')}
      emit('@R14','A=M','0;JMP')
    }
  }
  if(!defined.has('Main.main'))emit('(SILICA_HALT)','@SILICA_HALT','0;JMP')

  // Minimal Hack ASM OS stubs for any external OS calls invoked by Jack/VM code
  const retStub=(valCode)=>{
    emit('@LCL','D=M','@R13','M=D','@5','A=D-A','D=M','@R14','M=D')
    valCode()
    emit('@ARG','A=M','M=D','@ARG','D=M+1','@SP','M=D')
    for(const [k,s] of [[1,'THAT'],[2,'THIS'],[3,'ARG'],[4,'LCL']]){emit('@R13','D=M','@'+k,'A=D-A','D=M','@'+s,'M=D')}
    emit('@R14','A=M','0;JMP')
  }
  for(const fn of called){
    if(defined.has(fn))continue
    emit('('+fn+')')
    if(fn==='Memory.peek'){
      retStub(()=>emit('@ARG','A=M','A=M','D=M'))
    }else if(fn==='Memory.poke'){
      retStub(()=>emit('@ARG','A=M+1','D=M','@R12','M=D','@ARG','A=M','A=M','D=M','@R12','D=M','@ARG','A=M','A=M','M=D','D=0'))
    }else if(fn==='Memory.alloc'||fn==='Array.new'){
      retStub(()=>emit('@R15','D=M','@R12','M=D','@ARG','A=M','D=M','@R15','M=D+M','@R12','D=M'))
    }else if(fn==='Keyboard.keyPressed'){
      retStub(()=>emit('@24576','D=M'))
    }else if(fn==='Math.multiply'){
      const lp='MUL_L_'+(++uid),dn='MUL_D_'+uid
      retStub(()=>emit('@ARG','A=M','D=M','@R11','M=D','@ARG','A=M+1','D=M','@R12','M=D','@R10','M=0','('+lp+')','@R12','D=M','@'+dn,'D;JEQ','@R11','D=M','@R10','M=D+M','@R12','M=M-1','@'+lp,'0;JMP','('+dn+')','@R10','D=M'))
    }else if(fn==='Screen.drawRectangle'||fn==='Screen.drawPixel'){
      retStub(()=>emit('@ARG','A=M+1','D=M','@16384','A=D+A','M=-1','D=0'))
    }else{
      retStub(()=>emit('D=0'))
    }
  }
  return out.join('\n')
}
const keyNum=e=>({ArrowLeft:130,ArrowUp:131,ArrowRight:132,ArrowDown:133,Enter:128,Backspace:129,Escape:140})[e.key]??(e.key.length===1?e.key.toUpperCase().charCodeAt(0):0)
function showScreen(dom,m){
  if(!dom)return
  const ctx=dom.getContext('2d')
  const frame=ctx.createImageData(512,256),pixels=new Uint32Array(frame.data.buffer)
  for(let i=0;i<8192;i++){
    const word=m?.get(i+16384)||0
    for(let j=0;j<16;j++)pixels[i*16+j]=word&(1<<j)?0xffd8ffe5:0xff1e1812
  }
  ctx.putImageData(frame,0,0)
}
export function Lab(props){
  const {l,b,update,download,test,boards}=props
  const hardware=!!l.ins,editable=!hardware||l.type==='hdl',isMos=l.type==='mos'
  const runnable=!hardware&&l.type!=='xml'
  const source=isMos?spice(l,b):hardware?codeFor(l,b):b.code
  const file=isMos?l.id+'.cir':hardware?l.id+'.hdl':l.file
  const [view,setView]=useState('Source'),[output,setOutput]=useState(''),[error,setError]=useState(''),[playing,play]=useState(false),[state,status]=useState(null),[big,max]=useState(false),[ram,inspect]=useState(+Object.keys(l.tests?.[0]?.[1]||{0:0})[0])
  const lines=useRef(),screen=useRef(),machine=useRef(),busy=useRef(false),token=useRef(0)
  const text=view==='Source'?source:output
  function stop(){
    play(false);machine.current?.dispose();machine.current=null
    token.current++;status(null);showScreen(screen.current,null)
  }
  function replace(raw){
    if(!editable)return
    stop();setOutput('');setView('Source');setError('')
    update(hardware?fromCode(b,raw):{...b,code:raw})
  }
  function snapshot(m){
    status({...m.cpu,sp:m.get(0)})
    showScreen(screen.current,m)
  }
  async function init(){
    if(machine.current)return machine.current
    const t=token.current
    const m=await (await import('./engine')).machine(l,source)
    if(t!==token.current){m.dispose();return}
    machine.current=m;setOutput(m.output)
    if(!l.arcade)for(const [k,v] of Object.entries(l.tests?.[0]?.[0]||{}))m.set(+k,v)
    snapshot(m);return m
  }
  async function execute(step=false){
    if(busy.current)return
    busy.current=true
    try{
      setError('')
      const m=await init()
      if(!m)return
      if(step){play(false);m.step();snapshot(m)}
      else play(!playing)
    }catch(e){setError(e.message||String(e))}
    finally{busy.current=false}
  }
  useEffect(()=>{
    if(!playing)return
    let frame
    const advance=()=>{
      const m=machine.current
      if(!m)return
      try{
        for(let i=0;i<(m.vm?1200:32000);i++){
          const r=m.step()
          if(r==null)break
          if(!r){play(false);break}
        }
        snapshot(m)
      }catch(e){play(false);setError(e.message||String(e));return}
      frame=requestAnimationFrame(advance)
    }
    frame=requestAnimationFrame(advance)
    return ()=>cancelAnimationFrame(frame)
  },[playing])
  useEffect(()=>{
    const key=e=>{
      if(e.key==='Escape')max(false)
      if(!machine.current||/TEXTAREA|INPUT/.test(e.target.tagName))return
      if(e.key.startsWith('Arrow'))e.preventDefault()
      machine.current.set(24576,e.type==='keydown'?keyNum(e):0)
    }
    window.addEventListener('keydown',key);window.addEventListener('keyup',key)
    return ()=>{window.removeEventListener('keydown',key);window.removeEventListener('keyup',key);machine.current?.dispose();token.current++}
  },[])
  const codeTab=l.type==='asm'?'.hack':l.type==='jack'?'.vm':''
  async function inspectOutput(){
    try{setError('');await init();setView('Output')}catch(e){setError(e.message||String(e))}
  }
  async function bootFullDie(){
    if(!props.bootOnFullDie)return
    try{
      setError('')
      const {assemble,machine}=await import('./engine')
      let words
      if(l.type==='asm'||l.type==='hack'){
        words=await assemble(source)
      }else{
        const m=await machine(l,source,true)
        const vmOut=m.output
        m.dispose()
        words=await assemble(vmToHackAsm(vmOut))
      }
      props.bootOnFullDie(l.title,words)
    }catch(e){
      setError(e.message||String(e))
    }
  }
  const showHint=(l.type==='xml'||l.type==='hack')&&l.source
  const writable=editable&&view==='Source'
  const word=machine.current?.get(ram)??0
  return <div className="codeLab">
    <div className="editor glass">
      <div className="labHead">
        <button className={view==='Source'?'tabOn':''} onClick={()=>setView('Source')}><FileCode/>{file}</button>
        {codeTab&&<button className={view==='Output'?'tabOn':''} onClick={inspectOutput}>{codeTab}</button>}
        <span/>
        {editable&&<label title="Import source"><Upload/><input type="file" hidden accept=".jack,.vm,.asm,.hack,.hdl,.txt,.xml" onChange={async e=>{const f=e.target.files[0];if(f)replace(await f.text());e.target.value=''}}/></label>}
        <IconButton title="Download source" onClick={()=>download(view==='Source'?file:file.split('.')[0]+codeTab,text)}><Download/></IconButton>
        {editable&&<IconButton title="Reset lesson" onClick={props.reset}><RotateCcw/></IconButton>}
      </div>
      {showHint&&<pre className="sourcePrompt">{showHint}</pre>}
      {isMos&&<p className="sourceNote">Extracted SPICE topology. Hack HDL starts at Nand and DFF. Edit transistor connections in Circuit.</p>}
      {l.type==='latch'&&<p className="sourceNote">Internal NAND feedback diagram. In Hack HDL, use the built-in DFF with its implicit clock.</p>}
      <div className="textPane">
        <div className="numbers" ref={lines}>{text.split('\n').map((_,i)=><div key={i}>{i+1}</div>)}</div>
        <textarea spellCheck={false} wrap="off" aria-label={file+' editor'} value={text} onChange={e=>replace(e.target.value)} readOnly={!writable} onScroll={e=>lines.current.scrollTop=e.target.scrollTop} onKeyDown={e=>{
          if(e.key==='Tab'&&writable){
            e.preventDefault();const el=e.target,i=el.selectionStart
            replace(text.slice(0,i)+'    '+text.slice(el.selectionEnd))
            requestAnimationFrame(()=>el.selectionStart=el.selectionEnd=i+4)
          }
        }}/>
      </div>
      {error&&<div className="error codeError">{error}</div>}
      <div className="editBottom"><span>{text.split('\n').length} lines</span><span>{writable?'Editable':'Read only'}</span><button onClick={test}><Check/>Run tests</button></div>
    </div>
    <div className="labSide">
      {runnable&&<div className={'monitor glass'+(big?' big':'')}>
        <div className="labHead">
          <button className="tabOn" onClick={()=>execute()}>{playing?<Pause/>:<Play/>}{playing?'Pause':'Run'}</button>
          <IconButton title="Step instruction" onClick={()=>execute(true)}><SkipForward/></IconButton>
          <IconButton title="Rewind" onClick={()=>{stop();setError('')}}><RotateCcw/></IconButton><span/>
          {props.bootOnFullDie&&<button className="bootDieBtn" title="Compile & boot this program live onto the 92.9M-MOSFET Hack CPU die" onClick={bootFullDie}><Cpu/>Boot on 92.9M-MOSFET Full Die</button>}
          <IconButton title="Enlarge screen" onClick={()=>max(!big)}><Maximize/></IconButton>
        </div>
        <canvas aria-label="Hack screen" width="512" height="256" ref={screen} tabIndex={0}/>
        <div className="registers"><span>PC {state?.pc??0}</span>{state?.a!=null?<><span>A {state.a}</span><span>D {state.d}</span></>:<span>SP {state?.sp??0}</span>}
          <span>RAM[<input type="number" aria-label="RAM address" min="0" max="24576" value={ram} onChange={e=>inspect(Math.max(0,Math.min(24576,Number(e.target.value)||0)))}/>] {word}</span>
        </div>
        {l.arcade&&<div className="pad">{(l.id==='Tetris'?[[130,<ArrowLeft/>,'Left'],[131,<ArrowUp/>,'Rotate'],[133,<ArrowDown/>,'Drop'],[132,<ArrowRight/>,'Right']]:[[130,<ArrowLeft/>,'Left'],[132,<ArrowRight/>,'Right']]).map(([n,ic,lbl])=><button key={n} title={lbl} aria-label={lbl} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);machine.current?.set(24576,n)}} onPointerUp={()=>machine.current?.set(24576,0)} onPointerCancel={()=>machine.current?.set(24576,0)}>{ic}</button>)}</div>}
      </div>}
      <div className="previewDie glass">
        <div className="labHead"><span><Cpu/>{hardware?l.title:'NAND · low RAM bits'}</span><button onClick={()=>props.switchMode(hardware?'Circuit':'Floorplan')}>Explore <ArrowUpRight/></button></div>
        <div className="previewBody"><Stage {...props} l={hardware?l:chips.Nand} b={hardware?b:boards.Nand||reference} readOnly signal={hardware?null:{a:word&1,b:(word>>1)&1}} update={()=>{}}/></div>
      </div>
    </div>
  </div>
}
