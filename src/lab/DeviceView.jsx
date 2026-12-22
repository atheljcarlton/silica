import React,{useEffect,useRef,useState} from 'react'
import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import './devices.css'

const colors={Electrons:'#45f4da',Holes:'#ff82b9',Potential:'#bea0ff',Field:'#ffc260',Charge:'#ff836b',Bands:'#6ca5ff'}
const sci=v=>Number(v).toExponential(2)
import {samples} from '../physics/deviceFields'
function makeScene(canvas,m,mode,data,id,b){
  const scene=new T.Scene(), cam=new T.PerspectiveCamera(32,1,.05,100)
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
  renderer.setPixelRatio(Math.min(1.8,window.devicePixelRatio))
  const controls=new OrbitControls(cam,canvas)
  controls.enablePan=false;controls.minDistance=4;controls.maxDistance=26
  const flat=!!m?.nx, metal=id==='Interconnect', pm=id==='PMOS',wells=id==='Wells'
  const unit=new T.BoxGeometry()
  function box(x,y,z,w,h,d,color,opacity=1){
    const mesh=new T.Mesh(unit,new T.MeshStandardMaterial({color,transparent:opacity<1,opacity,depthWrite:opacity===1,metalness:.33,roughness:.38}))
    mesh.position.set(x,y,z);mesh.scale.set(w,h,d);scene.add(mesh)
    return mesh
  }
  function line(points,color){
    const curve=new T.BufferGeometry().setFromPoints(points)
    scene.add(new T.Line(curve,new T.LineBasicMaterial({color})))
  }
  scene.add(new T.HemisphereLight(0xddeeff,0xa79aff,2.2))
  const sun=new T.DirectionalLight(0xffedd5,3)
  sun.position.set(-2,6,4);scene.add(sun)
  const cold=0x7ab7ff,warm=0xff7e91,gold=0xffb669
  const marker=new T.Group()
  scene.add(marker)
  if(metal){
    const y1=.1+b.explode*.7,y2=y1+.48+b.explode
    const raised=b.liftM2?y2:y1
    const A=0x48ecda,B=!b.liftM2&&b.contacts?0xff473d:0xb593ff
    box(0,-.84,0,7,.64,5,0x334070)
    for(const [x,z,c] of [[-2.8,0,A],[2.8,0,A],[0,-1.95,B],[0,1.95,B]]){
      box(x,-.49,z,.81,.1,.81,c)
      if(b.contacts){
        box(x,(y1-.45)/2,z,.29,y1+.45,.29,0xb5bce5)
        box(x,y1,z,.57,.17,.57,c)
        if(b.liftM2&&b.vias&&z)box(x,(y1+y2)/2,z,.27,y2-y1,.27,gold)
      }
    }
    if(b.contacts){
      box(0,y1,0,5.6,.15,.32,A);box(0,raised,0,.32,.16,3.9,B)
    }
    if(b.dielectric&&b.showOxide) box(0,(y2+y1)/2,0,6.8,y2-y1-.18,4.7,0x809fff,.17)
  } else if(data) {
    const w=7.6, nx=m.nx||data.x.length,ny=m.ny||2
    const px=i=>flat?w*(i/(nx-1)-.5):w*((data.x[i]-data.x[0])/(data.x[nx-1]-data.x[0])-.5)
    const bg=new T.Color('#18254c'),neg=new T.Color('#538dff'),pos=new T.Color(colors[mode])
    const tone=i=>m.oxide?.[i]?new T.Color('#c1dcfb'):bg.clone().lerp(data.intensity[i]<0?neg:pos,Math.pow(Math.abs(data.intensity[i]),.66))
    function sheet(rows,point,tint,opacity=1){
      const geom=new T.BufferGeometry(),xyz=[],rgb=[],indices=[]
      for(let j=0;j<rows;j++)for(let i=0;i<nx;i++){
        const k=j*nx+i
        xyz.push(...point(i,j));rgb.push(...tint(i,j).toArray())
        if(i&&j)indices.push(k-nx-1,k-nx,k,k-nx-1,k,k-1)
      }
      geom.setAttribute('position',new T.Float32BufferAttribute(xyz,3));geom.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
      geom.setIndex(indices)
      scene.add(new T.Mesh(geom,new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true,transparent:opacity<1,opacity,depthWrite:opacity===1})))
    }
    const top=flat?.88:-.23
    box(0,top-(flat?1.4:.49),0,w,flat?2.8:.98,1.85,0x2c3d68)
    sheet(ny,(i,j)=>[px(i),top-j/(ny-1)*(flat?2.8:.98),.934],(i,j)=>tone(flat?j*nx+i:i))
    sheet(2,(i,j)=>[px(i),top+.008,j?-.94:.94],i=>tone(i))
    if(flat){
      if(wells){
        for(const sign of [-1,1]){
          const tap=sign<0?b.wellTap:b.subTap
          box(sign*2,.9,0,1.27,.08,1.72,sign<0?warm:cold,.65)
          box(sign*3.46,.9,0,.55,.08,1.72,sign<0?cold:warm,.7)
          if(tap)box(sign*3.46,1.28,0,.36,.76,1.2,gold)
        }
        if(b.sti)box(0,.54,.02,.46,.91,1.85,0xc2dcff,.82)
      }else{
        if(pm?b.fabGateSd:b.fabSd)for(const x of [-3,3])box(x,.91,0,1.56,.06,1.78,pm?warm:cold,.65)
        if(pm?b.fabGateSd:b.fabGate){
          box(0,.95,0,4.48,.12,1.75,0xc7dafe,.76)
          box(0,1.25,0,4.35,.47,1.65,0xac86ed)
        }
        if(pm?b.fabGateSd:b.fabContacts)for(const x of [-3,3])box(x,1.26,0,.66,.65,1.24,gold)
      }
    }else{
      if(m.xNm){
        box(-3.91,-.72,0,.19,1.02,1.88,0xc7dafe,.85)
        box(-4.17,-.72,0,.32,1.03,1.89,gold)
      }else{
        for(const x of [-3.88,3.88]) box(x,-.72,0,.14,1,1.87,gold)
        const i=data.x.findIndex(a=>a>=0)
        if(i>=0)box(px(i),-.72,0,.016,1,1.9,0xffffff,.7)
      }
      const lo=Math.min(...m.Ev),hi=Math.max(...m.Ec)
      for(const [arr,col] of [[m.Ec,'#5efddf'],[m.Ev,'#f190bf']]){
        const y=i=>.04+1.34*(arr[i]-lo)/Math.max(.001,hi-lo)
        sheet(2,(i,j)=>[px(i),y(i),j?-.87:.87],()=>new T.Color(col),mode==='Bands'?.54:.21)
        line(Array.from(arr,(_,i)=>new T.Vector3(px(i),y(i),.87)),col)
      }
    }
    if(mode==='Field')for(const points of data.lines){
      const pts=points.map(([a,b])=>new T.Vector3(w*(a-.5),top-2.8*b,.973))
      line(pts,0xffdc91)
      const k=Math.floor(pts.length/2)
      scene.add(new T.ArrowHelper(pts[k+1].clone().sub(pts[k]).normalize(),pts[k],.12,0xffdf94,.095,.064))
    }
    const maxE=Math.max(1e-4,...data.field.map(Math.abs))
    if(!flat||mode!=='Field')for(let j=0;j<3;j++)for(let i=1;i<nx;i+=Math.ceil(nx/21)){
      const idx=flat?Math.round((.11+.32*j)*(ny-1))*nx+i:i
      const ratio=data.field[idx]/maxE
      if(Math.abs(ratio)<.018)continue
      const a=new T.ArrowHelper(new T.Vector3(Math.sign(ratio),0,0),new T.Vector3(px(i),top-(flat?.3+j*.88:.22+j*.26),.98),.12+.28*Math.sqrt(Math.abs(ratio)),0xffdb90,.065,.055)
      scene.add(a)
    }
    if(!flat){
      const bar=box(0,.03,0,.018,3,2.1,0xffffff,.66)
      marker.add(bar)
    }
  }
  let distance=0
  const draw=()=>renderer.render(scene,cam)
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    renderer.setSize(w,h,false);cam.aspect=w/h
    const d=Math.max(metal?12:flat?10:8.8,17/cam.aspect)
    if(!distance)cam.position.set(...(metal?[.48,.65,1]:flat?[.22,.33,1]:[.24,.37,1]))
    cam.position.setLength(d);distance=d;cam.updateProjectionMatrix();controls.update();draw()
  }
  const observer=new ResizeObserver(resize)
  observer.observe(canvas);resize();controls.addEventListener('change',draw)
  return {probe(u){marker.position.x=7.6*(u-.5);draw()},dispose(){
    observer.disconnect();controls.dispose()
    scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});unit.dispose();renderer.dispose()
  }}
}
export function DeviceView({m,Na,id,b,probe=.5,onProbe}){
  const canvas=useRef(),scene=useRef()
  const [mode,change]=useState(m?.nx||id?'Potential':'Charge')
  const data=React.useMemo(()=>samples(m,mode,Na),[m,mode,Na])
  const key=JSON.stringify(b)
  useEffect(()=>{
    const view=makeScene(canvas.current,m,mode,data,id,b)
    scene.current=view;view.probe(probe)
    return ()=>view.dispose()
  },[m,mode,id,data,key])
  useEffect(()=>scene.current?.probe(probe),[probe])
  const i=data?.x?Math.round(probe*(data.x.length-1)):0
  return <div className="device3d">
    <div className="deviceTools">{id==='Interconnect'?<strong>Metal stack · M1 / Via 1 / M2</strong>:
    Object.keys(colors).filter(k=>!id||k!=='Bands').map(k=><button key={k} className={k===mode?'on':''} onClick={()=>change(k)}>{k}</button>)}</div>
    {data&&<span style={{fontSize:11,marginLeft:15,color:'#bdc9da'}}>{mode==='Field'?'Eₓ · ':''}{data.log?'log scale · 10⁹ to ':('Blue − · '+(mode==='Charge'?'coral':mode.toLowerCase())+' + · ±')}{sci(data.max)} {data.unit}</span>}
    <canvas ref={canvas} aria-label="Orbit the silicon cross-section"/>
    {onProbe&&data?.x?<div className="deviceProbe">
      <span>{m.xNm?'Oxide → bulk':'p → n'}</span>
      <input aria-label="Cross-section position" type="range" min="0" max={data.x.length-1} value={i} onChange={e=>onProbe(+e.target.value/(data.x.length-1))}/>
      <code>{data.x[i].toFixed(3)} {m.xNm?'nm':'µm'} · {sci(data.values[i])} {data.unit}</code>
    </div>:<div className="deviceProbe">{id==='Interconnect'?'Turquoise A  ·  Violet B  ·  Gold vias':id==='Capacitor'?'Finite gate  /  oxide  /  p-type body':id==='Wells'?'n-well   /   p-substrate':'Source   /   Gate   /   Drain'}<span>Drag to orbit · Scroll to zoom</span></div>}
  </div>
}
