import React,{useEffect,useMemo,useRef,useState} from 'react'
import {Crosshair,Pause,Play,RotateCcw,Shuffle,ChevronDown} from 'lucide-react'
import type {Setting} from './meter'
import {
  type Preparation,type Evolution,type Mode,type Sample,prepare,horizon,measure,integrate,
  evolve,verify,kinetic,hbar
} from './waveDiveModel'
import './waveDive.css'

const mint='#65ebd6',gold='#ffcc85',lilac='#b39aff',rose='#ff96ad',white='#eff2ff'
const modes:Mode[]=['packet','pair','barrier']
const names={packet:'One packet',pair:'Two paths',barrier:'Tunnel barrier'}
const teaching={
  packet:['How does a probability cloud spread?','Drag the strip over the mint curve. Its area predicts the share of hits inside. Each blue bar counts a batch of independent trials.'],
  pair:['Can two waves leave a dark spot?','At the center, add the two arrows tip to tail. Change the relative phase. Compare the mint density with the dashed curve for separate, randomly chosen paths.'],
  barrier:['What crosses a barrier higher than the electron’s energy?','Gold marks the barrier. Play one cycle. The wave rotates while its density stays fixed. Switch to Flow and drag the probe through both faces.']
}
const display=(x:number,d=3)=>Math.abs(x)<1e-12?'0':Math.abs(x)<10**(-d)?x.toExponential(1):x.toFixed(d)
const pct=(x:number)=>display(x*100,2)+'%'
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v))

function Slider({label,value,min,max,step,unit='',digits=1,change}:{label:string,value:number,min:number,max:number,step:number,unit?:string,digits?:number,change:(n:number)=>void}){
  return <label className="wdSlider"><span>{label}<output>{value.toFixed(digits)} {unit}</output></span>
    <input aria-label={label} type="range" min={min} max={max} step={step} value={value} onChange={e=>change(Number(e.target.value))}/>
  </label>
}

type Readings=ReturnType<typeof measure>
const pos=(nm:number)=>54+nm*27
const ticks=[0,3,6,9,12,15,18,21,24]
// Fixed coordinates. The y scale is chosen from the plotted observable, including
// sampled bars. The amplitude panel and density panel deliberately have different units.
function Graph({model,p,probe,counts,move,flow}:{model:Evolution,p:Preparation,probe:number,counts?:Readings,move:(v:number)=>void,flow:boolean}){
  const svg=useRef<SVGSVGElement>(null)
  function place(e:React.PointerEvent){
    const transform=svg.current!.getScreenCTM()
    if(!transform)return
    const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(transform.inverse())
    move(Math.round((point.x-54)/27*20)/20)
  }
  const points=useMemo(()=>Array.from({length:541},(_,i)=>model.at(i*24/540)),[model])
  const selected=model.at(probe),scattering=model.mode==='barrier'
  const maximum=scattering?4:model.mode==='pair'?.6:Math.max(.5,Math.ceil(10*Math.max(...(counts?.histogram??[])))/10)
  const amp=Math.sqrt(maximum)
  const jLimit=scattering?1:Math.max(.01,Math.ceil(100*Math.max(...points.map(s=>Math.abs(s.j))))/100)
  const dy=(v:number)=>173-v/maximum*135
  const low=(v:number)=>263-49*v/(flow?jLimit:amp)
  const current=(s:Sample)=>scattering?s.j/model.incident:s.j
  const draw=(f:(s:Sample)=>number)=>points.map((s,i)=>(i?'L':'M')+(54+i*1.2).toFixed(1)+' '+f(s).toFixed(2)).join(' ')
  const rho=draw(s=>dy(s.rho)),xx=pos(probe)
  const wl=pos(probe-p.region/2),wr=pos(probe+p.region/2)
  return <svg className="wdGraph" viewBox="0 0 730 366" ref={svg} role="img" aria-label="Linked probability density and wave along the wire. Drag to measure a position."
    onPointerDown={e=>{svg.current!.setPointerCapture(e.pointerId);place(e)}}
    onPointerMove={e=>{if(svg.current!.hasPointerCapture(e.pointerId))place(e)}}>
    {ticks.map(i=><g key={i}><path d={'M'+pos(i)+' 38V312'} stroke="#242a3e"/>
      <text x={pos(i)} y="334" textAnchor="middle">{i}</text></g>)}
    <text x="378" y="358" textAnchor="middle">Position along wire (nm)</text>
    {[0,.5,1].map(u=><g key={u}><path d={'M54 '+dy(u*maximum)+'H702'} stroke="#31354a"/>
      <text x="44" y={dy(u*maximum)+5} textAnchor="end">{+(u*maximum).toFixed(3)}</text></g>)}
    {[-1,0,1].map(u=><g key={u}><path d={'M54 '+(263-u*49)+'H702'} stroke={u?'#242a3e':'#49506b'}/>
      <text x="44" y={268-u*49} textAnchor="end">{+(u*(flow?jLimit:amp)).toFixed(2)}</text></g>)}
    <text x="54" y="21" fill={mint}>{scattering?'Density ÷ incident density':'Probability per nm'}</text>
    {counts&&<>
      <text x="702" y="21" textAnchor="end" fill="#92baff">Sample counts ÷ (trials × bin width)</text>
      {counts.histogram.map((v,i)=><rect key={i} x={pos(i*p.bin)+.8} y={dy(v)} width={p.bin*27-1.6} height={173-dy(v)} fill="#719ff9" opacity=".46"/>)}
      <rect x={wl} y="38" width={wr-wl} height="135" fill={lilac} opacity=".17"/>
      <path d={'M'+wl+' 173V38H'+wr+'V173'} fill="none" stroke={lilac} strokeWidth="1.4"/>
    </>}
    {model.mode==='barrier'&&<>
      <rect x={pos(model.l)} y="38" width={27*p.width} height="135" fill={gold} opacity=".16"/>
      <rect x={pos(model.l)} y="214" width={27*p.width} height="98" fill={gold} opacity=".16"/>
      <path d={'M'+pos(model.l)+' 38V173m0 41V312 M'+pos(model.r)+' 38V173m0 41V312'} stroke={gold} strokeWidth="1.3"/>
      <text x="702" y="21" textAnchor="end" fill={gold}>Barrier · {p.height.toFixed(2)} eV</text>
      <path d={'M54 '+dy(1)+'H702'} stroke="#8993a7" strokeDasharray="5 4"/>
    </>}
    {model.mode==='pair'&&<>
      <text x="702" y="21" fill="#adb9d3" textAnchor="end">Dashed · separate paths</text>
      <path d={draw(s=>dy(s.incoherent!))} fill="none" stroke="#adb9d3" strokeWidth="2" strokeDasharray="6 5"/>
    </>}
    <path d={rho+'V173H54Z'} fill={mint} fillOpacity=".12"/>
    <path d={rho} stroke={mint} fill="none" strokeWidth="2.4"/>
    {flow?<><text x="54" y="200" fill={gold}>{scattering?'Flow ÷ incident flow':'Probability flow (per fs)'}</text>
      <text x="702" y="200" textAnchor="end">Positive flows right →</text>
      <path d={draw(s=>low(current(s)))} fill="none" stroke={gold} strokeWidth="2.5"/>
      <circle cx={xx} cy={low(current(selected))} r={4} fill={gold}/>
    </>:<>
      <text x="54" y="200">Amplitude {scattering?'÷ incident amplitude':'(nm⁻¹ᐟ²)'}</text>
      <text x="526" y="200" fill={lilac}>Real</text>
      <text x="702" y="200" textAnchor="end" fill={rose}>Imaginary</text>
      {(['re','im'] as const).map((key,i)=><g key={key}>
        <path d={draw(s=>low(s[key]))} fill="none" stroke={i?rose:lilac} strokeWidth="1.95"/>
        <circle cx={xx} cy={low(selected[key])} r="4" fill={i?rose:lilac}/>
      </g>)}
    </>}
    <path d={'M'+xx+' 38V173m0 41V312'} stroke={white} strokeDasharray="4 4"/>
    <circle cx={xx} cy={dy(selected.rho)} r="5.5" fill={mint} stroke={white} strokeWidth="1.5"/>
    <path d={'M'+(xx-6)+' 29h12l-6 8z'} fill={white}/>
  </svg>
}

function Dial({s}:{s:Sample}){
  const a=s.left,b=s.right
  // Fixed scale of 1 nm^(-1/2) per circle. Complex components map onto Cartesian axes.
  const arrow=(x:number,y:number,re:number,im:number,c:string,thin=false)=>{
    const angle=-Math.atan2(im,re)*180/Math.PI,r=77*Math.hypot(re,im)
    return <g transform={'translate('+(96+x*77)+' '+(94-y*77)+') rotate('+angle+')'}>
      <path d={'M0 0H'+r} stroke={c} strokeWidth={thin?2:4} strokeDasharray={thin?'3 3':''}/>
      {r>5&&<path d={'M'+r+' 0l-8-5v10Z'} fill={c}/>}
    </g>
  }
  return <svg className="wdDial" viewBox="0 0 200 185" role="img" aria-label="Two complex amplitudes added tip to tail">
    <circle cx="96" cy="94" r="77" stroke="#4c526a" fill="#0b0d18"/>
    <path d="M15 94H176M96 13V175" stroke="#363952"/>
    <text x="177" y="88" fill={lilac}>Re</text><text x="100" y="14" fill={rose}>Im</text>
    {a&&b&&<>{arrow(0,0,a.re,a.im,'#aaa1ff')}{arrow(a.re,a.im,b.re,b.im,gold)}</>}
    {arrow(0,0,s.re,s.im,mint,true)}
    <circle cx={96+77*s.re} cy={94-77*s.im} r="4.5" fill={mint} stroke={white}/>
  </svg>
}

function Probe({m,p,x,hist}:{m:Evolution,p:Preparation,x:number,hist?:Readings}){
  const s=m.at(x)
  if(m.mode==='packet'&&hist){
    const l=x-p.region/2,r=x+p.region/2,prob=integrate(m,l,r)
    return <><div className="wdNumber">{pct(prob)} <small>in strip</small></div>
      <div className="wdReading">Measured <b>{hist.selected} / {p.shots} · {pct(hist.selected/p.shots)}</b></div>
      <div className="wdReading">Outside plot <b>{p.shots-hist.seen} hits</b></div>
      <div className="wdReading">Net flow into strip <b>{display(m.at(l).j-m.at(r).j)} fs⁻¹</b></div>
      <p>When more probability leaves the strip than enters, its area shrinks. The probability across the whole line still adds to one.</p>
    </>
  }
  if(m.mode==='pair')return <>
    <div className="wdVectors"><Dial s={s}/><div>
      <span style={{color:lilac}}>From left</span>
      <span style={{color:gold}}>From right</span>
      <span style={{color:mint}}>Sum ψ</span>
    </div></div>
    <div className="wdReading">Density <b>{display(s.rho)} nm⁻¹</b></div>
    <div className="wdReading">Separate paths <b>{display(s.incoherent!)} nm⁻¹</b></div>
    <p>{s.rho<1e-10&&s.incoherent!>1e-5?'The arrows cancel here. Other positions gain probability.':s.rho>s.incoherent!+1e-5?'The arrows reinforce here.':s.rho<s.incoherent!-1e-5?'The arrows partly cancel here.':'Compare the sum with the two contributions.'} Square the length of the sum to get density.</p>
  </>
  if(m.mode==='barrier')return <>
    <div className="wdNumber">{pct(m.T)} <small>transmitted</small></div>
    <div className="wdReading">Reflected <b>{pct(m.R)}</b></div>
    <div className="wdReading">Local density ratio <b>{display(s.rho)}</b></div>
    <div className="wdReading">Local flow ratio <b>{display(s.j/m.incident,5)}</b></div>
    <p>{x<m.l?'Incoming and reflected waves overlap. Their ripples change density while net flow stays fixed.':x>m.r?'Only the transmitted wave remains. Its density ratio equals its flow ratio because the speed equals the incoming speed.':m.q2<0?'Both decaying and growing components are needed inside the finite barrier. Their relative phase allows net flow.':'Here the energy meets or exceeds the step. Matching at each face can still reflect a wave.'}</p>
  </>
  return null
}

function MathWalk({m,p,t,x}:{m:Evolution,p:Preparation,t:number,x:number}){
  const s=m.at(x),checks=verify(m),pass=checks.every(([,n])=>Number.isFinite(n)&&n<1e-7)
  return <div className="wdMath">
    <div><h4>1 · Set the energy rule</h4><code>iℏ ∂ψ/∂t = −C ∂²ψ/∂x² + Vψ</code>
      <p>The Schrödinger equation connects time evolution to the curvature of the complex wave ψ and the potential energy V. Here C = ℏ²/(2m*) = {kinetic.toFixed(4)} eV nm² and ℏ = {hbar.toFixed(4)} eV fs.</p>
      <p>This is a coherent one-dimensional model with a constant illustrative effective mass of 0.19 times the free-electron mass. It excludes collisions, other particles and self-consistent fields.</p></div>
    <div><h4>2 · Find the wave</h4>
      {m.mode==='packet'?<>
        <code>σ(t)² = σ₀² + (Ct / ℏσ₀)²</code>
        <p>The initial Gaussian has position spread σ₀ = {p.sigma.toFixed(1)} nm and wave-number spread Δk = 1/(2σ₀) = {display(m.deltaK)} nm⁻¹. Each wave number k travels at 2Ck/ℏ. Narrowing the start increases the range of speeds.</p>
        <p>After {t.toFixed(2)} fs the position spread is {display(m.width)} nm. Simulated hits use a reproducible normal sample on the full line. Each time slice represents fresh preparations.</p>
      </>:m.mode==='pair'?<>
        <code>ψ = (aψ₁ + b eⁱᶿψ₂) / N</code>
        <p>Two Gaussian envelopes start at 6 and 18 nm, each with spread 1.4 nm. The launch wave numbers are ±{display(m.k)} nm⁻¹. Their centers move at ±{display(m.speed)} nm/fs and meet at {m.meet.toFixed(2)} fs.</p>
        <p>a² and b² are mixture weights. N = {m.norm.toFixed(7)} corrects for initial overlap. Squaring the sum includes a cross term 2ab Re(ψ₁* eⁱᶿψ₂). Randomly selecting one path per trial removes this term.</p>
      </>:<>
        <code>q² = (E − V) / C</code>
        <p>For energy E = {p.energy.toFixed(2)} eV, q² = {display(m.q2)} nm⁻² inside. {m.q2<0?'Negative q² gives real exponentials with length 1/√(−q²) = '+display(1/Math.sqrt(-m.q2))+' nm.':m.q2===0?'The solution is linear at threshold.':'Positive q² gives oscillations inside.'}</p>
        <p>Continuity of ψ and its slope at both faces fixes the reflected and transmitted amplitudes. A single energy gives a phase rotation e⁻ⁱᴱᵗᐟℏ. This stationary beam has unit incident amplitude and extends infinitely in space.</p>
      </>}</div>
    <div><h4>3 · Read the probe</h4><code>ρ = |ψ|² = Re(ψ)² + Im(ψ)²</code>
      <p>At {x.toFixed(2)} nm, the real and imaginary parts are {display(s.re)} and {display(s.im)}. The density is {display(s.rho)} {m.mode==='barrier'?'times the incident density':'per nm'}.</p>
      <code>j = (2C/ℏ) Im(ψ* ∂ψ/∂x)</code>
      <p>The star means complex conjugation. The phase gradient carries probability current j. {m.mode==='barrier'?'Here j/jᵢₙ = '+display(s.j/m.incident)+'. Across a stationary lossless device that ratio is constant.':'Here j = '+display(s.j)+' per fs. The change of probability within any interval equals current at its left edge minus current at its right edge.'}</p>
    </div>
    <div className="wdChecks" data-ok={pass}><strong>{pass?'Consistency checks passed':'Check outside tolerance'} · absolute tolerance 10⁻⁷</strong>
      {checks.map(([label,n])=><span key={label}>{label} <b>{n.toExponential(2)}</b></span>)}</div>
  </div>
}

const setups={packet:'detect',pair:'phase',barrier:'barrier'}
function setup(id:string,q:Setting,mode:Mode){
  const source=prepare(id,q)
  const p=mode===source.mode?source:prepare(setups[mode],{x:mode==='pair'?0:mode==='packet'?12:.4,y:1,site:0})
  return {p,x:mode==='packet'&&id==='detect'?q.x:12,u:mode==='pair'?.5:0}
}
const prediction={
  packet:{ask:'After 20 fs, which initial width gives the wider cloud?',a:'0.9 nm',b:'2.4 nm',answer:0},
  pair:{ask:'With equal weights, which phase cancels the center at the meeting time?',a:'0°',b:'180°',answer:1},
  barrier:{ask:'For 0.20 eV incident on a 0.40 eV step, which width transmits more?',a:'1 nm',b:'3 nm',answer:0}
}
function Compare({mode,choose}:{mode:Mode,choose:(a:Preparation,b:number)=>void}){
  const [answer,answerAt]=useState(-1)
  const task=prediction[mode]
  const base=prepare(setups[mode],{x:mode==='pair'?0:.4,y:1,site:0})
  const [a,b]=mode==='packet'?[{...base,sigma:.9},base]:mode==='pair'?[base,{...base,phase:180}]:[base,{...base,width:3}]
  const u=mode==='packet'?1:mode==='pair'?.5:0
  function value(p:Preparation){
    const m=evolve(p,u*horizon(p))
    return m.mode==='packet'?display(m.width)+' nm spread':m.mode==='pair'?display(m.at(12).rho)+' /nm':pct(m.T)+' transmitted'
  }
  return <div className="wdGuess"><div>
    <strong>{answer===-1?'Predict first':answer===task.answer?'Prediction confirmed':'Compare both outcomes'}</strong>
    <p>{answer===-1?task.ask:mode==='packet'?'The narrower start contains a broader range of speeds. Select either width to compare.':mode==='pair'?'A half turn reverses one amplitude. Select either angle to compare.':'Inside the barrier the wave decays with distance. Select either width to compare.'}</p></div>
    <div>{[a,b].map((p,i)=><button key={i} className={answer===i?'on':''} onClick={()=>{answerAt(i);choose(p,u)}}>
      <span>{i===0?task.a:task.b}</span>{answer!==-1&&<small>{value(p)}</small>}
    </button>)}</div>
  </div>
}

export function WaveDive({id,q}:{id:string,q:Setting}){
  const start=setup(id,q,prepare(id,q).mode)
  const [p,apply]=useState(start.p),[x,position]=useState(start.x),[u,time]=useState(start.u)
  const [flow,displayFlow]=useState(start.p.mode==='packet'),[play,run]=useState(false)
  const [math,explain]=useState(false),[key,reset]=useState(0)
  const mode=p.mode,limit=horizon(p),t=u*limit
  const m=useMemo(()=>evolve(p,t),[p,t])
  const probe=mode==='packet'?clamp(x,p.region/2,24-p.region/2):x
  const hist=useMemo(()=>m.mode==='packet'?measure(p,m.width,probe):undefined,[m,p,probe])
  const hold=()=>run(false)
  function edit(patch:Partial<Preparation>){
    hold()
    apply({...p,...patch})
  }
  function switchMode(mode:Mode){
    const next=setup(id,q,mode)
    hold();apply(next.p);position(next.x);time(next.u);displayFlow(mode==='packet');reset(v=>v+1)
  }
  useEffect(()=>{
    if(!play)return
    let raf=0
    const start=performance.now(),duration=mode==='barrier'?5000:9000
    function tick(now:number){
      const v=Math.min(1,u+Math.max(0,now-start)/duration)
      time(v)
      if(v>=1)hold()
      else raf=requestAnimationFrame(tick)
    }
    raf=requestAnimationFrame(tick)
    return ()=>cancelAnimationFrame(raf)
  },[play,mode])
  const slide=(label:string,field:keyof Preparation,min:number,max:number,step:number,unit:string,digits=1)=>
    <Slider label={label} value={Number(p[field])} min={min} max={max} step={step} unit={unit} digits={digits} change={v=>edit({[field]:v})}/>
  return <div className="wdRoot">
    <div className="wdTop">
      <div className="wdGroup" role="group" aria-label="Wave preparation">{modes.map(k=><button key={k} aria-pressed={mode===k} className={mode===k?'on':''} onClick={()=>switchMode(k)}>{names[k]}</button>)}</div>
      <button onClick={()=>switchMode(mode)} aria-label="Reset wave experiment"><RotateCcw size={15}/> Reset</button>
    </div>
    <h2>{teaching[mode][0]}</h2><p className="wdIntro">{teaching[mode][1]}</p>
    <div className="wdApp">
      <div className="wdMain">
        <div className="wdToolbar">
          <span><Crosshair size={15}/> {probe.toFixed(2)} nm</span>
          {m.mode==='pair'&&<button onClick={()=>{hold();time(.5);position(12)}}>Meet at center</button>}
          {m.mode==='packet'&&<button onClick={()=>edit({seed:p.seed+1})}><Shuffle size={14}/> New trials</button>}
          <div className="wdGroup" aria-label="Lower graph" role="group">{['Wave','Flow'].map((k,i)=><button key={k} className={flow===!!i?'on':''} aria-pressed={flow===!!i} onClick={()=>displayFlow(!!i)}>{k}</button>)}</div>
        </div>
        <Graph model={m} p={p} probe={probe} counts={hist} move={v=>position(clamp(v,0,24))} flow={flow}/>
        <div className="wdTime"><button onClick={()=>{if(u>=1)time(0);run(!play)}} aria-label={play?'Pause evolution':'Play evolution'}>{play?<Pause/>:<Play/>}</button>
          <input type="range" aria-label="Elapsed time in femtoseconds" min={0} max={limit} step="any" value={t} onChange={e=>{hold();time(+e.target.value/limit)}}/>
          <output>{t.toFixed(2)} / {limit.toFixed(2)} fs</output>
        </div>
        <div className="wdKnobs">
          {mode==='packet'?<>
            {slide('Initial spread','sigma',.9,3,.1,'nm')}
            {slide('Strip width','region',.5,12,.5,'nm')}
            <label className="wdSelect">Bin width<select value={p.bin} onChange={e=>edit({bin:+e.target.value})}>{[.5,1,3].map(v=><option key={v} value={v}>{v} nm</option>)}</select></label>
            <label className="wdSelect">Trials<select value={p.shots} onChange={e=>edit({shots:+e.target.value})}>{[64,384,2048,8192].map(n=><option key={n}>{n}</option>)}</select></label>
          </>:mode==='pair'?<>
            {slide('Relative phase','phase',0,360,5,'°',0)}
            <Slider label="Right path weight" value={p.rightWeight*100} min={0} max={100} step={1} digits={0} unit="%" change={v=>edit({rightWeight:v/100})}/>
            {slide('Cycles per 24 nm','cycles',2,6,1,'',0)}
          </>:<>
            {slide('Incoming energy','energy',.08,.6,.01,'eV',2)}
            {slide('Barrier height','height',0,.6,.01,'eV',2)}
            {slide('Barrier width','width',.5,5,.1,'nm')}
          </>}
        </div>
      </div>
      <div className="wdSide">
        <Slider label="Probe position" value={probe} min={mode==='packet'?p.region/2:0} max={mode==='packet'?24-p.region/2:24} step={.05} unit="nm" digits={2} change={position}/>
        <Probe m={m} p={p} x={probe} hist={hist}/>
        <button className="wdDerive" onClick={()=>explain(!math)} aria-expanded={math}>Trace the equations <ChevronDown size={15}/></button>
      </div>
    </div>
    {math&&<MathWalk m={m} p={p} t={t} x={probe}/>}
    <Compare key={mode+key} mode={mode} choose={(next,v)=>{hold();apply(next);position(12);time(v)}}/>
    <p className="wdFine">Time in femtoseconds (fs) · 1 fs = 10⁻¹⁵ s. {mode==='barrier'?'One cycle rotates the phase of a steady beam. Energy in electronvolts (eV).':mode==='pair'?'Changing the number of cycles rescales time to keep the meeting halfway through playback.':'Every frame is a separate ensemble. The lower graph reports instantaneous probability flow when Flow is selected.'}</p>
  </div>
}
