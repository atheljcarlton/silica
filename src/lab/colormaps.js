// Layer 3 (Rendering Support): Perceptually Uniform Scientific Colormaps
// Shared identically between 3D volumetric slices/isosurfaces and numerical legend colorbars.

function lerpStops(stops, t) {
  const u = Math.max(0, Math.min(1, t))
  const scaled = u * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(scaled))
  const f = scaled - i
  const a = stops[i], b = stops[i + 1]
  return [
    a[0] + (b[0] - a[0]) * f,
    a[1] + (b[1] - a[1]) * f,
    a[2] + (b[2] - a[2]) * f
  ]
}

const PALETTES = {
  viridis: [
    [0.06, 0.05, 0.14],
    [0.24, 0.16, 0.48],
    [0.18, 0.44, 0.56],
    [0.21, 0.72, 0.47],
    [0.95, 0.90, 0.24]
  ],
  plasma: [
    [0.06, 0.04, 0.16],
    [0.39, 0.07, 0.58],
    [0.76, 0.22, 0.49],
    [0.96, 0.55, 0.25],
    [0.98, 0.94, 0.38]
  ],
  magenta: [
    [0.07, 0.06, 0.14],
    [0.32, 0.11, 0.42],
    [0.68, 0.20, 0.68],
    [0.95, 0.45, 0.84],
    [1.00, 0.85, 0.96]
  ],
  cyan: [
    [0.05, 0.08, 0.16],
    [0.08, 0.30, 0.48],
    [0.10, 0.62, 0.74],
    [0.36, 0.92, 0.88],
    [0.86, 1.00, 0.98]
  ],
  // Diverging cool-blue (negative) -> deep neutral slate (zero) -> warm crimson/amber (positive)
  diverging: [
    [0.18, 0.62, 1.00],
    [0.14, 0.30, 0.62],
    [0.10, 0.11, 0.18],
    [0.68, 0.20, 0.28],
    [1.00, 0.56, 0.24]
  ]
}

export function sampleColormap(paletteName, t) {
  return lerpStops(PALETTES[paletteName] || PALETTES.viridis, t)
}

export function cssGradientForPalette(paletteName) {
  const stops = PALETTES[paletteName] || PALETTES.viridis
  const parts = stops.map((rgb, i) => {
    const pct = Math.round((i / (stops.length - 1)) * 100)
    return `rgb(${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)}) ${pct}%`
  })
  return `linear-gradient(90deg, ${parts.join(', ')})`
}
