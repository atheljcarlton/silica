import React,{useState} from 'react'
import {X} from 'lucide-react'

// Each lesson offers one term, at its first use in the question.
const vocabulary:Record<string,[string,string]>={
  detect:['negative electric charge','Charge tells us how an object responds to electric forces. Two negative charges repel each other. A positive and a negative charge attract.'],
  count:['horizontal position','Distance from the left edge. A landing at 7 nm goes in the 6–9 nm column, whatever its height on the detector.'],
  area:['probability','The fraction of many identical trials expected to give a particular result. A probability of 0.25 means about 25 hits in every 100 trials.'],
  amplitude:['amplitude','This arrow is a way to calculate a chance. A length of 0.3 gives 0.3 × 0.3 = 0.09, or 9%. Its angle will matter when we combine paths.'],
  phase:['two paths','A splitter sends part of the wave down each path. A second splitter recombines them. Each trial still ends with one hit at A or B.'],
  wave:['electronvolts','A unit of energy. An electron gains one electronvolt of kinetic energy when it accelerates freely through a rise of one volt.'],
  barrier:['potential energy','Energy associated with position. With the total energy fixed, a higher potential leaves less energy for motion.'],
  bond:['orbital','A wave pattern for an electron near one or more atoms. Its squared size at each point gives a probability per volume.'],
  split:['allowed energy','An energy a stationary wave can have while satisfying the conditions around the atoms. Different patterns can have different energies.'],
  bands:['repeating crystal','Imagine copying the same small group of atoms in all three directions. That repeated unit is called a cell. Silicon’s smallest repeating cell has two atoms.'],
  states:['allowed states','A state is one allowed wave pattern. Several different patterns can have the same energy. Count each one separately.'],
  outer:['nucleus','The compact center of an atom. It contains positive protons and usually neutral neutrons. Electrons occupy states around it.'],
  swap:['outer electrons','Also called valence electrons. These are the electrons we count explicitly in this calculation. The effect of the tightly bound core is included in the atomic potential.'],
  spectrum:['selected state','One allowed wave pattern from a calculation of many interacting electrons. Here we display the squared size of one effective orbital.'],
  hole:['filled lower bands','Every state in this group holds both allowed spin orientations. This filled group is the reference for counting what is missing.'],
  heat:['conduction band','The first group of extended states above the gap in pure silicon. Electrons here can respond to an applied electric field.'],
  volts:['Voltage','Energy change per charge between two points. A volt is one joule per coulomb. A coulomb is a unit of charge.'],
  resist:['Current','The rate at which net charge passes through a cross-section. One ampere means one coulomb of charge per second.'],
  junction:['Mobile carriers','Electrons and holes that can respond to an electric field. The ionized dopant atoms stay fixed in the lattice.'],
  balance:['field','Force per unit positive charge. A negatively charged electron feels a force opposite to the field.'],
  bias:['p contact voltage','The p contact touches the hole-rich side. Its voltage relative to the n contact is the external bias. Positive bias here is called forward bias.'],
  gate:['insulating oxide','A thin layer of silicon dioxide. Bound charges can shift slightly in response to a field while mobile charges cannot pass freely through it.'],
  channel:['source and drain','The source supplies electrons to a channel. The drain collects them. The third terminal, the gate, controls how conductive the channel is.'],
  logic:['complementary','One device favors a high input and the other favors a low input. In an n-channel device electrons conduct. In a p-channel device holes conduct.']
}
export function Introduction({id,text}:{id:string,text:string}){
  const [visible,show]=useState(false)
  const [term,meaning]=vocabulary[id]
  const i=text.toLowerCase().indexOf(term.toLowerCase())
  if(i<0)return <p>{text}</p>
  return <><p>{text.slice(0,i)}<button className="gTerm" title={'Define '+term} aria-expanded={visible} onClick={()=>show(!visible)}>{text.slice(i,i+term.length)}</button>{text.slice(i+term.length)}</p>
    {visible&&<div className="gDefinition"><span>{meaning}</span><button aria-label="Close definition" onClick={()=>show(false)}><X/></button></div>}</>
}
