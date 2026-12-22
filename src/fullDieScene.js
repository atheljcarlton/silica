// Full 92,909,120-MOSFET Bare-Die 3D WebGL Renderer with:
//   - Always-visible CMOS transistor silicon across the ENTIRE die from 0.5× to 25,000× zoom
//     (procedural anti-aliased CMOS standard-cell GPU shader on unexpanded L1..L6 memory silicon
//      that seamlessly hands off to real 3D extruded 4-MOSFET NAND meshes at L7!)
//   - Translucent semantic hierarchical color overlays that systematically subdivide as you zoom in
//   - Multi-layer M1/M2/M3/M4 interconnects + physical 3D Copper Vias + live causal wavefronts
//   - Real-time VLSI floorplan switching

import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { queryVisibleLOD, CPU_REGION_COLORS } from './dieHierarchy.js'

function dieEnv() {
  const w = 256, h = 128, buf = new Float32Array(w * h * 4)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const u = i / w, v = j / h, p = (j * w + i) * 4
    const l = (x, y, s, t) => Math.exp(-(((u - x) / s) ** 2 + ((v - y) / t) ** 2))
    const a = l(.24, .7, .08, .2) * 3.8 + l(.65, .78, .12, .09) * 3.6 + l(.82, .52, .02, .14) * 4.2
    const base = .08 + v * .22
    buf[p] = base + a
    buf[p + 1] = base + a * 0.98
    buf[p + 2] = base * 1.25 + a * 1.05
    buf[p + 3] = 1
  }
  const tex = new T.DataTexture(buf, w, h, T.RGBAFormat, T.FloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.needsUpdate = true
  return tex
}

/**
 * Custom anti-aliased GPU ShaderMaterial that renders real repeating CMOS NAND standard-cell
 * silicon fabric (N-well, PMOS, NMOS, polysilicon gates, M1/M2 word/bitlines) across every
 * unexpanded memory bank (L1..L6), tinted by a sleek translucent semantic component overlay!
 * Ensures transistors are visually unmistakable from 0.5× full-chip view all the way until
 * individual 3D extruded 4-MOSFET NAND meshes take over at L7!
 */
function createCmosArrayMaterial() {
  return new T.ShaderMaterial({
    uniforms: {
      uOverlayAlpha: { value: 0.26 },
      uTime: { value: 0 }
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vInstColor;
      varying vec2 vInstMeta;
      attribute vec2 aMeta; // x = activeGlow (0..1), y = bitFill (0..1)
      void main() {
        vUv = uv;
        vInstColor = instanceColor;
        vInstMeta = aMeta;
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uOverlayAlpha;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vInstColor;
      varying vec2 vInstMeta;

      void main() {
        // Compute multi-scale anti-aliased CMOS standard-cell pattern in tile-local UV space
        // so every tile (whether RAM4K, RAM512, Register, or Bit) visibly shows dense real CMOS transistor rows!
        float cellFreqX = 8.0;
        float cellFreqY = 6.0;
        vec2 gridUv = vUv * vec2(cellFreqX, cellFreqY);
        vec2 cell = fract(gridUv);
        vec2 cellId = floor(gridUv);

        // Deterministic per-cell signal variation driven by tile bit-fill state
        float h = fract(sin(dot(cellId + floor(vWorldPos.xz * 2.0), vec2(12.9898, 78.233))) * 43758.5453);
        float bitOn = step(1.0 - max(0.18, vInstMeta.y), h);

        // Dark P-substrate base
        vec3 col = vec3(0.10, 0.13, 0.22);

        // Upper N-well band per CMOS standard-cell row
        float inNwell = step(0.50, cell.y) * step(cell.y, 0.92) * step(0.06, cell.x) * step(cell.x, 0.94);
        col = mix(col, vec3(0.28, 0.20, 0.48), inNwell * 0.78);

        // 2 PMOS active channels (upper half, violet when conducting)
        float inP1 = step(0.14, cell.x) * step(cell.x, 0.44) * step(0.57, cell.y) * step(cell.y, 0.85);
        float inP2 = step(0.56, cell.x) * step(cell.x, 0.86) * step(0.57, cell.y) * step(cell.y, 0.85);
        vec3 pCol = mix(vec3(0.36, 0.22, 0.56), vec3(0.82, 0.47, 1.00), 1.0 - bitOn);
        col = mix(col, pCol, max(inP1, inP2));

        // 2 NMOS active channels (lower half, cyan when conducting)
        float inN1 = step(0.14, cell.x) * step(cell.x, 0.44) * step(0.14, cell.y) * step(cell.y, 0.42);
        float inN2 = step(0.56, cell.x) * step(cell.x, 0.86) * step(0.14, cell.y) * step(cell.y, 0.42);
        vec3 nCol = mix(vec3(0.09, 0.29, 0.36), vec3(0.18, 0.94, 0.86), bitOn);
        col = mix(col, nCol, max(inN1, inN2));

        // 2 Polysilicon gate stripes spanning PMOS <-> NMOS (orange when gate=1, crimson when 0)
        float inPoly1 = step(0.25, cell.x) * step(cell.x, 0.33) * step(0.08, cell.y) * step(cell.y, 0.92);
        float inPoly2 = step(0.67, cell.x) * step(cell.x, 0.75) * step(0.08, cell.y) * step(cell.y, 0.92);
        vec3 polyCol = mix(vec3(0.56, 0.20, 0.22), vec3(1.00, 0.58, 0.36), bitOn);
        col = mix(col, polyCol, max(inPoly1, inPoly2));

        // Horizontal M1 output/power rail across cell center
        float inM1 = step(0.45, cell.y) * step(cell.y, 0.53) * step(0.04, cell.x) * step(cell.x, 0.96);
        vec3 m1Col = mix(vec3(0.30, 0.24, 0.28), vec3(0.34, 0.92, 0.82), bitOn);
        col = mix(col, m1Col, inM1 * 0.88);

        // Live active-address wavefront highlight!
        col = mix(col, vec3(1.0, 0.92, 0.58), vInstMeta.x * 0.45);

        // Translucent semantic hierarchical component color overlay (always lets transistors shine through!)
        col = mix(col, vInstColor, clamp(uOverlayAlpha, 0.0, 0.72));

        // Crisp glowing border frame delineating this hierarchical component at the active zoom level!
        vec2 edgeD = min(vUv, 1.0 - vUv);
        float border = 1.0 - smoothstep(0.012, 0.028, min(edgeD.x, edgeD.y));
        vec3 borderCol = mix(vInstColor * 1.25, vec3(1.0, 0.94, 0.65), vInstMeta.x);
        col = mix(col, borderCol, border * (0.45 + uOverlayAlpha * 0.65));

        gl_FragColor = vec4(col, 1.0);
      }
    `
  })
}

/**
 * Lightweight translucent fill + crisp perimeter frame shader for CPU/ALU/Add16/FullAdder/Mux/DFF
 * hierarchical overlays so every abstraction boundary is razor-sharp while live transistors underneath stay 100% visible!
 */
function createOverlayFrameMaterial() {
  return new T.ShaderMaterial({
    uniforms: {
      uFillAlpha: { value: 0.18 },
      uBorderAlpha: { value: 0.85 }
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        vColor = instanceColor;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uFillAlpha;
      uniform float uBorderAlpha;
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vec2 edge = min(vUv, 1.0 - vUv);
        float d = min(edge.x, edge.y);
        float border = 1.0 - smoothstep(0.012, 0.032, d);
        float alpha = max(uFillAlpha, border * uBorderAlpha);
        if (alpha < 0.005) discard;
        vec3 col = mix(vColor, vColor * 1.45 + vec3(0.12), border);
        gl_FragColor = vec4(col, alpha);
      }
    `
  })
}

export function createFullDieRenderer(glCanvas, hudCanvas, die, initialFloorplan) {
  const renderer = new T.WebGLRenderer({ canvas: glCanvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12

  const scene = new T.Scene()
  scene.environment = dieEnv()
  scene.environmentIntensity = 0.72

  const camera = new T.PerspectiveCamera(34, 1, 0.05, 600)

  const key = new T.DirectionalLight(0xfff5e8, 2.0)
  key.position.set(-28, 60, 34)
  const rim = new T.DirectionalLight(0x8fa6ff, 1.45)
  rim.position.set(36, 30, -38)
  const fill = new T.HemisphereLight(0xdce2ff, 0x3b3175, 0.65)
  scene.add(key, rim, fill)

  const boxGeo = new T.BoxGeometry(1, 1, 1)
  const planeGeo = new T.PlaneGeometry(1, 1)
  planeGeo.rotateX(-Math.PI / 2)
  const cylGeo = new T.CylinderGeometry(0.5, 0.5, 1, 8)
  const dummy = new T.Object3D()

  // Reusable PBR & Shader materials
  const baseMat = new T.MeshStandardMaterial({ color: 0x151a2a, metalness: 0.42, roughness: 0.36 })
  const waferMat = new T.MeshStandardMaterial({ color: 0x1a2238, metalness: 0.3, roughness: 0.48 })
  const padMat = new T.MeshStandardMaterial({ color: 0xf0be68, metalness: 0.88, roughness: 0.2 })
  const nwellMat = new T.MeshStandardMaterial({ color: 0x523e88, metalness: 0.22, roughness: 0.45 })
  const mosMat = new T.MeshStandardMaterial({ color: 0xffffff, metalness: 0.25, roughness: 0.3 })
  const polyMat = new T.MeshStandardMaterial({ color: 0xffffff, metalness: 0.38, roughness: 0.32 })
  const metalMat = new T.MeshStandardMaterial({ color: 0xffffff, metalness: 0.78, roughness: 0.24 })
  // Physically separated Active vs Inactive interconnect materials to completely eliminate Z-fighting & meshing!
  const activeWireMat = new T.MeshStandardMaterial({
    color: 0xffffff, metalness: 0.42, roughness: 0.22,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
  })
  const inactiveWireMat = new T.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.24, depthWrite: false
  })
  const cmosArrayMat = createCmosArrayMaterial()
  const overlayMat = createOverlayFrameMaterial()
  const viaMat = new T.MeshStandardMaterial({ color: 0xffffff, metalness: 0.86, roughness: 0.18 })
  const inactiveViaMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false })
  const extraMats = [baseMat, waferMat, padMat, nwellMat, mosMat, polyMat, metalMat, activeWireMat, inactiveWireMat, cmosArrayMat, overlayMat, viaMat, inactiveViaMat]

  const dieFrameGroup = new T.Group()
  scene.add(dieFrameGroup)

  // 1. ALL 2,856 CPU CMOS NAND STANDARD CELLS (= 11,424 MOSFETs) + extracted M1/M2 routes
  const N = die.cells.length
  const W = die.wires.length
  const nwellInst = new T.InstancedMesh(boxGeo, nwellMat, N)
  const pmosInst = new T.InstancedMesh(boxGeo, mosMat, N * 2)
  const nmosInst = new T.InstancedMesh(boxGeo, mosMat, N * 2)
  const polyInst = new T.InstancedMesh(boxGeo, polyMat, N * 2)
  const outRailInst = new T.InstancedMesh(boxGeo, metalMat, N)
  // Active (elevated, solid, luminous) vs Inactive (recessed, quiet translucent) CPU cell-level wires & vias
  const cpuWireActiveInst = new T.InstancedMesh(boxGeo, activeWireMat, W * 2)
  const cpuWireInactiveInst = new T.InstancedMesh(boxGeo, inactiveWireMat, W * 2)
  const cpuViaActiveInst = new T.InstancedMesh(cylGeo, viaMat, W * 3)
  const cpuViaInactiveInst = new T.InstancedMesh(cylGeo, inactiveViaMat, W * 3)
  cpuWireActiveInst.renderOrder = 4
  cpuWireInactiveInst.renderOrder = 2
  for (const inst of [nwellInst, pmosInst, nmosInst, polyInst, outRailInst, cpuWireActiveInst, cpuWireInactiveInst, cpuViaActiveInst, cpuViaInactiveInst]) {
    inst.frustumCulled = false
    scene.add(inst)
  }

  // 2. DYNAMIC HIERARCHICAL LOD POOLS FOR ALL 92,897,696 MEMORY/ROM/SCREEN/KEYBOARD/MEMCTRL MOSFETs!
  const MAX_TILES = 3600
  const MAX_OVERLAYS = 400
  const MAX_MEM_NANDS = 4800
  const MAX_INT_ROUTES = 2000
  const MAX_INT_VIAS = 2000
  const MAX_GLOBAL_ROUTES = 1200
  const MAX_GLOBAL_VIAS = 1200

  // Tile mesh uses the custom CMOS Transistor Array Shader with per-instance (activeGlow, bitFill) attribute!
  const tileGeo = planeGeo.clone()
  const tileMetaArr = new Float32Array(MAX_TILES * 2)
  const tileMetaAttr = new T.InstancedBufferAttribute(tileMetaArr, 2)
  tileGeo.setAttribute('aMeta', tileMetaAttr)
  const tileInst = new T.InstancedMesh(tileGeo, cmosArrayMat, MAX_TILES)

  // Translucent semantic color overlays (for CPU blocks & L7 Mux/DFF subframes so transistors stay 100% visible!)
  const overlayInst = new T.InstancedMesh(planeGeo, overlayMat, MAX_OVERLAYS)

  let memNwellInst = new T.InstancedMesh(boxGeo, nwellMat, MAX_MEM_NANDS)
  let memPmosInst = new T.InstancedMesh(boxGeo, mosMat, MAX_MEM_NANDS * 2)
  let memNmosInst = new T.InstancedMesh(boxGeo, mosMat, MAX_MEM_NANDS * 2)
  let memPolyInst = new T.InstancedMesh(boxGeo, polyMat, MAX_MEM_NANDS * 2)
  let memOutInst = new T.InstancedMesh(boxGeo, metalMat, MAX_MEM_NANDS)
  // Split ALL intra-macro/hierarchical routes & global buses into Active (solid elevated) vs Inactive (quiet recessed translucent)!
  let intRouteActiveInst = new T.InstancedMesh(boxGeo, activeWireMat, MAX_INT_ROUTES)
  let intRouteInactiveInst = new T.InstancedMesh(boxGeo, inactiveWireMat, MAX_INT_ROUTES)
  let intViaActiveInst = new T.InstancedMesh(cylGeo, viaMat, MAX_INT_VIAS)
  let intViaInactiveInst = new T.InstancedMesh(cylGeo, inactiveViaMat, MAX_INT_VIAS)
  let globalRouteActiveInst = new T.InstancedMesh(boxGeo, activeWireMat, MAX_GLOBAL_ROUTES)
  let globalRouteInactiveInst = new T.InstancedMesh(boxGeo, inactiveWireMat, MAX_GLOBAL_ROUTES)
  let globalViaActiveInst = new T.InstancedMesh(cylGeo, viaMat, MAX_GLOBAL_VIAS)
  let globalViaInactiveInst = new T.InstancedMesh(cylGeo, inactiveViaMat, MAX_GLOBAL_VIAS)
  intRouteActiveInst.renderOrder = 5
  intRouteInactiveInst.renderOrder = 2
  globalRouteActiveInst.renderOrder = 6
  globalRouteInactiveInst.renderOrder = 3

  for (const inst of [
    tileInst, overlayInst, memNwellInst, memPmosInst, memNmosInst, memPolyInst, memOutInst,
    intRouteActiveInst, intRouteInactiveInst, intViaActiveInst, intViaInactiveInst,
    globalRouteActiveInst, globalRouteInactiveInst, globalViaActiveInst, globalViaInactiveInst
  ]) {
    inst.count = 0
    inst.frustumCulled = false
    scene.add(inst)
  }

  // 3. Embedded Live 512×256 Screen Preview Texture (subtle translucent blend over Screen's transistors when zoomed out)
  const scrData = new Uint8Array(512 * 256 * 4)
  const scrTex = new T.DataTexture(scrData, 512, 256, T.RGBAFormat)
  scrTex.colorSpace = T.SRGBColorSpace
  scrTex.magFilter = T.NearestFilter
  scrTex.minFilter = T.LinearFilter
  scrTex.flipY = true
  const scrMat = new T.MeshBasicMaterial({ map: scrTex, transparent: true, opacity: 0.45, toneMapped: false, depthWrite: false })
  const scrMesh = new T.Mesh(new T.PlaneGeometry(1, 1), scrMat)
  scrMesh.rotation.x = -Math.PI / 2
  scene.add(scrMesh)
  extraMats.push(scrMat)

  // 4. Selection wireframe box
  const hiGroup = new T.Group()
  const hiFillMat = new T.MeshBasicMaterial({ color: 0x68ffec, transparent: true, opacity: 0.12, depthWrite: false })
  const hiEdgeMat = new T.LineBasicMaterial({ color: 0x82fff0 })
  hiGroup.add(new T.Mesh(boxGeo, hiFillMat), new T.LineSegments(new T.EdgesGeometry(boxGeo), hiEdgeMat))
  hiGroup.visible = false
  scene.add(hiGroup)
  extraMats.push(hiFillMat, hiEdgeMat)

  // Color palette objects (zero per-frame GC!)
  const cOffP = new T.Color(0x5b3785), cOnP = new T.Color(0xd278ff)
  const cOffN = new T.Color(0x164a59), cOnN = new T.Color(0x28f5df)
  const cPolyLo = new T.Color(0x8c3035), cPolyHi = new T.Color(0xff925c)
  const cWireLo = new T.Color(0x47363d), cWireHi = new T.Color(0x52e8ce)
  const cViaLo = new T.Color(0x8a6d4b), cViaHi = new T.Color(0xffd97d)
  const cWaveFlash = new T.Color(0xfff4ad)
  const cBuilt = new T.Color(0x4be3b7), cRef = new T.Color(0x3a3e60)
  const cActiveBank = new T.Color(0xffcf6e), cWriteBank = new T.Color(0xff785a)
  const cCritGold = new T.Color(0xffdd44)
  const tmpCol = new T.Color(), tmpCol2 = new T.Color()

  let floorplan = null
  let lastLod = null
  let lastScrCycle = -1
  let lastZoom = 1
  let lastCycles = -1
  let lastSt = null
  let prevSt = null

  function rebuildDieFrame(fp) {
    while (dieFrameGroup.children.length) {
      const ch = dieFrameGroup.children[0]
      dieFrameGroup.remove(ch)
      if (ch.userData?.ownGeo && ch.geometry) ch.geometry.dispose()
    }
    const dieW = fp.dieW, dieH = fp.dieH
    const baseGeo = new RoundedBoxGeometry(dieW + 4, 2.0, dieH + 4, 2, 0.4)
    const dieBase = new T.Mesh(baseGeo, baseMat)
    dieBase.position.y = -1.05
    dieBase.userData = { ownGeo: true }
    dieFrameGroup.add(dieBase)

    // Wafer top sits strictly at y = 0.000
    const wGeo = new T.BoxGeometry(dieW, 0.2, dieH)
    const wafer = new T.Mesh(wGeo, waferMat)
    wafer.position.y = -0.1
    wafer.userData = { ownGeo: true }
    dieFrameGroup.add(wafer)

    // Gold perimeter bond pads
    const nxPads = Math.max(24, Math.round(dieW * 0.45))
    const nzPads = Math.max(16, Math.round(dieH * 0.45))
    const padInst = new T.InstancedMesh(boxGeo, padMat, (nxPads + nzPads) * 2)
    let pi = 0
    for (let i = 0; i < nxPads; i++) {
      const x = -dieW / 2 + 2 + (i / (nxPads - 1)) * (dieW - 4)
      for (const s of [-1, 1]) {
        dummy.position.set(x, 0.08, s * (dieH / 2 - 0.85))
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(1.05, 0.14, 0.82)
        dummy.updateMatrix()
        padInst.setMatrixAt(pi++, dummy.matrix)
      }
    }
    for (let i = 0; i < nzPads; i++) {
      const z = -dieH / 2 + 2.5 + (i / (nzPads - 1)) * (dieH - 5)
      for (const s of [-1, 1]) {
        dummy.position.set(s * (dieW / 2 - 0.85), 0.08, z)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(0.82, 0.14, 1.05)
        dummy.updateMatrix()
        padInst.setMatrixAt(pi++, dummy.matrix)
      }
    }
    padInst.instanceMatrix.needsUpdate = true
    dieFrameGroup.add(padInst)

    // Subtle macro substrate pads strictly at y ∈ [0.000, 0.008] so NOTHING at y >= 0.014 is ever buried!
    for (const box of fp.placed) {
      const slab = new T.Mesh(boxGeo, waferMat)
      slab.position.set(0.5 * (box.x0 + box.x1), 0.004, 0.5 * (box.z0 + box.z1))
      slab.scale.set(box.w + 0.5, 0.008, box.h + 0.5)
      dieFrameGroup.add(slab)
    }
  }

  function reserve(mesh,required){
    if(mesh.instanceMatrix.count>=required)return mesh
    const next=new T.InstancedMesh(mesh.geometry,mesh.material,Math.pow(2,Math.ceil(Math.log2(Math.max(16,required)))))
    next.frustumCulled=false
    next.renderOrder=mesh.renderOrder
    scene.remove(mesh);mesh.dispose();scene.add(next)
    return next
  }
  function rebuildCpuGeometry(fp) {
    for(const mesh of [nwellInst,pmosInst,nmosInst,polyInst,outRailInst,cpuWireActiveInst,cpuWireInactiveInst,cpuViaActiveInst,cpuViaInactiveInst])mesh.visible=!fp.custom
    if(fp.custom)return
    const cpuBox = fp.blockMap.CPU
    if (!cpuBox) return
    die.relayoutCpu(cpuBox)

    for (let i = 0; i < N; i++) {
      const c = die.cells[i]
      const w = c.cw, h = c.ch

      dummy.rotation.set(0, 0, 0)
      dummy.position.set(c.x, 0.04, c.z - h * 0.23)
      dummy.scale.set(w * 0.96, 0.035, h * 0.44)
      dummy.updateMatrix()
      nwellInst.setMatrixAt(i, dummy.matrix)

      for (let k = 0; k < 2; k++) {
        const ox = (k === 0 ? -0.22 : 0.22) * w
        dummy.position.set(c.x + ox, 0.08, c.z - h * 0.23)
        dummy.scale.set(w * 0.36, 0.045, h * 0.30)
        dummy.updateMatrix()
        pmosInst.setMatrixAt(i * 2 + k, dummy.matrix)

        dummy.position.set(c.x + ox, 0.08, c.z + h * 0.23)
        dummy.scale.set(w * 0.36, 0.045, h * 0.30)
        dummy.updateMatrix()
        nmosInst.setMatrixAt(i * 2 + k, dummy.matrix)

        dummy.position.set(c.x + ox, 0.135, c.z)
        dummy.scale.set(w * 0.11, 0.065, h * 0.88)
        dummy.updateMatrix()
        polyInst.setMatrixAt(i * 2 + k, dummy.matrix)
      }

      dummy.position.set(c.x, 0.195, c.z)
      dummy.scale.set(w * 0.86, 0.038, h * 0.14)
      dummy.updateMatrix()
      outRailInst.setMatrixAt(i, dummy.matrix)
    }

    for (const inst of [nwellInst, pmosInst, nmosInst, polyInst, outRailInst]) {
      inst.instanceMatrix.needsUpdate = true
    }
  }

  function rebuildGlobalBuses(fp) {
    const rCount = fp.routes.length
    globalRouteActiveInst = reserve(globalRouteActiveInst, rCount)
    globalRouteInactiveInst = reserve(globalRouteInactiveInst, rCount)
    const vCount = fp.vias.length
    globalViaActiveInst = reserve(globalViaActiveInst, vCount)
    globalViaInactiveInst = reserve(globalViaInactiveInst, vCount)

    const scrBox = !fp.custom && fp.blockMap.Screen
    if (scrBox) {
      scrMesh.visible = true
      scrMesh.position.set(0.5 * (scrBox.x0 + scrBox.x1), 0.04, 0.5 * (scrBox.z0 + scrBox.z1) + scrBox.h * 0.04)
      scrMesh.scale.set(scrBox.w * 0.88, scrBox.h * 0.78, 1)
    } else {
      scrMesh.visible = false
    }
  }

  function setFloorplan(fp) {
    floorplan = fp
    rebuildDieFrame(fp)
    rebuildCpuGeometry(fp)
    rebuildGlobalBuses(fp)
  }

  setFloorplan(initialFloorplan)

  function readGlobalBit(st, signal, bit) {
    return floorplan.custom?0:((st[signal]||0)>>>bit)&1
  }

  function updateDynamicScene(lens, hierarchyTint, wavePhase, doneMap, selectedTarget, lod, zoom) {
    const st = die.stats()
    if (st.cycles !== lastCycles) {
      prevSt = lastSt ? { ...lastSt } : { ...st }
      lastSt = { ...st }
      lastCycles = st.cycles
    }
    const maxPass = Math.max(1, st.maxPass)
    const activePass = wavePhase * (maxPass + 1)
    const isHier = lens === 'hierarchy'
    const showCritPath = !!floorplan.showCritPath

    // Tune translucent semantic overlay strength: ALWAYS lets the real transistors show through!
    cmosArrayMat.uniforms.uOverlayAlpha.value =
      isHier ? 0.38 :
      lens === 'progress' ? 0.45 :
      lens === 'activity' ? 0.50 :
      hierarchyTint ? 0.20 : 0.04
    overlayMat.uniforms.uFillAlpha.value = isHier ? 0.16 : (lens === 'signals' && hierarchyTint) ? 0.08 : 0.0
    overlayMat.uniforms.uBorderAlpha.value = isHier ? 0.92 : (lens === 'signals' && hierarchyTint) ? 0.65 : 0.0

    const wireMode = floorplan.wireMode || 'dim' // 'dim' (default) | 'active' | 'solid'
    const showInactive = wireMode !== 'active'
    inactiveWireMat.opacity = wireMode === 'solid' ? 0.65 : 0.22
    inactiveViaMat.opacity = wireMode === 'solid' ? 0.60 : 0.20

    const showGlobalBuses = floorplan.layers!=='devices'
    const showLocal=floorplan.layers!=='global' && showGlobalBuses
    // Cell-level M1/M2 CPU wires appear cleanly as soon as you zoom into CPU/ALU (zoom >= 1.9),
    // and critical-path wires remain visible at ANY zoom when Critical Path Highlighter is toggled on!
    const showCpuCellWires = showLocal && !floorplan.custom && zoom >= 1.9
    const showCritWires = showCritPath && !floorplan.custom
    cpuWireActiveInst.visible = showCpuCellWires || showCritWires
    cpuWireInactiveInst.visible = showCpuCellWires && showInactive
    cpuViaActiveInst.visible = showCpuCellWires || showCritWires
    cpuViaInactiveInst.visible = showCpuCellWires && showInactive
    const trace=floorplan.traceLane
    const isTracedSeg = r => !!(trace && r.netId === trace.netId && r.bit === trace.bit)
    const highlight=(mesh,i,r,base)=>{
      if(!trace) return mesh.setColorAt(i,base)
      tmpCol2.copy(base)
      if(isTracedSeg(r))tmpCol2.set('#fff9a0').multiplyScalar(3)
      else tmpCol2.multiplyScalar(.15)
      mesh.setColorAt(i,tmpCol2)
    }
    globalRouteActiveInst.visible = showGlobalBuses
    globalRouteInactiveInst.visible = showGlobalBuses && showInactive
    globalViaActiveInst.visible = showGlobalBuses
    globalViaInactiveInst.visible = showGlobalBuses && showInactive
    intRouteActiveInst.visible = showLocal
    intRouteInactiveInst.visible = showLocal && showInactive
    intViaActiveInst.visible = showLocal
    intViaInactiveInst.visible = showLocal && showInactive

    // 1. Update CPU 2,856 live NAND cells (11,424 MOSFETs) — ALWAYS rendered as real transistors!
    for (let i = 0; i < N; i++) {
      const c = die.cells[i]
      const reached = !c.toggled || c.arrival <= activePass
      const flash = c.toggled && Math.abs(c.arrival - activePass) < 1.35
      const outV = reached ? c.valOut : c.prevOut
      const aV = c.valA, bV = c.valB

      if (showCritPath) {
        if (c.onCritPath) {
          tmpCol.copy(flash ? cWaveFlash : cCritGold)
          pmosInst.setColorAt(i * 2, tmpCol); pmosInst.setColorAt(i * 2 + 1, tmpCol)
          nmosInst.setColorAt(i * 2, tmpCol); nmosInst.setColorAt(i * 2 + 1, tmpCol)
          polyInst.setColorAt(i * 2, cWaveFlash); polyInst.setColorAt(i * 2 + 1, cWaveFlash)
          outRailInst.setColorAt(i, tmpCol)
        } else {
          tmpCol.copy(aV === 0 ? cOnP : cOffP).multiplyScalar(0.30)
          pmosInst.setColorAt(i * 2, tmpCol); pmosInst.setColorAt(i * 2 + 1, tmpCol)
          tmpCol.copy(aV === 1 ? cOnN : cOffN).multiplyScalar(0.30)
          nmosInst.setColorAt(i * 2, tmpCol); nmosInst.setColorAt(i * 2 + 1, tmpCol)
          tmpCol.copy(cPolyLo).multiplyScalar(0.32)
          polyInst.setColorAt(i * 2, tmpCol); polyInst.setColorAt(i * 2 + 1, tmpCol)
          tmpCol.copy(outV ? cWireHi : cWireLo).multiplyScalar(0.28)
          outRailInst.setColorAt(i, tmpCol)
        }
      } else if (lens === 'progress') {
        const built = !!doneMap[c.chip]
        tmpCol.copy(built ? cBuilt : cRef)
        if (built && outV) tmpCol.lerp(cWaveFlash, 0.28)
        pmosInst.setColorAt(i * 2, tmpCol); pmosInst.setColorAt(i * 2 + 1, tmpCol)
        nmosInst.setColorAt(i * 2, tmpCol); nmosInst.setColorAt(i * 2 + 1, tmpCol)
        polyInst.setColorAt(i * 2, built ? cPolyHi : cPolyLo); polyInst.setColorAt(i * 2 + 1, built ? cPolyHi : cPolyLo)
        outRailInst.setColorAt(i, tmpCol)
      } else if (lens === 'activity') {
        const act = c.activity
        tmpCol.setRGB(0.14 + act * 0.86, 0.12 + act * act * 0.72, 0.28 + (1 - act) * 0.15)
        if (flash) tmpCol.copy(cWaveFlash)
        pmosInst.setColorAt(i * 2, tmpCol); pmosInst.setColorAt(i * 2 + 1, tmpCol)
        nmosInst.setColorAt(i * 2, tmpCol); nmosInst.setColorAt(i * 2 + 1, tmpCol)
        polyInst.setColorAt(i * 2, tmpCol); polyInst.setColorAt(i * 2 + 1, tmpCol)
        outRailInst.setColorAt(i, tmpCol)
      } else {
        // Both 'signals' AND 'hierarchy' keep the real live PMOS/NMOS/Poly/Metal transistor colors underneath
        // the translucent semantic overlay!
        const p1 = aV === 0 ? cOnP : cOffP, p2 = bV === 0 ? cOnP : cOffP
        const n1 = aV === 1 ? cOnN : cOffN, n2 = bV === 1 ? cOnN : cOffN
        pmosInst.setColorAt(i * 2, flash ? cWaveFlash : p1)
        pmosInst.setColorAt(i * 2 + 1, flash ? cWaveFlash : p2)
        nmosInst.setColorAt(i * 2, flash ? cWaveFlash : n1)
        nmosInst.setColorAt(i * 2 + 1, flash ? cWaveFlash : n2)
        polyInst.setColorAt(i * 2, aV ? cPolyHi : cPolyLo)
        polyInst.setColorAt(i * 2 + 1, bV ? cPolyHi : cPolyLo)
        outRailInst.setColorAt(i, flash ? cWaveFlash : outV ? cWireHi : cWireLo)
      }
    }

    // 1b. Update CPU cell-level M1/M2 wires — wavefront-gated by src.arrival <= activePass!
    let cwAct = 0, cwInact = 0, cvAct = 0, cvInact = 0
    if (showCpuCellWires || showCritWires) {
      for (let i = 0; i < W; i++) {
        const w = die.wires[i]
        const isCrit = !!(showCritPath && w.onCritPath)
        if (!showCpuCellWires && !isCrit) continue
        const src = die.cells[w.from]
        const dst = die.cells[w.to]
        if (!src || !dst) continue
        const srcReached = !src.toggled || src.arrival <= activePass
        const wireVal = srcReached ? (w.node.v ? 1 : 0) : (src.prevOut ? 1 : 0)
        const isAct = isCrit || !!wireVal
        const flash = src.toggled && Math.abs(src.arrival - activePass) < 1.5
        if (!isAct && !showInactive) continue

        const x = dst.x + (w.k ? 0.22 : -0.22) * dst.cw
        const z = dst.z - 0.34 * dst.ch
        const rz = src.z + ((w.from % 37) / 37 - 0.5) * 0.12 * src.ch
        // Active signals sit cleanly ABOVE inactive signals (+0.008) with deterministic per-wire stagger (ZERO Z-fighting!)
        const stagger = (i % 7) * 0.0011
        const yH = isCrit ? 0.40 + stagger : (isAct ? 0.246 : 0.233) + stagger
        const yV = isCrit ? 0.44 + stagger : (isAct ? 0.302 : 0.289) + stagger
        const th = isCrit ? Math.max(0.022, 0.055 / Math.max(1, zoom * 0.5)) : isAct ? 0.0115 : 0.0072

        if (isCrit) {
          tmpCol.copy(flash ? cWaveFlash : cCritGold)
        } else if (lens === 'activity') {
          const act = src.activity
          tmpCol.setRGB(0.16 + act * 0.84, 0.14 + act * act * 0.7, 0.26)
        } else if (lens === 'progress') {
          tmpCol.copy(doneMap[src.chip] ? cBuilt : cRef)
        } else {
          tmpCol.copy(flash ? cWaveFlash : isAct ? cWireHi : cWireLo)
        }

        const wMesh = isAct ? cpuWireActiveInst : cpuWireInactiveInst
        const vMesh = isAct ? cpuViaActiveInst : cpuViaInactiveInst
        dummy.rotation.set(0, 0, 0)
        dummy.position.set((src.x + x) * 0.5, yH, rz)
        dummy.scale.set(Math.abs(src.x - x) + th, th * 0.85, th)
        dummy.updateMatrix()
        const wi1 = isAct ? cwAct++ : cwInact++
        wMesh.setMatrixAt(wi1, dummy.matrix)
        wMesh.setColorAt(wi1, tmpCol)

        dummy.position.set(x, yV, (rz + z) * 0.5)
        dummy.scale.set(th, th * 0.85, Math.abs(rz - z) + th)
        dummy.updateMatrix()
        const wi2 = isAct ? cwAct++ : cwInact++
        wMesh.setMatrixAt(wi2, dummy.matrix)
        wMesh.setColorAt(wi2, tmpCol)

        const vCol = isCrit ? cCritGold : flash ? cWaveFlash : isAct ? cViaHi : cViaLo
        for (const [vx, vz, lo, hi] of [[src.x, rz, 0.195, yH], [x, rz, yH, yV], [x, z, 0.135, yV]]) {
          dummy.position.set(vx, (hi + lo) * 0.5, vz)
          dummy.scale.set(th * 1.4, Math.abs(hi - lo), th * 1.4)
          dummy.updateMatrix()
          const vi = isAct ? cvAct++ : cvInact++
          vMesh.setMatrixAt(vi, dummy.matrix)
          vMesh.setColorAt(vi, vCol)
        }
      }
    }
    cpuWireActiveInst.count = cwAct
    cpuWireInactiveInst.count = cwInact
    cpuViaActiveInst.count = cvAct
    cpuViaInactiveInst.count = cvInact
    cpuWireActiveInst.instanceMatrix.needsUpdate = true
    cpuWireInactiveInst.instanceMatrix.needsUpdate = true
    cpuViaActiveInst.instanceMatrix.needsUpdate = true
    cpuViaInactiveInst.instanceMatrix.needsUpdate = true

    // 2. Update Global Multi-Layer M3/M4 Buses & Copper Vias — causally wavefront-gated by wavePhase!
    const signalPhase = sig =>
      (sig === 'pc' || sig === 'instruction') ? 0.06
      : (sig === 'ramOut' || sig === 'scrOut' || sig === 'inM' || sig === 'key') ? 0.72
      : 0.48

    if (showGlobalBuses) {
      const rCount = floorplan.routes.length
      let ga = 0, gi = 0
      for (let i = 0; i < rCount; i++) {
        const r = floorplan.routes[i]
        const arrPhase = signalPhase(r.signal)
        const curBit = readGlobalBit(st, r.signal, r.bit)
        const prevBit = prevSt ? readGlobalBit(prevSt, r.signal, r.bit) : curBit
        const bitOn = !!(wavePhase >= arrPhase ? curBit : prevBit)
        const traced = isTracedSeg(r)
        if (!bitOn && !traced && !showInactive) continue
        const busFlash = bitOn && Math.abs(wavePhase - arrPhase) < 0.16

        const elevated = bitOn || traced
        const baseY = r.layer === 'M3' ? 0.54 : 0.72
        const y = baseY + (elevated ? 0.012 : -0.008) + ((r.bit || 0) % 8) * 0.0014
        const th = elevated ? 0.044 : 0.024
        const dx = r.x1 - r.x0, dz = r.z1 - r.z0
        const len = Math.hypot(dx, dz)
        dummy.position.set(0.5 * (r.x0 + r.x1), y, 0.5 * (r.z0 + r.z1))
        dummy.rotation.set(0, 0, 0)
        if (Math.abs(dx) >= Math.abs(dz)) dummy.scale.set(len + th, elevated ? 0.032 : 0.018, th)
        else dummy.scale.set(th, elevated ? 0.032 : 0.018, len + th)
        dummy.updateMatrix()

        if (elevated) {
          tmpCol.set(r.color)
          if (busFlash) tmpCol.lerp(cWaveFlash, 0.65)
          else if (!bitOn && traced) tmpCol.multiplyScalar(0.75)
          globalRouteActiveInst.setMatrixAt(ga, dummy.matrix)
          highlight(globalRouteActiveInst, ga, r, tmpCol)
          ga++
        } else {
          tmpCol.set(r.color).multiplyScalar(0.45)
          globalRouteInactiveInst.setMatrixAt(gi, dummy.matrix)
          highlight(globalRouteInactiveInst, gi, r, tmpCol)
          gi++
        }
      }
      globalRouteActiveInst.count = ga
      globalRouteInactiveInst.count = gi
      globalRouteActiveInst.instanceMatrix.needsUpdate = true
      globalRouteInactiveInst.instanceMatrix.needsUpdate = true

      const vCount = floorplan.vias.length
      let gva = 0, gvi = 0
      for (let i = 0; i < vCount; i++) {
        const v = floorplan.vias[i]
        const arrPhase = signalPhase(v.signal)
        const curBit = readGlobalBit(st, v.signal, v.bit)
        const prevBit = prevSt ? readGlobalBit(prevSt, v.signal, v.bit) : curBit
        const bitOn = !!(wavePhase >= arrPhase ? curBit : prevBit)
        const traced = isTracedSeg(v)
        if (!bitOn && !traced && !showInactive) continue
        const elevated = bitOn || traced
        const isM34 = v.fromLayer === 'M3' && v.toLayer === 'M4'
        const rad = elevated ? 0.048 : 0.028
        const bitStagger = ((v.bit || 0) % 8) * 0.0014
        const yM3 = 0.54 + (elevated ? 0.012 : -0.008) + bitStagger
        const yM4 = 0.72 + (elevated ? 0.012 : -0.008) + bitStagger
        const lo = isM34 ? yM3 : 0.290
        const hi = isM34 ? yM4 : yM3 + 0.006
        dummy.position.set(v.x, 0.5 * (lo + hi), v.z)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(rad, Math.max(0.01, hi - lo), rad)
        dummy.updateMatrix()
        if (elevated) {
          globalViaActiveInst.setMatrixAt(gva, dummy.matrix)
          highlight(globalViaActiveInst, gva, v, cViaHi)
          gva++
        } else {
          globalViaInactiveInst.setMatrixAt(gvi, dummy.matrix)
          highlight(globalViaInactiveInst, gvi, v, cViaLo)
          gvi++
        }
      }
      globalViaActiveInst.count = gva
      globalViaInactiveInst.count = gvi
      globalViaActiveInst.instanceMatrix.needsUpdate = true
      globalViaInactiveInst.instanceMatrix.needsUpdate = true
    }

    // 3. Update Dynamic Hierarchical LOD Tiles (Procedural CMOS Transistor Silicon + Translucent Overlays!)
    //    ALL strictly positioned at y >= 0.016 (ABOVE the y = 0.008 substrate slab so NOTHING ever disappears!)
    let tIdx = 0
    let oIdx = 0
    for (const tile of lod.tiles) {
      const tw = tile.x1 - tile.x0, th = tile.z1 - tile.z0
      const cx = 0.5 * (tile.x0 + tile.x1), cz = 0.5 * (tile.z0 + tile.z1)

      if (tile.isCpuOverlay || tile.isSubFrame) {
        if ((isHier || hierarchyTint) && oIdx < MAX_OVERLAYS) {
          const ovY = tile.isCpuOverlay ? 0.34 : 0.015
          dummy.position.set(cx, ovY, cz)
          dummy.rotation.set(0, 0, 0)
          dummy.scale.set(tw, 1, th)
          dummy.updateMatrix()
          overlayInst.setMatrixAt(oIdx, dummy.matrix)
          tmpCol.set(tile.color)
          overlayInst.setColorAt(oIdx, tmpCol)
          oIdx++
        }
        continue
      }
      if (tIdx >= MAX_TILES) continue

      // Every unexpanded L1..L6 memory tile sits at y = 0.016 (strictly above substrate y=0.008)
      // and renders live CMOS transistor rows underneath its translucent semantic color tint!
      dummy.position.set(cx, 0.016, cz)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(tw, 1, th)
      dummy.updateMatrix()
      tileInst.setMatrixAt(tIdx, dummy.matrix)

      let activeGlow = 0
      if (tile.writing && wavePhase > 0.55) activeGlow = 1.0
      else if (tile.active && (tile.domain === 'ROM32K' ? wavePhase < 0.45 : wavePhase > 0.45)) activeGlow = 0.72
      else if (tile.active) activeGlow = 0.32
      tileMetaArr[tIdx * 2] = activeGlow
      tileMetaArr[tIdx * 2 + 1] = tile.kind === 'Bit' ? tile.bitVal : (tile.fillFrac || 0.35)

      if (lens === 'progress') {
        const chipName = tile.kind === 'ARegister' || tile.kind === 'DRegister' ? 'Register'
          : tile.kind === 'MemCtrl' ? 'Memory'
          : tile.kind === 'ROM32K' ? 'Computer'
          : tile.kind === 'Screen' || tile.kind === 'Keyboard' ? 'Memory'
          : tile.kind
        tmpCol.copy(doneMap[chipName] ? cBuilt : cRef)
      } else if (lens === 'activity') {
        const act = tile.writing ? 0.95 : tile.active ? 0.65 : (tile.fillFrac || 0) * 0.2
        tmpCol.setRGB(0.14 + act * 0.86, 0.12 + act * act * 0.72, 0.28 + (1 - act) * 0.16)
      } else {
        tmpCol.set(tile.color)
        if (tile.writing && wavePhase > 0.55) tmpCol.lerp(cWriteBank, 0.5)
        else if (tile.active) tmpCol.lerp(cActiveBank, 0.35)
      }
      tileInst.setColorAt(tIdx, tmpCol)
      tIdx++
    }
    tileInst.count = tIdx
    overlayInst.count = oIdx
    tileInst.instanceMatrix.needsUpdate = true
    overlayInst.instanceMatrix.needsUpdate = true
    tileMetaAttr.needsUpdate = true

    // 4. Update Dynamically Expanded Memory/ROM/Screen Leaf 4-MOSFET CMOS NAND Standard Cells (L7)!
    //    Positioned strictly at y >= 0.018 (ABOVE the y = 0.008 substrate AND y = 0.015 Mux/DFF translucent overlay!)
    const mnCount = lod.leafNands.length
    memNwellInst=reserve(memNwellInst,mnCount*2)
    memPmosInst=reserve(memPmosInst,mnCount*2)
    memNmosInst=reserve(memNmosInst,mnCount*2)
    memPolyInst=reserve(memPolyInst,mnCount*2)
    memOutInst=reserve(memOutInst,mnCount*2)
    memNwellInst.count = mnCount
    memPmosInst.count = mnCount * 2
    memNmosInst.count = mnCount * 2
    memPolyInst.count = mnCount * 2
    memOutInst.count = mnCount
    for (let i = 0; i < mnCount; i++) {
      const c = lod.leafNands[i]
      const w = c.cw, h = c.ch
      const scaleH = Math.max(0.0007, Math.min(0.035, Math.min(w, h) * 0.24))
      const y0 = 0.018
      dummy.rotation.set(0, 0, 0)

      dummy.position.set(c.x, y0 + scaleH * 0.3, c.z - h * 0.23)
      dummy.scale.set(w * 0.96, scaleH * 0.55, h * 0.44)
      dummy.updateMatrix()
      if(c.access)dummy.matrix.makeScale(0,0,0)
      memNwellInst.setMatrixAt(i, dummy.matrix)

      for (let k = 0; k < 2; k++) {
        const ox = (k === 0 ? -0.22 : 0.22) * w
        dummy.position.set(c.x + ox, y0 + scaleH * 0.85, c.z - h * 0.23)
        dummy.scale.set(w * 0.36, scaleH * 0.72, h * 0.30)
        dummy.updateMatrix()
        if(c.access)dummy.matrix.makeScale(0,0,0)
        memPmosInst.setMatrixAt(i * 2 + k, dummy.matrix)

        dummy.position.set(c.x + ox, y0 + scaleH * 0.85, c.z + h * 0.23)
        dummy.scale.set(w * 0.36, scaleH * 0.72, h * 0.30)
        dummy.updateMatrix()
        memNmosInst.setMatrixAt(i * 2 + k, dummy.matrix)

        dummy.position.set(c.x + ox, y0 + scaleH * 1.48, c.z)
        dummy.scale.set(w * 0.11, scaleH * 0.92, h * 0.88)
        dummy.updateMatrix()
        memPolyInst.setMatrixAt(i * 2 + k, dummy.matrix)
      }

      dummy.position.set(c.x, y0 + scaleH * 2.15, c.z)
      dummy.scale.set(w * 0.86, scaleH * 0.55, h * 0.15)
      dummy.updateMatrix()
      if(c.sram)dummy.matrix.makeScale(0,0,0)
      memOutInst.setMatrixAt(i, dummy.matrix)

      const flash = c.writing && wavePhase > 0.6
      // Always render authentic PMOS/NMOS/Poly/M1 transistor states (tinted lightly in Hierarchy mode!)
      const p1 = flash ? cWaveFlash : c.valA === 0 ? cOnP : cOffP
      const p2 = flash ? cWaveFlash : c.valB === 0 ? cOnP : cOffP
      const n1 = flash ? cWaveFlash : c.valA === 1 ? cOnN : cOffN
      const n2 = flash ? cWaveFlash : c.valB === 1 ? cOnN : cOffN
      if (isHier) {
        tmpCol2.set(c.color)
        memPmosInst.setColorAt(i * 2, tmpCol.copy(p1).lerp(tmpCol2, 0.32))
        memPmosInst.setColorAt(i * 2 + 1, tmpCol.copy(p2).lerp(tmpCol2, 0.32))
        memNmosInst.setColorAt(i * 2, tmpCol.copy(n1).lerp(tmpCol2, 0.32))
        memNmosInst.setColorAt(i * 2 + 1, tmpCol.copy(n2).lerp(tmpCol2, 0.32))
        memPolyInst.setColorAt(i * 2, c.valA ? cPolyHi : cPolyLo)
        memPolyInst.setColorAt(i * 2 + 1, c.valB ? cPolyHi : cPolyLo)
        memOutInst.setColorAt(i, tmpCol.copy(c.valOut ? cWireHi : cWireLo).lerp(tmpCol2, 0.25))
      } else {
        memPmosInst.setColorAt(i * 2, p1)
        memPmosInst.setColorAt(i * 2 + 1, p2)
        memNmosInst.setColorAt(i * 2, n1)
        memNmosInst.setColorAt(i * 2 + 1, n2)
        memPolyInst.setColorAt(i * 2, c.valA ? cPolyHi : cPolyLo)
        memPolyInst.setColorAt(i * 2 + 1, c.valB ? cPolyHi : cPolyLo)
        memOutInst.setColorAt(i, flash ? cWaveFlash : c.valOut ? cWireHi : cWireLo)
      }
    }
    for (const inst of [memNwellInst, memPmosInst, memNmosInst, memPolyInst, memOutInst]) {
      inst.instanceMatrix.needsUpdate = true
    }

    // 5. Update Intra-Macro & Hierarchical CPU/ALU Buses & Vias — wavefront-gated + always keep traced lanes visible!
    const irCount = showLocal ? lod.internalRoutes.length : 0
    intRouteActiveInst = reserve(intRouteActiveInst, irCount)
    intRouteInactiveInst = reserve(intRouteInactiveInst, irCount)
    let ira = 0, iri = 0
    for (let i = 0; i < irCount; i++) {
      const r = lod.internalRoutes[i]
      const reached = !r.srcToggled || (r.srcArrival ?? 0) <= activePass
      const sigVal = r.srcToggled !== undefined ? (reached ? r.active : r.prevActive) : r.active
      const flash = !!(r.srcToggled && Math.abs((r.srcArrival ?? 0) - activePass) < 1.5)
      const traced = isTracedSeg(r)
      const isCrit = !!(showCritPath && r.onCritPath)
      const isAct = traced || isCrit || !!(sigVal || flash)
      if (!isAct && !showInactive) continue
      const routeThick = r.width * (isCrit ? 1.55 : isAct ? 1.24 : 0.64)
      const y = r.y + (isAct ? Math.max(0.004, r.width * 0.55) : -Math.max(0.002, r.width * 0.25))
      const dx = r.x1 - r.x0, dz = r.z1 - r.z0
      const len = Math.hypot(dx, dz)
      dummy.position.set(0.5 * (r.x0 + r.x1), y, 0.5 * (r.z0 + r.z1))
      dummy.rotation.set(0, 0, 0)
      if (Math.abs(dx) >= Math.abs(dz)) dummy.scale.set(Math.max(routeThick, len + routeThick), routeThick * (isAct ? 0.55 : 0.32), routeThick)
      else dummy.scale.set(routeThick, routeThick * (isAct ? 0.55 : 0.32), Math.max(routeThick, len + routeThick))
      dummy.updateMatrix()
      if (isAct) {
        tmpCol.copy(isCrit ? cCritGold : flash ? cWaveFlash : r.isBus ? tmpCol2.set(r.color || '#52e8ce').lerp(cWaveFlash, 0.28) : cActiveBank)
        intRouteActiveInst.setMatrixAt(ira, dummy.matrix)
        highlight(intRouteActiveInst, ira, r, tmpCol)
        ira++
      } else {
        tmpCol.copy(r.color ? tmpCol2.set(r.color).multiplyScalar(0.55) : cWireLo)
        intRouteInactiveInst.setMatrixAt(iri, dummy.matrix)
        highlight(intRouteInactiveInst, iri, r, tmpCol)
        iri++
      }
    }
    intRouteActiveInst.count = ira
    intRouteInactiveInst.count = iri
    intRouteActiveInst.instanceMatrix.needsUpdate = true
    intRouteInactiveInst.instanceMatrix.needsUpdate = true

    const ivCount = showLocal ? lod.internalVias.length : 0
    intViaActiveInst = reserve(intViaActiveInst, ivCount)
    intViaInactiveInst = reserve(intViaInactiveInst, ivCount)
    let iva = 0, ivi = 0
    for (let i = 0; i < ivCount; i++) {
      const v = lod.internalVias[i]
      const reached = !v.srcToggled || (v.srcArrival ?? 0) <= activePass
      const sigVal = v.srcToggled !== undefined ? (reached ? v.active : v.prevActive) : v.active
      const flash = !!(v.srcToggled && Math.abs((v.srcArrival ?? 0) - activePass) < 1.5)
      const traced = isTracedSeg(v)
      const isCrit = !!(showCritPath && v.onCritPath)
      const isAct = traced || isCrit || !!(sigVal || flash)
      if (!isAct && !showInactive) continue
      const routeThick = v.width * (isAct ? 1.45 : 0.9)
      dummy.position.set(v.x, (v.y0 + v.y1) * 0.5, v.z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(routeThick, Math.abs(v.y1 - v.y0), routeThick)
      dummy.updateMatrix()
      if (isAct) {
        intViaActiveInst.setMatrixAt(iva, dummy.matrix)
        highlight(intViaActiveInst, iva, v, isCrit ? cCritGold : flash ? cWaveFlash : cViaHi)
        iva++
      } else {
        intViaInactiveInst.setMatrixAt(ivi, dummy.matrix)
        highlight(intViaInactiveInst, ivi, v, cViaLo)
        ivi++
      }
    }
    intViaActiveInst.count = iva
    intViaInactiveInst.count = ivi
    intViaActiveInst.instanceMatrix.needsUpdate = true
    intViaInactiveInst.instanceMatrix.needsUpdate = true

    // 6. Embedded Live Screen Preview (translucent so Screen's transistors remain visible right through it!)
    const scrAlpha = isHier ? 0 : Math.max(0, Math.min(0.52, 0.72 - (zoom - 1.0) * 0.45))
    scrMat.opacity = scrAlpha
    scrMesh.visible = scrAlpha > 0.02 && !floorplan.custom && !!floorplan.blockMap.Screen
    if (scrMesh.visible && st.cycles !== lastScrCycle) {
      lastScrCycle = st.cycles
      for (let i = 0; i < 8192; i++) {
        const wordVal = die.screen[i] || 0
        const basePx = i * 16
        for (let b = 0; b < 16; b++) {
          const p = (basePx + b) * 4
          if ((wordVal >> b) & 1) {
            scrData[p] = 135; scrData[p + 1] = 255; scrData[p + 2] = 224; scrData[p + 3] = 255
          } else {
            scrData[p] = 16; scrData[p + 1] = 24; scrData[p + 2] = 36; scrData[p + 3] = 180
          }
        }
      }
      scrTex.needsUpdate = true
    }

    // 7. Selection Wireframe Box
    if (selectedTarget) {
      hiGroup.visible = true
      if (selectedTarget.kind === 'cpuCell' && die.cells[selectedTarget.index]) {
        const c = die.cells[selectedTarget.index]
        hiGroup.position.set(c.x, 0.14, c.z)
        hiGroup.scale.set(c.cw * 1.15, 0.24, c.ch * 1.15)
      } else if (selectedTarget.bounds) {
        const { x0, z0, x1, z1 } = selectedTarget.bounds
        const bw = x1 - x0, bh = z1 - z0
        hiGroup.position.set(0.5 * (x0 + x1), 0.04, 0.5 * (z0 + z1))
        hiGroup.scale.set(bw * 1.04, Math.max(0.008, Math.min(0.35, bw * 0.14)), bh * 1.04)
      }
    } else {
      hiGroup.visible = false
    }

    for (const inst of [
      pmosInst, nmosInst, polyInst, outRailInst,
      cpuWireActiveInst, cpuWireInactiveInst, cpuViaActiveInst, cpuViaInactiveInst,
      globalRouteActiveInst, globalRouteInactiveInst, globalViaActiveInst, globalViaInactiveInst,
      tileInst, overlayInst, memPmosInst, memNmosInst, memPolyInst, memOutInst,
      intRouteActiveInst, intRouteInactiveInst, intViaActiveInst, intViaInactiveInst
    ]) {
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    }
  }

  const projVec = new T.Vector3()
  function drawHud(w, h, ratio, zoom, showLabels, lod) {
    const ctx = hudCanvas.getContext('2d')
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, w, h)
    if (!showLabels || !lod) return

    ctx.save()
    ctx.font = '600 10.5px "Inter Variable", Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    for (const lb of lod.hudLabels) {
      projVec.set(lb.x, 0.04, lb.z).project(camera)
      if (projVec.z > 1) continue
      const px = (projVec.x * 0.5 + 0.5) * w
      const py = (-projVec.y * 0.5 + 0.5) * h
      if (px < 24 || px > w - 24 || py < 24 || py > h - 24) continue
      const tw = ctx.measureText(lb.text).width + 12
      ctx.fillStyle = 'rgba(13, 15, 26, 0.84)'
      ctx.strokeStyle = 'rgba(128, 134, 178, 0.34)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.roundRect(px - tw / 2, py - 9.5, tw, 19, 5)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = lb.color || '#e8e9ff'
      ctx.fillText(lb.text, px, py + 0.5)
    }

    if (!floorplan.custom && zoom >= 1.8 && zoom <= 11 && die.regions?.ALU_ADD) {
      const box = die.regions.ALU_ADD
      const sliceW = (box.x1 - box.x0) / 16
      ctx.font = '600 10px "IBM Plex Mono", monospace'
      for (let b = 0; b < 16; b++) {
        const bx = box.x0 + (b + 0.5) * sliceW
        projVec.set(bx, 0.25, box.z0 - 0.32).project(camera)
        if (projVec.z > 1) continue
        const px = (projVec.x * 0.5 + 0.5) * w
        const py = (-projVec.y * 0.5 + 0.5) * h
        if (px < 24 || px > w - 24 || py < 24 || py > h - 24) continue
        ctx.fillStyle = 'rgba(14, 18, 30, 0.86)'
        ctx.beginPath()
        ctx.roundRect(px - 14, py - 8, 28, 16, 4)
        ctx.fill()
        ctx.fillStyle = '#6cf7de'
        ctx.fillText('b' + b, px, py + 0.5)
      }
    }
    ctx.restore()
  }

  const raycaster = new T.Raycaster()
  const groundPlane = new T.Plane(new T.Vector3(0, 1, 0), -0.02)
  const hitPt = new T.Vector3()

  function pickTarget(ndcX, ndcY) {
    raycaster.setFromCamera({ x: ndcX, y: ndcY }, camera)
    if (!raycaster.ray.intersectPlane(groundPlane, hitPt)) return null
    const wx = hitPt.x, wz = hitPt.z

    const pickVisibleTile = includeCpuOverlays => {
      if (!lastLod || !lastLod.tiles.length) return null
      let bestTile = null
      for (const t of lastLod.tiles) {
        if (t.isSubFrame) continue
        if (!includeCpuOverlays && t.isCpuOverlay) continue
        if (wx >= t.x0 && wx <= t.x1 && wz >= t.z0 && wz <= t.z1) {
          if (!bestTile || t.depth > bestTile.depth) bestTile = t
        }
      }
      if (!bestTile) return null
      return {
        kind: 'tile',
        tile: bestTile,
        bounds: { x0: bestTile.x0, z0: bestTile.z0, x1: bestTile.x1, z1: bestTile.z1 }
      }
    }

    const pickMicroscopic = () => {
      if (lastLod && lastLod.leafNands.length) {
        for (const c of lastLod.leafNands) {
          if (Math.abs(wx - c.x) <= c.cw * 0.55 && Math.abs(wz - c.z) <= c.ch * 0.55) {
            return {
              kind: 'memNand',
              cell: c,
              bounds: { x0: c.x - c.cw / 2, z0: c.z - c.ch / 2, x1: c.x + c.cw / 2, z1: c.z + c.ch / 2 }
            }
          }
        }
      }
      const cpuBox = floorplan?.blockMap.CPU
      if (!floorplan.custom && cpuBox && wx >= cpuBox.x0 && wx <= cpuBox.x1 && wz >= cpuBox.z0 && wz <= cpuBox.z1) {
        let best = -1, bestD2 = 0.72
        for (let i = 0; i < N; i++) {
          const c = die.cells[i]
          const d2 = (wx - c.x) ** 2 + (wz - c.z) ** 2
          if (d2 < bestD2) { bestD2 = d2; best = i }
        }
        if (best >= 0) {
          const c = die.cells[best]
          return {
            kind: 'cpuCell',
            index: best,
            cell: c,
            bounds: { x0: c.x - c.cw / 2, z0: c.z - c.ch / 2, x1: c.x + c.cw / 2, z1: c.z + c.ch / 2 }
          }
        }
      }
      return null
    }

    // Progressive hierarchical block picking: at macro/intermediate zoom (< 35×),
    // pick visible architectural blocks (CPU -> ALU -> Add16 -> FullAdder -> HalfAdder -> Xor, RAM, ROM, Screen)
    // FIRST so single-clicking & double-clicking drill down cleanly level by level!
    if (lastZoom < 35) {
      const tileHit = pickVisibleTile(true)
      if (tileHit) return tileHit
      return pickMicroscopic()
    }

    return pickMicroscopic() || pickVisibleTile(true)
  }

  let prevW = 0, prevH = 0, prevRatio = 0

  function render(view, w, h, ratio, lens, hierarchyTint, wavePhase, doneMap, selectedTarget, showLabels) {
    if (w !== prevW || h !== prevH || ratio !== prevRatio) {
      renderer.setPixelRatio(ratio)
      renderer.setSize(w, h, false)
      hudCanvas.width = Math.round(w * ratio)
      hudCanvas.height = Math.round(h * ratio)
      camera.aspect = w / Math.max(1, h)
      prevW = w; prevH = h; prevRatio = ratio
    }
    lastZoom = view.zoom

    // Keep camera strictly ABOVE the y = 0.02 silicon surface at EVERY magnification (0.06x to 25,000x!)
    const dist = 148 / Math.max(0.06, view.zoom)
    camera.near = Math.max(1e-5, dist * 0.008)
    camera.far = Math.max(600, dist * 12)
    camera.updateProjectionMatrix()

    const surfY = !floorplan.custom && die.cells.some(c=>Math.abs(c.x-view.dx)<c.cw&&Math.abs(c.z-view.dz)<c.ch) && view.zoom>200 ? .14 : .022
    const cx = Math.sin(view.rot) * Math.cos(view.tilt) * dist
    const cy = Math.sin(view.tilt) * dist
    const cz = Math.cos(view.rot) * Math.cos(view.tilt) * dist
    camera.position.set(view.dx + cx, surfY + cy, view.dz + cz)
    camera.lookAt(view.dx, surfY, view.dz)
    camera.updateMatrixWorld()

    const lod = queryVisibleLOD(floorplan, die, camera, w, h, view.zoom)
    lastLod = lod

    updateDynamicScene(lens, hierarchyTint, wavePhase, doneMap, selectedTarget, lod, view.zoom)
    renderer.render(scene, camera)
    drawHud(w, h, ratio, view.zoom, showLabels, lod)

    return lod
  }

  return {
    setFloorplan,
    render,
    pickTarget,
    point(x,y){raycaster.setFromCamera({x,y},camera);return raycaster.ray.intersectPlane(groundPlane,new T.Vector3())},
    dispose() {
      boxGeo.dispose(); planeGeo.dispose(); tileGeo.dispose(); cylGeo.dispose()
      scrMesh.geometry.dispose(); scrTex.dispose()
      for (const m of extraMats) m.dispose()
      scene.environment.dispose()
      renderer.dispose()
    }
  }
}
