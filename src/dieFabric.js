// Hierarchical interconnect compiler. All positions are in die coordinates.
// A point carries a sampled voltage and physical landing height. Vias own both heights.
export const BIT_INPUTS = [['load','load'],[15,0],[1,1],['in','load'],[3,3],[2,2],[4,4],[5,6],
  ['clk','clk'],[7,8],[9,8],[9,12],[10,11],[11,'clk'],[13,'clk'],[13,16],[14,15]]
export const height = c => Math.max(.0007,Math.min(.035,Math.min(c.cw,c.ch)*.24))
export function contact(c,k,cpu=false) {
  const o=k===2
  return {x:c.x+(o?0:k===0?-.22:.22)*c.cw,z:c.z-(o?0:.34)*c.ch,
    y:cpu?(o?.195:.135):.018+height(c)*(o?2.15:1.48),v:o?c.valOut:k?c.valB:c.valA}
}
const supply = {clk:0,VDD:1,GND:0,reset:0}
export function fabric(fp,die,frust,leaf,routes,vias) {
  const st=die.stats()
  const pads=new Map(fp.terminals.map(t=>[t.block+'.'+t.pin+t.bit,t]))
  const root=(block,pin,bit=0)=>{
    const t=pads.get(block+'.'+pin+bit)
    if(t) return {...t,y:.295,v:(st[t.signal]>>bit)&1}
    const box=fp.blockMap[block]
    const i=['VDD','GND','clk','reset','load','in'].indexOf(pin)
    return {x:box.x0+box.w*(.05+i*.07+bit*.008),z:box.z0+.02,y:.295,v:supply[pin]||0,pin,bit}
  }
  function visible(x,z,u=x,w=z) {
    return Math.max(x,u)>=frust.visX0 && Math.min(x,u)<=frust.visX1 &&
      Math.max(z,w)>=frust.visZ0 && Math.min(z,w)<=frust.visZ1
  }
  function wire(a,b,width,color='#9ea4cc',hot=false,level=.24) {
    const active=a.v, upper=level+width*1.8
    const route=(x0,z0,x1,z1,y,layer)=>{
      if(visible(x0,z0,x1,z1)) routes.push({x0,z0,x1,z1,y,width,layer,active,hot,color,netId:a.netId||b.netId,bit:a.bit??b.bit})
    }
    const via=(x,z,y0,y1)=>{
      if(Math.abs(y1-y0)>1e-8&&visible(x,z)) vias.push({x,z,y0,y1,width,active,hot,netId:a.netId||b.netId,bit:a.bit??b.bit})
    }
    via(a.x,a.z,a.y,level)
    route(a.x,a.z,b.x,a.z,level,1)
    if(a.z!==b.z){
      via(b.x,a.z,level,upper)
      route(b.x,a.z,b.x,b.z,upper,2)
      via(b.x,b.z,upper,b.y)
    }else via(b.x,b.z,level,b.y)
  }
  function rails(c,cpu,power) {
    const h=cpu?.05:height(c), w=Math.min(c.cw,c.ch)*.032
    const metal=cpu?.195:.018+h*2.15, diffusion=cpu?.08:.018+h*.85
    const at=(u,v,y,value=0)=>({x:c.x+c.cw*u,z:c.z+c.ch*v,y,v:value})
    const out=contact(c,2,cpu)
    // Two p-channel drains share Y. Left n-channel drain also lands on Y.
    for(const [x,z] of [[-.10,-.23],[.10,-.23],[-.34,.23]])
      wire(at(x,0,metal,out.v),at(x,z,diffusion),w,'#9cafff',false,metal)
    // Separate diffusion islands joined by the internal n-stack strap.
    wire(at(-.10,.23,diffusion,c.valB?0:c.valA?out.v:0),at(.10,.23,diffusion),w,'#88b5df',false,metal)
    for(const [name,v,z] of [['VDD',1,-1],['GND',0,1]]) {
      const left=at(-.4,z*.46,metal,v),right=at(.4,z*.46,metal,v)
      const col=v?'#fa9778':'#67bada'
      wire(left,right,w,col,false,metal)
      for(const x of v?[-.34,.34]:[.34])
        wire(at(x,z*.46,metal,v),at(x,z*.23,diffusion),w,col,false,metal)
      if(power) wire(power[name],left,w,col,false,metal+h*.9)
    }
  }
  function cpu(box) {
    // Route EVERY real external CPU signal terminal (inM, instruction, reset, pc, outM, addressM, writeM)
    // directly between the M3/M4 landing pad and its exact internal CMOS NAND pin — skipping VDD/GND/clk
    // bulk supply lines so they never rain vertical clutter across the ALU!
    for(const t of die.terminals){
      if(t.pin==='VDD'||t.pin==='GND'||t.pin==='clk') continue
      const c=die.cells[t.cell]
      if(!c||!Number.isFinite(c.x)||!Number.isFinite(c.z)) continue
      const pin=contact(c,t.k,true),pad=root(box.id,t.pin,t.bit)
      const a=t.k===2?pin:pad,b=t.k===2?pad:pin
      wire(a,b,.015,pad.color,c.toggled && t.k===2,.275)
    }
    if(frust.pxPerUnit>28) {
      // Local intra-cell diffusion contacts and standard-cell VDD/GND straps (clean, no full-die vertical rain)
      for(const c of die.cells) if(Number.isFinite(c.x)&&Number.isFinite(c.z)&&visible(c.x-c.cw,c.z-c.ch,c.x+c.cw,c.z+c.ch)) rails(c,true,null)
    }
  }
  function ports(node) {
    const {x0,z0,x1,z1,domain,addrSpan,kind,bitIdx}=node
    const w=x1-x0,h=z1-z0, unit=Math.min(w,h)
    const width=Math.min(.03,.005*unit), y=.018+Math.min(.16,unit*.155)
    const addr=domain==='Custom'?0:domain==='ROM32K'?st.pc:st.addrM
    const val=word(domain,node.addrBase+(addr&(addrSpan-1)))
    const count=kind==='Bit'?1:16
    const map={width,y}
    const add=(pin,i,v,slot)=>{
      const t={x:x0+w*(.045+slot/56),z:z0+h*(.004+slot*.00043),v,y,bit:i,pin}
      map[pin+i]=t
      if(node.depth===1){
        const src=root(domain,pin,i)
        if(pin==='out')wire(t,src,width,src.color,false,y)
        else wire(src,t,width,src.color,false,y)
      }
    }
    for(let i=0;i<count;i++){
      const b=count===1?bitIdx:i
      add('out',i,(val>>b)&1,i)
      add('in',i,domain==='ROM32K'||domain==='Custom'?0:(domain==='Keyboard'?st.key:st.outM)>>b&1,i+16)
    }
    for(let i=0;i<Math.log2(addrSpan);i++) add('address',i,addr>>i&1,32+i)
    const load=domain==='Keyboard'?1:domain==='ROM32K'||domain==='Custom'?0:domain==='Screen'?st.draw:st.ramLoad
    add('load',0,+!!(load&&((addr&(domain==='Screen'?8191:16383))&~(addrSpan-1))===node.addrBase),47)
    add('clk',0,0,48);add('VDD',0,1,49);add('GND',0,0,50)
    return map
  }
  function word(domain,i){
    return domain==='Custom'?0:domain==='ROM32K'?die.rom[i]:domain==='RAM16K'?die.ram[i]:domain==='Screen'?die.screen[i]:st.key
  }
  function bit(cells,p) {
    const width=Math.min(cells[0].cw,cells[0].ch)*.028
    cells.forEach((c,i)=>{
      const y=.018+height(c)*3
      BIT_INPUTS[i].forEach((src,k)=>wire(typeof src==='string'?p[src+'0']:contact(cells[src],2),contact(c,k),width,c.color,c.writing,y))
      rails(c,false,{VDD:p.VDD0,GND:p.GND0})
    })
    wire(contact(cells[15],2),p.out0,width,undefined,false,p.y)
  }

  // Two cross-coupled CMOS inverters plus two n-channel access devices.
  function sram(node,p,value,selected) {
    const {x0,z0,x1,z1,path,color}=node
    const w=x1-x0,h=z1-z0,width=.012*Math.min(w,h)
    const make=(v,access)=>{
      const c={x:(x0+x1)/2,z:z0+h*v,cw:.8*w,ch:.41*h,valA:access?+selected:1-value,
        valB:access?+selected:value,valOut:value,active:selected,writing:!!p.load0.v,
        color,chip:'SRAM',regionLabel:'6T SRAM',path:path+(access?'/Access':'/Inverters'),sram:true,access}
      leaf.push(c);return c
    }
    const inv=make(.33,false),pass=make(.79,true)
    const level=.018+3*height(inv)
    const point=(c,u,z,v)=>({x:c.x+c.cw*u,z:c.z+c.ch*z,y:.018+.85*height(c),v})
    const link=(a,b)=>wire(a,b,width,color,false,level)
    const wl={...p.load0,v:+selected}
    for(let k=0;k<2;k++){
      const dir=k?1:-1, v=k?1-value:value
      const Q=point(inv,dir*.10,.23,v)
      link(p.VDD0,point(inv,dir*.34,-.23,1))
      link(p.GND0,point(inv,dir*.34,.23,0))
      link(point(inv,dir*.10,-.23,v),Q)
      link(Q,contact(inv,1-k))
      link(Q,point(pass,dir*.10,.23,v))
      link(wl,contact(pass,k))
      const BL=point(pass,dir*.34,.23,v)
      if(!k)link(BL,p.out0)
      link(k?{...p.in0,x:p.in0.x+.03*w,v:1-p.in0.v}:p.in0,BL)
    }
  }

  // Materialize the same 8-NAND mux and 5-NAND demux trees as the teaching HDL.
  function logic(area,n,path,color,power) {
    const {x0,x1,z0,z1}=area
    const cols=Math.ceil(Math.sqrt(n*(x1-x0)/(z1-z0)))
    const cw=(x1-x0)/cols, ch=(z1-z0)/Math.ceil(n/cols)
    const width=Math.min(cw,ch)*.034
    const y=.018+height({cw,ch})*3.2
    let i=0
    function nand(a,b) {
      const x=x0+cw*(.5+i%cols),z=z0+ch*(.5+Math.floor(i/cols))
      const c={x,z,cw:cw*.84,ch:ch*.8,valA:a.v,valB:b.v,valOut:1-(a.v&b.v),active:true,writing:false,
        color,chip:'Nand',regionLabel:path,path:path+'/Nand['+(++i)+']'}
      if(visible(x-cw,z-ch,x+cw,z+ch)) {
        leaf.push(c)
        if(frust.pxPerUnit*Math.min(cw,ch)>10) rails(c,false,power)
      }
      wire(a,contact(c,0),width,color,false,y);wire(b,contact(c,1),width,color,false,y)
      return contact(c,2)
    }
    const inv=a=>nand(a,a),and=(a,b)=>inv(nand(a,b))
    const mux=(a,b,s)=>nand(inv(and(a,inv(s))),inv(and(b,s)))
    const dmux=(a,s)=>[and(a,inv(s)),and(a,s)]
    return {mux,dmux,link:(a,b)=>wire(a,b,width,color,false,y)}
  }
  function bank(node,spec,p,box) {
    const {x0,x1,z0,z1}=box
    const d=node.domain, addr=d==='ROM32K'?st.pc:st.addrM
    const count=spec.n, span=node.addrSpan/count
    const port=(slot,v)=>({x:x0+(x1-x0)*(.01+.98*slot/(count*17)),z:z1-(z1-z0)*(.01+slot*.0003),y:p.y,v})
    const inputs=Array.from({length:count},(_,k)=>{
      const val=word(d,node.addrBase+k*span+(addr&(span-1)))
      return Array.from({length:16},(_,i)=>port(17*k+i,val>>i&1))
    })
    const loads=inputs.map((_,k)=>port(17*k+16,p.load0.v&&((addr>>spec.addrShift)&(count-1))===k?1:0))
    if(visible(x0,z0,x1,z1) && (z1-z0)*frust.pxPerUnit>24){
      const {dmux,mux,link}=logic(box,spec.glueMos/4,node.path+'/'+spec.glueLabel,'#bb8cfa',{VDD:p.VDD0,GND:p.GND0})
      let signals=[p.load0],words=inputs
      const sel=i=>p['address'+(spec.addrShift+i)]
      for(let j=Math.log2(count)-1;j>=0;j--) signals=node.kind==='ROM32K'?signals.flatMap(a=>[a,a]):signals.flatMap(a=>dmux(a,sel(j)))
      signals.forEach((a,k)=>link(a,loads[k]))
      for(let j=0;words.length>1;j++) {
        const out=[]
        for(let k=0;k<words.length;k+=2) out.push(words[k].map((a,i)=>mux(a,words[k+1][i],sel(j))))
        words=out
      }
      words[0].forEach((a,i)=>link(a,p['out'+i]))
    } else {
      for(let i=0;i<16;i++) wire(inputs[(addr>>spec.addrShift)&(count-1)][i],p['out'+i],p.width,undefined,false,p.y)
      for(let j=0;j<Math.log2(count);j++) wire(p['address'+(spec.addrShift+j)],port(j*17,0),p.width,'#bb8cfa',false,p.y)
      wire(p.load0,port(.5,0),p.width,'#fa678c',false,p.y)
    }
    return {inputs,loads}
  }
  function child(p,q,k,glue) {
    const connect=(a,b)=>wire(a,b,Math.min(p.width,q.width*2),'#759eaf',false,p.y)
    if(glue) {
      for(let i=0;i<16;i++){
        connect(p['in'+i],q['in'+i]);connect(q['out'+i],glue.inputs[k][i])
      }
      for(let j=0;q['address'+j];j++)connect(p['address'+j],q['address'+j])
      connect(glue.loads[k],q.load0)
    }else{
      connect(p['in'+k],q.in0);connect(q.out0,p['out'+k]);connect(p.load0,q.load0)
    }
    for(const name of ['clk0','VDD0','GND0']) connect(p[name],q[name])
  }
  function controller(box) {
    const pin=(name,i)=>root('MemCtrl',name,i)
    const power={VDD:pin('VDD'),GND:pin('GND')}
    const group=k=>{
      const x=box.x0+k%2*box.w*.5,z=box.z0+(k>>1)*box.h*.5
      return logic({x0:x+.3,x1:x+box.w*.5-.3,z0:z+.3,z1:z+box.h*.5-.3},k<2?5:128,'MemCtrl/'+['load','io','ioMux','outMux'][k],box.def.color,power)
    }
    const l=group(0),io=group(1),m=group(2),out=group(3)
    const [ram,en]=l.dmux(pin('load'),pin('address',14))
    l.link(ram,pin('ramLoad'));io.link(io.dmux(en,pin('address',13))[0],pin('draw'))
    for(let i=0;i<16;i++){
      if(i<14) l.link(pin('address',i),pin('addr_ram',i))
      if(i<13) io.link(pin('address',i),pin('addr_scr',i))
      const src=m.mux(pin('scrOut',i),pin('keyOut',i),pin('address',13))
      out.link(out.mux(pin('ramOut',i),src,pin('address',14)),pin('out',i))
    }
  }
  return {cpu,sram,ports,child,bank,bit,controller,root,wire}
}
