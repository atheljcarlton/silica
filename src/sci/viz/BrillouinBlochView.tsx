// Wave 2 Interactive 3D Electronic Structure Laboratory:
//   1. "Push Atoms Together" Band-Formation Explorer:
//      Drag Si–Si interatomic spacing d from 6.0 Å -> 2.352 Å and switch cluster size (2 -> 4 -> 8 -> 16 -> ∞ Bulk)
//      to watch discrete atomic 3s/3p lines hybridize into sp³ covalent bonds and open Silicon's 1.12 eV bandgap!
//   2. Linked 3D First Brillouin Zone (Truncated Octahedron with Silicon's 6 Conduction Δ-Valleys)
//      ↔ Live Animated 3D Diamond-Cubic Silicon Crystal Bloch Wave ψ_{nk}(r, t) = u_{nk}(r) exp(i(k·r − ωt))!

import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Pause, Play } from 'lucide-react'
import {
  computeBandOpeningSweep,
  computeClusterLevelsAtSpacing,
  evaluateBlochState3D,
  evaluatePeriodicAtBondLength,
} from '../physics/bandFormation'
import { buildDiamondLattice, SI_LATTICE_CONST_A } from '../../physics/lattice.js'
import { buildHamiltonian, HBAR_EV_FS } from '../../physics/tightBinding.js'
import { eighHermitian } from '../../physics/linalg.js'

const TWO_PI_OVER_A = (2 * Math.PI) / SI_LATTICE_CONST_A
const HBAR2_OVER_M0_EV_A2 = 7.61996424

/**
 * Clamp a wavevector k = (kx, ky, kz) in units of (2π/a) strictly inside Silicon's
 * FCC First Brillouin Zone (Truncated Octahedron: |ki| ≤ 1 and |kx|+|ky|+|kz| ≤ 1.5).
 */
function clampToFirstBZ(k: [number, number, number]): [number, number, number] {
  let kx = Math.max(-1, Math.min(1, k[0]))
  let ky = Math.max(-1, Math.min(1, k[1]))
  let kz = Math.max(-1, Math.min(1, k[2]))
  const l1 = Math.abs(kx) + Math.abs(ky) + Math.abs(kz)
  if (l1 > 1.5) {
    const s = 1.5 / l1
    kx *= s
    ky *= s
    kz *= s
  }
  return [
    Math.round(kx * 100) / 100,
    Math.round(ky * 100) / 100,
    Math.round(kz * 100) / 100,
  ]
}

let cachedPrimCell: ReturnType<typeof buildDiamondLattice> | null = null
function getSharedPrimCell() {
  if (!cachedPrimCell) {
    cachedPrimCell = buildDiamondLattice({ cellType: 'primitive', size: [1, 1, 1], bc: 'PBC' })
  }
  return cachedPrimCell
}

const K_PRESETS: Array<{ label: string; desc: string; kFrac: [number, number, number]; band: number }> = [
  { label: 'Γ (VBM)', desc: 'Valence Band Maximum at zone center (k=0, standing in-phase p-bonds)', kFrac: [0, 0, 0], band: 3 },
  { label: 'Δ-Valley (CBM)', desc: 'Silicon indirect conduction minimum at 0.81 X (one of 6 equivalent Δ-valleys!)', kFrac: [0.81, 0, 0], band: 4 },
  { label: 'X-Edge (Bragg!)', desc: 'Zone boundary X = (1,0,0): Bragg standing wave with zero group velocity v_g = 0!', kFrac: [1.0, 0, 0], band: 4 },
  { label: 'L-Point [111]', desc: 'Hexagonal BZ face L = (½,½,½) along the tetrahedral Si–Si bond direction', kFrac: [0.5, 0.5, 0.5], band: 4 },
  { label: 'Δ_y Valley', desc: 'Equivalent conduction valley along +y axis (0, 0.81, 0)', kFrac: [0, 0.81, 0], band: 4 },
  { label: 'Mid-Band Wave', desc: 'Propagating Bloch wave with high group velocity halfway to X', kFrac: [0.42, 0.12, 0], band: 4 },
]

/**
 * Exact 24 vertices and 36 edges of the FCC First Brillouin Zone (Truncated Octahedron)
 * in units of (2π / a_Si): all permutations of (±1, ±0.5, 0)!
 */
function buildTruncatedOctahedronEdges(): Float32Array {
  const verts: Array<[number, number, number]> = []
  const perms: Array<[number, number, number]> = [
    [1, 0.5, 0],
    [1, 0, 0.5],
    [0.5, 1, 0],
    [0.5, 0, 1],
    [0, 1, 0.5],
    [0, 0.5, 1],
  ]
  for (const [a, b, c] of perms) {
    for (const sa of a ? [-1, 1] : [1]) {
      for (const sb of b ? [-1, 1] : [1]) {
        for (const sc of c ? [-1, 1] : [1]) {
          verts.push([sa * a, sb * b, sc * c])
        }
      }
    }
  }
  const segs: number[] = []
  // Adjacent vertices on the truncated octahedron have exact Euclidean distance sqrt(0.5) ≈ 0.707107
  for (let i = 0; i < verts.length; i++) {
    for (let j = i + 1; j < verts.length; j++) {
      const d = Math.hypot(
        verts[i][0] - verts[j][0],
        verts[i][1] - verts[j][1],
        verts[i][2] - verts[j][2],
      )
      if (Math.abs(d - Math.SQRT1_2) < 0.02) {
        segs.push(verts[i][0], verts[i][1], verts[i][2], verts[j][0], verts[j][1], verts[j][2])
      }
    }
  }
  return new Float32Array(segs)
}

function phaseColorThree(phase: number, out: THREE.Color) {
  const h = (((phase / (2 * Math.PI)) % 1) + 1) % 1
  out.setHSL(h, 0.85, 0.60)
  return out
}

export function BrillouinBlochView({
  onSolveMystery,
  section = 'both',
  initialBondA = 2.352,
  initialClusterN = 8,
  onProgress,
}: {
  onSolveMystery?: (id: string) => void
  section?: 'both' | 'opening' | 'bloch3d'
  initialBondA?: number
  initialClusterN?: 2 | 4 | 8 | 16
  onProgress?: (info: { bondA: number; gapEv: number; clusterN: number; visitedDelta: boolean; visitedMidBand: boolean }) => void
}) {
  // Part A: "Push Atoms Together" state
  const [bondA, setBondA] = useState(initialBondA)
  const [clusterN, setClusterN] = useState<2 | 4 | 8 | 16>(initialClusterN)

  const sweep = useMemo(() => computeBandOpeningSweep(clusterN), [clusterN])
  const clusterNow = useMemo(() => computeClusterLevelsAtSpacing(clusterN, bondA), [clusterN, bondA])
  const bulkNow = useMemo(() => evaluatePeriodicAtBondLength(bondA, 'sp3s*'), [bondA])

  // Part B: Linked 3D Brillouin Zone <-> 3D Diamond Silicon Bloch Wave state
  const [kFrac, setKFrac] = useState<[number, number, number]>([0.81, 0, 0])
  const [bandIdx, setBandIdx] = useState(4)
  const [animating, setAnimating] = useState(true)
  const [visitedDelta, setVisitedDelta] = useState(false)
  const [visitedMidBand, setVisitedMidBand] = useState(false)

  const bloch = useMemo(() => evaluateBlochState3D(kFrac, bandIdx, 'sp3d5s*'), [kFrac, bandIdx])

  // Track discoveries for Mysteries & Topological Steps 5–6
  useEffect(() => {
    if (
      Math.abs(Math.hypot(kFrac[0], kFrac[1], kFrac[2]) - 0.81) < 0.12 &&
      (Math.abs(kFrac[0]) > 0.65 || Math.abs(kFrac[1]) > 0.65 || Math.abs(kFrac[2]) > 0.65)
    ) {
      setVisitedDelta(true)
    }
    if (bloch.vgMagAFs > 2.5) {
      setVisitedMidBand(true)
    }
  }, [kFrac, bloch.vgMagAFs])

  useEffect(() => {
    onProgress?.({ bondA, gapEv: bulkNow.gapEv, clusterN, visitedDelta, visitedMidBand })
    if (onSolveMystery && bondA <= 2.48 && bulkNow.gapEv > 0.9 && visitedDelta) {
      onSolveMystery('push-atoms-gap')
    }
  }, [bondA, bulkNow.gapEv, clusterN, visitedDelta, visitedMidBand, onSolveMystery, onProgress])

  // Refs for dual Three.js viewports (Left: 3D Brillouin Zone, Right: 3D Diamond Bloch Crystal)
  const bzCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const cryCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const blochRef = useRef(bloch)
  blochRef.current = bloch
  const animRef = useRef(animating)
  animRef.current = animating
  // Shared synchronized 3D camera orbit between Reciprocal Space (BZ) & Real-Space Diamond Crystal!
  const orbitRef = useRef({ rotX: 0.22, rotY: 0.52, dragging: false, lastTickMs: performance.now() })

  // Compute linked 1D E(k) ray slice through Γ and current k for tangent slope (v_g) & curvature (1/m*) mini-plot!
  const kNormLen = Math.hypot(kFrac[0], kFrac[1], kFrac[2])
  const rayDir: [number, number, number] =
    kNormLen > 0.03
      ? [kFrac[0] / kNormLen, kFrac[1] / kNormLen, kFrac[2] / kNormLen]
      : [1, 0, 0]
  const rayKey = `${rayDir[0].toFixed(3)},${rayDir[1].toFixed(3)},${rayDir[2].toFixed(3)}`

  const raySlice = useMemo(() => {
    const [ux, uy, uz] = rayDir
    const maxAxis = Math.max(Math.abs(ux), Math.abs(uy), Math.abs(uz), 1e-6)
    const l1 = Math.abs(ux) + Math.abs(uy) + Math.abs(uz)
    // Exact distance from Γ to the First BZ Truncated Octahedron boundary along ±rayDir
    const sMax = Math.min(1 / maxAxis, 1.5 / Math.max(1e-6, l1))
    const prim = getSharedPrimCell()
    const vbmRaw = bloch.vbmRawEv
    const nPts = 37
    const sVals: number[] = []
    const vbEv: number[] = []
    const cbEv: number[] = []
    const activeEv: number[] = []
    for (let i = 0; i < nPts; i++) {
      const s = -sMax + (2 * sMax * i) / (nPts - 1)
      sVals.push(s)
      const H = buildHamiltonian(prim, {
        modelId: 'sp3d5s*',
        k: [s * ux * TWO_PI_OVER_A, s * uy * TWO_PI_OVER_A, s * uz * TWO_PI_OVER_A],
      })
      const evals = eighHermitian(H.Hre, H.Him, H.N).values
      vbEv.push(evals[3] - vbmRaw)
      cbEv.push(evals[4] - vbmRaw)
      activeEv.push(evals[Math.max(0, Math.min(H.N - 1, bandIdx))] - vbmRaw)
    }
    let rayLabel = 'X [100]'
    if (Math.abs(uy) > 0.92) rayLabel = 'X_y [010]'
    else if (Math.abs(uz) > 0.92) rayLabel = 'X_z [001]'
    else if (Math.abs(Math.abs(ux) - Math.abs(uy)) < 0.08 && Math.abs(Math.abs(uy) - Math.abs(uz)) < 0.08) {
      rayLabel = 'L [111]'
    } else if (Math.abs(ux) < 0.96) {
      rayLabel = `[${ux.toFixed(1)},${uy.toFixed(1)},${uz.toFixed(1)}]`
    }
    return { sMax, sVals, vbEv, cbEv, activeEv, rayLabel, dir: [ux, uy, uz] as [number, number, number] }
  }, [rayKey, bandIdx, bloch.vbmRawEv])

  // Exact central-difference tangent slope (v_g,∥) & curvature (d²E/dk² → m_∥*/m₀) at current k along the ray
  const rayKinematics = useMemo(() => {
    const [ux, uy, uz] = raySlice.dir
    const sCur = kFrac[0] * ux + kFrac[1] * uy + kFrac[2] * uz
    const prim = getSharedPrimCell()
    const dsF = 0.02
    const dkInvA = dsF * TWO_PI_OVER_A
    const evalAt = (s: number) => {
      const H = buildHamiltonian(prim, {
        modelId: 'sp3d5s*',
        k: [s * ux * TWO_PI_OVER_A, s * uy * TWO_PI_OVER_A, s * uz * TWO_PI_OVER_A],
      })
      return eighHermitian(H.Hre, H.Him, H.N).values[Math.max(0, Math.min(H.N - 1, bandIdx))] - bloch.vbmRawEv
    }
    const e0 = evalAt(sCur)
    const eP = evalAt(sCur + dsF)
    const eM = evalAt(sCur - dsF)
    const dEdkInvA = (eP - eM) / (2 * dkInvA) // eV·Å
    const d2Edk2 = (eP - 2 * e0 + eM) / (dkInvA * dkInvA) // eV·Å²
    const vgParAFs = dEdkInvA / HBAR_EV_FS
    const invMassRatio = d2Edk2 / HBAR2_OVER_M0_EV_A2 // m₀ / m*
    const mEffRatio = Math.abs(invMassRatio) > 1e-3 ? 1 / invMassRatio : Math.sign(invMassRatio || 1) * 999
    return { sCur, e0, dEdkInvA, d2Edk2, vgParAFs, invMassRatio, mEffRatio }
  }, [kFrac, bandIdx, raySlice, bloch.vbmRawEv])

  // ---- 3D Viewport 1: Silicon First Brillouin Zone (Truncated Octahedron + 6 Δ-Valleys + k-vector) ----
  useEffect(() => {
    const cvs = bzCanvasRef.current
    if (!cvs) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas: cvs, antialias: true, alpha: true })
    } catch {
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(cvs.width, cvs.height, false)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#090d17')
    const camera = new THREE.PerspectiveCamera(38, cvs.width / cvs.height, 0.1, 50)
    camera.position.set(2.35, 1.65, 2.55)
    camera.lookAt(0, 0, 0)

    scene.add(new THREE.AmbientLight(0xffffff, 0.65))
    const dl = new THREE.DirectionalLight(0xcceeff, 1.0)
    dl.position.set(4, 6, 5)
    scene.add(dl)

    const root = new THREE.Group()
    scene.add(root)

    // Wireframe Truncated Octahedron edges
    const edgeGeo = new THREE.BufferGeometry()
    edgeGeo.setAttribute('position', new THREE.BufferAttribute(buildTruncatedOctahedronEdges(), 3))
    const edges = new THREE.LineSegments(
      edgeGeo,
      new THREE.LineBasicMaterial({ color: 0x6283c4, transparent: true, opacity: 0.85 }),
    )
    root.add(edges)

    // Coordinate axes (kx, ky, kz)
    const mkAxis = (dir: [number, number, number], col: number) => {
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-dir[0], -dir[1], -dir[2]),
        new THREE.Vector3(dir[0], dir[1], dir[2]),
      ])
      root.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.35 })))
    }
    mkAxis([1.22, 0, 0], 0xff7a90)
    mkAxis([0, 1.22, 0], 0x60f0c8)
    mkAxis([0, 0, 1.22], 0x74a9ff)

    // Silicon's 6 Equivalent Ellipsoidal Conduction-Band Δ-Valleys (at ±0.81 X along x, y, z!)
    // Longitudinal mass m_l* = 0.92 m0 > transverse m_t* = 0.19 m0 => elongated ellipsoid along valley axis!
    const valleyGeo = new THREE.SphereGeometry(1, 20, 14)
    const valleyMat = new THREE.MeshPhongMaterial({
      color: 0x55f5de,
      emissive: 0x10494c,
      transparent: true,
      opacity: 0.62,
      shininess: 80,
    })
    const valleyDirs: Array<[number, number, number]> = [
      [0.81, 0, 0],
      [-0.81, 0, 0],
      [0, 0.81, 0],
      [0, -0.81, 0],
      [0, 0, 0.81],
      [0, 0, -0.81],
    ]
    for (const [vx, vy, vz] of valleyDirs) {
      const m = new THREE.Mesh(valleyGeo, valleyMat)
      m.position.set(vx, vy, vz)
      // Prolate ellipsoid: sqrt(m_l / m_t) ≈ 2.2 elongation along valley axis!
      m.scale.set(vx ? 0.19 : 0.085, vy ? 0.19 : 0.085, vz ? 0.19 : 0.085)
      root.add(m)
    }

    // Center Gamma valence-band hole sphere (Γ)
    const gammaMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 18, 14),
      new THREE.MeshPhongMaterial({ color: 0xf468a2, emissive: 0x4b122a, transparent: true, opacity: 0.78 }),
    )
    root.add(gammaMesh)

    // Glowing active k-cursor sphere & arrow from Γ -> k
    const cursorSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffd166 }),
    )
    root.add(cursorSphere)

    const kLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.81, 0, 0),
    ])
    const kLine = new THREE.Line(kLineGeo, new THREE.LineBasicMaterial({ color: 0xffd166 }))
    root.add(kLine)

    // Group velocity vector v_g arrow originating at k!
    const vgArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 0, 0),
      0.3,
      0x66ff99,
      0.1,
      0.06,
    )
    root.add(vgArrow)

    // Synchronized drag-orbit interaction shared with 3D Crystal canvas
    let localDrag = false
    let lx = 0
    let ly = 0
    const onDown = (e: PointerEvent) => {
      localDrag = true
      orbitRef.current.dragging = true
      lx = e.clientX
      ly = e.clientY
    }
    const onMove = (e: PointerEvent) => {
      if (!localDrag) return
      orbitRef.current.rotY += (e.clientX - lx) * 0.01
      orbitRef.current.rotX = Math.max(-1.2, Math.min(1.2, orbitRef.current.rotX + (e.clientY - ly) * 0.01))
      lx = e.clientX
      ly = e.clientY
    }
    const onUp = () => {
      if (localDrag) {
        localDrag = false
        orbitRef.current.dragging = false
      }
    }
    cvs.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)

    let raf = 0
    const render = () => {
      const now = performance.now()
      const dtSec = Math.min(0.05, (now - orbitRef.current.lastTickMs) / 1000)
      orbitRef.current.lastTickMs = now
      if (!orbitRef.current.dragging && animRef.current) {
        orbitRef.current.rotY += dtSec * 0.16
      }
      root.rotation.set(orbitRef.current.rotX, orbitRef.current.rotY, 0)

      const b = blochRef.current
      const [kx, ky, kz] = b.kFrac
      cursorSphere.position.set(kx, ky, kz)
      const posAttr = kLineGeo.getAttribute('position') as THREE.BufferAttribute
      posAttr.setXYZ(1, kx, ky, kz)
      posAttr.needsUpdate = true

      const [vx, vy, vz] = b.vgAFs
      const vMag = Math.hypot(vx, vy, vz)
      if (vMag > 0.15) {
        vgArrow.visible = true
        vgArrow.position.set(kx, ky, kz)
        vgArrow.setDirection(new THREE.Vector3(vx / vMag, vy / vMag, vz / vMag))
        vgArrow.setLength(Math.min(0.65, 0.12 + vMag * 0.045), 0.1, 0.055)
      } else {
        vgArrow.visible = false
      }

      renderer.render(scene, camera)
      raf = requestAnimationFrame(render)
    }
    raf = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(raf)
      cvs.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      renderer.dispose()
    }
  }, [])

  // ---- 3D Viewport 2: Animated 3D Diamond-Cubic Crystal Complex Bloch Wave ψ_{nk}(r,t) ----
  useEffect(() => {
    const cvs = cryCanvasRef.current
    if (!cvs) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas: cvs, antialias: true, alpha: true })
    } catch {
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(cvs.width, cvs.height, false)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#090d17')
    const camera = new THREE.PerspectiveCamera(40, cvs.width / cvs.height, 0.1, 100)
    // Match exact viewing direction ratio of BZ camera (2.35, 1.65, 2.55) so reciprocal & real axes align 1:1!
    camera.position.set(14.8, 10.4, 16.05)
    camera.lookAt(0, 0, 0)

    scene.add(new THREE.AmbientLight(0xffffff, 0.62))
    const dl = new THREE.DirectionalLight(0xdaf0ff, 1.05)
    dl.position.set(10, 14, 12)
    scene.add(dl)

    const root = new THREE.Group()
    scene.add(root)

    // 2x2x2 conventional diamond-cubic Silicon crystal (64 atoms, centered at origin!)
    const lat = buildDiamondLattice({ cellType: 'conventional', size: [2, 2, 2], bc: 'OBC' })
    const halfBox = SI_LATTICE_CONST_A // 2*a / 2 = a_Si = 5.431 Å
    const atoms = lat.atoms.map((a: { x: number; y: number; z: number; sublattice?: number; id: number }) => ({
      x: a.x - halfBox,
      y: a.y - halfBox,
      z: a.z - halfBox,
      sub: a.sublattice ?? (a.id % 2),
    }))

    // Tetrahedral covalent bond network
    const bondPts: number[] = []
    for (const b of lat.bonds) {
      const a1 = atoms[b.i]
      const a2 = atoms[b.j]
      if (Math.hypot(a1.x - a2.x, a1.y - a2.y, a1.z - a2.z) < 2.8) {
        bondPts.push(a1.x, a1.y, a1.z, a2.x, a2.y, a2.z)
      }
    }
    const bondGeo = new THREE.BufferGeometry()
    bondGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bondPts), 3))
    root.add(
      new THREE.LineSegments(
        bondGeo,
        new THREE.LineBasicMaterial({ color: 0x3b4d78, transparent: true, opacity: 0.65 }),
      ),
    )

    // Instanced atoms colored & pulse-modulated by live complex Bloch wave ψ_{nk}(r, t)!
    const nAt = atoms.length
    const atomGeo = new THREE.SphereGeometry(0.46, 16, 12)
    const atomMat = new THREE.MeshPhongMaterial({ color: 0xffffff, shininess: 70 })
    const inst = new THREE.InstancedMesh(atomGeo, atomMat, nAt)
    root.add(inst)

    // Translucent constant-phase wavefront plane (marches at true v_g when propagating, FREEZES as a standing plane when |v_g| ≈ 0!)
    const wavePlaneMat = new THREE.MeshBasicMaterial({
      color: 0x55f5de,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const wavePlane = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 11.5), wavePlaneMat)
    root.add(wavePlane)

    // Real-space Group Velocity arrow v_g!
    const vgArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 0, 0),
      4.0,
      0x66ff99,
      0.9,
      0.5,
    )
    root.add(vgArrow)

    let localDrag = false
    let lx = 0
    let ly = 0
    const onDown = (e: PointerEvent) => {
      localDrag = true
      orbitRef.current.dragging = true
      lx = e.clientX
      ly = e.clientY
    }
    const onMove = (e: PointerEvent) => {
      if (!localDrag) return
      orbitRef.current.rotY += (e.clientX - lx) * 0.01
      orbitRef.current.rotX = Math.max(-1.2, Math.min(1.2, orbitRef.current.rotX + (e.clientY - ly) * 0.01))
      lx = e.clientX
      ly = e.clientY
    }
    const onUp = () => {
      if (localDrag) {
        localDrag = false
        orbitRef.current.dragging = false
      }
    }
    cvs.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)

    const dummy = new THREE.Object3D()
    const tmpCol = new THREE.Color()
    let standingTime = 0
    let travelPhase = 0
    let planeOffset = 0
    let lastFrameMs = performance.now()
    let raf = 0

    const render = () => {
      const now = performance.now()
      const dt = Math.min(0.05, (now - lastFrameMs) / 1000)
      lastFrameMs = now

      // Sync exact orbit orientation with the 3D Brillouin Zone!
      root.rotation.set(orbitRef.current.rotX, orbitRef.current.rotY, 0)

      const b = blochRef.current
      const [kx, ky, kz] = b.kInvA
      const kMag = Math.hypot(kx, ky, kz)
      const [vx, vy, vz] = b.vgAFs
      const vMag = Math.hypot(vx, vy, vz)
      // Projection of true group velocity v_g onto wavevector direction k̂ (drives wavefront translation!)
      const vAlongK = kMag > 0.05 ? (vx * kx + vy * ky + vz * kz) / kMag : 0
      const isStanding = vMag < 0.25
      const travelWeight = Math.max(0, Math.min(1, (vMag - 0.12) / 0.85))

      if (animRef.current) {
        standingTime += dt * 3.8
        // Advance traveling phase & wavefront plane strictly proportional to actual group velocity v_g!
        // When |v_g| ≈ 0 (Δ-Valley, X-Edge Bragg standing wave, Γ), vAlongK ≈ 0 so the wave genuinely freezes in place!
        if (!isStanding) {
          travelPhase += dt * vAlongK * 0.95
          planeOffset = ((((planeOffset + dt * vAlongK * 0.85) + 5) % 10) + 10) % 10 - 5
        } else {
          // Ease standing-wave nodal plane smoothly to center and hold stationary
          planeOffset *= 0.88
        }
      }

      // Update each atom: true standing wave cos(k·r + φ)cos(ωt) when v_g ≈ 0, smoothly blending to traveling wave!
      const cosStand = Math.cos(standingTime)
      const standSignShift = cosStand < 0 ? Math.PI : 0
      for (let i = 0; i < nAt; i++) {
        const at = atoms[i]
        const sub = at.sub === 0 ? b.sublatticeA : b.sublatticeB
        const spatialPhase = kx * at.x + ky * at.y + kz * at.z + sub.phaseRad
        const reStand = Math.cos(spatialPhase) * cosStand
        const reTravel = Math.cos(spatialPhase - travelPhase)
        const reAmp = (1 - travelWeight) * reStand + travelWeight * reTravel
        const radiusScale = 0.60 + 0.58 * Math.abs(reAmp) * (0.7 + 0.6 * sub.weight)
        dummy.position.set(at.x, at.y, at.z)
        dummy.scale.setScalar(radiusScale)
        dummy.updateMatrix()
        inst.setMatrixAt(i, dummy.matrix)
        const displayPhase = isStanding
          ? spatialPhase + standSignShift
          : spatialPhase - travelPhase
        inst.setColorAt(i, phaseColorThree(displayPhase, tmpCol))
      }
      inst.instanceMatrix.needsUpdate = true
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true

      // Wavefront plane: sweeps along v_g when propagating, FREEZES and pulses in place at standing-wave extrema!
      if (kMag > 0.05) {
        wavePlane.visible = true
        const dir = new THREE.Vector3(kx / kMag, ky / kMag, kz / kMag)
        wavePlane.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir)
        wavePlane.position.copy(dir).multiplyScalar(planeOffset)
        if (isStanding) {
          wavePlaneMat.color.setHex(0xffbe6b)
          wavePlaneMat.opacity = 0.08 + 0.14 * Math.abs(cosStand)
        } else {
          wavePlaneMat.color.setHex(0x55f5de)
          wavePlaneMat.opacity = 0.16
        }
      } else {
        wavePlane.visible = false
      }

      // Group velocity arrow v_g in real space
      if (vMag > 0.15) {
        vgArrow.visible = true
        vgArrow.setDirection(new THREE.Vector3(vx / vMag, vy / vMag, vz / vMag))
        vgArrow.setLength(Math.min(5.8, 1.5 + vMag * 0.35), 0.9, 0.5)
      } else {
        vgArrow.visible = false
      }

      renderer.render(scene, camera)
      raf = requestAnimationFrame(render)
    }
    raf = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(raf)
      cvs.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      renderer.dispose()
    }
  }, [])

  // SVG plot helpers for "Push Atoms Together" band-opening & live E(k)
  const openSvg = useMemo(() => {
    const W = 380
    const H = 205
    const pL = 36
    const pR = 14
    const pT = 14
    const pB = 26
    const dMin = 2.15
    const dMax = 6.0
    const eMin = -11
    const eMax = 9
    // Left = 6.0 Å (isolated atoms), Right = 2.15 Å (compressed crystal) so dragging right pushes atoms together!
    const px = (d: number) => pL + ((dMax - d) / (dMax - dMin)) * (W - pL - pR)
    const py = (e: number) => pT + ((eMax - e) / (eMax - eMin)) * (H - pT - pB)
    return { W, H, pL, pR, pT, pB, px, py }
  }, [])

  const dispSvg = useMemo(() => {
    const W = 360
    const H = 205
    const pL = 36
    const pR = 12
    const pT = 14
    const pB = 26
    const eMin = -11
    const eMax = 9
    const px = (u: number) => pL + u * (W - pL - pR)
    const py = (e: number) => pT + ((eMax - e) / (eMax - eMin)) * (H - pT - pB)
    return { W, H, pL, pR, pT, pB, px, py }
  }, [])

  return (
    <div className="sciBuilderWrap">
      {/* PART 1: PUSH ATOMS TOGETHER -> BANDGAP OPENING */}
      {section !== 'bloch3d' && <div className="sciCard">
        <div className="sciPlotHead">
          <div>
            <strong>
              {section === 'both' ? '1. ' : ''}Push Silicon Atoms Together · Orbital Hybridization &amp; Bandgap Opening
            </strong>
            <span className="sciSubline">
              Slide interatomic spacing from 6.0 Å (isolated 3s/3p atomic lines) down to 2.35 Å
              (equilibrium diamond Silicon) to watch sp³ bands form and the 1.12 eV bandgap open live!
            </span>
          </div>
          <div className="sciMetricPills">
            <div>
              <span>Si–Si Spacing d</span>
              <strong>{bondA.toFixed(3)} Å</strong>
            </div>
            <div>
              <span>Bulk sp³s* Gap</span>
              <strong style={{ color: bulkNow.gapEv > 0.9 ? '#5ef5d8' : '#ffbe6b' }}>
                {bulkNow.gapEv.toFixed(3)} eV
              </strong>
            </div>
            <div>
              <span>{clusterN}-Atom Gap</span>
              <strong>{clusterNow.homoLumoGapEv.toFixed(2)} eV</strong>
            </div>
          </div>
        </div>

        <div className="sciTwoCol">
          <div className="sciPlotCard">
            <div className="sciPlotHead">
              <strong>Discrete Levels → Continuous Bands (N = {clusterN} Atoms)</strong>
              <div className="sciSegBtns">
                {([2, 4, 8, 16] as const).map((n) => (
                  <button
                    key={n}
                    className={clusterN === n ? 'on' : ''}
                    onClick={() => setClusterN(n)}
                  >
                    {n} Atoms
                  </button>
                ))}
              </div>
            </div>
            <svg viewBox={`0 0 ${openSvg.W} ${openSvg.H}`} className="sciSvgPlot">
              {/* Bulk sp3s* shaded valence/conduction envelopes */}
              <polygon
                points={[
                  ...sweep.spacingsA.map((d, i) => `${openSvg.px(d).toFixed(1)},${openSvg.py(sweep.bulkVbm[i]).toFixed(1)}`),
                  ...sweep.spacingsA.slice().reverse().map((d) => `${openSvg.px(d).toFixed(1)},${openSvg.py(-10.5).toFixed(1)}`),
                ].join(' ')}
                fill="rgba(244, 104, 162, 0.10)"
              />
              <polygon
                points={[
                  ...sweep.spacingsA.map((d, i) => `${openSvg.px(d).toFixed(1)},${openSvg.py(sweep.bulkCbm[i]).toFixed(1)}`),
                  ...sweep.spacingsA.slice().reverse().map((d) => `${openSvg.px(d).toFixed(1)},${openSvg.py(8.5).toFixed(1)}`),
                ].join(' ')}
                fill="rgba(85, 245, 222, 0.09)"
              />
              {/* Discrete N-atom cluster occupied (rose) & unoccupied (cyan) tracks */}
              {sweep.occupiedTracks.map((tr, ti) => (
                <path
                  key={`o-${ti}`}
                  d={tr.map((e, i) => `${i ? 'L' : 'M'}${openSvg.px(sweep.spacingsA[i]).toFixed(1)} ${openSvg.py(e).toFixed(1)}`).join(' ')}
                  fill="none"
                  stroke="#f468a2"
                  strokeWidth={1.35}
                  opacity={0.82}
                />
              ))}
              {sweep.unoccupiedTracks.map((tr, ti) => (
                <path
                  key={`u-${ti}`}
                  d={tr.map((e, i) => `${i ? 'L' : 'M'}${openSvg.px(sweep.spacingsA[i]).toFixed(1)} ${openSvg.py(e).toFixed(1)}`).join(' ')}
                  fill="none"
                  stroke="#55f5de"
                  strokeWidth={1.35}
                  opacity={0.82}
                />
              ))}
              {/* Equilibrium Si line (2.352 Å) */}
              <line
                x1={openSvg.px(2.352)}
                y1={openSvg.pT}
                x2={openSvg.px(2.352)}
                y2={openSvg.H - openSvg.pB}
                stroke="#ffbe6b"
                strokeDasharray="3 3"
                strokeWidth={1.1}
              />
              <text x={openSvg.px(2.352) - 4} y={openSvg.pT + 10} textAnchor="end" fill="#ffbe6b" fontSize="8.5">
                Si eq (2.35 Å)
              </text>
              {/* Active spacing cursor */}
              <line
                x1={openSvg.px(bondA)}
                y1={openSvg.pT}
                x2={openSvg.px(bondA)}
                y2={openSvg.H - openSvg.pB}
                stroke="#ffffff"
                strokeWidth={1.8}
              />
              {/* Atomic labels on left */}
              <text x={openSvg.pL + 4} y={openSvg.py(1.72) - 4} fill="#55f5de" fontSize="8.5">
                3p (+1.72 eV)
              </text>
              <text x={openSvg.pL + 4} y={openSvg.py(-4.2) + 11} fill="#f468a2" fontSize="8.5">
                3s (−4.20 eV)
              </text>
              <line x1={openSvg.pL} y1={openSvg.H - openSvg.pB} x2={openSvg.W - openSvg.pR} y2={openSvg.H - openSvg.pB} stroke="#363e5c" />
              <line x1={openSvg.pL} y1={openSvg.pT} x2={openSvg.pL} y2={openSvg.H - openSvg.pB} stroke="#363e5c" />
              <text x={openSvg.W / 2} y={openSvg.H - 6} textAnchor="middle" fill="#8f98b8" fontSize="9">
                ← Isolated Atoms (6.0 Å) ··· Push Together → Crystal (2.35 Å)
              </text>
            </svg>
          </div>

          <div className="sciPlotCard">
            <div className="sciPlotHead">
              <strong>Live Bulk Silicon E(k) at d = {bondA.toFixed(2)} Å</strong>
              <code>Scale (d₀/d)² = {bulkNow.scale.toFixed(2)}×</code>
            </div>
            <svg viewBox={`0 0 ${dispSvg.W} ${dispSvg.H}`} className="sciSvgPlot">
              {/* Shaded bandgap between VBM and CBM */}
              {bulkNow.gapEv > 0.05 && (
                <rect
                  x={dispSvg.pL}
                  y={dispSvg.py(bulkNow.cbmEv)}
                  width={dispSvg.W - dispSvg.pL - dispSvg.pR}
                  height={Math.max(1, dispSvg.py(bulkNow.vbmEv) - dispSvg.py(bulkNow.cbmEv))}
                  fill="rgba(255, 190, 107, 0.14)"
                />
              )}
              {bulkNow.ticks.map((tk, i) => (
                <g key={i}>
                  <line
                    x1={dispSvg.px(tk.u)}
                    y1={dispSvg.pT}
                    x2={dispSvg.px(tk.u)}
                    y2={dispSvg.H - dispSvg.pB}
                    stroke="#28314d"
                  />
                  <text x={dispSvg.px(tk.u)} y={dispSvg.H - 10} textAnchor="middle" fill="#9ba5c7" fontSize="9.5">
                    {tk.label}
                  </text>
                </g>
              ))}
              {Array.from({ length: 8 }, (_, bi) => (
                <path
                  key={bi}
                  d={bulkNow.path
                    .map((pt, i) => `${i ? 'L' : 'M'}${dispSvg.px(pt.u).toFixed(1)} ${dispSvg.py(pt.bands[bi]).toFixed(1)}`)
                    .join(' ')}
                  fill="none"
                  stroke={bi < 4 ? '#f468a2' : '#55f5de'}
                  strokeWidth={bi === 3 || bi === 4 ? 2.1 : 1.15}
                  opacity={bi === 3 || bi === 4 ? 1 : 0.7}
                />
              ))}
              <line x1={dispSvg.pL} y1={dispSvg.H - dispSvg.pB} x2={dispSvg.W - dispSvg.pR} y2={dispSvg.H - dispSvg.pB} stroke="#363e5c" />
              <line x1={dispSvg.pL} y1={dispSvg.pT} x2={dispSvg.pL} y2={dispSvg.H - dispSvg.pB} stroke="#363e5c" />
              <text x={dispSvg.pL - 5} y={dispSvg.pT + 7} textAnchor="end" fill="#8f98b8" fontSize="8.5">+9</text>
              <text x={dispSvg.pL - 5} y={dispSvg.H - dispSvg.pB} textAnchor="end" fill="#8f98b8" fontSize="8.5">−11</text>
            </svg>
          </div>
        </div>

        <div className="sciSliders" style={{ marginTop: 10 }}>
          <label>
            <span>
              Drag Interatomic Si–Si Bond Spacing d (push atoms from isolated gas → solid silicon crystal!)
              <code>d = {bondA.toFixed(3)} Å</code>
            </span>
            <input
              type="range"
              min={2.15}
              max={6.0}
              step={0.01}
              value={Number((8.15 - bondA).toFixed(2))}
              onChange={(e) => setBondA(Number((8.15 - Number(e.target.value)).toFixed(3)))}
            />
          </label>
        </div>
      </div>}

      {/* PART 2: LINKED 3D FIRST BRILLOUIN ZONE <-> 3D ANIMATED BLOCH WAVE */}
      {section !== 'opening' && <div className="sciCard">
        <div className="sciPlotHead">
          <div>
            <strong>
              {section === 'both' ? '2. ' : ''}Linked 3D Reciprocal Space (Brillouin Zone) ↔ Real-Space Diamond Bloch Wave
            </strong>
            <span className="sciSubline">
              Every point k inside Silicon’s Truncated Octahedron Brillouin Zone corresponds to a live
              3D phase wave ψ_nk(r,t) = u_nk(r) e^(i(k·r − ωt)) across the diamond lattice. Cyan
              ellipsoids are Silicon’s 6 conduction Δ-valleys!
            </span>
          </div>
          <div className="sciBtnRow">
            <button className="sciPrimaryBtn" onClick={() => setAnimating((v) => !v)}>
              {animating ? <Pause size={13} /> : <Play size={13} />}
              {animating ? 'Pause Wave' : 'Animate Wave'}
            </button>
          </div>
        </div>

        <div className="sciSegBtns" style={{ marginBottom: 10 }}>
          {K_PRESETS.map((kp) => {
            const isSel =
              Math.hypot(
                kFrac[0] - kp.kFrac[0],
                kFrac[1] - kp.kFrac[1],
                kFrac[2] - kp.kFrac[2],
              ) < 0.04 && bandIdx === kp.band
            return (
              <button
                key={kp.label}
                className={isSel ? 'on' : ''}
                title={kp.desc}
                onClick={() => {
                  setKFrac(kp.kFrac)
                  setBandIdx(kp.band)
                }}
              >
                {kp.label}
              </button>
            )
          })}
        </div>

        <div className="sciTwoCol">
          <div className="sciPlotCard">
            <div className="sciPlotHead">
              <strong>3D First Brillouin Zone (k-Space · Synced Orbit)</strong>
              <code>k = ({kFrac[0].toFixed(2)}, {kFrac[1].toFixed(2)}, {kFrac[2].toFixed(2)}) 2π/a</code>
            </div>
            <canvas ref={bzCanvasRef} width={440} height={295} className="sciThreeCanvas" />
            <div className="sciReadoutStrip">
              <span>Cyan ellipsoids: <code>6 Si Δ-valleys</code></span>
              <span>Gold dot: <code>active k</code></span>
              <span>Green arrow: <code>v_g = ∇_k E/ħ</code></span>
            </div>
          </div>

          <div className="sciPlotCard">
            <div className="sciPlotHead">
              <strong>3D Diamond Silicon Crystal · Live Bloch Wave ψ_nk(r,t)</strong>
              <code>
                E = {bloch.energyEv.toFixed(3)} eV · |v_g| = {bloch.vgMagAFs.toFixed(2)} Å/fs
              </code>
            </div>
            <canvas ref={cryCanvasRef} width={440} height={295} className="sciThreeCanvas" />
            <div className="sciReadoutStrip">
              <span>Band: <code>{bandIdx < 4 ? `Valence #${bandIdx + 1}` : `Conduction #${bandIdx - 3}`}</code></span>
              <span>s/p character: <code>{(bloch.sublatticeA.sWeight * 100).toFixed(0)}% s / {(bloch.sublatticeA.pWeight * 100).toFixed(0)}% p</code></span>
              <span>{bloch.vgMagAFs < 0.25 ? '⚡ Standing Wave (v_g ≈ 0)' : 'Propagating Wave'}</span>
            </div>
          </div>
        </div>

        {/* Linked E(k) Ray Mini-Plot: Visualizes Exact Tangent Slope (v_g) & Curvature (1/m*) at Active k! */}
        {(() => {
          const W = 740
          const H = 132
          const pL = 44
          const pR = 16
          const pT = 14
          const pB = 26
          const { sMax, sVals, vbEv, cbEv, activeEv, rayLabel } = raySlice
          const { sCur, e0, dEdkInvA, d2Edk2, vgParAFs, mEffRatio } = rayKinematics
          let eLo = Infinity
          let eHi = -Infinity
          for (let i = 0; i < sVals.length; i++) {
            eLo = Math.min(eLo, vbEv[i], cbEv[i], activeEv[i])
            eHi = Math.max(eHi, vbEv[i], cbEv[i], activeEv[i])
          }
          eLo = Math.max(-5.5, eLo - 0.5)
          eHi = Math.min(6.5, eHi + 0.5)
          const px = (s: number) => pL + ((s + sMax) / Math.max(1e-6, 2 * sMax)) * (W - pL - pR)
          const py = (e: number) => pT + ((eHi - Math.max(eLo, Math.min(eHi, e))) / Math.max(0.5, eHi - eLo)) * (H - pT - pB)

          const mkCurve = (arr: number[]) =>
            arr.map((e, i) => `${i ? 'L' : 'M'}${px(sVals[i]).toFixed(1)} ${py(e).toFixed(1)}`).join(' ')

          // Tangent line segment centered at sCur: ΔE = (dE/dk) * Δk
          const dsTan = sMax * 0.22
          const dEtan = dEdkInvA * (dsTan * TWO_PI_OVER_A)
          const x1 = px(Math.max(-sMax, sCur - dsTan))
          const y1 = py(e0 - dEtan * ((sCur - Math.max(-sMax, sCur - dsTan)) / dsTan))
          const x2 = px(Math.min(sMax, sCur + dsTan))
          const y2 = py(e0 + dEtan * ((Math.min(sMax, sCur + dsTan) - sCur) / dsTan))

          // Local parabolic curvature osculating arc: E_par(s) = e0 + E'*dk + 0.5*E''*dk^2
          const dsCurv = sMax * 0.24
          const curvPts: string[] = []
          for (let j = -8; j <= 8; j++) {
            const s = Math.max(-sMax, Math.min(sMax, sCur + (j / 8) * dsCurv))
            const dk = (s - sCur) * TWO_PI_OVER_A
            const ePar = e0 + dEdkInvA * dk + 0.5 * d2Edk2 * dk * dk
            curvPts.push(`${j === -8 ? 'M' : 'L'}${px(s).toFixed(1)} ${py(ePar).toFixed(1)}`)
          }
          const isInflect = Math.abs(mEffRatio) > 30 || !Number.isFinite(mEffRatio)
          const curvColor = isInflect ? '#ffbe6b' : mEffRatio > 0 ? '#55f5de' : '#f468a2'

          return (
            <div className="sciPlotCard" style={{ marginTop: 10 }}>
              <div className="sciPlotHead">
                <strong>Linked E(k) Slice (−{rayLabel} ↔ Γ ↔ +{rayLabel}) · Tangent Slope v_g &amp; Curvature 1/m*</strong>
                <div className="sciLegendRow">
                  <span style={{ color: '#66ff99' }}>━ Tangent v_g,∥ = {vgParAFs >= 0 ? '+' : ''}{vgParAFs.toFixed(2)} Å/fs</span>
                  <span style={{ color: curvColor }}>
                    ┄ Curvature m_∥* = {isInflect ? '±∞' : `${mEffRatio >= 0 ? '+' : ''}${mEffRatio.toFixed(2)} m₀`}
                  </span>
                </div>
              </div>
              <svg viewBox={`0 0 ${W} ${H}`} className="sciSvgPlot">
                {/* Horizontal eV ticks */}
                {[eLo, 0, 1.12, eHi].filter((v, idx, a) => v >= eLo && v <= eHi && (idx === 0 || Math.abs(v - a[idx - 1]) > 0.45)).map((ev, ti) => (
                  <g key={ti}>
                    <line x1={pL} y1={py(ev)} x2={W - pR} y2={py(ev)} stroke={Math.abs(ev) < 0.05 ? '#354165' : '#1b2238'} strokeDasharray={Math.abs(ev - 1.12) < 0.05 ? '3 3' : undefined} />
                    <text x={pL - 5} y={py(ev) + 3} textAnchor="end" fill="#8f98b8" fontSize="8.5">{ev.toFixed(1)}</text>
                  </g>
                ))}
                {/* Center Γ vertical line */}
                <line x1={px(0)} y1={pT} x2={px(0)} y2={H - pB} stroke="#2a3556" strokeDasharray="3 3" />

                {/* Valence top & Conduction bottom bands */}
                <path d={mkCurve(vbEv)} fill="none" stroke="#f468a2" strokeWidth={bandIdx === 3 ? 2.2 : 1.3} opacity={bandIdx === 3 ? 0.95 : 0.55} />
                <path d={mkCurve(cbEv)} fill="none" stroke="#55f5de" strokeWidth={bandIdx === 4 ? 2.2 : 1.3} opacity={bandIdx === 4 ? 0.95 : 0.55} />
                {bandIdx !== 3 && bandIdx !== 4 && (
                  <path d={mkCurve(activeEv)} fill="none" stroke="#b794ff" strokeWidth={2} />
                )}

                {/* Local Curvature Osculating Parabola (1/m*) */}
                <path d={curvPts.join(' ')} fill="none" stroke={curvColor} strokeWidth={1.8} strokeDasharray="4 3" opacity={0.9} />

                {/* Exact Tangent Slope Vector (v_g = (1/ħ) ∂E/∂k) */}
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#66ff99" strokeWidth={2.4} strokeLinecap="round" />

                {/* Active k point marker */}
                <circle cx={px(sCur)} cy={py(e0)} r={5.2} fill="#ffd166" stroke="#090d17" strokeWidth={1.6} />

                {/* Axes & Labels */}
                <line x1={pL} y1={H - pB} x2={W - pR} y2={H - pB} stroke="#363e5c" />
                <line x1={pL} y1={pT} x2={pL} y2={H - pB} stroke="#363e5c" />
                <text x={pL} y={H - 9} textAnchor="start" fill="#8f98b8" fontSize="8.5">−{rayLabel}</text>
                <text x={px(0)} y={H - 9} textAnchor="middle" fill="#b7c2e2" fontSize="9">Γ (0)</text>
                <text x={W - pR} y={H - 9} textAnchor="end" fill="#8f98b8" fontSize="8.5">+{rayLabel}</text>
                <text x={12} y={(pT + H - pB) / 2} textAnchor="middle" fill="#8f98b8" fontSize="8.5" transform={`rotate(-90 12 ${(pT + H - pB) / 2})`}>E (eV)</text>
              </svg>
            </div>
          )
        })()}

        <div className="sciThreeSliders" style={{ marginTop: 10 }}>
          <label>
            <span>k_x [2π/a] <code>{kFrac[0].toFixed(2)}</code></span>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.02}
              value={kFrac[0]}
              onChange={(e) => setKFrac(clampToFirstBZ([Number(e.target.value), kFrac[1], kFrac[2]]))}
            />
          </label>
          <label>
            <span>k_y [2π/a] <code>{kFrac[1].toFixed(2)}</code></span>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.02}
              value={kFrac[1]}
              onChange={(e) => setKFrac(clampToFirstBZ([kFrac[0], Number(e.target.value), kFrac[2]]))}
            />
          </label>
          <label>
            <span>k_z [2π/a] <code>{kFrac[2].toFixed(2)}</code></span>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.02}
              value={kFrac[2]}
              onChange={(e) => setKFrac(clampToFirstBZ([kFrac[0], kFrac[1], Number(e.target.value)]))}
            />
          </label>
        </div>
      </div>}
    </div>
  )
}
