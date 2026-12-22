// Chapter 00: Interactive 3D Semiconductor Physics & MOSFET Fabrication.
// Each lesson defines real educational physical models and step-by-step quests
// that auto-advance as the learner manipulates the 3D semiconductor device.

export const semiconductors = [
  {
    id: 'Silicon',
    ch: 0,
    type: 'semi',
    title: 'Silicon & Doping',
    xp: 100,
    goal: 'Turn pure silicon into N-type and P-type conductors by implanting dopants.',
    lesson:
      'Pure silicon atoms share four valence electrons in a tight crystal lattice. At room temperature, almost no electrons are free to move, so intrinsic silicon barely conducts.\n\nReplacing a few silicon atoms with Phosphorus (5 valence electrons) donates free negative electrons (N-type). Replacing silicon with Boron (3 valence electrons) leaves mobile positive vacancies called holes (P-type). Under an electric field, electrons and holes drift in opposite directions.',
    hint: 'Start on Si · Host to inspect pristine silicon valence occupation. Next click P · Donor (or click an atom in the phosphorus column) to inspect the extra donor electron (Σ Δn = +1 e⁻). Finally choose B · Acceptor and inspect Missing valence / Valence deficit to observe the boron-induced hole.'
  },
  {
    id: 'Junction',
    ch: 0,
    type: 'semi',
    title: 'PN Junction & Bias',
    xp: 100,
    goal: 'Join P-type and N-type silicon to discover the depletion barrier and one-way conduction.',
    lesson:
      'When P-type and N-type silicon meet, free electrons and holes near the seam diffuse across and cancel out. This leaves behind fixed charged ions that form an insulating depletion region with a built-in electric field.\n\nReverse bias pulls carriers further away and widens the barrier, blocking current. Forward bias above ~0.7 V collapses the barrier so carriers flood across—creating a diode.',
    hint: 'Slide Applied bias below −0.8 V to widen the depletion zone, then push Applied bias to +0.45 V (up to +0.60 V) to forward-bias the diode and drive Scharfetter–Gummel current. Finally raise log₁₀ NA or log₁₀ ND to at least 16.7 (≥ 5×10¹⁶ cm⁻³) to narrow the depletion layer.'
  },
  {
    id: 'Gate',
    ch: 0,
    type: 'semi',
    title: 'The Field-Effect Gate',
    xp: 100,
    goal: 'Use an insulated gate’s electric field to invert p-type silicon into an electron channel.',
    lesson:
      'A MOSFET gate is separated from the silicon body by an ultra-thin silicon dioxide (SiO₂) insulator. Almost zero current ever enters the gate.\n\nInstead, gate voltage projects an electric field across the oxide. Negative voltage attracts holes (accumulation). Small positive voltage pushes holes away (depletion). Above threshold voltage Vth, the field attracts a thin conducting sheet of electrons right under the oxide (inversion).',
    hint: 'Slide Gate voltage below −0.4 V for hole accumulation, then gently positive (~+0.25 V) for surface depletion, then raise Gate voltage above ~0.9 V until surface electrons exceed NA (strong inversion). Finally lower Oxide thickness to ≤ 4.5 nm while inverted.'
  },
  {
    id: 'NMOS',
    ch: 0,
    type: 'semi',
    title: 'Build an NMOS Switch',
    xp: 125,
    goal: 'Fabricate an NMOS transistor step by step and switch electron flow with the gate.',
    lesson:
      'Placing two n+ regions (Source and Drain) on either side of a p-type channel creates back-to-back PN junctions. With V_GS = 0 V, one junction is always reverse-biased, so no current flows—the switch is OFF.\n\nThe polysilicon gate acts as a mask during implantation, automatically self-aligning Source and Drain to the channel edges. Raising V_GS above V_th forms an n-type inversion channel that bridges Source to Drain, turning the switch ON.',
    hint: 'Click Grow Gate, Implant n+ S/D, and Add Contacts in order. Raise V_DS with V_GS = 0 V to confirm OFF blocking, then raise V_GS above 1.0 V to turn ON the electron stream.'
  },
  {
    id: 'PMOS',
    ch: 0,
    type: 'semi',
    title: 'Complementary PMOS',
    xp: 125,
    goal: 'Build an active-low PMOS transistor in an n-well and compensate for slower holes.',
    lesson:
      'To pull an output cleanly all the way up to VDD, CMOS pairs NMOS with its mirror image: PMOS. A PMOS sits inside an n-well with p+ Source and Drain pockets, and its Source connects to VDD.\n\nWhen the gate is HIGH (VDD), no channel forms (OFF). Pulling the gate LOW (0 V) creates a negative field that attracts mobile holes (ON). Because holes have roughly half the mobility of electrons, a PMOS needs ~2× channel width to match NMOS drive strength.',
    hint: 'Implant the N-Well, then add Gate & p+ S/D. Verify V_G = 1.8 V is OFF, pull V_G below 0.4 V to turn ON the violet hole channel, then widen PMOS W_p to at least 2.2 µm.'
  },
  {
    id: 'Wells',
    ch: 0,
    type: 'semi',
    title: 'Body Ties & Isolation',
    xp: 125,
    goal: 'Eliminate parasitic leakage and latch-up with well taps, substrate ties, and STI.',
    lesson:
      'Putting PMOS and NMOS on the same silicon wafer creates hidden parasitic PN junctions between the p+ drains, n-well, p-substrate, and n+ drains. If a well floats, switching noise can forward-bias these diodes and trigger destructive latch-up.\n\nTying the n-well to the highest voltage (VDD) via an N+ tap and the p-substrate to the lowest voltage (GND) via a P+ tap guarantees every body junction stays reverse-biased. Shallow Trench Isolation (STI) fills oxide trenches between active areas.',
    hint: 'Trigger a switching pulse to observe the untied well warning, then tie the N+ well tap to VDD, tie the P+ substrate tap to GND, and enable STI oxide trenches.'
  },
  {
    id: 'Interconnect',
    ch: 0,
    type: 'semi',
    title: 'Contacts, Metal & Vias',
    xp: 125,
    goal: 'Lift silicon terminals into 3D metal layers and cross two signals cleanly with vias.',
    lesson:
      'Transistors live flat in silicon, yet real logic needs millions of crossing wires. Two conductors touching on the same metal layer form a short.\n\nModern chips solve this vertically: tungsten Contact plugs rise from silicide and polysilicon to Metal 1 (M1). Insulating SiO₂ dielectric covers M1, and vertical copper Via cuts connect M1 up to Metal 2 (M2) so signals cross cleanly in 3D.',
    hint: 'Place Tungsten Contacts, deposit SiO₂ Dielectric, lift Net B onto Metal 2, and punch Via 1 cuts. Drag Separate Layers to inspect the 3D interconnect stack.'
  }
]

export function semiInitial(id, solved = false) {
  switch (id) {
    case 'Silicon':
      return {
        dopant: solved ? 'P' : 'I',
        dose: solved ? 0.72 : 0.1,
        temp: solved ? 300 : 300,
        field: solved ? 1.2 : 0.8,
        achieved: solved ? { thermal: true, ntype: true, ptype: true } : {}
      }
    case 'Junction':
      return {
        bias: solved ? 0.9 : 0,
        doping: solved ? 0.75 : 0.4,
        achieved: solved ? { reverse: true, forward: true, doping: true } : {}
      }
    case 'Gate':
      return {
        vg: solved ? 1.4 : 0,
        tox: solved ? 3 : 8,
        explode: 0,
        achieved: solved ? { accum: true, depl: true, inv: true, thin: true } : {}
      }
    case 'NMOS':
      return {
        fabGate: solved,
        fabSd: solved,
        fabContacts: solved,
        vgs: solved ? 1.4 : 0,
        vds: solved ? 1.2 : 0,
        width: 1.2,
        achieved: solved ? { blocked: true, on: true } : {}
      }
    case 'PMOS':
      return {
        fabWell: solved,
        fabGateSd: solved,
        vg: solved ? 0 : 1.8,
        wp: solved ? 2.4 : 1.2,
        achieved: solved ? { off: true, on: true, matched: true } : {}
      }
    case 'Wells':
      return {
        wellTap: solved,
        subTap: solved,
        sti: solved,
        pulse: false,
        cut: false,
        achieved: solved ? { inspected: true, well: true, sub: true, sti: true } : {}
      }
    case 'Interconnect':
      return {
        contacts: solved,
        dielectric: solved,
        liftM2: solved,
        vias: solved,
        explode: solved ? 0.45 : 0,
        showOxide: true,
        achieved: solved ? { contacts: true, dielectric: true, lift: true, vias: true } : {}
      }
    default:
      return { achieved: {} }
  }
}

// Evaluates sticky quest milestones strictly from live FIRST-PRINCIPLES measured telemetry!
export function semiTrack(id, s, m) {
  if (!m) return s
  const a = { ...(s.achieved || {}) }
  let changed = false
  const mark = (k, cond) => {
    if (cond && !a[k]) {
      a[k] = true
      changed = true
    }
  }
  if (id === 'Silicon') {
    if (m.kind === 'micro') {
      mark('thermal', m.isPristine && m.totalHoles < 1e-3)
      mark('ntype', m.hasP && (m.deltaN==null?m.muRel>m.muPristine:Math.abs(m.deltaN-1)<1e-6) && m.totalCondElectrons > 0.8)
      mark('ptype', m.hasB && (m.deltaN==null?m.muRel<m.muPristine:Math.abs(m.deltaN+1)<1e-6) && m.totalHoles > 0.8)
    } else {
      mark('thermal', s.dopant === 'I' && s.temp >= 430 && (m.electronCount + m.holeCount) >= 2)
      mark('ntype', s.dopant === 'N' && m.electronCount >= 1 && Math.abs(m.currentMa) >= 0.35)
      mark('ptype', s.dopant === 'P' && m.holeCount >= 2 && Math.abs(m.currentMa) >= 0.12)
    }
  } else if (id === 'Junction') {
    if (m.kind === 'pn') {
      mark('reverse', m.va <= -0.8 && m.wPdeUm >= 0.5)
      mark('forward', m.va >= 0.45 && m.jTotalAcm2 > 1e-3)
      mark('doping', m.Na >= 5e16 || m.Nd >= 5e16)
    } else {
      mark('reverse', s.bias <= -1.2 && m.widthUm >= 1.25 && m.currentMa < 0.08)
      mark('forward', s.bias >= 0.75 && m.currentMa >= 0.35)
      mark('doping', s.doping >= 0.7)
    }
  } else if (id === 'Gate') {
    if (m.kind === 'mos') {
      mark('accum', m.vg <= -0.4 && m.pSurface > m.Na * 2)
      mark('depl', m.vg >= 0.15 && m.psiS > 0.1 && m.nSurface < m.Na)
      mark('inv', m.nSurface >= m.Na)
      mark('thin', m.toxNm <= 4.5 && m.nSurface >= m.Na)
    } else {
      mark('accum', s.vg <= -0.4 && m.accum >= 0.25)
      mark('depl', s.vg >= 0.15 && m.deplDepth >= 0.18 && m.inversion < 0.25)
      mark('inv', m.inversion >= 0.25)
      mark('thin', s.tox <= 4 && m.inversion >= 0.45)
    }
  } else if (id === 'NMOS') {
    mark('blocked', m.ready && s.vgs <= 0.2 && s.vds >= 0.8 && m.idMa < 0.05)
    mark('on', m.ready && m.idMa >= 0.25)
  } else if (id === 'PMOS') {
    mark('off', m.ready && s.vg >= 1.5 && m.idMa < 0.05)
    mark('on', m.ready && s.vg <= 0.4 && m.idMa >= 0.15)
    mark('matched', m.ready && s.vg <= 0.4 && s.wp >= 2.2 && m.idMa >= 0.45)
  } else if (id === 'Wells') {
    mark('inspected', m.latchup || (s.wellTap && s.subTap))
    mark('well', s.wellTap)
    mark('sub', s.subTap)
    mark('sti', s.sti)
  } else if (id === 'Interconnect') {
    mark('contacts', s.contacts)
    mark('dielectric', s.contacts && s.dielectric)
    mark('lift', s.contacts && s.dielectric && s.liftM2)
    mark('vias', !!m.clean)
  }
  return changed ? { ...s, achieved: a } : s
}

export function semiSteps(l, s) {
  const a = s.achieved || {}
  switch (l.id) {
    case 'Silicon':
      return [
        {
          title: 'Inspect pristine diamond-cubic Si spectrum & valence occupation',
          coach: 'Inspect the host column. The other two columns use the same site for P and B.',
          focus: 'temp',
          done: !!a.thermal
        },
        {
          title: 'Substitute Phosphorus (P) into the tight-binding Hamiltonian',
          coach: 'Choose P · Donor or click an atom in the phosphorus column. Compare the integrated electron difference.',
          focus: 'dopantN',
          done: !!a.ntype
        },
        {
          title: 'Substitute Boron (B) to derive holes from valence occupation P_v(I−ρ)P_v',
          coach: 'Choose B · Acceptor and select Valence deficit. Compare missing occupation across the three cells.',
          focus: 'dopantP',
          done: !!a.ptype
        }
      ]
    case 'Junction':
      return [
        {
          title: 'Reverse-bias the PN junction PDE (V_a ≤ −0.8 V) to widen depletion',
          coach: 'Slide Applied Bias V_a below −0.8 V and observe the self-consistent space-charge depletion width W widen in the Poisson–Drift–Diffusion solution.',
          focus: 'bias',
          done: !!a.reverse
        },
        {
          title: 'Forward-bias (V_a ≥ +0.45 V) to observe exponential Scharfetter–Gummel current',
          coach: 'Slide Applied Bias V_a above +0.45 V to flatten the bands E_c(x), E_v(x) and drive forward current J_tot across the junction.',
          focus: 'bias',
          done: !!a.forward
        },
        {
          title: 'Raise doping N_A or N_D (≥ 5×10¹⁶ cm⁻³) and compare W against analytical theory',
          coach: 'Increase N_A or N_D above 5×10¹⁶ cm⁻³ — compare the numerical PDE depletion width W directly against the analytical depletion formula.',
          focus: 'doping',
          done: !!a.doping
        }
      ]
    case 'Gate':
      return [
        {
          title: 'Apply negative gate voltage (V_G ≤ −0.4 V) for hole accumulation',
          coach: 'Slide Gate Voltage V_G below −0.4 V and observe upward band bending accumulating p(0) > N_A at the SiO₂ interface.',
          focus: 'vg',
          done: !!a.accum
        },
        {
          title: 'Apply modest positive V_G to deplete the silicon surface',
          coach: 'Slide V_G gently positive (~+0.25 V) so the Poisson–Boltzmann solution repels holes and bends bands downward without inverting yet.',
          focus: 'vg',
          done: !!a.depl
        },
        {
          title: 'Exceed strong inversion (n_surface ≥ N_A) from the PDE solution',
          coach: 'Raise V_G until surface electron density n(0) exceeds bulk doping N_A — inversion emerges directly from Poisson–Boltzmann with zero hardcoded V_th.',
          focus: 'vg',
          done: !!a.inv
        },
        {
          title: 'Thin SiO₂ oxide (t_ox ≤ 4.5 nm) under inversion',
          coach: 'Reduce Oxide Thickness t_ox to ≤ 4.5 nm while inverted to observe stronger oxide field E_ox and higher surface electron density.',
          focus: 'tox',
          done: !!a.thin
        }
      ]
    case 'NMOS':
      return [
        {
          title: 'Grow gate oxide and pattern the polysilicon gate',
          coach: 'Click “1. Gate & oxide” to deposit thin SiO₂ and the violet polysilicon gate across the center of the p-substrate.',
          focus: 'fabGate',
          done: !!s.fabGate
        },
        {
          title: 'Implant self-aligned n+ Source & Drain pockets',
          coach: 'Click “2. Implant n+ S/D” — the gate masks the middle channel so n+ Source and Drain align automatically.',
          focus: 'fabSd',
          done: !!s.fabSd
        },
        {
          title: 'Add contacts and verify OFF blocking at V_GS = 0 V',
          coach: 'Click “3. Add contacts”, then raise V_DS past 0.8 V while V_GS = 0 V — the reverse-biased Drain junction blocks current.',
          focus: !s.fabContacts ? 'fabContacts' : 'vds',
          done: !!a.blocked
        },
        {
          title: 'Raise V_GS past V_th to switch electron flow ON',
          coach: 'Select Electrons and raise the gate above 1 V. Look for a continuous channel between source and drain.',
          focus: 'vgs',
          done: !!a.on
        }
      ]
    case 'PMOS':
      return [
        {
          title: 'Implant an N-Well island into the p-type wafer',
          coach: 'Click “1. Implant N-Well” — PMOS needs an n-type body so a low gate voltage can invert it into a p-type hole channel.',
          focus: 'fabWell',
          done: !!s.fabWell
        },
        {
          title: 'Add gate and p+ Source/Drain (Source tied to VDD)',
          coach: 'Click “2. Gate & p+ S/D” to complete the complementary PMOS structure inside the n-well.',
          focus: 'fabGateSd',
          done: !!s.fabGateSd
        },
        {
          title: 'Verify PMOS stays OFF when Gate is HIGH (1.8 V)',
          coach: 'Keep V_G near 1.8 V (VDD) — with zero voltage difference between Gate and Source, the switch stays OFF.',
          focus: 'vg',
          done: !!a.off
        },
        {
          title: 'Pull Gate LOW (0 V) and widen W_p to match NMOS',
          coach: 'Slide V_G below 0.4 V to turn ON the violet hole channel, then widen PMOS W_p ≥ 2.2 µm to compensate for slower holes.',
          focus: s.vg > 0.4 ? 'vg' : 'wp',
          done: !!a.matched
        }
      ]
    case 'Wells':
      return [
        {
          title: 'Trigger switching noise to see floating-well latch-up',
          coach: 'Click “Test Switching Pulse” while the wells are untied to measure how the body voltage shifts.',
          focus: 'pulse',
          done: !!a.inspected
        },
        {
          title: 'Tie the N+ well tap to VDD (highest potential)',
          coach: 'Click “Tie N+ Tap → VDD” so the n-well stays at 1.8 V, reverse-biasing every p+ / n-well junction.',
          focus: 'wellTap',
          done: !!a.well
        },
        {
          title: 'Tie the P+ substrate tap to GND (lowest potential)',
          coach: 'Click “Tie P+ Tap → GND” so the p-substrate stays at 0 V, locking the n-well / substrate diode safely OFF.',
          focus: 'subTap',
          done: !!a.sub
        },
        {
          title: 'Add Shallow Trench Isolation (STI) oxide walls',
          coach: 'Click “Add STI Trenches” to drop insulating SiO₂ walls around each active region so neighboring transistors cannot leak.',
          focus: 'sti',
          done: !!a.sti
        }
      ]
    case 'Interconnect':
      return [
        {
          title: 'Place tungsten Contact plugs to lift terminals to M1',
          coach: 'Click “1. Place Contacts” to drop vertical tungsten plugs from silicon S/D and poly up to Metal 1 — watch Net A & B short on M1!',
          focus: 'contacts',
          done: !!a.contacts
        },
        {
          title: 'Deposit insulating SiO₂ Inter-Layer Dielectric',
          coach: 'Click “2. Deposit SiO₂” to coat M1 with insulating glass so a second metal plane can pass safely overhead.',
          focus: 'dielectric',
          done: !!a.dielectric
        },
        {
          title: 'Lift crossing Net B onto Metal 2',
          coach: 'Click “3. Lift Net B to M2” to move the crossing trace onto the upper silver M2 plane — clearing the short!',
          focus: 'liftM2',
          done: !!a.lift
        },
        {
          title: 'Punch Via 1 cuts to bridge M1 ↔ M2 vertically',
          coach: 'Click “4. Punch Via 1” to drop copper via plugs through the dielectric so both signals flow cleanly across each other in 3D.',
          focus: 'vias',
          done: !!a.vias
        }
      ]
    default:
      return []
  }
}

export function semiCheck(l, s) {
  const steps = semiSteps(l, s)
  const rows = steps.map(st => ({
    input: st.title,
    expected: 'Completed',
    actual: st.done ? 'Completed' : 'Pending',
    ok: st.done
  }))
  const next = steps.find(st => !st.done)
  return {
    ok: rows.length > 0 && rows.every(r => r.ok),
    rows,
    message: next ? next.coach : 'All semiconductor experiments verified!'
  }
}
