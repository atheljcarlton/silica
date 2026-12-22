import React,{lazy,Suspense,useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {ArrowLeft,Atom,Layers3,Microchip,RotateCcw,Waves} from 'lucide-react'
import type {Setting} from './meter'
import {initial} from './meter'
import type {Lesson} from './course'
import './deepLab.css'

const labs=[
  {name:'Waves',icon:Waves,start:'phase',module:lazy(()=>import('./WaveDive').then(m=>({default:m.WaveDive})))},
  {name:'Bands',icon:Layers3,start:'bands',module:lazy(()=>import('./BandDive').then(m=>({default:m.BandDive})))},
  {name:'Carriers',icon:Atom,start:'swap',module:lazy(()=>import('./CarrierDive').then(m=>({default:m.CarrierDive})))},
  {name:'Devices',icon:Microchip,start:'junction',module:lazy(()=>import('./DeviceDive').then(m=>({default:m.DeviceDive})))},
]
export function DeepLab({lesson,q,close}:{lesson:Lesson,q:Setting,close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null),desk=useRef<HTMLDivElement>(null)
  const first=lesson.unit<=1?0:lesson.unit===2||lesson.id==='outer'?1:lesson.unit===3?2:3
  const [index,go]=useState(first),[reset,incr]=useState(0)
  const Lab=labs[index].module,id=index===first?lesson.id:labs[index].start
  useEffect(()=>{
    const dialog=ref.current!
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  useEffect(()=>{if(desk.current)desk.current.scrollTop=0},[index,reset])
  return createPortal(<dialog ref={ref} className="deepLab" aria-label="Physics explorer" onCancel={e=>{e.preventDefault();close()}}>
    <div className="dlTop">
      <button onClick={close} className="dlReturn"><ArrowLeft/> Back to lesson</button>
      <div role="group" aria-label="Physics scale">
        {labs.map(({name,icon:Icon},i)=><button key={name} aria-pressed={index===i} onClick={()=>go(i)}><Icon/>{name}</button>)}
      </div>
      <button className="dlReset" title="Reset this experiment" aria-label="Reset this experiment" onClick={()=>incr(v=>v+1)}><RotateCcw/> <span>Reset</span></button>
    </div>
    <div className="dlBody" ref={desk}>
      <Suspense fallback={<div className="dlWait">Preparing numerical experiment…</div>}>
        <Lab key={reset} id={id} q={index===first?q:initial(id)}/>
      </Suspense>
    </div>
  </dialog>,document.body)
}
