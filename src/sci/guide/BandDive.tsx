import React,{useMemo,useState} from 'react'
import {ChevronLeft,ChevronRight,RotateCcw,Check,ArrowRight} from 'lucide-react'
import type {Setting} from './meter'
import {bandGap,blochWave,bulk,couplings,solveChain,spectrum,type ChainInput} from './bandDiveModel'
import './bandDive.css'

const mint='#6de8d1',lilac='#bea6ff',gold='#ffce86',dim='#99a6c0',bright='#eff5ff'
const fmt=(x:number,d=2)=>Math.abs(x)<.5*10**(-d)?(0).toFixed(d):x.toFixed(d)
const percent=(v:number)=>fmt(100*v,1)+'%'
const seq=(n:number)=>Array.from({length:n},(_,i)=>i)
const clamp=(x:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,x))
const modes=['Pair','Chain','Crystal','Filling','Ends']
const entries:Record<string,number>={bond:0,split:0,bands:2,states:3,outer:3}
type Finite=ReturnType<typeof solveChain>
type State=ChainInput & {level:number,site:number,extra:number,theta:number,branch:1|-1,periodic:boolean}
function defaults(mode:number,upper=false):State{
  const cells=[1,3,6,8,8][mode]
  return {cells,hopping:1,contrast:mode===3||mode===4?.3:0,offset:0,
    site:0,level:cells-1+Number(upper),extra:0,theta:120,branch:-1,periodic:mode===2}
}
type SetState=(delta:Partial<State>)=>void
function Range({label,value,min,max,step,unit,detail,change}:{
  label:string,value:number,min:number,max:number,step:number,unit:string,detail?:string,change:(v:number)=>void
}){
  return <label className="bdRange"><span>{label}<output>{detail??fmt(value,step>=1?0:2)+unit}</output></span>
    <input type="range" aria-label={label} value={value} min={min} max={max} step={step} onChange={e=>change(+e.target.value)}/>
  </label>
}
type ViewProps={s:State,set:SetState,chain:Finite,mode:number}

// Dial direction represents the complex phase. Its radius is the amplitude,
// hence its area measures the probability weight in the discrete orbital basis.
function Sites({s,set,chain,mode}:ViewProps){
  const n=2*s.cells,periodic=s.periodic
  const wave=blochWave(s,s.theta*Math.PI/180,s.branch)
  const chosen=periodic?wave:chain.levels[s.level]
  const {sites}=chosen
  const basis=sites[s.site]
  const width=Math.min(685,138*(n-1)),dx=width/(n-1),x=(i:number)=>370-width/2+i*dx
  const scale=Math.min(47,dx*.45)/Math.sqrt(Math.max(...sites.map(r=>r.weight)))
  const phase=(c:{re:number,im:number})=>Math.round(Math.atan2(c.im,c.re)*180/Math.PI)
  return <div className="bdSites">
    <div className="bdLine"><strong>{periodic?'Repeating wave':'State '+(s.level+1)+' of '+n} <b>{fmt(chosen.e,3)} eV</b></strong>
      {periodic?<span>Cell phase step <b>{s.theta}°</b></span>:<span>Occupation <b>{chain.levels[s.level].occ} / 2</b></span>}
    </div>
    <svg className="bdWave" viewBox="0 0 740 152" aria-label="Orbital coefficients by site. Select a site to probe.">
      {mode>=2&&seq(s.cells).map(j=><g key={j}>
        <rect x={x(2*j)-dx*.47} y={16} width={dx*1.94} height={116} rx={8} fill={j%2?'#141927':'#171d2d'}/>
        {j===0&&<text x={(x(0)+x(1))/2} y={11} textAnchor="middle" fill={dim}>cell 1</text>}
      </g>)}
      {periodic&&<path d={'M5 76H'+x(0)+'M'+x(n-1)+' 76H735'} stroke="#8e98b2" strokeDasharray="4 5"/>}
      {chain.bond.map((v,i)=><line key={i} x1={x(i)} x2={x(i+1)} y1={76} y2={76} stroke="#54627b" strokeWidth={.8+3*v}/>)}
      {sites.map((c,i)=>{
        const cx=x(i),r=scale*Math.sqrt(c.weight),selected=i===s.site
        const color=periodic?mint:c.re<0?lilac:mint
        return <g key={i} onClick={()=>set({site:i})} style={{cursor:'pointer'}}>
          <rect x={cx-dx*.47} y={12} width={dx*.94} height={132} fill="transparent"/>
          <circle cx={cx} cy={76} r={3} fill="#d6d9fd"/>
          {r>.2&&<><circle cx={cx} cy={76} r={r} fill={color} fillOpacity=".28" stroke={color} strokeWidth="1.8"/>
            <line x1={cx} y1={76} x2={cx+scale*c.re} y2={76-scale*c.im} stroke={color} strokeWidth="2.6" strokeLinecap="round"/>
          </>}
          {selected&&<circle cx={cx} cy={76} r={Math.max(7,r+4)} stroke={gold} fill="none" strokeDasharray="4 3" strokeWidth="1.5"/>}
          {n<=16&&<text x={cx} y="148" textAnchor="middle" fill={selected?gold:dim}>{mode>=2?(i%2?'B':'A')+(1+(i>>1)):i+1}</text>}
          <title>{'Site '+(i+1)+' · '+percent(c.weight)+(periodic?' of cell':' of state')}</title>
        </g>
      })}
      {mode===0&&<>
        <text x="117" y="65" fill={mint} textAnchor="middle">Amplitude</text>
        <text x="117" y="89" fill={bright} textAnchor="middle">{fmt(sites[0].re,3)}</text>
        <text x="623" y="65" fill={sites[1].re<0?lilac:mint} textAnchor="middle">Amplitude</text>
        <text x="623" y="89" fill={bright} textAnchor="middle">{fmt(sites[1].re,3)}</text>
      </>}
    </svg>
    <div className="bdRead"><label>Probe <select value={s.site} aria-label="Probe site" onChange={e=>set({site:+e.target.value})}>{seq(n).map(i=><option key={i} value={i}>Site {i+1}</option>)}</select></label>
      <span>{basis.weight<1e-8?'Phase undefined':periodic?'Phase '+phase(basis)+'°':'Amplitude '+fmt(basis.re,3)}</span>
      <span><b>{percent(basis.weight)}</b> of {periodic?'cell':'state'}</span>
      {mode===3&&<span>{fmt(chain.density[s.site],3)} e⁻ on site</span>}
    </div>
  </div>
}

function Levels({s,set,chain,mode}:ViewProps){
  const N=s.cells*2,levels=chain.levels,advanced=mode>=2,showCounts=mode===3
  const ymax=2.5,Y=(v:number)=>138-v*103/ymax
  const lineEnd=advanced?229:493
  const delta=bandGap(s)/2
  const X=(theta:number)=>290+410*theta/180
  const theta=s.theta*Math.PI/180
  const selected=s.periodic?s.branch*bulk(s,theta):levels[s.level].e
  const sample=useMemo(()=>showCounts?seq(251).map(j=>spectrum(chain,s.site,(j-125)*.02)):[],[chain,showCounts,s.site])
  const scale=410/Math.max(1,...sample.map(d=>Math.max(d.total,d.local*N)))
  const dpath=(k:'total'|'local'|'filled')=>sample.map((v,j)=>(j?'L':'M')+(290+scale*v[k]*(k==='local'?N:1))+' '+Y((j-125)*.02)).join(' ')
  function pick(e:React.PointerEvent<SVGRectElement>){
    const r=e.currentTarget.getBoundingClientRect(),py=35+(e.clientY-r.top)*206/r.height
    const energy=(138-py)*ymax/103
    if(e.currentTarget.dataset.kind==='wave')set({periodic:true,theta:clamp(Math.round((e.clientX-r.left)*180/r.width),0,180),branch:energy>0?1:-1})
    else{
      const distance=(i:number)=>Math.abs(levels[i].e-energy)
      const level=seq(N).reduce((k,i)=>distance(i)<distance(k)?i:k,0)
      set({periodic:false,level})
    }
  }
  function area(left:number,right:number,kind:string){
    return <rect x={left} width={right-left} y="35" height="206" fill="transparent" data-kind={kind}
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);pick(e)}}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))pick(e)}}
      style={{cursor:'crosshair',touchAction:'none'}}/>
  }
  return <div className="bdLevels">
    <svg className="bdChart" viewBox="0 0 740 280" aria-label="Energy ruler. Select an open-chain level or drag across the graph.">
      <text x="18" y="19" fill={dim}>eV</text>
      <text x="71" y="19" fill={bright}>{mode===0?'Allowed energies':'Open ends'}</text>
      {advanced&&<text x="290" y="19" fill={bright}>{showCounts?'States / eV':'Repeating crystal'}</text>}
      {[-2,-1,0,1,2].map(t=><g key={t}>
        <text x={43} y={Y(t)+5} fill={dim} textAnchor="end">{t}</text>
        <path d={'M53 '+Y(t)+' H714'} stroke={t===0?'#44495e':'#232b3d'} strokeWidth={1}/>
      </g>)}
      <path d="M53 35V241" stroke="#41475d"/>
      {levels.map(({e,occ,sites},i)=>{
        const y=Y(e),active=!s.periodic&&i===s.level
        return <g key={i}>
          <path d={'M71 '+y+' H'+lineEnd} stroke={occ?mint:'#9c9fb9'} strokeWidth={active?3.5:1.8}/>
          {active&&<path d={'M60 '+y+'l6 -5v10Z'} fill={gold}/>}
          {advanced&&<circle cx={245} cy={y} r={2+6*Math.sqrt(sites[s.site].weight)} fill={gold}/>}
          {occ===1&&<path d={'M150 '+y+'H'+lineEnd} stroke="#9c9fb9" strokeWidth="2.2"/>}
          {mode===0&&<text x="527" y={y+4} fill={occ?mint:bright}>{i?'Opposite phase':'Same phase'}</text>}
          {mode===1&&active&&<text x="521" y={y+4} fill={gold}>State {i+1} · {fmt(e,3)} eV</text>}
        </g>
      })}
      <path d={'M69 '+Y(selected)+' H714'} stroke={gold} strokeWidth="1.1" opacity=".73" strokeDasharray="3 6"/>
      {advanced&&!showCounts&&<>
        <rect x={290} y={Y(delta)} width={410} height={Y(-delta)-Y(delta)} fill={gold} fillOpacity=".09"/>
        {[0,90,180].map(a=><g key={a}>
          <path d={'M'+X(a)+' 35V241'} stroke="#343f56"/>
          <text x={X(a)} y={263} textAnchor="middle" fill={dim}>{a}°</text>
        </g>)}
        {[-1,1].map(b=><path key={b} d={seq(181).map(j=>(j?'L':'M')+X(j)+' '+Y(b*bulk(s,j*Math.PI/180))).join(' ')}
          fill="none" stroke={b<0?mint:lilac} strokeWidth="2.8"/>)}
        {s.periodic&&<>
          <line x1={X(s.theta)} x2={X(s.theta)} y1={Y(selected)} y2={241} stroke={gold} strokeDasharray="3 4"/>
          <circle cx={X(s.theta)} cy={Y(selected)} r="5.5" stroke="#0b0e18" fill={gold}/>
        </>}
        {delta>.29&&<text x="498" y="133" fill={gold} textAnchor="middle">Gap {fmt(2*delta)} eV</text>}
        <text x="494" y="277" fill={dim} textAnchor="middle">Phase change per cell</text>
      </>}
      {showCounts&&<>
        <path d={dpath('filled')+'H290Z'} fill={mint} opacity=".23"/>
        <path d={dpath('total')} stroke={mint} strokeWidth="2.1" fill="none"/>
        <path d={dpath('local')} stroke={gold} fill="none" strokeWidth="1.8"/>
        {[0,.5,1].map(t=><text key={t} x={290+410*t} y="264" fill={dim} textAnchor="middle">{fmt(t*410/scale,1)}</text>)}
        <text x="700" y="19" fill={gold} textAnchor="end">Site {s.site+1} × {N}</text>
      </>}
      {advanced&&<text x="71" y="264" fill={gold}>● Site weight</text>}
      {area(55,advanced?263:714,'levels')}
      {advanced&&area(290,700,showCounts?'levels':'wave')}
    </svg>
    <div className="bdLevelTools">
      <button aria-label="Lower state" disabled={!s.level&&!s.periodic} onClick={()=>set({level:Math.max(0,s.level-1),periodic:false})}><ChevronLeft/></button>
      <select aria-label="Open-chain level" value={s.periodic?'':s.level} onChange={e=>set({level:+e.target.value,periodic:false})}>
        <option disabled value="">Open chain</option>
        {levels.map(({e},i)=><option value={i} key={i}>State {i+1} · {fmt(e,3)} eV</option>)}
      </select>
      <button aria-label="Higher state" disabled={s.level===N-1&&!s.periodic} onClick={()=>set({level:Math.min(N-1,s.level+1),periodic:false})}><ChevronRight/></button>
      {advanced&&!showCounts?<><button aria-pressed={s.periodic&&s.branch===-1} onClick={()=>set({periodic:true,branch:-1})}>Lower band</button><button aria-pressed={s.periodic&&s.branch===1} onClick={()=>set({periodic:true,branch:1})}>Upper band</button></>:
      <span>{showCounts?'Shading = occupied states':'Mint marks the filled levels'}</span>}
    </div>
  </div>
}

function Mentor({s,set,chain,mode,next}:{next:()=>void}&ViewProps){
  const {inside:v,between:w}=couplings(s)
  const e=chain.levels[s.level],n=2*s.cells,gap=bandGap(s)
  const endWeight=e.ends
  const trials=[
    ['How can two equal sites have different energies?','Select the higher mark on the energy ruler. Compare the direction of the two spokes with the lower state.'],
    ['What changes as the chain grows?','Grow to eight pairs or more. Look near zero energy. The nearest levels are getting closer together.'],
    ['What opens a gap?','Set the phase step to 180°. Then raise bond contrast above 20%. Watch where the two bands used to meet.'],
    ['Can a state be empty?','Add one electron beyond half filling. Select the lowest level that was empty. Compare its shape and its occupation.'],
    ['Can a state live in the gap?','Reverse the bond contrast to −30%. Select the state just below zero. Check how much weight sits at the two ends.']
  ]
  const met=[
    s.level===1,s.cells>=8,s.periodic&&s.theta===180&&s.contrast>=.2,
    s.extra===1&&s.level===s.cells,s.contrast<=-.3&&s.level===s.cells-1&&!s.periodic
  ][mode]
  const result=[
    <>The opposite signs raise the energy. Both patterns still give a 50% chance at each site. The separation is twice the hopping, <b>{fmt(2*v)} eV</b>.</>,
    <>Each new site adds one spatial state. The middle spacing is <b>{fmt(chain.midpointGap,3)} eV</b>. With equal bonds this spacing tends to zero in a long chain.</>,
    <>At 180° the two hopping contributions subtract. They leave <b>{fmt(Math.abs(v-w))} eV</b>. Even with identical sites, unequal bonds separate the bands. Try the site offset too.</>,
    <>This state now holds <b>{e.occ} of 2</b> possible spins. The one-electron energies stay fixed because this model leaves out electron repulsion.</>,
    <>The two end sites hold <b>{percent(endWeight)}</b> of the state. The weak end bonds leave an orbital near each boundary. Their small overlap splits the pair.</>
  ]
  function resize(cells:number){
    const level=s.level===s.cells-1?cells-1:Math.round(s.level*(2*cells-1)/(n-1))
    set({cells,level,site:Math.min(s.site,2*cells-1)})
  }
  return <div className="bdMentor">
    <div className="bdQuestion"><h3>{trials[mode][0]}</h3>
      <p>{trials[mode][1]}</p>
    </div>
    <div className="bdKnobs">
      {(mode===0||mode===1)&&<Range label="Hopping strength" value={s.hopping} min={.1} max={1.2} step={.05} unit=" eV" change={hopping=>set({hopping})}/>}
      {(mode===1||mode===4)&&<Range label="Pairs of sites" value={s.cells} min={mode===1?1:5} max={12} step={1} unit="" change={resize}/>}
      {mode===2&&<Range label="Phase step" value={s.theta} min={0} max={180} step={1} unit="°" change={theta=>set({theta,periodic:true})}/>}
      {mode>=2&&<Range label="Bond contrast" value={Math.round(s.contrast*100)} min={-50} max={50} step={5} unit="%" change={v=>set({contrast:v/100})}/>}
      {mode===2&&<Range label="Site offset ±Δ" value={s.offset} min={0} max={1} step={.05} unit=" eV" change={offset=>set({offset})}/>}
      {mode===3&&<Range label="Electron count" value={s.extra+n} min={0} max={2*n} step={1} unit="" detail={(s.extra+n)+' / '+2*n} change={v=>set({extra:v-n})}/>}
      {mode===4&&<button onClick={()=>set({contrast:-s.contrast||-.3,level:s.cells-1,periodic:false})}>Swap the bonds</button>}
    </div>
    <div className="bdNumbers">
      {mode===0?<><span>Hopping is the energy scale for coupling two orbitals. A thicker link means stronger coupling.</span><strong>Splitting <b>{fmt(2*v)} eV</b></strong></>:
        mode===1?<><span>Each horizontal mark is a possible energy of the whole chain. Select one and inspect the sign pattern above.</span><strong>Middle spacing <b>{fmt(chain.midpointGap,3)} eV</b></strong></>:
        <><span>Within pair <b>{fmt(v)} eV</b> · Between pairs <b>{fmt(w)} eV</b></span>
          {mode===3?<strong>Filled electrons <b>{n+s.extra}</b> · Half <b>{n}</b></strong>:<strong>Crystal gap <b>{fmt(gap)} eV</b> · Open <b>{fmt(chain.midpointGap,4)} eV</b></strong>}</>}
    </div>
    <p className="bdFinding" aria-live="polite">{met?<><Check/>{result[mode]}</>:mode===0?'A spoke pointing right means positive amplitude. Left means negative. Circle area gives the probability on a site.':mode===1?'Tap a circle to measure its weight. Circle area is scaled to the largest site within the selected state.':mode===3?'The mint line counts available places per eV. The gold line weighs each state by its share on the probed site, scaled by the site count.':mode===4?'Open ends cut the bond between pairs. The repeating crystal has no ends. Look for a change in the middle spacing even at the same crystal gap.':s.periodic&&gap===0&&s.theta===180?'The two states here share an energy. Many choices of wave pattern are valid. We show one on each sublattice.':'Drag across a band to select a wave. A spoke turns by the phase step between equivalent sites. The gold strip marks the crystal gap.'}</p>
    <button className="bdNext" onClick={next}>{mode===4?'Return to pair':'Explore '+modes[mode+1].toLowerCase()} <ArrowRight/></button>
  </div>
}

function Derivation({s,chain,mode}:ViewProps){
  const {inside:v,between:w}=couplings(s),e=chain.levels[s.level]
  const i=s.site,diag=i%2?-s.offset:s.offset
  const neighbors=seq(2*s.cells).filter(k=>Math.abs(k-i)===1)
  const row=neighbors.map(k=>chain.H[i*s.cells*2+k]*e.sites[k].re).reduce((a,b)=>a+b,0)+diag*e.sites[i].re
  const hot=bulk(s,s.theta*Math.PI/180)
  return <details className="bdProof">
    <summary>Derive the energies · Inspect numerical checks</summary>
    <div>
      <article>
        <h4>1 · Build a rule at each site</h4>
        <p>Assign one orthogonal orbital to each site. Its amplitude cⱼ couples to the nearest neighbors with strengths v = {fmt(v)} eV inside each pair and w = {fmt(w)} eV between pairs. The A and B sites have energies +Δ and −Δ, with Δ = {fmt(s.offset)} eV. Zero is their average.</p>
        <code>E cⱼ = εⱼ cⱼ − tₗ cⱼ₋₁ − tᵣ cⱼ₊₁</code>
        <p>An absent neighbor contributes zero. Solving every row at once yields the possible energies E. {s.periodic?'Select an open level to evaluate the equation at your probe.':<>For state {s.level+1} at site {i+1}, the left side is {fmt(e.e*e.sites[i].re,5)} eV and the right side is {fmt(row,5)} eV.</>}</p>
      </article>
      <article>
        {mode<2?<><h4>2 · Check the equal-bond limit</h4>
          <p>With all links equal to t, both ends impose a zero on the next absent site. A standing wave fits if its phase increment is mπ/(N+1), with m from 1 through the site count N.</p>
          <code>Eₘ = −2t cos(mπ/(N + 1))</code>
          <p>For m = {s.level+1} and N = {2*s.cells}, this gives {fmt(-2*v*Math.cos(Math.PI*(s.level+1)/(2*s.cells+1)),5)} eV. The numerical level is {fmt(e.e,5)} eV. For a pair this gives −t and +t.</p></>:
          <><h4>2 · Repeat the cell indefinitely</h4>
          <p>A crystal wave repeats up to a phase θ = ka. Here k is the wave number and a the pair spacing. The neighboring cell supplies a phase factor exp(−iθ). The two-site coupling becomes −v − w exp(−iθ).</p>
          <code>E± = ±√(Δ² + v² + w² + 2vw cos θ)</code>
          <p>At {s.theta}° the energies are ±{fmt(hot,4)} eV. At 180° the gap is 2√(Δ² + (v − w)²). Opposite wave numbers give identical energies. The open chain uses different boundary conditions.</p></>}
      </article>
      <article>
        <h4>3 · Check what was solved</h4>
        <p>Each state contributes two spin slots at zero temperature. Site probability is |cⱼ|². For an open chain these weights sum to one across the chain. For a crystal wave they sum to one per cell. In the filling view each level is broadened with a normalized Gaussian of width σ = 0.075 eV for display.</p>
        <code>Max |Hc − Ec| = {chain.residual.toExponential(1)} eV<br/>Norm error = {chain.normError.toExponential(1)}<br/>Count error = {chain.errorCount.toExponential(1)} e⁻</code>
        <p>All checks cover the open chain. This one-dimensional teaching model neglects interactions, orbital overlap and more distant neighbors. Silicon needs a three-dimensional multi-orbital model.</p>
      </article>
    </div>
  </details>
}

export function BandDive({id,q}:{id:string,q:Setting}){
  const initial=entries[id]??0
  const [mode,choose]=useState(initial)
  const [s,update]=useState(()=>defaults(initial,initial===0&&q.y===1))
  const set:SetState=patch=>update(v=>({...v,...patch}))
  const chain=useMemo(()=>solveChain(s,2*s.cells+s.extra),[s.cells,s.hopping,s.contrast,s.offset,s.extra])
  const data={mode,s,chain,set}
  function open(i:number){choose(i);update(defaults(i))}
  return <section className="bdDive" aria-label="From two orbitals to a crystal">
    <div className="bdTop">
      <div>{modes.map((m,i)=><button key={m} aria-pressed={i===mode} onClick={()=>open(i)}><span>{i+1}</span>{m}</button>)}</div>
      <span>1D model · One orbital per site</span>
      <button onClick={()=>open(mode)} title="Reset exploration" aria-label="Reset exploration"><RotateCcw/></button>
    </div>
    <div className="bdLayout">
      <div className="bdInstrument">
        <Sites {...data}/><Levels {...data}/>
      </div>
      <Mentor {...data} next={()=>open((mode+1)%modes.length)}/>
    </div>
    <Derivation {...data}/>
  </section>
}
