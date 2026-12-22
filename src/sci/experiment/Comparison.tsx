import React,{useEffect,useMemo,useRef,useState} from 'react'
import {Download,RotateCcw,ChevronDown,Focus,SlidersHorizontal} from 'lucide-react'
import {type Study,type Sample,type Params,type Model,type Observable,fields,labels,short,signed,sum,species} from './model'
import {fieldGrid,siteField} from './observe'
import {Crystal,type Display,initialPose} from './Crystal'
import {Spectrum} from './Spectrum'
import {dos} from './observe'
import './instrument.css'

const defaults:Params={site:4,tempK:300,model:'dft',atoms:8}
export function useStudy(params:Params){
  const worker=useRef<Worker|null>(null),seq=useRef(0)
  const [data,set]=useState<Study>(),[status,say]=useState('Preparing experiment'),[error,fail]=useState(''),[retry,again]=useState(0)
  function stop(){worker.current?.terminate();worker.current=null}
  useEffect(()=>()=>stop(),[])
  useEffect(()=>{
    const n=++seq.current
    if(params.model!=='dft')stop()
    const w=worker.current??new Worker(new URL('./study.worker.ts',import.meta.url),{type:'module'})
    worker.current=w
    say('Computing equilibrium');fail('');set(undefined)
    w.onmessage=({data})=>{
      if(data.seq!==n)return
      if(data.status){say(data.status);return}
      if(data.result)set(data.result)
      else fail(data.error)
      say('')
    }
    w.onerror=e=>{fail(e.message||'Numerical worker unavailable');say('');stop()}
    w.postMessage({params,seq:n})
  },[params,retry])
  return {data:data&&JSON.stringify(data.params)===JSON.stringify(params)?data:undefined,status,error,cancel:()=>{stop();say('');fail('Calculation stopped')},resume:()=>again(a=>a+1)}
}
function Checks({data,run}:{data:Study,run:Sample}){
  const raw=run.raw
  const [sensitivity,set]=useState<any>(null)
  useEffect(()=>{fetch('/reference/sensitivity.json').then(r=>r.json()).then(set).catch(()=>{})},[])
  const [bench,benchSet]=useState<any>(null)
  useEffect(()=>{fetch('/reference/validation.json').then(r=>r.json()).then(benchSet).catch(()=>{})},[])
  return <details className="refChecks"><summary>Validation & sources <ChevronDown size={13}/></summary>
    <p>{raw?'PySCF '+raw.version+' · '+raw.basis.toUpperCase()+' · GTH-PADE · LDA (VWN) · Γ · '+raw.mesh+'³ grid. Spin-averaged occupations, kT = '+short(raw.sigmaEv,4)+' eV.':'Orthogonal tight binding · Γ supercell · spin degeneracy 2 · no spin–orbit coupling. Periodic induced Hartree field with neutralizing background.'}</p>
    {run.checks.map((c,i)=><div className="refCheck" key={i}>{c.label}<br/><code className={c.pass?'':'isBad'}>{c.pass?'✓':'Failed'} {c.measured} · {c.tolerance}</code></div>)}
    <p>{raw?'Fixed cubic cell, one relaxed tetrahedral breathing mode. Spin polarization, other distortions and charged defects are excluded. The Löwdin projection identifies orbital labels across species.':'Signed, screened Coulomb tails plus model central-site shifts. P s/p −3.20/−1.65 eV. B s/p +2.60/+1.45 eV. These are phenomenological inputs. No independently verified fit.'}</p>
    <p>Si nearest neighbors 2.352 Å · lattice 5.431 Å · εᵣ 11.7 (inputs). The Γ supercell chemical potential need not shift in the direction expected for dilute doping. The periodic impurity array cannot resolve isolated binding energies of about 45 meV. Levels are finite-cell resonances.</p>
    <a href="https://www.ioffe.ru/SVA/NSM/Semicond/Si/bandstr.html" target="_blank" rel="noreferrer">Ioffe · Silicon reference data ↗</a>
    <a href="https://doi.org/10.1103/PhysRevB.69.115201" target="_blank" rel="noreferrer">Boykin et al. · Table IV ↗</a>
    <a href="https://pyscf.org/" target="_blank" rel="noreferrer">PySCF · Periodic DFT ↗</a>
    {sensitivity&&<p>Si₈ Γ spacing · 32³ {short(sensitivity.mesh32,5)} eV, 40³ {short(sensitivity.mesh40,5)} eV. With DZVP on 36³, {short(sensitivity.dzvp36,4)} eV. Basis dependence limits accuracy.</p>}
    {bench&&<><p>Fixed Si₈ geometry · electrons at site 1 in the respective orthogonal bases. Populations depend on the partition.</p>
      {bench.differences.map((v:any)=><div key={v.kind} className="refLine">{v.kind}<code>DFT {short(v.dft)} · TB {short(v.tb)}</code></div>)}
      <p>Finite-cell Γ spacing in eV, using sp³d⁵s*.</p>
      {bench.sizes.map((s:any)=><div className="refLine" key={s.atoms}>{s.atoms} atoms<code>{short(s.gap)}</code></div>)}</>}
    {raw&&<a href={'/reference/'+raw.species+'.json'} download>Download Hamiltonian and provenance</a>}
    {raw&&<a href={'/reference/'+raw.densityFile} download>Download raw grids</a>}
    <p>{run.iterations} SCF steps · {short(run.elapsed,0)} ms {raw?'to process reference grids':'in worker'}</p>
  </details>
}

type Props={onDownload?:(name:string,body:string)=>void,onDiscovery?:(metrics:any)=>void,embedded?:boolean}
export function Comparison({onDownload,onDiscovery,embedded}:Props){
  const [params,configure]=useState<Params>(defaults)
  const {data,error,status,cancel,resume}=useStudy(params)
  const [probe,inspect]=useState(4),[active,setActive]=useState(embedded?0:1),[action,setAction]=useState('Replace')
  const [style,display]=useState<Display>('Surface'),[pose,turn]=useState(initialPose)
  const [iso,setIso]=useState(.12),[axis,orient]=useState<'x'|'y'|'z'>('z'),[cut,section]=useState(.5),[clip,crop]=useState(true)
  const [field,show]=useState<Observable>('delta'),[pinned,pin]=useState<number|null>(null),[hover,preview]=useState<number|null>(null)
  const [wide,range]=useState(false),[only,single]=useState(false),[lesson,discover]=useState<number|null>(null)
  const callbacks=useRef(onDiscovery);callbacks.current=onDiscovery
  const nV=params.atoms*2,dft=params.model==='dft'
  const k=hover??pinned??(active===2?nV-1:nV)
  const selected=hover!=null||pinned!=null
  const mode=selected?'state':field
  const runs=data?.runs,run=runs?.[active]
  const volumes=useMemo(()=>runs?.map(s=>fieldGrid(s,runs[0],mode,k)),[runs,mode,k])
  const mapped=useMemo(()=>runs?.map(s=>siteField(s,mode,k)),[runs,mode,k])
  const view=volumes?.every(Boolean)?style:'Sites'
  const limit=useMemo(()=>{
    let v=0
    const a=view==='Sites'?mapped:volumes?.map(g=>g!.values)
    a?.forEach(row=>{for(const x of row)v=Math.max(v,Math.abs(x))})
    return v||1
  },[volumes,mapped,view])
  const signedField=mode==='delta'||mode==='charge'
  const units=view==='Sites'?(mode==='charge'?'e/site':mode==='state'?'probability/site':'e⁻/site'):(mode==='state'?'Å⁻³':'e⁻/Å³')
  const {spectralRange,curves,peak}=useMemo(()=>{
    const energies=runs?.flatMap(r=>r.energies)??[0]
    const spectralRange:[number,number]=wide?[Math.floor(Math.min(...energies)-.4),Math.ceil(Math.max(...energies)+.4)]:[-2,6]
    const curves=runs?.map(r=>dos(r,probe,spectralRange,.09,wide?1281:401))??[]
    const peak=10*Math.ceil(Math.max(1,...curves.flatMap(row=>row.map(p=>Math.max(p.all,p.local*params.atoms))))/10)
    return {spectralRange,curves,peak}
  },[wide,runs,probe,params.atoms])
  function settings(p:Partial<Params>){
    const next={...params,...p}
    if(next.model==='dft')next.atoms=8
    if(next.site>=next.atoms)next.site=4
    inspect(next.site);pin(null);preview(null);turn(initialPose);configure(next)
    if(p.tempK!==undefined||p.site!==undefined)discover(active)
  }
  function activate(i:number){setActive(i);discover(i)}
  function pick(i:number,panel:number){
    activate(panel);inspect(i)
    if(action==='Replace'&&params.site!==i)settings({site:i})
  }
  useEffect(()=>{
    if(lesson===null||!runs||runs.some(r=>r.checks.some(c=>!c.pass)))return
    const r=runs[lesson]
    callbacks.current?.({kind:'micro',deltaN:sum(r.delta),isPristine:lesson===0,hasP:lesson===1,hasB:lesson===2,muRel:r.mu,muPristine:runs[0].mu,
      totalHoles:sum(r.holes),totalCondElectrons:sum(r.site)-4*params.atoms+sum(r.holes)})
  },[runs,lesson])
  const choose=(index:number,owner=active)=>{activate(owner);pin(index);preview(null)}
  const changeField=(key:Observable)=>{pin(null);preview(null);show(key);discover(active)}
  const invalid=runs?.some(s=>s.checks.some(c=>!c.pass))
  return <div className={'instrument'+(embedded?' inside':'')}>
    <div className="refToolbar">
      <select value={params.model} aria-label="Electronic structure method" onChange={e=>settings({model:e.target.value as Model})}>
        <option value="dft">DFT · PySCF</option><option value="sp3d5s*">TB · sp³d⁵s*</option><option value="sp3s*">TB · sp³s*</option>
      </select>
      {!dft&&<select value={params.atoms} aria-label="Periodic atoms" onChange={e=>settings({atoms:+e.target.value})}>{[8,16,32,64].map(i=><option value={i} key={i}>{i} atoms</option>)}</select>}
      <select value={mode} aria-label="Observable" onChange={e=>e.target.value==='state'?choose(k):changeField(e.target.value as Observable)}>
        {Object.entries(fields).map(([key,v])=><option value={key} key={key}>{v}</option>)}
      </select>
      <div className="refSwitch">{(['Sites','Surface','Volume','Slice'] as Display[]).map(t=><button key={t} disabled={t!=='Sites'&&!volumes?.every(Boolean)} onClick={()=>display(t)} className={view===t?'chosen':''}>{t}</button>)}</div>
      <span className="refGrow"/>
      <button onClick={()=>single(!only)}><Focus size={15}/>{only?'Compare':'Isolate'}</button>
      <button title="Reset camera" onClick={()=>turn(initialPose)}><RotateCcw size={15}/></button>
      {onDownload&&data&&<button title="Export numerical comparison" onClick={()=>onDownload('comparison.json',JSON.stringify({...data,probe,k,mode,iso,axis,cut,pose},(key,v)=>key==='density'||key==='stateGrids'?undefined:v,2))}><Download size={15}/></button>}
    </div>
    {!run||!data?<div className="refWaiting">{status||error}<button onClick={status?cancel:resume}>{status?'Cancel':'Retry'}</button></div>:<>
    <div className="refStage">
      <div className={'refPanes'+(only?' single':'')}>
        {data.runs.map((r,i)=>only&&i!==active?null:<section key={r.kind} className={active===i?'inspected':''}>
          <button className="sampleHead" onClick={()=>activate(i)}>
            <strong>{labels[r.kind]}</strong><span>{short(sum(r.site),0)} e⁻</span>
          </button>
          <div className="sampleScene">
            <Crystal run={r} grid={volumes![i]} values={mapped![i]} max={limit} signed={signedField} display={view} site={params.site} probe={probe}
              edges={data.edges} pose={pose} turn={turn} iso={iso} cut={cut} axis={axis} clip={clip} pick={a=>pick(a,i)}/>
            <code>{mode==='state'?'ψ'+(k+1)+' · '+short(r.weights[k][probe]*100,1)+'% at site':mode==='delta'?'Σ Δn '+signed(sum(r.delta),2)+' e⁻':mode==='charge'?'Σ Q '+short(sum(r.charge),2)+' e':fields[mode]+' · '+short(sum(mapped![i]),2)}</code>
          </div>
          <Spectrum points={curves[i]} peak={peak} run={r} site={probe} range={spectralRange} selected={selected?k:null} choose={j=>choose(j,i)} inspect={preview} highlight={i===active}/>
        </section>)}
      </div>
      <div className="refScale">
        <span>{signedField?'−'+short(limit):'0'}</span><i className={signedField?'diverging':''}/><span>{short(limit)} {units}</span>
        {view==='Slice'?<><select aria-label="Slice axis" value={axis} onChange={e=>orient(e.target.value as any)}>{['x','y','z'].map(a=><option key={a}>{a}</option>)}</select>
        <input aria-label="Slice position" type="range" min="0" max="1" step=".01" value={cut} onChange={e=>section(+e.target.value)}/>
        <span>{short(volumes![0]!.bounds.xMin+cut*data.edges[0],2)} Å</span>
        <label><input type="checkbox" checked={clip} onChange={e=>crop(e.target.checked)}/>Clip</label></>:
        view!=='Sites'?<><span>{view==='Volume'?'Transfer':'Isovalue'}</span>
          <input aria-label="Isovalue" type="range" min=".015" max=".96" step=".005" value={iso} onChange={e=>setIso(+e.target.value)}/><code>{short(iso*limit,4)}</code></>:<span>Discrete orbital populations</span>}
        <span className="refGrow"/><button onClick={()=>range(!wide)}>{wide?'Band edges':'All energies'} · eV</button>
      </div>
    </div>
    <aside className="refInspector">
      <div className="refKicker"><SlidersHorizontal size={14}/> Equilibrium comparison</div>
      <div className="refSwitch">{species.map((s,i)=><button key={s} className={active===i?'chosen':''} onClick={()=>activate(i)}>{s} · {['Host','Donor','Acceptor'][i]}</button>)}</div>
      <div className="refLine">Click atom<div className="refSwitch">{['Replace','Probe'].map(v=><button key={v} className={action===v?'chosen':''} onClick={()=>setAction(v)}>{v}</button>)}</div></div>
      <div className="refLine">Substitution<select aria-label="Substitution site" value={params.site} onChange={e=>settings({site:+e.target.value})}>{run.site.map((_,i)=><option value={i} key={i}>Site {i+1}</option>)}</select></div>
      <p>{dft?'Cached DFT · equivalent sites use crystal symmetry. 5.431 Å cell · relaxed first shell.':'Live SCF · periodic supercell. Site colors show discrete occupations.'}</p>
      {!dft&&<label>Temperature · {params.tempK} K <input type="range" min="60" max="600" step="20" value={params.tempK} onChange={e=>settings({tempK:+e.target.value})}/></label>}
      {dft&&<details className="basisNote"><summary>Basis sensitive · exploratory</summary>Si Γ spacing changes from 2.784 to 0.505 eV with a larger basis. Density and relaxation are approximate. See validation below.</details>}
      <div className="refLine">Site {probe+1} · {params.site===probe?run.kind:'Si'}<code>{short(run.site[probe])} e⁻</code></div>
      <div className="refLine">Δn<code className={run.delta[probe]<0?'negative':'positive'}>{signed(run.delta[probe])} e⁻</code></div>
      <div className="refLine">Net ionic + electronic<code>{signed(run.charge[probe])} e</code></div>
      <div className="refLine">Missing valence<code>{short(run.holes[probe])} e⁻</code></div>
      <div className="refLine">Σ valence deficit<code>{short(sum(run.holes))} e⁻</code></div>
      {run.raw&&<><div className="refLine">Neighbor shift<code>{signed(run.raw.displacement)} Å</code></div>
        <div className="refLine">Relaxation gain<code>{short(run.raw.relaxationEv)} eV</code></div></>}
      <div className="refKicker">Energy states <button onClick={()=>changeField('delta')}>Clear selection</button></div>
      <p>Relative to pristine valence edge. Occupations include both spins. Select a state to view its probability.</p>
      <div className="refTable"><span>ψ</span><span>eV</span><span>e⁻</span><span>Site {probe+1}</span></div>
      <div className="levelRows" onMouseLeave={()=>preview(null)}>
        {run.energies.map((e,i)=>Math.abs(i-nV)<(wide?10000:6)&&<button key={i} className={'refTable'+(selected&&k===i?' chosen':'')} onClick={()=>choose(i)} onMouseEnter={()=>preview(i)}>
          <span>{i+1}</span><span>{short(e)}</span><span>{short(run.occ[i],2)}</span><span>{short(run.weights[i][probe]*100,1)}%</span></button>)}
      </div>
      {selected&&<p>State {k+1} · {short(run.energies[k])} eV · {short(run.occ[k])} e⁻. {view==='Sites'?'Showing discrete weights.':'Showing the computed orbital density.'} Degenerate states may rotate within their subspace.</p>}
      <Checks run={run} data={data}/>
    </aside>
    <div className="refFooter"><span className={invalid?'isBad':'positive'}>{invalid?'Inspect failed checks':'✓ Numerical checks'} · {data.runs.reduce((a,r)=>a+r.checks.filter(c=>c.pass).length,0)}/{data.runs.reduce((a,r)=>a+r.checks.length,0)}</span>
      <span>Γ cell · {params.atoms} sites · {short(1e24/data.edges.reduce((a,b)=>a*b)/1e21,2)} × 10²¹ cm⁻³</span>
      <span>Si Γ spacing {short(data.gap)} eV</span><span>Gold ring · substitution site</span>
    </div>
    </>}
  </div>
}
