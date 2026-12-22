export type Species = 'Si'|'P'|'B'
export const species:Species[]=['Si','P','B']
export const labels = {Si:'Pristine silicon',P:'Phosphorus',B:'Boron'}
export const sizes:Record<number,number[]>={8:[1,1,1],16:[2,1,1],32:[2,2,1],64:[2,2,2]}
export const latticeA=5.431
export type Model='dft'|'sp3d5s*'|'sp3s*'
export type Params={model:Model,atoms:number,site:number,tempK:number}
export type Check={label:string,pass:boolean,measured:string,tolerance:string}
export interface Spectrum {
  energies:number[], occ:number[], mu:number, weights:number[][], site:number[]
}
export interface Reference extends Spectrum {
  C:number[][], H:number[][],fixed:Spectrum|null, positions:number[][], edges:number[],
  species:Species, displacement:number, relaxationEv:number,scan:number[][],gridStates:number[],
  densityFile:string, mesh:number, count:number, basis:string, version:string,sigmaEv:number,
  ortho:number,residual:number,integralError:number,chargeError:number,scf:boolean,cycles:number,
  provenance:Record<string,string>,sha256:string
}
export interface Grid {
  nx:number,ny:number,nz:number,values:Float32Array,
  bounds:{xMin:number,xMax:number,yMin:number,yMax:number,zMin:number,zMax:number}
}
export type Observable='delta'|'density'|'charge'|'holes'|'reference'|'occupied'|'state'
export interface Sample extends Spectrum {
  kind:Species,positions:number[][],bonds:number[][], charge:number[], delta:number[], holes:number[],
  occupied:number[],reference:number[],checks:Check[], iterations:number, elapsed:number,
  density?:Grid, stateGrids?:Record<number,Grid>, raw?:Reference,
  moments?:number[],lanczos?:number[]
}
export interface Study {params:Params,runs:Sample[],gap:number,edges:number[],offset:number}
export type Progress=(status:string)=>void
export type Solver=(params:Params,progress:Progress)=>Promise<Study>
export const sum=(values:ArrayLike<number>)=>Array.from(values).reduce((a,b)=>a+b,0)
export const fields:Record<Observable,string>={delta:'Electron difference Δn',density:'Electrons n',charge:'Net charge Z − n',holes:'Valence deficit',reference:'Full valence band',occupied:'Occupied valence',state:'State probability'}
export const short=(n:number,d=3)=>Math.abs(n)<.5*10**(-d)?(0).toFixed(d):n.toFixed(d)
export const signed=(n:number,d=3)=>(n>0?'＋':'')+short(n,d)
