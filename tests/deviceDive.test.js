import test from 'node:test'
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'
const built=buildSync({entryPoints:['src/sci/guide/deviceDiveModel.ts'],platform:'node',bundle:true,write:false,format:'esm'})
const {solveInverter,solveJunction,solveSilicon,inputFor,section}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].contents).toString('base64'))

test('junction probes distinguish nodes, flux faces and the field integral',()=>{
  const p=inputFor('junction')
  const {state:m,faces,errors}=solveJunction(p)
  assert.equal(faces.length,m.n.length-1)
  assert.ok(errors.gauss<1e-10&&errors.continuity<1e-6)
  assert.ok(Math.abs(m.phi.at(-1)-m.phi[0]-m.observables.vbiAnalytical)<1e-4)
  const i=Array.from(faces).findIndex(x=>Math.abs(x-.185)<1e-4)
  assert.ok(m.diffN[i]>100&&m.driftN[i]<-100&&Math.abs(m.diffN[i]+m.driftN[i])<1e-6)
  const lower=solveJunction({...p,bias:-.45,exponent:15.5})
  const higher=solveJunction({...p,bias:.45,exponent:16.5})
  assert.ok(lower.state.jTotalAcm2<0&&higher.state.jTotalAcm2>0)
  assert.ok(lower.state.observables.wPdeUm>higher.state.observables.wPdeUm)
})
test('MOS probes cross exact device nodes and inversion follows Poisson solution',()=>{
  const p=inputFor('cap')
  const flat=solveSilicon(p),inv=solveSilicon({...p,gate:1})
  const a=section(flat.state,22,true),b=section(inv.state,0,false)
  assert.ok(a.p[0]>1e15&&b.n[22]>b.p[22])
  assert.equal(b.n[22],inv.state.n[22])
  const f=solveSilicon(inputFor('fet'))
  assert.ok(f.state.idMa>1e-4)
  assert.ok(Math.abs(f.along.at(-1)-264)<1e-6)
})
test('inverter KCL closes separately in DC and backward Euler, larger load slows discharge',()=>{
  const p=inputFor('logic')
  const light=solveInverter(p),heavy=solveInverter({...p,load:15})
  assert.ok(light.dc<1e-8&&heavy.dynamic<1e-8)
  assert.deepEqual(light.vtc.vout,heavy.vtc.vout)
  assert.ok(heavy.t.vout[60]>light.t.vout[60])
  assert.ok(Math.min(...light.gain)<-1)
})
