import test from 'node:test'
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'

const build=buildSync({entryPoints:['src/sci/guide/waveDiveModel.ts'],bundle:true,platform:'node',write:false,format:'esm'})
const {prepare,evolve,integrate,verify,measure,horizon,kinetic,hbar}=await import('data:text/javascript;base64,'+Buffer.from(build.outputFiles[0].contents).toString('base64'))
const near=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<eps,a+' vs '+b)
const settings={x:3,y:1,site:4}
test('free detection ensemble reproduces the lesson counts and trades initial width for momentum spread',()=>{
  const p=prepare('detect',{...settings,x:12})
  const m=evolve(p,0)
  const experiment=measure(p,m.width,12)
  assert.equal(experiment.counts.reduce((a,b)=>a+b),2048)
  assert.equal(experiment.selected,944)
  near(m.width*m.deltaK,.5)
  for(const sigma of [.9,1.4,2.4,3]){
    const later=evolve({...p,sigma},20)
    near(later.width,Math.hypot(sigma,kinetic*20/(sigma*hbar)))
    for(const [label,error] of verify(later))assert.ok(error<1e-8,label)
  }
})
test('free packets satisfy the local continuity equation and the coherent pair has the expected center node',()=>{
  for(const id of ['detect','phase']){
    const p=prepare(id,{...settings,x:120})
    for(const t of [1.5,horizon(p)/2,horizon(p)]){
      const m=evolve(p,t),dt=.0001
      const change=(integrate(evolve(p,t+dt),10.5,13.5)-integrate(evolve(p,t-dt),10.5,13.5))/(2*dt)
      near(change,m.at(10.5).j-m.at(13.5).j)
      for(const [label,error] of verify(m))assert.ok(error<1e-8,label)
    }
  }
  const p=prepare('phase',{...settings,x:180})
  const t=horizon(p)/2
  near(evolve(p,t).at(12).rho,0)
  const pair=evolve({...p,phase:0},t),peak=pair.at(12)
  near(peak.rho,2*peak.incoherent/(1+pair.overlap))
  near(peak.j,0)
})
test('threshold, classically forbidden and above-barrier scattering conserve flux and match both interfaces',()=>{
  const p=prepare('barrier',settings)
  for(const height of [0,.08,.2,.4,.6])for(const energy of [.08,.2,.4,.6])for(const width of [.5,1,3,5]){
    const run={...p,height,energy,width}
    const m=evolve(run,0),later=evolve(run,1.3)
    near(m.at(11).rho,later.at(11).rho)
    for(const [label,error] of verify(later))assert.ok(error<1e-9,label+' = '+error)
    if(height===0)near(m.T,1)
    if(height===energy)near(m.T,1/(1+energy*width*width/(4*kinetic)))
  }
})
test('the complex field solves the time-dependent Schrödinger equation on either side and inside the barrier',()=>{
  const dx=.0005,dt=.0001
  for(const id of ['detect','phase','barrier']){
    const p=prepare(id,{x:id==='barrier'?.35:45,y:2,site:4})
    const t=horizon(p)/3,m=evolve(p,t)
    for(const x of [7,11.5,12,14.5,18]){
      const center=m.at(x),left=m.at(x-dx),right=m.at(x+dx)
      const before=evolve(p,t-dt).at(x),after=evolve(p,t+dt).at(x)
      const v=id==='barrier'&&Math.abs(x-12)<1?p.height:0
      near(-hbar*(after.im-before.im)/(2*dt),-kinetic*(left.re+right.re-2*center.re)/dx**2+v*center.re,2e-7)
      near( hbar*(after.re-before.re)/(2*dt),-kinetic*(left.im+right.im-2*center.im)/dx**2+v*center.im,2e-7)
    }
  }
})
