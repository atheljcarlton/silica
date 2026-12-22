import React,{useEffect,useRef} from 'react'
import * as T from 'three'
import {drawField} from '../../lab/volume.js'
import {type Sample,type Grid} from './model'

export type Pose={yaw:number,pitch:number,zoom:number}
export const initialPose={yaw:.38,pitch:.26,zoom:.94}
export type Display='Sites'|'Surface'|'Volume'|'Slice'
type Props={run:Sample,values:number[],grid?:Grid,max:number,site:number,probe:number,
  signed:boolean,pose:Pose,turn:(v:Pose)=>void,pick:(i:number)=>void,
  display:Display,iso:number,cut:number,axis:'x'|'y'|'z',clip:boolean,edges:number[]}
const vec=(a:number[])=>new T.Vector3(...a)
const up=new T.Vector3(0,1,0)
function init(canvas:HTMLCanvasElement){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true})
  const world=new T.Scene(),camera=new T.PerspectiveCamera(27,1,.05,300)
  const geometry=new T.Group(),field=new T.Group()
  const sun=new T.DirectionalLight('#d7eaff',2.9)
  sun.position.set(2,6,3)
  world.add(geometry,field,sun,new T.HemisphereLight(0xe8f4ff,0x53445a,1.65))
  const ray=new T.Raycaster()
  let picks:T.Mesh[]=[],texture:T.Texture|null=null,pose=initialPose,span=9
  function release(group:T.Group){
    group.traverse(obj=>{const o=obj as T.Mesh; o.geometry?.dispose(); (o.material as T.Material)?.dispose()})
    group.clear()
  }
  function render(){
    const {yaw,pitch,zoom}=pose
    const width=canvas.clientWidth,height=canvas.clientHeight
    if(!width||!height)return
    renderer.setPixelRatio(Math.min(devicePixelRatio,2))
    if(Math.abs(canvas.width/renderer.getPixelRatio()-width)>.5||Math.abs(canvas.height/renderer.getPixelRatio()-height)>.5) renderer.setSize(width,height,false)
    camera.aspect=width/height;camera.updateProjectionMatrix()
    const d=span*.54/(Math.tan(camera.fov*Math.PI/360)*Math.min(1,camera.aspect)*zoom)
    camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(d)
    camera.lookAt(0,0,0);camera.updateMatrixWorld()
    for(const c of geometry.children)if(c.userData.ring)c.quaternion.copy(camera.quaternion)
    renderer.render(world,camera)
  }
  const resize=new ResizeObserver(render)
  resize.observe(canvas)
  function geometryFor(p:Props){
    release(geometry);picks=[]
    const {run,values,site,probe,display,max,edges}=p
    const pos=run.positions.map(vec)
    const box=new T.BoxGeometry(...edges)
    const wire=new T.LineSegments(new T.EdgesGeometry(box),new T.LineBasicMaterial({color:0x596c85,transparent:true,opacity:.4}))
    if(p.grid)wire.position.setScalar(.5*(p.grid.bounds.xMin+p.grid.bounds.xMax))
    geometry.add(wire);box.dispose()
    span=Math.hypot(...edges)*.86
    const show=(a:T.Vector3)=>display!=='Slice'||!p.clip||a[p.axis]<=p.grid!.bounds.xMin+p.cut*edges[0]
    for(const [i,j] of run.bonds){
      const a=pos[i],b=pos[j]
      if(!show(a)||!show(b))continue
      const path=new T.Mesh(new T.CylinderGeometry(.040,.040,a.distanceTo(b),10),
        new T.MeshStandardMaterial({color:'#66758f',roughness:.75}))
      path.position.copy(a).lerp(b,.5)
      path.quaternion.setFromUnitVectors(up,b.clone().sub(a).normalize())
      geometry.add(path)
    }
    pos.forEach((a,i)=>{
      if(!show(a))return
      const value=values[i],scaled=display==='Sites'?Math.abs(value)/max:0
      const color=new T.Color('#8c9eb7').lerp(new T.Color(value<0?'#ff779c':'#52e2d4'),Math.sqrt(scaled))
      const radius=display==='Sites'?.225+.47*Math.cbrt(scaled):.23
      const sphere=new T.Mesh(new T.SphereGeometry(radius,32,24),new T.MeshStandardMaterial({color,roughness:.38,metalness:.12}))
      sphere.position.copy(a);sphere.userData.index=i;picks.push(sphere);geometry.add(sphere)
      if(i===site||i===probe){
        const ring=new T.Mesh(new T.RingGeometry(radius+.08,radius+.117,64),new T.MeshBasicMaterial({color:i===site?'#ffce73':'#ffffff',side:T.DoubleSide,transparent:true,depthTest:false}))
        ring.userData.ring=true;ring.position.copy(a);ring.renderOrder=9;geometry.add(ring)
      }
    })
    render()
  }
  function volumeFor(p:Props){
    release(field);texture?.dispose();texture=null
    if(p.display!=='Sites'&&p.grid){
      texture=drawField(field,{...p.grid,absMax:p.max,meta:{signed:p.signed,instrument:true,palette:'diverging'}},{
        isoLevel:p.iso,showIso:p.display==='Surface',showSlice:p.display==='Slice',
        sliceFrac:p.cut,sliceAxis:p.axis,raymarch:p.display==='Volume',opacityScale:1.18})
    }
    render()
  }
  return {geometryFor,volumeFor,setPose(next:Pose){pose=next;render()},
    hit(x:number,y:number){ray.setFromCamera(new T.Vector2(x,y),camera);return ray.intersectObjects(picks)[0]?.object.userData.index},
    dispose(){resize.disconnect();release(geometry);release(field);texture?.dispose();renderer.dispose()}}
}
export function Crystal(props:Props){
  const ref=useRef<HTMLCanvasElement>(null),scene=useRef<ReturnType<typeof init>|null>(null)
  const drag=useRef<number[]>([])
  const {pose,grid,max,site,probe,values,display,axis,cut,iso,clip,run}=props
  useEffect(()=>{const s=init(ref.current!);scene.current=s;return ()=>s.dispose()},[])
  useEffect(()=>scene.current?.geometryFor(props),[run,values,site,probe,display,max,axis,cut,clip])
  useEffect(()=>scene.current?.volumeFor(props),[grid,display,max,axis,cut,iso])
  useEffect(()=>scene.current?.setPose(pose),[pose])
  return <canvas ref={ref} aria-label={run.kind+' crystal. Drag to orbit. Click an atom to select.'}
    onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current=[e.clientX,e.clientY,pose.yaw,pose.pitch]}}
    onPointerMove={e=>{
      const [x,y,yaw,pitch]=drag.current
      if(!drag.current.length||Math.hypot(e.clientX-x,e.clientY-y)<3)return
      props.turn({...pose,yaw:yaw-(e.clientX-x)*.011,pitch:Math.min(1.55,Math.max(-1.55,pitch+(e.clientY-y)*.011))})
    }}
    onPointerCancel={()=>drag.current=[]}
    onPointerUp={e=>{
      const [x,y]=drag.current;drag.current=[]
      const r=e.currentTarget.getBoundingClientRect()
      if(Math.hypot(e.clientX-x,e.clientY-y)>3)return
      const i=scene.current?.hit(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height)
      if(i!=null)props.pick(i)
    }}
    onWheel={e=>props.turn({...pose,zoom:Math.max(.52,Math.min(4.3,pose.zoom*Math.exp(-e.deltaY*.001)))})}/>
}
