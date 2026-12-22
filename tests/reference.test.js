import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {buildSync} from 'esbuild'
import {buildFullDie} from '../src/fullDie.js'
import {buildAllFloorplans} from '../src/floorplanner.js'
import {customPlans,pipeline,relocate} from '../src/architecture.js'

const bundle=buildSync({entryPoints:['src/sci/experiment/solve.ts'],platform:'node',bundle:true,write:false,format:'esm'})
const {extractReference,compare}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const read=name=>readFileSync(new URL('../public/reference/'+name,import.meta.url))
const raw=['Si','P','B'].map(s=>JSON.parse(read(s+'.json')))
const grids=raw.map(r=>{const bytes=gunzipSync(read(r.densityFile));return new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4)})
const total=a=>a.reduce((s,v)=>s+v,0)
test('PySCF snapshots are neutral, normalized and solve their exported effective Hamiltonian',()=>{
  raw.forEach((r,i)=>{
    assert.equal(createHash('sha256').update(read(r.densityFile)).digest('hex'),r.sha256)
    assert.equal(r.count,[32,33,31][i])
    assert.ok(r.scf&&r.integralError<1e-5&&r.residual<5e-4&&r.ortho<1e-9)
    const n=r.mesh**3
    for(let k=0;k<=r.gridStates.length;k++){
      const norm=total(grids[i].subarray(n*k,n*(k+1)))*r.edges[0]**3/n
      assert.ok(Math.abs(norm-(k===0?r.count:1))<1e-5)
    }
    for(let j=0;j<r.H.length;j++)for(let k=0;k<r.H.length;k++){
      assert.ok(Math.abs(r.H[j][k]-r.H[k][j])<1e-10)
      const x=r.H[j].reduce((a,h,l)=>a+h*r.C[l][k],0)
      assert.ok(Math.abs(x-r.C[j][k]*r.energies[k])<1e-7)
    }
    if(i)assert.ok(r.relaxationEv>0&&r.scan.some(v=>Math.abs(v[0]-r.displacement)<.001))
  })
})
test('All eight substitution-site symmetries preserve charge, hole projection and periodic density',()=>{
  for(let i=0;i<8;i++){
    const runs=extractReference(raw,grids,i)
    for(const [j,r] of runs.entries()){
      assert.ok(r.checks.every(c=>c.pass))
      assert.equal(r.site[i],raw[j].site[0])
      assert.ok(Math.abs(total(r.delta)-[0,1,-1][j])<1e-7)
      assert.ok(r.holes.every(v=>v>-1e-8))
      const {values,nx}=r.density
      for(let k=0;k<values.length;k+=nx)assert.equal(values[k],values[k+nx-1])
    }
    assert.ok(total(runs[2].holes)>=.99999)
  }
})
test('The same three-species comparison converges under the interactive tight binding solver',async()=>{
  const {runs}=await compare({model:'sp3d5s*',atoms:8,tempK:300,site:4},()=>{})
  for(const r of runs)assert.ok(r.checks.every(c=>c.pass),JSON.stringify(r.checks.filter(c=>!c.pass)))
  assert.ok(runs[1].mu>runs[0].mu&&runs[2].mu<runs[0].mu)
  assert.ok(total(runs[2].holes)>.99)
})
test('All NAND inputs and each full-width bus have drivers, contiguous segments and end vias',()=>{
  const die=buildFullDie({})
  const sinks=[...die.wires.map(w=>w.to+'-'+w.k),...die.terminals.filter(t=>t.k!==2).map(t=>t.cell+'-'+t.k)]
  assert.equal(sinks.length,die.cells.length*2)
  assert.equal(new Set(sinks).size,sinks.length)
  const fp=buildAllFloorplans().harvard
  for(const p of [fp,customPlans(pipeline,'6T',1337).annealed,relocate(fp,'ROM32K',-3,0,fp.metrics)]){
    assert.equal(p.metrics.totalVias,p.vias.length)
    let length=0
    for(const n of p.nets)for(let b=0;b<n.width;b++){
      const match=t=>t.netId===n.id&&t.bit===b
      const [a,z]=p.terminals.filter(match)
      let pin=a
      for(const s of p.routes.filter(match)){
        assert.equal(pin.x,s.x0);assert.equal(pin.z,s.z0)
        assert.ok(s.x0===s.x1||s.z0===s.z1)
        length+=Math.abs(s.x1-s.x0)+Math.abs(s.z1-s.z0)
        pin={x:s.x1,z:s.z1}
      }
      assert.equal(pin.x,z.x);assert.equal(pin.z,z.z)
      for(const t of [a,z])assert.ok(p.vias.some(v=>v.x===t.x&&v.z===t.z&&v.fromLayer==='M2'))
    }
    assert.ok(Math.abs(length*.1-p.metrics.totalWireMm)<1e-8)
  }
})

const evolutionBundle=buildSync({entryPoints:['src/sci/experiment/evolution.ts'],platform:'node',bundle:true,write:false,format:'esm'})
const {vacancy,neutral,bandSweep,molecule}=await import('data:text/javascript;base64,'+Buffer.from(evolutionBundle.outputFiles[0].contents).toString('base64'))
import {solvePNJunction} from '../src/physics/continuum.js'
import {solveDevice} from '../src/physics/transport2d.js'
test('DFT-derived valence vacancy obeys local continuity and conserves one hole',()=>{
  const dt=1e-6
  for(const t of [0,.033,.6,2,5]){
    const r=vacancy(raw[0],1,t),plus=vacancy(raw[0],1,t+dt),minus=vacancy(raw[0],1,t-dt)
    assert.ok(Math.abs(r.norm-1)<1e-10)
    assert.ok(Math.abs(total(r.occupied)-31)<1e-8)
    for(let i=0;i<8;i++)assert.ok(Math.abs((plus.hole[i]-minus.hole[i])/(2*dt)+total(r.currents[i]))<1e-6)
  }
})
test('Ionization solves neutrality for both signs and separates freeze-out and intrinsic regimes',()=>{
  for(const donor of [false,true]){
    const cold=neutral(20,1e15,donor),room=neutral(300,1e15,donor),hot=neutral(900,1e15,donor)
    assert.ok(cold.ionized<room.ionized*.01&&room.ionized>9.8e14)
    assert.ok(hot.n>1e15&&hot.p>1e15)
    for(const v of [cold,room,hot])assert.ok(Math.abs(v.residual)<1e-10*Math.max(v.p,v.n))
  }
})
test('Orbital parity and nearest-neighbor dispersion respond to coupling',()=>{
  const d=molecule(2.352,true)
  assert.equal(d.wave(0,0),0);assert.ok(d.S>molecule(6,true).S)
  const b=bandSweep(1)
  assert.ok(b.gap>1&&b.gap<1.2)
  assert.ok(bandSweep(.1).gap<b.gap)
})
test('PN steady state balances drift and diffusion, implicit relaxation conserves total current',()=>{
  let previous=solvePNJunction({})
  const peak=previous.diffN.indexOf(Math.max(...previous.diffN))
  assert.ok(Math.abs(previous.driftN[peak])>1)
  assert.ok(previous.driftN.every((d,i)=>Math.abs(d+previous.diffN[i])<1e-6))
  let first
  for(let i=0;i<8;i++){
    const r=solvePNJunction({va:.4,dtPs:10,previous})
    assert.ok(r.observables.maxPoissonResV<1e-7)
    assert.ok(r.observables.currentConservationErr<1e-3)
    if(!i)first=r.jTotalAcm2
    previous=r
  }
  assert.ok(previous.jTotalAcm2<first)
})
test('MOS capacitor solution is flat at zero, depletes and inverts at the center under positive bias',()=>{
  for(const vg of [0,.4,1.4]){
    const r=solveDevice('Capacitor',{vg,toxNm:6,Na:5e16})
    assert.ok(r.converged)
    if(vg===0)assert.ok(Math.abs(r.p[22]/5e16-1)<1e-6)
    else if(vg===.4)assert.ok(r.p[22]<1e14&&r.n[22]<1e14)
    else assert.ok(r.n[22]>5e16&&r.n[22]>r.n[0])
  }
})
