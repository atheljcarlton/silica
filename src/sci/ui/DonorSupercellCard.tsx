// Wave 2C: 216-Atom (3x3x3 Diamond Cubic) Phosphorus Donor Bohr-Radius Visualizer
//
// Shows why an isolated Phosphorus donor in real Silicon has a ~21 Å Bohr radius spanning >100
// Silicon atoms (E_b = 45.5 meV), contrasting the small-cell periodic Mott limit!
// Runs immediately in browser via anisotropic 6-valley Kohn-Luttinger envelope AND upgrades
// on demand to exact 216-atom (1080×1080 CSR) sparse sp³s* ARPACK eigsh via backend/server.py!

import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Cpu } from 'lucide-react'
import { computeDonor216Browser, type DonorSupercellResult } from '../physics/bandFormation'
import { checkPythonBackend, solveDonorSupercellWithPython } from '../backends/pythonClient'

export function DonorSupercellCard() {
  const [species, setSpecies] = useState<'P' | 'B'>('P')
  const browserResult = useMemo(() => computeDonor216Browser(species), [species])
  const [pyResult, setPyResult] = useState<DonorSupercellResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [pyMsg, setPyMsg] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const result = pyResult ?? browserResult

  const selectSpecies = (sp: 'P' | 'B') => {
    setSpecies(sp)
    setPyResult(null)
    setPyMsg(null)
  }

  const runPythonArpack = async (sp: 'P' | 'B') => {
    setBusy(true)
    setPyMsg(null)
    const health = await checkPythonBackend()
    if (!health.online) {
      setPyMsg('Python backend offline — run `python backend/server.py` for exact 1080×1080 ARPACK eigsh.')
      setBusy(false)
      return
    }
    const res = await solveDonorSupercellWithPython(sp, 3)
    if (res && Array.isArray(res.atoms)) {
      setPyResult(res)
      setPyMsg(`Solved exact ${res.dim}×${res.dim} sparse sp³s* ARPACK (${res.nnz?.toLocaleString()} nnz) in ${res.solveTimeMs.toFixed(0)} ms!`)
    } else {
      setPyMsg('Sparse ARPACK solve returned no data.')
    }
    setBusy(false)
  }

  // Render 3D open-boundary dopant cloud colored & sized by |ψ(r)|² with pointer-drag 3D orbit controls!
  useEffect(() => {
    const cvs = canvasRef.current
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
    const camera = new THREE.PerspectiveCamera(38, cvs.width / cvs.height, 0.1, 160)
    const isSphere = result.backend === 'browser-kohn-luttinger'
    camera.position.set(isSphere ? 28 : 17, isSphere ? 18 : 11.5, isSphere ? 32 : 19)
    camera.lookAt(0, 0, 0)

    scene.add(new THREE.AmbientLight(0xffffff, 0.65))
    const dl = new THREE.DirectionalLight(0xdaf0ff, 1.0)
    dl.position.set(14, 18, 16)
    scene.add(dl)

    const root = new THREE.Group()
    scene.add(root)

    // Translucent bounding wireframe (open sphere for OBC isolated dopant, or 16.3 Å cell for periodic ARPACK)
    if (isSphere) {
      const ringGeo = new THREE.SphereGeometry(15.5, 24, 16)
      root.add(
        new THREE.LineSegments(
          new THREE.WireframeGeometry(ringGeo),
          new THREE.LineBasicMaterial({ color: 0x2b3c64, transparent: true, opacity: 0.22 }),
        ),
      )
    } else {
      const boxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(16.29, 16.29, 16.29))
      root.add(
        new THREE.LineSegments(
          boxEdges,
          new THREE.LineBasicMaterial({ color: 0x324268, transparent: true, opacity: 0.45 }),
        ),
      )
    }

    const atoms = result.atoms
    let maxP = 1e-6
    for (const a of atoms) if (a.prob > maxP) maxP = a.prob

    const geo = new THREE.SphereGeometry(0.45, 14, 10)
    const mat = new THREE.MeshPhongMaterial({ color: 0xffffff, shininess: 65 })
    const inst = new THREE.InstancedMesh(geo, mat, atoms.length)
    const dummy = new THREE.Object3D()
    const col = new THREE.Color()

    for (let i = 0; i < atoms.length; i++) {
      const a = atoms[i]
      const norm = Math.pow(a.prob / maxP, 0.45)
      const rad = a.isDonor ? 1.45 : 0.35 + 1.05 * norm
      dummy.position.set(a.x, a.y, a.z)
      dummy.scale.setScalar(rad)
      dummy.updateMatrix()
      inst.setMatrixAt(i, dummy.matrix)
      if (a.isDonor) {
        col.set(species === 'P' ? '#ffbe6b' : '#ff5e9c')
      } else if (species === 'P') {
        // P donor: dim slate -> luminous cyan/teal electron envelope
        col.setRGB(0.14 + 0.25 * norm, 0.20 + 0.74 * norm, 0.34 + 0.60 * norm)
      } else {
        // B acceptor: dim slate -> luminous rose/violet hole envelope
        col.setRGB(0.24 + 0.68 * norm, 0.14 + 0.28 * norm, 0.34 + 0.56 * norm)
      }
      inst.setColorAt(i, col)
    }
    inst.instanceMatrix.needsUpdate = true
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    root.add(inst)

    // Pointer-drag 3D orbit controls!
    let rotY = 0.45
    let rotX = 0.18
    let dragging = false
    let lx = 0
    let ly = 0
    const onDown = (e: PointerEvent) => {
      dragging = true
      lx = e.clientX
      ly = e.clientY
    }
    const onMove = (e: PointerEvent) => {
      if (!dragging) return
      rotY += (e.clientX - lx) * 0.01
      rotX = Math.max(-1.2, Math.min(1.2, rotX + (e.clientY - ly) * 0.01))
      lx = e.clientX
      ly = e.clientY
    }
    const onUp = () => {
      dragging = false
    }
    cvs.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)

    let raf = 0
    const render = () => {
      if (!dragging) rotY += 0.004
      root.rotation.set(rotX, rotY, 0)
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
  }, [result, species])

  // Radial probability distribution plot P(r) = 4πr²|ψ(r)|² vs shell radius r [0 … 60 Å]
  const W = 390
  const H = 198
  const pL = 42
  const pR = 14
  const pT = 18
  const pB = 32
  const shells = result.radialShells
  const lastShellR = shells[shells.length - 1]?.rA || 15
  const isBrowserOBC = result.backend === 'browser-kohn-luttinger'
  const rMax = isBrowserOBC ? Math.max(60, Math.ceil(lastShellR / 10) * 10) : Math.max(12, Math.ceil(lastShellR))
  let pMax = 1e-4
  for (const s of shells) if (s.totalProb > pMax) pMax = s.totalProb
  const xOf = (r: number) => pL + (Math.min(rMax, Math.max(0, r)) / rMax) * (W - pL - pR)
  const rTicks =
    rMax >= 50
      ? [0, 10, 20, 30, 40, 50, 60].filter((t) => t <= rMax)
      : [0, 0.25, 0.5, 0.75, 1].map((f) => Number((f * rMax).toFixed(1)))
  const barW = Math.max(2.6, Math.min(9.5, ((W - pL - pR) / Math.max(12, shells.length)) * 0.74))
  const bohrX = xOf(result.bohrRadiusA)
  const isP = species === 'P'

  return (
    <div className="sciCard" style={{ margin: '10px 14px' }}>
      <div className="sciPlotHead">
        <div>
          <strong>
            {isP
              ? `Isolated Phosphorus Donor (n-Type) · Open-Boundary Giant Bohr Orbit (~${result.bohrRadiusA.toFixed(1)} Å)`
              : `Isolated Boron Acceptor (p-Type) · Open-Boundary Hole Orbit (~${result.bohrRadiusA.toFixed(1)} Å)`}
          </strong>
          <span className="sciSubline">{result.notes}</span>
        </div>
        <div className="sciBtnRow">
          <div className="sciSegBtns">
            <button className={isP ? 'on' : ''} onClick={() => selectSpecies('P')}>
              P Donor (Group V)
            </button>
            <button className={!isP ? 'on' : ''} onClick={() => selectSpecies('B')}>
              B Acceptor (Group III)
            </button>
          </div>
          <button
            className="sciMiniBtn"
            disabled={busy}
            onClick={() => runPythonArpack(species)}
          >
            <Cpu size={12} /> {busy ? 'Solving ARPACK…' : 'Exact 216-Atom Sparse ARPACK (SciPy)'}
          </button>
        </div>
      </div>

      {pyMsg && <div className="sciInsightBox" style={{ marginBottom: 8 }}>{pyMsg}</div>}

      <div className="sciTwoCol">
        <div className="sciPlotCard">
          <div className="sciPlotHead">
            <strong>3D {result.nAtoms}-Atom Silicon |ψ_{isP ? 'D' : 'A'}(r)|² Cloud (Drag to Orbit)</strong>
            <code>{result.supercellSize}</code>
          </div>
          <canvas ref={canvasRef} width={410} height={240} className="sciThreeCanvas" />
        </div>

        <div className="sciPlotCard">
          <div className="sciPlotHead">
            <strong>Radial Probability 4πr²|ψ(r)|² (0 … {rMax.toFixed(0)} Å)</strong>
            <code>
              a_B* ≈ {result.bohrRadiusA.toFixed(1)} Å · E_b ≈ {result.bindingEnergyMeV.toFixed(1)} meV
            </code>
          </div>
          <svg viewBox={`0 0 ${W} ${H}`} className="sciSvgPlot">
            {/* Horizontal gridlines & percentage y-ticks */}
            {[0, 0.5, 1].map((f, yi) => {
              const y = H - pB - f * (H - pT - pB - 8)
              return (
                <g key={yi}>
                  <line x1={pL} y1={y} x2={W - pR} y2={y} stroke="#1d253d" strokeWidth={0.9} />
                  <text x={pL - 5} y={y + 3} textAnchor="end" fill="#8f98b8" fontSize="8">
                    {(f * pMax * 100).toFixed(1)}%
                  </text>
                </g>
              )
            })}
            <text
              x={10}
              y={(pT + H - pB) / 2}
              textAnchor="middle"
              fill="#8f98b8"
              fontSize="8"
              transform={`rotate(-90 10 ${(pT + H - pB) / 2})`}
            >
              Shell Prob.
            </text>

            {/* Radial shell bars */}
            {shells.map((sh, i) => {
              const x = xOf(sh.rA)
              const h = (sh.totalProb / pMax) * (H - pT - pB - 8)
              const y = H - pB - h
              return (
                <rect
                  key={i}
                  x={x - barW * 0.5}
                  y={y}
                  width={barW}
                  height={Math.max(1, h)}
                  fill={i === 0 ? (isP ? '#ffbe6b' : '#ff5e9c') : isP ? '#55f5de' : '#b794ff'}
                  opacity={0.86}
                />
              )
            })}

            {/* Dashed vertical Bohr radius a_B* marker */}
            {result.bohrRadiusA <= rMax && (
              <g>
                <line
                  x1={bohrX}
                  y1={pT}
                  x2={bohrX}
                  y2={H - pB}
                  stroke="#ffbe6b"
                  strokeWidth={1.6}
                  strokeDasharray="4 3"
                />
                <text
                  x={bohrX + (bohrX > W - 95 ? -5 : 5)}
                  y={pT + 10}
                  textAnchor={bohrX > W - 95 ? 'end' : 'start'}
                  fill="#ffbe6b"
                  fontSize="8.8"
                  fontWeight="700"
                >
                  a_B* = {result.bohrRadiusA.toFixed(1)} Å
                </text>
              </g>
            )}

            {/* Axes & r-axis ticks */}
            <line x1={pL} y1={H - pB} x2={W - pR} y2={H - pB} stroke="#363e5c" />
            <line x1={pL} y1={pT} x2={pL} y2={H - pB} stroke="#363e5c" />
            {rTicks.map((r) => (
              <g key={r}>
                <line x1={xOf(r)} y1={H - pB} x2={xOf(r)} y2={H - pB + 3} stroke="#505c82" />
                <text x={xOf(r)} y={H - pB + 12} textAnchor="middle" fill="#8f98b8" fontSize="8.2">
                  {r}
                </text>
              </g>
            ))}
            <text x={(pL + W - pR) / 2} y={H - 4} textAnchor="middle" fill="#8f98b8" fontSize="8.5">
              Distance from Central {isP ? 'P Donor' : 'B Acceptor'} Core r [0 … {rMax.toFixed(0)} Å]
            </text>
          </svg>
          <div className="sciReadoutStrip">
            <span>Species: <code>{isP ? 'Phosphorus (P · Group V)' : 'Boron (B · Group III)'}</code></span>
            <span>Backend: <code>{result.backend}</code></span>
            <span>Atoms: <code>{result.nAtoms}</code></span>
            <span>Time: <code>{result.solveTimeMs.toFixed(1)} ms</code></span>
          </div>
        </div>
      </div>
    </div>
  )
}
