import type {Setting} from './meter'
import {analyticalBarrierTransmission} from '../physics/tdse'

// Units are nm, fs and eV. Same illustrative isotropic effective mass as the wave sandbox.
export const hbar = .6582119569
export const massRatio = .19
export const kinetic = .0380998212 / massRatio // ħ² / 2m*
const rate = 2*kinetic/hbar
export type Mode = 'packet'|'pair'|'barrier'
export interface Preparation {
  mode:Mode
  sigma:number
  region:number
  shots:number
  bin:number
  seed:number
  phase:number
  rightWeight:number
  cycles:number
  height:number
  width:number
  energy:number
}
export function prepare(id:string,q:Setting):Preparation {
  return {
    mode:id==='barrier'?'barrier':['wave','phase','amplitude'].includes(id)?'pair':'packet',
    sigma:2.4,region:id==='area'?q.x:3,bin:id==='count'&&q.x?q.x:1,
    shots:id==='detect'&&!q.y?384:2048,seed:29481,
    phase:id==='phase'?q.x:id==='amplitude'?q.y:0,
    rightWeight:id==='amplitude'?q.x**2:.5,
    cycles:id==='wave'?q.x:4,
    energy:.2,height:id==='barrier'?q.x:.4,width:id==='barrier'?q.y:1.5
  }
}

type State = {re:number, im:number, dxRe:number, dxIm:number}
const abs2 = (s:State)=>s.re*s.re+s.im*s.im
const scale = (s:State,n:number):State=>({re:s.re*n,im:s.im*n,dxRe:s.dxRe*n,dxIm:s.dxIm*n})
function add(a:State,b:State):State {
  return {re:a.re+b.re,im:a.im+b.im,dxRe:a.dxRe+b.dxRe,dxIm:a.dxIm+b.dxIm}
}
function sample(s:State){
  return {...s,rho:abs2(s),j:rate*(s.re*s.dxIm-s.im*s.dxRe)}
}
export type Sample = ReturnType<typeof sample>&{left?:State,right?:State,incoherent?:number}

// Closed-form free-particle propagator for a minimum-uncertainty Gaussian.
// x0 and k set the initial center and phase gradient, phase sets a constant rotation.
function gaussian(x0:number,k:number,sigma:number,t:number,phase=0){
  const s=kinetic*t/(hbar*sigma*sigma), variance=sigma*sigma*(1+s*s)
  const center=x0+rate*k*t, magnitude=(2*Math.PI*variance)**(-.25)
  const rotation=phase-.5*Math.atan(s)-kinetic*k*k*t/hbar
  const at=(x:number):State=>{
    const d=x-center,g=d*d/(4*variance),r=magnitude*Math.exp(-g)
    const theta=k*(x-x0)+rotation+s*g
    const re=r*Math.cos(theta),im=r*Math.sin(theta)
    const slope=-d/(2*variance),frequency=k-s*slope
    return {re,im,dxRe:re*slope-im*frequency,dxIm:im*slope+re*frequency}
  }
  return {at,width:Math.sqrt(variance),center}
}

export function horizon(p:Preparation){
  if(p.mode==='barrier')return 2*Math.PI*hbar/p.energy
  if(p.mode==='pair')return 12/(rate*p.cycles*Math.PI/12)
  return 20
}

// The two preparations need not be orthogonal. Their overlap is time independent.
// Normalize the coherent sum once. Compare with a statistical mixture of unit norm.
function pair(p:Preparation,t:number){
  const k=p.cycles*Math.PI/12,sigma=1.4,angle=p.phase*Math.PI/180
  const a=Math.sqrt(1-p.rightWeight),b=Math.sqrt(p.rightWeight)
  const overlap=Math.exp(-18/(sigma*sigma)-2*sigma*sigma*k*k)
  const norm=Math.sqrt(1+2*a*b*overlap*Math.cos(angle))
  const A=gaussian(6,k,sigma,t),B=gaussian(18,-k,sigma,t,angle)
  const at=(x:number):Sample=>{
    const basisA=A.at(x),basisB=B.at(x)
    const left=scale(basisA,a/norm),right=scale(basisB,b/norm)
    const incoherent=a*a*abs2(basisA)+b*b*abs2(basisB)
    return {...sample(add(left,right)),left,right,incoherent}
  }
  return {mode:'pair' as const,at,k,overlap,norm,speed:rate*k,meet:horizon(p)/2}
}

// Real solutions C(z), S(z) for d²ψ/dx² = -q²ψ. S tends to z at E=V.
function basis(q2:number,z:number){
  const q=Math.sqrt(Math.abs(q2))
  return q2===0 ? {c:1,s:z} : q2>0
    ? {c:Math.cos(q*z),s:Math.sin(q*z)/q}
    : {c:Math.cosh(q*z),s:Math.sinh(q*z)/q}
}

// Match ψ and dψ/dx at both faces. Work backwards from a right-going transmitted
// wave with complex coefficient a+ib referenced to the exit face, never add a loss.
function scattering(p:Preparation,t:number){
  const k=Math.sqrt(p.energy/kinetic),q2=(p.energy-p.height)/kinetic
  const l=12-p.width/2,r=12+p.width/2
  const {c,s}=basis(q2,p.width)
  const h=(k*k+q2)*s/(2*k),den=c*c+h*h
  const a=c/den,b=h/den
  const rr=a*c+b*k*s-1,ri=b*c-a*k*s
  const rotation=-p.energy*t/hbar,ct=Math.cos(rotation),st=Math.sin(rotation)
  const rotate=(re:number,im:number,dxRe:number,dxIm:number)=>sample({
    re:re*ct-im*st,im:re*st+im*ct,dxRe:dxRe*ct-dxIm*st,dxIm:dxRe*st+dxIm*ct
  })
  const inside=(x:number)=>{
    const {c,s}=basis(q2,x-r)
    return rotate(a*c-b*k*s,b*c+a*k*s,-a*q2*s-b*k*c,-b*q2*s+a*k*c)
  }
  const at=(x:number):Sample=>{
    if(x>l&&x<r)return inside(x)
    const phi=k*(x-(x<=l?l:r)),u=Math.cos(phi),v=Math.sin(phi)
    if(x<=l){
      const reflectedRe=rr*u+ri*v,reflectedIm=ri*u-rr*v
      return rotate(u+reflectedRe,v+reflectedIm,k*(reflectedIm-v),k*(u-reflectedRe))
    }
    const re=a*u-b*v,im=b*u+a*v
    return rotate(re,im,-k*im,k*re)
  }
  const T=a*a+b*b,R=rr*rr+ri*ri
  const jumps=[l,r].map(x=>{
    const side=at(x),core=inside(x)
    return Math.max(Math.hypot(side.re-core.re,side.im-core.im),
      Math.hypot(side.dxRe-core.dxRe,side.dxIm-core.dxIm)/k)
  })
  return {mode:'barrier' as const,at,T,R,q2,k,l,r,incident:rate*k,jump:Math.max(...jumps),
    exact:analyticalBarrierTransmission(p.energy,p.height,p.width,massRatio)}
}
export function evolve(p:Preparation,t:number){
  if(p.mode==='barrier')return scattering(p,t)
  if(p.mode==='pair')return pair(p,t)
  const state=gaussian(12,0,p.sigma,t)
  const at=(x:number):Sample=>sample(state.at(x))
  return {mode:'packet' as const,at,width:state.width,deltaK:1/(2*p.sigma)}
}
export type Evolution=ReturnType<typeof evolve>

// Composite Simpson quadrature on the wave itself also checks the analytical normalization.
export function integrate(m:Evolution,l:number,r:number,pairs=64){
  const dx=(r-l)/(2*pairs)
  let sum=m.at(l).rho+m.at(r).rho
  for(let i=1;i<2*pairs;i++)sum+=(i%2?4:2)*m.at(l+i*dx).rho
  return sum*dx/3
}

// Same random stream as the introductory detector. Positions at a new t are
// independent preparation ensembles with common random numbers for comparisons.
export function measure(p:Preparation,width:number,center:number){
  let seed=p.seed
  const uniform=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)+.5)/4294967296
  const counts=new Array(24/p.bin).fill(0)
  let seen=0,selected=0
  for(let i=0;i<p.shots;i++){
    const x=12+width*Math.sqrt(-2*Math.log(uniform()))*Math.cos(2*Math.PI*uniform())
    if(x>=0&&x<24){counts[Math.floor(x/p.bin)]++;seen++}
    if(Math.abs(x-center)<=p.region/2)selected++
  }
  return {selected,seen,counts,histogram:counts.map(n=>n/(p.shots*p.bin))}
}

export function verify(m:Evolution){
  if(m.mode==='barrier'){
    let flux=0
    for(let i=0;i<=96;i++)flux=Math.max(flux,Math.abs(m.at(i/4).j/m.incident-m.T))
    return [
      ['Flux balance |R + T − 1|',Math.abs(m.R+m.T-1)],
      ['Boundary jump in ψ or ψ′/k',m.jump],
      ['Largest sampled |j/jᵢₙ − T|',flux],
      ['|T − closed form|',Math.abs(m.T-m.exact)]
    ] as const
  }
  return [
    ['Total probability error on −96 to 120 nm',Math.abs(integrate(m,-96,120,1024)-1)],
    ['24 nm integral change on mesh refinement',Math.abs(integrate(m,0,24,256)-integrate(m,0,24,512))]
  ] as const
}
