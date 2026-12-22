import {solveDevice} from '../../physics/transport2d'
import {solvePNJunction,solveMOSCapacitor} from '../../physics/continuum'
self.onmessage=({data:q})=>{
  try{
    if(q.type==='PN'){
      const args={Na:q.Na,Nd:q.Nd,va:q.va,tempK:300,gridN:q.fine?241:121}
      const state=solvePNJunction(args)
      const curve=[]
      for(const va of [-1,-.6,-.2,0,.15,.3,.4,.45,.50,.55,.6]){
        const {jTotalAcm2}=solvePNJunction({...args,va})
        curve.push([va,jTotalAcm2])
      }
      self.postMessage({state,curve})
    }else if(q.type==='Step'){
      let previous=solvePNJunction({va:0})
      const frames=[previous]
      for(let i=1;i<=30;i++){
        const frame=solvePNJunction({va:q.va,previous,dtPs:10})
        if(frame.observables.maxPoissonResV>1e-7||frame.observables.currentConservationErr>1e-3)
          throw Error('Transient residual outside tolerance at '+i*10+' ps')
        frames.push(frame);previous=frame
        if(i%5===0)self.postMessage({progress:i/30})
      }
      self.postMessage({frames})
    }else if(q.type==='MOS 1D'){
      self.postMessage({state:solveMOSCapacitor({Na:q.Na,vg:q.vg,toxNm:q.toxNm})})
    }else{
      const opts=q.fine?{nx:67,ny:34,maxIter:5200}:{}
      self.postMessage({state:solveDevice(q.type,{...q,fabGate:true,fabContacts:true,fabSd:true,vgs:q.vg,width:1.2},opts)})
    }
  }catch(e){self.postMessage({error:String(e)})}
}
