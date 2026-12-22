// Extract scalar display samples and integrate paths along the solved electric field.
export function samples(m,mode,Na){
  if(!m)return
  const x=m.xUm||m.xNm
  const field=m.field||m.eFieldKVcm||Float64Array.from(x,(_,i)=>{
    const l=Math.max(i-1,0),r=Math.min(i+1,x.length-1)
    return -(m.phi[r]-m.phi[l])*1e4/(x[r]-x[l])
  })
  const values=({Field:field,Potential:m.phi,Bands:m.Ec,Electrons:m.n,Holes:m.p,
    Charge:m.rho||m.rhoCcm3||Float64Array.from(x,(_,i)=>1.602e-19*(m.p[i]-m.n[i]-Na))})[mode]
  const log=mode==='Electrons'||mode==='Holes'
  const max=Math.max(mode==='Charge'?1e-9:1e-8,...values.map(Math.abs))
  const intensity=Float64Array.from(values,a=>log?Math.max(0,(Math.log10(Math.max(1,a))-9)/(Math.log10(Math.max(max,1e10))-9)):a/max)
  const unit=log?'cm⁻³':mode==='Field'?'kV/cm':mode==='Charge'?'C/cm³':mode==='Bands'?'eV':'V'
  return {x,field,values,unit,intensity,max,log,lines:m.fieldY?streamlines(m):[]}
}

function streamlines(m){
  const lines=[],{nx,ny,field,fieldY}=m
  function sample(a,x,y){
    const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,k=j*nx+i
    return (1-v)*((1-u)*a[k]+u*a[k+1])+v*((1-u)*a[k+nx]+u*a[k+nx+1])
  }
  for(let k=1;k<16;k++){
    let x=k*(nx-1)/16,y=.6
    const pts=[],sign=sample(fieldY,x,y)<0?-1:1
    for(let i=0;i<150&&x>=0&&x<nx-1&&y>=0&&y<ny-1;i++){
      const u=sample(field,x,y),v=sample(fieldY,x,y),a=Math.hypot(u,v)
      if(a<.05||m.oxide[Math.round(x)+nx*Math.round(y)])break
      pts.push([x/(nx-1),y/(ny-1)])
      x+=sign*.2*u/a;y+=sign*.2*v/a
    }
    if(pts.length>3)lines.push(sign<0?pts.reverse():pts)
  }
  return lines
}
