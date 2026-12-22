import {routeAndEvaluate,runSimulatedAnnealing} from './floorplanner.js'

const palette=['#52d6c1','#ffb36c','#c99bff','#62bcff','#f98396','#80de84','#face61']
export const pipeline={
  name:'RV32 · five stages',
  blocks:['Fetch','Decode','Execute','Memory','Writeback','I-cache','D-cache','RegisterFile'].map((id,i)=>
    i<5?{id,w:15,h:19,mosfets:[4800,8100,18240,4100,2350][i]}:
    {id,w:27,h:28,words:i===7?32:1024,bits:32}),
  nets:[[0,1],[1,2],[2,3],[3,4],[4,7],[7,1],[0,5],[5,0],[3,6],[6,3],[2,0]].map(([a,b],i)=>({
    id:'bus'+i,from:[['Fetch','Decode','Execute','Memory','Writeback','I-cache','D-cache','RegisterFile'][a],'out'+i],
    to:[['Fetch','Decode','Execute','Memory','Writeback','I-cache','D-cache','RegisterFile'][b],'in'+i],width:32,critical:2}))
}
const valid=(id)=>typeof id==='string'&&/^[\w/-]{1,80}$/.test(id)
const positive=(v,max)=>Number.isInteger(v)&&v>0&&v<=max
// Recursively flatten nested instances. Names at a parent can address a leaf by "group/child".
export function flattenArchitecture(desc,storage='6T'){
  const blocks=[],nets=[],lookup=new Map(),sinks=new Set()
  function visit(d,prefix){
    if(!Array.isArray(d.blocks)||!Array.isArray(d.nets)||prefix.length>100)throw Error('Expected blocks and nets arrays')
    for(const b of d.blocks){
      if(!valid(b.id))throw Error('Use letters, digits, underscores and hyphens in block IDs')
      const id=prefix+b.id
      if(b.blocks){visit(b,id+'/');continue}
      if(lookup.has(id)||!Number.isFinite(b.w)||!Number.isFinite(b.h)||Math.min(b.w,b.h)<3||Math.max(b.w,b.h)>200)throw Error('Invalid size or duplicate block '+id)
      const memory=b.words!==undefined
      if(memory&&(!positive(b.words,16777216)||!positive(b.bits,256)))throw Error('Invalid memory geometry')
      const mosfets=memory?b.words*b.bits*(storage==='6T'?6:68):b.mosfets
      if(!positive(mosfets,1e12))throw Error('Specify a transistor count or words and bits for '+id)
      const scale=memory&&storage!=='6T'?Math.sqrt(68/6):1
      const def={id,label:id,w:b.w*scale,h:b.h*scale,color:palette[blocks.length%7],pins:Object.create(null),mosfets,
        words:b.words,bits:b.bits,storage:memory?storage:null}
      lookup.set(id,def);blocks.push(def)
    }
    for(const n of d.nets){
      const endpoint=a=>{
        if(!Array.isArray(a)||!valid(a[0])||!valid(a[1]))throw Error('Expected [block, port] endpoints')
        return [prefix+a[0],a[1]]
      }
      if(!valid(n.id)||!positive(n.width,256))throw Error('Invalid bus ID or width')
      const from=endpoint(n.from),to=endpoint(n.to)
      if(sinks.has(to.join('.')))throw Error('A pin cannot have two drivers')
      sinks.add(to.join('.'))
      nets.push({id:prefix+n.id,label:prefix+n.id,width:n.width,from,to,critical:Number.isFinite(n.critical)?n.critical:2,signal:prefix+n.id,color:palette[nets.length%7]})
    }
  }
  visit(desc,'')
  if(blocks.length<2||blocks.length>48||!nets.length||new Set(nets.map(n=>n.id)).size!==nets.length||nets.reduce((n,b)=>n+b.width,0)>4096)
    throw Error('Use 2–48 blocks, unique bus IDs and 1–4096 lanes')
  for(const b of blocks){
    for(const [end,x] of [['from',1],['to',0]]){
      const keys=Array.from(new Set(nets.filter(n=>n[end][0]===b.id).map(n=>n[end][1])))
      keys.forEach((k,i)=>{b.pins[k]=[x,(i+1)/(keys.length+1)]})
    }
  }
  if(nets.some(n=>!lookup.has(n.to[0])||!lookup.has(n.from[0])))throw Error('A net references an unknown block')
  return {name:String(desc.name||'Custom layout'),blocks,nets}
}
function named(plan,id,name,algo,base,custom=true){
  const diff=k=>100*(1-plan.metrics[k]/Math.max(1e-9,base[k]))
  return {...plan,custom,id,name,algo,savings:{areaPct:diff('areaMm2'),powerPct:diff('wireEnergyPj'),wirePct:diff('totalWireMm'),speedupPct:-diff('maxClockMhz')}}
}
export function customPlans(desc,storage,seed){
  const {blocks,nets}=flattenArchitecture(desc,storage)
  let edge=0
  const ref=routeAndEvaluate(blocks.map(b=>{
    const x0=edge;edge+=b.w+3
    return {id:b.id,x0,x1:x0+b.w,z0:0,z1:b.h}
  }),blocks,nets)
  const best=timingDriven=>runSimulatedAnnealing(blocks,nets,{timingDriven,seed,iterations:blocks.length>16?60:240})
  return {linear:named(ref,'linear','Linear','Declaration order',ref.metrics),
    annealed:named(best(false),'annealed','Annealed','Area and wirelength',ref.metrics),
    timing:named(best(true),'timing','Timing driven','Critical paths weighted',ref.metrics)}
}
export function relocate(fp,id,dx,dz,base){
  if(![dx,dz].every(Number.isFinite))return null
  const r=fp.placed.map(b=>b.id===id?{...b,x0:b.x0+dx,x1:b.x1+dx,z0:b.z0+dz,z1:b.z1+dz}:b)
  const b=r.find(p=>p.id===id)
  if(!b||r.some(p=>p!==b&&p.x0<b.x1+.25&&p.x1>b.x0-.25&&p.z0<b.z1+.25&&p.z1>b.z0-.25))return null
  return named(routeAndEvaluate(r,fp.blocks,fp.nets,fp.metrics.gateDelayPs,false,false),'manual','Manual','Grid placement · 0.25 clearance',base,!!fp.custom)
}
export const storageCount=(storage)=>92909120-(storage==='6T'?62*16*(32768+16384+8192+1):0)
