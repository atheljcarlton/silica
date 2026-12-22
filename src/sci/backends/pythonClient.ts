// Optional Local Python Scientific Computing Backend Client
//
// Communicates with backend/server.py on http://127.0.0.1:8765 when running.
// Never required for browser-only operation — fails gracefully with status 'offline'.

import type { NegfResult } from '../physics/negf'

export interface PythonBackendHealth {
  online: boolean
  python?: string
  numpy?: string
  hasTorch?: boolean
  hasCuda?: boolean
  cudaDevice?: string | null
  precision?: string
  solvers?: string[]
}

export interface CrossBackendComparison {
  solver: string
  browserBackend: string
  nativeBackend: string
  browserTimeMs: number
  nativeTimeMs: number
  maxTransmissionDiff: number
  currentDiffUa: number
  agreed: boolean
  algorithm: string
}

const DEFAULT_URL = 'http://127.0.0.1:8765'

export async function checkPythonBackend(baseUrl = DEFAULT_URL): Promise<PythonBackendHealth> {
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 900)
    const res = await fetch(`${baseUrl}/health`, { signal: ctrl.signal })
    clearTimeout(timer)
    if (!res.ok) return { online: false }
    const data = await res.json()
    return { online: true, ...data }
  } catch {
    return { online: false }
  }
}

/**
 * Run the exact same NEGF problem on the native Python SciPy dense-LU solver
 * and compare T(E) and Landauer current I_D against the browser's O(N) RGF solver.
 */
export async function verifyNegfWithPython(
  browserResult: NegfResult,
  baseUrl = DEFAULT_URL,
): Promise<CrossBackendComparison | null> {
  try {
    const p = browserResult.params
    const res = await fetch(`${baseUrl}/solve/negf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nSites: p.nSites,
        spacingNm: p.spacingNm,
        mEffRatio: p.mEffRatio,
        vds: p.vds,
        efEv: p.efEv,
        tempK: p.tempK,
        etaEv: p.etaEv,
        dephasingEv: p.dephasingEv ?? 0,
        potentialEv: Array.from(browserResult.potentialEv),
        energiesEv: Array.from(browserResult.energiesEv),
      }),
    })
    if (!res.ok) return null
    const data = await res.json()
    const hasDeph = (p.dephasingEv ?? 0) > 1e-9
    const pyT: number[] = (hasDeph && Array.isArray(data.dephasedTransmission) ? data.dephasedTransmission : data.transmission) || []
    const refT = hasDeph ? browserResult.dephasedTransmission : browserResult.transmission
    let maxTDiff = 0
    for (let i = 0; i < Math.min(pyT.length, refT.length); i++) {
      const d = Math.abs(pyT[i] - refT[i])
      if (d > maxTDiff) maxTDiff = d
    }
    const currentDiffUa = Math.abs((data.currentUa ?? 0) - browserResult.currentUa)
    return {
      solver: 'NEGF Quantum Transport',
      browserBackend: 'Browser RGF (FP64)',
      nativeBackend: `Python SciPy (${data.precision ?? 'fp64'})`,
      browserTimeMs: browserResult.diagnostics.profile.solveTimeMs,
      nativeTimeMs: data.solveTimeMs ?? 0,
      maxTransmissionDiff: maxTDiff,
      currentDiffUa,
      agreed: maxTDiff < 1e-8 && currentDiffUa < 1e-6,
      algorithm: data.algorithm ?? 'SciPy LU',
    }
  } catch {
    return null
  }
}

/**
 * Solve a 216-atom (3x3x3 diamond) substitutional P/B supercell via exact sparse
 * SciPy ARPACK shift-invert eigsh on backend/server.py.
 */
export async function solveDonorSupercellWithPython(
  species: 'P' | 'B' = 'P',
  size = 3,
  baseUrl = DEFAULT_URL,
) {
  try {
    const res = await fetch(`${baseUrl}/solve/donor-supercell`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ species, size }),
    })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}
