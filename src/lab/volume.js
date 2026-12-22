import * as T from 'three'
import {edgeTable,triTable} from 'three/examples/jsm/objects/MarchingCubes.js'
import {sampleColormap} from './colormaps.js'

const corners=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]]
const edges=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]]
// Indexed Marching Cubes. Adjacent cells share the vertex on a grid edge,
// including across anisotropic grids. Normals are averaged over incident faces.
export function surface(v,fraction,sign=1){
  const {nx,ny,nz,values,bounds:b}=v
  const dx=(b.xMax-b.xMin)/(nx-1),dy=(b.yMax-b.yMin)/(ny-1),dz=(b.zMax-b.zMin)/(nz-1)
  const iso=v.absMax*fraction,offset=corners.map(([i,j,k])=>i+j*nx+k*nx*ny)
  const positions=[],indices=[],cache=new Map(),ids=new Int32Array(12)
  for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
    const start=x+nx*(y+ny*z)
    let mask=0
    for(let i=0;i<8;i++)if(values[start+offset[i]]*sign>=iso)mask|=1<<i
    if(!edgeTable[mask])continue
    for(let j=0;j<12;j++){
      if(!(edgeTable[mask]&(1<<j)))continue
      const [a,d]=edges[j],ia=start+offset[a],ib=start+offset[d]
      const key=Math.min(ia,ib)*3+(Math.abs(ia-ib)===1?0:Math.abs(ia-ib)===nx?1:2)
      if(!cache.has(key)){
        const t=(sign*iso-values[ia])/(values[ib]-values[ia])
        const blend=k=>corners[a][k]+t*(corners[d][k]-corners[a][k])
        cache.set(key,positions.length/3)
        positions.push(b.xMin+(x+blend(0))*dx,b.yMin+(y+blend(1))*dy,b.zMin+(z+blend(2))*dz)
      }
      ids[j]=cache.get(key)
    }
    for(let j=mask*16;triTable[j]!==-1;j+=3)indices.push(ids[triTable[j+2]],ids[triTable[j+1]],ids[triTable[j]])
  }
  return {positions:new Float32Array(positions),indices:new Uint32Array(indices)}
}
function add(g,geom,mat,position){
  const obj=new T.Mesh(geom,mat)
  obj.userData={ownGeo:true,ownMat:true}
  if(position)obj.position.copy(position)
  g.add(obj)
  return obj
}
export function drawField(g,v,opts){
  const {nx,ny,nz,bounds:b,meta,values,absMax}=v
  const {isoLevel=.32,showIso=true,showSlice=true,sliceFrac=.5,sliceAxis='z',raymarch=false,logScale=false,opacityScale=1.0,scientificMode=false}=opts
  const size=new T.Vector3(b.xMax-b.xMin,b.yMax-b.yMin,b.zMax-b.zMin)
  const origin=new T.Vector3(b.xMin,b.yMin,b.zMin),center=size.clone().multiplyScalar(.5).add(origin)
  if(showIso)for(const sign of meta.signed?[1,-1]:[1]){
    const mesh=v.surfaces?.find(s=>s.sign===sign&&s.threshold===isoLevel)??surface(v,isoLevel,sign)
    if(!mesh.indices.length)continue
    const geom=new T.BufferGeometry()
    geom.setAttribute('position',new T.BufferAttribute(mesh.positions,3));geom.setIndex(new T.BufferAttribute(mesh.indices,1));geom.computeVertexNormals()
    const rgb=sampleColormap(meta.palette,sign>0?.77:.16)
    const color=meta.instrument?new T.Color(sign>0?'#52e2d4':'#ff779c'):new T.Color().setRGB(...rgb,T.SRGBColorSpace)
    const mat=scientificMode
      ? new T.MeshLambertMaterial({color,transparent:true,opacity:Math.min(.85,.52*opacityScale),depthWrite:false,side:T.DoubleSide})
      : new T.MeshPhysicalMaterial({color,clearcoat:1,clearcoatRoughness:.13,metalness:.15,roughness:.2,transparent:true,opacity:Math.min(.9,.42*opacityScale),depthWrite:false,side:T.DoubleSide,emissive:color,emissiveIntensity:.2})
    if(!scientificMode){
      mat.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
        float rim=pow(1.0-abs(dot(normal,normalize(vViewPosition))),2.2);
        outgoingLight+=rim*(diffuseColor.rgb+.28);
        diffuseColor.a=(.25+rim*.52)*${opacityScale.toFixed(2)};
        #include <opaque_fragment>`)}
    }
    add(g,geom,mat)
  }
  if(!showSlice&&!raymarch)return null
  // Signed, linearly-filterable scalar field with 16 bits per sample. Decode
  // after interpolation to avoid reliance on float-linear texture support.
  const data=new Uint8Array(values.length*2)
  for(let i=0;i<values.length;i++){
    const q=Math.round((.5+.5*values[i]/absMax)*65535)
    data[2*i]=q>>8;data[2*i+1]=q&255
  }
  const tex=new T.Data3DTexture(data,nx,ny,nz)
  tex.format=T.RGFormat;tex.type=T.UnsignedByteType;tex.minFilter=tex.magFilter=T.LinearFilter;tex.unpackAlignment=1;tex.needsUpdate=true
  const uniforms={
    fieldTex:{value:tex},lower:{value:origin},extent:{value:size},count:{value:new T.Vector3(nx,ny,nz)},
    signedField:{value:meta.signed},threshold:{value:isoLevel},logScale:{value:Boolean(logScale)},
    opacityScale:{value:opacityScale},scientificMode:{value:Boolean(scientificMode)}
  }
  const vertexShader=`varying vec3 pos;
    void main(){pos=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);}`
  const prelude=`precision highp sampler3D;
    uniform sampler3D fieldTex;uniform vec3 lower,extent,count;uniform float threshold,opacityScale;
    uniform bool signedField,logScale,scientificMode;varying vec3 pos;
    float sampleAt(vec3 p){vec2 rg=texture(fieldTex,(.5+p*(count-1.))/count).rg;
      return dot(rg,vec2(256.,1.))*(2./257.)-1.;}
    float mapMag(float a){
      if(!logScale) return a;
      return clamp(log(1.+99.*a)/log(100.),0.,1.);
    }
    vec3 ramp(float n){float m=mapMag(clamp(abs(n),0.,1.));
      vec3 hue=n<-.0001?vec3(.96,.29,.58):vec3(.18,.91,.94);
      return mix(vec3(.055,.074,.10),n<-.0001?vec3(1.,.467,.612):vec3(.322,.886,.831),sqrt(m));}`
  if(raymarch){
    const mat=new T.ShaderMaterial({uniforms,vertexShader,transparent:true,depthWrite:false,side:T.BackSide,fragmentShader:prelude+`
      void main(){
        vec3 eye=(cameraPosition-lower)/extent;
        vec3 ray=normalize((pos-cameraPosition)/extent);
        vec3 a=-eye/ray,b=(1.-eye)/ray;
        vec3 start=min(a,b),stop=max(a,b);
        float lo=max(0.,max(start.x,max(start.y,start.z))),hi=min(stop.x,min(stop.y,stop.z));
        float dt=(hi-lo)/96.;if(dt<=0.)discard;
        vec3 eps=1.0/max(count,vec3(4.0));
        vec3 lightDir=normalize(vec3(.55,.78,.62));
        vec4 accum=vec4(0.);
        for(int i=0;i<96;i++){
          vec3 uvw=eye+ray*(lo+(float(i)+.5)*dt);
          float v=sampleAt(uvw);
          float av=mapMag(abs(v));
          // Empty-space skipping below density threshold
          if(av < threshold*.14) continue;
          float alpha=1.-exp(-dt*11.*opacityScale*smoothstep(threshold*.12,1.,av));
          vec3 col=ramp(v);
          // Central-difference 3D gradient lighting for volumetric shape perception
          if(!scientificMode && alpha > .012){
            vec3 grad=vec3(
              sampleAt(uvw+vec3(eps.x,0.,0.))-sampleAt(uvw-vec3(eps.x,0.,0.)),
              sampleAt(uvw+vec3(0.,eps.y,0.))-sampleAt(uvw-vec3(0.,eps.y,0.)),
              sampleAt(uvw+vec3(0.,0.,eps.z))-sampleAt(uvw-vec3(0.,0.,eps.z))
            );
            float gLen=length(grad);
            if(gLen>1e-4){
              vec3 N=grad/gLen;
              float diff=0.58+0.42*abs(dot(N,lightDir));
              vec3 H=normalize(lightDir-ray);
              float spec=pow(abs(dot(N,H)),16.)*.22;
              col=col*diff+vec3(spec);
            }
          }
          accum+=vec4(col,1.)*alpha*(1.-accum.a);
          if(accum.a>.985)break;
        }
        if(accum.a<1e-3)discard;
        gl_FragColor=vec4(accum.rgb/max(.001,accum.a),accum.a);
      }`})
    add(g,new T.BoxGeometry(...size.toArray()),mat,center)
  }
  if(showSlice){
    const axis=sliceAxis==='x'?0:sliceAxis==='y'?1:2
    const mat=new T.ShaderMaterial({uniforms,vertexShader,transparent:true,depthWrite:false,side:T.DoubleSide,fragmentShader:prelude+`
      void main(){
        float n=sampleAt((pos-lower)/extent);
        float f=mapMag(abs(n))*10.;
        float width=max(.001,fwidth(f));
        float line=1.-smoothstep(.28*width,1.1*width,abs(fract(f+.5)-.5));
        gl_FragColor=vec4(mix(ramp(n),vec3(.95,.98,1.),.72*line*smoothstep(.1,.6,f)),.87);
      }`})
    const plane=add(g,new T.PlaneGeometry(axis===0?size.z:size.x,axis===1?size.z:size.y),mat,center)
    if(axis===0)plane.rotation.y=Math.PI/2
    if(axis===1)plane.rotation.x=-Math.PI/2
    plane.position.setComponent(axis,origin.getComponent(axis)+size.getComponent(axis)*sliceFrac)
    plane.renderOrder=2
  }
  return tex
}
