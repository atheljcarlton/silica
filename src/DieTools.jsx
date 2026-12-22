import React from 'react'
import { RotateCw } from 'lucide-react'
import {pipeline,flattenArchitecture} from './architecture'
function download(name,obj){
  const url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}))
  const a=document.createElement('a')
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)
}
export function DieTools({fd,studio,notify}){
  const {activeFloorplan:fp,design,configure,editing,setEditing,layers,setLayers,lane,setLane,storage,selectedBlockId,setSelectedBlockId,rotateSelectedBlock}=fd
  const bus=fp.nets.find(n=>n.id===lane?.netId)
  const pins=bus?fp.terminals.filter(t=>t.netId===bus.id&&t.bit===lane.bit):[]
  const activeBlockId=fp.placed.some(b=>b.id===selectedBlockId)?selectedBlockId:(fp.placed[0]?.id||'')
  return <div className="dieEdit">
    {studio&&<>
      <div>
        <button className={!design?'on':''} onClick={()=>configure(null,storage)}>Hack</button>
        <button className={design===pipeline?'on':''} onClick={()=>configure(pipeline,'6T')}>RV32 layout</button>
        <label className="uploadProg" title="Import architecture JSON"><input hidden type="file" accept=".json" onChange={async e=>{
          const f=e.target.files[0];if(!f)return
          try{const d=JSON.parse(await f.text());flattenArchitecture(d,storage);configure(d,storage)}catch(error){notify(error.message)}
          e.target.value=''
        }}/>Import</label>
        <button onClick={()=>download('architecture.json',design||pipeline)}>{design?'Save JSON':'Example JSON'}</button>
      </div>
      <div><button className={editing?'on':''} onClick={()=>setEditing(!editing)}>{editing?'Finish moving':'Move blocks'}</button>
        <select aria-label="Storage cell" value={storage} onChange={e=>configure(design,e.target.value)}><option value="register">68T register</option><option value="6T">6T SRAM</option></select>
      </div>
      {editing&&<div className="rotateRow">
        <select aria-label="Block to rotate" value={activeBlockId} onChange={e=>setSelectedBlockId(e.target.value)}>
          {fp.placed.map(b=><option key={b.id} value={b.id}>{b.id}{b.rotated?' (90°)':''}</option>)}
        </select>
        <button title="Rotate selected block 90 degrees" onClick={()=>{
          const ok=rotateSelectedBlock(activeBlockId)
          if(!ok)notify('Clear space around '+activeBlockId+' before rotating 90°.')
        }}><RotateCw size={13}/> Rotate 90°</button>
      </div>}
      {editing&&<small>Drag a block on the die or rotate 90° above. Overlapping moves stop at the last valid position. Choose a preset to restore its placement.</small>}
      {storage==='6T'&&<small>Ideal bitline drivers and sense amplifiers. Counts exclude their peripheral circuits.</small>}
    </>}
    <div>
      <select aria-label="Routing layers" value={layers} onChange={e=>setLayers(e.target.value)}>
        <option value="all">All layers</option><option value="global">Global buses</option><option value="devices">Devices</option>
      </select>
      <select aria-label="Trace a bus" value={bus?.id||''} onChange={e=>{setLane(e.target.value?{netId:e.target.value,bit:0}:null);setLayers('all')}}>
        <option value="">Trace a bus</option>
        {fp.nets.map(n=><option key={n.id} value={n.id}>{n.id}</option>)}
      </select>
      {bus&&<select aria-label="Trace bit" value={lane.bit} onChange={e=>setLane({...lane,bit:+e.target.value})}>
        {Array.from({length:bus.width},(_,i)=><option key={i} value={i}>b{i}</option>)}
      </select>}
    </div>
    {bus&&<><div>{pins.map(p=><button key={p.end} onClick={()=>fd.focusBounds({x0:p.x-2,x1:p.x+2,z0:p.z-2,z1:p.z+2})}>{p.block}.{p.pin}[{p.bit}]</button>)}</div>
      <small>{fp.routes.filter(r=>r.netId===bus.id&&r.bit===lane.bit).length} global segments · Click either endpoint to follow the pad.</small></>}
    {studio&&<button onClick={()=>download('routing.json',{storage,blocks:fp.placed,nets:fp.nets,terminals:fp.terminals,routes:fp.routes,vias:fp.vias,metrics:fp.metrics})}>Export placement & global traces</button>}
  </div>
}
