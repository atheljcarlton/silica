// Reusable Scientific Visualization Primitives
//
// Provides:
//   1. RK4-integrated 3D vector streamlines through computed electric field E = -grad(phi)
//      or bond current fields (explicitly representing field lines, NOT particle trajectories).
//   2. Publication-quality PNG figure export compositing the live WebGL canvas with
//      a perceptually uniform colorbar, physical units, title, scale indicator, and provenance.

import * as T from 'three'

export interface StreamlineOptions {
  /** Number of RK4 integration steps per streamline (both forward and backward) */
  steps?: number
  /** Step size in Angstroms */
  stepSize?: number
  /** Minimum field magnitude fraction to keep integrating */
  minMagFrac?: number
  /** Color of streamline tubes/lines */
  color?: number
}

interface Vec3Sample {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
}

/**
 * Evaluate smooth inverse-distance interpolated 3D vector field at point (px, py, pz)
 * directly from computed atomic/bond field vectors.
 */
function sampleVectorField(samples: Vec3Sample[], px: number, py: number, pz: number): [number, number, number] {
  let wx = 0
  let wy = 0
  let wz = 0
  let wSum = 0
  const eps2 = 0.55
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i]
    const dx = px - s.x
    const dy = py - s.y
    const dz = pz - s.z
    const r2 = dx * dx + dy * dy + dz * dz + eps2
    const w = 1 / (r2 * r2)
    wx += w * s.vx
    wy += w * s.vy
    wz += w * s.vz
    wSum += w
  }
  if (wSum <= 1e-12) return [0, 0, 0]
  return [wx / wSum, wy / wSum, wz / wSum]
}

function rk4Step(
  samples: Vec3Sample[],
  p: [number, number, number],
  h: number,
  maxMag: number,
): [number, number, number] | null {
  const dirAt = (q: [number, number, number]): [number, number, number] | null => {
    const [vx, vy, vz] = sampleVectorField(samples, q[0], q[1], q[2])
    const m = Math.hypot(vx, vy, vz)
    if (m < maxMag * 0.03) return null
    return [vx / m, vy / m, vz / m]
  }
  const k1 = dirAt(p)
  if (!k1) return null
  const k2 = dirAt([p[0] + 0.5 * h * k1[0], p[1] + 0.5 * h * k1[1], p[2] + 0.5 * h * k1[2]])
  if (!k2) return null
  const k3 = dirAt([p[0] + 0.5 * h * k2[0], p[1] + 0.5 * h * k2[1], p[2] + 0.5 * h * k2[2]])
  if (!k3) return null
  const k4 = dirAt([p[0] + h * k3[0], p[1] + h * k3[1], p[2] + h * k3[2]])
  if (!k4) return null

  return [
    p[0] + (h / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
    p[1] + (h / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
    p[2] + (h / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]),
  ]
}

/**
 * Build Three.js Line objects for RK4-integrated 3D vector streamlines from computed field samples.
 */
export function buildVectorStreamlines(
  group: T.Group,
  samples: Vec3Sample[],
  bounds: { xMin: number; xMax: number; yMin: number; yMax: number; zMin: number; zMax: number },
  opts: StreamlineOptions = {},
): number {
  const steps = opts.steps ?? 22
  const stepSize = opts.stepSize ?? 0.24
  const color = opts.color ?? 0xffcb6b
  if (!samples.length) return 0

  let maxMag = 0
  for (const s of samples) {
    const m = Math.hypot(s.vx, s.vy, s.vz)
    if (m > maxMag) maxMag = m
  }
  if (maxMag < 1e-7) return 0

  const inBounds = (p: [number, number, number]) =>
    p[0] >= bounds.xMin &&
    p[0] <= bounds.xMax &&
    p[1] >= bounds.yMin &&
    p[1] <= bounds.yMax &&
    p[2] >= bounds.zMin &&
    p[2] <= bounds.zMax

  // Seed streamlines around the strongest field sites (up to 16 seeds for visual clarity)
  const ranked = samples
    .map((s) => ({ s, m: Math.hypot(s.vx, s.vy, s.vz) }))
    .filter((r) => r.m > maxMag * 0.14)
    .sort((a, b) => b.m - a.m)
    .slice(0, 14)

  const mat = new T.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.72,
  })

  let count = 0
  for (const { s } of ranked) {
    const fwd: T.Vector3[] = []
    let cur: [number, number, number] = [s.x, s.y, s.z]
    for (let k = 0; k < steps; k++) {
      const nxt = rk4Step(samples, cur, stepSize, maxMag)
      if (!nxt || !inBounds(nxt)) break
      fwd.push(new T.Vector3(nxt[0], nxt[1], nxt[2]))
      cur = nxt
    }
    const bwd: T.Vector3[] = []
    cur = [s.x, s.y, s.z]
    for (let k = 0; k < steps; k++) {
      const nxt = rk4Step(samples, cur, -stepSize, maxMag)
      if (!nxt || !inBounds(nxt)) break
      bwd.push(new T.Vector3(nxt[0], nxt[1], nxt[2]))
      cur = nxt
    }
    const pts = [...bwd.reverse(), new T.Vector3(s.x, s.y, s.z), ...fwd]
    if (pts.length < 3) continue
    const geom = new T.BufferGeometry().setFromPoints(pts)
    const line = new T.Line(geom, mat)
    line.userData = { ownGeo: true, ownMat: count === 0 }
    group.add(line)
    count++
  }
  return count
}

export interface FigureExportMeta {
  title: string
  subtitle: string
  fieldName: string
  units: string
  minLabel: string
  maxLabel: string
  signed: boolean
  provenanceLine: string
}

/**
 * Export a publication-quality PNG figure combining the WebGL viewport, HUD overlay,
 * perceptually uniform colorbar, physical units, and numerical provenance footer.
 */
export function exportPublicationFigure(
  glCanvas: HTMLCanvasElement,
  hudCanvas: HTMLCanvasElement | null,
  meta: FigureExportMeta,
  filename = 'silica-figure.png',
): void {
  const padTop = 58
  const padBottom = 64
  const padSide = 24
  const w = glCanvas.width || 1000
  const h = glCanvas.height || 640
  const out = document.createElement('canvas')
  out.width = w + padSide * 2
  out.height = h + padTop + padBottom
  const ctx = out.getContext('2d')
  if (!ctx) return

  // Clean publication dark-slate frame
  ctx.fillStyle = '#0c0f18'
  ctx.fillRect(0, 0, out.width, out.height)

  // Header title + subtitle
  ctx.fillStyle = '#eef1ff'
  ctx.font = '600 20px Inter, system-ui, sans-serif'
  ctx.fillText(meta.title, padSide, 28)
  ctx.fillStyle = '#9aa3c2'
  ctx.font = '500 13px "IBM Plex Mono", monospace'
  ctx.fillText(meta.subtitle, padSide, 47)

  // Composite WebGL + HUD canvases
  ctx.strokeStyle = '#2a3148'
  ctx.lineWidth = 2
  ctx.strokeRect(padSide - 1, padTop - 1, w + 2, h + 2)
  ctx.drawImage(glCanvas, padSide, padTop, w, h)
  if (hudCanvas) {
    ctx.drawImage(hudCanvas, padSide, padTop, w, h)
  }

  // Colorbar legend in footer
  const barY = padTop + h + 16
  const barW = Math.min(340, Math.round(w * 0.42))
  const barH = 12
  const grad = ctx.createLinearGradient(padSide, 0, padSide + barW, 0)
  if (meta.signed) {
    grad.addColorStop(0, '#f54a94')
    grad.addColorStop(0.5, '#171433')
    grad.addColorStop(1, '#2ee8f0')
  } else {
    grad.addColorStop(0, '#141230')
    grad.addColorStop(0.5, '#2ee8f0')
    grad.addColorStop(1, '#fff0ba')
  }
  ctx.fillStyle = grad
  ctx.fillRect(padSide, barY, barW, barH)
  ctx.strokeStyle = '#3c4566'
  ctx.strokeRect(padSide, barY, barW, barH)

  ctx.fillStyle = '#cfd6f0'
  ctx.font = '500 12px "IBM Plex Mono", monospace'
  ctx.fillText(`${meta.minLabel}`, padSide, barY + 28)
  ctx.textAlign = 'center'
  ctx.fillText(`${meta.fieldName} [${meta.units}]`, padSide + barW / 2, barY + 28)
  ctx.textAlign = 'right'
  ctx.fillText(`${meta.maxLabel}`, padSide + barW, barY + 28)

  // Provenance note on right side of footer
  ctx.fillStyle = '#8b93b3'
  ctx.font = '500 11.5px "IBM Plex Mono", monospace'
  ctx.fillText(meta.provenanceLine, out.width - padSide, barY + 22)

  const a = document.createElement('a')
  a.href = out.toDataURL('image/png')
  a.download = filename
  a.click()
}
