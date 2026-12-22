// Simplified planar process. Board coordinates are micrometres. The displayed
// vertical scale is exaggerated so the oxide and individual cuts remain visible.
export const stack={1:{name:'M1',width:.24,thickness:.18,base:.77,pitch:.36},2:{name:'M2',width:.28,thickness:.21,base:1.48,pitch:.44}}
export const metalTop=(layer,lift=0)=>stack[layer].base+stack[layer].thickness+layer*lift
export const unit=.125
export const halfGate=.255
export const mosWidth=p=>p.widthUm??(p.type==='PMOS'?2.05:1.55)
export const padHalf=.215
export const routeLayer=(w)=>w[2]?.layer||1
const near=(a,b)=>Math.abs(a-b)<.0001
const close=(a,b)=>near(a[0],b[0])&&near(a[1],b[1])
export function layout(l,b){
  const simple=l.id!=='Nand'
  const w=simple?10.9:14.15,d=simple?9.1:10.4
  const pins={},fixed=[],vias=[],railZ=simple?3.83:4.48
  function add(id,x,z,label,side,kind,part,layer=1,extra={}){
    pins[id]={id,x,z,label,side,kind,part,layer,...extra}
  }
  const tapX=-w/2+.93
  for(const s of [-1,1]){
    const name=s<0?'VDD':'GND',z=s*railZ
    add(name,-1.375,z,name,2*s,'power')
    add(s<0?'well':'bulk',tapX,z-s*1.1,s<0?'N+ tap':'P+ tap',-1,'tap',null,1,{body:name})
    fixed.push(segment(name,1,[-w/2+.42,z],[w/2-.42,z],.55,'rail'))
    fixed.push(segment(name,1,[tapX,z],[tapX,z-s*1.1],.32,'strap'))
  }
  function io(id,side,z){
    const x=side*(w/2-1.6),outer=side*(w/2-.54)
    add(id,x,z,id,side,side<0?'input':'output',null,2)
    fixed.push(segment(id,2,[outer,z],[x,z],.42,'port'))
    fixed.push(segment(id,1,[outer,z],[outer-side*.48,z],.43,'landing'))
    vias.push({x:outer,z,net:id,fixed:true})
  }
  if(simple)io('in',-1,0)
  else {io('a',-1,-.585);io('b',-1,.585)}
  io('out',1,0)
  const devices=b.parts.map((p,i)=>{
    const {x,z}=p,pm=p.type==='PMOS',s=pm?-1:1,h=mosWidth(p)
    const offset=h/2+.435
    add(p.id+'.S',x-1.375,z,'S',-1,'pad',p.id,1,{number:i+1})
    add(p.id+'.D',x+1.375,z,'D',1,'pad',p.id,1,{number:i+1})
    add(p.id+'.G',x,z-s*offset,'G',-s*2,'pad',p.id,1,{number:i+1})
    return {...p,index:i+1,width:4.35,h}
  })
  for(const p of Object.values(pins)){
    if(p.kind==='pad'||p.kind==='tap'){
      const a=p.label==='G'?.025:p.kind==='tap'?.21:devices.find(d=>d.id===p.part)?.type==='PMOS'?.58:.37
      fixed.push(segment(p.id,1,[p.x,p.z-a],[p.x,p.z+a],.41,'contact'))
    }
  }
  const wires=b.wires.map(([a,z,style],i)=>({from:pins[a],to:pins[z],style:style||{},i})).filter(t=>t.from&&t.to)
  const c={w,d,pins,wires,devices,simple,mos:true,railZ,tapX,fixed,vias}
  return extract(c,b)
}
function segment(net,layer,a,b,width,kind='route',wire=-1){
  const r=width/2
  return {net,layer,a,b,width,kind,wire,x1:Math.min(a[0],b[0])-r,z1:Math.min(a[1],b[1])-r,x2:Math.max(a[0],b[0])+r,z2:Math.max(a[1],b[1])+r}
}
function intersects(a,b){
  return a.x1<=b.x2&&b.x1<=a.x2&&a.z1<=b.z2&&b.z1<=a.z2
}
export function covers(s,x,z,margin=0){
  return x>=s.x1-margin&&x<=s.x2+margin&&z>=s.z1-margin&&z<=s.z2+margin
}
export function routePath(from,to,style={}){
  const start=[from.x,from.z],end=[to.x,to.z]
  const path=[start]
  // Preserve explicit bend points. The endpoint stubs follow a moved device.
  for(const pt of [...(style.bends||[]),end]){
    const prev=path.at(-1)
    if(close(prev,pt))continue
    if(!near(pt[0],prev[0])&&!near(pt[1],prev[1])){
      const horizontal=style.first==='x'||(!style.first&&(from.kind==='input'||from.kind==='output'||Math.abs(to.side)===2))
      path.push(horizontal?[pt[0],prev[1]]:[prev[0],pt[1]])
    }
    path.push(pt)
  }
  return path
}
export function geometry(c,wire){
  const {from,to,style,i}=wire
  const layer=style.layer||1
  const path=routePath(from,to,style)
  const segments=[],vias=[]
  const width=stack[layer].width
  for(let k=1;k<path.length;k++)segments.push(segment('route'+i,layer,path[k-1],path[k],width,'route',i))
  for(const p of [from,to]){
    if(p.layer!==layer&&!style.omit?.includes(p.id)){
      vias.push({x:p.x,z:p.z,pin:p.id,net:'via'+p.id,wire:i})
    }
  }
  return {layer,path,segments,vias}
}
export function network(){
  const map=new Map()
  const find=k=>{let x=k;while(map.has(x))x=map.get(x);return x}
  const join=(a,b)=>{a=find(a);b=find(b);if(a!==b)map.set(a,b)}
  return {find,join}
}
export function rc(layer,length,viaCount=0){
  const {width,thickness,base}=stack[layer]
  // Nominal 20 °C bulk copper, SiO2 plane. No fringing, coupling or load capacitance.
  const resistance=.0168*length/(width*thickness)+viaCount*.0168*(stack[2].base-metalTop(1))/(.17**2)
  const capacitance=.03453*width*length/base
  return {resistance,capacitance}
}
function extract(c,b){
  const {find,join}=network()
  const intended=network()
  const segments=c.fixed.slice(),vias=c.vias.slice(),issues=[]
  const faultNets=new Set(),faultPins=new Set()
  let length=0
  for(const w of c.wires){
    Object.assign(w,geometry(c,w))
    w.length=w.segments.reduce((s,p)=>s+Math.hypot(p.a[0]-p.b[0],p.a[1]-p.b[1]),0)
    length+=w.length
    segments.push(...w.segments)
    intended.join(w.from.id,w.to.id)
    for(const v of w.vias)if(!vias.some(t=>near(t.x,v.x)&&near(t.z,v.z)))vias.push(v)
  }
  for(const [i,v] of (b.vias||[]).entries())vias.push({...v,net:'cut'+i,custom:i})
  for(const v of vias){
    for(const n of [1,2]){
      const touching=segments.filter(s=>s.layer===n&&covers(s,v.x,v.z))
      if(!touching.length)issues.push('Via needs a landing on M'+n)
      const pad=segment(v.net,n,[v.x,v.z],[v.x,v.z],.38,'via',v.wire)
      segments.push(pad)
      if(v.custom!=null)for(const s of touching){
        const own=s.kind==='route'?c.wires[s.wire]?.from?.id:s.net
        if(own)intended.join(v.net,own)
      }
    }
  }
  for(const p of Object.values(c.pins).filter(p=>p.kind==='tap')){
    join(p.id,p.body)
    intended.join(p.id,p.body)
  }
  const segOwner=s=>{
    if(s.kind==='route')return c.wires[s.wire]?.from?.id||s.net
    if(s.kind==='via'){
      if(s.wire!=null&&c.wires[s.wire])return c.wires[s.wire].from.id
      if(c.pins[s.net])return s.net
      return s.net
    }
    return s.net
  }
  const segLabel=s=>{
    if(s.kind==='route'&&c.wires[s.wire]){
      const w=c.wires[s.wire]
      return w.from.id+'–'+w.to.id
    }
    return ['VDD','GND','out',...Object.keys(c.pins).filter(x=>c.pins[x].kind==='input')].includes(s.net)?s.net.toUpperCase():s.net
  }
  // Only actual metal overlaps on the SAME plane form an electrical node.
  // The pair of via enclosures share a net identifier and bridge the planes.
  const crossings=[]
  for(let i=0;i<segments.length;i++){
    const a=segments[i]
    for(let j=i+1;j<segments.length;j++){
      const s2=segments[j]
      if(a.layer===s2.layer&&intersects(a,s2)){
        join(a.net,s2.net)
        if((a.kind==='route'||s2.kind==='route')&&a.kind!=='via'&&s2.kind!=='via'){
          const oa=intended.find(segOwner(a)),ob=intended.find(segOwner(s2))
          if(oa&&ob&&oa!==ob)crossings.push([a,s2,oa,ob])
        }
      }
    }
  }
  for(const p of c.devices){
    const sign=p.type==='PMOS'?-1:1
    if(sign*p.z<1.7||sign*p.z>c.railZ-1.05)issues.push(p.type+' must stay in its body region')
    if(Math.abs(p.x)>c.w/2-2.38||p.x<c.tapX+2.72)issues.push('Active area overlaps the die edge or body tap')
    if(c.devices.some(q=>p.id!==q.id&&Math.abs(q.x-p.x)<4.68&&Math.abs(q.z-p.z)<2.4))issues.push('Active areas need more isolation')
  }
  for(const s of segments)if(s.x1<-c.w/2||s.x2>c.w/2||s.z1<-c.d/2||s.z2>c.d/2)issues.push('Route extends beyond silicon')
  const ioIds=['VDD','GND','out',...Object.keys(c.pins).filter(x=>c.pins[x].kind==='input')]
  const shortedRoots=new Set()
  for(const id of ioIds){
    for(const other of ioIds){
      if(id<other&&find(id)===find(other)){
        issues.push('Short between '+id.toUpperCase()+' and '+other.toUpperCase())
        const root=find(id)
        shortedRoots.add(root);faultNets.add(root)
        faultPins.add(id);faultPins.add(other)
      }
    }
  }
  const seenCross=new Set()
  for(const [a,s2,oa,ob] of crossings){
    const root=find(a.net)
    if(shortedRoots.has(root))continue
    const key=[a.layer,oa<ob?oa+'|'+ob:ob+'|'+oa].join(':')
    if(seenCross.has(key))continue
    seenCross.add(key)
    issues.push('Same-layer M'+a.layer+' crossing: '+segLabel(a)+' ↔ '+segLabel(s2))
    faultNets.add(root)
    if(a.kind==='route'&&c.wires[a.wire]){faultPins.add(c.wires[a.wire].from.id);faultPins.add(c.wires[a.wire].to.id)}
    if(s2.kind==='route'&&c.wires[s2.wire]){faultPins.add(c.wires[s2.wire].from.id);faultPins.add(c.wires[s2.wire].to.id)}
  }
  for(const w of c.wires)if(find(w.from.id)!==find(w.to.id)){
    issues.push('Open route · missing via ('+w.from.id+' ↔ '+w.to.id+')')
    faultNets.add(find('route'+w.i))
    faultPins.add(w.from.id);faultPins.add(w.to.id)
  }
  const drivers=Object.keys(c.pins).filter(k=>c.pins[k].kind==='input'||c.pins[k].kind==='power'||(c.pins[k].kind==='pad'&&c.pins[k].label!=='G'))
  for(const p of c.devices){
    const gid=p.id+'.G',gr=find(gid)
    if(!drivers.some(k=>find(k)===gr)){
      issues.push('Floating gate (Z) on '+p.type+' U'+p.index+' ('+gid+')')
      faultPins.add(gid);faultNets.add(gr)
    }
  }
  if(c.devices.length>0){
    const outRoot=find('out')
    const outConnected=Object.keys(c.pins).some(k=>k!=='out'&&c.pins[k].kind!=='tap'&&find(k)===outRoot)
    if(!outConnected){
      issues.push('Floating output (Z) on OUT — connect drains to OUT')
      faultPins.add('out');faultNets.add(outRoot)
    }
  }
  return {...c,segments,vias,length,find,issues:[...new Set(issues)],faultNets,faultPins}
}
export function placement(c,type,x,z,id){
  const s=type==='PMOS'?-1:1
  const limit=(n,a,b)=>Math.max(a,Math.min(b,Math.round(n/unit)*unit))
  const p={id,x:limit(x,c.tapX+2.73,c.w/2-2.38),z:s*limit(s*z,1.76,c.railZ-1.12),type}
  const valid=s*z>.45&&!c.devices.some(t=>id!==t.id&&Math.abs(t.x-p.x)<4.68&&Math.abs(t.z-p.z)<2.4)
  return {...p,valid}
}
