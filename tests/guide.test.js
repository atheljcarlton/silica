import test from 'node:test'
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'
const bundle=buildSync({
  stdin:{contents:['meter','course','pointers'].map(module=>"export * from './src/sci/guide/"+module+".ts'").join('\n'),resolveDir:process.cwd()},
  platform:'node',bundle:true,write:false,format:'esm'
})
const {hits,detector,bins,density,area,transmission,interference,field,energy,initial,course,orderLessons,tour}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
test('guided course requires prior concepts and gives every lesson a pointer and experiment',()=>{
  const seen=new Set()
  for(const item of course){
    assert.ok(item.depends.every(x=>seen.has(x)))
    assert.ok(tour[item.id]?.length)
    assert.ok(Number.isFinite(initial(item.id).x))
    assert.ok(item.choices[item.answer])
    seen.add(item.id)
  }
  assert.equal(seen.size,24)
  assert.throws(()=>orderLessons([{id:'a',depends:['b']},{id:'b',depends:['a']}]))
  assert.throws(()=>orderLessons([{id:'a',depends:['unknown']}]))
})
test('count, width, density and area describe exactly the same detection ensemble',()=>{
  assert.deepEqual(hits,detector())
  for(const width of [1,3])assert.equal(bins(width).reduce((a,b)=>a+b),2048)
  for(const n of [384,2048])assert.ok(hits.slice(0,n).filter(([x])=>Math.abs(x-12)<=1.5).length>=n*.4)
  for(const w of [1,2,6,12,24]){
    const n=10000
    let p=0
    for(let i=0;i<n;i++)p+=w/n*density(12-w/2+w*(i+.5)/n)
    assert.ok(Math.abs(area(w)-p)<2e-7)
  }
  assert.equal(area(24),1)
})
test('coherent powers, energy scaling, field sign and barrier transmission limits',()=>{
  assert.equal(interference(0),1)
  assert.ok(interference(180)<1e-28)
  assert.ok(Math.abs(interference(90)-.5)<1e-12)
  assert.equal(energy(6),4*energy(3))
  assert.equal(field(1).field,-.01)
  assert.equal(transmission(.4,0),1)
  assert.equal(transmission(0,1),1)
  assert.ok(Math.abs(transmission(.2,1)-transmission(.20000001,1))<1e-7)
  assert.ok(transmission(.4,4)>0&&transmission(.4,4)<transmission(.4,1))
})
