import {gunzipSync} from 'fflate'
import {removeState,fixedDensity} from './carrierModel'
import type {Reference} from '../experiment/model'
const store=new Map<string,Promise<Float32Array>>()
function fetchGrid(name:string){
  if(!store.has(name))store.set(name,(async()=>{
    const r=await fetch('/reference/'+name+'.f32.gz')
    if(!r.ok)throw Error('Missing '+name+' field')
    const bytes=new Uint8Array(await r.arrayBuffer())
    const unpacked=bytes[0]===31&&bytes[1]===139?gunzipSync(bytes):bytes
    return new Float32Array(unpacked.buffer,unpacked.byteOffset,unpacked.byteLength/4)
  })())
  return store.get(name)!
}
let si:Reference
self.onmessage=async({data:d})=>{
  if(d.ref)si=d.ref
  if(d.init)return
  try{
    if(d.action==='fixed'){
      const raw=await fetchGrid(d.species+'.fixed')
      const field=fixedDensity(raw,si,d.site)
      self.postMessage({key:d.key,field},{transfer:[field.values.buffer]})
    }else{
      const raw=await fetchGrid('Si.valence')
      const frame=removeState(si,raw,d.seed,d.t,d.mode)
      self.postMessage({key:d.key,frame},{transfer:[frame.field.values.buffer]})
    }
  }catch(e){self.postMessage({key:d.key,error:String(e)})}
}
