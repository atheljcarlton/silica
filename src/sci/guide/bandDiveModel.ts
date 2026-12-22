import {eighReal} from '../../physics/linalg.js'

// One orthonormal orbital per site. Hopping matrix elements have minus signs.
// Cell j consists of A_j, B_j. Each spin-independent orbital admits two spins.
export type ChainInput = {cells:number, hopping:number, contrast:number, offset:number}
export function couplings({hopping:t, contrast:d}:ChainInput){
  return {inside:t*(1+d), between:t*(1-d)}
}

// Fourier transform of the SAME real-space matrix, now repeated indefinitely.
// theta = ka is the phase advance over one cell. k and -k have equal energy.
export function bulk(p:ChainInput,theta:number){
  const {inside:v,between:w}=couplings(p)
  return Math.hypot(p.offset,v+w*Math.cos(theta),w*Math.sin(theta))
}
export function bandGap(p:ChainInput){
  const {inside:v,between:w}=couplings(p)
  return 2*Math.hypot(p.offset,v-w)
}

// Bloch amplitudes have unit norm per cell. Taking the larger pivot prevents
// cancellation close to a sublattice-polarized band edge.
export function blochWave(p:ChainInput,theta:number,branch:-1|1){
  const {inside:v,between:w}=couplings(p)
  const r=-v-w*Math.cos(theta),i=w*Math.sin(theta)
  const e=branch*bulk(p,theta)
  const a=Math.abs(e+p.offset)>=Math.abs(e-p.offset)
  const re=a?[e+p.offset,r]:[r,e-p.offset]
  const im=a?[0,-i]:[i,0]
  const norm=Math.hypot(...re,...im)
  const touching=norm<1e-12
  if(touching){
    re[0]=branch<0?1:0
    re[1]=1-re[0]
    im.fill(0)
  }else{
    for(let j=0;j<2;j++){re[j]/=norm; im[j]/=norm}
  }
  // Fix the arbitrary global phase by making the first nonzero component real.
  const pivot=Math.abs(re[0])+Math.abs(im[0])>1e-9?0:1
  const phase0=Math.atan2(im[pivot],re[pivot])
  const sites=Array.from({length:2*p.cells},(_,j)=>{
    const angle=Math.floor(j/2)*theta-phase0,u=re[j%2],v=im[j%2]
    return {re:u*Math.cos(angle)-v*Math.sin(angle),im:v*Math.cos(angle)+u*Math.sin(angle),weight:u*u+v*v}
  })
  return {sites,e,touching}
}

export function solveChain(p:ChainInput,electrons:number){
  const n=2*p.cells
  const {inside,between}=couplings(p)
  if(!Number.isInteger(p.cells)||p.cells<1||p.cells>32||!Number.isInteger(electrons)||
    electrons<0||electrons>2*n||!Number.isFinite(inside+between+p.offset)||Math.min(inside,between)<0){
    throw Error('Invalid chain or electron count')
  }
  const H=new Float64Array(n*n)
  const bond=Array.from({length:n-1},(_,i)=>i%2?between:inside)
  for(let j=0;j<n;j++){
    H[j*n+j]=j%2?-p.offset:p.offset
    if(j+1<n)H[j*n+j+1]=H[(j+1)*n+j]=-bond[j]
  }
  const {values,vectors}=eighReal(H,n)
  let residual=0,normError=0
  const density=new Array(n).fill(0)
  const levels=Array.from(values,(e:number,k:number)=>{
    const c=Array.from({length:n},(_,j)=>vectors[j*n+k])
    const sign=c.find(x=>Math.abs(x)>1e-7)!<0?-1:1
    const occ=Math.max(0,Math.min(2,electrons-2*k))
    let norm=0
    const sites=c.map((u,j)=>{
      const hu=u*H[j*n+j]-(j?bond[j-1]*c[j-1]:0)-(j+1<n?bond[j]*c[j+1]:0)
      residual=Math.max(residual,Math.abs(hu-e*u))
      norm+=u*u
      density[j]+=occ*u*u
      return {re:sign*u,im:0,weight:u*u}
    })
    normError=Math.max(normError,Math.abs(1-norm))
    return {e,sites,occ,ends:sites[0].weight+sites[n-1].weight}
  })
  const midpointGap=levels[p.cells].e-levels[p.cells-1].e
  const occupiedGap=electrons===0||electrons===2*n?null:
    levels[Math.floor(electrons/2)].e-levels[Math.floor((electrons-1)/2)].e
  const errorCount=Math.abs(density.reduce((a,b)=>a+b,0)-electrons)
  if(!(Math.max(residual,normError,errorCount)<1e-8))throw Error('Open chain failed eigenstate checks')
  return {H,levels,density,bond,midpointGap,occupiedGap,normError,residual,errorCount}
}

// Gaussian-broadened finite DOS. Integrals are 2N and 2 respectively.
export function spectrum(chain:ReturnType<typeof solveChain>,site:number,energy:number,sigma=.075){
  let total=0,local=0,filled=0
  for(const {e,sites,occ} of chain.levels){
    const g=Math.exp(-.5*((e-energy)/sigma)**2)/(sigma*Math.sqrt(2*Math.PI))
    total+=2*g
    local+=2*g*sites[site].weight
    filled+=occ*g
  }
  return {total,local,filled}
}
