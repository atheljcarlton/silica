// Unified Backend-Independent Scientific Solver & Observable Contracts
// Strict TypeScript definitions shared across Browser WebGPU, CPU Worker, and Native Python backends.

export type BackendId = 'webgpu' | 'cpu-worker' | 'python-native'

export type PrecisionKind = 'fp32' | 'fp64' | 'fp32-gpu' | 'fp64-cpu' | 'fp64-native'

export type ExplorationDepth = 'guided' | 'mathematical' | 'research'

export interface HardwareCapabilities {
  webgpu: boolean
  webgpuAdapterName: string | null
  webgpuMaxBufferMB: number
  webgl2: boolean
  cpuCores: number
  pythonBackend: {
    available: boolean
    url: string
    cuda: boolean
    deviceName: string | null
    packages: string[]
  }
}

export interface ValidationCheck {
  id: string
  label: string
  passed: boolean
  measured: number
  reference: number
  tolerance: number
  units: string
  notes?: string
}

export interface PerformanceProfile {
  backend: BackendId
  precision: PrecisionKind
  solveTimeMs: number
  gpuKernelMs?: number
  readbackMs?: number
  memoryBytes: number
  iterations: number
  residual: number
  gridSummary: string
}

export interface EquationTerm {
  id: string
  symbol: string
  meaning: string
  value: string
  units: string
  highlightColor?: string
}

export interface ModelProvenance {
  regime:
    | 'quantum-wavepacket'
    | 'atomistic-tb'
    | 'quantum-transport'
    | 'continuum-pde'
    | 'circuit-mna'
  modelName: string
  governingEquation: string
  numericalMethod: string
  assumptions: string[]
  validationScope: 'qualitative-educational' | 'quantitatively-validated'
  references: string[]
}

export interface FieldTensor3D {
  fieldId: string
  label: string
  units: string
  signed: boolean
  palette: string
  nx: number
  ny: number
  nz: number
  bounds: { xMin: number; xMax: number; yMin: number; yMax: number; zMin: number; zMax: number }
  values: Float32Array
  minVal: number
  maxVal: number
  absMax: number
}

export interface VectorField3D {
  label: string
  units: string
  positions: Float32Array
  vectors: Float32Array
  maxMagnitude: number
}

export interface SolverDiagnostics {
  converged: boolean
  iterations: number
  residual: number
  conservationErrors: Record<string, number>
  checks: ValidationCheck[]
  profile: PerformanceProfile
}

export interface ScientificSolver<TParams, TResult> {
  readonly id: string
  readonly name: string
  readonly supportedBackends: BackendId[]
  solve(params: TParams, backend?: BackendId): Promise<{ result: TResult; diagnostics: SolverDiagnostics }>
}
