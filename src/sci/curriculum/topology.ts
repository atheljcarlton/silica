// Strict Topological Ordering of Semiconductor Physics (Zero Assumed Quantum Mechanics)
//
// Each step depends ONLY on concepts already experienced interactively in strictly earlier steps,
// and explicitly teaches how to read EVERY axis, color, and symbol on screen before adding the next layer!

export interface GraphGuideItem {
  xAxis: string
  yAxis: string
  colors: Array<{ swatch: string; meaning: string }>
  watchFor: string
}

export interface TopoStep {
  num: number
  id: string
  part: 'I. Quantum Waves' | 'II. Crystals & Carriers' | 'III. Currents & Junctions' | 'IV. Transistors → Computer'
  title: string
  shortTitle: string
  /** Step numbers this lesson strictly builds upon */
  prereqs: number[]
  /** One-sentence plain-English hook (zero unexplained jargon) */
  hook: string
  /** 2-3 sentence intuitive build-up connecting previous step -> new concept */
  story: string
  /** Explicit "How to Read This Graph" decoder */
  graphGuide: GraphGuideItem
  /** One clear interactive experiment for the learner to perform */
  tryThis: string
  /** Plain-English "Aha!" takeaway once observed */
  takeaway: string
  /** Target verification label */
  goalLabel: string
}

export const TOPO_CURRICULUM: TopoStep[] = [
  {
    num: 1,
    id: 'waves-not-balls',
    part: 'I. Quantum Waves',
    title: 'Electrons Are Waves, Not Balls',
    shortTitle: 'Waves & Wavelength',
    prereqs: [],
    hook: 'Forget tiny billiard balls — at the scale of a transistor (nanometers), an electron moves like a localized ripple of probability.',
    story:
      'Start with just one simple curve showing where you are most likely to find the electron. Then layer on the underlying wave ripples and flow arrows one by one. Higher energy packs the ripples tighter together (larger wave tightness k) and makes the ripple packet travel faster.',
    graphGuide: {
      xAxis: 'Position x along a tiny 24 nm strip of silicon (left → right)',
      yAxis: 'Height of the cyan curve = how likely you are to find the electron at that spot',
      colors: [
        { swatch: '#55f5de', meaning: 'Probability cloud |ψ|² (where the electron is)' },
        { swatch: '#82b2ff', meaning: 'Wave ripple Re(ψ) — tighter ripples = higher energy!' },
        { swatch: '#66ff99', meaning: 'Flow J(x) — which way the probability is moving' },
      ],
      watchFor: 'Raise Energy E₀ and watch the blue ripples pack tighter and the cloud race to the right faster.',
    },
    tryThis: 'Reveal the wave ripples, raise Kinetic Energy E₀ above 0.30 eV, and press Propagate.',
    takeaway: 'Every electron has a wavelength λ — higher energy means tighter ripples (larger wavenumber k = 2π/λ) and faster motion.',
    goalLabel: 'Reveal ripples & propagate at E₀ ≥ 0.30 eV',
  },
  {
    num: 2,
    id: 'quantum-tunneling',
    part: 'I. Quantum Waves',
    title: 'Quantum Tunneling Through Walls',
    shortTitle: 'Quantum Tunneling',
    prereqs: [1],
    hook: 'Because an electron is a wave, it does not stop dead at a thin insulating wall — part of the wave leaks straight through.',
    story:
      'Now we add ONE thing to the exact same graph: an amber energy wall (like the thin glass insulator inside a transistor gate). Classically, if the electron has LESS energy than the wall (E₀ < V₀), 0% can cross. Watch what happens to a real quantum wave when the wall is thin!',
    graphGuide: {
      xAxis: 'Position x across the barrier (left = incoming/reflected, right = tunneled through!)',
      yAxis: 'Amber wall height = Barrier Energy V₀ (eV); dashed violet line = Electron Energy E₀',
      colors: [
        { swatch: '#ffbe6b', meaning: 'Insulating energy barrier wall (V₀)' },
        { swatch: '#55f5de', meaning: 'Electron wave splitting into Reflected (left) & Tunneled (right)' },
        { swatch: '#b794ff', meaning: 'Electron average energy E₀ (keep BELOW the amber wall!)' },
      ],
      watchFor: 'Even when the violet line is BELOW the amber wall top, a real wave packet emerges on the right and exits cleanly.',
    },
    tryThis: 'Keep Energy E₀ below Barrier V₀, narrow the Barrier Width L_b ≤ 1.0 nm, and press Propagate until T > 10% leaks through!',
    takeaway: 'Tunneling grows exponentially as walls get thinner — this is the exact quantum wall that limits how thin modern CPU gate oxides can be!',
    goalLabel: 'Tunnel T > 10% while E₀ < V₀',
  },
  {
    num: 3,
    id: 'interference-2d',
    part: 'I. Quantum Waves',
    title: '2D Waves, Phase & Interference',
    shortTitle: '2D Interference',
    prereqs: [1, 2],
    hook: 'When a wave spreads in 2D and passes through two openings, crests can reinforce each other or cancel to zero.',
    story:
      'Now look down from above at a 2D sheet of silicon. Instead of drawing wave height upward, we show brightness = where the electron is, and color = where we are in the ripple cycle (phase). When ripples from two slits overlap, matching colors add into bright beams while opposite colors cancel into dark lanes.',
    graphGuide: {
      xAxis: 'Horizontal position x (left → right, open edges absorb outgoing waves with zero wrap-around)',
      yAxis: 'Vertical position y across the 2D silicon sheet',
      colors: [
        { swatch: '#55f5de', meaning: 'Brightness = probability |ψ|²; rainbow hue = ripple phase' },
        { swatch: '#ffbe6b', meaning: 'Solid reflecting wall with two tiny openings (slits)' },
        { swatch: '#eef5ff', meaning: 'White arrows = direction and speed of probability flow' },
      ],
      watchFor: 'Watch circular ripples expand from each slit and fan out into alternating bright and dark interference stripes on the right.',
    },
    tryThis: 'Watch the 2D Double-Slit wave pass through both slits and form interference beams (you can even paint extra barriers with your mouse!).',
    takeaway: 'Waves don’t just add intensities — their phases interfere constructively and destructively. Next, we put a whole crystal grid in the wave’s path!',
    goalLabel: 'Observe 2D Double-Slit interference past 14 fs',
  },
  {
    num: 4,
    id: 'bragg-bandgap',
    part: 'I. Quantum Waves',
    title: 'Why Crystals Have Forbidden Bandgaps',
    shortTitle: 'Bragg Bandgaps',
    prereqs: [3],
    hook: 'Replace two slits with a repeating grid of atoms: at one magic wavelength, reflections from every atomic plane cancel forward motion!',
    story:
      'A silicon crystal is a perfectly repeating 3D grid of atoms spaced by distance a. When an electron’s ripple spacing matches twice the atomic spacing (k_x = π/a), every row of atoms reflects in sync. The wave cannot enter the crystal — creating a FORBIDDEN ENERGY RANGE called a Bandgap!',
    graphGuide: {
      xAxis: 'Left half = empty space; Right half = repeating crystal of atomic rows (spacing a)',
      yAxis: 'Vertical slice across the crystal face (open absorbing edges eliminate fake wrap-around)',
      colors: [
        { swatch: '#ffbe6b', meaning: 'Repeating crystal rows (gold/violet alternating potential)' },
        { swatch: '#55f5de', meaning: 'Electron wave bouncing back left when k_x ≈ π/a' },
        { swatch: '#eef5ff', meaning: 'Flow arrows pointing BACK LEFT prove the crystal rejected the wave!' },
      ],
      watchFor: 'At k_x/(π/a) ≈ 1.0, over half the wave reflects straight back left! Change Energy E₀ away from 0.44 eV and watch it glide through.',
    },
    tryThis: 'Keep the Bragg Ratio near 1.0× to watch the crystal reflect > 45% of the wave, then slide Energy E₀ up or down to see allowed transmission!',
    takeaway: 'A semiconductor bandgap isn’t a magical rule — it is pure wave interference (Bragg reflection) inside a repeating atomic lattice!',
    goalLabel: 'Observe Bragg reflection R > 45% near k = π/a',
  },
  {
    num: 5,
    id: 'atoms-to-bands',
    part: 'II. Crystals & Carriers',
    title: 'How Atoms Merge Into Energy Bands',
    shortTitle: 'Atoms → Bands',
    prereqs: [4],
    hook: 'One isolated silicon atom only has sharp discrete energy levels. Push billions of atoms together and those lines smear into continuous bands.',
    story:
      'Forget wave snapshots for a moment — now we plot ONLY the allowed energies vertically as we push silicon atoms closer together horizontally. Start with 2 isolated atoms far apart (6.0 Å): just two crisp lines (3s and 3p). Slide them closer to Silicon’s real bond length (2.35 Å) and increase the atom count from 2 → 4 → 8 → 16!',
    graphGuide: {
      xAxis: 'Left = atoms pulled far apart (6.0 Å gas) → Right = atoms pushed into solid silicon (2.35 Å)',
      yAxis: 'Allowed electron energy in electron-volts (eV); white vertical bar = your current spacing',
      colors: [
        { swatch: '#f468a2', meaning: 'Pink lower levels = Valence Band (completely FULL of bonding electrons)' },
        { swatch: '#55f5de', meaning: 'Cyan upper levels = Conduction Band (EMPTY highway for current!)' },
        { swatch: '#ffbe6b', meaning: 'Empty dark gap between pink and cyan = Silicon’s 1.12 eV Bandgap' },
      ],
      watchFor: 'As you push atoms together (drag slider RIGHT), watch discrete lines fan out into dense bands with a 1.17 eV gap opening right at 2.35 Å!',
    },
    tryThis: 'Start at isolated spacing, drag the slider right down to 2.35 Å, and switch from 2 Atoms up to 16 Atoms.',
    takeaway: 'Every silicon atom brings 4 valence electrons that completely fill the pink Valence Band, leaving the cyan Conduction Band empty across a 1.12 eV gap.',
    goalLabel: 'Compress to d ≤ 2.45 Å with 8+ atoms (gap > 0.9 eV)',
  },
  {
    num: 6,
    id: 'reading-ek-3d',
    part: 'II. Crystals & Carriers',
    title: 'Reading E(k) & 3D Crystal Waves',
    shortTitle: 'Reading E(k) & 3D BZ',
    prereqs: [1, 4, 5],
    hook: 'An E(k) band diagram is simply a map of electron energy (vertical) vs. ripple tightness k (horizontal) — and its SLOPE is the electron’s speed!',
    story:
      'Remember Step 1 (tighter ripples = bigger k) and Step 4 (at the crystal edge k = π/a, the wave stops as a standing wave)? On an E(k) curve, steep slope means a fast propagating wave, while flat slope (at the top/bottom of a band or zone edge X) means zero speed! Because silicon is 3D, all allowed k-vectors form a 3D crystal shape called the First Brillouin Zone.',
    graphGuide: {
      xAxis: 'Left 3D box: 3D wavevector k = (k_x, k_y, k_z) inside Silicon’s Brillouin Zone (cyan pods = Silicon’s 6 lowest conduction valleys)',
      yAxis: 'Right 3D box: the ACTUAL 3D diamond silicon crystal oscillating with that exact Bloch wave!',
      colors: [
        { swatch: '#ffd166', meaning: 'Gold dot = your chosen wavevector k' },
        { swatch: '#66ff99', meaning: 'Green arrow = electron velocity v_g (long where E(k) is steep, vanishes at flat valleys/edges!)' },
        { swatch: '#55f5de', meaning: '6 cyan pods = Silicon’s 6 conduction Δ-valleys (where conduction electrons live)' },
      ],
      watchFor: 'Compare "Mid-Band Wave" (huge green speed arrow, fast moving wavefront!) against "Δ-Valley" or "X-Edge" (v_g ≈ 0 standing wave!).',
    },
    tryThis: 'Click "Mid-Band Wave" to see a fast propagating crystal wave, then click "Δ-Valley (CBM)" and "X-Edge (Bragg!)" to watch velocity drop to zero!',
    takeaway: 'Band curvature controls everything in silicon: slope ∂E/∂k sets electron velocity, and how tightly curved a valley is sets its effective mass m*!',
    goalLabel: 'Inspect both Mid-Band (moving) & Δ-Valley (standing)',
  },
  {
    num: 7,
    id: 'doping-silicon',
    part: 'II. Crystals & Carriers',
    title: 'Doping: Turning Silicon Into n-Type & p-Type',
    shortTitle: 'Doping & Donor Orbit',
    prereqs: [5, 6],
    hook: 'Pure silicon has almost no free carriers because its valence band is full. Swapping just 1 atom in a million with Phosphorus or Boron transforms it!',
    story:
      'Silicon has 4 outer electrons forming 4 covalent bonds. Replace ONE silicon atom with Phosphorus (5 electrons): 4 electrons lock into the crystal bonds, and the 5th electron loosely orbits the extra +1 nucleus across HUNDREDS of silicon atoms (~21 Å Bohr radius!). Its binding energy is only 45 meV, so room-temperature heat effortlessly sets it free into the Conduction Band (n-type). Boron (3 electrons) leaves 1 bond empty (p-type).',
    graphGuide: {
      xAxis: 'Right histogram: distance r (in Å) from the central Phosphorus atom outward into open silicon',
      yAxis: 'Height of each cyan bar = total chance of finding the 5th electron in that shell of silicon atoms',
      colors: [
        { swatch: '#ffbe6b', meaning: 'Central Phosphorus donor atom (r = 0)' },
        { swatch: '#55f5de', meaning: 'Outer silicon shells where the giant ~21 Å donor electron wave lives' },
      ],
      watchFor: 'Notice the probability does NOT stay stuck on the gold P atom — it peaks far out across dozens of surrounding silicon atoms!',
    },
    tryThis: 'Inspect the 741-atom open-boundary Phosphorus donor cloud (zero periodic wrap), then switch to the 3D Pristine vs Doped comparison tab to try Boron!',
    takeaway: 'Doping lets engineers choose whether silicon conducts via free electrons (n-type, Phosphorus) or missing valence electrons (p-type, Boron).',
    goalLabel: 'Inspect open donor cloud & compare P/B doping',
  },
  {
    num: 8,
    id: 'emergent-holes',
    part: 'II. Crystals & Carriers',
    title: 'What Is a "Hole"? (The Valence Sea Proof)',
    shortTitle: 'Emergent Holes',
    prereqs: [6, 7],
    hook: 'There is NO real positive particle flying through silicon! A "hole" is simply the collective motion of a nearly full band missing ONE electron.',
    story:
      'Look at the pink shaded dome at the top of the Valence Band (24 quantum seats: 23 filled with cyan electrons, 1 empty gold ring left by Boron). Because a completely FULL band has equal left- and right-moving electrons, its net current is ALWAYS ZERO. Push all 23 electrons leftward with an electric field: the empty seat moves rightward, carrying the EXACT current of one +e positive charge!',
    graphGuide: {
      xAxis: 'Left plot: wavevector k across the Brillouin zone. Right plot: real-space wavepacket inside an open 128-cell crystal.',
      yAxis: 'Left vertical = Valence Band energy E(k) (curved DOWNWARD at top → negative curvature m* < 0!).',
      colors: [
        { swatch: '#55f5de', meaning: '23 occupied negative valence electrons marching left together' },
        { swatch: '#ffbe6b', meaning: '1 empty seat (the Hole!) — watch the proof box at bottom!' },
        { swatch: '#f468a2', meaning: 'Negative-curvature zone where pushing an electron makes it reverse direction!' },
      ],
      watchFor: 'Watch the bottom proof bar: the sum of ALL 23 negative electrons equals ONE +e hole to 14 decimal places (|Δ| ~ 1e-14)!',
    },
    tryThis: 'Press Play, watch the real-space packet reverse direction (Bloch oscillation) in the pink m* < 0 zone, and check the exact bottom proof bar!',
    takeaway: 'Holes emerge purely from quantum band structure — tracking 1 missing valence state (+e, +m_h*) is mathematically identical to tracking all 10²³ valence electrons!',
    goalLabel: 'Verify Bloch reversal & Valence-Sea identity (< 1e-12)',
  },
  {
    num: 9,
    id: 'ohms-law-emergence',
    part: 'III. Currents & Junctions',
    title: 'Quantum Wires & Where Ohm’s Law Comes From',
    shortTitle: 'NEGF & Ohm’s Law',
    prereqs: [2, 6, 8],
    hook: 'In a tiny ultra-clean silicon wire, doubling its length does NOT double its resistance! Ohm’s Law (R ∝ L) only appears when electrons scatter off vibrating atoms.',
    story:
      'Now we hook a silicon channel to real Source (left) and Drain (right) reservoirs with a voltage V_DS between them. When scattering Γ_φ = 0, electrons glide ballistically as coherent waves and resistance is frozen at the quantum limit h/2e² = 12.9 kΩ regardless of length! Turn up phonon scattering Γ_φ and watch resistance tilt into a straight Ohmic line R ∝ L!',
    graphGuide: {
      xAxis: 'Left plot: Silicon Wire Length L (2 → 10 nm). Right plot: Position x from Source (left) → Drain (right).',
      yAxis: 'Left vertical = Electrical Resistance R (kΩ). Right vertical = Local Voltage/Fermi Energy μ(x) inside the wire.',
      colors: [
        { swatch: '#55f5de', meaning: 'Cyan dashed line (left) = flat ballistic quantum limit (12.9 kΩ, independent of length!)' },
        { swatch: '#ffbe6b', meaning: 'Gold solid line (left) = actual resistance growing linearly with length L (Ohm’s Law!)' },
        { swatch: '#66ff99', meaning: 'Green curve (right) = voltage μ(x) (flat inside wire when ballistic, linear ramp when Ohmic!)' },
      ],
      watchFor: 'Click "Turn On Phonon Scattering" (or slide Γ_φ from 0 → 160 meV) and watch the flat cyan line tilt into a straight Ohmic line (R² = 1.000) while μ(x) becomes a linear voltage ramp!',
    },
    tryThis: 'Compare "1. Pure Ballistic (Γ_φ = 0)" against "2. Turn On Phonon Scattering (Ohm’s Law!)" to watch flat resistance become linear R ∝ L!',
    takeaway: 'Microscopic quantum transport + thermal lattice scattering seamlessly gives birth to macroscopic resistance, drift mobility μ, and Ohm’s Law!',
    goalLabel: 'Transform flat R(L) into linear Ohm’s Law (R² > 0.95)',
  },
  {
    num: 10,
    id: 'pn-junction-birth',
    part: 'III. Currents & Junctions',
    title: 'Birth of a P–N Junction (How Diodes Work)',
    shortTitle: 'P–N Junction Birth',
    prereqs: [7, 8, 9],
    hook: 'Snap a p-type and an n-type silicon crystal together and watch a self-built electric wall assemble itself out of pure diffusion and electrostatics!',
    story:
      'At t = 0, both crystals are completely neutral and separated: holes crowd the left (pink), electrons crowd the right (cyan). The moment you join them, random thermal motion (Diffusion) sends carriers surging across the seam — uncovering fixed ⊖ and ⊕ ion cores that create an internal Electric Field. That field drives an opposing Drift current until Drift exactly cancels Diffusion!',
    graphGuide: {
      xAxis: 'Position x across the seam (−0.5 µm p-Si left → +0.5 µm n-Si right)',
      yAxis: 'Curves show carrier counts (log scale); arrows show Diffusion (cyan), Drift (gold), and Electric Field (pink)',
      colors: [
        { swatch: '#f468a2', meaning: 'Pink curve = holes p(x) · Pink ⊖ icons & arrows = negative acceptor ions & E-field' },
        { swatch: '#55f5de', meaning: 'Cyan curve = electrons n(x) · Cyan arrows = Diffusion surge' },
        { swatch: '#ffbe6b', meaning: 'Gold arrows = Opposing Drift current growing until it cancels Diffusion!' },
      ],
      watchFor: 'Hover the equation buttons above the plot to isolate ONLY Diffusion vs ONLY Drift arrows — then apply Forward (+) vs Reverse (−) voltage!',
    },
    tryThis: 'Click "Join Crystals!", hover J_diff vs J_drift as V_bi climbs to ~0.79 V, and watch the energy bands bend until the Fermi level snaps flat!',
    takeaway: 'A p–n junction naturally blocks current in reverse (wider depletion wall) and conducts exponentially in forward bias — the foundation of every diode and transistor!',
    goalLabel: 'Join crystals & reach emergent V_bi > 0.62 V',
  },
  {
    num: 11,
    id: 'mosfet-finfet',
    part: 'IV. Transistors → Computer',
    title: 'The MOSFET Switch & Why CPUs Went 3D (FinFET)',
    shortTitle: 'MOSFET & 3D FinFET',
    prereqs: [2, 10],
    hook: 'Place two n⁺ pockets inside p-Si with an insulated Metal Gate between them: now a tiny gate voltage carves an invisible wire out of solid silicon!',
    story:
      'At V_GS = 0 V, the Source and Drain are separated by blocking p–n depletion walls (OFF). Raise V_GS positive: the electric field across the thin oxide pulls electrons to the surface (Inversion!), bridging Source to Drain (ON)! Then shrink Gate Length L_g down to 14 nm to witness real 2D drain leakage (DIBL) and oxide tunneling from Step 2 — and rescue Moore’s Law with High-κ HfO₂ and a 3D wrap-around FinFET!',
    graphGuide: {
      xAxis: 'Horizontal cross-section from n⁺ Source (left) → Gate Channel (middle) → n⁺ Drain (right)',
      yAxis: 'Depth into the p-Si wafer (top = Metal Gate & Oxide; move your cursor anywhere to read the Virtual Multimeter!)',
      colors: [
        { swatch: '#ffbe6b', meaning: 'Bright gold-cyan bridge under the gate = conducting electron channel (ON!)' },
        { swatch: '#1d2740', meaning: 'Dark navy p-Si region = depleted / non-conducting (OFF!)' },
        { swatch: '#9c78f2', meaning: 'Purple 3D gate saddle wrapping 3 sides (FinFET) or 4 sides (GAA) around the channel' },
      ],
      watchFor: 'Drag V_GS from 0 V → 1.5 V to watch the channel light up, hover the Multimeter to inspect n & φ, then switch to 3D Scaling at L_g = 14 nm!',
    },
    tryThis: 'Turn the 2D MOSFET ON with V_GS, inspect the channel with the Multimeter, then open "3D Scaling" and shrink L_g ≤ 20 nm to compare Planar vs FinFET/GAA!',
    takeaway: 'Nothing about transistor switching is hardcoded — digital ON/OFF control emerges directly from 2D/3D Poisson electrostatics and drift–diffusion!',
    goalLabel: 'Switch MOSFET ON & cut 14 nm DIBL with 3D FinFET/GAA',
  },
  {
    num: 12,
    id: 'cmos-to-computer',
    part: 'IV. Transistors → Computer',
    title: 'From Quantum Physics to Digital Bits & a Live CPU',
    shortTitle: 'CMOS → Full Computer',
    prereqs: [11],
    hook: 'Pair one NMOS (pulls to 0 V) with one complementary PMOS (pulls to 1.8 V): continuous semiconductor physics now regenerates razor-sharp binary 0s and 1s!',
    story:
      'You have climbed every single rung of the stack with zero hidden layers: Waves → Bandgaps → Silicon Crystals → Doping & Holes → Ohm’s Law → P–N Junctions → 2D/3D MOSFETs. Here we extract real NMOS & PMOS curves directly from our 2D PDE solver and solve a CMOS Inverter circuit — proving how analog silicon produces crisp logic rails, noise margins, and the 92.9-million-MOSFET Hack Computer!',
    graphGuide: {
      xAxis: 'Left: Input Voltage V_in (0 → 1.8 V). Bottom: Time (ps) as a digital pulse flips 0 → 1 → 0.',
      yAxis: 'Output Voltage V_out (0 V = Logic 0, 1.8 V = Logic 1)',
      colors: [
        { swatch: '#b794ff', meaning: 'Sharp S-curve V_out(V_in) — steep center drop means huge noise immunity!' },
        { swatch: '#ffbe6b', meaning: 'Current spike I_DD flows ONLY during switching — zero static power at 0 or 1!' },
        { swatch: '#55f5de', meaning: 'Output waveform cleanly inverting the dashed input pulse' },
      ],
      watchFor: 'Once you see binary rails emerge cleanly, click "Wire 3D CMOS Inverter" to start building the Hack Computer from scratch, or explore the Full Die!',
    },
    tryThis: 'Inspect Stage 5 (CMOS Inverter VTC & Transient), tweak PMOS width ratio W_p/W_n to center the threshold at 0.9 V, then launch Chapter 01 or the Full Die!',
    takeaway: 'Every 0 and 1 executing inside your computer is a triumph of quantum wave interference, doped silicon bands, and self-consistent electrostatics!',
    goalLabel: 'Verify regenerative CMOS Inverter (|A_v| > 5)',
  },
]

const PATH_KEY = 'silica_quantum_topo_v1'

export function loadCompletedTopoSteps(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(PATH_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function saveCompletedTopoSteps(done: Record<string, boolean>): void {
  try {
    localStorage.setItem(PATH_KEY, JSON.stringify(done))
  } catch {}
}
