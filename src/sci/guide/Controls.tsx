import React from 'react'
import {Minus,Plus} from 'lucide-react'
import type {VisualProps} from './Plot'
export function Controls({id,q:{x,y,site},stage,set,data}:VisualProps){
  function slider(label:string,key:'x'|'y',min:number,max:number,step:number,unit:string,display?:string){
    const v=key==='x'?x:y
    const update=(next:number)=>set({[key]:Math.max(min,Math.min(max,+next.toFixed(4)))})
    return <div className="gControl">
      <label htmlFor="measurement">{label}</label>
      <button onClick={()=>update(v-step)} disabled={v<=min} aria-label={'Decrease '+label}><Minus/></button>
      <input id="measurement" type="range" min={min} max={max} step={step} value={v} onChange={e=>update(+e.target.value)} style={{'--pos':100*(v-min)/(max-min)+'%'} as React.CSSProperties}/>
      <button onClick={()=>update(v+step)} disabled={v>=max} aria-label={'Increase '+label}><Plus/></button>
      <output>{display??v+' '+unit}</output>
    </div>
  }
  function action(label:string,patch:Partial<{x:number,y:number}>,chosen=false){
    return <button key={label} className={'gAction'+(chosen?' chosen':'')} onClick={()=>set(patch)}>{label}</button>
  }
  switch(id){
    case 'detect':return stage===0?slider('Window center','x',1.5,22.5,.1,'nm'):action('Extend to 2,048 electrons',{y:1},!!y)
    case 'count':return !stage?action('Group into 3 nm bins',{x:3},x===3):action('Split into 1 nm bins',{x:1},x===1)
    case 'area':return !stage?action('Show predicted density',{y:1},!!y):slider('Window width','x',1,12,.5,'nm')
    case 'amplitude':return !stage?slider('Arrow length','x',0,1,.05,''):slider('Phase angle','y',0,180,5,'°')
    case 'outer':return !stage?action('Change to phosphorus',{x:15},x===15):action('Change to boron',{x:5},x===5)
    case 'balance':return !stage?slider('Probe position','x',.01,.39,.02,'µm'):action('Show drift current',{y:1},!!y)
    case 'phase':return slider('Phase difference','x',0,180,5,'°')
    case 'wave':return !stage?slider('Cycles in the wire','x',2,6,1,'',24/x+' nm'):action('Show both components and density',{y:1},!!y)
    case 'barrier':return !stage?slider('Barrier height','x',.25,.6,.05,'eV'):slider('Barrier width','y',1,4,.25,'nm')
    case 'bond':case 'split':return !stage?slider('Separation','x',2,5,.1,'Å'):action(id==='bond'?'Reverse one phase':'Select higher energy',{y:1},!!y)
    case 'bands':return !stage?slider('Coupling','x',0,100,10,'%'):action('Fill with eight electrons',{y:1},!!y)
    case 'states':return !stage?action('Group into 0.20 eV bins',{x:.2},x===.2):action('Use 0.10 eV bins',{x:.1},x===.1)
    case 'spectrum':return <>{[16,17,18].map(n=>action('State '+n,{x:n},x===n))}</>
    case 'swap':return !stage?<><label>Site <select aria-label="Replacement site" value={site} onChange={e=>set({site:+e.target.value,x:0})}>{Array.from({length:8},(_,i)=><option key={i} value={i}>{i+1}</option>)}</select></label>{action('Substitute phosphorus',{x:1},x===1)}</>:action('Substitute boron',{x:2},x===2)
    case 'hole':return !stage?action('Remove one electron',{x:1},!!x):slider('Elapsed time','y',0,4,.02,'fs')
    case 'heat':return slider('Temperature','x',40,700,20,'K')
    case 'volts':return !stage?slider('Right voltage','x',0,1,.1,'V'):action('Show electron energy',{y:1},!!y)
    case 'resist':return !stage||y?<>{slider('Wire length','x',0,7,1,'',data.lengthsNm[x].toFixed(2)+' nm')}</>:action('Add scattering probes',{y:1})
    case 'junction':return !stage?slider('Probe position','x',-1.2,1.2,.02,'µm'):action('Reveal net charge',{y:1},!!y)
    case 'bias':return slider('p contact','x',-.45,.45,.05,'V')
    case 'gate':return slider('Gate voltage','x',0,1,.1,'V')
    case 'channel':return slider('Gate voltage','x',0,1,.1,'V')
    case 'logic':return stage&&!y?action('Reveal transfer curve',{y:1}):slider('Input voltage','x',0,1.8,.02,'V')
  }
}
