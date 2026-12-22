import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDiamondLattice, applySubstitutions, SI_BOND_LEN_A } from '../src/physics/lattice.js'
import { computeBulkBandStructure, buildHamiltonian } from '../src/physics/tightBinding.js'
import { eighHermitian, hermiticityResidual, eigenResiduals, csrMatVec } from '../src/physics/linalg.js'
import { solveEquilibriumSCF } from '../src/physics/scf.js'
import { buildValenceProjector, computeObservables, buildVolumeField } from '../src/physics/observables.js'
import { createQuantumDynamics } from '../src/physics/dynamics.js'
import { solvePNJunction, solveMOSCapacitor } from '../src/physics/continuum.js'
import { runFullValidationSuite } from '../src/physics/validation.js'

test('Diamond-cubic Silicon lattice has exact a0=5.431 Å, d_NN=2.3517 Å, 109.47° tetrahedral geometry', () => {
  const lat = buildDiamondLattice({ cellType: 'conventional', size: [2, 1, 1], bc: 'PBC' })
  assert.equal(lat.atoms.length, 16)
  assert.equal(lat.bonds.length, 32)
  for (let i = 0; i < 16; i++) assert.equal(lat.coordination[i], 4)
  for (const b of lat.bonds) assert.ok(Math.abs(b.dist - SI_BOND_LEN_A) < 1e-9)

  // Check exact tetrahedral bond angle arccos(-1/3) = 109.4712° on atom 0
  const b0 = lat.bonds.filter(b => b.i === 0 || b.j === 0).map(b => {
    const s = b.i === 0 ? 1 : -1
    return [s * b.l, s * b.m, s * b.n]
  })
  assert.equal(b0.length, 4)
  for (let p = 0; p < 4; p++) {
    for (let q = p + 1; q < 4; q++) {
      const dot = b0[p][0] * b0[q][0] + b0[p][1] * b0[q][1] + b0[p][2] * b0[q][2]
      assert.ok(Math.abs(dot + 1 / 3) < 1e-12, `Expected cos(θ)=-1/3, got ${dot}`)
    }
  }
})

test('Tight-binding Hamiltonians satisfy Hermiticity, eigenvalue residuals, orthonormality, and CSR equivalence', () => {
  const lat = buildDiamondLattice({ cellType: 'conventional', size: [2, 1, 1], bc: 'PBC' })
  for (const modelId of ['sp3', 'sp3s*']) {
    const H = buildHamiltonian(lat, { modelId, k: [0.15, -0.08, 0.04] })
    assert.ok(hermiticityResidual(H.Hre, H.Him, H.N) < 1e-13)
    const eig = eighHermitian(H.Hre, H.Him, H.N)
    const { maxEigRes, maxOrthoRes } = eigenResiduals(H.Hre, H.Him, eig.values, eig.vecRe, eig.vecIm, H.N)
    assert.ok(maxEigRes < 1e-11, `${modelId} maxEigRes=${maxEigRes}`)
    assert.ok(maxOrthoRes < 1e-11, `${modelId} maxOrthoRes=${maxOrthoRes}`)

    // Verify sparse CSR matvec matches dense eigenvalue H ψ_0 = E_0 ψ_0
    const xRe = new Float64Array(H.N), xIm = new Float64Array(H.N)
    const yRe = new Float64Array(H.N), yIm = new Float64Array(H.N)
    for (let i = 0; i < H.N; i++) { xRe[i] = eig.vecRe[i * H.N]; xIm[i] = eig.vecIm[i * H.N] }
    csrMatVec(H.csr, xRe, xIm, yRe, yIm)
    let err2 = 0
    for (let i = 0; i < H.N; i++) err2 += (yRe[i] - eig.values[0] * xRe[i]) ** 2 + (yIm[i] - eig.values[0] * xIm[i]) ** 2
    assert.ok(Math.sqrt(err2) < 1e-11)
  }
})

test('Silicon band structure reproduces experimental indirect gap, Δ valley, SO splitting, and effective masses', () => {
  const bs5 = computeBulkBandStructure('sp3d5s*', true)
  assert.ok(bs5.gapEv > 1.0 && bs5.gapEv < 1.22, `sp3d5s* Eg=${bs5.gapEv}`)
  assert.ok(Math.abs(bs5.directGapEv - 3.40) < 0.12, `sp3d5s* E_Gamma=${bs5.directGapEv}`)
  assert.ok(bs5.kMinX > 0.78 && bs5.kMinX < 0.88, `kMinX=${bs5.kMinX}`)
  assert.ok(Math.abs(bs5.splitOffEv * 1000 - 44) < 8, `Δ_SO=${bs5.splitOffEv * 1000} meV`)
  assert.ok(Math.abs(bs5.effectiveMasses.mt - 0.19) < 0.025, `m_t*=${bs5.effectiveMasses.mt}`)
  assert.ok(Math.abs(bs5.effectiveMasses.ml - 0.916) < 0.12, `m_l*=${bs5.effectiveMasses.ml}`)

  const bsVogl = computeBulkBandStructure('sp3s*', false)
  assert.ok(Math.abs(bsVogl.gapEv - 1.17) < 0.04, `Vogl Eg=${bsVogl.gapEv}`)

  const bsSp3 = computeBulkBandStructure('sp3', false)
  assert.ok(bsSp3.gapEv > 3.0, 'Reduced sp3 model must transparently fail to produce the 1.12 eV indirect gap')
})

test('Doping experiment: P-doping (donor) and B-doping (acceptor + occupation-derived holes) emerge from TB-SCF', () => {
  const lat0 = buildDiamondLattice({ cellType: 'conventional', size: [2, 1, 1], bc: 'PBC' })
  const sol0 = solveEquilibriumSCF(lat0, { modelId: 'sp3s*', tempK: 300 })
  const Pv = buildValenceProjector(sol0)
  const obs0 = computeObservables(sol0, sol0, Pv)

  assert.ok(sol0.converged && sol0.electronCountError < 1e-11 && sol0.poissonResidual < 1e-15)
  assert.ok(obs0.totalHoles < 1e-5 && obs0.totalCondElectrons < 1e-5)

  // Substitute atom #4 with Phosphorus (Z=5, 65 electrons)
  const solP = solveEquilibriumSCF(applySubstitutions(lat0, { 4: 'P' }), { modelId: 'sp3s*', tempK: 300, refSiteOcc: sol0.nSite })
  const obsP = computeObservables(solP, sol0, Pv)
  assert.ok(solP.converged && solP.electronCountError < 1e-10 && solP.poissonResidual < 1e-15)
  assert.ok(obsP.muRel > obs0.muRel, 'Phosphorus must raise chemical potential μ')
  assert.ok(obsP.totalCondElectrons > 0.9, `Expected ~1 conduction electron, got ${obsP.totalCondElectrons}`)
  assert.ok(obsP.diffDensity[4] > 0.5, `Expected positive Δn screening on P atom, got ${obsP.diffDensity[4]}`)
  assert.ok(obsP.bestImpState >= 0 && obsP.impurityWeight[obsP.bestImpState] > 0.3, 'Emergent donor state must localize on P')

  // Substitute atom #4 with Boron (Z=3, 63 electrons)
  const solB = solveEquilibriumSCF(applySubstitutions(lat0, { 4: 'B' }), { modelId: 'sp3s*', tempK: 300, refSiteOcc: sol0.nSite })
  const obsB = computeObservables(solB, sol0, Pv)
  assert.ok(solB.converged && solB.electronCountError < 1e-10 && solB.poissonResidual < 1e-15)
  assert.ok(obsB.muRel < obs0.muRel, 'Boron must lower chemical potential μ toward VBM')
  assert.ok(obsB.totalHoles > 0.9, `Expected ~1 derived hole from P_v(I-ρ)P_v, got ${obsB.totalHoles}`)
  assert.ok(obsB.diffDensity[4] < -0.2, `Expected negative Δn on B atom, got ${obsB.diffDensity[4]}`)
  assert.ok(obsB.holeDensity[4] > 0.05, 'Derived spatial hole density must concentrate around Boron')

  // Verify 3D STO volume reconstruction works cleanly for all key fields
  for (const fid of ['electronDensity', 'diffDensity', 'holeDensity', 'potential']) {
    const vol = buildVolumeField(fid, obsB, solB, { resolution: 12 })
    assert.ok(vol.values.length > 0 && Number.isFinite(vol.minVal) && Number.isFinite(vol.maxVal))
  }
})

test('Sensitivity to boundary conditions (PBC vs OBC) and supercell size (8 vs 16 atoms)', () => {
  const lat8 = buildDiamondLattice({ cellType: 'conventional', size: [1, 1, 1], bc: 'PBC' })
  const lat16 = buildDiamondLattice({ cellType: 'conventional', size: [2, 1, 1], bc: 'PBC' })
  const latObc = buildDiamondLattice({ cellType: 'conventional', size: [1, 1, 1], bc: 'OBC' })

  const s8 = solveEquilibriumSCF(lat8, { modelId: 'sp3s*', tempK: 300 })
  const s16 = solveEquilibriumSCF(lat16, { modelId: 'sp3s*', tempK: 300 })
  const sObc = solveEquilibriumSCF(latObc, { modelId: 'sp3s*', tempK: 300 })

  assert.ok(s8.converged && s16.converged && sObc.converged)
  assert.equal(s8.totalElectrons, 32)
  assert.equal(s16.totalElectrons, 64)
  assert.ok(sObc.electronCountError < 1e-10)
  // OBC finite cluster has surface dangling bonds, altering spectrum relative to bulk PBC
  assert.ok(Math.abs(sObc.eig.values[15] - s8.eig.values[15]) > 0.05)
})

test('Quantum dynamics preserves trace, satisfies discrete current continuity, and contrasts unitary vs dissipative regimes', () => {
  const lat0 = buildDiamondLattice({ cellType: 'conventional', size: [2, 1, 1], bc: 'PBC' })
  const sol0 = solveEquilibriumSCF(lat0, { modelId: 'sp3s*', tempK: 300 })
  const Pv = buildValenceProjector(sol0)
  const solP = solveEquilibriumSCF(applySubstitutions(lat0, { 4: 'P' }), { modelId: 'sp3s*', tempK: 300, refSiteOcc: sol0.nSite })

  const dynU = createQuantumDynamics(solP, Pv, { mode: 'unitary', electricField: [0.025, 0, 0] })
  let snap
  for (let k = 0; k < 5; k++) snap = dynU.step(0.25)
  assert.ok(snap.traceError < 1e-10, `Unitary trace drift: ${snap.traceError}`)
  assert.ok(snap.maxContinuityErr < 1e-10, `Continuity error: ${snap.maxContinuityErr}`)
  assert.ok(Math.abs(snap.currents.netCurrentUA[0]) > 1e-5, 'Peierls E-field must drive nonzero bond current')

  const dynR = createQuantumDynamics(solP, Pv, { mode: 'relaxation', electricField: [0.025, 0, 0], tauPhFs: 10 })
  let snapR
  for (let k = 0; k < 5; k++) snapR = dynR.step(0.25)
  assert.ok(snapR.traceError < 1e-10, `Relaxation trace drift: ${snapR.traceError}`)
  assert.ok(Math.abs(snapR.currents.netCurrentUA[0] - snap.currents.netCurrentUA[0]) > 1e-6, 'Dissipative scattering must alter dynamics relative to coherent unitary evolution')
})

test('Macroscopic multiscale PN junction & MOS Gate PDEs match analytical theory and rectify current', () => {
  const pnEq = solvePNJunction({ Na: 1e16, Nd: 1e16, va: 0, tempK: 300, modelId: 'sp3d5s*' })
  const vbiErr = Math.abs(pnEq.observables.vbiPde - pnEq.observables.vbiAnalytical)
  assert.ok(vbiErr < 0.005, `V_bi PDE=${pnEq.observables.vbiPde} vs ana=${pnEq.observables.vbiAnalytical}`)
  assert.ok(pnEq.observables.maxPoissonResV < 1e-8)
  const wRatio = pnEq.observables.wPdeUm / pnEq.observables.wAnalyticalUm
  assert.ok(wRatio > 0.85 && wRatio < 1.15, `Depletion width ratio=${wRatio}`)

  // Reverse bias widens depletion & blocks current; forward bias narrows depletion & conducts exponentially more!
  const pnRev = solvePNJunction({ Na: 1e16, Nd: 1e16, va: -1.5, tempK: 300, modelId: 'sp3d5s*' })
  const pnFwd = solvePNJunction({ Na: 1e16, Nd: 1e16, va: +0.55, tempK: 300, modelId: 'sp3d5s*' })
  assert.ok(pnRev.observables.wPdeUm > pnEq.observables.wPdeUm * 1.4, 'Reverse bias must widen depletion region')
  assert.ok(pnFwd.observables.wPdeUm < pnEq.observables.wPdeUm * 0.8, 'Forward bias must narrow depletion region')
  assert.ok(pnFwd.jTotalAcm2 > Math.abs(pnRev.jTotalAcm2) * 1e4, 'PN junction must exhibit strong exponential rectification')

  // MOS Capacitor: accumulation (Vg < 0) -> depletion -> strong inversion (Vg > 1 V) strictly from Poisson PDE
  const mosAcc = solveMOSCapacitor({ vg: -1.0, Na: 5e16, toxNm: 6 })
  const mosInv = solveMOSCapacitor({ vg: +1.5, Na: 5e16, toxNm: 6 })
  assert.ok(mosAcc.pSurface > 1e18, 'Negative Vg must accumulate holes at interface')
  assert.ok(mosInv.nSurface > 5e16, 'Positive Vg must invert interface to n_surface > N_A without hardcoded V_th')

  // Full runtime validation dashboard check: every benchmark must pass
  const suite = runFullValidationSuite()
  const failed = suite.filter(r => !r.pass)
  assert.deepEqual(failed, [], `Validation suite failures: ${JSON.stringify(failed)}`)
})
