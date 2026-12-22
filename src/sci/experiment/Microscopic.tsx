import React,{useEffect,useMemo,useState} from 'react'
import {Crystal,initialPose} from './Crystal'
import {type Sample,type Study,short,signed} from './model'
import {vacancy,neutral,bandSweep,molecule} from './evolution'
import {useStudy} from './Comparison'

const palette=['#52e2d4','#ff779c','#ffce73','#899fea']
function LinePlot({rows,xLabel,yLabel,series,mark,onPick}:{
  rows:number[][],xLabel:string,yLabel:string,series:string[],mark?:number,onPick?:(x:number)=>void}){
  const first=rows[0][0],last=rows.at(-1)![0],lo=Math.floor(Math.min(...rows.flatMap(a=>a.slice(1)))),hi=Math.max(lo+1,Math.ceil(Math.max(...rows.flatMap(a=>a.slice(1)))))
  const X=(x:number)=>54+(x-first)*592/(last-first),Y=(y:number)=>233-193*(y-lo)/(hi-lo)
  return <div className="microPlot">
    <div>{yLabel}　{series.map((s,i)=><span key={i} style={{color:palette[i]}}>{s}　</span>)}</div>
    <svg viewBox="0 0 668 273" onPointerDown={e=>{const svg=e.currentTarget
      const x=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM()!.inverse()).x
      onPick?.(first+Math.max(0,Math.min(1,(x-54)/592))*(last-first))}}>
      {[0,.25,.5,.75,1].map(f=><g key={f}>
        <path d={'M54 '+Y(lo+f*(hi-lo))+'H646'} stroke="#283544"/>
        <text x="46" y={Y(lo+f*(hi-lo))+4} textAnchor="end">{+(lo+f*(hi-lo)).toFixed(2)}</text>
        <text x={X(first+(last-first)*f)} y="252" textAnchor="middle">{+(first+(last-first)*f).toFixed(2)}</text>
      </g>)}
      {series.map((_,i)=><polyline key={i} fill="none" stroke={palette[i]} strokeWidth="2" points={rows.map(r=>X(r[0])+','+Y(r[i+1])).join(' ')}/>)}
      {mark!=null&&<path d={'M'+X(mark)+' 32V236'} stroke="white" strokeDasharray="4 4"/>}
      <text x="350" y="272" textAnchor="middle">{xLabel}</text>
    </svg>
  </div>
}
export function Bands(){
  const [distance,set]=useState(2.352),[anti,flip]=useState(false)
  const lambda=Math.min(1,(2.352/distance)**2)
  const {S,wave,bonding,antibonding}=molecule(distance,anti)
  const {gap,path,valence}=useMemo(()=>bandSweep(lambda),[lambda])
  const sweep=useMemo(()=>Array.from({length:121},(_,i)=>{const r=2.352+i*(8-2.352)/120,m=molecule(r,false);return [r,m.bonding,m.antibonding]}),[])
  const canvas=React.useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const ctx=canvas.current!.getContext('2d')!
    const pixels=ctx.createImageData(450,270)
    for(let j=0;j<270;j++)for(let i=0;i<450;i++){
      const f=wave((i-225)/40,(j-135)/40)
      const p=Math.sqrt(Math.min(1,Math.abs(f)/.45))
      const rgb=f>0?[82,226,212]:[255,119,156]
      pixels.data.set([...rgb.map((v,k)=>[12,16,25][k]*(1-p)+v*p),255],4*(j*450+i))
    }
    ctx.putImageData(pixels,0,0)
    ctx.fillStyle='white'
    for(const x of [-1,1])ctx.fillRect(223+x*distance*20,133,4,4)
  },[distance,anti])
  return <div className="microDesk">
    <div className="microPlot"><h3>Two sites · orbital amplitude</h3><canvas width={450} height={270} ref={canvas}/><p>Pink − · teal + · 11.25 × 6.75 Å plane through both nuclei</p></div>
    <div className="microPlot fullSpan"><h3>Diamond silicon · sp³d⁵s*</h3>
      <svg viewBox="0 0 460 400">
        {[-10,-5,0,5,10].map(n=><g key={n}><path d={'M45 '+(190-n*15)+'H440'} stroke="#293647"/><text x="37" y={194-n*15} textAnchor="end">{n}</text></g>)}
        {[0,32,80].map((k,i)=><g key={k}><path d={'M'+(45+k*4.9)+' 36V354'} stroke="#415268"/><text x={45+k*4.9} y="374">{['L','Γ','X'][i]}</text></g>)}
        {Array.from({length:10},(_,j)=><polyline key={j} points={path.map((r,i)=>(45+4.9*i)+','+(190-(r[j]-valence)*15)).join(' ')} fill="none" strokeWidth={j===3||j===4?2:1} stroke={j<4?'#ff779c':'#52e2d4'}/>)}
        <text x="16" y="20">eV relative to the valence maximum</text>
      </svg>
      <h3>Sampled gap {short(gap)} eV</h3>
      <p>Four filled spin-degenerate bands in pink. Distances rescale hopping by (2.352 Å / r)², an illustrative interpolation. Only the equilibrium model uses the published Si hopping values.</p>
      <p>At equilibrium the refined bulk fit gives 1.087 eV and electron masses 0.836 / 0.187 m₀ along / across the valley. Room-temperature benchmarks are 1.12 eV and about 0.98 / 0.19 m₀.</p>
    </div>
    <LinePlot rows={sweep} series={['Bonding','Antibonding']} xLabel="Separation · Å" yLabel="Energy · eV" mark={distance} onPick={set}/>
    <div className="deskControls"><button onClick={()=>flip(!anti)}>{anti?'Antibonding':'Bonding'} · Switch state</button>
      <label>Separation {short(distance)} Å <input aria-label="Separation" type="range" min="2.352" max="8" step=".004" value={distance} onChange={e=>set(+e.target.value)}/></label>
      <span>Overlap {short(S)} · Splitting {short(antibonding-bonding)} eV</span>
      <details><summary>Model scope</summary>Two normalized 1s trial functions of decay length 1 Å, symmetric or antisymmetric with overlap S. Their coupling scales with overlap, anchored to the Si ssσ hopping. This reduced dimer illustrates splitting separately from the periodic silicon calculation.</details>
    </div>
  </div>
}
const initial={model:'dft' as const,atoms:8,site:0,tempK:300}
export function LinkedStudy({thermal=false}:{thermal?:boolean}){
  const {data,error,status,cancel,resume}=useStudy(initial)
  if(!data)return <div className="refWaiting">{status||error}<button onClick={status?cancel:resume}>{status?'Cancel':'Retry'}</button></div>
  return thermal?<Thermal data={data}/>:<Hole run={data.runs[0]} edges={data.edges}/>
}
function Hole({run,edges}:{run:Sample,edges:number[]}){
  const [site,pick]=useState(0),[orb,change]=useState(1),[playing,play]=useState(false),[time,at]=useState(0)
  const [pose,turn]=useState(initialPose),[view,show]=useState('Deficit')
  const raw=run.raw!,seed=site*4+orb
  const result=vacancy(raw,seed,time)
  const rows=useMemo(()=>Array.from({length:401},(_,i)=>{const r=vacancy(raw,seed,i/50);return [i/50,r.hole[site],1-r.hole[site]]}),[seed])
  useEffect(()=>{
    if(!playing)return
    const timer=setInterval(()=>at(t=>t<7.99?t+.01:0),40)
    return ()=>clearInterval(timer)
  },[playing])
  const values=view==='Occupied'?result.occupied:view==='Full band'?run.reference:result.hole
  return <div className="microDesk">
    <div className="microPlot fullLeft">
      <h3>One removed electron · {view}</h3>
      <div className="orbitBox"><Crystal run={run} pose={pose} turn={turn} pick={pick} values={values} site={site} probe={site}
        edges={edges} display="Sites" signed={false} max={view==='Occupied'||view==='Full band'?4:1} iso={.1} axis="z" cut={.5} clip={false}/></div>
      <p>Click a site to project an orbital into the occupied Si subspace. Color and radius show site population. Total deficit {short(result.norm,7)} e⁻.</p>
    </div>
    <LinePlot rows={rows} series={['At seed','Other sites']} xLabel="Time · fs" yLabel="Deficit · e⁻" mark={time} onPick={at}/>
    <div className="microPlot"><h3>Site {site+1} · coherent evolution</h3>
      <div className="microBars">{result.hole.map((p,i)=><button key={i} onClick={()=>pick(i)}>
        <span>{i+1}</span><div><i style={{width:100*p+'%'}}/></div><code>{short(p)} e⁻</code><code>{signed(result.currents[site][i]*160.2176634,1)} µA</code>
      </button>)}</div>
      <p>Current from the selected site into each site for a positive deficit. Sum of all outgoing probability currents {signed(result.currents[site].reduce((a,b)=>a+b),3)} fs⁻¹. Fixed, periodic Löwdin Hamiltonian, without contacts or dissipation.</p>
    </div>
    <div className="deskControls">
      <button onClick={()=>play(!playing)}>{playing?'Pause':'Play'}</button>
      <label>{short(time,2)} fs <input aria-label="Time" type="range" min="0" max="8" step=".01" value={time} onChange={e=>at(+e.target.value)}/></label>
      <select aria-label="Projected orbital" value={orb} onChange={e=>change(+e.target.value)}>{['s','pₓ','pᵧ','p_z'].map((v,i)=><option key={i} value={i}>{v}</option>)}</select>
      {['Full band','Occupied','Deficit','Charge +e'].map(v=><button className={view===v?'chosen':''} key={v} onClick={()=>show(v)}>{v}</button>)}
      <details><summary>Projector</summary>One spin orbital is removed. The missing population is Pᵥ(I − P)Pᵥ summed over both spins. The +e view multiplies the same deficit by the elementary charge. Spectral propagation uses all 16 occupied spatial eigenvectors exported from PySCF.</details>
    </div>
  </div>
}
function Thermal({data}:{data:Study}){
  const [donor,set]=useState(true),[logN,dose]=useState(15),[temp,change]=useState(300),[pose,turn]=useState(initialPose)
  const N=10**logN,r=neutral(temp,N,donor)
  const run=data.runs[donor?1:2],k=donor?16:15
  const grid=run.stateGrids![k]
  const rows=useMemo(()=>Array.from({length:177},(_,i)=>{
    const a=neutral(20+5*i,N,donor)
    return [a.T,...[a.n,a.p,a.ionized].map(v=>Math.max(0,Math.log10(v)))]
  }),[N,donor])
  const occupied=donor?1-r.ionized/N:r.ionized/N
  return <div className="microDesk">
    <div className="microPlot fullLeft">
      <h3>Si · {donor?'phosphorus':'boron'} reference</h3>
      <div className="orbitBox"><Crystal run={run} grid={grid} pose={pose} turn={turn} pick={()=>turn(initialPose)} values={run.weights[k]} site={0} probe={0}
        edges={data.edges} display="Surface" signed={false} max={Math.max(...grid.values)} iso={.18} axis="z" cut={.5} clip={false}/></div>
      <p>Fixed Γ-cell DFT state {k+1} at 18% of peak. The bulk calculation uses independent dilute ionization energies. This dense periodic wavefunction is a reference only.</p>
    </div>
    <LinePlot rows={rows} series={['n','p','Ionized']} xLabel="Temperature · K" yLabel="log₁₀ cm⁻³ · floor 0" mark={temp} onPick={v=>change(Math.round(v))}/>
    <div className="microPlot">
      <h3>{short(r.ionized/N*100,2)}% ionized · μ {short(r.mu)} eV</h3>
      <svg viewBox="0 0 440 155" style={{maxHeight:146}}>
        {[[r.Eg,'Ec','#52e2d4'],[0,'Ev','#ff779c'],[r.mu,'μ','#ffce73'],[r.level,'Level','#b9c7e2']].map(([v,key,color],i)=>{
          const y=135-110*Number(v)/r.Eg
          return <g key={i}><path d={'M24 '+y+'H245'} stroke={String(color)} strokeWidth="2" strokeDasharray={i===2?'4 3':''}/>
            <path d={'M245 '+y+'L307 '+(20+i*36)} stroke={String(color)}/><text x="316" y={24+i*36}>{key} {short(+v,3)} eV</text></g>
        })}
      </svg>
      <p>Electron density {r.n.toExponential(3)} cm⁻³ · Hole density {r.p.toExponential(3)} cm⁻³ · Impurity occupied {short(occupied*100,2)}%</p>
      <p>Equilibrium · Boltzmann bands, Fermi defect statistics, 45 meV ionization, degeneracy {donor?2:4}. Relative neutrality error {(Math.abs(r.residual)/N).toExponential(1)}. <a href="https://www.ioffe.ru/SVA/NSM/Semicond/Si/bandstr.html" target="_blank" rel="noreferrer">Bulk parameters ↗</a></p>
    </div>
    <div className="deskControls"><button onClick={()=>set(!donor)}>{donor?'P donor':'B acceptor'} · Switch</button>
      <label>{temp} K <input aria-label="Temperature" type="range" min="20" max="900" value={temp} onChange={e=>change(+e.target.value)}/></label>
      <label>Concentration 10^{logN} cm⁻³ <input aria-label="Concentration" type="range" min="12" max="16" step=".25" value={logN} onChange={e=>dose(+e.target.value)}/></label>
    </div>
  </div>
}
