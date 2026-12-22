import React,{useEffect,useMemo,useRef,useState} from 'react'
import {ArrowRight,Check,ChevronDown,Pause,Play,RotateCcw} from 'lucide-react'
import {useStudy} from '../experiment/Comparison'
import {Crystal,initialPose,type Display} from '../experiment/Crystal'
import {neutral,vacancy} from '../experiment/evolution'
import {type Study,type Grid,type Sample,type Reference,latticeA,short,signed,sum} from '../experiment/model'
import {difference,extent,integrate,planeCounts,localized,type Removal,type RemovalFrame} from './carrierModel'
import type {Setting} from './meter'
import './carrierDive.css'

const topics=['Charge transfer','State microscope','Hole dynamics','Thermal ionization']
const mint='#68e5cf',rose='#ff96ae',lav='#bda5ff',gold='#ffcd80'
const paints=['Si','P','B']
const percent=(v:number)=>short(v*100,1)+'%'
const exp=(v:number)=>v.toExponential(2).replace('e+','e')
const rows=(n:number)=>Array.from({length:n},(_,i)=>i)
type Children={children:React.ReactNode}

function Group({labels,index,onChange,name}:{labels:string[],index:number,onChange:(n:number)=>void,name:string}){
  return <div className="cdGroup" role="group" aria-label={name}>{labels.map((l,i)=>
    <button key={l} aria-pressed={index===i} onClick={()=>onChange(i)}>{l}</button>)}</div>
}
function Range({title,value,min,max,step=1,change,unit}:{title:string,value:number,min:number,max:number,step?:number,change:(v:number)=>void,unit?:string}){
  return <label className="cdRange">{title}<input aria-label={title} type="range" min={min} max={max} step={step} value={value} onChange={e=>change(+e.target.value)}/><output>{unit??value}</output></label>
}
function MathNote({title,children}:{title:string}&Children){
  return <details className="cdMath"><summary>{title}<ChevronDown size={15}/></summary>{children}</details>
}
function Task({title,done,children}:{title:string,done:boolean}&Children){
  return <div className={'cdTask'+(done?' done':'')}><b>{done?<Check/>:<ArrowRight/>}{title}</b><p>{children}</p></div>
}
function Figure({children,label,small=false}:Children&{label:string,small?:boolean}){
  return <svg className={'cdGraphic'+(small?' short':'')} role="img" aria-label={label} viewBox={'0 0 720 '+(small?175:315)}>{children}</svg>
}
function useExtra(ref:Reference,request:Record<string,unknown> | null){
  const w=useRef<Worker|null>(null)
  const [state,set]=useState<{key:string,error?:string,frame?:RemovalFrame,field?:Grid}>()
  const key=JSON.stringify(request)
  useEffect(()=>{
    if(!request)return
    const worker=new Worker(new URL('./carrier.worker.ts',import.meta.url),{type:'module'})
    w.current=worker
    worker.postMessage({init:true,ref})
    worker.onmessage=e=>set(e.data)
    worker.onerror=e=>set({key:'failure',error:e.message||'Worker unavailable'})
    return ()=>worker.terminate()
  },[ref,!!request])
  useEffect(()=>{if(request)w.current?.postMessage({key,...request})},[key,ref])
  return {ready:state?.key===key,field:state?.key===key?state.field:null,frame:state?.frame,error:state?.error}
}

function Lens({run,grid,values,focus,probe,pick,mode,limit,edges,axis='z',cut=.4,adjust,children,blurb,threshold=.11,unit='e⁻/Å³'}:{
  run:Sample,grid?:Grid,values?:number[],focus:number,probe:number,pick:(i:number)=>void,mode:'signed'|'density',
  limit:number,edges:number[],axis?:'x'|'y'|'z',cut?:number,adjust?:boolean,blurb:string,threshold?:number,unit?:string
}&Children){
  const [pose,turn]=useState(initialPose),[show,select]=useState(0),[iso,level]=useState(threshold)
  const display:Display=!grid?'Sites':adjust?'Slice':show?'Volume':'Surface'
  return <div className="cdLens">
    <div className="cdLensTitle"><b>{blurb}</b><div/>
      {grid&&!adjust&&<Group name="Render field" labels={['Surface','Volume']} index={show} onChange={select}/>}
      <button aria-label="Reset camera" onClick={()=>turn(initialPose)}><RotateCcw/></button>
    </div>
    <div className="cdCamera">
      <Crystal run={run} grid={grid} values={values??run.site} max={limit} signed={mode==='signed'} pose={pose}
        site={focus} probe={probe} pick={pick} turn={turn} display={display} iso={iso} cut={cut} axis={axis} clip={!!adjust} edges={edges}/>
      <div className="cdLegend">{!grid?<span style={{color:mint}}>● Site probability</span>:mode==='signed'?<><span style={{color:mint}}>● More electrons</span><span style={{color:rose}}>● Fewer electrons</span></>:<span style={{color:mint}}>● Probability density</span>}<span style={{color:gold}}>○ Site {focus+1}</span></div>
      <div className="cdOrbit">Drag to orbit · Scroll to zoom</div>
    </div>
    <div className="cdLensControl">{!grid?<span>Discrete Löwdin site weights · peak {short(limit*100,1)}% on one site</span>:adjust?<span>{axis} slice · {short(cut*latticeA,2)} Å from lower face · scale ±{short(limit,3)} {unit}</span>:<Range title={show?'Opacity cutoff':'Isosurface'} min={.012} max={.5} step={.002} value={iso} change={level} unit={(mode==='signed'?'±':'')+short(iso*limit*(show?.14:1),4)+' '+unit}/>}</div>
    {children}
  </div>
}

function Slabs({g,axis,slice,select}:{g:Grid,axis:number,slice:number,select:(n:number)=>void}){
  const {gain,loss,peak}=useMemo(()=>planeCounts(g,axis),[g,axis])
  const n=gain.length,w=621/n
  return <div className="cdChart">
    <div className="cdCaption"><b>Count electrons in one slab</b><span>Thickness {short(latticeA/n,3)} Å</span></div>
    <Figure label="Gains above zero and losses below, in each parallel slab" small>
      <path d="M67 18H688M67 75H688M67 132H688" stroke="#343b51" fill="none"/>
      {[1,0,-1].map(v=><text key={v} x="57" y={79-57*v} textAnchor="end">{short(peak*v,2)}</text>)}
      {rows(n).map(i=><g key={i} transform={'translate('+(67+w*i)+' 75)'}>
        <rect x={1} y={-57*gain[i]/peak} width={w-2} height={57*gain[i]/peak} fill={mint}/>
        <rect x={1} y={1} width={w-2} height={57*loss[i]/peak} fill={rose}/>
        <rect y={-66} width={w} height={132} fill={i===slice?'#ffffff1b':'transparent'} stroke={i===slice?'white':'none'} style={{cursor:'crosshair'}} onPointerDown={()=>select(i)} onPointerEnter={e=>{if(e.buttons)select(i)}}/>
      </g>)}
      <text x={68} y={160}>0</text><text x={370} y={160} textAnchor="middle">Position along {'xyz'[axis]} (Å)</text><text x={688} y={160} textAnchor="end">{latticeA}</text>
    </Figure>
    <Range title="Probe slab" min={0} max={n-1} value={slice} change={select} unit={signed(gain[slice]-loss[slice],3)+' e⁻'}/>
  </div>
}
type StudyProps={study:Study,q:Setting}
function Rearrange({study,q}:StudyProps){
  const [species,set]=useState(q.x===2?2:1),[stage,go]=useState(0),[axis,setAxis]=useState(2),[slice,probe]=useState(14)
  const [visited,see]=useState(1),[inspect,inspectSite]=useState(study.params.site),[cut,sliceMode]=useState(false)
  const host=study.runs[0],run=study.runs[species],site=study.params.site
  const {field,error}=useExtra(host.raw!,{action:'fixed',species:run.kind,site})
  const result=useMemo(()=>{
    if(!field)return null
    const grids=[difference(field,host.density!),difference(run.density!,field),difference(run.density!,host.density!)]
    return {grids,counts:grids.map(integrate),peak:Math.max(...grids.map(extent))}
  },[field,host,run])
  if(!result)return <div className="dlWait">{error||'Subtracting periodic density fields…'}</div>
  const count=result.counts[stage],raw=run.raw!,fixed=raw.fixed!
  const delta=raw.count-32
  const through=(i:number)=>{probe(i);sliceMode(true)}
  if(result.counts.some(({net},i)=>Math.abs(net-(i===1?0:delta))>.001))return <div className="dlWait">Charge integral failed. Rebuild the density fields.</div>
  const labels=['Replace nucleus','Relax neighbors','Both changes']
  return <div className="cdGrid">
    <Lens run={stage===0?host:run} grid={result.grids[stage]} limit={result.peak} mode="signed" focus={site} probe={inspect} pick={inspectSite}
      threshold={.052} blurb={['Fixed atom positions','Relaxation only','Final − pure silicon'][stage]} edges={study.edges} adjust={cut} cut={slice/36} axis={(['x','y','z'] as const)[axis]}>
      <Slabs g={result.grids[stage]} axis={axis} slice={slice} select={through}/>
    </Lens>
    <div className="cdTeach">
      <h2>Did a new electron arrive, or did charge move?</h2>
      <p>Keep the lattice still for the first comparison. Then let the four neighbors move. The two operations leave different signatures.</p>
      <Group name="Impurity" labels={['Phosphorus · P','Boron · B']} index={species-1} onChange={i=>{set(i+1);see(1);go(0)}}/>
      <Group name="Compare densities" labels={labels} index={stage} onChange={i=>{go(i);see(visited|1<<i)}}/>
      <div className="cdEquation"><span>{['Fixed impurity − pure Si','Relaxed − fixed impurity','Relaxed impurity − pure Si'][stage]}</span>
        <strong><em>{short(count.gain)}</em> − <i>{short(count.loss)}</i> = {signed(count.net,2)} e⁻</strong></div>
      <p>{stage===1?'Moving the nuclei can change the density throughout the cell. Every gain has a matching loss.':run.kind==='P'?'The neutral replacement adds one outer electron. Regions of lost density show that the original electrons also rearrange.':'The neutral replacement removes one outer electron. Regions of increased density can still appear as the other electrons redistribute.'}</p>
      <Task done={!!(visited&2)} title="Isolate the moving atoms">Choose Relax neighbors. Compare the two colored numbers. Click any pair of bars to cut through that slab.</Task>
      <div className="cdRow"><Group name="View density" labels={['3D','Cut plane']} index={+cut} onChange={i=>sliceMode(!!i)}/><Group name="Slice direction" labels={['x','y','z']} index={axis} onChange={i=>{setAxis(i);sliceMode(true)}}/></div>
      <MathNote title="Why can the local count exceed one?">
        <p>At the impurity, the projected population changes from {short(host.site[site])} to {short(fixed.site[0])} at fixed coordinates, then to {short(run.site[site])} after relaxation. The total change includes the other seven sites.</p>
        <p>Probed site {inspect+1} · relaxed {short(run.site[inspect])} e⁻ · change {signed(run.delta[inspect])} e⁻. The site count uses Löwdin orbitals. The colored bars instead integrate the spatial grid over thin slabs.</p>
      </MathNote>
      <MathNote title="How much did the lattice relax?">
        <p>Moving the neighbors {short(Math.abs(raw.displacement))} Å {raw.displacement>0?'outward':'inward'} lowers the cell free energy by {short(raw.relaxationEv)} eV along this one breathing mode. This is a constrained relaxation energy.</p>
        <RelaxPlot raw={raw}/>
      </MathNote>
    </div>
  </div>
}
function RelaxPlot({raw}:{raw:Reference}){
  const x=(a:number)=>55+(a+.26)*1400,y=(v:number)=>85-v*51
  return <Figure small label="Self-consistent free energy samples versus radial displacement">
    <path d={'M55 85H686M'+x(0)+' 11V157'} stroke="#556176"/>
    {raw.scan.map(([a,v],i)=><circle key={i} cx={x(a)} cy={y(v)} r={4} fill={v===-raw.relaxationEv?gold:mint}><title>{short(a,5)} Å · {short(v,5)} eV</title></circle>)}
    <text x="45" y={y(1)}>+1 eV</text><text x="45" y={y(-1)}>−1 eV</text>
    <text x="126" y={102}>−0.2 Å</text><text x={x(0)+8} y={102}>0</text><text x="612" y={102}>+0.15 Å</text>
  </Figure>
}

function StateMicroscope({study,q,id}:StudyProps&{id:string}){
  const initSpecies=id==='swap'?(q.x===2?2:q.x===0?0:1):1
  const initK=id==='spectrum'?Math.max(0,Math.min(31,Math.round(q.x)-1)):initSpecies===1?16:15
  const [species,setSpecies]=useState(initSpecies)
  const [k,setK]=useState(initK)
  const [allStates,setAll]=useState(initK<11||initK>20)
  const [inspect,setInspect]=useState(study.params.site)
  const [seen,setSeen]=useState(()=>{
    const r=study.runs[initSpecies]
    return (r.occ[initK]>0.5?1:0)|(r.occ[initK]<0.1?2:0)
  })
  const run=study.runs[species],site=study.params.site
  const list=useMemo(()=>allStates?rows(run.energies.length):(run.raw?.gridStates??rows(10).map(i=>i+11)),[allStates,run])
  const clampedK=Math.max(list[0],Math.min(list[list.length-1],k))
  const info=localized(run,clampedK)
  const grid=run.stateGrids?.[clampedK]
  const limit=useMemo(()=>grid?Math.max(extent(grid),1e-6):Math.max(...run.weights[clampedK],1e-6),[grid,run,clampedK])

  function pickState(next:number){
    setK(next)
    const occ=run.occ[next]
    setSeen(v=>v|(occ>0.5?1:0)|(occ<0.1?2:0))
  }
  function switchSpecies(next:number){
    setSpecies(next)
    const def=next===1?16:15
    setK(def)
    const occ=study.runs[next].occ[def]
    setSeen((occ>0.5?1:0)|(occ<0.1?2:0))
  }

  const relEnergies=list.map(i=>run.energies[i]-run.mu)
  const eMin=Math.min(...relEnergies,-.8),eMax=Math.max(...relEnergies,.8)
  const padE=Math.max(.35,(eMax-eMin)*.12)
  const lo=eMin-padE,hi=eMax+padE
  const Y=(e:number)=>142-(e-lo)/(hi-lo)*122
  const w=620/list.length
  const yMu=Y(0)

  return <div className="cdGrid">
    <Lens run={run} grid={grid} values={run.weights[clampedK]} limit={limit} mode="density" focus={site} probe={inspect} pick={setInspect}
      threshold={.15} unit="Å⁻³" blurb={'State '+(clampedK+1)+' · '+paints[species]+' cell · '+(grid?'|ψ|² 3D orbital':'Löwdin site weights')} edges={study.edges}>
      <div className="cdChart">
        <div className="cdCaption">
          <b>Eigenstate energies relative to μ</b>
          <span>Click any state · Circle size = weight on Site {inspect+1}</span>
        </div>
        <Figure label="Eigenstate energies relative to chemical potential, occupation, and probed site weights" small>
          {[hi,0,lo].map((v,idx)=><g key={idx}>
            <path d={'M67 '+Y(v)+'H687'} stroke={v===0?gold:'#30374c'} strokeDasharray={v===0?'5 4':undefined} strokeWidth={v===0?1.3:1}/>
            <text x="58" y={Y(v)+4} textAnchor="end" fill={v===0?gold:undefined}>{v===0?'μ':signed(v,1)}</text>
          </g>)}
          {list.map((s,i)=>{
            const rel=run.energies[s]-run.mu,occ=run.occ[s],y=Y(rel),cx=67+w*(i+.5)
            const active=s===clampedK
            const color=occ>=1.5?mint:occ>0.05?gold:lav
            const siteR=2.5+8*Math.sqrt(run.weights[s][inspect])
            const barH=Math.max(3,Math.abs(y-yMu))
            return <g key={s} style={{cursor:'pointer'}} onPointerDown={()=>pickState(s)} onPointerEnter={e=>{if(e.buttons)pickState(s)}}>
              <rect x={67+w*i} y={14} width={w} height={134} fill={active?'#ffffff14':'transparent'} stroke={active?'#ffffff44':'none'}/>
              <rect x={cx-Math.min(12,w*.28)} y={Math.min(y,yMu)} width={Math.min(24,w*.56)} height={barH} fill={color} fillOpacity={occ>0.05?.26:.1}/>
              <line x1={cx-Math.min(14,w*.34)} x2={cx+Math.min(14,w*.34)} y1={y} y2={y} stroke={color} strokeWidth={active?3.2:2}/>
              <circle cx={cx} cy={y} r={siteR} fill={color} fillOpacity={occ>0.05?.78:.28} stroke={active?'#ffffff':color} strokeWidth={active?1.8:1.1}/>
              {(list.length<=12||i%4===0||active)&&<text x={cx} y={163} textAnchor="middle" fill={active?gold:undefined}>{s+1}</text>}
              <title>{'State '+(s+1)+' · E−μ = '+signed(rel,3)+' eV · occ = '+short(occ,2)+' e⁻ · Site '+(inspect+1)+' = '+percent(run.weights[s][inspect])}</title>
            </g>
          })}
          <text x="377" y="173" textAnchor="middle">Eigenstate index k (1–32) · eV relative to μ</text>
        </Figure>
        <Range title="Selected state" min={list[0]} max={list[list.length-1]} value={clampedK} change={pickState} unit={'ψ'+(clampedK+1)+' · '+signed(info.relative,2)+' eV'}/>
      </div>
    </Lens>
    <div className="cdTeach">
      <h2>Does an empty state still have a wavefunction?</h2>
      <p>Every eigenstate ψₖ is a valid standing wave of the periodic crystal, whether electrons fill it or not. Total electron density sums |ψₖ|² weighted by occupation fₖ.</p>
      <Group name="Crystal species" labels={['Pure · Si','Phosphorus · P','Boron · B']} index={species} onChange={switchSpecies}/>
      <Group name="State window" labels={['Frontier 12–21 (3D)','All 32 states']} index={+allStates} onChange={i=>{setAll(!!i);if(!i&&(clampedK<11||clampedK>20))pickState(species===1?16:15)}}/>
      <div className="cdEquation">
        <span>State {clampedK+1} · {paints[species]} cell · E − μ = {signed(info.relative,3)} eV</span>
        <strong><em>{short(info.occ,2)} / 2 e⁻</em> · IPR⁻¹ = {short(info.sites,2)} / 8 sites</strong>
      </div>
      <p>{info.occ>1.9?'This state lies in the filled valence sea (2 spins occupied) and contributes its full shape to the crystal electron density.':info.occ>0.05?'This frontier state sits right at the chemical potential μ and is partially occupied. At the substitution site its Löwdin share is '+percent(run.weights[clampedK][site])+'.':'This conduction state has essentially zero occupation (f ≈ 0), yet its normalized orbital wavefunction still exists and fills the crystal.'}</p>
      <div className="cdBars" role="group" aria-label="Löwdin site participation for selected state">
        {run.weights[clampedK].map((wt,i)=><button key={i} className={(i===inspect?'active':'')+(i===site?' focus':'')} onClick={()=>setInspect(i)}>
          <span>Site {i+1}{i===site?' · '+paints[species]:''}</span>
          <div><i style={{width:Math.min(100,wt*100)+'%',background:i===site?gold:mint}}/></div>
          <code>{percent(wt)}</code>
        </button>)}
      </div>
      <Task done={seen===3} title="Compare an occupied and an empty state">Inspect a state at or below the gold μ line, then click an empty state above μ. Watch the 3D orbital stay normalized even as fₖ drops to zero.</Task>
      <MathNote title="Participation ratio & density weighting">
        <p>The effective number of participating atoms is IPR⁻¹ = 1 / Σᵢ wₖᵢ² = {short(info.sites,3)} out of 8 sites (1 = single-atom localized, 8 = uniform across the cell). Sum of site weights = {short(sum(run.weights[clampedK]),6)}.</p>
        <p>Spatial density weights each orbital by its spin-summed occupation: ρ(r) = Σₖ fₖ |ψₖ(r)|². Frontier states 12–21 include full 36³ PySCF volumetric grids; other states display discrete Löwdin site weights. Degenerate states may rotate within their subspace.</p>
      </MathNote>
    </div>
  </div>
}

const removalModes:Removal[]=['coherent','mixed','stationary']
const removalLabels=['Coherent','Mixed','Stationary']
const orbitalLabels=['s','pₓ','pᵧ','p_z']

function HoleDynamics({study,q,id}:StudyProps&{id:string}){
  const host=study.runs[0],raw=host.raw!
  const [modeIdx,setMode]=useState(0)
  const [atom,setAtom]=useState(q.site??study.params.site)
  const [orb,setOrb]=useState(1)
  const [t,setT]=useState(id==='hole'?Math.min(4,Math.max(0,Math.round(q.y*50)/50)):0)
  const [play,setPlay]=useState(false)
  const [visited,setVisited]=useState(0)
  const mode=removalModes[modeIdx]
  const seed=atom*4+orb
  const request=useMemo(()=>({action:'remove',seed,t,mode}),[seed,t,mode])
  const {ready,frame,error}=useExtra(raw,request)

  useEffect(()=>{
    if(mode==='coherent'&&t>=0.2)setVisited(v=>v|1)
    if(mode!=='coherent')setVisited(v=>v|2)
  },[mode,t])

  useEffect(()=>{
    if(!play||!ready)return
    const timer=window.setTimeout(()=>{
      setT(v=>{
        const next=Math.round((v+0.04)*100)/100
        if(next>4){setPlay(false);return 4}
        return next
      })
    },45)
    return ()=>clearTimeout(timer)
  },[play,ready,t])

  const trace=useMemo(()=>Array.from({length:161},(_,i)=>{
    const ti=i*.025
    const v=vacancy(raw,seed,ti)
    return {t:ti,seed:v.hole[atom],other:1-v.hole[atom]}
  }),[raw,seed,atom])

  const svgRef=useRef<SVGSVGElement>(null)
  function scrub(e:React.PointerEvent<SVGSVGElement>){
    const rect=e.currentTarget.getBoundingClientRect()
    const frac=Math.max(0,Math.min(1,((e.clientX-rect.left)/rect.width*720-67)/620))
    setPlay(false)
    setT(Math.round(frac*4*50)/50)
  }

  if(!frame)return <div className="dlWait">{error||'Projecting signed valence orbitals (Si.valence.f32.gz)…'}</div>

  const peak=mode==='mixed'?Math.max(extent(frame.field),.026):mode==='stationary'?Math.max(extent(frame.field),.072):.115
  const X=(ti:number)=>67+ti/4*620
  const Y=(p:number)=>142-p*122
  const pathOf=(fn:(pt:{t:number,seed:number,other:number})=>number)=>trace.map((pt,i)=>(i?'L':'M')+X(pt.t).toFixed(1)+' '+Y(fn(pt)).toFixed(2)).join(' ')
  const staticSeed=frame.hole[atom]
  const netOut=sum(frame.out)

  return <div className="cdGrid">
    <Lens run={host} grid={frame.field} values={frame.hole} limit={peak} mode="density" focus={atom} probe={atom}
      pick={i=>{setPlay(false);setAtom(i)}} threshold={.18} unit="Å⁻³"
      blurb={removalLabels[modeIdx]+' hole · t = '+short(frame.t,2)+' fs'} edges={study.edges}>
      <div className="cdChart">
        <div className="cdCaption">
          <b>Hole deficit at seed site vs rest of cell</b>
          <span>{mode==='coherent'?'Mint: seed site · Rose: other 7 sites':'Gold dashed: static '+mode+' deficit ('+percent(staticSeed)+')'}</span>
        </div>
        <svg ref={svgRef} className="cdGraphic short" role="img" aria-label="Hole deficit versus time in femtoseconds. Drag to scrub time." viewBox="0 0 720 175"
          style={{cursor:'crosshair',touchAction:'none'}}
          onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);scrub(e)}}
          onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))scrub(e)}}>
          {[0,.5,1].map(p=><g key={p}>
            <path d={'M67 '+Y(p)+'H687'} stroke="#30374c"/>
            <text x="58" y={Y(p)+4} textAnchor="end">{Math.round(p*100)}%</text>
          </g>)}
          {[0,1,2,3,4].map(ti=><g key={ti}>
            <path d={'M'+X(ti)+' 20V142'} stroke="#242b3d"/>
            <text x={X(ti)} y="160" textAnchor="middle">{ti}</text>
          </g>)}
          <path d={pathOf(pt=>pt.other)} fill="none" stroke={rose} strokeWidth={mode==='coherent'?1.8:1} opacity={mode==='coherent'?.9:.32}/>
          <path d={pathOf(pt=>pt.seed)} fill="none" stroke={mint} strokeWidth={mode==='coherent'?2.4:1.2} opacity={mode==='coherent'?1:.35}/>
          {mode!=='coherent'&&<path d={'M67 '+Y(staticSeed)+'H687'} stroke={gold} strokeWidth="2.3" strokeDasharray="6 4"/>}
          <path d={'M'+X(t)+' 18V144'} stroke="#ffffff" strokeDasharray="4 4"/>
          <circle cx={X(t)} cy={Y(frame.hole[atom])} r="5" fill={mode==='coherent'?mint:gold} stroke="#0a0e17" strokeWidth="1.5"/>
          <text x="377" y="173" textAnchor="middle">Elapsed time (fs)</text>
        </svg>
        <div className="cdPlay">
          <button aria-label={play?'Pause hole evolution':'Play hole evolution'} onClick={()=>{if(t>=4)setT(0);setPlay(!play)}}>
            {play?<Pause size={15}/>:<Play size={15}/>}{play?'Pause':'Play'}
          </button>
          <Range title="Time" min={0} max={4} step={.02} value={t} change={v=>{setPlay(false);setT(v)}} unit={short(t,2)+' fs'}/>
        </div>
      </div>
    </Lens>
    <div className="cdTeach">
      <h2>Why does a hole move in pure silicon?</h2>
      <p>Remove one electron from the 16 filled valence states of pure silicon. Compare a coherent superposition with an incoherent mixture of the exact same energies and a single eigenstate.</p>
      <Group name="Removal preparation" labels={removalLabels} index={modeIdx} onChange={i=>{setPlay(false);setMode(i)}}/>
      <div className="cdRow">
        <Group name="Projected orbital" labels={orbitalLabels} index={orb} onChange={i=>{setPlay(false);setOrb(i)}}/>
        <span className="cdTag">Seed · Site {atom+1} ({orbitalLabels[orb]})</span>
      </div>
      <div className="cdEquation">
        <span>{['Coherent valence wavepacket','Incoherent diagonal mixture','Single VBM eigenstate ψ₁₆'][modeIdx]} · t = {short(frame.t,2)} fs</span>
        <strong>∫ ρₕ d³r = <em>{short(frame.total,5)}</em> · ΔE = {short(frame.spread,2)} eV</strong>
      </div>
      <p>{mode==='coherent'?'Relative phases e^(−iEₖt/ℏ) between the 16 valence states interfere, moving the hole deficit from atom to atom while conserving total charge and continuity Σ Iᵢ = 0.':mode==='mixed'?'Identical energy weights |cₖ|² and identical energy spread ΔE, but all off-diagonal phase cross-terms are erased. Without phase coherence, the hole freezes and all currents vanish.':'Removing a single valence eigenstate (ΔE = 0 eV) only rotates a global phase. Its probability cloud is stationary and carries zero net current.'}</p>
      <div className="cdBars" role="group" aria-label="Hole deficit and outgoing current by site">
        {frame.hole.map((h,i)=><button key={i} className={i===atom?'active focus':''} onClick={()=>{setPlay(false);setAtom(i)}}>
          <span>Site {i+1}</span>
          <div><i style={{width:Math.min(100,h*100)+'%',background:i===atom?gold:mint}}/></div>
          <code>{percent(h)}</code>
          <code className={frame.out[i]>1e-4?'pos':frame.out[i]<-1e-4?'neg':''}>{signed(frame.out[i],2)} fs⁻¹</code>
        </button>)}
      </div>
      <Task done={visited===3} title="Separate energy spread from phase coherence">Advance Coherent evolution past 0.20 fs to watch the deficit leave the seed atom. Then switch to Mixed or Stationary and notice every current drops to zero.</Task>
      <MathNote title="Signed valence projection & continuity checks">
        <p>The coherent state projects one Löwdin orbital into the 16 occupied PySCF valence bands: |ψ(t)⟩ = Σₖ cₖ e^(−i(Eₖ−E₁₆)t/ℏ) |φₖ⟩, evaluated on the full 36³ signed orbital grid (Si.valence.f32.gz).</p>
        <p>Total 3D integral = {short(frame.total,6)} e⁻ · Löwdin sum = {short(sum(frame.hole),7)} e⁻ · Continuity Σᵢ I_out,i = {netOut.toExponential(1)} fs⁻¹. Positive I_out means hole probability flowing out of that site.</p>
      </MathNote>
    </div>
  </div>
}

function ThermalIonization({q,id}:{q:Setting,id:string}){
  const initT=id==='heat'?Math.max(20,Math.min(900,Math.round(q.x/5)*5)):300
  const [T,setT]=useState(initT)
  const [donor,setDonor]=useState(true)
  const [logN,setLogN]=useState(15)
  const N=10**logN
  const r=neutral(T,N,donor)
  const curve=useMemo(()=>Array.from({length:177},(_,i)=>neutral(20+5*i,N,donor)),[N,donor])

  const regimeOf=(pt:ReturnType<typeof neutral>)=>pt.ionized/N<0.85?0:(donor?pt.p:pt.n)>=0.05*N?2:1
  const regime=regimeOf(r)
  const [visited,setVisited]=useState(()=>1<<regime)
  useEffect(()=>{setVisited(v=>v|(1<<regime))},[regime])

  const freezeEnd=useMemo(()=>{
    const pt=curve.find(c=>c.ionized/N>=0.85)
    return pt?pt.T:20
  },[curve,N])
  const intrinsicStart=useMemo(()=>{
    const pt=curve.find(c=>(donor?c.p:c.n)>=0.05*N)
    return pt?pt.T:900
  },[curve,N,donor])

  const X=(temp:number)=>67+(temp-20)/880*620
  const logFloor=Math.max(6,Math.floor(logN)-5),logCeil=Math.min(20,Math.ceil(logN)+3)
  const clampLog=(v:number)=>Math.max(logFloor,Math.min(logCeil,Math.log10(Math.max(1e-30,v))))
  const Yn=(v:number)=>275-(clampLog(v)-logFloor)/(logCeil-logFloor)*245
  const lineN=(fn:(pt:ReturnType<typeof neutral>)=>number)=>curve.map((pt,i)=>(i?'L':'M')+X(pt.T).toFixed(1)+' '+Yn(fn(pt)).toFixed(2)).join(' ')

  const Ym=(e:number)=>145-e/1.22*125
  const lineM=(fn:(pt:ReturnType<typeof neutral>)=>number)=>curve.map((pt,i)=>(i?'L':'M')+X(pt.T).toFixed(1)+' '+Ym(fn(pt)).toFixed(2)).join(' ')

  function scrubT(e:React.PointerEvent<SVGSVGElement>){
    const rect=e.currentTarget.getBoundingClientRect()
    const frac=Math.max(0,Math.min(1,((e.clientX-rect.left)/rect.width*720-67)/620))
    setT(Math.max(20,Math.min(900,Math.round((20+frac*880)/5)*5)))
  }

  const regimeNames=['Freeze-out','Extrinsic plateau','Intrinsic runaway']
  const majority=donor?r.n:r.p,minority=donor?r.p:r.n
  const ni=Math.sqrt(r.n*r.p)

  return <div className="cdGrid">
    <div className="cdVisual">
      <div className="cdChart">
        <div className="cdCaption">
          <b>Mobile carriers &amp; ionized dopants vs temperature (log₁₀ cm⁻³)</b>
          <span><b style={{color:mint}}>n(e⁻)</b> · <b style={{color:rose}}>p(h⁺)</b> · <b style={{color:gold}}>{donor?'N_D⁺':'N_A⁻'}</b></span>
        </div>
        <svg className="cdGraphic" role="img" aria-label="Log carrier densities across freeze-out, extrinsic plateau, and intrinsic runaway. Drag to set temperature." viewBox="0 0 720 315"
          style={{cursor:'crosshair',touchAction:'none'}}
          onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);scrubT(e)}}
          onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))scrubT(e)}}>
          <rect x={X(20)} y="30" width={Math.max(0,X(freezeEnd)-X(20))} height="245" fill={lav} opacity=".09"/>
          <rect x={X(freezeEnd)} y="30" width={Math.max(0,X(intrinsicStart)-X(freezeEnd))} height="245" fill={mint} opacity=".06"/>
          <rect x={X(intrinsicStart)} y="30" width={Math.max(0,X(900)-X(intrinsicStart))} height="245" fill={rose} opacity=".09"/>
          <text x={(X(20)+X(freezeEnd))/2} y="21" textAnchor="middle" fill={lav}>Freeze-out</text>
          <text x={(X(freezeEnd)+X(intrinsicStart))/2} y="21" textAnchor="middle" fill={mint}>Extrinsic plateau</text>
          <text x={(X(intrinsicStart)+X(900))/2} y="21" textAnchor="middle" fill={rose}>Intrinsic</text>
          {rows(logCeil-logFloor+1).map(i=>{
            const val=logFloor+i,y=275-i/(logCeil-logFloor)*245
            return <g key={val}><path d={'M67 '+y+'H687'} stroke="#282f44"/><text x="58" y={y+4} textAnchor="end">10^{val}</text></g>
          })}
          {[20,200,300,500,700,900].map(tk=><g key={tk}>
            <path d={'M'+X(tk)+' 30V275'} stroke={tk===300?'#485370':'#23293c'} strokeDasharray={tk===300?'3 4':undefined}/>
            <text x={X(tk)} y="294" textAnchor="middle">{tk} K</text>
          </g>)}
          <path d={'M67 '+Yn(N)+'H687'} stroke="#7f89a6" strokeDasharray="3 4"/>
          <path d={lineN(c=>c.ionized)} fill="none" stroke={gold} strokeWidth="2.1" strokeDasharray="6 4"/>
          <path d={lineN(c=>c.p)} fill="none" stroke={rose} strokeWidth="2.2"/>
          <path d={lineN(c=>c.n)} fill="none" stroke={mint} strokeWidth="2.5"/>
          <path d={'M'+X(T)+' 26V278'} stroke="#ffffff" strokeDasharray="4 4"/>
          <circle cx={X(T)} cy={Yn(r.n)} r="4.8" fill={mint} stroke="#0a0e17" strokeWidth="1.5"/>
          <circle cx={X(T)} cy={Yn(r.p)} r="4.8" fill={rose} stroke="#0a0e17" strokeWidth="1.5"/>
          <circle cx={X(T)} cy={Yn(r.ionized)} r="4" fill={gold} stroke="#0a0e17" strokeWidth="1.4"/>
          <text x="377" y="311" textAnchor="middle">Temperature T (K)</text>
        </svg>
      </div>
      <div className="cdChart">
        <div className="cdCaption">
          <b>Fermi level μ(T) &amp; Varshni band gap E_g(T)</b>
          <span><b style={{color:mint}}>E_c(T)</b> · <b style={{color:gold}}>μ(T)</b> · <b style={{color:lav}}>{donor?'E_d':'E_a'}</b> · <b style={{color:rose}}>E_v = 0</b></span>
        </div>
        <svg className="cdGraphic short" role="img" aria-label="Fermi level and silicon band edges versus temperature. Drag to set temperature." viewBox="0 0 720 175"
          style={{cursor:'crosshair',touchAction:'none'}}
          onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);scrubT(e)}}
          onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))scrubT(e)}}>
          {[0,.6,1.2].map(e=><g key={e}>
            <path d={'M67 '+Ym(e)+'H687'} stroke="#293045"/>
            <text x="58" y={Ym(e)+4} textAnchor="end">{e.toFixed(1)}</text>
          </g>)}
          <path d={lineM(c=>c.Eg/2)} fill="none" stroke="#5a637c" strokeDasharray="3 4"/>
          <path d={lineM(c=>c.Eg)} fill="none" stroke={mint} strokeWidth="2.2"/>
          <path d={'M67 '+Ym(0)+'H687'} stroke={rose} strokeWidth="2"/>
          <path d={lineM(c=>c.level)} fill="none" stroke={lav} strokeWidth="1.6" strokeDasharray="5 3"/>
          <path d={lineM(c=>c.mu)} fill="none" stroke={gold} strokeWidth="2.8"/>
          <path d={'M'+X(T)+' 16V148'} stroke="#ffffff" strokeDasharray="4 4"/>
          <circle cx={X(T)} cy={Ym(r.mu)} r="4.8" fill={gold} stroke="#0a0e17" strokeWidth="1.5"/>
          <text x="687" y={Ym(r.Eg)-5} textAnchor="end" fill={mint}>E_c ({short(r.Eg,3)} eV)</text>
          <text x="377" y="168" textAnchor="middle">Energy above valence edge E_v (eV) · μ = {short(r.mu,3)} eV</text>
        </svg>
        <Range title="Temperature" min={20} max={900} step={5} value={T} change={setT} unit={T+' K'}/>
      </div>
    </div>
    <div className="cdTeach">
      <h2>How does temperature turn doped silicon on — and break it?</h2>
      <p>Solve bulk charge neutrality across 20–900 K. Watch frozen dopants release carriers into a stable operating plateau, before thermal band-to-band pairs swamp the doping.</p>
      <Group name="Dopant species" labels={['Phosphorus · n-type','Boron · p-type']} index={donor?0:1} onChange={i=>setDonor(i===0)}/>
      <Range title="Dopant density" min={12} max={17} step={.25} value={logN} change={setLogN} unit={'10^'+short(logN,2)+' cm⁻³'}/>
      <div className="cdPresets">
        <button onClick={()=>setT(40)}>40 K · Freeze-out</button>
        <button onClick={()=>setT(300)}>300 K · Room</button>
        <button onClick={()=>setT(750)}>750 K · Intrinsic</button>
      </div>
      <div className="cdEquation">
        <span>{regimeNames[regime]} · T = {T} K · E_g = {short(r.Eg,3)} eV · μ = {short(r.mu,3)} eV</span>
        <strong><em>n = {exp(r.n)}</em> · <i>p = {exp(r.p)}</i> cm⁻³</strong>
      </div>
      <div className="cdMetrics">
        <div><span>Ionized {donor?'donors':'acceptors'}</span><b>{percent(r.ionized/N)}</b></div>
        <div><span>Intrinsic nᵢ = √(np)</span><b>{exp(ni)} cm⁻³</b></div>
        <div><span>Majority / minority</span><b>{minority>0?(majority/minority>1e4?exp(majority/minority):short(majority/minority,2)):'∞'}</b></div>
        <div><span>Neutrality |Δ|/N</span><b>{(Math.abs(r.residual)/N).toExponential(1)}</b></div>
      </div>
      <p>{regime===0?'In freeze-out, thermal energy k_B T is too small to ionize the 45 meV impurity states. Most carriers remain bound and μ sits between the impurity level and band edge.':regime===1?'In the extrinsic plateau, nearly 100% of dopants are ionized while intrinsic pair generation stays tiny. Majority density stays locked to N = '+exp(N)+' cm⁻³, making transistors reliable near 300 K.':'In intrinsic runaway, thermal excitation across the shrinking Varshni gap generates n ≈ p ≈ nᵢ ≫ N. The Fermi level μ collapses toward midgap and doped junctions lose rectifying control.'}</p>
      <Task done={visited===7} title="Visit all three thermal regimes">Sweep temperature (or click the presets) to observe Freeze-out, the room-temperature Extrinsic plateau, and high-temperature Intrinsic runaway.</Task>
      <MathNote title="Bulk charge neutrality & Varshni gap">
        <p>Charge neutrality solves p − n {donor?'+ N_D⁺':'− N_A⁻'} = 0 by 96-step bisection with N_c = 3.2×10¹⁹(T/300)^(3/2) cm⁻³, N_v = 1.8×10¹⁹(T/300)^(3/2) cm⁻³, ionization energy 45 meV, and degeneracy g = {donor?2:4}.</p>
        <p>Silicon’s gap narrows with lattice expansion: E_g(T) = 1.17 − 4.73×10⁻⁴ T² / (T + 636) eV. This dilute bulk model (10¹²–10¹⁷ cm⁻³) is intentionally separate from the concentrated ~10²¹ cm⁻³ 8-atom DFT supercell used in the first three tabs.</p>
      </MathNote>
    </div>
  </div>
}

function initialTopic(id:string){
  if(id==='hole')return 2
  if(id==='heat')return 3
  if(id==='states'||id==='spectrum')return 1
  return 0
}

export function CarrierDive({id,q}:{id:string,q:Setting}){
  const [topic,setTopic]=useState(()=>initialTopic(id))
  const [resetKey,bump]=useState(0)
  const studyParams=useMemo(()=>({model:'dft' as const,atoms:8,site:q.site??4,tempK:300}),[q.site])
  const {data:study,status,error,resume}=useStudy(studyParams)
  const key=topic+'-'+resetKey
  return <section className="cdRoot" aria-label="Carriers, impurities, holes, and thermal activation">
    <div className="cdTop">
      <div className="cdGroup" role="group" aria-label="Carrier topic">
        {topics.map((name,i)=><button key={name} aria-pressed={topic===i} onClick={()=>setTopic(i)}><span>{i+1}</span>{name}</button>)}
      </div>
      <span className="cdScope">{topic===3?'Dilute bulk neutrality · 20–900 K':'PySCF periodic DFT · Si₈ cell'}</span>
      <button onClick={()=>bump(v=>v+1)} title="Reset carrier exploration" aria-label="Reset carrier exploration"><RotateCcw size={15}/> Reset</button>
    </div>
    {topic===3?<ThermalIonization key={key} q={q} id={id}/>:
      !study?<div className="dlWait">{error?<>{error} <button onClick={resume}>Retry</button></>:status||'Loading periodic DFT grids…'}</div>:
      topic===0?<Rearrange key={key} study={study} q={q}/>:
      topic===1?<StateMicroscope key={key} study={study} q={q} id={id}/>:
      <HoleDynamics key={key} study={study} q={q} id={id}/>}
  </section>
}
