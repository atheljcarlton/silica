import {bandSweep} from '../experiment/evolution'
import {compare} from '../experiment/solve'
import {solvePNJunction} from '../../physics/continuum'
import {solveDevice} from '../../physics/transport2d'
import {computeOhmsLawLengthSweep} from '../physics/negf'
import {solveCmosInverterMNA} from '../physics/cmosCircuit'

async function solve(id:string,v:number){
  switch(id){
    case 'bands':case 'states':return bandSweep(v/100)
    case 'spectrum':case 'swap':case 'hole':{
      const study=await compare({model:'dft',atoms:8,tempK:300,site:v},()=>{})
      if(study.runs.some(r=>r.checks.some(c=>!c.pass)))throw Error('DFT checks failed')
      return study
    }
    case 'resist':return computeOhmsLawLengthSweep(.08,.18,.2715,.19)
    case 'balance':case 'junction':case 'bias':{
      const m=solvePNJunction({va:v})
      if(!(m.observables.maxPoissonResV<1e-7&&m.observables.currentConservationErr<1e-3))throw Error('Junction residual outside tolerance')
      return m
    }
    case 'gate':case 'channel':{
      const m=solveDevice(id==='gate'?'Capacitor':'NMOS',{Na:1e16,toxNm:6,vg:v,vgs:v,vds:.1,width:1.2,fabGate:true,fabContacts:true,fabSd:true})
      if(!m.converged||m.spreadMa>Math.max(.002*m.idMa,1e-8))throw Error('Device residual outside tolerance')
      return m
    }
    case 'logic':return solveCmosInverterMNA().vtc
  }
}
self.onmessage=async({data:{id,v}})=>{
  try{self.postMessage({v,result:await solve(id,v)})}
  catch(e){self.postMessage({v,error:String(e)})}
}
