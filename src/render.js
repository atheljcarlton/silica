// Orthographic solid renderer. Geometry is in board units (x, z, height).
// A projected top plane keeps the silkscreen and tracks sharp at any zoom.
const PI=Math.PI, tau=PI*2
const gold=['#70472a','#f5bf65','#fff4bb','#c5833d','#ffdf90','#f5b651','#794620']
const steel=['#383c4c','#aeb5c7','#6f788d','#e5e7ef','#54586c','#38394d']
const dark=['#121423','#37384a','#181b2b','#272737','#090a14']
const violet=['#5322b5','#b68aff','#8043ec','#ceabff','#8246f1','#5c26bd']
const teal=['#065e68','#47f3dd','#079d9a','#7bf7ec','#10bcaf','#045c6b']
const rgba=(hex,alpha)=>hex+Math.round(255*alpha).toString(16).padStart(2,'0')
function pathBox(ctx,x,z,w,d,r,cut=false){
  ctx.beginPath()
  if(cut){
    const a=x-w/2,b=z-d/2,h=x+w/2,k=z+d/2
    ctx.moveTo(a+r,b);ctx.lineTo(h-r,b);ctx.lineTo(h,b+r);ctx.lineTo(h,k-r)
    ctx.lineTo(h-r,k);ctx.lineTo(a+r,k);ctx.lineTo(a,k-r);ctx.lineTo(a,b+r);ctx.closePath()
  } else ctx.roundRect(x-w/2,z-d/2,w,d,r)
}
export function projection(width,height,circuit,view){
  const {w,d}=circuit
  const {rot,tilt,zoom,dx,dz}=view
  const a=Math.cos(rot),b=Math.sin(rot),u=Math.sin(tilt),v=Math.cos(tilt)
  const scale=Math.min((width-34)/(w*.91+d*.39+1.25),(height-27)/((d*.91+w*.39)*.7+1.8))*zoom
  const cx=width/2+dx,cy=height/2+dz
  const at=(x,z,h=0)=>[cx+(x*a-z*b)*scale,cy+((x*b+z*a)*u-h*v)*scale]
  const back=(px,py,h=0)=>{
    const X=(px-cx)/scale,Z=((py-cy)/scale+h*v)/u
    return [X*a+Z*b,-X*b+Z*a]
  }
  return {scale,cx,cy,a,b,u,v,at,back,width,height}
}
export const defaultView={rot:.48,tilt:.69,zoom:1,dx:0,dz:0}
export function tracePoints(p,q){
  const [x,z,X,Z]=[p.x,p.z,q.x,q.z]
  if(Math.abs(x-X)<.02||Math.abs(z-Z)<.02)return [[x,z],[X,Z]]
  const vertical=Math.abs(p.side)===2, both=vertical&&Math.abs(q.side)===2
  if(both)return [[x,z],[x,(z+Z)/2],[X,(z+Z)/2],[X,Z]]
  if(vertical)return [[x,z],[x,Z],[X,Z]]
  if(Math.abs(q.side)===2)return [[x,z],[X,z],[X,Z]]
  if(!p.part||!q.part){
    const k=!p.part?p:q
    const mid=k.x-Math.sign(k.x)*Math.min(1.22,Math.abs(x-X)*.46)
    return [[x,z],[mid,z],[mid,Z],[X,Z]]
  }
  const mid=p.side===q.side?(p.side>0?Math.max(x,X)+.46:Math.min(x,X)-.46):(x+X)/2
  return [[x,z],[mid,z],[mid,Z],[X,Z]]
}

import {metalTop,stack,routePath} from './interconnect.js'
export const level=(t,c,spread)=>c.mos?metalTop(t.layer,spread):.428
export const pinProject=(t,c,pr,spread)=>pr.at(t.x,t.z,level(t,c,spread)+.012)
function line(ctx,pts,color,width){
  ctx.lineJoin='round';ctx.lineCap='round';ctx.strokeStyle=color;ctx.lineWidth=width
  ctx.beginPath()
  pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke()
}
export function background(ctx,ratio,pr,c,grid,fallback,st){
  const {scale:s,cx,cy,width,height,at,a,b,u,v}=pr
  ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height)
  ctx.save()
  ctx.setTransform(s*a*ratio,s*b*u*ratio,-s*b*ratio,s*a*u*ratio,cx*ratio,(cy+s*v*1.7)*ratio)
  if(grid){
    const n=Math.min(95,Math.ceil(Math.max(width,height)/s/u)+4)
    const size=s<30?1.4:.8
    ctx.beginPath()
    for(let i=-n;i<=n;i++){
      const k=i*size
      ctx.moveTo(k,-n);ctx.lineTo(k,n);ctx.moveTo(-n,k);ctx.lineTo(n,k)
    }
    ctx.lineWidth=.85/s;ctx.strokeStyle='#acadda16';ctx.stroke()
    ctx.fillStyle='#b7b6ff36'
    for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++)ctx.fillRect(i*size-.8/s,j*size-.8/s,1.6/s,1.6/s)
  }
  const grad=ctx.createRadialGradient(0,0,0,0,0,c.w*.78)
  grad.addColorStop(0,'#6d44d577');grad.addColorStop(1,'#7943dd00')
  ctx.fillStyle=grad;ctx.fillRect(-c.w,-c.w,2*c.w,2*c.w)
  ctx.shadowColor='#060410ea';ctx.shadowBlur=ratio*s*.58
  ctx.fillStyle='#090915c9';ctx.fillRect(-c.w/2,-c.d/2,c.w,c.d)
  ctx.restore()
  ctx.globalCompositeOperation='destination-in'
  for(const [x,y] of [[width,0],[0,height]]){
    const g=ctx.createLinearGradient(0,0,x,y)
    g.addColorStop(0,'transparent');g.addColorStop(.1,'black');g.addColorStop(.9,'black');g.addColorStop(1,'transparent')
    ctx.fillStyle=g;ctx.fillRect(0,0,width,height)
  }
  ctx.globalCompositeOperation='source-over'
  if(fallback)fallbackDie(ctx,pr,c,st)
}
// A projected solid fallback keeps physical editing available on machines
// with WebGL disabled. It consumes the same extracted geometry.
function fallbackDie(ctx,pr,c,st){
  const {at,scale:s}=pr
  const solid=(x,z,w,d,h,H,co)=>{
    if(z-d/2>st.cut)return
    const start=z-d/2
    if(z+d/2>st.cut){d=st.cut-start;z=start+d/2}
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]]
    const top=corners.map(([a,b])=>at(x+a*w/2,z+b*d/2,h+H))
    const base=corners.map(([a,b])=>at(x+a*w/2,z+b*d/2,h))
    function face(points,opacity){
      ctx.fillStyle=co;ctx.beginPath();points.forEach(([X,Y],i)=>i?ctx.lineTo(X,Y):ctx.moveTo(X,Y));ctx.closePath();ctx.fill()
      ctx.fillStyle='rgba(0,0,12,'+opacity+')';ctx.fill()
      ctx.strokeStyle='#ffffff25';ctx.lineWidth=.7;ctx.stroke()
    }
    for(let i=0;i<4;i++){
      const j=(i+1)%4
      if(top[i][0]>top[j][0])face([top[i],top[j],base[j],base[i]],.39)
    }
    face(top,0)
  }
  solid(0,0,c.w,c.d,-1.49,1.49,'#465581');solid(0,-c.d/4,c.w,c.d/2,-.91,.92,'#7762ab')
  for(const p of c.devices){
    for(const k of [-1,1]){
      if(c.mos){
        solid(p.x+k*1.24,p.z,1.94,p.h,-.36,.4,p.type==='PMOS'?'#bd72ff':'#19ddd2')
        solid(p.x,p.z,.5,p.h+.9,.05,.29,'#ec7658')
      }else{
        solid(p.x,p.z+k*p.h/4,2.2,p.h*.36,0,.04,k<0?'#ad75f3':'#18c9bd')
        for(let i=-.8;i<1;i+=.4)solid(p.x+i,p.z,.09,p.h,.04,.06,'#dc874d')
      }
    }
  }
  if(c.mos)for(const k of [1,2]){
    if(k===1&&!st.hide.contacts)for(const t of Object.values(c.pins))if(t.layer===1)solid(t.x,t.z,.22,.22,0,.77+st.spread,'#c7d3f7')
    if(k===2&&!st.hide.vias)for(const t of c.vias)solid(t.x,t.z,.2,.2,metalTop(1,st.spread),.55+st.spread,'#ef9455')
    for(const r of c.segments)if(r.layer===k&&!st.hide[k])solid((r.x1+r.x2)/2,(r.z1+r.z2)/2,r.x2-r.x1,r.z2-r.z1,stack[k].base+k*st.spread,stack[k].thickness,k===1?'#ed9b60':'#bbd2ef')
  }
  else for(const w of c.wires)line(ctx,tracePoints(w.from,w.to).map(([x,z])=>at(x,z,.35)),'#dcb082',.084*s)
}
export function overlay(ctx,ratio,pr,c,st,phase){
  const {width,height,scale:s,at}=pr
  const {selected,hover,spread,cut,hide,sim,hdlSim,faultPins,labels,preview,ghost,flow,signal}=st
  ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height)
  const circle=(x,y,r,fill,stroke,sw=1)=>{
    ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fillStyle=fill;ctx.fill()
    if(stroke){ctx.lineWidth=sw;ctx.strokeStyle=stroke;ctx.stroke()}
  }
  function text(str,x,y,co='#f2f5ff',sz=11,pad=5,bg='#101024e0'){
    ctx.font='600 '+sz+'px "Inter Variable",Arial';ctx.textAlign='center';ctx.textBaseline='middle'
    const w=ctx.measureText(str).width+pad*2
    ctx.fillStyle=bg;pathBox(ctx,x,y,w,sz+6,4);ctx.fill()
    ctx.fillStyle=co;ctx.fillText(str,x,y+.5)
  }
  function pulse(pts,val,i){
    if(pts.length<2||val==='Z'||val==null)return
    const co=val==='X'?'#ff5068':val?'#65ffe1':'#aa97ff'
    const ds=pts.slice(1).map(([x,y],k)=>Math.hypot(x-pts[k][0],y-pts[k][1]))
    let len=(phase+.067*i)%1*ds.reduce((a,b)=>a+b,0)
    line(ctx,pts,co+'bb',1.5)
    for(const [k,d] of ds.entries()){
      if(len<=d&&d>0){
        const x=pts[k][0]+(pts[k+1][0]-pts[k][0])*len/d,y=pts[k][1]+(pts[k+1][1]-pts[k][1])*len/d
        ctx.shadowColor=co;ctx.shadowBlur=10;circle(x,y,3,co,'white',.8);ctx.shadowBlur=0
        break
      }
      len-=d
    }
  }
  if(flow){
    if(c.mos){
      for(const [i,r] of c.segments.entries())if(!hide[r.layer]&&['route','rail','strap','port'].includes(r.kind)&&r.a[1]<cut&&r.b[1]<cut){
        const h=metalTop(r.layer,spread)
        pulse([at(...r.a,h),at(...r.b,h)],sim.read(r.net),i)
      }
      for(const [i,t] of c.vias.entries())if(!hide.vias&&t.z<=cut)pulse([at(t.x,t.z,metalTop(1,spread)),at(t.x,t.z,metalTop(2,spread))],sim.read(t.net),i)
    }else for(const [i,w] of c.wires.entries()){
      const points=tracePoints(w.from,w.to)
      const netVal=signal?.[w.net]??hdlSim?.readNet(w.net)
      pulse(points.map(([x,z])=>at(x,z,.392)),typeof netVal==='number'?(netVal?1:0):netVal,i)
    }
  }
  // Instant 60fps 2D hover outline for devices (decoupled from Three.js geometry rebuild!)
  if(hover&&!c.pins[hover]){
    const hDev=c.devices.find(p=>p.id===hover)
    if(hDev&&hDev.z<=cut){
      const hw=hDev.width/2+.08,hh=hDev.h/2+.08,hy=c.mos?.04:.26
      const pts=[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]].map(([a,b])=>at(hDev.x+a*hw,hDev.z+b*hh,hy))
      line(ctx,pts,'#68ffec',1.8)
    }
  }
  if(c.mos&&preview){
    const h=metalTop(st.layer,spread)
    ctx.setLineDash([6,5]);line(ctx,preview.map(([x,z])=>at(x,z,h)),'#ffebaf',3);ctx.setLineDash([])
  }
  if(!c.mos&&preview){ctx.setLineDash([6,5]);line(ctx,preview.map(([x,z])=>at(x,z,.42)),'#ffebaf',2);ctx.setLineDash([])}
  if(ghost){
    const pts=[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]].map(([a,b])=>at(ghost.x+a*2.15,ghost.z+b,.04))
    line(ctx,pts,ghost.valid?'#d7c8ff':'#ff626b',2);ctx.fillStyle='#d7c8ff33';ctx.fill()
    text(ghost.type,...at(ghost.x,ghost.z,.1))
  }
  for(const p of c.devices){
    if(c.mos){
      if(p.z>cut+.05||!labels||hide.active)continue
      if(cut!==Infinity&&Math.abs(p.z-cut)>.25)continue
      const dir=!c.simple&&p.x<0?-1:1
      const [x,y]=at(p.x+dir*2.17,p.z+(p.z<0?-.6:0),.002)
      const [X,Y]=at(p.x+dir*3.1,p.z+(p.z<0?-1.21:-.35),.002)
      const pm=p.type==='PMOS'
      const co=pm?'#dfbeff':'#84ffed'
      if((c.simple||s>=42)&&s>27){
        line(ctx,[[x,y],[X,Y]],co,1)
        circle(x,y,2.25,co)
        text(p.type,X+(dir*(pr.a>0?15:-15)),Y-(p.z<0?6:0),co,s<35?9:11,6)
      }
    }else{
      const [x,y]=at(p.x,p.z,.43)
      text(p.type,x,y,'#fcfdff',Math.max(9,Math.min(13,s*.31)),5)
    }
  }
  for(const p of Object.values(c.pins)){
    if(p.z>cut||p.kind==='tap'||hide[p.layer])continue
    const [x,y]=pinProject(p,c,pr,spread)
    const on=selected===p.id||hover===p.id
    const val=sim?.read(p.id)??signal?.[p.net]??(p.net?hdlSim?.readNet(p.net):p.kind==='output'?hdlSim?.outs?.[p.id]:undefined)
    const isFault=c.faultPins?.has(p.id)||faultPins?.has(p.id)||val==='X'
    const isHigh=typeof val==='number'&&val!==0
    let co=on?'#fff':p.id==='GND'?'#89caff':p.id==='VDD'?'#ff9770':val==='X'?'#ff4354':val==='Z'?'#fbbf24':isHigh?'#45ffca':val===0?'#bea7ff':'#ffe4b5'
    const r=c.mos?(p.part?Math.max(4,Math.min(s*.136,10)):Math.min(8,s*.18)):p.part?Math.max(3.3,Math.min(6,s*.118)):6
    circle(x,y,r+1,'#171529d6',co,on?2:1.3);circle(x,y,r*.5,co)
    if(isFault&&c.mos){
      ctx.save();ctx.setLineDash([3,2]);circle(x,y,r+4.5,'#ff385826',val==='Z'?'#fbbf24':'#ff4c68',1.6);ctx.restore()
    }
    if(on)circle(x,y,r+5,'#e5d6ff40','#efeaff',1.35)
    if(labels&&p.part&&c.mos&&s>27){
      const dir=p.label==='S'?-1:1
      text(p.label,x+dir*(r+13),y,'#fff',s<35?9:11,4,'#141323c9')
    }else if(labels&&p.part&&s>=31)text(p.label,x+p.side*(12+2.85*p.label.length),y,'#eff4ff',10,3)
  }
  if(c.mos&&cut!==Infinity&&labels){
    const [X,Y]=at(0,cut,-.66)
    text(cut<0?'n-well':'p-type substrate',X,Y,'#dfddff',11,6,'#211b38b0')
    for(const p of c.devices.filter(p=>Math.abs(p.z-cut)<.02)){
      for(const j of [-1,1])text(cut<0?'p+':'n+',...at(p.x+j*1.38,cut,-.17),'#fff',10,4)
    }
  }
}
