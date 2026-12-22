import {useEffect,useMemo,useRef,useState} from 'react'
import {molecule,neutral,vacancy} from '../experiment/evolution'
import {read,type Setting} from './meter'

// A lesson owns its worker. Parameter changes only invalidate the dependent solve.
export function useBench(id:string,q:Setting){
  const {x,y,site}=q
  const v=['gate','channel','bands','bias'].includes(id)?x:id==='states'?100:id==='spectrum'?4:id==='swap'?site:['balance','junction','hole','logic','resist'].includes(id)?0:null
  const worker=useRef<Worker|null>(null)
  const [error,fail]=useState(''),[entry,save]=useState<{v:number,result:any}>()
  useEffect(()=>{
    if(v===null)return
    const w=new Worker(new URL('./guide.worker.ts',import.meta.url),{type:'module'})
    worker.current=w
    w.onerror=e=>fail(e.message||'Numerical worker unavailable')
    return ()=>w.terminate()
  },[id])
  useEffect(()=>{
    if(v===null||!worker.current)return
    const w=worker.current
    fail('')
    w.onmessage=e=>{
      if(e.data.v!==v)return
      if(e.data.error)fail(e.data.error)
      else save(e.data)
    }
    const tick=setTimeout(()=>w.postMessage({id,v}),40)
    return ()=>clearTimeout(tick)
  },[id,v])
  const data=useMemo(()=>{
    if(id==='heat')return neutral(x,1e15,true)
    if(['bond','split'].includes(id))return molecule(x,!!y)
    if(id==='hole'&&entry)return {...entry.result,...vacancy(entry.result.runs[0].raw,site*4,y)}
    return v===null?{}:entry?.v===v?entry.result:null
  },[entry,id,x,y,site,v])
  return {data,error,result:data?read(id,q,data):null}
}
