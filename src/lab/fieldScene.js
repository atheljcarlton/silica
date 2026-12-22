// Layer 3 (Pure 3D Scientific Visualization): WebGL Atomistic Crystal & Volumetric Field Engine
//
// Strictly decoupled from numerical physics solvers: consumes ONLY computed observables
// (lattice geometry, volumetric 3D scalar tensor, site observables, and vector fields).
// Features:
//   - Exact diamond-cubic silicon atoms (Å coordinates) + tetrahedral covalent bonds + supercell frame
//   - Movable 3D cross-sectional heatmap clipping plane (X / Y / Z) backed by GPU DataTexture
//   - 3D volumetric isosurface (positive & negative signed lobes for diverging fields)
//   - 3D Electric Field (-∇φ) or Quantum Bond Current (I_{i→j}) vector arrows
//   - Optional (disabled by default) quasiparticle educational overlay clearly separate from raw density
//   - Exact raycast atom picking for inspecting or substituting any individual lattice site

import * as T from 'three'
import {drawField} from './volume.js'
import {buildVectorStreamlines} from '../sci/viz/scientificViz'

function studioEnv() {
  const w = 128, h = 64, buf = new Float32Array(w * h * 4)
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const u = i / w, v = j / h, p = (j * w + i) * 4
      const g = (x, y, sx, sy) => Math.exp(-(((u - x) / sx) ** 2 + ((v - y) / sy) ** 2))
      const k = g(0.25, 0.72, 0.1, 0.2) * 3.2 + g(0.72, 0.75, 0.12, 0.14) * 2.8
      const base = 0.08 + v * 0.22
      buf[p] = base + k
      buf[p + 1] = base + k * 0.98
      buf[p + 2] = base * 1.2 + k * 1.05
      buf[p + 3] = 1
    }
  }
  const tex = new T.DataTexture(buf, w, h, T.RGBAFormat, T.FloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.needsUpdate = true
  return tex
}

export function createFieldRenderer(glCanvas, hudCanvas) {
  const renderer = new T.WebGLRenderer({ canvas: glCanvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12

  const scene = new T.Scene()
  scene.environment = studioEnv()
  scene.environmentIntensity = 0.75

  const camera = new T.PerspectiveCamera(34, 1, 0.1, 200)

  const key = new T.DirectionalLight(0xfff5e8, 2.0)
  key.position.set(12, 18, 16)
  const rim = new T.DirectionalLight(0x88a4ff, 1.35)
  rim.position.set(-14, 10, -12)
  const hemi = new T.HemisphereLight(0xdbe3ff, 0x262148, 0.7)
  scene.add(key, rim, hemi)

  // Dynamic scene groups rebuilt cleanly only when geometry/field changes
  const crystalGroup = new T.Group()
  const volumeGroup = new T.Group()
  const vectorGroup = new T.Group()
  const overlayGroup = new T.Group()
  scene.add(crystalGroup, volumeGroup, vectorGroup, overlayGroup)

  const sphereGeo = new T.SphereGeometry(1, 22, 16)
  const cylGeo = new T.CylinderGeometry(1, 1, 1, 12)
  const coneGeo = new T.ConeGeometry(0.11, 0.28, 10)
  const ringGeo = new T.TorusGeometry(0.56, 0.038, 12, 32)

  const matSi = new T.MeshStandardMaterial({ color: 0x93a9dc, metalness: 0.42, roughness: 0.3 })
  const matP = new T.MeshStandardMaterial({ color: 0xffb84d, emissive: 0x6b3e00, emissiveIntensity: 0.45, metalness: 0.35, roughness: 0.26 })
  const matB = new T.MeshStandardMaterial({ color: 0xf468a2, emissive: 0x661238, emissiveIntensity: 0.45, metalness: 0.35, roughness: 0.26 })
  const matBond = new T.MeshStandardMaterial({ color: 0x5c6486, metalness: 0.2, roughness: 0.55, transparent: true, opacity: 0.48 })
  const matSel = new T.MeshBasicMaterial({ color: 0x64ffe8 })
  const matBox = new T.LineBasicMaterial({ color: 0x5c6591, transparent: true, opacity: 0.34 })
  const matVecE = new T.MeshStandardMaterial({ color: 0xffcb6b, emissive: 0x523600, roughness: 0.35 })
  const matVecJ = new T.MeshStandardMaterial({ color: 0x55f5de, emissive: 0x0b4c46, roughness: 0.3 })
  const matQuasi = new T.MeshBasicMaterial({ color: 0xe68aff, wireframe: true, transparent: true, opacity: 0.55 })

  let atomMeshes = []
  let activeLattice = null
  let sliceTex = null
  let selRing = null

  const raycaster = new T.Raycaster()
  const projVec = new T.Vector3()

  function clearGroup(g) {
    while (g.children.length) {
      const child = g.children[0]
      g.remove(child)
      if (child.userData?.ownGeo && child.geometry) child.geometry.dispose()
      if (child.userData?.ownMat && child.material) child.material.dispose()
    }
  }

  /**
   * Rebuild static crystal geometry (atoms, tetrahedral bonds, supercell wireframe) when lattice changes.
   */
  function syncCrystal(lattice, selectedAtom) {
    clearGroup(crystalGroup)
    atomMeshes = []
    activeLattice = lattice

    // Atoms (exact coordinates in Angstroms!)
    for (const at of lattice.atoms) {
      const mat = at.species === 'P' ? matP : at.species === 'B' ? matB : matSi
      const m = new T.Mesh(sphereGeo, mat)
      m.position.set(at.x, at.y, at.z)
      const r = at.species === 'Si' ? 0.43 : 0.5
      m.scale.setScalar(r)
      m.userData = { atomId: at.id }
      crystalGroup.add(m)
      atomMeshes.push(m)
    }

    // Tetrahedral bonds (draw direct interior bonds; stub periodic-boundary bonds slightly so PBC is visible!)
    const up = new T.Vector3(0, 1, 0)
    const dir = new T.Vector3()
    for (const b of lattice.bonds) {
      const ai = lattice.atoms[b.i], aj = lattice.atoms[b.j]
      if (b.direct) {
        const cyl = new T.Mesh(cylGeo, matBond)
        cyl.position.set(0.5 * (ai.x + aj.x), 0.5 * (ai.y + aj.y), 0.5 * (ai.z + aj.z))
        dir.set(b.dx, b.dy, b.dz).normalize()
        cyl.quaternion.setFromUnitVectors(up, dir)
        cyl.scale.set(0.068, b.dist, 0.068)
        crystalGroup.add(cyl)
      }
    }

    // Supercell bounding box wireframe
    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity, zMin = Infinity, zMax = -Infinity
    for (const at of lattice.atoms) {
      if (at.x < xMin) xMin = at.x; if (at.x > xMax) xMax = at.x
      if (at.y < yMin) yMin = at.y; if (at.y > yMax) yMax = at.y
      if (at.z < zMin) zMin = at.z; if (at.z > zMax) zMax = at.z
    }
    const pad = 0.85
    const boxG = new T.EdgesGeometry(new T.BoxGeometry(xMax - xMin + 2 * pad, yMax - yMin + 2 * pad, zMax - zMin + 2 * pad))
    const frame = new T.LineSegments(boxG, matBox)
    frame.position.set(0.5 * (xMin + xMax), 0.5 * (yMin + yMax), 0.5 * (zMin + zMax))
    frame.userData = { ownGeo: true }
    crystalGroup.add(frame)

    // Selection ring around clicked atom
    selRing = new T.Mesh(ringGeo, matSel)
    selRing.visible = false
    crystalGroup.add(selRing)
    updateSelection(selectedAtom)
  }

  function updateSelection(selectedAtom) {
    if (!selRing || !activeLattice) return
    const at = selectedAtom != null ? activeLattice.atoms[selectedAtom] : null
    if (at) {
      selRing.visible = true
      selRing.position.set(at.x, at.y, at.z)
    } else {
      selRing.visible = false
    }
  }

  /**
   * Update 3D volumetric slice plane, signed/unsigned isosurface, vector field arrows,
   * and optional quasiparticle overlay strictly from computed observable tensors!
   */
  function syncField(volume, obs, lattice, opts = {}) {
    const {
      sliceAxis = 'z',
      sliceFrac = 0.5,
      showSlice = true,
      showIso = true,
      isoLevel = 0.35,
      showVectors = true,
      showStreamlines = true,
      showQuasiparticleOverlay = false
    } = opts

    clearGroup(volumeGroup)
    clearGroup(vectorGroup)
    clearGroup(overlayGroup)
    if (sliceTex) { sliceTex.dispose(); sliceTex = null }


    if (!volume) return
    sliceTex=drawField(volumeGroup,volume,opts)

    // 3. 3D Vector Field Arrows (Electric Field E = -∇φ or Quantum Bond Current I_{i->j})
    if (showVectors && obs) {
      const up = new T.Vector3(0, 1, 0)
      const vDir = new T.Vector3()
      const isCurrent = volume.fieldId === 'currentDensity'
      const isEField = volume.fieldId === 'electricField' || volume.fieldId === 'potential'

      if (isCurrent && obs.currents) {
        let maxJ = 0
        for (const c of obs.currents.bondCurrents) if (Math.abs(c) > maxJ) maxJ = Math.abs(c)
        if (maxJ > 1e-7) {
          for (let bi = 0; bi < lattice.bonds.length; bi++) {
            const b = lattice.bonds[bi]
            if (!b.direct) continue
            const jVal = obs.currents.bondCurrents[bi]
            const mag = Math.abs(jVal) / maxJ
            if (mag < 0.08) continue
            const ai = lattice.atoms[b.i], aj = lattice.atoms[b.j]
            const sign = jVal >= 0 ? -1 : +1 // conventional charge current = -e * particle current!
            vDir.set(b.l * sign, b.m * sign, b.n * sign).normalize()
            const len = 0.45 + 0.85 * mag
            const cone = new T.Mesh(coneGeo, matVecJ)
            cone.position.set(0.5 * (ai.x + aj.x) + vDir.x * 0.25, 0.5 * (ai.y + aj.y) + vDir.y * 0.25, 0.5 * (ai.z + aj.z) + vDir.z * 0.25)
            cone.quaternion.setFromUnitVectors(up, vDir)
            cone.scale.setScalar(0.85 + 0.7 * mag)
            const shaft = new T.Mesh(cylGeo, matVecJ)
            shaft.position.set(0.5 * (ai.x + aj.x), 0.5 * (ai.y + aj.y), 0.5 * (ai.z + aj.z))
            shaft.quaternion.setFromUnitVectors(up, vDir)
            shaft.scale.set(0.045 * (0.7 + mag), len, 0.045 * (0.7 + mag))
            vectorGroup.add(shaft, cone)
          }
        }
      } else if (isEField && obs.eField) {
        let maxE = 0
        for (const ev of obs.eField) { const m = Math.hypot(...ev); if (m > maxE) maxE = m }
        if (maxE > 1e-5) {
          const samples = []
          for (let i = 0; i < lattice.atoms.length; i++) {
            const ev = obs.eField[i]
            const at = lattice.atoms[i]
            samples.push({ x: at.x, y: at.y, z: at.z, vx: ev[0], vy: ev[1], vz: ev[2] })
            const mag = Math.hypot(...ev)
            const ratio = mag / maxE
            if (ratio < 0.1) continue
            vDir.set(ev[0] / mag, ev[1] / mag, ev[2] / mag)
            const len = 0.45 + 0.9 * ratio
            const shaft = new T.Mesh(cylGeo, matVecE)
            shaft.position.set(at.x + vDir.x * (0.45 + len * 0.4), at.y + vDir.y * (0.45 + len * 0.4), at.z + vDir.z * (0.45 + len * 0.4))
            shaft.quaternion.setFromUnitVectors(up, vDir)
            shaft.scale.set(0.04, len, 0.04)
            const cone = new T.Mesh(coneGeo, matVecE)
            cone.position.set(at.x + vDir.x * (0.45 + len * 0.95), at.y + vDir.y * (0.45 + len * 0.95), at.z + vDir.z * (0.45 + len * 0.95))
            cone.quaternion.setFromUnitVectors(up, vDir)
            cone.scale.setScalar(0.9)
            vectorGroup.add(shaft, cone)
          }
          if (showStreamlines && volume?.bounds) {
            buildVectorStreamlines(vectorGroup, samples, volume.bounds, { color: 0xffd073, steps: 18, stepSize: 0.24 })
          }
        }
      }
    }

    // 4. Optional Educational Quasiparticle Overlay (OFF by default; clearly distinguished wireframe halo!)
    if (showQuasiparticleOverlay && obs) {
      for (let i = 0; i < lattice.atoms.length; i++) {
        const h = obs.holeDensity[i]
        if (h < 0.025) continue
        const at = lattice.atoms[i]
        const halo = new T.Mesh(sphereGeo, matQuasi)
        halo.position.set(at.x, at.y, at.z)
        halo.scale.setScalar(0.55 + Math.min(0.65, h * 3.5))
        overlayGroup.add(halo)
      }
    }
  }

  function pickAtom(ndcX, ndcY) {
    if (!atomMeshes.length) return -1
    raycaster.setFromCamera({ x: ndcX, y: ndcY }, camera)
    const hits = raycaster.intersectObjects(atomMeshes, false)
    return hits.length ? hits[0].object.userData.atomId : -1
  }

  let prevW = 0, prevH = 0, prevRatio = 0

  function render(view, w, h, ratio, showLabels, selectedAtom) {
    if (w !== prevW || h !== prevH || ratio !== prevRatio) {
      renderer.setPixelRatio(ratio)
      renderer.setSize(w, h, false)
      hudCanvas.width = Math.round(w * ratio)
      hudCanvas.height = Math.round(h * ratio)
      camera.aspect = w / Math.max(1, h)
      camera.updateProjectionMatrix()
      prevW = w; prevH = h; prevRatio = ratio
    }

    const dist = (view.distance || 16.5) / Math.max(0.45, view.zoom)
    const cx = Math.sin(view.rot) * Math.cos(view.tilt) * dist
    const cy = Math.sin(view.tilt) * dist
    const cz = Math.cos(view.rot) * Math.cos(view.tilt) * dist
    camera.position.set(view.dx + cx, view.dy + cy, cz)
    camera.lookAt(view.dx, view.dy, 0)
    camera.updateMatrixWorld()

    if (selRing && selRing.visible) selRing.lookAt(camera.position)

    renderer.render(scene, camera)

    // Crisp 2D HUD atom species & index labels
    const ctx = hudCanvas.getContext('2d')
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, w, h)
    if (showLabels && activeLattice) {
      ctx.font = '600 10.5px "IBM Plex Mono", monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const at of activeLattice.atoms) {
        const isImp = at.species !== 'Si'
        const isSel = at.id === selectedAtom
        if (!isImp && !isSel) continue
        projVec.set(at.x, at.y + 0.62, at.z).project(camera)
        if (projVec.z > 1) continue
        const px = (projVec.x * 0.5 + 0.5) * w
        const py = (-projVec.y * 0.5 + 0.5) * h
        const label = `${at.species}#${at.id}`
        const tw = ctx.measureText(label).width + 10
        ctx.fillStyle = isImp ? (at.species === 'P' ? 'rgba(68, 42, 8, 0.92)' : 'rgba(72, 16, 44, 0.92)') : 'rgba(16, 22, 36, 0.88)'
        ctx.strokeStyle = isSel ? '#64ffe8' : isImp ? (at.species === 'P' ? '#ffbd59' : '#ff72b6') : '#5d6386'
        ctx.lineWidth = isSel ? 1.5 : 1
        ctx.beginPath()
        ctx.roundRect(px - tw / 2, py - 9, tw, 18, 4)
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = '#f5f6ff'
        ctx.fillText(label, px, py + 0.5)
      }
    }
  }

  return {
    syncCrystal,
    updateSelection,
    syncField,
    pickAtom,
    render,
    dispose() {
      clearGroup(crystalGroup)
      clearGroup(volumeGroup)
      clearGroup(vectorGroup)
      clearGroup(overlayGroup)
      if (sliceTex) sliceTex.dispose()
      sphereGeo.dispose(); cylGeo.dispose(); coneGeo.dispose(); ringGeo.dispose()
      matSi.dispose(); matP.dispose(); matB.dispose(); matBond.dispose(); matSel.dispose(); matBox.dispose()
      matVecE.dispose(); matVecJ.dispose(); matQuasi.dispose()
      scene.environment.dispose()
      renderer.dispose()
    }
  }
}
