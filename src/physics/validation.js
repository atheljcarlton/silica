// Layer 2 (Validation & Numerical Diagnostics): Live Physics Verification Suite
// Runs genuine numerical checks on active solvers and reports PASS/FAIL transparently
// (never concealing failed checks, and distinguishing fitting targets from independent validation).

import { buildDiamondLattice, applySubstitutions, SI_BOND_LEN_A } from './lattice.js'
import { computeBulkBandStructure } from './tightBinding.js'
import { eigenResiduals, hermiticityResidual } from './linalg.js'
import { solveEquilibriumSCF } from './scf.js'
import { buildValenceProjector, computeObservables } from './observables.js'
import { createQuantumDynamics } from './dynamics.js'
import { solvePNJunction, solveMOSCapacitor } from './continuum.js'

/**
 * Run live validation diagnostics on a currently active microscopic SCF solution.
 * Fast (~2–6 ms) so it can be displayed live in the Provenance & Validation Panel.
 */
export function validateMicroscopicState(sol, obs) {
  const { H, eig, lattice } = sol
  const herm = hermiticityResidual(H.Hre, H.Him, H.N)
  const { maxEigRes, maxOrthoRes } = eigenResiduals(H.Hre, H.Him, eig.values, eig.vecRe, eig.vecIm, H.N)

  let sumCharge = 0
  for (let i = 0; i < sol.dq.length; i++) sumCharge += sol.dq[i]

  // Verify tetrahedral geometry of the crystal
  let maxBondErr = 0
  for (const b of lattice.bonds) {
    const err = Math.abs(b.dist - SI_BOND_LEN_A)
    if (err > maxBondErr) maxBondErr = err
  }

  return [
    {
      id: 'hermiticity',
      label: 'Hamiltonian Hermiticity ||H − H†||_∞',
      measured: herm.toExponential(2) + ' eV',
      tolerance: '< 1e-12 eV',
      pass: herm < 1e-12,
      kind: 'exact'
    },
    {
      id: 'eigenResidual',
      label: 'Eigenvalue residual ||Hψ − Eψ||₂',
      measured: maxEigRes.toExponential(2) + ' eV',
      tolerance: '< 1e-10 eV',
      pass: maxEigRes < 1e-10,
      kind: 'exact'
    },
    {
      id: 'orthonormality',
      label: 'Eigenvector orthonormality ||Ψ†Ψ − I||_∞',
      measured: maxOrthoRes.toExponential(2),
      tolerance: '< 1e-10',
      pass: maxOrthoRes < 1e-10,
      kind: 'exact'
    },
    {
      id: 'electronCount',
      label: 'Fermi–Dirac electron counting |Σf − N_e|',
      measured: sol.electronCountError.toExponential(2) + ' e⁻',
      tolerance: '< 1e-10 e⁻',
      pass: sol.electronCountError < 1e-10,
      kind: 'exact'
    },
    {
      id: 'chargeNeutrality',
      label: 'Total charge conservation |Σ Δq_i|',
      measured: Math.abs(sumCharge).toExponential(2) + ' e',
      tolerance: '< 1e-10 e',
      pass: Math.abs(sumCharge) < 1e-10,
      kind: 'exact'
    },
    {
      id: 'poissonResidual',
      label: 'Reciprocal Poisson residual ||G²φ − ρ/ε||',
      measured: sol.poissonResidual.toExponential(2),
      tolerance: '< 1e-12',
      pass: sol.poissonResidual < 1e-12,
      kind: 'exact'
    },
    {
      id: 'scfConvergence',
      label: `SCF self-consistency (${sol.scfHistory.length} iters)`,
      measured: (sol.scfHistory.at(-1)?.maxDeltaPhi ?? 0).toExponential(2) + ' V',
      tolerance: sol.enableScf ? '< 1e-5 V' : 'SCF disabled',
      pass: !sol.enableScf || sol.converged,
      kind: 'numerical'
    },
    {
      id: 'bondLength',
      label: 'Diamond-cubic tetrahedral d_NN',
      measured: `${SI_BOND_LEN_A.toFixed(4)} Å (err ${maxBondErr.toExponential(1)})`,
      tolerance: '2.3517 Å',
      pass: maxBondErr < 1e-6,
      kind: 'geometry'
    }
  ]
}

/**
 * Full scientific benchmark suite comparing tight-binding band structure, doping emergence,
 * quantum continuity, and continuum PN/MOS PDEs against experimental & analytical references.
 */
export function runFullValidationSuite() {
  const results = []
  const add = (id, label, measured, reference, pass, note = '') =>
    results.push({ id, label, measured, reference, pass, note })

  // 1. Bulk Silicon sp3d5s* (Boykin 2004) band structure benchmarks
  const bs5 = computeBulkBandStructure('sp3d5s*', true)
  add('si_gap_sp3d5s', 'Si sp³d⁵s* indirect band gap E_g', `${bs5.gapEv.toFixed(3)} eV`, '1.12 eV (300 K exp)', bs5.gapEv > 1.00 && bs5.gapEv < 1.22, 'Fitting target of Boykin (2004)')
  add('si_direct_sp3d5s', 'Si sp³d⁵s* direct gap E_Γ', `${bs5.directGapEv.toFixed(3)} eV`, '3.40 eV (exp)', Math.abs(bs5.directGapEv - 3.40) < 0.12, 'Independent validation')
  add('si_kmin_sp3d5s', 'Si Δ conduction minimum k_min', `${bs5.kMinX.toFixed(3)} X`, '0.81–0.85 X (exp)', bs5.kMinX > 0.78 && bs5.kMinX < 0.88, 'Indirect valley position')
  add('si_so_sp3d5s', 'Si spin–orbit splitting Δ_SO', `${(bs5.splitOffEv * 1000).toFixed(1)} meV`, '44 meV (exp)', Math.abs(bs5.splitOffEv * 1000 - 44) < 8, 'Chadi λ_SO = 19.89 meV')
  add('si_mt_sp3d5s', 'Si electron transverse mass m_t*', `${bs5.effectiveMasses.mt.toFixed(3)} m₀`, '0.190 m₀ (exp)', Math.abs(bs5.effectiveMasses.mt - 0.19) < 0.025, 'Independent curvature mass')
  add('si_ml_sp3d5s', 'Si electron longitudinal mass m_l*', `${bs5.effectiveMasses.ml.toFixed(3)} m₀`, '0.916 m₀ (exp)', Math.abs(bs5.effectiveMasses.ml - 0.916) < 0.12, 'Independent curvature mass')

  // 2. Reduced sp3s* (Vogl 1983) vs sp3 (Chadi-Cohen 1975) comparison
  const bsVogl = computeBulkBandStructure('sp3s*', false)
  const bsSp3 = computeBulkBandStructure('sp3', false)
  add('si_gap_sp3s', 'Si sp³s* (Vogl 1983) indirect gap', `${bsVogl.gapEv.toFixed(3)} eV`, '1.17 eV (0 K exp)', Math.abs(bsVogl.gapEv - 1.17) < 0.04, 'Fast supercell model')
  add('si_gap_sp3_limit', 'Si sp³ (Chadi 1975) disclosed failure', `${bsSp3.gapEv.toFixed(2)} eV`, '> 3 eV (known limit)', bsSp3.gapEv > 3.0, 'Confirms s*/d required for Δ valley')

  // 3. Pristine vs P-doped vs B-doped supercell SCF + hole derivation
  const lat0 = buildDiamondLattice({ cellType: 'conventional', size: [2, 1, 1], bc: 'PBC' })
  const sol0 = solveEquilibriumSCF(lat0, { modelId: 'sp3s*', tempK: 300 })
  const Pv = buildValenceProjector(sol0)
  const obs0 = computeObservables(sol0, sol0, Pv)

  const solP = solveEquilibriumSCF(applySubstitutions(lat0, { 4: 'P' }), { modelId: 'sp3s*', tempK: 300, refSiteOcc: sol0.nSite })
  const obsP = computeObservables(solP, sol0, Pv)

  const solB = solveEquilibriumSCF(applySubstitutions(lat0, { 4: 'B' }), { modelId: 'sp3s*', tempK: 300, refSiteOcc: sol0.nSite })
  const obsB = computeObservables(solB, sol0, Pv)

  add('pristine_zero_holes', 'Pristine Si (300 K) derived holes Tr[ρ_h]', obs0.totalHoles.toExponential(2), '≈ 0', obs0.totalHoles < 1e-4, 'From P_v(I − ρ)P_v')
  add('p_donor_shift', 'P-doping chemical potential shift Δμ', `+${(obsP.muRel - obs0.muRel).toFixed(3)} eV`, '> 0 (n-type)', obsP.muRel > obs0.muRel && obsP.totalCondElectrons > 0.9, 'Emergent donor state')
  add('b_acceptor_holes', 'B-doping derived holes Tr[P_v(I−ρ)P_v]', `${obsB.totalHoles.toFixed(3)} h⁺`, '≈ 1.0 h⁺', obsB.totalHoles > 0.9 && obsB.muRel < obs0.muRel, 'Zero programmed hole balls')

  // 4. Quantum dynamics trace conservation & discrete current continuity
  const dyn = createQuantumDynamics(solP, Pv, { mode: 'unitary', electricField: [0.02, 0, 0] })
  const snapDyn = dyn.step(0.3)
  add('dyn_trace', 'Unitary dynamics trace conservation', snapDyn.traceError.toExponential(2), '< 1e-10', snapDyn.traceError < 1e-10, 'Exact spectral propagator')
  add('dyn_continuity', 'Quantum current continuity ||dn/dt − div I||', snapDyn.maxContinuityErr.toExponential(2), '< 1e-10', snapDyn.maxContinuityErr < 1e-10, 'Exact Heisenberg continuity')

  // 5. Macroscopic PN junction PDE vs analytical depletion approximation
  const pn = solvePNJunction({ Na: 1e16, Nd: 1e16, va: 0, tempK: 300, modelId: 'sp3d5s*' })
  const vbiErrPct = Math.abs(pn.observables.vbiPde - pn.observables.vbiAnalytical) / pn.observables.vbiAnalytical * 100
  const wErrPct = Math.abs(pn.observables.wPdeUm - pn.observables.wAnalyticalUm) / pn.observables.wAnalyticalUm * 100
  add('pn_vbi', 'PN junction equilibrium V_bi (PDE vs ana)', `${pn.observables.vbiPde.toFixed(4)} V`, `${pn.observables.vbiAnalytical.toFixed(4)} V`, vbiErrPct < 1.0, `err ${vbiErrPct.toFixed(2)}%`)
  add('pn_width', 'PN junction depletion W (PDE vs ana)', `${pn.observables.wPdeUm.toFixed(3)} µm`, `${pn.observables.wAnalyticalUm.toFixed(3)} µm`, wErrPct < 12.0, `err ${wErrPct.toFixed(1)}% (Debye tail expected)`)
  add('pn_poisson_res', 'PN junction Poisson PDE residual', pn.observables.maxPoissonResV.toExponential(2) + ' V', '< 1e-8 V', pn.observables.maxPoissonResV < 1e-8, 'Exact Newton-Raphson')

  // 6. MOS capacitor accumulation & strong inversion emergence
  const mosAcc = solveMOSCapacitor({ vg: -1.0, Na: 5e16, toxNm: 6, modelId: 'sp3d5s*' })
  const mosInv = solveMOSCapacitor({ vg: +1.5, Na: 5e16, toxNm: 6, modelId: 'sp3d5s*' })
  add('mos_emergence', 'MOS Gate PDE (Acc vs Inv n_surface)', `n_s=${mosInv.nSurface.toExponential(2)} cm⁻³`, `> N_A (5e16)`, mosAcc.pSurface > 5e16 && mosInv.nSurface > 5e16, 'Zero hardcoded V_th')

  return results
}
