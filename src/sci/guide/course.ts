import type {MysteryLabTarget} from '../physics/mysteries'

export const units = ['Measuring an electron','Waves & energy','Atoms & bands','Making carriers','Electric current','Building a switch']
export type Lesson = {
  id:string, unit:number, depends:string[], lab:MysteryLabTarget, name:string, title:string,
  intro:string, steps:[string,string], clues:[string,string], question:string,
  choices:[string,string], answer:number, insight:string, method:string
}
const lessons:Lesson[]=[]
function add(id:string,unit:number,needs:string,lab:MysteryLabTarget,name:string,title:string,intro:string,
  steps:Lesson['steps'],clues:Lesson['clues'],question:string,choices:Lesson['choices'],answer:number,insight:string,method:string){
  lessons.push({id,unit,depends:needs.split(' ').filter(Boolean),lab,name,title,intro,steps,clues,question,choices,answer,insight,method})
}
add('detect',0,'','sandbox2d','Single detections','Where will an electron land?',
  'An electron carries a tiny negative electric charge. Send one at a time toward a screen that records where it lands.',
  ['Drag the window across the screen. Find a 3 nm strip that catches at least 40% of the hits.','Keep the window there and add more detections for a total of 2,048. Does the pattern sharpen?'],
  ['Read the ruler from left to right. A nanometer (nm) is a billionth of a meter. The shaded strip counts hits at every height.','Compare the fraction inside the strip before and after. Individual landings vary even with the same preparation.'],
  'What can you predict for the next electron?',['Its exact landing point','Which region is more likely'],1,
  'A single detection gives a position. Many trials reveal the probability of landing in a region.',
  'Simulated position measurements of identical, independent states. A seeded sampler draws a two-dimensional Gaussian on a 24 × 14 nm detector, centered at (12, 7) nm with standard deviations 2.4 and 1.7 nm. The probabilities are conditioned on detection within the screen.')
add('count',0,'detect','sandbox2d','From dots to bars','How do dots become a graph?',
  'Keep the same 2,048 landings. Ignore their height on the screen and sort them by horizontal position.',
  ['Group the dots into columns, each 3 nm wide. The dots in each column become one bar.','Split each column into three narrower bins. Look at what happens to the tallest bar.'],
  ['Across still means position. Up now counts hits. Read the top of a bar against the numbers on the left.','A bin is a range of positions. Narrower bins catch fewer hits each, even when the total stays the same.'],
  'Do shorter bars mean electrons disappeared?',['No, the same hits fill more bins','Yes, there are fewer detections'],0,
  'Each detection goes into exactly one bin. Add the bar heights to recover all 2,048 detections.',
  'The histogram reuses the exact detection coordinates. Every bin includes its left edge and excludes its right edge.')
add('area',0,'count','sandbox2d','Reading probability','What does the area mean?',
  'Divide each count by the trial total and the bin width. The height now means probability per nanometer.',
  ['Reveal the smooth prediction over the measured bars. Find where the bars follow the curve most closely.','Widen the shaded region to 6 nm or more. Watch the probability inside it.'],
  ['A height of 0.10 per nm gives about 10% in a narrow 1 nm bin. The curve predicts the distribution of many trials.','Multiply height by a tiny width, then add those pieces. The entire area under the curve is 100%.'],
  'If a window doubles in width, must its probability double?',['Yes, more width always doubles it','Only if the average height stays the same'],1,
  'The shaded area gives the probability. Extending the window into a low tail adds very little.',
  'The curve is the normalized horizontal marginal of the detector distribution. Integration uses the Gaussian error function, normalized to the finite detector. Histogram area is exactly one.')
add('amplitude',1,'area','sandbox2d','Reading amplitudes','Why use an arrow for probability?',
  'Imagine a detector with two possible outputs, A and B. A quantum state assigns an arrow, called an amplitude, to each output.',
  ['Set the length of A’s arrow to 0.5. Look at the square with sides of that length.','Turn the arrow through half a circle, to 180°. Compare the square with your first reading.'],
  ['The chance of A is the area of that square. Multiply length by length. Whatever remains is the chance of B.','The angle of the arrow is called its phase. Rotation changes the phase but keeps the length fixed.'],
  'What is the chance of A for an arrow of length 0.5 pointing left?',['25%, just as when it points right','−25%, because it points left'],0,
  'A probability cannot be negative. The arrow can turn while its square stays the same. The angle matters when two contributions reach the same output.',
  'Two orthogonal detector outcomes. We prepare an amplitude r exp(iθ) for A and √(1−r²) for B. The square visualizes the Born rule P(A) = r². The arrow represents a complex number, not a path in space.')
add('phase',1,'amplitude','sandbox2d','Adding waves','Can two paths cancel?',
  'Split one electron wave along two paths and recombine them. Two arrows now contribute to the same detector. Add them before you square.',
  ['Move the second wave by half a cycle (180°). Compare the two arrows and their sum.','Bring the waves back into step at 0°. Watch the chance of a hit at detector A.'],
  ['An arrow tracks a wave’s phase, or place in its cycle. Add arrows tip to tail. Opposite arrows sum to zero.','Equal directions add. Square the length of the sum to get the chance at A. The rest goes to B.'],
  'Where did the probability go when A went dark?',['It moved to output B','It vanished in the paths'],0,
  'Combine amplitudes before squaring. Their relative phase redistributes probability between the two outputs.',
  'Ideal lossless two-path interferometer with balanced splitters. Output amplitudes are (1 ± exp(iθ))/2. Both paths remain coherent and indistinguishable.')
add('wave',1,'phase','sandbox2d','Wavelength & energy','What does a shorter wave change?',
  'Along a wire the wave can repeat. The distance between two crests is its wavelength. Energy here is measured in electronvolts (eV).',
  ['Shorten the wavelength to 4 nm. Count how many repeats fit along the wire.','Reveal the probability density. Does it dip where the blue curve crosses zero?'],
  ['The blue line is one component of a rotating amplitude. Higher kinetic energy gives a shorter wavelength in this free-electron model.','The other component peaks where the first crosses zero. Add their squares to find the density.'],
  'What varies along this traveling wave?',['The chance per nanometer','The phase of the amplitude'],1,
  'The phase rotates while the amplitude’s length stays fixed. A uniform density can still carry a probability current.',
  'One right-going plane wave in a periodic 24 nm wire. An integer number of cycles fits around it. Effective mass 0.19 m₀, E = ℏ²k²/(2m*), k = 2π/λ. Only phase varies with position. Density and components use separate scales.')
add('barrier',1,'wave','sandbox2d','Tunneling','Can an electron cross a barrier?',
  'Raise the electron’s potential energy in a short region. A classical particle with less kinetic energy would turn back.',
  ['Raise the barrier to 0.40 eV or more. The incoming electron has 0.20 eV of kinetic energy.','Make the barrier at least 3 nm wide. Compare transmission with your first measurement.'],
  ['Horizontal position follows the wire. The gold step shows the energy cost. The output bars give fractions of incoming flow.','Inside the barrier the wave decays over distance. A wider barrier leaves less amplitude on the far side.'],
  'For a finite barrier above the incoming energy, is transmission exactly zero?',['Yes, crossing requires extra energy','No, a small wave reaches the far side'],1,
  'Tunneling conserves energy. The transmitted wave leaves with the same kinetic energy it had on entry.',
  'Stationary one-dimensional scattering from a rectangular barrier with equal effective mass 0.19 m₀ throughout. Plane-wave matching gives T = [1 + V²sinh²(κd)/(4E(V−E))]⁻¹ for V > E. The readout is a flux ratio, not an arrival time.')
add('bond',2,'phase wave','bands','Atomic orbitals','What holds a pair together?',
  'An orbital describes an electron wave near an atom. The bright parts of this slice show where its probability density is large.',
  ['Bring the two centers within 2.5 Å. Look at the density between them. One ångström is 0.1 nm.','Reverse the phase on one side. Find the dark line at the midpoint.'],
  ['A slice cuts through a three-dimensional orbital. Brightness shows density on that plane, with the same scale for both states.','Opposite signs cancel between the centers. A line of zero density on this slice is part of a nodal plane.'],
  'Which state has density between the centers at the midpoint?',['The opposite-phase state','The same-phase state'],1,
  'With the same phase, the amplitudes add between the centers. In this model the shared, bonding state has lower energy.',
  'Illustrative two-orbital model with normalized 1s-like trial functions of radius 1 Å. The coupling scales with overlap, anchored to the silicon s–s hopping. This is a teaching model, not an ab initio molecule. The displayed slice shows |ψ|².')
add('split',2,'bond','bands','Allowed energies','How does one energy split in two?',
  'Start with two identical atomic orbitals far apart. Each horizontal mark is an allowed energy. Higher marks cost more energy.',
  ['Move the centers to 3 Å or closer. Watch the energy marks separate.','Select the higher energy. Use the slice to identify its wave pattern.'],
  ['Follow one mark vertically against the eV ruler. Zero is the energy assigned to either isolated orbital.','The upper mark belongs to the state with a node. The lower one belongs to the shared state.'],
  'What happens to the splitting if you separate the atoms again?',['It shrinks as overlap decreases','It grows with distance'],0,
  'Coupling changes the allowed energies. Many coupled orbitals in a repeating crystal produce many nearby levels.',
  'The same two trial orbitals as before. With overlap S, hopping V and zero on-site energy, the generalized eigenvalues are V/(1+S) and −V/(1−S). This is an electronic level splitting, not a total binding energy.')
add('bands',2,'split','bands','Crystal bands','Why is there a gap in silicon?',
  'In a repeating crystal, a wave can change phase from cell to cell. Each column samples a different wave pattern. Height still means energy.',
  ['Turn the coupling up to 100%. Follow the flat atomic energies as they spread into bands.','Reveal the filling. Find the highest filled state and the lowest empty one.'],
  ['Left to right follows a path of wave patterns, not a trip across the crystal. Each line tracks an allowed energy as the pattern changes.','Each spatial state fits two opposite spins. Eight valence electrons per primitive cell fill four bands. Look for the empty interval between bands four and five.'],
  'What makes the gap indirect?',['It is too small to see','The two band edges belong to different wave patterns'],1,
  'Coupling splits the available energies. Silicon’s electron count fills the lower group. The next allowed band starts higher, at a different wave pattern.',
  'Spin-degenerate nearest-neighbor sp³d⁵s* silicon tight binding, Boykin parameters. A multiplier scales hopping, not physical strain. The 81 sampled wave vectors follow L → Γ → X. The reported gap is an estimate along this path without spin–orbit coupling.')
add('states',2,'bands count','bands','Counting states','How many states fit in an energy range?',
  'Keep the energy ruler vertical. Instead of counting hits by position, count allowed states in equal energy bins.',
  ['Group the sampled energies into bins. Find the gap in the count.','Halve the bin width to 0.10 eV. Does the empty interval survive?'],
  ['A long bar means many states in that energy interval. The horizontal scale is now a count.','Within the energy gap there are no allowed states, even before you ask which ones have electrons.'],
  'Does a long bar guarantee many electrons there?',['No, those states may be empty','Yes, it counts electrons'],0,
  'A density of states counts available states per energy. Occupation tells you how many of them are filled.',
  'Histogram of the lowest eight spatial bands along the same L → Γ → X path. Counts keep one entry per band per sample. A quantitative bulk density of states would require a three-dimensional wave-vector mesh and spin weights.')
add('outer',3,'states','crystal','Counting electrons','Which electrons can form bonds?',
  'A silicon atom has a positive nucleus and negative electrons. In a neutral atom, every proton in the nucleus is balanced by one electron.',
  ['Count the outer electrons in silicon. Now change the nucleus to phosphorus and keep the atom neutral.','Change it to boron. Look for the smaller core. How many outer electrons remain?'],
  ['In silicon and phosphorus, the ten most tightly bound electrons form a core. The remaining outer electrons can participate in bonds. They are called valence electrons.','The box counts describe free atoms. In a crystal those outer orbitals combine into the bands you just explored.'],
  'How many outer electrons come from eight neutral silicon atoms?',['80, from the inner shells','32, four from each atom'],1,
  'Phosphorus brings five outer electrons and boron three. Replacing one silicon changes the total in a predictable way. The next step is to find where that charge goes.',
  'Neutral ground-state electron configurations of B, Si and P. Boron has a two-electron inner core, silicon and phosphorus have ten. Tokens are an accounting diagram. Their positions have no spatial meaning.')
add('swap',3,'outer','crystal','Atomic substitution','Where does the extra electron go?',
  'Each silicon atom contributes four outer electrons. Pick a site in the repeating eight-atom cell, then change its element.',
  ['Choose a silicon site and replace it with phosphorus. Compare the total count with pure silicon.','Use boron at the same site. Look for both gains and losses around the replacement.'],
  ['The gold ring marks your site. Mint surfaces enclose regions where electron density increased relative to pure silicon. Rose shows a decrease.','Subtract the original density at every point. Adding up the differences throughout the cell gives the net electron change.'],
  'Boron contributes three outer electrons. What changes for the whole neutral cell?',['One fewer electron and one less positive charge','Only the electron count changes'],0,
  'Nuclear and electron counts change together. The neutral cell stays neutral even though electron density moves throughout it.',
  'Cached PySCF periodic density functional theory (DFT). Self-consistent LDA, GTH-PADE cores, minimal SZV basis, Γ only. One relaxed radial neighbor mode. Substitutions use exact crystal symmetries. The surface includes structural relaxation. This concentrated array cannot predict isolated binding energies. Si₈ Γ spacing changes from 2.78 to 0.51 eV with a larger basis.')
add('spectrum',3,'swap','crystal','States & occupation','Does a visible state contain an electron?',
  'Return to phosphorus. The lower graph counts available places for electrons. The shape above shows one selected state in the crystal.',
  ['Select state 17, at the gold line. Read its occupation and inspect the shape around phosphorus.','Select state 18, the next higher energy. Does the shape disappear when the occupation falls to zero?'],
  ['One spatial state holds up to two electrons of opposite spin. The gold line marks the chemical potential, where this calculation gives one electron per state on average.','The surface encloses regions of high probability for an electron in that state. Multiply its density by the occupation to get its contribution to the electron density.'],
  'What does an empty state contribute to the occupied density?',['Nothing, its occupation is zero','Its whole visible shape'],0,
  'Energy tells us which states are possible. Occupation weights their contribution to the crystal’s density. Even an empty state has a wavefunction.',
  'The same eight-atom periodic PySCF Si₇P cell, with spin-averaged occupations. Energy is relative to this cell’s chemical potential. Gaussian broadening of 0.09 eV makes discrete levels visible. Peaks can include degenerate states whose individual shapes depend on basis choice. The plotted probability surface is normalized per state. This finite cell cannot isolate a dilute donor level.')
add('hole',3,'spectrum','bloch','Missing electrons','How can a missing electron move?',
  'Begin with the filled lower bands of pure silicon. Remove one electron in a state concentrated near the marked site.',
  ['Remove one electron. Compare the original population with what remains at the marked site.','Advance time past 0.5 fs. Track how the missing occupation spreads. One femtosecond is a millionth of a billionth of a second.'],
  ['The sphere size shows how much electron occupation is missing at each site. The deficit adds up to one.','Other electrons redistribute. A deficit in negative charge acts like an equal positive charge.'],
  'What is the effective charge of one hole?',['−e, like the missing electron','+e, relative to the filled band'],1,
  'A hole is a deficit measured against a filled band. The distribution moves under the electron Hamiltonian while the total deficit stays one.',
  'One spin state projected into the 16 occupied silicon orbitals evolves coherently under the fixed PySCF Kohn–Sham Hamiltonian. The plotted Löwdin site weights are the diagonal of the missing occupation operator. This prepared vacancy is distinct from equilibrium boron substitution. No scattering or relaxation.')
add('heat',3,'hole','crystal','Thermal activation','Why does cold silicon conduct poorly?',
  'Now spread the phosphorus atoms far apart. Each can bind its extra electron weakly. An ionized donor has released an electron to the conduction band.',
  ['Warm the sample from 40 K to room temperature (300 K). How many donors are ionized?','Heat it above 650 K. Compare mobile electrons and holes with the total donor count.'],
  ['Kelvin measures temperature from absolute zero. The filled fraction of the bar shows how many donors have lost a bound electron.','Compare equal lengths on a common scale. Heat can also promote valence electrons across the gap, leaving holes behind.'],
  'Why can mobile electrons outnumber all donors?',['Heat also creates electron–hole pairs','A phosphorus atom donates indefinitely'],0,
  'Cold donors hold electrons. Warming releases them. At high temperatures, pairs from the host dominate. Conductivity also depends on mobility.',
  'Separate bulk neutrality calculation with 10¹⁵ donors/cm³. A 45 meV donor binding energy is an input. Boltzmann bands, Fermi donor occupation and temperature-dependent gap. Each slider setting is a new equilibrium, not an excitation trajectory.')
add('volts',4,'heat','negf','Voltage & field','Which way does an electron accelerate?',
  'Voltage measures energy difference per unit positive charge. A rise of one volt costs a unit positive charge one electronvolt.',
  ['Raise the right contact to +1 V. Read the potential from left to right.','Switch to the potential energy of an electron. Compare the slope with the voltage.'],
  ['The field points downhill in electric potential. A steeper drop means a stronger field.','An electron has negative charge. Multiplying the potential by that charge reverses the slope.'],
  'Which side attracts an electron released from rest here?',['The lower voltage on the left','The higher voltage on the right'],1,
  'The field points left. A negative charge feels a force to the right, toward lower electron potential energy.',
  'Two planar contacts 100 nm apart. Laplace’s equation for an empty, uniform region gives φ(x) = Vx/L, E = −dφ/dx and U = −eφ. This measures a force, not the current in a populated wire.')
add('resist',4,'volts barrier','negf','Current & resistance','Does a longer wire always resist more?',
  'Current is charge crossing a section per second. For a small voltage difference, resistance is that difference divided by the current.',
  ['Measure a longer wire, at least 8 nm. Keep scattering off. How much does the resistance change?','Add scattering probes. Compare wires of the same length, then try another length.'],
  ['Each point is one wire. Across is length. Up is resistance in thousands of ohms (kΩ). Even a clean wire has contact resistance.','The probes interrupt coherent motion and allow backscattering. At fixed voltage, more resistance means less current.'],
  'Which trace gains the most resistance per added nanometer?',['The wire with scattering','The clean wire'],0,
  'Contacts limit this short clean channel. Scattering adds resistance along the wire, giving the familiar length dependence.',
  'Single-mode linear response at the Fermi energy. Landauer transport with current-conserving Büttiker probes. Probe broadening 0.08 eV models scattering phenomenologically. Conductance uses spin degeneracy two. Lines connect simulated lengths.')
add('junction',4,'volts heat','pn','The p–n junction','Why does a junction empty out?',
  'Join hole-rich p-type silicon to electron-rich n-type silicon. Mobile carriers spread from crowded regions into less crowded ones.',
  ['Move the probe to the join at 0 µm. Compare mobile carrier counts there with the ends.','Reveal the net charge from mobile carriers and fixed dopant ions. Look on both sides of the join.'],
  ['One micrometer (µm) is 1,000 nm. Height counts mobile carriers per volume. Both curves fall near the join.','The remaining positive donors on the right and negative acceptors on the left create a field directed left.'],
  'What limits further spreading?',['The mobile charges all disappear','Exposed ions create an opposing field'],1,
  'Diffusion exposes fixed ions. Their field drives carriers against diffusion until the two currents balance. The resulting region is depleted of mobile carriers.',
  'Steady one-dimensional Poisson and electron/hole continuity equations at 300 K. Scharfetter–Gummel fluxes, ohmic contacts and 10¹⁶ cm⁻³ dopants. Both densities use a linear scale. No externally imposed depletion width.')
add('balance',4,'junction resist','pn','Drift & diffusion','How can a field produce zero net current?',
  'At the junction, a difference in concentration makes electrons spread out. This is diffusion. The field pushes them the other way, producing drift.',
  ['Move the probe to +0.19 µm, where electron concentration changes sharply. Read the diffusion current density.','Reveal drift at that same point. Add the signed readings and compare their sum with zero.'],
  ['Height above zero means current toward the right. Current density is charge flow per area. Electron motion is opposite to conventional current because electrons are negative.','A mark below zero means current toward the left. Both contributions are already present in the equilibrium state. We are revealing them separately.'],
  'If drift and diffusion are large and opposite here, what does the ammeter measure?',['Almost zero net current','The sum of their absolute sizes'],0,
  'At equilibrium each contribution cancels the other. Applying an external voltage changes the distributions and can break that balance.',
  'Electron current density on cell faces in A/cm². Diffusion uses qD Δn/Δx. Drift is the remainder of the conservative Scharfetter–Gummel flux. No term is disabled in the physical solve. The net is rounded to zero below 10⁻⁸ A/cm².')
add('bias',4,'balance','pn','Diode direction','Why does a diode favor one direction?',
  'Keep the junction. Change the p contact voltage relative to the n contact. The internal potential step resists the spread of majority carriers.',
  ['Set a reverse bias of −0.45 V. Measure the current and the potential step across the device.','Set +0.45 V. Compare the current magnitude at the same voltage in the opposite direction.'],
  ['Position runs left to right. The potential step is the difference between the two ends of this curve.','A smaller step lets more carriers cross. Current density is signed current per area, in amperes per square centimeter.'],
  'Which bias lowers the barrier for majority carriers?',['Positive on the p side','Negative on the p side'],0,
  'Forward bias reduces the barrier and increases carrier injection. Reverse bias raises the barrier and leaves only a small reverse current here.',
  'Each voltage solves the same steady junction equations with shifted contact conditions. The model includes Shockley–Read–Hall recombination and excludes high-field breakdown. The displayed voltage step spans the whole device.')
add('gate',5,'junction','transistor','An insulated gate','Can a gate attract charge through glass?',
  'Put a metal gate above hole-rich silicon. An insulating oxide blocks direct current through the gate but allows an electric field.',
  ['Raise the gate to +0.30 V. Watch holes near the oxide leave the surface.','Raise the gate to +1 V. Which mobile carrier now dominates the surface?'],
  ['Look down through the silicon. Rose indicates more holes than electrons. Darker areas have a smaller imbalance.','Mint shows regions with more electrons than holes. Compare the surface with the deep interior. This reversal is called inversion.'],
  'Does the gate supply electrons through the oxide?',['Yes, they cross the oxide','No, the field redistributes charge in silicon'],1,
  'A positive gate repels holes, depletes the surface and can draw enough electrons to invert it. The gate controls charge electrostatically.',
  'Two-dimensional Poisson–Scharfetter–Gummel model with a 6 nm equivalent SiO₂ gate boundary, flat-band reference, p-type body at 10¹⁶ cm⁻³ and a bottom contact. The oxide is represented by a capacitance. No gate leakage or quantum confinement.')
add('channel',5,'gate bias','transistor','A transistor channel','Can the gate connect two contacts?',
  'Add two electron-rich contacts, source and drain. Keep the drain 0.10 V above the source so a connected path can carry current.',
  ['Raise the gate to +1 V. Find the thin electron-rich path along the top of the silicon.','Lower the gate to 0 V. Compare the drain current with the previous reading.'],
  ['A bright continuous surface links source and drain. Current is computed across the device from carrier flux.','The two contacts remain electron-rich. Inspect the surface halfway between them to see where the connection weakens.'],
  'Which terminal controls the surface through an insulator?',['The gate','The drain'],0,
  'The gate controls the channel population. The drain bias drives current through it. Together, they make an electrically controlled switch.',
  'Steady 2D drift–diffusion with n-type contacts, p-type body, fixed mobilities, width 1.2 µm and 4 nm equivalent oxide. Classical Boltzmann statistics become approximate at high densities. The cross-section shows the calculated grid cells.')
add('logic',5,'channel','transistor','A digital inverter','How does a voltage become a bit?',
  'A complementary switch uses two transistors. A high input opens the n-channel path to ground. A low input opens the p-channel path to the supply.',
  ['Raise the input to 1.8 V. Which voltage appears at the shared output?','Reveal the transfer curve and move the input to 0.9 V. Look for the steepest change.'],
  ['Compare input and output against the same supply. The output settles where the currents through the two devices balance.','Every point pairs one input with its settled output. The steep region separates the two useful voltage ranges.'],
  'What output does a low input produce?',['Low, close to ground','High, close to the supply'],1,
  'The inverter reverses a bit. Near either end of the curve, small voltage errors give nearly the same output. Use these switches to build logic gates.',
  'Complementary compact transistor models fitted to coarse 2D drift–diffusion sweeps. A current-balance solve at each input produces the DC transfer characteristic. The computed voltages are illustrative, not a process-qualified timing model.')

export function orderLessons(entries:Lesson[]){
  const map=new Map(entries.map(x=>[x.id,x])),active=new Set<string>(),done=new Set<string>(),order:Lesson[]=[]
  if(map.size!==entries.length) throw Error('Duplicate lesson')
  function visit(id:string){
    if(done.has(id))return
    const l=map.get(id)
    if(!l||active.has(id))throw Error('Missing or circular prerequisite '+id)
    active.add(id)
    l.depends.forEach(visit)
    active.delete(id);done.add(id);order.push(l)
  }
  entries.forEach(l=>visit(l.id))
  return order
}
export const course=orderLessons(lessons)
