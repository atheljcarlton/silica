import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { metalTop,stack,routePath } from './interconnect.js'
import {tracePoints} from './render.js'

// Studio illumination for the polished metal and silicon. Kept local so the
// microscope can be used without any external textures or network services.
function environment(){
  const w=384,h=192,buf=new Float32Array(w*h*4)
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=i/w,v=j/h,p=(j*w+i)*4
    const light=(x,y,s,t)=>Math.exp(-(((u-x)/s)**2+((v-y)/t)**2))
    const a=light(.24,.68,.07,.19)*4+light(.61,.8,.12,.085)*4+light(.83,.53,.012,.13)*5+light(.06,.56,.02,.12)*2+light(.46,.56,.019,.25)*3
    const b=light(.7,.39,.17,.06)*1.8
    const tint=.11+v*.3
    buf[p]=tint+a+b*.13;buf[p+1]=tint+a+b*.21;buf[p+2]=tint*1.2+a+b;buf[p+3]=1
  }
  const tex=new T.DataTexture(buf,w,h,T.RGBAFormat,T.FloatType)
  tex.mapping=T.EquirectangularReflectionMapping;tex.needsUpdate=true
  return tex
}
const col={silicon:0x324263,well:0x5a4693,p:0xbb6aff,n:0x11dfcb,sti:0x6985aa,poly:0xd34d46,cu:0xf68c46,w:0xc0cce6}
const boxGeo=new T.BoxGeometry(1,1,1).toNonIndexed()
const vertex=new T.Vector3()
const warm=0xffb176
export function microscope(dom){
  const renderer=new T.WebGLRenderer({canvas:dom,antialias:true,alpha:true,powerPreference:'high-performance'})
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
  const scene=new T.Scene(),camera=new T.OrthographicCamera()
  scene.environment=environment()
  scene.environmentIntensity=.68
  const sun=new T.DirectionalLight(0xfff7eb,1.85)
  sun.position.set(-6,13,5);sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-10,right:10,top:10,bottom:-10,near:.1,far:45})
  sun.shadow.mapSize.set(1536,1536)
  sun.shadow.bias=-.00024;sun.shadow.normalBias=.012
  const rim=new T.DirectionalLight(0x9badff,1.62)
  rim.position.set(7,5,-8)
  scene.add(new T.HemisphereLight(0xd9dfff,0x6351bd,.53),sun,rim)
  const structure=new T.Group()
  scene.add(structure)
  const mats=new Map()
  let key='',prev,prevScale=0,prevW,prevH
  function material(color,metalness=.13,roughness=.43,opacity=1,emission=0){
    const key=[color,metalness,roughness,opacity,emission].join('-')
    if(!mats.has(key))mats.set(key,new T.MeshStandardMaterial({
      color,metalness,roughness,emissive:color,emissiveIntensity:emission,
      transparent:opacity<1,opacity,depthWrite:opacity>=1,side:opacity<1?T.DoubleSide:T.FrontSide,
    }))
    const m=mats.get(key)
    if(!m.userData.finish){
      m.userData.finish=true
      // Brushed conductor highlights, fine film texture, edge darkening.
      m.onBeforeCompile=shader=>{
        shader.vertexShader='varying vec3 world;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nworld=position;')
        shader.fragmentShader='varying vec3 world;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
          float grain=fract(sin(dot(floor(world*vec3(97.,80.,267.)),vec3(32.182,97.233,44.127)))*42354.38);
          float sweep=world.x*.86+world.z*.4+world.y*.7+cameraPosition.x*.087;
          float roll=.5+.5*sin(sweep*1.44);
          float fine=sin(world.z*274.+sin(world.x*3.1)*.31);
          if(metalness>.63){
            float spec=pow(roll,6.)*.45+pow(.5+.5*cos(sweep*3.7),8.)*.20;
            outgoingLight*=.42+.38*roll+.09*grain+.024*fine;
            outgoingLight+=spec*(diffuseColor.rgb+.24);
          }else{
            outgoingLight*=.53+.31*roll+.14*grain;
            outgoingLight+=vec3(.027,.038,.067)*pow(roll,4.);
          }
          #include <opaque_fragment>`)
      }
    }
    return m
  }
  const copper=material(col.cu,.82,.23),silver=material(0xb7d4f9,.86,.235)
  const tungsten=material(col.w,.8,.28),oxide=material(0xa7c7eb,.31,.24,.13)
  const channel=material(0x5affea,.19,.28,1,.42),gateOxide=material(0xf2ebc7,.1,.19)
  const liner=material(0x3d3d5f,.69,.32),silicide=material(0x626782,.77,.23)
  const mask=material(0x97a6c3,.36,.3),poly=material(0xc9403e,.43,.28)
  function clear(){
    for(const obj of structure.children)obj.geometry.dispose()
    structure.clear()
  }
  function build(c,st){
    clear()
    const {w,d,mos}=c,{spread,cut,hide,sim,focus,selected,pop,hdlSim,signal}=st
    const limit=cut==='full'?Infinity:cut
    const groups=new Map()
    function cube(x,y,z,width,height,depth,mat,r=0){
      if(z-depth/2>=limit||width<.001||height<.001||depth<.001)return
      if(z+depth/2>limit){const start=z-depth/2;z=(start+limit)/2;depth=limit-start}
      if(depth<=.001)return
      const g=r?new RoundedBoxGeometry(width,height,depth,1,Math.min(r,width/2,depth/2,height/2)):boxGeo.clone().scale(width,height,depth)
      g.translate(x,y+height/2,z)
      if(!groups.has(mat))groups.set(mat,[])
      groups.get(mat).push(g)
    }
    const h=mos?1.49:.68
    // Split the bulk beneath active regions, so a section exposes *solid*
    // implants and oxide boundaries rather than transparent surface decals.
    cube(0,-h,0,w,h-(mos?.91:.055),d,material(0x243253,.44,.36),.025)
    if(mos){
      const body=material(col.silicon,.29,.42),well=material(col.well,.35,.38)
      for(const s of [-1,1]){
        const pm=s<0,sub=pm?well:body
        const implant=material(pm?col.p:col.n,.28,.27,1,.08)
        const bodyTap=material(pm?col.n:col.p,.3,.26)
        const zs=s*d/4
        cube(0,-.91,zs,w,.547,d/2,sub)
        const windows=[]
        if(!hide.active){
          for(const dev of c.devices.filter(t=>(t.type==='PMOS')===pm)){
            const {x,z,h:depth,id}=dev
            const dz=2.21
            windows.push({x,z,h:depth,w:dz*2})
            const lit=sim.active.includes(id)
            const lifting=pop?.id===dev.id?pop.lift:0
            for(const side of [-1,1]){
              // Abrupt junction, shallow extension under the spacer, salicide.
              const xx=x+side*1.27
              cube(xx,-.363+lifting,z,1.88,.389,depth,implant,.032)
              cube(x+side*.281,-.106+lifting,z,.108,.118,depth,implant,.01)
              cube(x+side*.281,-.363,z,.108,.256,depth,sub)
              if(!hide.contacts)cube(x+side*1.375,.026+lifting,z,.59,.036,depth-.26,silicide,.014)
            }
            cube(x,-.363,z,.454,.369,depth,sub)
            if(lit)cube(x,.006,z,.496,.022,depth,channel)
            if(!hide.gate){
              const y=.028+spread*.22+lifting
              cube(x,y,z,.53,.055,depth,gateOxide,.01)
              const gz=c.pins[id+'.G'].z,end=z+s*(depth/2+.24)
              const mid=(gz+end)/2
              cube(x,y+.055,mid,.466,.232,Math.abs(gz-end)+.42,poly,.027)
              cube(x,y+.287,mid,.464,.038,Math.abs(gz-end)+.415,material(0xff9d68,.66,.25),.016)
              for(const side of [-1,1])cube(x+side*.286,y+.027,mid,.12,.224,Math.abs(gz-end)+.4,mask,.04)
            }
            if(selected===id)for(const sign of [-1,1]){
              cube(x,.031,z+sign*(depth/2+.076),4.54,.015,.049,channel)
              cube(x+sign*2.27,.031,z,.054,.015,depth+.18,channel)
            }
          }
          const tap=c.pins[pm?'well':'bulk']
          windows.push({x:tap.x,z:tap.z,h:1.05,w:.88})
          cube(tap.x,-.363,tap.z,.88,.385,1.05,bodyTap,.025)
          cube(tap.x,.026,tap.z,.5,.037,.77,silicide,.017)
        }
        // Partition the top slab around the device and shallow isolation.
        const edges=[-w/2,w/2,...windows.flatMap(t=>[t.x-t.w/2,t.x+t.w/2])].sort((a,b)=>a-b)
        for(let i=1;i<edges.length;i++){
          const left=edges[i-1],right=edges[i],mid=(left+right)/2
          const row=windows.filter(t=>Math.abs(mid-t.x)<t.w/2)
          let prev=zs-d/4
          const slab=(start,end)=>{
            if(end-start<.001)return
            cube(mid,-.363,(start+end)/2,right-left,.363,end-start,sub)
          }
          for(const t of row.sort((a,b)=>a.z-b.z)){
            slab(prev,t.z-t.h/2);prev=t.z+t.h/2
          }
          slab(prev,zs+d/4)
        }
        for(const t of windows)for(const sign of [-1,1]){
          cube(t.x,.002,t.z+sign*(t.h/2+.065),t.w+.24,.034,.13,mask,.01)
          cube(t.x+sign*(t.w/2+.067),.002,t.z,.13,.034,t.h,mask,.01)
          if(limit!==Infinity)cube(t.x+sign*(t.w/2+.067),-.345,Math.min(t.z+t.h/2,limit)+.002,.135,.365,.012,mask)
        }
      }
      // Oxide at the isolation boundary, cut-line fiducials and a thin
      // passivation skin make the exposed stack readable at die scale.
      const trench=material(0x7695bd,.44,.29)
      cube(0,.003,0,w-.01,.011,.09,trench)
      for(const s of [-1,1]){
        cube(s*(w/2-.1),.004,0,.023,.01,d-.18,mask)
        cube(0,.004,s*(d/2-.1),w-.2,.01,.023,mask)
        for(const j of [-1,1]){
          const x=s*(w/2-.38),z=j*(d/2-.38)
          cube(x,.017,z,.36,.014,.035,trench)
          cube(x,.017,z,.035,.014,.36,trench)
          for(let i=0;i<13;i++)cube(x-s*i*.082,.009,z-j*.36,.021,.012,i%4===0?.16:.081,mask)
        }
        for(let i=0;i<4;i++){
          cube(0,-1.445+i*.028,s*(d/2+.002),w,.014,.005,trench)
          cube(s*(w/2+.002),-1.445+i*.028,0,.005,.014,d,trench)
        }
      }
      if(!hide.contacts)for(const p of Object.values(c.pins)){
        if(p.kind!=='pad'&&p.kind!=='tap')continue
        const gate=p.label==='G'
        const origin=gate?.35+spread*.22:.056
        const top=stack[1].base+spread
        const offsets=gate?[0]:p.kind==='tap'?[-.19,.19]:p.z<0?[-.55,0,.55]:[-.34,.34]
        for(const offset of offsets){
          cube(p.x,origin,p.z+offset,.213,top-origin,.213,tungsten,.018)
          cube(p.x,origin,p.z+offset,.26,.045,.26,liner,.011)
        }
      }
      if(!hide.oxide){
        const m1Base=stack[1].base+spread,m1Top=metalTop(1,spread),m2Base=stack[2].base+spread*2
        cube(0,.04,0,w-.02,Math.max(.05,m1Base-.04),d-.02,oxide)
        cube(0,m1Top,0,w-.02,Math.max(.05,m2Base-m1Top),d-.02,oxide)
      }
      // Metal, contact and via geometry comes from exactly the rectangles the
      // extractor used. Removed vias leave separate landings on M1 and M2.
      for(const r of c.segments){
        const {layer:k,x1,x2,z1,z2}=r
        if(hide[k])continue
        const y=stack[k].base+spread*k,H=stack[k].thickness
        const root=c.find(r.net)
        const selectedNet=focus&&c.find(focus)===root
        const isFault=sim.read(r.net)==='X'||c.faultNets?.has(root)
        const m=isFault?material(0xff2844,.25,.24,1,.34):selectedNet?channel:k===1?copper:silver
        cube((x1+x2)/2,y,(z1+z2)/2,x2-x1,H,z2-z1,m,.023)
        cube((x1+x2)/2,y-.018,(z1+z2)/2,x2-x1-.013,.019,z2-z1-.013,liner)
        if(r.kind==='rail')for(const j of [-1,1])cube((x1+x2)/2,y+H,(z1+z2)/2+j*.21,x2-x1-.11,.004,.013,material(0xffcf93,.7,.17))
      }
      if(!hide.vias)for(const v of c.vias){
        const start=metalTop(1,spread),end=stack[2].base+spread*2
        cube(v.x,start,v.z,.19,end-start,.19,copper,.017)
        cube(v.x,start,v.z,.257,.047,.257,tungsten,.012)
      }
    }else{
      // Hierarchical cells remain open. Render representative standard-cell
      // rows, straps and contacts until the learner enters an instance.
      cube(0,-.055,0,w,.055,d,material(0x30354c,.36,.51))
      for(const p of c.devices){
        const x=p.x,z=p.z,chosen=selected===p.id
        const complex=/RAM|Register|CPU|Memory|ROM|Screen|16|ALU/.test(p.type)
        const count=complex?6:p.type==='Nand'?2:3
        const rows=complex?Math.max(2,Math.round(p.h/.75)):1
        const pitch=(p.width-.09)/count
        for(let j=0;j<rows;j++)for(const s of [-1,1]){
          const gap=p.h/rows,Z=z-p.h/2+(j+.5)*gap+s*gap*.19
          cube(x,.01,Z,p.width,.03,gap*.38,material(s<0?0x635095:0x2b6b83))
          for(let i=0;i<count;i++){
            const X=x-p.width/2+.045+pitch*(i+.5)
            cube(X,.043,Z,pitch*.9,.022,gap*.24,material(s<0?col.p:col.n,.24,.32))
            cube(X,.066,Z,.064,.051,gap*.38,poly)
            cube(X-pitch*.32,.068,Z,.055,.095,.064,tungsten)
          }
          cube(x,.155,Z+s*gap*.106,p.width,.035,.05,chosen?channel:copper)
        }
      }
      const activeTrace=material(0x4cf7d4,.45,.25,1,.22)
      for(const [i,w] of c.wires.entries()){
        const points=tracePoints(w.from,w.to)
        const netVal=signal?signal[w.net]:hdlSim?.readNet(w.net)
        const netHot=typeof netVal==='number'&&netVal!==0
        for(let j=1;j<points.length;j++){
          const [x,z]=points[j-1],[X,Z]=points[j],horizontal=z===Z
          cube((x+X)/2,horizontal?.244:.375,(z+Z)/2,Math.abs(x-X)+.071,.045,Math.abs(z-Z)+.071,focus===w.net?channel:netHot?activeTrace:horizontal?copper:silver)
          cube(x,.225,z,.069,.162,.069,tungsten)
        }
      }
    }
    for(const [mat,list] of groups){
      const mesh=new T.Mesh(mergeGeometries(list),mat)
      mesh.castShadow=!mat.transparent;mesh.receiveShadow=true
      structure.add(mesh)
      for(const g of list)g.dispose()
    }
    renderer.shadowMap.needsUpdate=true
  }
  function draw(pr,c,st,ratio){
    const {scale:s,width:w,height:h,cx,cy,a,b,u,v}=pr
    if(prevScale!==ratio||prevW!==w||prevH!==h){
      renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);prevW=w;prevH=h;prevScale=ratio
    }
    const hdlKey=st.hdlSim?Object.entries(st.hdlSim.nets).map(([k,v])=>k+':'+v).join(','):''
    const fingerprint=[st.spread,st.cut,JSON.stringify(st.hide),st.sim?.active,st.focus,st.selected,st.pop?.lift,st.sim?.short,hdlKey].join('|')
    if(c!==prev||fingerprint!==key){
      build(c,st);prev=c;key=fingerprint
    }

    camera.position.set(b*v*38,u*38,a*v*38);camera.up.set(-u*b,v,-u*a);camera.lookAt(0,0,0)
    camera.left=-cx/s;camera.right=(w-cx)/s;camera.top=cy/s;camera.bottom=(cy-h)/s
    camera.near=.01;camera.far=120;camera.updateProjectionMatrix()
    renderer.render(scene,camera)
  }
  return {draw,dispose(){clear();for(const mat of mats.values())mat.dispose();scene.environment.dispose();sun.shadow.dispose();renderer.dispose()}}
}
