import {Clock,parse,unwrap,HDL,getBuiltinChip,loadAsm,compile,VM,Vm,isErr,Err} from './vendor/sim.js'
import {codeFor} from './board.js'
import {strip} from './hardware.js'

function result(r){
  if(isErr(r)){
    const e=Err(r)
    throw Error((e.span?.line?'Line '+e.span.line+' · ':'')+(e.message??e))
  }
  return unwrap(r)
}
const compare=(input,actual,expected)=>({input,actual:String(actual),expected:String(expected),ok:String(actual)===String(expected)})
function vectors(l){
  const keys=Object.keys(l.ins),width=Object.values(l.ins).reduce((a,b)=>a+b,0)
  if(l.id==='CPU')return [7,0xec10,3,0xe090,17,0xe308,0xfc10,0xe305,4,0xea87,0xe310,0xeee8,0xead0,0xe302,15,0xee90,0xe304,0xe311,0xe313,0xe316,0xe300].map((instruction,i)=>({instruction,inM:i+77,reset:+(i===14)}))
  if(l.id==='PC')return [0,2,2,1,7,3,0,1,2,4,5,6].map((v,i)=>({in:[0,1,9,65535,2,55,4,65535,3,7,83,21][i],inc:v>>1&1,load:v&1,reset:v>>2}))
  if(l.ins.load){
    if(l.ins.address){
      const max=2**l.ins.address-1
      const indices=l.id==='Memory'?[0,1,8192,16383,16384,16385,24575,24576]:[...new Set([0,max,1,...Array.from({length:l.ins.address},(_,i)=>1<<i),...Array.from({length:8},(_,i)=>Math.floor(i*(max+1)/8))])]
      return [...indices,...indices.slice().reverse(),...indices,...indices].map((address,i)=>({in:(127+i*799)&65535,load:+(Math.floor(i/indices.length)%2===0),address}))
    }
    return [0,1,1,0,0,1,0,1,0,1].map((load,i)=>({in:l.id==='Bit'?i%2:[0,1,65535,0,1365,32768,17856,0,22,456][i],load}))
  }
  if(width<=8)return Array.from({length:2**width},(_,v)=>Object.fromEntries(keys.map(k=>{const n=v&((1<<l.ins[k])-1);v>>=l.ins[k];return [k,n]})))
  const values=[0,65535,1,32768,32767,0x5555,0xaaaa,0xf00f,42,30000,65534,8192]
  return Array.from({length:l.id==='ALU'?192:64},(_,i)=>Object.fromEntries(keys.map((k,j)=>[k,l.ins[k]===16?i<12?values[(i+j*3)%values.length]:(i*3767+j*2477+i*j*101)&65535:(i>>(l.id==='ALU'?j-2:0))&((1<<l.ins[k])-1)])))
}
const printSignals=obj=>Object.entries(obj).map(([k,v])=>k+'='+v).join(' ')
const clock=()=>Clock.get().eval()
function sample(c,l){
  const vs={}
  for(const k of Object.keys(l.outs))vs[k]=c.out(k).busVoltage&65535
  if(l.id==='CPU'&&!vs.writeM)delete vs.outM
  return printSignals(vs)
}
export async function checkChip(l,b){
  const src=codeFor(l,b)
  const ast=result(HDL.parse(src))
  for(const k of ['ins','outs']){
    if((ast[k]||[]).length!==Object.keys(l[k]).length||ast[k]?.some(t=>l[k][t.pin]!==t.width))throw Error('Restore the original '+(k==='ins'?'input':'output')+' pin names and widths.')
  }
  if(ast.name.value!==l.id||!Array.isArray(ast.parts)||!ast.parts.length)throw Error('Supply the PARTS for CHIP '+l.id+'.')
  const c=result(await parse(src))
  let reference
  const rows=[]
  try{
    if(l.id==='Computer'){
      const rom=c.parts.find(p=>p.name==='ROM32K')
      const ram=c.parts.find(p=>p.name==='Memory')?.ram
      if(!rom||!ram)throw Error('Attach ROM32K and Memory to your CPU.')
      const code=await loadAsm('@2\nD=A\n@3\nD=D+A\n@0\nM=D\n@123\nD=A\n@1\nM=D\n@0\nD=D+M\n@2\nM=D\n@14\n0;JMP')
      code.forEach((v,i)=>rom.at(i).busVoltage=v)
      for(let i=0;i<20;i++){c.eval();c.eval();clock()}
      for(const [i,n] of [5,123,128].entries())rows.push(compare('Boot · RAM['+i+']',ram.at(i).busVoltage,n))
    }else{
      reference=result(await getBuiltinChip(l.id))
      for(const v of vectors(l)){
        for(const t of [reference,c]){
          for(const [k,value] of Object.entries(v))t.in(k).busVoltage=value
          t.eval();if(l.ch>=4)t.eval()
        }
        const input=printSignals(v)
        if(l.id==='ALU'){
          const x=(v.zx?0:v.x)^(v.nx?65535:0),y=(v.zy?0:v.y)^(v.ny?65535:0)
          const out=((v.f?x+y:x&y)^(v.no?65535:0))&65535
          rows.push(compare(input,sample(c,l),printSignals({out,zr:+(out===0),ng:out>>15})))
        }else rows.push(compare(input,sample(c,l),sample(reference,l)))
        if(l.ch>=4){
          clock()
          for(const t of [reference,c]){t.eval();t.eval()}
          rows.push(compare(input+' ↑',sample(c,l),sample(reference,l)))
        }
      }
    }
  }finally{c.remove();reference?.remove()}
  return {ok:rows.every(r=>r.ok),rows,message:'Inspect the first mismatched signal. An arrow marks the value after a clock cycle.'}
}
export async function check(l,b){
  if(l.type==='hdl')return checkChip(l,b)
  return softwareCheck(l,b.code)
}

export const binary=n=>(n&65535).toString(2).padStart(16,'0')
export async function assemble(code){
  const source=strip(code).trim()
  if(!source)throw Error('Enter an instruction first.')
  if(/^[01\s]+$/.test(source)){
    return source.split(/\s+/).map((s,i)=>{
      if(s.length!==16)throw Error('Line '+(i+1)+' needs exactly 16 bits.')
      return parseInt(s,2)
    })
  }
  return loadAsm(source)
}
// Fast architectural executor for the editable ROM. The die inspector uses
// the slower flattened gate network instead and can boot the same words.
export function hack(program){
  const memory=new Int16Array(32768)
  const cpu={a:0,d:0,pc:0,cycles:0}
  function step(){
    const i=program[cpu.pc],addr=cpu.a&32767
    if(i===undefined)return false
    cpu.pc=(cpu.pc+1)&32767;cpu.cycles++
    if((i&32768)===0){cpu.a=i;return true}
    let x=i&2048?0:cpu.d,y=i&512?0:i&4096?memory[addr]:cpu.a
    if(i&1024)x=~x
    if(i&256)y=~y
    let o=i&128?x+y:x&y
    if(i&64)o=~o
    o=o<<16>>16
    if((i&8)&&addr<24576)memory[addr]=o
    if(i&16)cpu.d=o
    if(i&32)cpu.a=o
    if(i&(o<0?4:o===0?2:1))cpu.pc=addr
    return true
  }
  return {step,cpu,get:i=>memory[i],set:(i,v)=>memory[i]=v,dispose:()=>{},program}
}
export async function machine(l,code,fast=false){
  if(l.type==='asm'||l.type==='hack'){
    const words=await assemble(code)
    const m=hack(words);m.output=words.map(binary).join('\n')
    return m
  }
  const src=l.type==='jack'?compile({Main:code}).Main:code
  if(typeof src!=='string')throw Error((src.span?.line?'Line '+src.span.line+' · ':'')+(src.message||'Jack compilation failed'))
  const instructions=result(VM.parse(src)).instructions
  if(!instructions.length)throw Error('Add at least one VM instruction.')
  const vm=result(Vm.build(instructions))
  if(fast)vm.os.sys.wait=()=>{}
  const cpu={cycles:0}
  return {
    cpu,get:i=>vm.RAM.get(i),set:(i,n)=>vm.RAM.set(i,n),
    step(){
      if(vm.os.sys.halted){
        if(vm.os.sys.exitCode)throw Error('Jack OS error '+vm.os.sys.exitCode)
        return false
      }
      if(vm.os.sys.blocked)return null
      vm.step();cpu.cycles++
      cpu.pc=vm.invocation?.opPtr
      return true
    },output:src,vm,dispose:()=>vm.os.dispose()
  }
}
export async function softwareCheck(l,code){
  const rows=[]
  if(l.type==='xml'){
    const clean=s=>s.trim().replace(/>\s+</g,'><').replace(/>\s+/g,'>').replace(/\s+</g,'<').split(/(?=<[^/])/)
    const actual=clean(code),expected=clean(l.solution)
    for(let i=0;i<Math.max(actual.length,expected.length);i++)rows.push(compare('Node '+(i+1),actual[i]??'—',expected[i]??'—'))
  }else if(l.type==='hack'){
    if(!/^[01\s]+$/.test(code)||!code.trim())throw Error('Enter binary words, one instruction per line.')
    const actual=await assemble(code),expected=await assemble(l.source)
    for(let i=0;i<Math.max(actual.length,expected.length);i++)rows.push(compare('ROM['+i+']',actual[i]===undefined?'—':binary(actual[i]),expected[i]===undefined?'—':binary(expected[i])))
  }else{
    for(const [initial,expected] of l.tests){
      const m=await machine(l,code,true)
      try{
        for(const [i,v] of Object.entries(initial))m.set(+i,v)
        let frames=0
        if(l.arcade)m.vm.os.sys.wait=()=>frames++
        for(let i=0;i<(l.steps||12000)&&frames<46;i++)if(!m.step())break
        for(const [i,v] of Object.entries(expected)){
          rows.push(compare((Object.keys(initial).length?'Input '+Object.values(initial).join(', ')+' · ':'')+'RAM['+i+']',m.get(+i),v))
        }
      }finally{m.dispose()}
    }
  }
  return {rows,ok:rows.length>0&&rows.every(r=>r.ok),message:'The output differs from the expected value. Step the program and inspect memory.'}
}

