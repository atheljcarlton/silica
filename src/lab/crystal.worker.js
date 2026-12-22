import {buildDiamondLattice,applySubstitutions} from '../physics/lattice.js'
import {solveEquilibriumSCF} from '../physics/scf.js'
import {computeObservables,buildValenceProjector,buildVolumeField} from '../physics/observables.js'
import {validateMicroscopicState} from '../physics/validation.js'
import {spectralProbe,orbitalState} from '../physics/probe.js'
import {surface} from './volume.js'

let base,ref,pv,refObs,sol,obs,validation
function pack(vol,threshold){
  vol.surfaces=(vol.meta.signed?[1,-1]:[1]).map(sign=>({sign,threshold,...surface(vol,threshold,sign)}))
  return vol
}
self.onmessage=({data:d})=>{
  try{
    if(d.kind==='solve'){
      base=buildDiamondLattice(d.preset)
      ref=solveEquilibriumSCF(base,d.config)
      pv=buildValenceProjector(ref)
      refObs=computeObservables(ref,ref,pv)
      sol=Object.keys(d.substitutions).length?solveEquilibriumSCF(applySubstitutions(base,d.substitutions),{...d.config,refSiteOcc:ref.nSite}):ref
      obs=sol===ref?refObs:computeObservables(sol,ref,pv)
      validation=validateMicroscopicState(sol,obs)
      self.postMessage({kind:'ready',metrics:{
        energies:obs.energiesRel,occupations:obs.occupations,mu:obs.muRel,mu0:refObs.muRel,
        holes:obs.totalHoles,electrons:obs.totalCondElectrons,gap:obs.ecRef,validation,
        ms:sol.solveMs,delta:obs.diffDensity,nVb:pv.nVb,reference:refObs.electronNumber,actual:obs.electronNumber,
        probe:spectralProbe(sol,d.atom)
      }})
    }else if(d.kind==='field'){
      const volume=d.state!=null?orbitalState(sol,obs,d.state,d.res):buildVolumeField(d.field,obs,sol,{resolution:d.res,orbitalFilter:'px'})
      const comparison=d.compare?buildVolumeField(d.field,refObs,ref,{resolution:d.res,orbitalFilter:'px'}):null
      if(comparison){
        const max=Math.max(volume.absMax,comparison.absMax)
        comparison.absMax=volume.absMax=max
      }
      self.postMessage({kind:'field',id:d.id,vol:pack(volume,d.threshold),ref:comparison?pack(comparison,d.threshold):null})
    }
  }catch(e){self.postMessage({kind:'error',error:e.message})}
}
