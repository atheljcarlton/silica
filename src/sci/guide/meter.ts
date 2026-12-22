// Repeatable Born sampling. One independent preparation per recorded coordinate.
export function detector(total=2048,seed=29481){
  const uniform=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)+.5)/4294967296
  const points:number[][]=[]
  while(points.length<total){
    const r=Math.sqrt(-2*Math.log(uniform())),a=2*Math.PI*uniform()
    const x=12+2.4*r*Math.cos(a),y=7+1.7*r*Math.sin(a)
    if(x>=0&&x<24&&y>=0&&y<14)points.push([x,y])
  }
  return points
}
export const hits=detector()
export function bins(width:number){
  const n=new Array(24/width).fill(0)
  for(const [x] of hits)n[Math.floor(x/width)]++
  return n
}
function erf(x:number){
  const t=1/(1+.3275911*Math.abs(x))
  return Math.sign(x)*(1-t*(.254829592+t*(-.284496736+t*(1.421413741+t*(-1.453152027+t*1.061405429))))*Math.exp(-x*x))
}
const norm=erf(12/2.4/Math.SQRT2)
export const density=(x:number)=>Math.exp(-.5*((x-12)/2.4)**2)/(2.4*Math.sqrt(2*Math.PI)*norm)
export const area=(w:number)=>erf(w/2/2.4/Math.SQRT2)/norm
export const transmission=(v:number,d:number)=>{
  const E=.2,r=v-E,z=d*Math.sqrt(Math.abs(r)*.19/.0380998212)
  const f=z===0?1:(r>0?Math.sinh(z):Math.sin(z))/z
  return 1/(1+v*v*d*d*.19/(4*E*.0380998212)*f*f)
}
export const field=(v:number)=>({field:-v/100,energy:-v})
export const interference=(deg:number)=>Math.cos(deg*Math.PI/360)**2
export const energy=(cycles:number)=>.0380998212/.19*(cycles*2*Math.PI/24)**2
export function groupLevels(path:number[][],width:number){
  const counts=new Array(Math.round(30/width)).fill(0)
  for(const row of path)for(const e of row.slice(0,8)) counts[Math.floor((e+14)/width)]++
  return counts
}
export type Setting={x:number,y:number,site:number}
export const initial=(id:string):Setting=>({
  x:({spectrum:16,amplitude:1,outer:14,balance:.01,detect:5,count:0,area:2,phase:90,wave:3,barrier:.25,bond:5,split:5,bands:0,
    states:0,swap:0,hole:0,heat:40,volts:0,resist:0,junction:-1,bias:0,gate:0,channel:0,logic:0} as Record<string,number>)[id],
  y:id==='barrier'?1:0,site:4
})
export const pct=(x:number)=>(100*x).toFixed(1)+'%'
export const exp=(x:number)=>x===0?'0':x.toExponential(2).replace('e+','e')
export type Reading={label:string,value:string,detail:string,ok:[boolean,boolean]}
export function read(id:string,{x,y,site}:Setting,data:any):Reading{
  const record=(label:string,value:string,detail:string,a:boolean,b:boolean):Reading=>({label,value,detail,ok:[a,b]})
  switch(id){
    case 'detect':{
      const n=y?2048:384,k=hits.slice(0,n).filter(([v])=>Math.abs(v-x)<=1.5).length
      return record('Inside the window',pct(k/n),k+' of '+n.toLocaleString('en-US')+' detections',k/n>=.4,!!y)
    }
    case 'count':return record('Tallest column',x?Math.max(...bins(x))+' hits':'2,048 hits',x?24/x+' bins · '+x+' nm each':'All detections',x===3,x===1)
    case 'area':return record('Inside the window',y?pct(area(x)):'2,048 hits',y?'Predicted over '+x+' nm':'Measured distribution',!!y,x>=6)
    case 'amplitude':return record('Detector A',pct(x*x),'Detector B  ·  '+pct(1-x*x),x===.5,y===180)
    case 'outer':return record('Outer electrons',String(x-(x===5?2:10)),x+' protons · '+x+' electrons',x===15,x===5)
    case 'balance':{
      const k=Math.round(60+(x-.01)*50)
      return record(y?'Net electron current density':'Diffusion current density',(y?(Math.abs(data.Jn[k])<1e-8?0:data.Jn[k]):data.diffN[k]).toFixed(1)+' A/cm²',y?'Drift  ·  '+data.driftN[k].toFixed(1)+' A/cm²':'Probe at '+x.toFixed(2)+' µm',x===.19,!!y&&Math.abs(data.Jn[k])<1e-8)
    }
    case 'phase':return record('Detector A',pct(interference(x)),'Detector B  ·  '+pct(1-interference(x)),x===180,x===0)
    case 'wave':return record('Kinetic energy',energy(x).toFixed(3)+' eV',x+' cycles in 24 nm',x===6,!!y)
    case 'barrier':return record('Transmitted flow',pct(transmission(x,y)),'Reflected  ·  '+pct(1-transmission(x,y)),x>=.4,y>=3)
    case 'bond':case 'split':return record(id==='bond'?'Midpoint density':'Level splitting',id==='bond'?data.wave(0,0)**2<1e-10?'0 Å⁻³':(data.wave(0,0)**2).toFixed(4)+' Å⁻³':(data.antibonding-data.bonding).toFixed(2)+' eV',y?'Opposite phase':'Same phase',x<=(id==='bond'?2.5:3),!!y)
    case 'bands':return record('Gap on this path',data.gap>0?data.gap.toFixed(3)+' eV':'No open gap',y?'4 filled bands':'2 Si atoms per cell',x===100&&data.gap>0,!!y)
    case 'states':return record('Sampled states','648',x?x.toFixed(2)+' eV per bin':'8 bands × 81 samples',x===.2,x===.1)
    case 'spectrum':{
      const r=data.runs[1],n=r.occ[x-1],e=r.energies[x-1]-r.mu
      return record('State '+x+' occupation',n.toFixed(2)+' of 2 e⁻',e.toFixed(2)+' eV · P weight '+pct(r.weights[x-1][4]),x===17&&Math.abs(n-1)<.01,x===18&&n<.01)
    }
    case 'swap':{
      const s=data.runs[x],delta=s.delta.reduce((a:number,b:number)=>a+b,0)
      return record('Outer electrons',s.raw.count+' e⁻',x?'Change in cell  ·  '+(delta>0?'+':'')+delta.toFixed(0)+' e⁻':'8 silicon atoms × 4',x===1&&delta>.99,x===2&&delta<-.99)
    }
    case 'hole':return record('Missing at site '+(site+1),pct(x?data.hole[site]:0),'Total deficit  ·  '+(x?data.norm.toFixed(2):'0.00')+' e⁻',!!x,y>.5)
    case 'heat':return record('Donors ionized',pct(data.ionized/1e15),'Electrons  ·  '+exp(data.n)+' cm⁻³',x===300,x>650&&data.p>1e15)
    case 'volts':return record('Electric field',(-10*x).toFixed(1)+' MV/m',x?'Points to the left':'Equal potentials',x===1,!!y)
    case 'resist':return record('Resistance',(y?data.diffusiveR_kOhm:data.ballisticR_kOhm)[x].toFixed(2)+' kΩ',y?'Scattering enabled':'Clean wire',data.lengthsNm[x]>=8,!!y)
    case 'junction':{
      const i=Math.round(60+x*50)
      return record('Probe at '+x.toFixed(2)+' µm',exp(data.n[i]+data.p[i])+' cm⁻³','Mobile electrons + holes',x===0,!!y)
    }
    case 'bias':return record('Current density',exp(Math.abs(data.jTotalAcm2)<1e-12?0:data.jTotalAcm2)+' A/cm²','Potential step  ·  '+(data.phi.at(-1)-data.phi[0]).toFixed(2)+' V',x===-.45,x===.45)
    case 'gate':return record('Surface electrons',exp(data.n[22])+' cm⁻³','Holes  ·  '+exp(data.p[22])+' cm⁻³',x===.3&&data.p[22]<1e15,x===1&&data.n[22]>data.p[22])
    case 'channel':return record('Drain current',exp(data.idMa*1000)+' µA','Surface  ·  '+exp(data.n[22])+' e⁻/cm³',x===1&&data.idMa>.01,x===0&&data.idMa<1e-5)
    case 'logic':return record('Output voltage',data.vout[Math.round(x*50)].toFixed(2)+' V','Supply  ·  1.80 V',x===1.8,!!y&&x===.9)
    default:throw Error('Missing observation for '+id)
  }
}
