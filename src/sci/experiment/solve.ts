import {gunzipSync} from 'fflate'
import {applySubstitutions,buildDiamondLattice} from '../../physics/lattice.js'
import {solveEquilibriumSCF} from '../../physics/scf.js'
import {computeObservables,buildValenceProjector} from '../../physics/observables.js'
import {validateMicroscopicState} from '../../physics/validation.js'
import {spectralProbe} from '../../physics/probe.js'
import {type Solver,type Sample,type Reference,species,sizes,latticeA} from './model'
import {checkSpectrum,occupancyMap,periodicGrid,validation} from './observe'

export function extractReference(raw:Reference[],grids:Float32Array[],site:number):Sample[]{
  const ref=raw[0],target=ref.positions[site],parity=site<4?1:-1
  const wrap=(x:number)=>(x+latticeA*4+.1*latticeA)%latticeA-.1*latticeA
  const image=(r:number[])=>r.map((x,i)=>wrap(target[i]+parity*x))
  const perm=ref.positions.map(r=>ref.positions.findIndex(v=>image(r).every((x,i)=>Math.abs(x-v[i])<1e-6)))
  if(new Set(perm).size!==8||perm.includes(-1))throw Error('Invalid diamond site transformation')
  const reorder=<T,>(a:T[])=>{const out:T[]=[];a.forEach((v,i)=>out[perm[i]]=v);return out}
  return raw.map((r,i)=>{
    const t=performance.now(),N=r.mesh**3,src=grids[i]
    if(src.length!==N*(1+r.gridStates.length))throw Error('Corrupt density grid')
    const grid=(k:number)=>periodicGrid(src.subarray(N*k,N*(k+1)),r.mesh,target,parity)
    const positions=reorder(r.positions.map(v=>image(v).map(x=>x-.375*latticeA)))
    const lattice=buildDiamondLattice({size:[1,1,1]})
    const bonds=lattice.bonds.filter(b=>b.direct).map(b=>[b.i,b.j])
    const valence=occupancyMap(ref,r)
    const atomCount=r.count-32
    const delta=reorder(r.site.map((a,k)=>a-ref.site[k]))
    const charge=reorder(r.site.map((a,k)=>4+(k===0?atomCount:0)-a))
    const checks=[...checkSpectrum(r,r.count),
      validation('SCF flag',r.scf?0:1,0),validation('KS residual',r.residual,5e-4,'eV'),
      validation('Löwdin orthogonality',r.ortho,1e-9),validation('Density integral',r.integralError,.001,'e⁻'),
      validation('Charge neutrality',Math.abs(charge.reduce((a,b)=>a+b)),1e-6,'e'),
      validation('Relaxation energy gain',Math.max(0,-r.relaxationEv),1e-6,'eV')]
    const density=grid(0),stateGrids=Object.fromEntries(r.gridStates.map((k,j)=>[k,grid(j+1)]))
    return {kind:r.species,positions,bonds,charge,delta,checks,raw:r,iterations:r.cycles,
      site:reorder(r.site),weights:r.weights.map(reorder),energies:r.energies.map(e=>e-ref.energies[15]),
      mu:r.mu-ref.energies[15],occ:r.occ,density,stateGrids,
      holes:reorder(valence.holes),reference:reorder(valence.reference),occupied:reorder(valence.occupied),elapsed:performance.now()-t}
  })
}
async function load(name:string){
  const res=await fetch('/reference/'+name)
  if(!res.ok)throw Error('Reference file missing · '+name)
  return res
}
let cached:Promise<[Reference[],Float32Array[]]>|null=null
async function references():Promise<[Reference[],Float32Array[]]>{
  const data:Reference[]=await Promise.all(species.map(async k=>(await load(k+'.json')).json()))
  const grids=await Promise.all(data.map(async r=>{
    const payload=new Uint8Array(await (await load(r.densityFile)).arrayBuffer())
    // Some static servers decode files ending in .gz automatically.
    const bytes=payload[0]===31&&payload[1]===139?gunzipSync(payload):payload
    return new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4)
  }))
  return [data,grids]
}
export const compare:Solver=async(params,progress)=>{
  const {model,atoms,tempK,site}=params
  if(model==='dft'){
    progress('Reading periodic DFT grids')
    const [runs,grids]=await (cached??=references())
    return {params,runs:extractReference(runs,grids,site),gap:runs[0].energies[16]-runs[0].energies[15],
      edges:runs[0].edges,offset:runs[0].energies[15]}
  }
  const base=buildDiamondLattice({size:sizes[atoms],bc:'PBC'})
  const edges=sizes[atoms].map(n=>n*latticeA)
  const runs:Sample[]=[]
  let ref,pv
  for(const kind of species){
    const t=performance.now()
    const lattice=kind==='Si'?base:applySubstitutions(base,{[site]:kind})
    const sol=solveEquilibriumSCF(lattice,{tempK,modelId:model,refSiteOcc:ref?.nSite,
      onIteration:(step:number,res:number)=>progress(kind+' · SCF '+step+' · '+res.toExponential(1)+' V')})
    if(!ref){ref=sol;pv=buildValenceProjector(ref)}
    const obs=computeObservables(sol,ref,pv)
    const weights=Array.from(obs.energiesRel,(_,k)=>Array.from({length:atoms},(_,i)=>{
      let a=0
      for(let j=0;j<sol.H.orbPerAtom;j++){
        const row=(i*sol.H.orbPerAtom+j)*sol.H.N+k
        a+=sol.eig.vecRe[row]**2+sol.eig.vecIm[row]**2
      }
      return a
    }))
    const spectrum={energies:Array.from(obs.energiesRel),occ:Array.from(obs.occupations,x=>x*2),
      mu:obs.muRel,site:Array.from(obs.electronNumber),weights}
    const probe=spectralProbe(sol,site)
    runs.push({...spectrum,kind,positions:lattice.atoms.map(a=>[a.x,a.y,a.z]),
      bonds:lattice.bonds.filter(b=>b.direct).map(b=>[b.i,b.j]),charge:Array.from(obs.totalCharge),
      delta:Array.from(obs.diffDensity),holes:Array.from(obs.holeDensity),occupied:Array.from(obs.actualValenceOcc),
      reference:Array.from(obs.refValenceOcc),iterations:sol.scfHistory.length,
      checks:[...checkSpectrum(spectrum,sol.totalElectrons),...validateMicroscopicState(sol,obs)],
      moments:probe.moments,lanczos:probe.diagonal,elapsed:performance.now()-t})
  }
  return {runs,params,edges,offset:pv.evMax,gap:pv.ecMin-pv.evMax}
}
