import {compare} from './solve'
import {computeBulkBandStructure} from '../../physics/tightBinding.js'
self.onmessage=async({data:{params,seq,bulk}})=>{
  try{
    if(bulk){self.postMessage({seq,bulk:computeBulkBandStructure(bulk,false)});return}
    const result=await compare(params,status=>self.postMessage({seq,status}))
    self.postMessage({seq,result})
  } catch(e){self.postMessage({seq,error:String(e)})}
}
