// Universal Scientific Inspector
//
// Provides synchronized mathematical, matrix, numerical validation, hardware/GPU profiling,
// cross-backend verification, and reproducible JSON/CSV export for ANY active solver.

import React, { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  XCircle,
  Cpu,
  Sigma,
  Grid,
  ShieldCheck,
  Download,
  RefreshCw,
} from 'lucide-react'
import type {
  EquationTerm,
  ExplorationDepth,
  HardwareCapabilities,
  ModelProvenance,
  SolverDiagnostics,
} from '../types'
import type { CrossBackendComparison, PythonBackendHealth } from '../backends/pythonClient'

export interface UniversalInspectorProps {
  depth: ExplorationDepth
  provenance: ModelProvenance
  diagnostics: SolverDiagnostics
  equations: EquationTerm[]
  hardware: HardwareCapabilities | null
  pythonHealth: PythonBackendHealth
  /** Optional square real Hamiltonian matrix [N * N] for click-to-inspect heatmap */
  hamiltonian?: Float64Array | null
  hamiltonianDim?: number
  basisLabel?: (index: number) => string
  /** Optional cross-backend comparison result + trigger */
  crossCompare?: CrossBackendComparison | null
  onRunCrossCompare?: () => void
  crossCompareBusy?: boolean
  /** Optional GPU observable verification metrics */
  gpuCheck?: { gpuTimeMs: number; maxDiff: number; backendLabel: string } | null
  /** Active highlighted equation term ID */
  activeTermId: string | null
  onSelectTerm: (id: string | null) => void
  /** Export JSON handler */
  onExportJson: () => void
}

type InspectorTab = 'equations' | 'validation' | 'matrix' | 'compute'

function HamiltonianMatrixCanvas({
  matrix,
  dim,
  basisLabel,
}: {
  matrix: Float64Array
  dim: number
  basisLabel?: (idx: number) => string
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [selectedCell, setSelectedCell] = useState<{ i: number; j: number; val: number } | null>(
    null,
  )

  useEffect(() => {
    const cvs = canvasRef.current
    if (!cvs || dim <= 0) return
    const ctx = cvs.getContext('2d')
    if (!ctx) return
    const size = cvs.width
    ctx.clearRect(0, 0, size, size)

    let maxAbs = 1e-6
    for (let k = 0; k < matrix.length; k++) {
      const a = Math.abs(matrix[k])
      if (a > maxAbs) maxAbs = a
    }

    const cell = size / dim
    for (let i = 0; i < dim; i++) {
      for (let j = 0; j < dim; j++) {
        const v = matrix[i * dim + j]
        if (Math.abs(v) < 1e-12) {
          ctx.fillStyle = '#0e121e'
        } else {
          const norm = Math.min(1, Math.abs(v) / maxAbs)
          if (v > 0) {
            // Cyan-amber positive diagonal
            const r = Math.round(35 + 185 * norm)
            const g = Math.round(110 + 135 * norm)
            const b = Math.round(145 + 90 * norm)
            ctx.fillStyle = `rgb(${r},${g},${b})`
          } else {
            // Rose-violet negative hopping
            const r = Math.round(140 + 108 * norm)
            const g = Math.round(40 + 55 * norm)
            const b = Math.round(110 + 75 * norm)
            ctx.fillStyle = `rgb(${r},${g},${b})`
          }
        }
        ctx.fillRect(j * cell, i * cell, Math.ceil(cell), Math.ceil(cell))
      }
    }

    if (selectedCell) {
      ctx.strokeStyle = '#64ffe8'
      ctx.lineWidth = 1.5
      ctx.strokeRect(
        selectedCell.j * cell,
        selectedCell.i * cell,
        Math.max(2, cell),
        Math.max(2, cell),
      )
    }
  }, [matrix, dim, selectedCell])

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const j = Math.max(0, Math.min(dim - 1, Math.floor(((e.clientX - rect.left) / rect.width) * dim)))
    const i = Math.max(0, Math.min(dim - 1, Math.floor(((e.clientY - rect.top) / rect.height) * dim)))
    setSelectedCell({ i, j, val: matrix[i * dim + j] })
  }

  const label = (idx: number) => (basisLabel ? basisLabel(idx) : `Site #${idx}`)

  return (
    <div className="sciMatrixWrap">
      <div className="sciMatrixRow">
        <canvas
          ref={canvasRef}
          width={184}
          height={184}
          className="sciMatrixCanvas"
          onClick={handleClick}
          title="Click any matrix element H_ij to inspect its basis states and eV coupling"
        />
        <div className="sciMatrixInfo">
          <div className="sciTinyHead">
            H_C ({dim} × {dim} real Hermitian)
          </div>
          <p className="sciMuted">
            Click any matrix entry to inspect its basis state interaction in eV. Diagonal = on-site
            potential + kinetic offset; off-diagonal = nearest-neighbor hopping −t.
          </p>
          {selectedCell ? (
            <div className="sciCellCard">
              <div>
                <strong>
                  H[{selectedCell.i}, {selectedCell.j}]
                </strong>{' '}
                = <code>{selectedCell.val.toFixed(5)} eV</code>
              </div>
              <div className="sciMuted">
                Row: {label(selectedCell.i)} · Col: {label(selectedCell.j)}
              </div>
              <div className="sciMuted">
                Role:{' '}
                {selectedCell.i === selectedCell.j
                  ? 'On-site energy U(x_i) + 2t'
                  : Math.abs(selectedCell.i - selectedCell.j) === 1
                    ? 'Nearest-neighbor hopping −t'
                    : 'Zero (sparse tridiagonal)'}
              </div>
            </div>
          ) : (
            <div className="sciCellCard sciMuted">Click a cell in H_C to inspect H_ij.</div>
          )}
        </div>
      </div>
    </div>
  )
}

export function UniversalInspector(props: UniversalInspectorProps) {
  const {
    depth,
    provenance,
    diagnostics,
    equations,
    hardware,
    pythonHealth,
    hamiltonian,
    hamiltonianDim,
    basisLabel,
    crossCompare,
    onRunCrossCompare,
    crossCompareBusy,
    gpuCheck,
    activeTermId,
    onSelectTerm,
    onExportJson,
  } = props

  const [tab, setTab] = useState<InspectorTab>(
    depth === 'research' ? 'validation' : 'equations',
  )

  useEffect(() => {
    if (depth === 'research') setTab('compute')
    else if (depth === 'mathematical') setTab('equations')
  }, [depth])

  const passCount = diagnostics.checks.filter((c) => c.passed).length
  const allPass = passCount === diagnostics.checks.length

  return (
    <aside className="sciInspector" aria-label="Universal Scientific Inspector">
      <div className="sciInspectorHead">
        <div>
          <span className="sciRegimeTag">{provenance.regime.replace('-', ' ')}</span>
          <h3>{provenance.modelName}</h3>
        </div>
        <button className="sciMiniBtn" onClick={onExportJson} title="Export reproducible JSON">
          <Download size={13} /> Export JSON
        </button>
      </div>

      <div className="sciTabStrip" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'equations'}
          className={tab === 'equations' ? 'on' : ''}
          onClick={() => setTab('equations')}
        >
          <Sigma size={13} /> Math
        </button>
        <button
          role="tab"
          aria-selected={tab === 'validation'}
          className={tab === 'validation' ? 'on' : ''}
          onClick={() => setTab('validation')}
        >
          <ShieldCheck size={13} /> Verify{' '}
          <span className={allPass ? 'sciBadgeOk' : 'sciBadgeBad'}>
            {passCount}/{diagnostics.checks.length}
          </span>
        </button>
        {hamiltonian && hamiltonianDim ? (
          <button
            role="tab"
            aria-selected={tab === 'matrix'}
            className={tab === 'matrix' ? 'on' : ''}
            onClick={() => setTab('matrix')}
          >
            <Grid size={13} /> Matrix H
          </button>
        ) : null}
        <button
          role="tab"
          aria-selected={tab === 'compute'}
          className={tab === 'compute' ? 'on' : ''}
          onClick={() => setTab('compute')}
        >
          <Cpu size={13} /> Compute
        </button>
      </div>

      <div className="sciInspectorBody">
        {tab === 'equations' && (
          <>
            <div className="sciEqBox">
              <div className="sciTinyHead">Governing Equation</div>
              <code className="sciEqFormula">{provenance.governingEquation}</code>
              <div className="sciMuted" style={{ marginTop: 6 }}>
                Method: {provenance.numericalMethod}
              </div>
            </div>

            <div className="sciTinyHead" style={{ marginTop: 10 }}>
              Click an equation term to highlight its contribution
            </div>
            <div className="sciTermList">
              {equations.map((term) => {
                const active = activeTermId === term.id
                return (
                  <button
                    key={term.id}
                    className={'sciTermCard' + (active ? ' active' : '')}
                    style={{
                      borderLeftColor: term.highlightColor || '#55f5de',
                    }}
                    onClick={() => onSelectTerm(active ? null : term.id)}
                  >
                    <div className="sciTermTop">
                      <code>{term.symbol}</code>
                      <strong>{term.value}</strong>
                    </div>
                    <div className="sciMuted">{term.meaning}</div>
                  </button>
                )
              })}
            </div>

            <div className="sciTinyHead" style={{ marginTop: 10 }}>
              Physical Assumptions &amp; Validity Scope ({provenance.validationScope})
            </div>
            <ul className="sciAssumptions">
              {provenance.assumptions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </>
        )}

        {tab === 'validation' && (
          <div className="sciCheckList">
            {diagnostics.checks.map((c) => (
              <div key={c.id} className={'sciCheckRow ' + (c.passed ? 'ok' : 'bad')}>
                <div className="sciCheckTitle">
                  {c.passed ? (
                    <CheckCircle2 size={14} className="good" />
                  ) : (
                    <XCircle size={14} className="bad" />
                  )}
                  <span>{c.label}</span>
                </div>
                <div className="sciCheckMeta">
                  <span>
                    Measured:{' '}
                    <code>
                      {Math.abs(c.measured) > 0 && Math.abs(c.measured) < 1e-3
                        ? c.measured.toExponential(2)
                        : c.measured.toFixed(4)}{' '}
                      {c.units}
                    </code>
                  </span>
                  <span>
                    Ref: <code>{c.reference}</code> (tol {c.tolerance.toExponential(1)})
                  </span>
                </div>
                {c.notes && <div className="sciMuted">{c.notes}</div>}
              </div>
            ))}
            <div className="sciTinyHead" style={{ marginTop: 10 }}>
              Literature References
            </div>
            <ul className="sciAssumptions">
              {provenance.references.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        )}

        {tab === 'matrix' && hamiltonian && hamiltonianDim ? (
          <HamiltonianMatrixCanvas
            matrix={hamiltonian}
            dim={hamiltonianDim}
            basisLabel={basisLabel}
          />
        ) : null}

        {tab === 'compute' && (
          <div className="sciComputeWrap">
            <div className="sciKvGrid">
              <div>
                <span>Active Solver</span>
                <strong>{diagnostics.profile.backend}</strong>
              </div>
              <div>
                <span>Precision</span>
                <strong>{diagnostics.profile.precision.toUpperCase()}</strong>
              </div>
              <div>
                <span>Solve Time</span>
                <strong>{diagnostics.profile.solveTimeMs.toFixed(2)} ms</strong>
              </div>
              <div>
                <span>Buffer Footprint</span>
                <strong>{(diagnostics.profile.memoryBytes / 1024).toFixed(1)} KB</strong>
              </div>
              <div>
                <span>WebGPU</span>
                <strong>
                  {hardware?.webgpu
                    ? `Ready (${hardware.webgpuAdapterName || 'GPU'})`
                    : 'Fallback (CPU FP64)'}
                </strong>
              </div>
              <div>
                <span>Python SciPy</span>
                <strong>
                  {pythonHealth.online
                    ? `Online (Py ${pythonHealth.python}${pythonHealth.hasCuda ? ' + CUDA' : ''})`
                    : 'Offline (optional)'}
                </strong>
              </div>
            </div>

            <div className="sciMuted" style={{ marginTop: 8 }}>
              Discretization: <code>{diagnostics.profile.gridSummary}</code>
            </div>

            {gpuCheck && (
              <div className="sciCellCard" style={{ marginTop: 8 }}>
                <strong>WebGPU WGSL Kernel Cross-Check</strong>
                <div className="sciMuted">
                  {gpuCheck.backendLabel} · {gpuCheck.gpuTimeMs.toFixed(2)} ms · max |FP32 GPU −
                  FP64 CPU| = <code>{gpuCheck.maxDiff.toExponential(2)}</code>
                </div>
              </div>
            )}

            {onRunCrossCompare && (
              <div className="sciCrossBox">
                <div className="sciTermTop">
                  <strong>Independent Backend Verification</strong>
                  <button
                    className="sciMiniBtn"
                    onClick={onRunCrossCompare}
                    disabled={crossCompareBusy}
                    title="Connect to optional local Python SciPy backend (python backend/server.py) and cross-verify FP64 results"
                  >
                    <RefreshCw size={12} />{' '}
                    {crossCompareBusy
                      ? 'Verifying…'
                      : pythonHealth.online
                        ? 'Verify vs Python SciPy'
                        : 'Connect & Verify SciPy'}
                  </button>
                </div>
                {crossCompare ? (
                  <div className="sciMuted" style={{ marginTop: 6 }}>
                    <div>
                      Status:{' '}
                      <strong className={crossCompare.agreed ? 'good' : 'bad'}>
                        {crossCompare.agreed ? 'EXACT AGREEMENT' : 'DISCREPANCY'}
                      </strong>{' '}
                      ({crossCompare.algorithm})
                    </div>
                    <div>
                      max |ΔT(E)| = <code>{crossCompare.maxTransmissionDiff.toExponential(2)}</code>{' '}
                      · |ΔI_D| = <code>{crossCompare.currentDiffUa.toExponential(2)} µA</code>
                    </div>
                    <div>
                      Browser: {crossCompare.browserTimeMs.toFixed(1)} ms · Native SciPy:{' '}
                      {crossCompare.nativeTimeMs.toFixed(1)} ms
                    </div>
                  </div>
                ) : (
                  <div className="sciMuted" style={{ marginTop: 4 }}>
                    Browser-only mode works standalone. Optionally run{' '}
                    <code>python backend/server.py</code> to cross-check FP64 SciPy/LAPACK results.
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  )
}
