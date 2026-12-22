// 8 Guided "Physics Mysteries" Discovery Curriculum
//
// Zero textbook walls! Each mystery poses a genuine experimental puzzle inside one of the
// live numerical laboratories and checks REAL computed physical observables before unlocking.
// Progress persists in localStorage and connects directly to Chapter 01 (CMOS Inverter).

export type MysteryLabTarget =
  | 'sandbox2d'
  | 'bands'
  | 'bloch'
  | 'crystal'
  | 'negf'
  | 'pn'
  | 'transistor'

export interface PhysicsMystery {
  id: string
  number: number
  title: string
  lab: MysteryLabTarget
  prompt: string
  clue: string
  targetMetric: string
}

export const PHYSICS_MYSTERIES: PhysicsMystery[] = [
  {
    id: 'bragg-bandgap',
    number: 1,
    title: 'Origin of the Bandgap',
    lab: 'sandbox2d',
    prompt: 'Fire a 2D electron wavepacket at the periodic crystal near k = π/a and observe strong Bragg reflection (> 45% reflected) — the exact wave origin of forbidden bandgaps!',
    clue: 'Select "2D Bragg Crystal", tune E₀ so k_x/(π/a) ≈ 0.9–1.1, and propagate past 20 fs.',
    targetMetric: 'R > 45% near k = π/a',
  },
  {
    id: 'push-atoms-gap',
    number: 2,
    title: 'How Atoms Form Bands',
    lab: 'bands',
    prompt: 'Bring isolated Silicon atoms together until sp³ covalent hybridization opens a real semiconductor bandgap (E_g > 0.9 eV) and inspect a 3D Δ-valley Bloch wave!',
    clue: 'Slide bond spacing d from 6.0 Å down to 2.35 Å and click any Δ-valley on the 3D Brillouin Zone.',
    targetMetric: 'd ≤ 2.45 Å & E_g > 0.9 eV',
  },
  {
    id: 'negative-mass-hole',
    number: 3,
    title: 'The Ghost Particle (Emergent Holes)',
    lab: 'bloch',
    prompt: 'Drive a valence-band wavepacket past the inflection point where m* < 0 so its velocity reverses (Bloch oscillation) AND verify the N−1 sea hole identity to < 1e−12!',
    clue: 'In Bloch & Holes, press Play or scrub time past 0.4·T_B with Valence band selected.',
    targetMetric: 'm* < 0 reversal & |J_sea−J_h| < 1e−12',
  },
  {
    id: 'ohms-law-emergence',
    number: 4,
    title: 'Where Does Ohm’s Law Come From?',
    lab: 'negf',
    prompt: 'Turn on Büttiker electron–phonon dephasing probes in the quantum NEGF channel and watch L-independent ballistic conductance transform into linear Ohmic resistance R(L) ∝ L!',
    clue: 'Raise Dephasing Γ_φ ≥ 0.08 eV in NEGF & Ohm’s Law and confirm R(L) linearity R² > 0.95.',
    targetMetric: 'dR/dL > 0.5 kΩ/nm, R² > 0.95',
  },
  {
    id: 'pn-equilibrium-birth',
    number: 5,
    title: 'Birth of a Depletion Zone',
    lab: 'pn',
    prompt: 'Snap two neutral p-Si and n-Si crystals together from t = 0 and watch diffusion uncover fixed ions until electric-field drift cancels diffusion and V_bi > 0.65 V emerges!',
    clue: 'Click "Join Crystals" in P–N Formation, let it evolve, and hover Drift vs Diffusion in the equation.',
    targetMetric: 'V_bi > 0.65 V & Drift/Diff > 0.75',
  },
  {
    id: 'dibl-finfet-rescue',
    number: 6,
    title: 'Rescue Moore’s Law with a 3D FinFET',
    lab: 'transistor',
    prompt: 'Shrink planar gate length L_g ≤ 20 nm to witness 2D DIBL leakage (> 120 mV/V), then switch to a 3D FinFET or GAA Nanosheet to cut DIBL below 65 mV/V!',
    clue: 'In TCAD Sculptor → 3D FinFET / GAA Scaling, slide L_g down to 14 nm and switch from Planar to FinFET or GAA.',
    targetMetric: 'L_g ≤ 20 nm & 3D DIBL < 65 mV/V',
  },
  {
    id: 'oxide-tunneling-wall',
    number: 7,
    title: 'The Quantum Tunneling Wall',
    lab: 'transistor',
    prompt: 'Shrink SiO₂ gate oxide thickness below 1.2 nm to trigger direct WKB gate tunneling (> 5 µA/µm), then rescue it with High-κ HfO₂!',
    clue: 'Lower t_ox ≤ 1.1 nm in TCAD Sculptor, observe the WKB tunneling warning, then toggle High-κ HfO₂.',
    targetMetric: 'Observe WKB leak & High-κ fix',
  },
  {
    id: 'cmos-to-computer',
    number: 8,
    title: 'From Quantum Physics to Digital Bits',
    lab: 'transistor',
    prompt: 'Build the complete 2D PDE → MNA CMOS Inverter with regenerative gain |A_v| > 5 and crisp noise margins, or dive directly inside a live transistor on the 92.9M-MOSFET Full Die!',
    clue: 'Open Stage 5 (NMOS + PMOS → CMOS Inverter) or click "Dive Inside Transistor" from the Full Die.',
    targetMetric: '|A_v| > 5 & NM > 0.35 V',
  },
]

const STORAGE_KEY = 'silica_physics_mysteries_v1'

export function loadSolvedMysteries(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function saveSolvedMysteries(solved: Record<string, boolean>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(solved))
  } catch {
    // ignore quota errors
  }
}
