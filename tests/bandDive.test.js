import test from 'node:test'
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'

const bundle=buildSync({entryPoints:['src/sci/guide/bandDiveModel.ts'],bundle:true,write:false,platform:'node',format:'esm'})
const {solveChain,bulk,bandGap,blochWave,spectrum,couplings}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const equal=(a,b,eps=1e-10)=>assert.ok(Math.abs(a-b)<eps,`${a} ≠ ${b}`)
const p={cells:8,hopping:1,offset:0,contrast:0}

test('pair and open chain agree with the independent standing wave solution',()=>{
  for(const cells of [1,2,5,12]){
    const N=2*cells
    const s=solveChain({...p,cells},N)
    equal(s.errorCount,0)
    equal(s.residual,0)
    equal(s.normError,0)
    s.levels.forEach(({e,sites},j)=>{
      const t=(j+1)*Math.PI/(N+1)
      equal(e,-2*Math.cos(t))
      sites.forEach(({re},i)=>equal(re,Math.sqrt(2/(N+1))*Math.sin((i+1)*t)))
    })
    s.density.forEach(x=>equal(x,1))
  }
})

test('the repeated wave obeys the real-space eigenvalue equation including the phase across cells',()=>{
  for(const offset of [0,.5,1])for(const contrast of [0,.5,-.3])for(const theta of [0,.31,2,Math.PI])for(const branch of [-1,1]){
    const input={...p,offset,contrast}
    const {inside,between}=couplings(input)
    const {sites,e}=blochWave(input,theta,branch)
    equal(sites[0].weight+sites[1].weight,1)
    equal(e,branch*bulk(input,theta))
    for(let j=1;j<sites.length-1;j++)for(const axis of ['re','im']){
      const row=(j%2?-offset:offset)*sites[j][axis]-(j%2?inside:between)*sites[j-1][axis]-(j%2?between:inside)*sites[j+1][axis]
      equal(row,e*sites[j][axis])
    }
  }
})

test('changing termination preserves the crystal but admits end-localized states in the open gap',()=>{
  const a={...p,contrast:.3},b={...p,contrast:-.3}
  equal(bandGap(a),1.2)
  equal(bandGap(a),bandGap(b))
  const A=solveChain(a,16),B=solveChain(b,16)
  assert.ok(A.midpointGap>bandGap(a))
  assert.ok(B.midpointGap<.02)
  assert.ok(B.levels[7].ends>.7)
  assert.ok(solveChain({...b,cells:12},24).midpointGap<B.midpointGap)
})

test('energy integration recovers spin capacity, occupation and local state weights',()=>{
  const s=solveChain({...p,contrast:.3},17)
  let total=0,local=0,filled=0
  for(let k=0;k<6000;k++){
    const d=spectrum(s,0,(k-3000)/1000)
    total+=d.total*.001
    local+=d.local*.001
    filled+=d.filled*.001
  }
  equal(total,32)
  equal(local,2)
  equal(filled,17)
  equal(s.occupiedGap,0)
  assert.equal(s.levels[8].occ,1)
})
