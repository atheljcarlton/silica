import {csrMatVec} from './linalg.js'
import {ORBITAL_LISTS} from './tightBinding.js'
import {buildVolumeField} from './observables.js'

// Local spectral moments and the three-term Lanczos recursion use the same
// sparse Hermitian Hamiltonian and site vector. Both run in the physics worker.
export function spectralProbe(sol,atom,order=48){
  const {N,csr,orbPerAtom}=sol.H,i=atom*orbPerAtom
  const energies=sol.eig.values,center=(energies[0]+energies[N-1])/2
  const half=Math.max((energies[N-1]-energies[0])*.51,1e-8)
  const moments=[],diagonal=[],offDiagonal=[]
  for(const lanczos of [false,true]){
    let q=new Float64Array(N),qi=new Float64Array(N),prev=q.slice(),pi=q.slice(),beta=0
    q[i]=1
    for(let k=0;k<Math.min(order,N);k++){
      const y=new Float64Array(N),yi=new Float64Array(N)
      csrMatVec(csr,q,qi,y,yi)
      if(lanczos){
        let a=0,r=0
        for(let j=0;j<N;j++)a+=y[j]*q[j]+yi[j]*qi[j]
        for(let j=0;j<N;j++){
          y[j]-=a*q[j]+beta*prev[j];yi[j]-=a*qi[j]+beta*pi[j]
          r+=y[j]**2+yi[j]**2
        }
        diagonal.push(a);beta=Math.sqrt(r)
        if(beta<1e-10)break
        offDiagonal.push(beta)
        for(let j=0;j<N;j++){y[j]/=beta;yi[j]/=beta}
      }else{
        moments.push(q[i])
        for(let j=0;j<N;j++){
          y[j]=(k?2:1)*(y[j]-center*q[j])/half-prev[j]
          yi[j]=(k?2:1)*(yi[j]-center*qi[j])/half-pi[j]
        }
      }
      prev=q;pi=qi;q=y;qi=yi
    }
  }
  return {moments,diagonal,offDiagonal,center,half}
}

// Retain each orbital coefficient of the selected eigenvector. The local
// angular reconstruction is an illustrative real-space basis, not ab initio.
export function orbitalState(sol,obs,k,resolution=42){
  const {N,orbPerAtom}=sol.H,{vecRe,vecIm}=sol.eig
  const orbs=ORBITAL_LISTS[sol.modelId]
  const weights=sol.lattice.atoms.map((atom,i)=>{
    const val=orbs.map((o,j)=>{
      const n=(i*orbPerAtom+j)*N+k
      return vecRe[n]**2+vecIm[n]**2
    })
    return val
  })
  const eigenstateSiteProb=weights.map(a=>a.reduce((s,v)=>s+v,0))
  const vol=buildVolumeField('eigenstate',{...obs,eigenstateSiteProb},sol,{resolution})
  const {bounds:b,nx,ny,nz,values}=vol
  let sum=0,max=0
  const dx=(b.xMax-b.xMin)/(nx-1),dy=(b.yMax-b.yMin)/(ny-1),dz=(b.zMax-b.zMin)/(nz-1)
  for(let n=0;n<values.length;n++){
    const X=b.xMin+n%nx*dx,Y=b.yMin+Math.floor(n/nx)%ny*dy,Z=b.zMin+Math.floor(n/(nx*ny))*dz
    let total=0
    for(const a of sol.lattice.atoms){
      const x=X-a.x,y=Y-a.y,z=Z-a.z,r=x*x+y*y+z*z
      if(r>14)continue
      const w=weights[a.id]
      const p=w[1]*x*x+w[2]*y*y+w[3]*z*z
      let d=0
      if(w.length===10)d=15*(w[4]*(x*y)**2+w[5]*(y*z)**2+w[6]*(x*z)**2+w[7]*(x*x-y*y)**2/4+w[8]*(3*z*z-r)**2/12)
      total+=Math.exp(-1.15*r)*(w[0]+(w.length>4?w.at(-1):0)+2.3*p+.6*d)
    }
    values[n]=total;sum+=total;max=Math.max(max,total)
  }
  const norm=Math.max(1e-16,sum*dx*dy*dz)
  for(let i=0;i<values.length;i++)values[i]/=norm
  vol.minVal=0;vol.absMax=vol.maxVal=max/norm
  return vol
}
