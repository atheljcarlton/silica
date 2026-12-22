import {solvePNJunction} from '../../physics/continuum.js'
import {solveDevice} from '../../physics/transport2d.js'
import {compactMosCurrentMa,solveCmosInverterMNA,type DeviceCharacterization} from '../physics/cmosCircuit'

export type Kind='junction'|'cap'|'fet'|'logic'
export interface DeviceInput {
  kind:Kind, bias:number, exponent:number, gate:number, drain:number, oxide:number, load:number, fine:boolean
}
export function inputFor(kind:Kind):DeviceInput{
  return {kind,bias:0,exponent:16,gate:kind==='fet'?.65:0,drain:.1,oxide:6,load:5,fine:false}
}
export type Junction = ReturnType<typeof solvePNJunction>
export type Silicon = ReturnType<typeof solveDevice>
export function chargeCheck(m:Junction){
  const dx=(m.xUm[1]-m.xUm[0])*1e-4,eps=11.7*8.8541878128e-14
  let err=0,continuity=0
  // Check discrete Gauss law at each interior point using fluxes at cell faces.
  for(let i=1;i<m.xUm.length-1;i++){
    const left=(m.phi[i-1]-m.phi[i])/dx,right=(m.phi[i]-m.phi[i+1])/dx
    err=Math.max(err,Math.abs(eps*(right-left)/dx-m.rhoCcm3[i]))
    continuity=Math.max(continuity,Math.abs(m.Jn[i]+m.Jp[i]-m.jTotalAcm2))
  }
  continuity=Math.max(continuity,Math.abs(m.Jn[0]+m.Jp[0]-m.jTotalAcm2))
  return {gauss:err,continuity}
}
export function solveJunction(p:DeviceInput){
  const state=solvePNJunction({Na:1e16,Nd:10**p.exponent,tempK:300,va:p.bias,gridN:p.fine?481:241})
  const errors=chargeCheck(state)
  if(!(errors.gauss<1e-7&&errors.continuity<1e-5&&state.observables.maxPoissonResV<1e-7))
    throw Error('Charge or current residual exceeded tolerance. Reduce the bias or refine the mesh.')
  // All displayed ionized and mobile charge terms refer to the same nodes.
  const charge=state.rhoCcm3.map(r=>r/1.602176634e-19)
  const dx=state.xUm[1]-state.xUm[0]
  const faces=state.xUm.slice(0,-1).map(x=>x+dx/2)
  return {kind:'junction' as const,state,errors,charge,faces}
}
export function solveSilicon(p:DeviceInput){
  const cap=p.kind==='cap'
  const m=solveDevice(cap?'Capacitor':'NMOS',{
    vg:p.gate,vgs:p.gate,vds:p.drain,Na:1e16,toxNm:p.oxide,
    fabGate:true,fabContacts:true,fabSd:true,width:1.2
  },{nx:p.fine?67:45,ny:p.fine?34:23,maxIter:6000,tolerance:2e-6})
  if(!(m.converged&&Number.isFinite(m.idMa)&&m.n.every(v=>Number.isFinite(v)&&v>=0)&&
    m.p.every(v=>Number.isFinite(v)&&v>=0)&&m.spreadMa<=Math.max(1e-8,.005*m.idMa)))
    throw Error('The device mesh did not converge. Try another voltage or a finer mesh.')
  const coords=(n:number)=>Float64Array.from({length:n},(_,i)=>i*m.dx*1e7)
  const diff=m.n.map((n,i)=>n-m.p[i])
  return {kind:p.kind as 'cap'|'fet',state:m,depth:coords(m.ny),along:coords(m.nx),diff}
}
let library:DeviceCharacterization|undefined
export function solveInverter(p:DeviceInput){
  // Extraction is independent of the load. Reuse only the compact model fit.
  const {transient:t,vtc,extracted}=solveCmosInverterMNA(1.8,2.2,p.load,library)
  library=extracted
  const ip=vtc.vin.map((v,i)=>compactMosCurrentMa(1.8-v,1.8-vtc.vout[i],extracted.pmos))
  const dc=Math.max(...ip.map((v,i)=>Math.abs(v-vtc.iddMa[i])))
  const net=t.iPmosMa.map((v,i)=>v-t.iNmosMa[i])
  const dynamic=Math.max(...net.map((v,i)=>i?Math.abs(v-p.load*(t.vout[i]-t.vout[i-1])/(t.timePs[i]-t.timePs[i-1])):0))
  if(!(dc<1e-7&&dynamic<1e-7))throw Error('Circuit current check failed.')
  const gain=vtc.vout.map((v,i,a)=>{
    const l=Math.max(i-1,0),r=Math.min(i+1,a.length-1)
    return (a[r]-a[l])/(vtc.vin[r]-vtc.vin[l])
  })
  return {kind:'logic' as const,vtc,t,net,gain,dc,dynamic,nRms:extracted.nmos.fitRmsMa,pRms:extracted.pmos.fitRmsMa}
}
export function solveDive(p:DeviceInput){
  return p.kind==='junction'?solveJunction(p):p.kind==='logic'?solveInverter(p):solveSilicon(p)
}
export type Solution=ReturnType<typeof solveDive>
export function section(m:Silicon,col:number,depth:boolean){
  const len=depth?m.ny:m.nx
  const sample=(a:Float64Array)=>Float64Array.from({length:len},(_,i)=>a[depth?i*m.nx+col:col*m.nx+i])
  return {n:sample(m.n),p:sample(m.p),phi:sample(m.phi),field:sample(depth?m.fieldY:m.field)}
}
