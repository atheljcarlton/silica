import {solveDevice} from './transport2d.js'
self.onmessage=({data:{id,s,seq}})=>{
  const result=solveDevice(id,s)
  self.postMessage({seq,result})
}
