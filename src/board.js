import {labBoard,physicalGoals} from './process.js'
import {semiInitial} from './semiconductors.js'
import {layout,network} from './interconnect.js'
import {chips,portName,startingParts,pinList,parseParts,serialize} from './hardware.js'
export function boardFor(l,solved=false) {
  if(l.type==='semi')return semiInitial(l.id,solved)
  if(l.type==='mos'){
    if(l.physical)return labBoard(l.id,boardFor(chips.Inverter,true),solved)
    if(l.id==='Inverter'){
      if(!solved) return {parts:[],wires:[]}
      return {parts:[{id:'p1',type:'PMOS',x:0,z:-2.125},{id:'n1',type:'NMOS',x:0,z:2.125}],wires:[['VDD','p1.S'],['GND','n1.S'],['in','p1.G',{layer:2}],['in','n1.G',{layer:2}],['out','p1.D',{layer:2}],['out','n1.D',{layer:2}]]}
    }
    if(!solved) return {parts:[],wires:[]}
    return {parts:[{id:'p1',type:'PMOS',x:-2.5,z:-2.5},{id:'p2',type:'PMOS',x:2.5,z:-2.5},{id:'n1',type:'NMOS',x:-2.5,z:2.5},{id:'n2',type:'NMOS',x:2.5,z:2.5}],
      wires:[['p1.S','VDD',{first:'z'}],['p2.S','VDD',{first:'z'}],['n1.S','GND',{first:'z'}],
      ['a','p1.G',{layer:2}],['a','n1.G',{layer:2}],
      ['b','p2.G',{layer:2,bends:[[-4.75,.585],[-4.75,1.95],[2.5,1.95]]}],['b','n2.G',{layer:2,bends:[[-4.75,.585],[-4.75,1.95],[2.5,1.95]]}],
      ['p1.D','out'],['p2.D','out'],['n2.D','out'],['n1.D','n2.S']]}
  }
  if(l.type==='device')return {parts:startingParts(l,true)}
  if(['hdl','latch'].includes(l.type))return {parts:startingParts(l,solved)}
  return {code:solved?l.solution:l.start}
}
export function unwiredBoardFor(l){
  if(l.type==='mos'){
    const ref=boardFor(l,true)
    return {parts:structuredClone(ref.parts),wires:[]}
  }
  if(['hdl','latch'].includes(l.type)) return {parts:startingParts(l,false,true)}
  return boardFor(l,false)
}
export const isMos=p=>p.type==='PMOS'||p.type==='NMOS'
export function circuit(l,b){
  if(l.type==='mos')return layout(l,b)
  const mos=false,simple=false
  const parts=b.parts||[]
  const cols=Math.max(1,Math.ceil(Math.sqrt(parts.length*.84))), rows=Math.ceil(parts.length/cols)
  const dy=parts.some(p=>pinList(p.type).length>8)?5.8:3.9
  const w=mos?(simple?10.6:13.2):Math.max(10.6,cols*5.4+3)
  const d=mos?(simple?8.95:9.4):Math.max(8.95,rows*dy+1.1,(Object.keys(l.ins).length+1)*1.08)
  const pins={},wires=[],groups={}
  const add=(id,x,z,label,net,side,kind,part,index,extra={})=>{
    const pin={id,x,z,label,net,side,kind,part,index,...extra}
    pins[id]=pin
    if(net)(groups[net]??=[]).push(pin)
  }
  for(const [io,s] of [['ins',-1],['outs',1]]){
    const key=Object.keys(l[io])
    key.forEach((name,i)=>{
      const z=(i-(key.length-1)/2)*Math.min(2.1,(d-2)/key.length)
      add(name,s*(w/2-.78),z,name,mos?'':name,s,io==='ins'?'input':'output',null,null,{width:l[io][name]})
    })
  }
  if(mos){
    add('VDD',0,-d/2+.56,'VDD','',-2,'power')
    add('GND',0,d/2-.56,'GND','',2,'power')
  }
  const devices=parts.map((p,i)=>{
    const x=p.x??((i%cols)-(Math.min(cols,parts.length-Math.floor(i/cols)*cols)-1)/2)*5.4
    const z=p.z??(Math.floor(i/cols)-(rows-1)/2)*dy
    if(mos){
      const side=p.type==='PMOS'?-1:1
      add(p.id+'.S',x,z+side*1.36,'S','',2*side,'pad',p.id)
      add(p.id+'.G',x-1.81,z,'G','',-1,'pad',p.id)
      add(p.id+'.D',x+1.81,z,'D','',1,'pad',p.id)
      return {...p,x,z,h:1.57,width:2.4}
    }
    const c=chips[p.type],all=[...p.pins]
    for(const name of pinList(p.type))if(!all.some(t=>portName(t.pin)===name))all.push({pin:name,net:''})
    const inputs=[],outputs=[]
    all.forEach((t,j)=>(c?.outs[portName(t.pin)]?outputs:inputs).push({...t,j}))
    const h=Math.max(1.5,.37*Math.max(inputs.length,outputs.length)+.23)
    for(const [side,list] of [[-1,inputs],[1,outputs]]){
      list.forEach(({pin,net,j},k)=>{
        const primary=p.id+'.'+j,external=pins[portName(net)]
        add(primary,x+side*1.67,z+(k-(list.length-1)/2)*.37,pin,net,side,'pad',p.id,j,{width:c?.[side<0?'ins':'outs']?.[portName(pin)]||1,number:i+1})
        if(external && portName(net)!==net)groups[net].unshift(external)
      })
    }
    return {...p,x,z,width:2.24,h,index:i+1}
  })
  if(!mos){
    for(const [net,group] of Object.entries(groups)){
      const first=group.find(g=>g.side>0&&g.part||g.kind==='input')||group[0]
      for(const item of group)if(item!==first && !(first.part===null&&item.part===null)){
        wires.push({from:first,to:item,net})
      }
    }
  }else for(const [i,[a,bp]] of b.wires.entries()) if(pins[a]&&pins[bp])wires.push({from:pins[a],to:pins[bp],i})
  return {w,d,devices,pins,wires,mos,simple}
}
export function cut(b,pin){
  if(b.wires)return {...b,wires:b.wires.filter(w=>!w.includes(pin.id))}
  return {...b,parts:b.parts.map(p=>p.id!==pin.part?p:{...p,pins:p.pins.map((t,i)=>i===pin.index?{...t,net:''}:t)}),raw:undefined}
}
export function connect(l,b,from,to,style={}){
  if(from.id===to.id)return b
  if(b.wires){
    if(b.wires.some(pair=>pair.includes(from.id)&&pair.includes(to.id)))return b
    return {...b,wires:[...b.wires,[from.id,to.id,style]]}
  }
  if(!from.part&&!to.part)throw Error('Choose a pin on a component.')
  if(!to.part)[from,to]=[to,from]
  const source=p=>p.kind==='input'||p.part&&p.side>0
  if(from.part&&to.part&&source(from)&&source(to))throw Error('Two outputs cannot drive one net.')
  if(!from.part&&source(from)===!!source(to))throw Error('Choose a pin with the opposite direction.')
  const parts=structuredClone(b.parts)
  const set=(p,net)=>{
    if(!p.part)return
    const part=parts.find(q=>q.id===p.part)
    if(!part.pins[p.index])part.pins.push({pin:p.label,net})
    else part.pins[p.index].net=net
  }
  const n=()=> 'wire'+(1+Math.max(0,...parts.flatMap(p=>p.pins.map(t=>Number(t.net?.match(/^wire(\d+)$/)?.[1]||0)))))
  if(!from.part){
    const old=to.net
    if(from.kind==='output'&&old&&old!==from.net&&l.type!=='latch'){
      parts.find(q=>q.id===to.part).pins.push({pin:to.label,net:from.net})
    }else set(to,from.net)
  }else{
    if(!source(from)&&source(to))[from,to]=[to,from]
    if(!source(from)&&!from.net&&!to.net)throw Error('Start at a signal source.')
    let net=from.net||to.net||n()
    if(l.outs[net]&&l.type!=='latch'&&source(from)){
      const part=parts.find(q=>q.id===from.part)
      net=part.pins.find(t=>t.pin===from.label&&t.net&&!l.outs[t.net])?.net||n()
      if(!part.pins.some(t=>t.net===net))part.pins.push({pin:from.label,net})
    }else set(from,net)
    set(to,net)
  }
  return {...b,raw:undefined,parts}
}
export function codeFor(l,b){return b.raw??serialize(l,b.parts)}
export function fromCode(b,raw){
  return {...b,raw,parts:parseParts(raw).map((p,i)=>({...p,x:b.parts[i]?.x,z:b.parts[i]?.z}))}
}
// Reuse the geometry-extracted nets before closing any field-effect channel.
export function simulate(l,b,inputs={},base=layout(l,b)){
  const {find,join}=network()
  for(const k of Object.keys(base.pins))join(k,base.find(k))
  const drives={VDD:1,GND:0,...Object.fromEntries(Object.keys(l.ins).map(s=>[s,inputs[s]||0]))}
  const read=x=>{
    const values=new Set(Object.keys(drives).filter(k=>find(k)===find(x)).map(k=>drives[k]))
    return values.size>1?'X':values.size?[...values][0]:'Z'
  }
  const active=[]
  for(let i=0;i<=b.parts.length;i++){
    let changed=false
    for(const p of b.parts)if(!active.includes(p.id)&&read(p.id+'.G')===Number(p.type==='NMOS')){
      join(p.id+'.S',p.id+'.D')
      active.push(p.id)
      changed=true
    }
    if(!changed)break
  }
  const short=Object.keys(drives).some(k=>read(k)==='X')
  return {out:short?'X':read('out'),short,active,read:k=>read(base.find(k))}
}

function parseSlice(name, defaultWidth = 1) {
  const m = name.match(/^([^[]+)(?:\[(\d+)(?:\.\.(\d+))?\])?$/)
  if (!m) return { base: name, lo: 0, hi: defaultWidth - 1 }
  const lo = m[2] != null ? Number(m[2]) : 0
  const hi = m[3] != null ? Number(m[3]) : m[2] != null ? lo : Math.max(0, defaultWidth - 1)
  return { base: m[1], lo, hi }
}

function evalBuiltinPart(type, ins, mem) {
  const g = k => (ins[k] ?? 0) & 0xffff
  const b = k => (ins[k] ?? 0) & 1
  switch (type) {
    case 'Nand': return { out: 1 - (b('a') & b('b')) }
    case 'Not': return { out: 1 - b('in') }
    case 'And': return { out: b('a') & b('b') }
    case 'Or': return { out: b('a') | b('b') }
    case 'Xor': return { out: b('a') ^ b('b') }
    case 'Mux': return { out: b('sel') ? b('b') : b('a') }
    case 'DMux': return { a: b('sel') ? 0 : b('in'), b: b('sel') ? b('in') : 0 }
    case 'Not16': return { out: (~g('in')) & 0xffff }
    case 'And16': return { out: g('a') & g('b') }
    case 'Or16': return { out: g('a') | g('b') }
    case 'Mux16': return { out: b('sel') ? g('b') : g('a') }
    case 'Or8Way': return { out: (g('in') & 0xff) ? 1 : 0 }
    case 'Mux4Way16': {
      const s = g('sel') & 3
      return { out: [g('a'), g('b'), g('c'), g('d')][s] }
    }
    case 'Mux8Way16': {
      const s = g('sel') & 7
      return { out: [g('a'), g('b'), g('c'), g('d'), g('e'), g('f'), g('g'), g('h')][s] }
    }
    case 'DMux4Way': {
      const s = g('sel') & 3, v = b('in')
      return { a: s === 0 ? v : 0, b: s === 1 ? v : 0, c: s === 2 ? v : 0, d: s === 3 ? v : 0 }
    }
    case 'DMux8Way': {
      const s = g('sel') & 7, v = b('in')
      return {
        a: s === 0 ? v : 0, b: s === 1 ? v : 0, c: s === 2 ? v : 0, d: s === 3 ? v : 0,
        e: s === 4 ? v : 0, f: s === 5 ? v : 0, g: s === 6 ? v : 0, h: s === 7 ? v : 0
      }
    }
    case 'HalfAdder': {
      const s = b('a') + b('b')
      return { sum: s & 1, carry: (s >> 1) & 1 }
    }
    case 'FullAdder': {
      const s = b('a') + b('b') + b('c')
      return { sum: s & 1, carry: (s >> 1) & 1 }
    }
    case 'Add16': return { out: (g('a') + g('b')) & 0xffff }
    case 'Inc16': return { out: (g('in') + 1) & 0xffff }
    case 'ALU': {
      let x = b('zx') ? 0 : g('x')
      if (b('nx')) x = (~x) & 0xffff
      let y = b('zy') ? 0 : g('y')
      if (b('ny')) y = (~y) & 0xffff
      let o = b('f') ? ((x + y) & 0xffff) : (x & y)
      if (b('no')) o = (~o) & 0xffff
      return { out: o, zr: o === 0 ? 1 : 0, ng: (o >> 15) & 1 }
    }
    case 'DFF': return { out: (mem?.val ?? 0) & 1 }
    case 'Bit': return { out: (mem?.val ?? 0) & 1 }
    case 'Register':
    case 'ARegister':
    case 'DRegister': return { out: (mem?.val ?? 0) & 0xffff }
    case 'PC': return { out: (mem?.val ?? 0) & 0xffff }
    case 'RAM8':
    case 'RAM64':
    case 'RAM512':
    case 'RAM4K':
    case 'RAM16K':
    case 'Screen':
    case 'Memory': {
      const addr = g('address')
      return { out: (mem?.ram?.[addr] ?? 0) & 0xffff }
    }
    case 'ROM32K': return { out: (mem?.ram?.[g('address')] ?? 0) & 0xffff }
    case 'Keyboard': return { out: (mem?.val ?? 0) & 0xffff }
    case 'CPU': {
      const aReg = (mem?.a ?? 0) & 0xffff
      const dReg = (mem?.d ?? 0) & 0xffff
      const pc = (mem?.pc ?? 0) & 0x7fff
      const instr = g('instruction')
      const isC = (instr >> 15) & 1
      let x = (instr & 2048) ? 0 : dReg
      let y = (instr & 512) ? 0 : (instr & 4096) ? g('inM') : aReg
      if (instr & 1024) x = (~x) & 0xffff
      if (instr & 256) y = (~y) & 0xffff
      let out = (instr & 128) ? ((x + y) & 0xffff) : (x & y)
      if (instr & 64) out = (~out) & 0xffff
      return { outM: out, writeM: isC && (instr & 8) ? 1 : 0, addressM: aReg & 0x7fff, pc }
    }
    default: return { out: 0 }
  }
}

function nextPartMem(type, ins, mem) {
  const g = k => (ins[k] ?? 0) & 0xffff
  const b = k => (ins[k] ?? 0) & 1
  if (type === 'DFF') return { val: b('in') }
  if (type === 'Bit') return { val: b('load') ? b('in') : (mem?.val ?? 0) & 1 }
  if (type === 'Register' || type === 'ARegister' || type === 'DRegister') {
    return { val: b('load') ? g('in') : (mem?.val ?? 0) & 0xffff }
  }
  if (type === 'PC') {
    const cur = (mem?.val ?? 0) & 0xffff
    const val = b('reset') ? 0 : b('load') ? g('in') : b('inc') ? ((cur + 1) & 0xffff) : cur
    return { val }
  }
  if (/^RAM|Screen|Memory/.test(type)) {
    const ram = { ...(mem?.ram || {}) }
    if (b('load')) ram[g('address')] = g('in')
    return { ram }
  }
  if (type === 'CPU') {
    let a = (mem?.a ?? 0) & 0xffff, d = (mem?.d ?? 0) & 0xffff, pc = (mem?.pc ?? 0) & 0x7fff
    const instr = g('instruction')
    if (b('reset')) return { a, d, pc: 0 }
    if ((instr & 32768) === 0) return { a: instr, d, pc: (pc + 1) & 0x7fff }
    let x = (instr & 2048) ? 0 : d
    let y = (instr & 512) ? 0 : (instr & 4096) ? g('inM') : a
    if (instr & 1024) x = (~x) & 0xffff
    if (instr & 256) y = (~y) & 0xffff
    let o = (instr & 128) ? ((x + y) & 0xffff) : (x & y)
    if (instr & 64) o = (~o) & 0xffff
    const signed = o & 0x8000 ? o - 0x10000 : o
    const nextA = (instr & 32) ? o : a
    const nextD = (instr & 16) ? o : d
    const jump = !!(instr & (signed < 0 ? 4 : signed === 0 ? 2 : 1))
    return { a: nextA, d: nextD, pc: jump ? (a & 0x7fff) : ((pc + 1) & 0x7fff) }
  }
  return mem
}

/**
 * Synchronous, zero-lag live interactive HDL evaluator for the 3D circuit workbench.
 * Evaluates the learner's current HDL parts & wiring against live input bit/bus values,
 * returning per-net values, output port values, and undriven ('Z') detection.
 */
export function simulateHdl(l, b, inputs = {}, seqState = {}) {
  const parts = b?.parts || []
  const nets = {}
  const driven = new Set()
  for (const [k, w] of Object.entries(l.ins || {})) {
    const mask = w >= 16 ? 0xffff : ((1 << w) - 1)
    nets[k] = (inputs[k] ?? 0) & mask
    driven.add(k)
  }
  // Seed sequential feedback nets (e.g. latch feedback in DFF) cleanly from seqState
  if (l.type === 'latch' && seqState.__latch) {
    for (const [k, v] of Object.entries(seqState.__latch)) {
      if (!(k in (l.ins || {}))) { nets[k] = v; driven.add(k) }
    }
  }
  const partInputs = new Map()
  const maxPasses = Math.max(4, Math.min(32, parts.length + 6))
  for (let pass = 0; pass < maxPasses; pass++) {
    let changed = false
    for (const p of parts) {
      const def = chips[p.type]
      if (!def) continue
      const ins = {}
      for (const { pin, net } of p.pins || []) {
        if (!net) continue
        const pName = portName(pin)
        if (!def.ins?.[pName]) continue
        const pW = def.ins[pName]
        const ps = parseSlice(pin, pW)
        const sliceW = ps.hi - ps.lo + 1
        const sliceMask = sliceW >= 16 ? 0xffff : ((1 << sliceW) - 1)
        let val = 0
        if (net === 'true') val = sliceMask
        else if (net === 'false') val = 0
        else {
          const ns = parseSlice(net, l.ins?.[portName(net)] || 16)
          if (!driven.has(ns.base)) continue
          val = ((nets[ns.base] ?? 0) >>> ns.lo) & sliceMask
        }
        ins[pName] = ((ins[pName] ?? 0) & ~(sliceMask << ps.lo)) | ((val & sliceMask) << ps.lo)
      }
      partInputs.set(p.id, ins)
      const outs = evalBuiltinPart(p.type, ins, seqState[p.id])
      for (const { pin, net } of p.pins || []) {
        if (!net || net === 'true' || net === 'false') continue
        const pName = portName(pin)
        if (!def.outs?.[pName]) continue
        const pW = def.outs[pName]
        const ps = parseSlice(pin, pW)
        const ns = parseSlice(net, l.outs?.[portName(net)] || pW)
        const sliceW = ps.hi - ps.lo + 1
        const sliceMask = sliceW >= 16 ? 0xffff : ((1 << sliceW) - 1)
        const val = ((outs[pName] ?? 0) >>> ps.lo) & sliceMask
        const prev = nets[ns.base] ?? 0
        const nextVal = (prev & ~(sliceMask << ns.lo)) | (val << ns.lo)
        if (!driven.has(ns.base) || prev !== nextVal) {
          nets[ns.base] = nextVal
          driven.add(ns.base)
          changed = true
        }
      }
    }
    if (!changed) break
  }

  const outs = {}
  for (const [k, w] of Object.entries(l.outs || {})) {
    const mask = w >= 16 ? 0xffff : ((1 << w) - 1)
    outs[k] = driven.has(k) ? ((nets[k] ?? 0) & mask) : 'Z'
  }
  const readNet = net => {
    if (!net) return 'Z'
    if (net === 'true') return 1
    if (net === 'false') return 0
    const ns = parseSlice(net, 16)
    if (!driven.has(ns.base)) return 'Z'
    const sliceW = ns.hi - ns.lo + 1
    const mask = sliceW >= 16 ? 0xffff : ((1 << sliceW) - 1)
    return ((nets[ns.base] ?? 0) >>> ns.lo) & mask
  }
  const stepClock = () => {
    const next = { ...seqState }
    if (l.type === 'latch') {
      next.__latch = { ...nets }
    }
    for (const p of parts) {
      const ins = partInputs.get(p.id) || {}
      next[p.id] = nextPartMem(p.type, ins, seqState[p.id])
    }
    return next
  }
  return { outs, nets, driven, readNet, stepClock }
}

export function objectives(l,b){
  if(l.type==='mos'){
    if(l.physical){
      const c=layout(l,b)
      return physicalGoals(l,b,c,simulate(l,b,{in:0},c).out===1&&simulate(l,b,{in:1},c).out===0)
    }
    const {find}=layout(l,b),pair=b.parts.length===(l.id==='Inverter'?2:4)&&b.parts.filter(p=>p.type==='PMOS').length===b.parts.length/2
    const has=(part,pin,id)=>find(part.id+'.'+pin)===find(id)
    const inv=l.id==='Inverter'
    const power=pair&&b.parts.every(p=>p.type==='PMOS'?has(p,'S','VDD'):inv?has(p,'S','GND'):true)
    const gates=pair&&Object.keys(l.ins).every(k=>['PMOS','NMOS'].every(t=>b.parts.some(p=>p.type===t&&has(p,'G',k))))
    const out=pair&&b.parts.filter(p=>inv||p.type==='PMOS').every(p=>has(p,'D','out'))
    return inv?[['Place PMOS and NMOS',pair],['Connect power and ground',power],['Wire IN to both gates',gates],['Connect both drains to OUT',out]]:
      [['Place two PMOS and two NMOS',pair],['Wire the parallel pull-up',power&&out],['Connect input pairs A and B',gates],['Complete the series pull-down',pair&&simulate(l,b,{a:1,b:1}).out===0]]
  }
  const all=b.parts.flatMap(p=>p.pins)
  const wiredCount=all.filter(t=>t.net&&!['true','false'].includes(t.net)).length
  const totalSignalPins=all.filter(t=>!['true','false'].includes(t.net)).length
  const reqCount=l.solution?parseParts(l.solution).length:1
  const placedEnough=b.parts.length>=reqCount
  const inKeys=Object.keys(l.ins||{})
  const outKeys=Object.keys(l.outs||{})
  const allWired=placedEnough&&all.length>0&&all.every(t=>t.net)
  const outsStep=outKeys.length>0
    ? ['Connect output pins',all.length>0&&outKeys.every(n=>all.some(p=>portName(p.net)===n))]
    : ['Connect CPU ↔ ROM32K ↔ Memory',allWired]
  return [
    [`Place components (${b.parts.length}/${reqCount})`,placedEnough],
    ['Connect input pins',inKeys.length>0?all.length>0&&inKeys.every(n=>all.some(p=>portName(p.net)===n)):allWired],
    [`Wire all signals (${wiredCount}/${Math.max(1,totalSignalPins)} pins)`,allWired],
    outsStep
  ]
}
export function checkMos(l,b){
  const input=Object.keys(l.ins)
  const rows=Array.from({length:2**input.length},(_,i)=>{
    const x=Object.fromEntries(input.map((s,n)=>[s,i>>(input.length-1-n)&1]))
    const {out}=simulate(l,b,x),expected=Number(!Object.values(x).every(Boolean))
    return {input:Object.entries(x).map(([k,v])=>k.toUpperCase()+'='+v).join('  '),actual:String(out),expected:String(expected),ok:out===expected}
  })
  const {issues}=layout(l,b)
  if(issues.length)return {ok:false,rows,message:issues.join(' · ')}
  if(l.physical){
    const goals=objectives(l,b)
    return {rows,ok:goals.every(g=>g[1])&&rows.every(r=>r.ok),message:goals.find(g=>!g[1])?.[0]||'Check the supply and signal contacts.'}
  }
  const structural=objectives(l,b)[0][1]&&objectives(l,b)[2][1]
  return {rows,ok:structural&&rows.every(r=>r.ok),message:!structural?'Check the device count and gate connections.':rows.some(r=>r.actual==='X')?'A conducting path joins high and low. Inspect the power connections.':'Z means the output has no path to a supply. Check the drains and sources.'}
}
export function checkLatch(b){
  const state={out:0,qb:1,m:0,mb:1},rows=[]
  let stored=0
  for(const input of [0,1,1,0,1,0])for(const clk of [0,1]){
    state.in=input;state.clk=clk
    if(clk)stored=input
    let stable=false
    for(let k=0;k<24;k++){
      let change=false
      for(const p of b.parts){
        const n=Object.fromEntries(p.pins.map(t=>[t.pin,t.net]))
        if(!n.out||!n.a||!n.b||p.type!=='Nand')throw Error('Connect all three pins of each NAND.')
        const v=Number(!(state[n.a]&&state[n.b]))
        if(v!==state[n.out])change=true
        state[n.out]=v
      }
      if(!change){stable=true;break}
    }
    rows.push({input:'in='+input+' clk='+clk,actual:stable?String(state.out):'X',expected:String(stored),ok:stable&&state.out===stored})
  }
  return {rows,ok:rows.every(r=>r.ok)&&b.parts.length===9,message:'Check both feedback loops. The slave must hold its output while clk is 0.'}
}
