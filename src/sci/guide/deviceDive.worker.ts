import {solveDive,type DeviceInput} from './deviceDiveModel'
self.onmessage=({data}:{data:{params:DeviceInput,key:string}})=>{
  const {key,params}=data
  try{self.postMessage({key,result:solveDive(params)})}
  catch(error){self.postMessage({key,error:error instanceof Error?error.message:String(error)})}
}
