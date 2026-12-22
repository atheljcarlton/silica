import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {buildSync} from 'esbuild'

const bundle=buildSync({
  stdin:{
    contents:[
      "export * from './src/sci/guide/carrierModel.ts'",
      "export {extractReference} from './src/sci/experiment/solve.ts'",
      "export {neutral} from './src/sci/experiment/evolution.ts'"
    ].join('\n'),
    resolveDir:process.cwd()
  },
  bundle:true,
  platform:'node',
  write:false,
  format:'esm'
})
const {
  fixedDensity,difference,extent,integrate,planeCounts,removeState,localized,extractReference,neutral
}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

const readJson=(name)=>JSON.parse(readFileSync('public/reference/'+name,'utf8'))
const readF32=(name)=>{
  const raw=readFileSync('public/reference/'+name)
  const buf=raw[0]===31&&raw[1]===139?gunzipSync(raw):raw
  return new Float32Array(buf.buffer,buf.byteOffset,buf.byteLength/4)
}
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} vs ${b} (tol ${eps})`)

const rawRefs=['Si','P','B'].map(k=>readJson(k+'.json'))
const rawGrids=['Si','P','B'].map(k=>readF32(k+'.f32.gz'))
const fixedP=readF32('P.fixed.f32.gz')
const fixedB=readF32('B.fixed.f32.gz')
const valence=readF32('Si.valence.f32.gz')

test('fixedDensity, difference, extent and integrate conserve electron counts for P and B substitutions across sublattices',()=>{
  assert.throws(()=>fixedDensity(new Float32Array(10),rawRefs[0],0))
  for(const site of [0,4]){
    const runs=extractReference(rawRefs,rawGrids,site)
    const [host,pRun,bRun]=runs
    const pFixed=fixedDensity(fixedP,host.raw,site)
    const bFixed=fixedDensity(fixedB,host.raw,site)

    // Phosphorus: +1 e- at fixed ions, 0 e- net on pure relaxation, +1 e- total
    const pReplace=difference(pFixed,host.density)
    const pRelax=difference(pRun.density,pFixed)
    const pTotal=difference(pRun.density,host.density)
    near(integrate(pReplace).net,1,1e-3)
    near(integrate(pRelax).net,0,1e-3)
    near(integrate(pTotal).net,1,1e-3)
    assert.ok(integrate(pRelax).gain>0.01&&integrate(pRelax).loss>0.01)
    assert.ok(extent(pTotal)>0)

    // Boron: -1 e- at fixed ions, 0 e- net on pure relaxation, -1 e- total
    const bReplace=difference(bFixed,host.density)
    const bRelax=difference(bRun.density,bFixed)
    const bTotal=difference(bRun.density,host.density)
    near(integrate(bReplace).net,-1,1e-3)
    near(integrate(bRelax).net,0,1e-3)
    near(integrate(bTotal).net,-1,1e-3)
    assert.ok(integrate(bRelax).gain>0.01&&integrate(bRelax).loss>0.01)

    // Mismatched grid dimension throws
    assert.throws(()=>difference(pTotal,{...pTotal,nx:pTotal.nx-1}))
  }
})

test('planeCounts integrates slab gains and losses matching total 3D integral along x, y and z',()=>{
  const runs=extractReference(rawRefs,rawGrids,4)
  const diff=difference(runs[1].density,runs[0].density)
  const total=integrate(diff)
  for(const axis of [0,1,2]){
    const slabs=planeCounts(diff,axis)
    assert.equal(slabs.gain.length,diff.nx-1)
    assert.equal(slabs.loss.length,diff.nx-1)
    const sumGain=Array.from(slabs.gain).reduce((a,b)=>a+b,0)
    const sumLoss=Array.from(slabs.loss).reduce((a,b)=>a+b,0)
    near(sumGain,total.gain,1e-9)
    near(sumLoss,total.loss,1e-9)
    near(sumGain-sumLoss,total.net,1e-9)
    const expectedPeak=Math.max(...slabs.gain,...slabs.loss)
    near(slabs.peak,expectedPeak,1e-12)
  }
})

test('removeState enforces normalization, continuity and distinguishes coherent, mixed and stationary hole evolution',()=>{
  const si=rawRefs[0]
  assert.throws(()=>removeState(si,new Float32Array(128),17,0,'coherent'))

  const seed=4*4+1 // Site 5, p_x orbital
  const c0=removeState(si,valence,seed,0,'coherent')
  const c1=removeState(si,valence,seed,0.35,'coherent')
  const m0=removeState(si,valence,seed,0,'mixed')
  const m1=removeState(si,valence,seed,0.35,'mixed')
  const s0=removeState(si,valence,seed,0,'stationary')
  const s1=removeState(si,valence,seed,0.35,'stationary')

  for(const frame of [c0,c1,m0,m1,s0,s1]){
    near(frame.total,1,2e-5)
    near(frame.hole.reduce((a,b)=>a+b,0),1,1e-8)
    near(frame.out.reduce((a,b)=>a+b,0),0,1e-8)
  }

  // Coherent evolves dynamically with nonzero energy spread and satisfies discrete continuity d(hole)/dt = -out
  assert.ok(c0.spread>1)
  assert.ok(Math.abs(c1.hole[4]-c0.hole[4])>0.2)
  assert.ok(Math.max(...c1.out.map(Math.abs))>0.1)
  const dt=1e-4
  const cMinus=removeState(si,valence,seed,0.35-dt,'coherent')
  const cPlus=removeState(si,valence,seed,0.35+dt,'coherent')
  for(let i=0;i<8;i++){
    const dhdt=(cPlus.hole[i]-cMinus.hole[i])/(2*dt)
    near(dhdt,-c1.out[i],1e-5)
  }

  // Mixed has identical energy spread to coherent, yet strictly zero current and static field/populations
  near(m0.spread,c0.spread,1e-12)
  for(let i=0;i<8;i++){
    assert.equal(m1.out[i],0)
    near(m1.hole[i],m0.hole[i],1e-12)
  }
  let maxMixedDiff=0
  for(let i=0;i<m0.field.values.length;i++)maxMixedDiff=Math.max(maxMixedDiff,Math.abs(m1.field.values[i]-m0.field.values[i]))
  assert.equal(maxMixedDiff,0)

  // Stationary eigenstate has zero energy spread, zero current, and strictly time-independent density
  near(s0.spread,0,1e-12)
  for(let i=0;i<8;i++){
    assert.equal(s1.out[i],0)
    near(s1.hole[i],s0.hole[i],1e-12)
  }
  let maxStatDiff=0
  for(let i=0;i<s0.field.values.length;i++)maxStatDiff=Math.max(maxStatDiff,Math.abs(s1.field.values[i]-s0.field.values[i]))
  assert.equal(maxStatDiff,0)
})

test('localized computes inverse participation ratio, occupation and energy relative to chemical potential',()=>{
  const runs=extractReference(rawRefs,rawGrids,4)
  for(const run of runs){
    for(let k=0;k<run.energies.length;k++){
      const info=localized(run,k)
      assert.ok(info.sites>=1-1e-9&&info.sites<=8+1e-9,`sites out of range: ${info.sites}`)
      near(info.occ,run.occ[k],1e-12)
      near(info.relative,run.energies[k]-run.mu,1e-12)
    }
  }
  // Exact boundary checks on synthetic weights: single-site localized => 1, uniform 8-site => 8
  const synthetic={
    energies:[1.5,2.5],occ:[2,0],mu:2.0,
    weights:[[1,0,0,0,0,0,0,0],[.125,.125,.125,.125,.125,.125,.125,.125]]
  }
  near(localized(synthetic,0).sites,1,1e-12)
  near(localized(synthetic,0).relative,-0.5,1e-12)
  near(localized(synthetic,1).sites,8,1e-12)
  near(localized(synthetic,1).relative,0.5,1e-12)
})

test('bulk thermal neutrality sweeps cleanly from freeze-out through extrinsic plateau to intrinsic runaway',()=>{
  const N=1e15
  const cold=neutral(30,N,true)
  const room=neutral(300,N,true)
  const hot=neutral(800,N,true)
  assert.ok(cold.ionized/N<0.5,'expected donor freeze-out at 30 K')
  assert.ok(room.ionized/N>0.98&&room.p<1e10,'expected extrinsic plateau at 300 K')
  assert.ok(hot.p>N&&hot.n>N,'expected intrinsic runaway at 800 K')
  assert.ok(hot.Eg<room.Eg&&room.Eg<cold.Eg,'Varshni gap must shrink with temperature')
  for(const pt of [cold,room,hot]){
    assert.ok(Math.abs(pt.residual)/N<1e-8,`charge neutrality residual too large at ${pt.T} K`)
  }
})
