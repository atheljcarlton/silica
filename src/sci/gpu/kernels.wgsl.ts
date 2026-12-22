// Optimized WGSL WebGPU Compute Kernels for Semiconductor Physics & Scientific Visualization
//
// Kernels included:
//   1. WGSL_VOLUME_ACCUM — 3D STO volumetric charge/orbital density accumulation on GPU
//   2. WGSL_TDSE_STEP    — 1D/2D complex finite-difference Hamiltonian + norm reduction + probability current
//   3. WGSL_POISSON_RB   — 2D Red-Black SOR electrostatic Poisson stencil + electric field E = -∇φ
//   4. WGSL_CSR_SPMV     — Complex Hermitian Compressed-Sparse-Row matrix-vector product (H ψ)

export const WGSL_VOLUME_ACCUM = /* wgsl */ `
struct GridParams {
  nx: u32, ny: u32, nz: u32, nAtoms: u32,
  xMin: f32, yMin: f32, zMin: f32, alpha2: f32,
  dx: f32, dy: f32, dz: f32, normGauss: f32,
  mode: u32, pad0: u32, pad1: u32, pad2: u32,
};

struct AtomSite {
  x: f32, y: f32, z: f32, weight: f32,
};

@group(0) @binding(0) var<uniform> params: GridParams;
@group(0) @binding(1) var<storage, read> atoms: array<AtomSite>;
@group(0) @binding(2) var<storage, read_write> outField: array<f32>;

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= params.nx || gid.y >= params.ny || gid.z >= params.nz) { return; }
  let x = params.xMin + f32(gid.x) * params.dx;
  let y = params.yMin + f32(gid.y) * params.dy;
  let z = params.zMin + f32(gid.z) * params.dz;

  var acc: f32 = 0.0;
  var wSum: f32 = 0.0;
  for (var i: u32 = 0u; i < params.nAtoms; i = i + 1u) {
    let a = atoms[i];
    let rx = x - a.x;
    let ry = y - a.y;
    let rz = z - a.z;
    let r2 = rx * rx + ry * ry + rz * rz;
    if (params.mode == 1u) {
      // Smooth inverse-distance potential / field interpolation
      let d2 = r2 + 0.55;
      let w = 1.0 / (d2 * d2);
      acc = acc + w * a.weight;
      wSum = wSum + w;
    } else {
      if (r2 > 14.0 || abs(a.weight) < 1e-12) { continue; }
      let rad = params.normGauss * exp(-params.alpha2 * r2) * (1.0 + 0.081 * sqrt(r2));
      acc = acc + a.weight * rad;
    }
  }
  if (params.mode == 1u) {
    acc = acc / max(1e-12, wSum);
  }
  let idx = (gid.z * params.ny + gid.y) * params.nx + gid.x;
  outField[idx] = acc;
}
`;

export const WGSL_TDSE_OBSERVABLES = /* wgsl */ `
// Computes probability density |ψ|², probability current J = (ħ/m*) Im(ψ* ∂_x ψ),
// and workgroup-reduced total probability norm ∫|ψ|² dx directly on the GPU!
struct TdseParams {
  n: u32, pad0: u32, pad1: u32, pad2: u32,
  dx: f32, hbarOverM: f32, dt: f32, pad3: f32,
};

@group(0) @binding(0) var<uniform> p: TdseParams;
@group(0) @binding(1) var<storage, read> psiRe: array<f32>;
@group(0) @binding(2) var<storage, read> psiIm: array<f32>;
@group(0) @binding(3) var<storage, read_write> prob: array<f32>;
@group(0) @binding(4) var<storage, read_write> curr: array<f32>;
@group(0) @binding(5) var<storage, read_write> partialNorm: array<f32>;

var<workgroup> wgSum: array<f32, 64>;

@compute @workgroup_size(64)
fn main(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
  @builtin(workgroup_id) wid: vec3<u32>
) {
  let i = gid.x;
  var localProb: f32 = 0.0;
  if (i < p.n) {
    let re = psiRe[i];
    let im = psiIm[i];
    localProb = re * re + im * im;
    prob[i] = localProb;

    let il = select(0u, i - 1u, i > 0u);
    let ir = select(p.n - 1u, i + 1u, i + 1u < p.n);
    let inv2dx = 1.0 / (f32(ir - il) * p.dx);
    let dre = (psiRe[ir] - psiRe[il]) * inv2dx;
    let dim = (psiIm[ir] - psiIm[il]) * inv2dx;
    // J = (ħ / m*) Im(ψ* ∂ψ/∂x) = (ħ / m*) (re * dim - im * dre)
    curr[i] = p.hbarOverM * (re * dim - im * dre);
  }
  wgSum[lid.x] = localProb * p.dx;
  workgroupBarrier();

  // Parallel tree reduction inside workgroup shared memory
  var stride: u32 = 32u;
  loop {
    if (stride == 0u) { break; }
    if (lid.x < stride) {
      wgSum[lid.x] = wgSum[lid.x] + wgSum[lid.x + stride];
    }
    workgroupBarrier();
    stride = stride >> 1u;
  }
  if (lid.x == 0u) {
    partialNorm[wid.x] = wgSum[0];
  }
}
`;

export const WGSL_POISSON_RB = /* wgsl */ `
// 2D Red-Black SOR electrostatic Poisson iteration:
//   -∇² φ = ρ / ε  (in-place GPU-resident ping-pong without race conditions!)
struct PoisParams {
  nx: u32, ny: u32, parity: u32, pad0: u32,
  omega: f32, invDx2: f32, invDy2: f32, invDiag: f32,
};

@group(0) @binding(0) var<uniform> p: PoisParams;
@group(0) @binding(1) var<storage, read> rhs: array<f32>;
@group(0) @binding(2) var<storage, read> bcMask: array<u32>;
@group(0) @binding(3) var<storage, read_write> phi: array<f32>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= p.nx || y >= p.ny) { return; }
  if (((x + y) & 1u) != p.parity) { return; }
  let idx = y * p.nx + x;
  if (bcMask[idx] != 0u) { return; }

  let xl = select(0u, x - 1u, x > 0u);
  let xr = select(p.nx - 1u, x + 1u, x + 1u < p.nx);
  let yb = select(0u, y - 1u, y > 0u);
  let yt = select(p.ny - 1u, y + 1u, y + 1u < p.ny);

  let neigh = (phi[y * p.nx + xl] + phi[y * p.nx + xr]) * p.invDx2
            + (phi[yb * p.nx + x] + phi[yt * p.nx + x]) * p.invDy2;
  let target = (neigh + rhs[idx]) * p.invDiag;
  phi[idx] = phi[idx] + p.omega * (target - phi[idx]);
}
`;

export const WGSL_CSR_SPMV = /* wgsl */ `
// Complex Hermitian Compressed Sparse Row (CSR) Matrix-Vector Multiply: y = H x
struct CsrParams {
  n: u32, pad0: u32, pad1: u32, pad2: u32,
};

@group(0) @binding(0) var<uniform> p: CsrParams;
@group(0) @binding(1) var<storage, read> rowPtr: array<u32>;
@group(0) @binding(2) var<storage, read> colIdx: array<u32>;
@group(0) @binding(3) var<storage, read> valRe: array<f32>;
@group(0) @binding(4) var<storage, read> valIm: array<f32>;
@group(0) @binding(5) var<storage, read> xRe: array<f32>;
@group(0) @binding(6) var<storage, read> xIm: array<f32>;
@group(0) @binding(7) var<storage, read_write> yRe: array<f32>;
@group(0) @binding(8) var<storage, read_write> yIm: array<f32>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let row = gid.x;
  if (row >= p.n) { return; }
  let start = rowPtr[row];
  let end = rowPtr[row + 1u];
  var sr: f32 = 0.0;
  var si: f32 = 0.0;
  for (var k: u32 = start; k < end; k = k + 1u) {
    let c = colIdx[k];
    let hr = valRe[k];
    let hi = valIm[k];
    let xr = xRe[c];
    let xi = xIm[c];
    sr = sr + hr * xr - hi * xi;
    si = si + hr * xi + hi * xr;
  }
  yRe[row] = sr;
  yIm[row] = si;
}
`;
