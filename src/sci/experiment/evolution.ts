import {HBAR_EV_FS,KB_EV_K,buildHamiltonian,TB_MODELS} from '../../physics/tightBinding.js'
import {buildDiamondLattice} from '../../physics/lattice.js'
import {eighHermitian} from '../../physics/linalg.js'
import {type Reference,latticeA,sum} from './model'

// Remove one spin orbital from an otherwise full valence subspace. Orthogonal
// Löwdin representation. The vacancy P_v |seed> propagates under fixed H_KS.
export function vacancy(ref:Reference,seed:number,t:number) {
  const {C,energies,H}=ref
  const coeff=C[seed].slice(0,16),norm=Math.hypot(...coeff)
  const re=coeff.map((a,k)=>a/norm*Math.cos(energies[k]*t/HBAR_EV_FS))
  const im=coeff.map((a,k)=>-a/norm*Math.sin(energies[k]*t/HBAR_EV_FS))
  const transform=(v:number[])=>C.map(row=>v.reduce((a,x,k)=>a+row[k]*x,0))
  const a=transform(re),b=transform(im)
  const hole=new Array(8).fill(0),currents=Array.from({length:8},()=>new Array(8).fill(0))
  for(let i=0;i<a.length;i++){
    hole[i>>2]+=a[i]**2+b[i]**2
    for(let j=0;j<a.length;j++)currents[i>>2][j>>2]+=2*H[i][j]*(b[i]*a[j]-a[i]*b[j])/HBAR_EV_FS
  }
  const occupied=hole.map((x,i)=>ref.site[i]-x)
  return {hole,occupied,currents,norm:sum(hole),energy:coeff.reduce((s,x,k)=>s+energies[k]*(x/norm)**2,0)}
}

// Dilute bulk model, separate from the dense periodic arrays in the DFT panel.
// Nondegenerate parabolic bands. Values and Varshni formula from Ioffe Si archive.
export function neutral(T:number,N:number,donor:boolean) {
  const Nc=3.2e19*(T/300)**1.5,Nv=1.8e19*(T/300)**1.5
  const kt=KB_EV_K*T,Eg=1.17-4.73e-4*T*T/(T+636),level=donor?Eg-.045:.045
  function at(mu:number){
    const n=Nc*Math.exp((mu-Eg)/kt),p=Nv*Math.exp(-mu/kt)
    const ionized=N/(1+(donor?2:4)*Math.exp((donor?mu-level:level-mu)/kt))
    return {T,n,p,level,mu,Eg,ionized,residual:p-n+(donor?1:-1)*ionized}
  }
  let l=-.3,h=Eg+.3
  for(let i=0;i<96;i++){const m=(l+h)*.5;if(at(m).residual>0)l=m;else h=m}
  return at((l+h)*.5)
}

export function molecule(distance:number,antibonding:boolean){
  // Educational two-state LCAO. Slater trial functions with length 1 Å.
  const overlap=(r:number)=>(1+r+r*r/3)*Math.exp(-r)
  const S=overlap(distance),V=TB_MODELS['sp3d5s*'].sk.ss_s*overlap(distance)/overlap(latticeA*Math.sqrt(3)/4)
  const sign=antibonding?-1:1
  const wave=(x:number,y:number)=>(Math.exp(-Math.hypot(x-distance/2,y))+sign*Math.exp(-Math.hypot(x+distance/2,y)))/Math.sqrt(2*Math.PI*(1+sign*S))
  return {wave,S,bonding:V/(1+S),antibonding:-V/(1-S)}
}

// Scale all intersite hopping elements of a nearest-neighbor silicon model.
// Lambda is an explicit interpolation parameter, not a calibrated strain law.
export function bandSweep(lambda:number){
  const cell=buildDiamondLattice({cellType:'primitive',size:[1,1,1]})
  const path=Array.from({length:81},(_,i)=>{
    const u=(i-32)/48
    const k=(u<0?[-u*.75,-u*.75,-u*.75]:[u,0,0]).map(a=>a*2*Math.PI/latticeA)
    const {Hre,Him,N}=buildHamiltonian(cell,{k,modelId:'sp3d5s*'})
    for(let r=0;r<N;r++)for(let c=0;c<N;c++)if(r!==c){Hre[r*N+c]*=lambda;Him[r*N+c]*=lambda}
    const eig=eighHermitian(Hre,Him,N)
    return Array.from(eig.values)
  })
  const valence=Math.max(...path.map(p=>p[3])),conduction=Math.min(...path.map(p=>p[4]))
  return {path,gap:conduction-valence,valence}
}
