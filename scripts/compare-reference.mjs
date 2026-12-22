import {solveEquilibriumSCF} from '../src/physics/scf.js'
import {buildDiamondLattice,applySubstitutions} from '../src/physics/lattice.js'
import {computeBulkBandStructure} from '../src/physics/tightBinding.js'
import {readFileSync,writeFileSync} from 'node:fs'
const folder=new URL('../public/reference/',import.meta.url)
const read=k=>JSON.parse(readFileSync(new URL(k+'.json',folder)))
const config={modelId:'sp3d5s*',tempK:read('Si').sigmaEv/8.617333262e-5}
const sizes=[],differences=[]
for(const size of [[1,1,1],[2,1,1],[2,2,1],[2,2,2]]){
  const lattice=buildDiamondLattice({size}), ref=solveEquilibriumSCF(lattice,config)
  const atoms=lattice.atoms.length,E=ref.eig.values
  sizes.push({atoms,gap:E[2*atoms]-E[2*atoms-1]})
  if(atoms===8)for(const kind of ['Si','P','B']){
    const sol=kind==='Si'?ref:solveEquilibriumSCF(applySubstitutions(lattice,{0:kind}),{...config,refSiteOcc:ref.nSite})
    if(!sol.converged)throw Error('SCF failed for '+kind)
    const r=read(kind),f=r.fixed||r
    const tb=sol.nSite[0],dft=f.site[0],e=sol.eig.values
    differences.push({kind,tb,dft,delta:tb-dft,tbEdge:e[16]-e[15],dftEdge:f.energies[16]-f.energies[15],
      occupationRMSE:Math.sqrt(f.site.reduce((v,x,i)=>v+(sol.nSite[i]-x)**2,0)/atoms)})
  }
}
const {gapEv,kMinX,directGapEv,effectiveMasses}=computeBulkBandStructure(config.modelId)
const result={description:'Fixed geometry, 8 atoms, Γ, matched smearing. Basis-partitioned populations, no refit.',
  config,sizes,differences,bulk:{gapEv,directGapEv,kMinX,effectiveMasses},targets:{source:'https://www.ioffe.ru/SVA/NSM/Semicond/Si/bandstr.html',gapEv:1.12,ml:.98,mt:.19}}
writeFileSync(new URL('validation.json',folder),JSON.stringify(result,null,2))
console.table(differences)
console.table(sizes)
