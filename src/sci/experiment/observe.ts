import {type Reference,type Sample,type Grid,type Spectrum,type Observable,sum,latticeA} from './model'
export function validation(label:string,x:number,tol:number,unit=''){
  return {label,measured:x.toExponential(2)+' '+unit,tolerance:'≤ '+tol.toExponential(0)+' '+unit,pass:Number.isFinite(x)&&x<=tol}
}
export function occupancyMap(ref:Reference,run:Reference){
  // Explicitly defined model-to-model identification of Löwdin s,px,py,pz labels.
  // This is not a continuum overlap between two different nuclear geometries.
  const N=ref.C.length
  if(N!==run.C.length||N!==32) throw Error('The valence projector needs aligned 8 × (s, p) basis labels')
  const pv=ref.C.map(a=>ref.C.map(b=>a.slice(0,16).reduce((v,c,k)=>v+c*b[k],0)))
  const reference=Array(8).fill(0), occupied=Array(8).fill(0)
  for(let i=0;i<N;i++){
    const site=i>>2
    reference[site]+=2*pv[i][i]
    for(let n=0;n<N;n++){
      const projection=pv[i].reduce((v,c,j)=>v+c*run.C[j][n],0)
      occupied[site]+=run.occ[n]*projection**2
    }
  }
  return {reference,occupied,holes:reference.map((x,i)=>x-occupied[i])}
}
export function dos(s:Spectrum,site:number,range:[number,number],width=.09,count=320){
  return Array.from({length:count},(_,i)=>{
    const e=range[0]+(range[1]-range[0])*i/(count-1)
    let all=0,local=0,occupied=0
    for(let k=0;k<s.energies.length;k++){
      const x=(s.energies[k]-e)/width
      const g=Math.exp(-x*x/2)/(Math.sqrt(2*Math.PI)*width)
      all+=2*g;local+=2*g*s.weights[k][site];occupied+=s.occ[k]*g
    }
    return {e,all,local,occupied}
  })
}
export function checkSpectrum(s:Spectrum,n:number){
  return [validation('Electron count',Math.abs(sum(s.occ)-n),1e-7,'e⁻'),
    validation('Site partition',Math.abs(sum(s.site)-n),1e-6,'e⁻'),
    validation('State normalization',Math.max(...s.weights.map(w=>Math.abs(sum(w)-1))),1e-8)]
}
export const siteField=(r:Sample,field:Observable,k:number)=>field==='state'?r.weights[k]:field==='density'?r.site:r[field]
export function fieldGrid(r:Sample,ref:Sample,field:Observable,k:number):Grid|undefined {
  if(!r.density||!ref.density) return
  if(field==='density')return r.density
  if(field==='state')return r.stateGrids?.[k]
  if(field==='delta')return {...r.density,values:r.density.values.map((x,i)=>x-ref.density!.values[i])}
}
// Translate or invert the whole crystal using a diamond space-group operation.
// The grid is closed by repeating its first periodic sample on each final face.
export function periodicGrid(raw:Float32Array,mesh:number,target:number[],parity:number){
  const n=mesh+1,start=Math.round(mesh/8),offset=start/mesh*latticeA
  const values=new Float32Array(n**3)
  const idx=(i:number,k:number)=>(parity*(i-start-Math.round(target[k]*mesh/latticeA))+mesh*4)%mesh
  for(let z=0;z<n;z++)for(let y=0;y<n;y++){
    const j=mesh*(idx(y,1)+mesh*idx(z,2))
    for(let x=0;x<n;x++)values[x+n*(y+z*n)]=raw[j+idx(x,0)]
  }
  const a=-.375*latticeA-offset,b=a+latticeA
  return {nx:n,ny:n,nz:n,values,bounds:{xMin:a,xMax:b,yMin:a,yMax:b,zMin:a,zMax:b}}
}
