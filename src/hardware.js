import {processLabs} from './process.js'
// Each row describes the standard Hack interface and a working reference netlist.
// The visual editor and the HDL editor share a single set of part connections.
export const chips = {}
export const hardware = []
export const bits = s => Object.fromEntries(s ? s.split(',').map(p=>[p.trim().split('[')[0], Number(p.match(/\d+(?=\])/ )?.[0]||1)]) : [])
function add(ch,id,ins,outs,goal,lesson,body='',hint=''){
  const source = 'CHIP '+id+' {\n    IN '+ins.replaceAll(',',', ')+';\n'+(outs?'    OUT '+outs.replaceAll(',',', ')+';\n':'')+'\n    PARTS:\n'+body.trim().split('\n').map(s=>'    '+s.trim()).join('\n')+'\n}'
  const obj = {id,ch,ins:bits(ins),outs:bits(outs),goal,lesson,hint,solution:source,type:ch===1?'mos':'hdl',title:id,xp:ch===1?100:ch<4?125:200}
  hardware.push(obj)
  chips[id]=obj
  return obj
}
const inv=add(1,'Inverter','in','out','Build a circuit that flips its input using two complementary transistors.',
  'A MOSFET is a voltage-controlled switch. Its gate (G) controls the path between source (S) and drain (D). A PMOS conducts when its gate is low. An NMOS conducts when its gate is high.\n\nThe top supply, VDD, provides logic 1. Ground, GND, provides logic 0. Tie the gates together so exactly one switch conducts. Tie the drains together to read the opposite level at OUT. Z means the output is floating. X means the rails are in conflict.\n\nPlace one PMOS in the upper n-well and one NMOS in the lower substrate. Click a gold terminal, then another to connect them. Click the bit beside IN to change its value. Move a device by dragging its body.',
  '', 'Place a PMOS in the upper n-well and an NMOS below. Wire VDD → PMOS S and GND → NMOS S on M1, then switch to M2 to wire IN → both G pads and both D pads → OUT.')
inv.title='CMOS Inverter'
inv.lesson+='\n\nIn this planar process, p+ source and drain implants occupy the upper n-well. The lower n+ pair sits in p-type silicon. Open Process layers and section, choose NMOS, and examine the thin oxide below the gate. Current flows across the narrow channel, perpendicular to the gate stripe. Contacts land outside the channel. The colors identify materials, and the vertical scale is enlarged.\n\nUse M2 for both signal nets. Click IN first, then each G terminal in separate routes. Start each output branch at OUT. A contact for each new plane appears automatically.'
for(const [id,title,goal,lesson,hint] of processLabs){
  const lab=add(1,id,'in','out',goal,lesson,'',hint)
  lab.title=title;lab.physical=true
}
const nand=add(1,'Nand','a,b','out','Place four transistors to make a gate that goes low only when both inputs are high.',
  'Place two PMOS devices across the top and two NMOS devices below. The two PMOS switches form parallel paths from VDD to OUT. Both must turn off before OUT can fall.\n\nMake one series path from OUT through both NMOS switches to GND. The gate of one device in each row takes A. The other pair takes B. Try all four input combinations. This single circuit can implement every Boolean function.',
  '','Join both PMOS sources to VDD and both drains to OUT. On M1 wire GND → S of N1, D of N1 → S of N2 and D of N2 → OUT. Route A and B on M2. Bend B around the A branch. A and B must each drive one P gate and one N gate.')
nand.title='CMOS NAND'
const dff=add(1,'DFF','in','out','Wire nine NAND gates into a master-slave flip-flop that stores a bit on the rising clock edge.',
  'Two NAND gates feeding back into one another can remember a bit. A master latch follows the input while clk is 0. A slave latch copies the master while clk is 1. The inverter provides the opposite clock phase. Each NAND here represents the four MOS devices from the previous lesson.\n\nThe nine NAND gates start unwired. Wire NAND 1 as a clock inverter (clk → nclk), NANDs 2–5 as the master latch, and NANDs 6–9 as the slave latch with cross-coupled feedback (out ↔ qb). The checker simulates both clock phases with the previous state retained. In Hack HDL the clock is implicit and DFF is a primitive.',
  `Nand(a=clk, b=clk, out=nclk);
  Nand(a=in, b=nclk, out=sm);
  Nand(a=sm, b=nclk, out=rm);
  Nand(a=sm, b=mb, out=m);
  Nand(a=rm, b=m, out=mb);
  Nand(a=m, b=clk, out=ss);
  Nand(a=ss, b=clk, out=rs);
  Nand(a=ss, b=qb, out=out);
  Nand(a=rs, b=out, out=qb);`,
  'Wire NAND 1 as an inverter (clk, clk → nclk). Build the master latch with NANDs 2–5 (in/nclk → sm, sm/nclk → rm, sm/mb → m, rm/m → mb) and the slave latch with NANDs 6–9 (m/clk → ss, ss/clk → rs, ss/qb → out, rs/out → qb). Zoom in to read pin names.')
dff.title='D flip-flop'
dff.type='latch'
dff.ins.clk=1
const both='a,b', bus='a[16],b[16]',word='out[16]',input='in[16]'
const seq=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('\n')
const abc='abcdefgh'
add(2,'Not','in','out','Invert a single bit with one NAND gate.','A NAND produces 0 only when both inputs are 1. Feeding the same signal to both pins collapses the two-input truth table to the two rows of an inverter.', 'Nand(a=in, b=in, out=out);','Fan out in to both a and b of one Nand.')
add(2,'And',both,'out','Output 1 only when both inputs are 1.','NAND means negated AND. Put the inversion back at its output. Use an internal wire to pass a result from one part to the next.',`Nand(a=a, b=b, out=n);
Not(in=n, out=out);`)
add(2,'Or',both,'out','Detect whether at least one input is high.', 'De Morgan’s law gives a useful recipe. OR is the NAND of the two inverted inputs. Name each inverted wire separately.',`Not(in=a, out=na);
Not(in=b, out=nb);
Nand(a=na, b=nb, out=out);`)
add(2,'Xor',both,'out','Make a detector for two unequal bits.', 'Exclusive OR is high if exactly one input is high. Use a shared NAND to exclude the case where both inputs are high. Feed that signal into two branches and combine their results.',`Nand(a=a, b=b, out=n);
Nand(a=a, b=n, out=x);
Nand(a=b, b=n, out=y);
Nand(a=x, b=y, out=out);`)
add(2,'Mux',both+',sel','out','Choose a when sel is 0 and b when sel is 1.','A multiplexer routes data. Enable each branch with a different polarity of sel, then combine the enabled branches. This pattern will choose the next value of a register.',`Not(in=sel, out=ns);
And(a=a, b=ns, out=x);
And(a=b, b=sel, out=y);
Or(a=x, b=y, out=out);`)
add(2,'DMux','in,sel',both,'Send in to a or b according to sel.','A demultiplexer steers one input to two destinations. The unselected output must always be 0. Later this becomes the load signal for a whole memory bank.',`Not(in=sel, out=ns);
And(a=in, b=ns, out=a);
And(a=in, b=sel, out=b);`)
for(const op of ['Not','And','Or','Mux']){
  const pins=op==='Not'?input:bus+(op==='Mux'?',sel':'')
  add(2,op+'16',pins,word,'Apply '+op+' across all 16 bits of a Hack word.', 'A bus groups parallel wires. Bit 0 is the least significant bit. Wire each bit to its counterpart.'+(op==='Mux'?' Share a single sel line across all lanes.':' Check the top bit as well as the bottom bit.'),seq(16,i=>op+'('+(op==='Not'?'in=in['+i+']':'a=a['+i+'], b=b['+i+']'+(op==='Mux'?', sel=sel':''))+', out=out['+i+']);'))
}
add(2,'Or8Way','in[8]','out','Reduce eight input lines to one activity bit.', 'A balanced tree of OR gates needs just three levels. Combine pairs of bits, combine those four results, then combine the last pair.',seq(4,i=>'Or(a=in['+i*2+'], b=in['+(i*2+1)+'], out=t'+i+');')+'\nOr(a=t0, b=t1, out=l);\nOr(a=t2, b=t3, out=r);\nOr(a=l, b=r, out=out);')
for(const n of [4,8]){
  const w=n===4?2:3, names=abc.slice(0,n).split(''),sel='sel['+w+']',sub=n===4?'Mux16':'Mux4Way16'
  const lower=n===4?'sel[0]':'sel[0..1]'
  const groups=(demux)=>seq(2,i=>(demux?'D'+sub.replace('16',''):sub)+'('+(demux?'in='+('xy'[i])+', ':'')+names.slice(0,n/2).map((s,j)=>s+'='+names[j+n/2*i]).join(', ')+', sel='+lower+(demux?'':', out='+'xy'[i])+');')
  add(2,'Mux'+n+'Way16',names.map(s=>s+'[16]').join(',')+','+sel,word,'Route one of '+n+' words to the output.', 'The lower selector bits choose the position within a group. The top selector bit chooses which group reaches the output. Selector 0 means a.',groups(false)+'\nMux16(a=x, b=y, sel=sel['+(w-1)+'], out=out);')
  add(2,'DMux'+n+'Way','in,'+sel,names.join(','),'Decode an address into one of '+n+' enable signals.', 'Split the signal into two groups using the highest address bit. Let the low bits select one wire in each group.', 'DMux(in=in, sel=sel['+(w-1)+'], a=x, b=y);\n'+groups(true))
}
add(3,'HalfAdder',both,'sum,carry','Add two bits and expose both result bits.','Binary 1 + 1 equals 10. The sum bit detects difference and the carry bit detects two high inputs.', 'Xor(a=a, b=b, out=sum);\nAnd(a=a, b=b, out=carry);')
add(3,'FullAdder','a,b,c','sum,carry','Include the carry from the previous column.', 'Add a and b, then add c to the low bit. Either half adder can generate the outgoing carry. They cannot both generate one at once.',`HalfAdder(a=a, b=b, sum=s, carry=c1);
HalfAdder(a=s, b=c, sum=sum, carry=c2);
Or(a=c1, b=c2, out=carry);`)
add(3,'Add16',bus,word,'Chain sixteen columns into a ripple-carry adder.','Start with carry 0 at the low end. Each column sends its carry one place left. Hack ignores overflow past bit 15, so 65535 + 1 wraps to zero.',seq(16,i=>'FullAdder(a=a['+i+'], b=b['+i+'], c='+(i?'c'+i:'false')+', sum=out['+i+'], carry=c'+(i+1)+');'))
add(3,'Inc16',input,word,'Increment a 16-bit word by one.', 'Use a constant word with only the low bit set. Hack HDL lets you assign part of a bus to true and the remaining bits to false.', 'Add16(a=in, b[0]=true, b[1..15]=false, out=out);')
add(3,'ALU','x[16],y[16],zx,nx,zy,ny,f,no',word+',zr,ng','Build the arithmetic logic unit and its two status flags.', 'Zero each operand when its z bit is set, then invert when its n bit is set. Choose addition with f=1 or bitwise AND with f=0. Finally invert the output if no=1.\n\nFan out the result into two eight-bit slices and its sign bit. zr is 1 when neither slice has a high bit. ng equals bit 15.',`Mux16(a=x, b=false, sel=zx, out=xx);
Not16(in=xx, out=ix);
Mux16(a=xx, b=ix, sel=nx, out=u);
Mux16(a=y, b=false, sel=zy, out=yy);
Not16(in=yy, out=iy);
Mux16(a=yy, b=iy, sel=ny, out=v);
And16(a=u, b=v, out=bits);
Add16(a=u, b=v, out=sum);
Mux16(a=bits, b=sum, sel=f, out=r);
Not16(in=r, out=nr);
Mux16(a=r, b=nr, sel=no, out=out, out[15]=ng, out[0..7]=lo, out[8..15]=hi);
Or8Way(in=lo, out=l);
Or8Way(in=hi, out=h);
Or(a=l, b=h, out=nz);
Not(in=nz, out=zr);`)
add(4,'Bit','in,load','out','Remember one bit until load goes high.', 'A DFF delays its input by a clock cycle. Put a Mux before it. Feed yesterday’s output back into a so load=0 preserves the value. Hack clock edges are implicit.', 'Mux(a=q, b=in, sel=load, out=d);\nDFF(in=d, out=q, out=out);')
add(4,'Register',input+',load',word,'Store a full word on a single load pulse.', 'Sixteen Bit cells share one load wire. Input is sampled on tick and appears at the output on tock. A read must leave the stored word intact.',seq(16,i=>'Bit(in=in['+i+'], load=load, out=out['+i+']);'))
for(const [id,part,w] of [['RAM8','Register',3],['RAM64','RAM8',6],['RAM512','RAM64',9],['RAM4K','RAM512',12],['RAM16K','RAM4K',14]]){
  const n=w===14?4:8,lo=w===14?12:w-3,upper=lo?'address['+lo+'..'+(w-1)+']':'address'
  const assigns=s=>abc.slice(0,n).split('').map(a=>a+'='+s+a).join(', ')
  add(4,id,input+',load,address['+w+']',word,'Address '+(2**w).toLocaleString('en-US')+' independently writable words.', 'Build a bank of '+n+' '+part+' chips. Decode '+upper+' to steer load to exactly one bank. Use the same selector for the output Mux.'+(lo?' Share the low '+lo+' address bits across every bank.':' A register needs no further address bits.'),
  'DMux'+n+'Way(in=load, sel='+upper+', '+assigns('w')+');\n'+seq(n,i=>part+'(in=in, load=w'+abc[i]+(lo?', address=address[0..'+(lo-1)+']':'')+', out=r'+abc[i]+');')+'\nMux'+n+'Way16('+assigns('r')+', sel='+upper+', out=out);')
}
add(4,'PC',input+',load,inc,reset',word,'Give the instruction pointer a reset, load and increment path.', 'A program counter normally advances by one. A jump loads a new address. Reset takes priority over load, which takes priority over increment. With no controls asserted, preserve the old count.',`Inc16(in=q, out=next);
Mux16(a=q, b=next, sel=inc, out=t);
Mux16(a=t, b=in, sel=load, out=u);
Mux16(a=u, b=false, sel=reset, out=d);
Register(in=d, load=true, out=q, out=out);`)
add(6,'Memory',input+',load,address[15]',word,'Map RAM, the display and the keyboard onto one address bus.','Addresses 0–16383 select RAM. The next 8192 words drive 512 × 256 monochrome pixels. Address 24576 reads the keyboard. Decode address bits 14 and 13. Only RAM and Screen accept writes.',`DMux(in=load, sel=address[14], a=ramLoad, b=ioLoad);
DMux(in=ioLoad, sel=address[13], a=draw, b=unused);
RAM16K(in=in, load=ramLoad, address=address[0..13], out=ram);
Screen(in=in, load=draw, address=address[0..12], out=pixels);
Keyboard(out=key);
Mux16(a=pixels, b=key, sel=address[13], out=io);
Mux16(a=ram, b=io, sel=address[14], out=out);`)
add(6,'CPU','inM[16],instruction[16],reset','outM[16],writeM,addressM[15],pc[15]','Decode Hack instructions and drive the data and address buses.', 'Bit 15 distinguishes a constant from a computation. A-instructions always load A. For a C-instruction, bit 12 selects A or memory, bits 11–6 control the ALU, and bits 5–3 select A, D and memory destinations.\n\nThe low three bits enable jumps for negative, zero and positive results. A jump loads the previous A into PC. Reset puts PC back at 0.',`Not(in=instruction[15], out=isA);
Or(a=isA, b=instruction[5], out=la);
Mux16(a=instruction, b=result, sel=instruction[15], out=aa);
ARegister(in=aa, load=la, out=av, out[0..14]=addressM);
And(a=instruction[15], b=instruction[4], out=ld);
DRegister(in=result, load=ld, out=dv);
Mux16(a=av, b=inM, sel=instruction[12], out=y);
ALU(x=dv, y=y, zx=instruction[11], nx=instruction[10], zy=instruction[9], ny=instruction[8], f=instruction[7], no=instruction[6], out=result, out=outM, zr=z, ng=n);
And(a=instruction[15], b=instruction[3], out=writeM);
Or(a=z, b=n, out=np);
Not(in=np, out=p);
And(a=p, b=instruction[0], out=gt);
And(a=z, b=instruction[1], out=eq);
And(a=n, b=instruction[2], out=lt);
Or(a=gt, b=eq, out=ge);
Or(a=lt, b=ge, out=j);
And(a=j, b=instruction[15], out=jump);
PC(in=av, load=jump, inc=true, reset=reset, out[0..14]=pc);`)
add(6,'Computer','reset','','Connect instruction ROM, CPU and mapped memory. Boot the machine.', 'The PC chooses a ROM instruction. The CPU receives the instruction and a word from Memory. Send its address, data and write-enable lines back to Memory. The test boots a short program and inspects the word written to RAM.',`ROM32K(address=pc, out=code);
CPU(inM=data, instruction=code, reset=reset, outM=value, writeM=write, addressM=addr, pc=pc);
Memory(in=value, load=write, address=addr, out=data);`)
for(const [name,ins,outs] of [['ROM32K','address[15]',word],['Screen',input+',load,address[13]',word],['Keyboard','',word]]){
  chips[name]={id:name,ins:bits(ins),outs:bits(outs)}
}
chips.DRegister=chips.ARegister=chips.Register
export const portName=p=>p.split('[')[0]
export const strip=s=>s.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'')
export function parseParts(source){
  return [...strip(source).matchAll(/(\w+)\s*\(([^)]*)\)\s*;/g)].map(([,type,args],i)=>({
    id:'u'+i,type,pins:args.split(',').filter(s=>s.trim()).map(s=>s.replace(/\s/g,'').split('=')).map(([pin,net])=>({pin,net:net||''}))
  }))
}
export function pinList(type){
  const c=chips[type]
  return c?[...Object.keys(c.ins).filter(x=>x!=='clk'),...Object.keys(c.outs)]:[]
}
export function serialize(lesson,parts){
  return lesson.solution.split('PARTS:')[0]+'PARTS:\n'+parts.map(p=>'    '+p.type+'('+p.pins.filter(t=>t.net).map(t=>t.pin+'='+t.net).join(', ')+');').join('\n')+'\n}'
}
export function startingParts(l,solved=false,keepParts=false){
  const parts=parseParts(l.solution)
  if(!solved){
    // Build-from-scratch course progression:
    // Compact chips (<= 5 parts: Not, And, Or, Xor, Mux, DMux, HalfAdder, FullAdder, Bit, Inc16, PC, Computer)
    // start completely blank so the learner places every component from their built library and wires the entire board.
    // Larger arrays (> 5 parts: DFF, 16-bit buses, ALU, Register, RAM8..16K, Memory, CPU) start 100% unwired.
    if(!keepParts && l.type!=='latch' && parts.length<=5) return []
    for(const p of parts) for(const t of p.pins) if(!['true','false'].includes(t.net)) t.net=''
  }
  return parts
}
export function requiredPartTypes(l){
  if(!l?.solution) return l?.type==='mos'?['PMOS','NMOS']:[]
  return [...new Set(parseParts(l.solution).map(p=>p.type))]
}

// Physical expansions for the memory-mapped devices. They remain built-ins
// at the Hack HDL boundary. ROM is represented as a preloaded word array.
export const peripherals=['Screen','ROM32K','Keyboard'].map(id=>{
  const device=chips[id]
  const body=id==='Keyboard'?'Register(in=false, load=false, out=out);':id==='Screen'?
    'DMux(in=load, sel=address[12], a=l, b=h);\nRAM4K(in=in, load=l, address=address[0..11], out=lo);\nRAM4K(in=in, load=h, address=address[0..11], out=hi);\nMux16(a=lo, b=hi, sel=address[12], out=out);':
    seq(8,i=>'RAM4K(in=false, load=false, address=address[0..11], out=t'+i+');')+'\nMux8Way16('+abc.split('').map((p,i)=>p+'=t'+i).join(', ')+', sel=address[12..14], out=out);'
  return Object.assign(device,{type:'device',title:id,solution:'PARTS:\n'+body})
})
