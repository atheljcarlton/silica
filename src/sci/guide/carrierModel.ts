import {HBAR_EV_FS} from '../../physics/tightBinding.js'
import {latticeA,sum,type Grid,type Reference,type Sample} from '../experiment/model'
import {periodicGrid} from '../experiment/observe'
import {vacancy} from '../experiment/evolution'

// The extra fixed-ion fields are calculated at the original sites on the same
// periodic mesh. Translate the *whole* field using the same symmetry as the atoms.
export function fixedDensity(raw:Float32Array,ref:Reference,site:number){
  if(raw.length!==ref.mesh**3)throw Error('Incompatible fixed geometry mesh')
  return periodicGrid(raw,ref.mesh,ref.positions[site],site<4?1:-1)
}
export function difference(after:Grid,before:Grid):Grid{
  if(after.nx!==before.nx)throw Error('Cannot subtract different grids')
  return {...after,values:after.values.map((a,i)=>a-before.values[i])}
}
export function extent(field:Grid){
  let peak=0
  for(const a of field.values)peak=Math.max(peak,Math.abs(a))
  return peak
}
export function integrate(g:Grid){
  const m=g.nx-1,cell=(latticeA/m)**3
  let gain=0,loss=0
  for(let z=0;z<m;z++)for(let y=0;y<m;y++){
    const index=g.nx*(y+g.ny*z)
    for(let x=0;x<m;x++){
      const value=g.values[index+x]*cell
      if(value>0)gain+=value
      else loss-=value
    }
  }
  return {gain,loss,net:gain-loss}
}
export function planeCounts(g:Grid,axis:number){
  // Integrate each one-grid-cell-thick slab. Exclude the duplicated periodic faces.
  const m=g.nx-1,cell=(latticeA/m)**3
  const gain=new Float64Array(m),loss=new Float64Array(m)
  for(let z=0;z<m;z++)for(let y=0;y<m;y++)for(let x=0;x<m;x++){
    const i=axis===0?x:axis===1?y:z
    const v=g.values[x+g.nx*(y+g.ny*z)]*cell
    if(v>=0)gain[i]+=v
    else loss[i]-=v
  }
  return {gain,loss,peak:Math.max(...gain,...loss,1e-12)}
}
export type Removal='coherent'|'mixed'|'stationary'
export function removeState(ref:Reference,orbitals:Float32Array,seed:number,t:number,mode:Removal){
  const cells=ref.mesh**3
  if(orbitals.length!==16*cells)throw Error('Incompatible signed wave data')
  const a=ref.C[seed].slice(0,16),norm=Math.hypot(...a)
  const coeff=a.map((x,k)=>mode==='stationary'?Number(k===15):x/norm)
  const phase=coeff.map((_,k)=>-(ref.energies[k]-ref.energies[15])*t/HBAR_EV_FS)
  const re=phase.map((v,i)=>Math.cos(v)*coeff[i]),im=phase.map((v,i)=>Math.sin(v)*coeff[i])
  const wave=new Float32Array(cells)
  // Keep amplitudes signed until the final reduction. For the incoherent
  // ensemble, diagonal occupations agree but phase cross terms are absent.
  for(let i=0;i<cells;i++){
    let cr=0,ci=0,diagonal=0
    for(let k=0;k<16;k++){
      const value=orbitals[k*cells+i]
      cr+=value*re[k];ci+=value*im[k];diagonal+=(value*coeff[k])**2
    }
    wave[i]=mode==='mixed'?diagonal:cr*cr+ci*ci
  }
  const field=periodicGrid(wave,ref.mesh,[0,0,0],1)
  const v=vacancy(ref,seed,t)
  const hole=mode==='coherent'?v.hole:ref.site.map((_,i)=>sum(coeff.map((c,k)=>c*c*ref.weights[k][i])))
  const out=mode==='coherent'?v.currents.map(sum):hole.map(()=>0)
  const mean=sum(coeff.map((c,k)=>c*c*ref.energies[k]))
  const spread=Math.sqrt(sum(coeff.map((c,k)=>c*c*(ref.energies[k]-mean)**2)))
  const total=integrate(field).net
  if(Math.abs(total-1)>2e-5||Math.abs(sum(hole)-1)>1e-8||Math.abs(sum(out))>1e-8)throw Error('Normalization or continuity failed')
  return {field,hole,out,spread,total,coeff,phase,mode,t,seed}
}
export type RemovalFrame=ReturnType<typeof removeState>
export function localized(run:Sample,k:number){
  const sumSquares=sum(run.weights[k].map(v=>v*v))
  return {sites:1/sumSquares,occ:run.occ[k],relative:run.energies[k]-run.mu}
}
