// Lab values are illustrative long-channel parameters. They are deliberately
// separated from the ideal switch solver and aren't a foundry model.
export function estimate(b,extracted){
  const p=b.parts.find(t=>t.type==='PMOS'),n=b.parts.find(t=>t.type==='NMOS')
  const wp=p?.widthUm??2.05,wn=n?.widthUm??1.55
  const load=b.load??8
  const metal=extracted.segments.filter(s=>extracted.find(s.net)===extracted.find('out'))
  const cap=metal.reduce((a,t)=>a+.03453*(t.x2-t.x1)*(t.z2-t.z1)/(t.layer===1?.77:1.48),0)
  const r=metal.reduce((a,t)=>a+.0168*Math.hypot(t.a[0]-t.b[0],t.a[1]-t.b[1])/(t.width*(t.layer===1?.18:.21)),0)
  const c=load+cap+(.35*(wp+wn))
  const rise=.69*(6/wp+r*.001)*c
  const fall=.69*(3/wn+r*.001)*c
  return {wp,wn,load,cap,c,r,rise,fall}
}
export const processLabs=[
  ['Via','An open via','Repair a floating output by reconnecting a broken vertical interconnect.',
  'Source and drain implants sit in silicon. A contact plug connects exposed silicide or a gate landing to the first wiring level, M1. A via links one metal level to the next through insulating dielectric. These are different cuts in the process.\n\nUse the layers icon to separate the stack. The PMOS drain landing is disconnected. Turn IN low. The open pull-up leaves OUT floating even though its transistor conducts. Switch to Via, click the PMOS D terminal and retest both polarities.\n\nReal layouts use enclosures around cuts to tolerate mask misalignment. Parallel cuts also reduce current density and improve reliability.',
  'Select Via and click D on the upper transistor. The vertical M1–M2 link will be restored.'],
  ['Short','Metal isolation','Find a same-layer short and separate the input from the output.',
  'Metal rectangles on the same plane form a single conductor wherever they touch. A vertical overlap in plan view can be harmless when dielectric separates the conductors. Check the layer first.\n\nThe extra M2 bridge connects input and output. When the inverter drives the opposite value, the two drivers fight. The switch solver marks this conflict X. Use Erase on the bridge, keeping the two fan-outs intact.\n\nLook at the cross-section. The n+ tap connects the n-well to VDD. The p+ tap connects the substrate to ground. This keeps the body junctions reverse-biased under normal operation. Guard rings and adequate tap density help prevent latch-up in bulk CMOS.',
  'Erase the short horizontal silver segment between the gates and drains on M2. Do not erase a contact.'],
  ['Sizing','Balance an inverter','Tune channel widths to bring the estimated rise and fall delays within 5%.',
  'A gate voltage creates or removes an inversion channel below the oxide. In a long-channel model, conductance rises approximately with channel width W divided by gate length L. Holes are less mobile than electrons. This exercise assumes PMOS has twice the on-resistance of an equal-width NMOS.\n\nOpen Device sizing below the board. Use a PMOS twice as wide as the NMOS. Compare 0.69 × R × C for each edge. The lab uses 6 and 3 kΩ·µm divided by W, a lumped output load and an area-based estimate for junction and wire capacitance. A wider gate also increases the load on its driver.\n\nActual delay depends on threshold voltage, input slew, channel length, voltage and temperature. These values are educational estimates.',
  'Try PMOS W = 2.4 µm and NMOS W = 1.2 µm. Width runs along the gate stripe.'],
  ['Route','A shorter net','Restore the output using less than 19 µm of total drawn routes.',
  'Interconnects add series resistance and capacitance. For a uniform conductor R = ρL/(width × thickness). The plate approximation C = εA/d misses sidewall coupling, fringing and nearby conductors. Select a trace to inspect its estimated resistance and capacitance.\n\nUse M1 to link the drains vertically. Connect OUT to one drain with an M2 bend at the centre of the die. A layer transition adds a via automatically. Select another layer before the next route.\n\nLengths count each drawn path separately, including any repeated stretches. Share a single branch by joining like terminals first. The estimates use µm and bulk copper resistivity at room temperature.',
  'Erase the output detour. Connect the two D pins using M1. Wire OUT to the PMOS drain using M2. Join the two gates directly and use one input branch if you still exceed the budget.'],
]
export function labBoard(id,base,solved){
  if(id==='Sizing')return {...base,parts:base.parts.map((t,i)=>({...t,widthUm:(solved?[2.4,1.2]:[1.8,1.6])[i]}))}
  if(id==='Via'&&!solved)base.wires[4][2].omit=['p1.D']
  if(id==='Short'&&!solved)base.wires.push(['in','out',{layer:2}])
  if(id==='Route'){
    const [a,b,g1,g2,d1,d2]=base.wires
    // Power connections are 3.41 µm. Bound a shared input and output tree.
    base.wires=solved?[a,b,g1,['p1.G','n1.G',{layer:1}],['out','p1.D',{layer:2}],['p1.D','n1.D',{layer:1}]]:
      [a,b,g1,['p1.G','n1.G',{layer:1}],['out','p1.D',{layer:2,bends:[[4.8,0],[4.8,-3.18],[1.375,-3.18]]}],['p1.D','n1.D',{layer:1}]]
  }
  return base
}
export function physicalGoals(l,b,c,working){
  const m=estimate(b,c)
  const ok=working&&c.issues.length===0
  switch(l.id){
    case 'Sizing':return [['Restore both logic levels',ok],['Widen the PMOS channel',m.wp>m.wn],['Match delays within 5%',Math.abs(m.rise/m.fall-1)<=.05]]
    case 'Via':return [['Connect the input pair',c.find('in')===c.find('p1.G')&&c.find('in')===c.find('n1.G')],['Restore the M1–M2 via',c.find('p1.D')===c.find('out')&&!c.issues.length],['Drive OUT for both inputs',ok]]
    case 'Short':return [['Isolate IN from OUT',c.find('in')!==c.find('out')],['Restore both logic levels',ok]]
    case 'Route':return [['Drive OUT for both inputs',ok],['Keep all vias connected',!c.issues.length],['Reduce total length below 19 µm',c.length<19]]
    default:return []
  }
}
