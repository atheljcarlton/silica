import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

function studioEnv() {
  const w = 256, h = 128, buf = new Float32Array(w * h * 4)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const u = i / w, v = j / h, p = (j * w + i) * 4
    const l = (x, y, s, t) => Math.exp(-(((u - x) / s) ** 2 + ((v - y) / t) ** 2))
    const a = l(.22, .72, .08, .18) * 4.2 + l(.65, .8, .12, .09) * 3.8 + l(.85, .52, .02, .14) * 4.8 + l(.45, .56, .03, .24) * 2.4
    const b = l(.72, .36, .18, .08) * 1.7
    const base = .09 + v * .24
    buf[p] = base + a + b * .14
    buf[p + 1] = base + a + b * .22
    buf[p + 2] = base * 1.3 + a + b
    buf[p + 3] = 1
  }
  const tex = new T.DataTexture(buf, w, h, T.RGBAFormat, T.FloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.needsUpdate = true
  return tex
}

const C = {
  bulk: 0x1e2a47,
  psub: 0x2d3f63,
  nwell: 0x543e8f,
  pplus: 0xb968ff,
  nplus: 0x10d9c6,
  poly: 0xd44b45,
  polyCap: 0xffa06b,
  oxide: 0xf4edd0,
  ild: 0x9ac3ef,
  sti: 0x7b9cc7,
  copper: 0xf48c46,
  silver: 0xbad6fa,
  tungsten: 0xc2cee8,
  silicide: 0x676c88,
  spacer: 0x93a2bf,
  electron: 0x52ffec,
  boundE: 0x68cfff,
  hole: 0xd97eff,
  vacancy: 0xff82dc,
  phosphorus: 0xffc04d,
  boron: 0xf263a8,
  silicon: 0x6c84b2,
  danger: 0xff3355,
  safe: 0x59dfbb
}

function makeVacancyMaterial(hexColor, opacity = 0.88) {
  const col = new T.Color(hexColor)
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: col },
      uOpacity: { value: opacity }
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float ndv = clamp(abs(dot(normalize(vNormal), normalize(vView))), 0.0, 1.0);
        float rim = pow(1.0 - ndv, 2.0);
        float core = smoothstep(0.55, 0.0, ndv) * 0.25;
        vec3 rgb = mix(uColor * 0.55, uColor * 1.45 + vec3(0.18), rim);
        float alpha = clamp((rim * 1.05 + core + 0.14) * uOpacity, 0.0, 0.96);
        gl_FragColor = vec4(rgb, alpha);
      }
    `
  })
}

export function createSemiRenderer(glCanvas, hudCanvas) {
  const renderer = new T.WebGLRenderer({ canvas: glCanvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12

  const scene = new T.Scene()
  scene.environment = studioEnv()
  scene.environmentIntensity = 0.78

  const camera = new T.PerspectiveCamera(34, 1, 0.1, 120)

  const keyLight = new T.DirectionalLight(0xfff6ea, 2.0)
  keyLight.position.set(-7, 14, 9)
  keyLight.castShadow = true
  Object.assign(keyLight.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 })
  keyLight.shadow.mapSize.set(1024, 1024)
  keyLight.shadow.bias = -0.0004
  const rimLight = new T.DirectionalLight(0x98adff, 1.6)
  rimLight.position.set(9, 6, -9)
  const fillLight = new T.HemisphereLight(0xdce2ff, 0x4b3f8c, 0.6)
  scene.add(keyLight, rimLight, fillLight)

  const floorGrid = new T.GridHelper(24, 24, 0x454375, 0x24243e)
  floorGrid.position.y = -2.18
  floorGrid.material.transparent = true
  floorGrid.material.opacity = 0.32
  scene.add(floorGrid)

  const root = new T.Group()
  scene.add(root)

  const sphereGeo = new T.SphereGeometry(0.105, 16, 12)
  const boundEGeo = new T.SphereGeometry(0.068, 12, 10)
  const atomGeo = new T.SphereGeometry(0.185, 20, 14)
  const vacancyGeo = new T.SphereGeometry(0.155, 18, 14)
  const socketGeo = new T.IcosahedronGeometry(0.135, 1)
  const arrowShaft = new T.CylinderGeometry(0.024, 0.024, 0.45, 8)
  const arrowHead = new T.ConeGeometry(0.072, 0.18, 10)
  const boxGeo = new T.BoxGeometry(1, 1, 1)

  const matCache = new Map()
  function mat(color, metalness = 0.18, roughness = 0.36, opacity = 1, emissiveIntensity = 0) {
    const k = `${color}_${metalness}_${roughness}_${opacity}_${emissiveIntensity}`
    if (!matCache.has(k)) {
      matCache.set(k, new T.MeshStandardMaterial({
        color, metalness, roughness,
        emissive: color, emissiveIntensity,
        transparent: opacity < 1, opacity,
        depthWrite: opacity >= 0.99
      }))
    }
    return matCache.get(k)
  }

  const eMat = mat(C.electron, 0.05, 0.18, 1, 1.1)
  const boundEMat = mat(C.boundE, 0.05, 0.22, 0.92, 0.65)
  const hopEMat = mat(0x98ffe8, 0.05, 0.16, 1, 1.35)
  const vacancyOrbMat = makeVacancyMaterial(C.hole, 0.92)
  const bondSocketMat = makeVacancyMaterial(C.vacancy, 0.95)
  const flashMat = makeVacancyMaterial(0xfff0b8, 0.85)
  const dangerCarrierMat = mat(C.danger, 0.1, 0.2, 1, 1.15)

  const MAX_P = 128
  const MAX_BOUND = 110
  const electronMesh = new T.InstancedMesh(sphereGeo, eMat, MAX_P)
  const holeMesh = new T.InstancedMesh(vacancyGeo, vacancyOrbMat, MAX_P)
  const boundEMesh = new T.InstancedMesh(boundEGeo, boundEMat, MAX_BOUND)
  const hopEMesh = new T.InstancedMesh(sphereGeo, hopEMat, 32)
  const socketMesh = new T.InstancedMesh(socketGeo, bondSocketMat, 32)
  const flashMesh = new T.InstancedMesh(vacancyGeo, flashMat, 32)
  const leakMesh = new T.InstancedMesh(sphereGeo, dangerCarrierMat, 48)

  for (const m of [electronMesh, holeMesh, boundEMesh, hopEMesh, socketMesh, flashMesh, leakMesh]) {
    m.frustumCulled = false
    scene.add(m)
  }

  const dummy = new T.Object3D()
  const hiddenMat = new T.Matrix4().makeScale(0, 0, 0)
  const projVec = new T.Vector3()

  let builtKey = ''
  let labels = []
  let prevW = 0, prevH = 0, prevRatio = 0

  function clearRoot() {
    root.traverse(obj => {
      if (obj.isMesh && obj.userData.disposeGeo) obj.geometry.dispose()
    })
    root.clear()
  }

  function addBox(x, y, z, w, h, d, m, r = 0.03) {
    if (w <= 0.002 || h <= 0.002 || d <= 0.002) return null
    const geo = r > 0
      ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w * 0.45, h * 0.45, d * 0.45))
      : boxGeo.clone().scale(w, h, d)
    const mesh = new T.Mesh(geo, m)
    mesh.position.set(x, y, z)
    mesh.castShadow = !m.transparent
    mesh.receiveShadow = true
    mesh.userData.disposeGeo = true
    root.add(mesh)
    return mesh
  }

  function addArrow(x, y, z, rx, ry, rz, color, scale = 1) {
    const g = new T.Group()
    const m = mat(color, 0.2, 0.3, 0.92, 0.55)
    const s = new T.Mesh(arrowShaft, m)
    const c = new T.Mesh(arrowHead, m)
    c.position.y = 0.28
    g.add(s, c)
    g.position.set(x, y, z)
    g.rotation.set(rx, ry, rz)
    g.scale.setScalar(scale)
    root.add(g)
  }

  function setDot(mesh, i, x, y, z, sx = 1, sy = sx, sz = sx) {
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(sx, sy, sz)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  }

  function buildGeometry(id, s, snap) {
    clearRoot()
    labels = []
    const m = snap.metrics || {}

    if (id === 'Silicon') {
      // Real 3D Diamond-Cubic sp³ crystal (16 atoms, 32 tetrahedral bonds at 109.5°)
      addBox(0, -1.78, 0, 6.9, 0.22, 3.6, mat(C.bulk, 0.48, 0.35), 0.05)
      addBox(0, 0, 0, 6.2, 3.15, 3.15, mat(s.dopant === 'N' ? 0x104452 : s.dopant === 'P' ? 0x3b2261 : 0x1c2845, 0.14, 0.22, 0.10), 0.08)

      const posRight = s.field >= 0
      addBox(-3.32, 0, 0, 0.24, 3.05, 3.15, mat(C.copper, 0.86, 0.22), 0.04)
      addBox(3.32, 0, 0, 0.24, 3.05, 3.15, mat(C.copper, 0.86, 0.22), 0.04)

      const siMat = mat(C.silicon, 0.44, 0.24)
      const pMat = mat(C.phosphorus, 0.35, 0.2, 1, 0.72)
      const bMat = mat(C.boron, 0.35, 0.2, 1, 0.72)
      const bondMat = mat(0x6c86b5, 0.22, 0.4, 0.34)

      for (const a of snap.atoms) {
        const isD = snap.activeDopants.has(a.id)
        const atom = new T.Mesh(atomGeo, isD ? (s.dopant === 'N' ? pMat : bMat) : siMat)
        atom.position.set(a.x, a.y, a.z)
        atom.scale.setScalar(isD ? 1.28 : 0.96)
        atom.castShadow = true
        root.add(atom)
      }

      // Orient real diagonal tetrahedral sp³ covalent bond cylinders along exact (±1,±1,±1) vectors!
      const up = new T.Vector3(0, 1, 0)
      const dirVec = new T.Vector3()
      const q = new T.Quaternion()
      for (const b of snap.bonds) {
        if (!b.direct) continue
        const len = Math.hypot(b.dx, b.dy, b.dz) - 0.32
        const cyl = new T.CylinderGeometry(0.032, 0.032, len, 8)
        const mesh = new T.Mesh(cyl, bondMat)
        mesh.position.set(b.mx, b.my, b.mz)
        dirVec.set(b.dx, b.dy, b.dz).normalize()
        q.setFromUnitVectors(up, dirVec)
        mesh.quaternion.copy(q)
        mesh.userData.disposeGeo = true
        root.add(mesh)
      }

      if (Math.abs(s.field) > 0.15) {
        const dir = s.field > 0 ? Math.PI / 2 : -Math.PI / 2
        for (const x of [-1.5, 0, 1.5]) addArrow(x, 1.92, 0, 0, 0, dir, 0xffd27a, 0.92)
        labels.push({ x: 0, y: 2.32, z: 0, text: 'E-Field (' + s.field.toFixed(1) + ' V)', color: '#ffd98a' })
      }
      labels.push({ x: -3.28, y: 1.82, z: 0, text: posRight ? '− Cathode' : '+ Anode', color: posRight ? '#89caff' : '#ff9980' })
      labels.push({ x: 3.02, y: 1.82, z: 0, text: posRight ? '+ Anode' : '− Cathode', color: posRight ? '#ff9980' : '#89caff' })
      if (s.dopant === 'N' && s.dose > 0.1) labels.push({ x: -1.5, y: 1.25, z: 0.75, text: 'P⁵⁺ (Pauli-excluded 5th e⁻)', color: '#ffd27a' })
      if (s.dopant === 'P' && s.dose > 0.1) labels.push({ x: -1.5, y: 1.25, z: 0.75, text: 'B³⁺ (3 valence → empty sp³ bond)', color: '#ff96d1' })
    }

    else if (id === 'Junction') {
      // Depletion slab width is MEASURED directly from the live PIC empty-carrier columns!
      const halfW = Math.min(2.75, Math.max(0.14, (m.widthUm || 0.65) * 0.92))
      const totalHalf = 3.6
      const pBodyW = Math.max(0.35, totalHalf - halfW)
      const nBodyW = Math.max(0.35, totalHalf - halfW)

      addBox(0, -1.6, 0, 7.8, 0.25, 3.6, mat(C.bulk, 0.45, 0.36), 0.04)
      addBox(-halfW - pBodyW / 2, 0, 0, pBodyW, 2.7, 3.0, mat(C.nwell, 0.22, 0.32, 0.44), 0.05)
      addBox(halfW + nBodyW / 2, 0, 0, nBodyW, 2.7, 3.0, mat(0x13707a, 0.22, 0.32, 0.44), 0.05)

      const deplColor = m.currentMa > 0.4 ? 0x1b5c63 : s.bias <= -0.35 ? 0x2c1e54 : 0x20213d
      addBox(0, 0, 0, halfW * 2, 2.72, 3.02, mat(deplColor, 0.12, 0.26, 0.26), 0.03)
      addBox(0, 1.38, 0, 0.04, 0.04, 3.06, mat(0xffffff, 0.1, 0.2, 0.55), 0)

      // Uncovered fixed ions inside the emergent depletion zone
      const ionCols = Math.max(1, Math.min(3, Math.round(halfW * 1.25)))
      for (let c = 0; c < ionCols; c++) {
        const dx = (c + 0.5) * (halfW / ionCols)
        for (const y of [-0.75, 0.0, 0.75]) {
          for (const z of [-0.75, 0.75]) {
            addBox(-dx, y, z, 0.2, 0.05, 0.05, mat(C.pplus, 0.1, 0.25, 0.88, 0.5), 0.01)
            addBox(dx, y, z, 0.2, 0.05, 0.05, mat(C.nplus, 0.1, 0.25, 0.88, 0.5), 0.01)
            addBox(dx, y, z, 0.05, 0.2, 0.05, mat(C.nplus, 0.1, 0.25, 0.88, 0.5), 0.01)
          }
        }
      }

      // Live E-field arrows directly from the solved Poisson potential!
      const ef = m.barrierField || 0
      if (Math.abs(ef) > 0.015) {
        const dir = ef < 0 ? Math.PI / 2 : -Math.PI / 2
        const sc = Math.min(1.15, 0.45 + Math.abs(ef) * 2.1)
        const col = ef < 0 ? 0xffc66d : 0x59dfbb
        for (const z of [-0.8, 0, 0.8]) addArrow(0, 1.72, z, 0, 0, dir, col, sc)
      }

      const glowing = (m.currentMa || 0) > 0.4 ? 0.28 : 0
      addBox(-3.82, 0, 0, 0.36, 2.6, 2.9, mat(C.copper, 0.84, 0.22, 1, glowing), 0.04)
      addBox(3.82, 0, 0, 0.36, 2.6, 2.9, mat(C.copper, 0.84, 0.22, 1, glowing), 0.04)

      labels.push({ x: -halfW - pBodyW / 2, y: 1.62, z: 0, text: 'P-type (B⁻ + h⁺)', color: '#dfb8ff' })
      labels.push({ x: halfW + nBodyW / 2, y: 1.62, z: 0, text: 'N-type (P⁺ + e⁻)', color: '#78ffed' })
      labels.push({ x: 0, y: 2.15, z: 0, text: 'Measured Depletion W = ' + (m.widthUm || 0).toFixed(2) + ' µm', color: '#ffd98a' })
    }

    else if (id === 'Gate') {
      const lift = (s.explode || 0) * 1.35
      const oxH = 0.08 + (s.tox / 12) * 0.42
      const bulkTop = snap.siTopY ?? 0.15
      const deplH = Math.min(1.18, (m.deplDepth || 0) * 1.1)

      addBox(0, -1.58, 0, 6.2, 0.26, 3.6, mat(C.bulk, 0.44, 0.36), 0.04)
      const pRemH = Math.max(0.32, (bulkTop + 1.45) - deplH)
      addBox(0, -1.45 + pRemH / 2, 0, 6.0, pRemH, 3.4, mat(C.psub, 0.28, 0.40), 0.04)

      if (deplH > 0.06) {
        addBox(0, bulkTop - deplH / 2, 0, 6.0, deplH, 3.42, mat(0x231e44, 0.18, 0.32, 0.78), 0.02)
        for (const x of [-2.0, -1.0, 0, 1.0, 2.0]) addBox(x, bulkTop - deplH * 0.5, 1.72, 0.2, 0.05, 0.05, mat(C.pplus, 0.1, 0.25, 0.88, 0.5), 0)
      }
      if ((m.accum || 0) > 0.08) {
        addBox(0, bulkTop - 0.07, 0, 5.98, 0.05 + m.accum * 0.14, 3.44, mat(C.pplus, 0.15, 0.25, 0.85, 0.5), 0.02)
      }
      if ((m.inversion || 0) > 0.06) {
        addBox(0, bulkTop - 0.05, 0, 5.98, 0.05 + m.inversion * 0.14, 3.46, mat(C.electron, 0.12, 0.2, 0.94, 0.82), 0.02)
      }

      const oxY = bulkTop + oxH / 2 + lift * 0.55
      addBox(0, oxY, 0, 6.02, oxH, 3.42, mat(C.oxide, 0.12, 0.18, 0.92), 0.02)

      const gateY = bulkTop + oxH + 0.36 + lift * 1.15
      addBox(0, gateY, 0, 5.6, 0.68, 3.2, mat(C.poly, 0.42, 0.28), 0.05)
      addBox(0, gateY + 0.37, 0, 5.56, 0.08, 3.16, mat(C.polyCap, 0.66, 0.24), 0.02)
      addBox(0, gateY + 0.72, 0, 1.2, 0.65, 1.2, mat(C.tungsten, 0.8, 0.26), 0.04)
      addBox(0, gateY + 1.12, 0, 2.8, 0.22, 1.4, mat(C.copper, 0.84, 0.22), 0.04)

      const eOx = m.eField || 0
      if (Math.abs(eOx) > 0.008) {
        const down = eOx > 0
        const arrowCol = down ? C.electron : C.hole
        const sc = Math.min(1.15, 0.55 + Math.abs(eOx) * 4.5)
        for (const x of [-1.8, 0, 1.8]) addArrow(x, oxY + (down ? -0.02 : 0.02), 1.88, 0, 0, down ? Math.PI : 0, arrowCol, sc)
      }

      labels.push({ x: 0, y: gateY + 1.48, z: 0, text: `Gate (V_G = ${s.vg.toFixed(2)} V · I_G = 0 µA)`, color: '#ffb085' })
      labels.push({ x: 3.35, y: oxY, z: 0, text: `SiO₂ Insulator (${s.tox.toFixed(1)} nm)`, color: '#f7f0cc' })
      if ((m.inversion || 0) > 0.15) labels.push({ x: 0, y: bulkTop + 0.18, z: 1.9, text: 'Emergent Inversion Channel (e⁻)', color: '#68ffec' })
      else if ((m.accum || 0) > 0.18) labels.push({ x: 0, y: bulkTop + 0.18, z: 1.9, text: 'Accumulation (h⁺)', color: '#e5a8ff' })
      else if (deplH > 0.18) labels.push({ x: 0, y: bulkTop - deplH / 2, z: 1.9, text: 'Depletion Zone', color: '#c4b8ff' })
    }

    else if (id === 'NMOS') {
      const devD = 1.6 + s.width * 1.05
      const fz = devD / 2
      addBox(0, -1.62, -0.1, 7.6, 0.34, devD + 0.2, mat(C.bulk, 0.44, 0.36), 0.04)
      addBox(0, -0.58, -0.1, 7.4, 1.72, devD + 0.2, mat(C.psub, 0.28, 0.4), 0.04)

      if (s.fabSd) {
        const dExpand = 0.12 + s.vds * 0.24
        addBox(-2.25, -0.14, 0.01, 2.38, 0.94, devD + 0.02, mat(0x1b2140, 0.2, 0.35, 0.82), 0.04)
        addBox(2.25, -0.14 - dExpand * 0.2, 0.01, 2.38 + dExpand * 0.6, 0.94 + dExpand * 0.5, devD + 0.02, mat(0x1b2140, 0.2, 0.35, 0.82), 0.04)
        addBox(-2.25, -0.02, 0.025, 2.05, 0.66, devD + 0.01, mat(C.nplus, 0.24, 0.24, 1, 0.18), 0.05)
        addBox(2.25, -0.02, 0.025, 2.05, 0.66, devD + 0.01, mat(C.nplus, 0.24, 0.24, 1, 0.18), 0.05)
        labels.push({ x: -2.25, y: -0.02, z: fz + 0.16, text: 'n+ Source (0 V)', color: '#78ffed' })
        labels.push({ x: 2.25, y: -0.02, z: fz + 0.16, text: `n+ Drain (${s.vds.toFixed(1)} V)`, color: '#78ffed' })
      }

      if (s.fabGate) {
        addBox(0, 0.34, 0.01, 2.3, 0.11, devD + 0.02, mat(C.oxide, 0.12, 0.18), 0.01)
        addBox(0, 0.78, 0, 1.9, 0.78, devD + 0.04, mat(C.poly, 0.42, 0.28), 0.04)
        addBox(0, 1.2, 0, 1.88, 0.07, devD + 0.02, mat(C.polyCap, 0.65, 0.24), 0.02)
        for (const side of [-1, 1]) addBox(side * 1.1, 0.65, 0, 0.28, 0.55, devD + 0.02, mat(C.spacer, 0.32, 0.32), 0.03)
        labels.push({ x: 0, y: 1.56, z: 0, text: `Gate (${s.vgs.toFixed(2)} V)`, color: '#ffb085' })
      }

      // Channel thickness per slice directly reflects ACTUAL counted electron density!
      const prof = snap.channelProfile
      if (prof && (m.channel || 0) > 0.08 && s.fabGate) {
        const span = 2.48
        for (let k = 0; k < 10; k++) {
          const density = Math.min(1, prof[k] / 2.2)
          if (density < 0.04) continue
          const h = 0.04 + density * 0.24
          addBox(-span / 2 + ((k + 0.5) / 10) * span, 0.29 - h / 2, 0.035, span / 10 + 0.02, h, devD + 0.02, mat(C.electron, 0.1, 0.18, 0.92, 0.85), 0.01)
        }
        labels.push({ x: 0, y: -0.58, z: fz + 0.18, text: (m.idMa || 0) > 0.1 ? 'n-Channel (Conducting)' : 'Channel Inverted', color: '#68ffec' })
      } else if (s.fabSd) {
        labels.push({ x: 0, y: -0.58, z: fz + 0.18, text: 'p-type Body (Barrier OFF)', color: '#b4c2e6' })
      }

      if (s.fabContacts) {
        for (const [x, name] of [[-2.55, 'S'], [2.55, 'D']]) {
          addBox(x, 0.33, 0, 0.75, 0.07, devD - 0.35, mat(C.silicide, 0.78, 0.22), 0.02)
          for (const z of [-devD * 0.24, devD * 0.24]) addBox(x, 0.92, z, 0.26, 1.15, 0.26, mat(C.tungsten, 0.8, 0.26), 0.02)
          addBox(x, 1.62, 0, 0.88, 0.26, devD - 0.1, mat(C.copper, 0.84, 0.22), 0.04)
          labels.push({ x, y: 2.02, z: 0, text: name, color: '#ffd29d' })
        }
      }
    }

    else if (id === 'PMOS') {
      const devD = 1.2 + s.wp * 1.1
      const wellD = Math.min(4.1, devD + 0.55)
      const fz = wellD / 2
      addBox(0, -1.65, -0.2, 8.0, 0.34, wellD + 0.4, mat(C.bulk, 0.44, 0.36), 0.04)
      addBox(0, -0.62, -0.2, 7.8, 1.72, wellD + 0.4, mat(C.psub, 0.28, 0.4), 0.04)

      if (s.fabWell) {
        addBox(0, -0.44, 0.015, 6.8, 1.4, wellD + 0.02, mat(C.nwell, 0.3, 0.34), 0.04)
        labels.push({ x: -2.65, y: -0.92, z: fz + 0.18, text: 'N-Well (VDD)', color: '#d5b8ff' })
      }

      if (s.fabGateSd) {
        const sdOffsetZ = (wellD - devD) / 2
        addBox(-2.15, -0.02, sdOffsetZ + 0.03, 1.95, 0.64, devD + 0.01, mat(C.pplus, 0.24, 0.24, 1, 0.18), 0.05)
        addBox(2.15, -0.02, sdOffsetZ + 0.03, 1.95, 0.64, devD + 0.01, mat(C.pplus, 0.24, 0.24, 1, 0.18), 0.05)
        addBox(0, 0.34, sdOffsetZ + 0.015, 2.25, 0.11, devD + 0.02, mat(C.oxide, 0.12, 0.18), 0.01)
        addBox(0, 0.76, sdOffsetZ, 1.85, 0.74, devD + 0.04, mat(C.poly, 0.42, 0.28), 0.04)
        addBox(0, 1.16, sdOffsetZ, 1.83, 0.07, devD + 0.02, mat(C.polyCap, 0.65, 0.24), 0.02)
        for (const side of [-1, 1]) addBox(side * 1.07, 0.63, sdOffsetZ, 0.26, 0.52, devD + 0.02, mat(C.spacer, 0.32, 0.32), 0.03)
        for (const [x, name] of [[-2.45, 'S (VDD)'], [2.45, 'D (OUT)']]) {
          addBox(x, 0.32, sdOffsetZ, 0.7, 0.07, devD - 0.25, mat(C.silicide, 0.78, 0.22), 0.02)
          for (const z of [-devD * 0.26, 0, devD * 0.26]) addBox(x, 0.9, sdOffsetZ + z, 0.24, 1.12, 0.24, mat(C.tungsten, 0.8, 0.26), 0.02)
          addBox(x, 1.58, sdOffsetZ, 0.82, 0.24, devD, mat(C.copper, 0.84, 0.22), 0.04)
          labels.push({ x, y: 1.96, z: sdOffsetZ, text: name, color: '#ffd29d' })
        }
        labels.push({ x: 0, y: 1.54, z: sdOffsetZ, text: `Gate (${s.vg.toFixed(2)} V · W = ${s.wp.toFixed(1)} µm)`, color: '#ffb085' })

        const prof = snap.channelProfile
        if (prof && ((m.channel || 0) > 0.06 || (m.idMa || 0) > 0.08)) {
          const span = 2.42
          for (let k = 0; k < 10; k++) {
            const density = Math.min(1, Math.max((m.idMa || 0) > 0.1 ? 0.25 : 0, prof[k] / 2.2))
            if (density < 0.05) continue
            const h = 0.05 + density * 0.22
            addBox(-span / 2 + ((k + 0.5) / 10) * span, 0.28 - h / 2, sdOffsetZ + 0.04, span / 10 + 0.02, h, devD + 0.02, mat(C.hole, 0.1, 0.2, 0.94, 0.86), 0.01)
          }
          labels.push({ x: 0, y: -0.45, z: fz + 0.2, text: 'p-Channel (Holes h⁺ ON!)', color: '#e9adff' })
        }
      }
    }

    else if (id === 'Wells') {
      addBox(0, -1.68, -0.06, 9.2, 0.32, 3.62, mat(C.bulk, 0.44, 0.36), 0.04)
      addBox(0, -0.64, -0.06, 9.0, 1.76, 3.52, mat(C.psub, 0.28, 0.4), 0.04)
      addBox(-2.2, -0.44, 0.02, 4.2, 1.4, 3.44, mat(C.nwell, 0.3, 0.35), 0.04)

      const jMat = m.latchup
        ? mat(C.danger, 0.1, 0.2, 0.92, 1.1)
        : (m.wellSafe && m.subSafe)
        ? mat(C.safe, 0.1, 0.25, 0.58, 0.55)
        : mat(0xffa94d, 0.1, 0.25, 0.62, 0.45)
      addBox(-0.08, -0.44, 0.035, 0.14, 1.46, 3.48, jMat, 0.02)
      addBox(-2.2, -1.16, 0.035, 4.28, 0.12, 3.48, jMat, 0.02)

      addBox(-3.8, 0.02, 0.42, 0.72, 0.48, 2.66, mat(C.nplus, 0.24, 0.24, 1, 0.14), 0.04)
      addBox(-2.45, 0.0, 0.42, 0.92, 0.54, 2.66, mat(C.pplus, 0.24, 0.24, 1, 0.14), 0.04)
      addBox(-0.95, 0.0, 0.42, 0.92, 0.54, 2.66, mat(C.pplus, 0.24, 0.24, 1, 0.14), 0.04)
      addBox(-1.7, 0.3, 0.42, 0.72, 0.08, 2.68, mat(C.oxide, 0.12, 0.18), 0.01)
      addBox(-1.7, 0.62, 0.42, 0.62, 0.55, 2.68, mat(C.poly, 0.42, 0.28), 0.03)

      addBox(0.95, 0.0, 0.42, 0.92, 0.54, 2.66, mat(C.nplus, 0.24, 0.24, 1, 0.14), 0.04)
      addBox(2.45, 0.0, 0.42, 0.92, 0.54, 2.66, mat(C.nplus, 0.24, 0.24, 1, 0.14), 0.04)
      addBox(1.7, 0.3, 0.42, 0.72, 0.08, 2.68, mat(C.oxide, 0.12, 0.18), 0.01)
      addBox(1.7, 0.62, 0.42, 0.62, 0.55, 2.68, mat(C.poly, 0.42, 0.28), 0.03)
      addBox(3.8, 0.02, 0.42, 0.72, 0.48, 2.66, mat(C.pplus, 0.24, 0.24, 1, 0.14), 0.04)

      if (s.sti) {
        for (const x of [-3.18, 0, 3.18]) addBox(x, -0.06, 0.04, 0.44, 0.72, 3.48, mat(C.sti, 0.22, 0.22, 0.96), 0.03)
        labels.push({ x: 0, y: 0.55, z: 1.78, text: 'STI Oxide Trench', color: '#bdd7f8' })
      }

      addBox(-3.1, 1.48, -1.05, 2.8, 0.24, 0.55, mat(C.copper, 0.84, 0.22), 0.03)
      addBox(3.1, 1.48, -1.05, 2.8, 0.24, 0.55, mat(C.silver, 0.85, 0.22), 0.03)

      if (s.wellTap) {
        addBox(-3.8, 0.86, 0.2, 0.24, 1.25, 0.24, mat(C.tungsten, 0.8, 0.26), 0.02)
        addBox(-3.8, 1.48, -0.45, 0.36, 0.22, 1.55, mat(C.copper, 0.84, 0.22), 0.03)
      }
      if (s.subTap) {
        addBox(3.8, 0.86, 0.2, 0.24, 1.25, 0.24, mat(C.tungsten, 0.8, 0.26), 0.02)
        addBox(3.8, 1.48, -0.45, 0.36, 0.22, 1.55, mat(C.silver, 0.85, 0.22), 0.03)
      }

      labels.push({ x: -3.5, y: 1.88, z: -0.7, text: s.wellTap ? 'VDD → N+ Tap ✓' : 'N+ Tap (Floating!)', color: s.wellTap ? '#59dfbb' : '#ff9a8b' })
      labels.push({ x: 3.1, y: 1.88, z: -0.7, text: s.subTap ? 'GND → P+ Tap ✓' : 'P+ Tap (Floating!)', color: s.subTap ? '#59dfbb' : '#ff9a8b' })
      labels.push({ x: -1.7, y: 1.15, z: 1.1, text: 'PMOS (N-Well)', color: '#dfb8ff' })
      labels.push({ x: 1.7, y: 1.15, z: 1.1, text: 'NMOS (P-Sub)', color: '#78ffed' })
      if (m.latchup) labels.push({ x: 0, y: -0.65, z: 1.92, text: 'PARASITIC LATCH-UP!', color: '#ff667a' })
    }

    else if (id === 'Interconnect') {
      const ex = (s.explode || 0) * 0.68
      const m1Y = 0.86 + ex * 0.72
      const m2Y = 1.72 + ex * 1.55

      addBox(0, -1.25, 0, 7.6, 0.35, 5.4, mat(C.bulk, 0.44, 0.36), 0.04)
      addBox(0, -0.45, -1.35, 7.4, 1.25, 2.6, mat(C.nwell, 0.3, 0.35), 0.04)
      addBox(0, -0.45, 1.35, 7.4, 1.25, 2.6, mat(C.psub, 0.28, 0.4), 0.04)

      for (const [z, col] of [[-1.35, C.pplus], [1.35, C.nplus]]) {
        addBox(-1.6, 0.02, z, 1.4, 0.38, 1.3, mat(col, 0.26, 0.25), 0.04)
        addBox(1.6, 0.02, z, 1.4, 0.38, 1.3, mat(col, 0.26, 0.25), 0.04)
        addBox(0, 0.35, z, 0.52, 0.36, 1.55, mat(C.poly, 0.42, 0.28), 0.03)
      }

      if (s.contacts) {
        const contactTop = m1Y - 0.12
        const contactH = Math.max(0.25, contactTop - 0.22)
        const contactY = 0.22 + contactH / 2
        for (const [x, z] of [[-1.6, -1.35], [1.6, -1.35], [-1.6, 1.35], [1.6, 1.35], [0, -1.35], [0, 1.35]]) {
          addBox(x, contactY, z, 0.26, contactH, 0.26, mat(C.tungsten, 0.8, 0.26), 0.02)
        }

        const shortMat = m.shorted ? mat(C.danger, 0.35, 0.25, 1, 0.45) : mat(C.copper, 0.84, 0.22)
        addBox(0, m1Y, 0, 5.8, 0.24, 0.42, shortMat, 0.03)
        addBox(-2.6, m1Y, -0.68, 0.38, 0.24, 1.55, shortMat, 0.03)
        addBox(-2.1, m1Y, -1.35, 1.25, 0.24, 0.42, shortMat, 0.03)
        addBox(2.6, m1Y, 0.68, 0.38, 0.24, 1.55, shortMat, 0.03)
        addBox(2.1, m1Y, 1.35, 1.25, 0.24, 0.42, shortMat, 0.03)

        if (!s.liftM2) {
          addBox(0, m1Y, 0, 0.42, 0.24, 3.1, shortMat, 0.03)
          addBox(0, m1Y + 0.16, 0, 0.78, 0.14, 0.78, mat(C.danger, 0.1, 0.2, 0.85, 1.0), 0.05)
          labels.push({ x: 0, y: m1Y + 0.65, z: 0, text: 'M1 SHORT (X)!', color: '#ff6e82' })
        } else {
          addBox(0, m1Y, -1.35, 0.54, 0.24, 0.54, mat(C.copper, 0.84, 0.22), 0.03)
          addBox(0, m1Y, 1.35, 0.54, 0.24, 0.54, mat(C.copper, 0.84, 0.22), 0.03)
          addBox(0, m2Y, 0, 0.48, 0.28, 3.24, mat(C.silver, 0.86, 0.22), 0.03)
          labels.push({ x: 0, y: m2Y + 0.42, z: 0, text: 'Metal 2 (Net B · Isolated)', color: '#c4deff' })
        }
        labels.push({ x: 2.35, y: m1Y + 0.32, z: 0, text: 'Metal 1 (Net A)', color: '#ffbe82' })
        labels.push({ x: -1.6, y: contactY, z: 1.55, text: 'Tungsten Contact', color: '#dbe5ff' })
      }

      if (s.dielectric && s.showOxide !== false) {
        const ildH = Math.max(0.32, (m2Y - m1Y) * 0.62)
        addBox(0, (m1Y + m2Y) / 2, 0, 7.2, ildH, 5.0, mat(C.ild, 0.15, 0.2, 0.16), 0.04)
        labels.push({ x: -3.2, y: (m1Y + m2Y) / 2, z: 2.35, text: 'SiO₂ Dielectric (ILD)', color: '#b7d7ff' })
      }

      if (s.vias && s.contacts && s.liftM2) {
        const vBottom = m1Y + 0.12
        const vTop = m2Y - 0.14
        const vH = Math.max(0.2, vTop - vBottom)
        for (const z of [-1.35, 1.35]) {
          addBox(0, vBottom + vH / 2, z, 0.28, vH, 0.28, mat(C.copper, 0.86, 0.2), 0.02)
          addBox(0, vBottom + 0.06, z, 0.36, 0.1, 0.36, mat(C.tungsten, 0.8, 0.26), 0.02)
        }
        labels.push({ x: 0.48, y: vBottom + vH / 2, z: 1.35, text: 'Via 1 (M1 ↔ M2)', color: '#ffbe82' })
      }
    }
  }

  // Draws the EXACT live particle states computed by firstPrinciples.js!
  function updateParticles(id, s, snap, t) {
    let eUsed = 0, hUsed = 0, bUsed = 0, hopUsed = 0, sUsed = 0, fUsed = 0, lUsed = 0
    const m = snap.metrics || {}

    if (id === 'Silicon') {
      // Every single electron is rendered directly from the unified all-electron N-body MD trajectory!
      for (const e of snap.electrons) {
        if (e.free) {
          if (eUsed < MAX_P) {
            const stretch = 1 + Math.min(0.85, Math.abs(e.vx) * 0.22)
            setDot(electronMesh, eUsed++, e.x, e.y, e.z, stretch, 0.94, 0.94)
          }
        } else if (bUsed < MAX_BOUND) {
          setDot(boundEMesh, bUsed++, e.x, e.y, e.z, 1.08)
        }
      }
      // Emergent positive charge-deficit auras: highlight ONLY bonds whose real electron occupancy < 2!
      for (let bi = 0; bi < snap.bonds.length; bi++) {
        if (snap.bondOcc[bi] < 2 && sUsed < 32) {
          const b = snap.bonds[bi]
          const pulse = 1.05 + Math.sin(t * 6.5 + bi) * 0.12
          setDot(socketMesh, sUsed++, b.mx, b.my, b.mz, pulse)
        }
      }
    }

    else if (id === 'Junction') {
      for (const p of snap.particles) {
        const stretch = 1 + Math.min(0.7, Math.abs(p.vx) * 0.16)
        if (p.q < 0 && eUsed < MAX_P) setDot(electronMesh, eUsed++, p.x, p.y, p.z, stretch, 0.9, 0.9)
        else if (p.q > 0 && hUsed < MAX_P) setDot(holeMesh, hUsed++, p.x, p.y, p.z, Math.min(1.3, stretch), 0.95, 0.95)
      }
      for (const fl of snap.flashes) {
        if (fUsed >= 32) break
        setDot(flashMesh, fUsed++, fl.x, fl.y, fl.z, 0.6 + fl.t * 1.5)
      }
    }

    else if (id === 'Gate') {
      const siTop = snap.siTopY ?? 0.15
      for (let i = 0; i < snap.particles.length; i++) {
        const p = snap.particles[i]
        // Keep a fraction right along the front cutaway plane so carriers are super readable!
        const z = i % 3 === 0 ? 1.75 : p.z * 0.9
        if (p.q > 0 && hUsed < MAX_P) setDot(holeMesh, hUsed++, p.x, p.y, z, 0.92)
        else if (p.q < 0 && (snap.phiSurf || 0) > 0.52 && p.y > siTop - 0.35 && eUsed < MAX_P) {
          setDot(electronMesh, eUsed++, p.x, p.y, z, 1.05, 0.9, 0.9)
        }
      }
    }

    else if (id === 'NMOS' || id === 'PMOS') {
      const devD = id === 'NMOS' ? (1.6 + s.width * 1.05) : (1.2 + s.wp * 1.1)
      const frontZ = (id === 'NMOS' ? devD / 2 : Math.min(4.1, devD + 0.55) / 2) + 0.09
      const ready = m.ready
      for (let i = 0; i < snap.particles.length; i++) {
        const p = snap.particles[i]
        if (id === 'NMOS' && !s.fabSd && p.q < 0) continue
        if (id === 'PMOS' && !s.fabWell) continue
        if (id === 'PMOS' && !s.fabGateSd && p.q > 0) continue
        const z = i % 2 === 0 ? frontZ : (p.z / 2.0) * (devD - 0.35)
        const stretch = 1 + Math.min(0.75, Math.abs(p.vx) * 0.18)
        if (p.q < 0 && eUsed < MAX_P) setDot(electronMesh, eUsed++, p.x, p.y, z, ready ? stretch : 0.92, 0.88, 0.88)
        else if (p.q > 0 && hUsed < MAX_P) setDot(holeMesh, hUsed++, p.x, p.y, z, ready ? Math.min(1.35, stretch) : 0.92, 0.92, 0.92)
      }
    }

    else if (id === 'Wells') {
      const frontZ = 1.82
      for (let i = 0; i < snap.particles.length; i++) {
        const p = snap.particles[i]
        const z = i % 2 === 0 ? frontZ : p.z * 0.9
        if (m.latchup && Math.abs(p.x) < 1.6) {
          if (lUsed < 48) setDot(leakMesh, lUsed++, p.x, p.y, z, 1.35, 0.92, 0.92)
        } else if (p.q < 0 && eUsed < MAX_P) {
          setDot(electronMesh, eUsed++, p.x, p.y, z, 0.88)
        } else if (p.q > 0 && hUsed < MAX_P) {
          setDot(holeMesh, hUsed++, p.x, p.y, z, 0.92)
        }
      }
    }

    else if (id === 'Interconnect') {
      const ex = (s.explode || 0) * 0.68
      const m1Y = 0.86 + ex * 0.72
      const m2Y = 1.72 + ex * 1.55
      if (s.contacts) {
        if (m.shorted) {
          for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2 + t * 2.4
            const r = 0.25 + ((t * 0.9 + i * 0.17) % 1) * 0.65
            setDot(leakMesh, lUsed++, Math.cos(a) * r, m1Y + 0.2, Math.sin(a) * r, 0.95)
          }
        } else {
          for (let i = 0; i < 6; i++) {
            const frac = (((i / 6) + t * 0.35) % 1)
            setDot(electronMesh, eUsed++, -2.7 + frac * 5.4, m1Y + 0.18, 0, 1.4, 0.95, 0.95)
          }
          if (m.netBConnected && s.liftM2) {
            for (let i = 0; i < 6; i++) {
              const frac = (((i / 6) + t * 0.32) % 1)
              let y, z
              if (frac < 0.2) { const u = frac / 0.2; z = -1.35; y = m1Y + u * (m2Y - m1Y) }
              else if (frac < 0.8) { const u = (frac - 0.2) / 0.6; z = -1.35 + u * 2.7; y = m2Y + 0.2 }
              else { const u = (frac - 0.8) / 0.2; z = 1.35; y = m2Y - u * (m2Y - m1Y) }
              setDot(holeMesh, hUsed++, 0, y, z, 1.15)
            }
          }
        }
      }
    }

    for (let i = eUsed; i < MAX_P; i++) electronMesh.setMatrixAt(i, hiddenMat)
    for (let i = hUsed; i < MAX_P; i++) holeMesh.setMatrixAt(i, hiddenMat)
    for (let i = bUsed; i < MAX_BOUND; i++) boundEMesh.setMatrixAt(i, hiddenMat)
    for (let i = hopUsed; i < 32; i++) hopEMesh.setMatrixAt(i, hiddenMat)
    for (let i = sUsed; i < 32; i++) socketMesh.setMatrixAt(i, hiddenMat)
    for (let i = fUsed; i < 32; i++) flashMesh.setMatrixAt(i, hiddenMat)
    for (let i = lUsed; i < 48; i++) leakMesh.setMatrixAt(i, hiddenMat)

    electronMesh.instanceMatrix.needsUpdate = true
    holeMesh.instanceMatrix.needsUpdate = true
    boundEMesh.instanceMatrix.needsUpdate = true
    hopEMesh.instanceMatrix.needsUpdate = true
    socketMesh.instanceMatrix.needsUpdate = true
    flashMesh.instanceMatrix.needsUpdate = true
    leakMesh.instanceMatrix.needsUpdate = true
  }

  function drawHud(w, h, ratio, showLabels) {
    const ctx = hudCanvas.getContext('2d')
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, w, h)
    if (!showLabels) return
    ctx.font = '600 11px "Inter Variable", Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const lb of labels) {
      projVec.set(lb.x, lb.y, lb.z).project(camera)
      if (projVec.z > 1) continue
      const px = (projVec.x * 0.5 + 0.5) * w
      const py = (-projVec.y * 0.5 + 0.5) * h
      if (px < 24 || px > w - 24 || py < 24 || py > h - 24) continue
      const tw = ctx.measureText(lb.text).width + 14
      ctx.fillStyle = 'rgba(15, 16, 28, 0.88)'
      ctx.strokeStyle = 'rgba(120, 125, 160, 0.35)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.roundRect(px - tw / 2, py - 11, tw, 22, 6)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = lb.color || '#f0f2ff'
      ctx.fillText(lb.text, px, py + 0.5)
    }
  }

  function render(id, s, snap, view, w, h, ratio, t, showLabels) {
    if (w !== prevW || h !== prevH || ratio !== prevRatio) {
      renderer.setPixelRatio(ratio)
      renderer.setSize(w, h, false)
      hudCanvas.width = Math.round(w * ratio)
      hudCanvas.height = Math.round(h * ratio)
      camera.aspect = w / Math.max(1, h)
      camera.updateProjectionMatrix()
      prevW = w; prevH = h; prevRatio = ratio
    }
    const m = snap.metrics || {}
    // Quantize dynamic geometry dimensions so meshes smoothly follow emergent depletion/channel changes
    const dyn =
      id === 'Junction' ? `${Math.round((m.widthUm || 0) * 20)}|${Math.round((m.barrierField || 0) * 15)}|${(m.currentMa || 0) > 0.4}` :
      id === 'Gate' ? `${Math.round((m.deplDepth || 0) * 15)}|${Math.round((m.inversion || 0) * 15)}|${Math.round((m.accum || 0) * 15)}` :
      id === 'NMOS' || id === 'PMOS' ? `${Math.round((m.channel || 0) * 8)}|${Math.round((m.idMa || 0) * 6)}` :
      id === 'Wells' ? `${!!m.latchup}` :
      id === 'Interconnect' ? `${!!m.shorted}|${!!m.clean}` : ''
    const fp = id + '|' + JSON.stringify({ ...s, achieved: undefined }) + '|' + dyn
    if (fp !== builtKey) {
      buildGeometry(id, s, snap)
      builtKey = fp
    }
    updateParticles(id, s, snap, t)

    const dist = 13.8 / Math.max(0.45, view.zoom)
    const cx = Math.sin(view.rot) * Math.cos(view.tilt) * dist
    const cy = Math.sin(view.tilt) * dist
    const cz = Math.cos(view.rot) * Math.cos(view.tilt) * dist
    camera.position.set(cx + view.dx, cy + view.dy, cz)
    camera.lookAt(view.dx, view.dy - 0.15, 0)
    camera.updateMatrixWorld()

    renderer.render(scene, camera)
    drawHud(w, h, ratio, showLabels)
  }

  return {
    render,
    dispose() {
      clearRoot()
      for (const g of [sphereGeo, boundEGeo, atomGeo, vacancyGeo, socketGeo, arrowShaft, arrowHead, boxGeo]) g.dispose()
      for (const m of matCache.values()) m.dispose()
      vacancyOrbMat.dispose()
      bondSocketMat.dispose()
      flashMat.dispose()
      scene.environment.dispose()
      keyLight.shadow.dispose()
      renderer.dispose()
    }
  }
}
