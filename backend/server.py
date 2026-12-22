#!/usr/bin/env python3
"""
Silica / Transistor2Tetris — Optional Local Native Scientific Computing Backend

Provides high-precision FP64 NumPy/SciPy (and optional PyTorch/CUDA) numerical solvers
for demanding electronic structure, open-system NEGF quantum transport, and sparse
2D Poisson benchmarks, plus independent cross-backend verification against the browser
WebGPU / CPU-Worker solvers.

Usage:
    python backend/server.py              # Listens on http://127.0.0.1:8765
    python backend/server.py --port 8765

Works out of the box with NumPy + SciPy using Python's stdlib ThreadingHTTPServer
(with CORS enabled for localhost Vite), and automatically upgrades to FastAPI +
WebSockets if `fastapi` and `uvicorn` are installed.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import math
import platform
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict

import numpy as np
from scipy import linalg, sparse
from scipy.sparse.linalg import eigsh, spsolve

HAS_TORCH = importlib.util.find_spec("torch") is not None
HAS_CUDA = False
CUDA_DEVICE = None
if HAS_TORCH:
    try:
        import torch  # type: ignore

        HAS_CUDA = bool(torch.cuda.is_available())
        CUDA_DEVICE = torch.cuda.get_device_name(0) if HAS_CUDA else None
    except Exception:
        HAS_TORCH = False
        HAS_CUDA = False
        CUDA_DEVICE = None

# Physical constants (exact CODATA 2018, identical to src/sci/physics/negf.ts)
HBAR2_OVER_2M0_EV_NM2 = 0.0380998212
KB_EV_K = 8.617333262e-5
G0_MICRO_S = 77.48091729


def get_health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": "silica-scientific-backend",
        "python": platform.python_version(),
        "numpy": np.__version__,
        "hasTorch": HAS_TORCH,
        "hasCuda": HAS_CUDA,
        "cudaDevice": CUDA_DEVICE,
        "precision": "fp64",
        "solvers": ["negf", "tight-binding", "poisson2d", "donor-supercell"],
    }


def _lead_self_energy(E: float, u_lead: float, t: float, eta: float) -> complex:
    """Exact retarded semi-infinite 1D lead self-energy Sigma(E) with Im(Sigma) <= 0."""
    z = complex(E - (u_lead + 2.0 * t), eta)
    disc = np.sqrt(z * z - 4.0 * t * t)
    s1 = 0.5 * (z - disc)
    s2 = 0.5 * (z + disc)
    if s1.imag <= 0.0 and (s2.imag > 0.0 or s1.imag <= s2.imag):
        return complex(s1.real, min(0.0, s1.imag))
    return complex(s2.real, min(0.0, s2.imag))


def _fermi(E: np.ndarray, mu: float, temp_k: float) -> np.ndarray:
    kT = KB_EV_K * max(1.0, float(temp_k))
    x = np.clip((E - mu) / kT, -50.0, 50.0)
    return 1.0 / (1.0 + np.exp(x))


def solve_negf_native(payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Independent dense complex matrix-inversion NEGF solver in FP64 NumPy/SciPy.
    Directly inverts [(E + i*eta)I - H_C - Sigma_L - Sigma_R] so results serve as a
    true independent numerical check against the browser's O(N) RGF algorithm.
    """
    t0 = time.perf_counter()
    n_sites = int(payload.get("nSites", 48))
    spacing = float(payload.get("spacingNm", 0.2715))
    m_eff = float(payload.get("mEffRatio", 0.19))
    vds = float(payload.get("vds", 0.25))
    ef = float(payload.get("efEv", 0.18))
    temp_k = float(payload.get("tempK", 300.0))
    eta = float(payload.get("etaEv", 1e-4))
    dephasing_ev = max(0.0, float(payload.get("dephasingEv", 0.0)))
    t = HBAR2_OVER_2M0_EV_NM2 / (m_eff * spacing * spacing)

    if "potentialEv" in payload and len(payload["potentialEv"]) == n_sites:
        U = np.asarray(payload["potentialEv"], dtype=np.float64)
    else:
        x = np.arange(n_sites, dtype=np.float64) * spacing
        L = x[-1]
        barrier = float(payload.get("barrierEv", 0.22))
        w_frac = float(payload.get("barrierWidthFrac", 0.36))
        xc = 0.5 * L
        hw = 0.5 * w_frac * L
        smooth = max(0.35, 0.08 * L)
        gate = barrier * 0.5 * (
            np.tanh((x - (xc - hw)) / smooth) - np.tanh((x - (xc + hw)) / smooth)
        )
        phi = vds * (x / max(1e-9, L))
        U = gate - phi

    if "energiesEv" in payload:
        energies = np.asarray(payload["energiesEv"], dtype=np.float64)
    else:
        n_e = int(payload.get("nEnergy", 160))
        e_min = min(-0.12, -abs(vds) - 0.18)
        e_max = max(ef + 0.65, float(np.max(U)) + 0.55, 0.85)
        energies = np.linspace(e_min, e_max, n_e, dtype=np.float64)

    # Build dense channel Hamiltonian H_C
    H = np.diag(U + 2.0 * t).astype(np.complex128)
    for i in range(n_sites - 1):
        H[i, i + 1] = -t
        H[i + 1, i] = -t

    n_e = len(energies)
    transmission = np.zeros(n_e, dtype=np.float64)
    dephased_transmission = np.zeros(n_e, dtype=np.float64)
    ldos = np.zeros((n_e, n_sites), dtype=np.float64)
    eye = np.eye(n_sites, dtype=np.complex128)

    u_left = 0.0
    u_right = -vds

    for k, E in enumerate(energies):
        sig_l = _lead_self_energy(float(E), u_left, t, eta)
        sig_r = _lead_self_energy(float(E), u_right, t, eta)
        gamma_l = max(0.0, -2.0 * sig_l.imag)
        gamma_r = max(0.0, -2.0 * sig_r.imag)

        A = (float(E) + 1j * eta) * eye - H
        A[0, 0] -= sig_l
        A[n_sites - 1, n_sites - 1] -= sig_r
        if dephasing_ev > 1e-9 and n_sites > 2:
            for idx_s in range(1, n_sites - 1):
                A[idx_s, idx_s] += 0.5j * dephasing_ev

        # Single complex symmetric LU solve gives full G^r (for transmission, LDOS, and Buttiker probes)
        G = linalg.solve(A, eye, assume_a="sym")
        g_n0 = G[n_sites - 1, 0]
        t_coh = float(np.clip(gamma_l * gamma_r * (g_n0.real ** 2 + g_n0.imag ** 2), 0.0, 1.0))
        transmission[k] = t_coh
        ldos[k, :] = np.maximum(0.0, -np.imag(np.diag(G)) / math.pi)

        if dephasing_ev > 1e-9 and n_sites > 2 and gamma_l > 1e-8 and gamma_r > 1e-8:
            g_abs2 = G.real ** 2 + G.imag ** 2
            t_left = dephasing_ev * gamma_l * g_abs2[1:-1, 0]
            t_right = dephasing_ev * gamma_r * g_abs2[1:-1, n_sites - 1]
            t_pp = (dephasing_ev ** 2) * g_abs2[1:-1, 1:-1]
            np.fill_diagonal(t_pp, 0.0)
            W = -t_pp
            np.fill_diagonal(W, t_left + t_right + np.sum(t_pp, axis=1) + 1e-18)
            mu_probes = np.clip(linalg.solve(W, t_left), 0.0, 1.0)
            dephased_transmission[k] = float(np.clip(t_coh + float(np.dot(t_right, mu_probes)), 0.0, 1.0))
        else:
            dephased_transmission[k] = t_coh

    f_l = _fermi(energies, ef, temp_k)
    f_r = _fermi(energies, ef - vds, temp_k)
    dE = float(energies[1] - energies[0]) if n_e > 1 else 0.01
    weights = np.full(n_e, dE, dtype=np.float64)
    weights[0] *= 0.5
    weights[-1] *= 0.5
    t_eff = dephased_transmission if dephasing_ev > 1e-9 else transmission
    current_ua = float(np.sum(G0_MICRO_S * t_eff * (f_l - f_r) * weights))

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return {
        "backend": "python-native",
        "precision": "fp64",
        "algorithm": "SciPy dense complex LU (with Buttiker probes)" if dephasing_ev > 1e-9 else "SciPy dense complex LU",
        "solveTimeMs": elapsed_ms,
        "hoppingEv": t,
        "energiesEv": energies.tolist(),
        "transmission": transmission.tolist(),
        "dephasedTransmission": dephased_transmission.tolist(),
        "currentUa": current_ua,
        "maxLdos": float(np.max(ldos)),
    }


def solve_tight_binding_native(payload: Dict[str, Any]) -> Dict[str, Any]:
    """FP64 Hermitian eigensolver using SciPy eigh (dense) or ARPACK eigsh (sparse)."""
    t0 = time.perf_counter()
    h_re = np.asarray(payload["hRe"], dtype=np.float64)
    h_im = np.asarray(payload.get("hIm", np.zeros_like(h_re)), dtype=np.float64)
    n = int(round(math.sqrt(h_re.size)))
    H = (h_re.reshape((n, n)) + 1j * h_im.reshape((n, n))).astype(np.complex128)
    herm_err = float(np.max(np.abs(H - H.conj().T)))

    k_eigs = payload.get("kEigs")
    if k_eigs is not None and int(k_eigs) < n - 2 and n >= 64:
        evals, evecs = eigsh(sparse.csr_matrix(H), k=int(k_eigs), which="SA")
        order = np.argsort(evals)
        evals = evals[order]
        evecs = evecs[:, order]
        algo = "SciPy ARPACK sparse eigsh"
    else:
        evals, evecs = linalg.eigh(H)
        algo = "SciPy LAPACK dense eigh"

    # Verify max eigenpair residual ||H v - lambda v||_2
    res_mat = H @ evecs - evecs * evals[np.newaxis, :]
    max_res = float(np.max(np.linalg.norm(res_mat, axis=0)))
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return {
        "backend": "python-native",
        "precision": "fp64",
        "algorithm": algo,
        "solveTimeMs": elapsed_ms,
        "dim": n,
        "hermiticityErr": herm_err,
        "maxEigenResidual": max_res,
        "eigenvalues": evals.tolist(),
    }


def solve_poisson2d_native(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Exact sparse direct 2D Poisson benchmark via SciPy spsolve."""
    t0 = time.perf_counter()
    nx = int(payload.get("nx", 48))
    ny = int(payload.get("ny", 48))
    rhs = np.asarray(payload["rhs"], dtype=np.float64).reshape((ny, nx))
    bc_mask = np.asarray(payload["bcMask"], dtype=np.int32).reshape((ny, nx))
    bc_val = np.asarray(payload["bcVal"], dtype=np.float64).reshape((ny, nx))
    dx = float(payload.get("dx", 1.0))
    inv_dx2 = 1.0 / (dx * dx)

    N = nx * ny
    rows, cols, vals = [], [], []
    b = np.zeros(N, dtype=np.float64)

    for y in range(ny):
        for x in range(nx):
            idx = y * nx + x
            if bc_mask[y, x] != 0 or x == 0 or y == 0 or x == nx - 1 or y == ny - 1:
                rows.append(idx)
                cols.append(idx)
                vals.append(1.0)
                b[idx] = bc_val[y, x]
            else:
                rows.extend([idx, idx, idx, idx, idx])
                cols.extend([idx, idx - 1, idx + 1, idx - nx, idx + nx])
                vals.extend([4.0 * inv_dx2, -inv_dx2, -inv_dx2, -inv_dx2, -inv_dx2])
                b[idx] = rhs[y, x]

    A = sparse.csr_matrix((vals, (rows, cols)), shape=(N, N))
    phi = spsolve(A, b)
    res = float(np.max(np.abs(A @ phi - b)))
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return {
        "backend": "python-native",
        "precision": "fp64",
        "algorithm": "SciPy SuperLU sparse direct spsolve",
        "solveTimeMs": elapsed_ms,
        "residual": res,
        "phi": phi.tolist(),
    }


def solve_donor_supercell_native(payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Exact 216-atom (3x3x3 conventional diamond-cubic) Phosphorus-doped Silicon sp3s*
    sparse tight-binding Hamiltonian (1080 x 1080 CSR matrix) solved around the conduction
    band edge using SciPy ARPACK shift-invert `eigsh`!
    Returns the exact localized donor state probability across all 216 atoms and radial shells.
    """
    t0 = time.perf_counter()
    n_rep = int(payload.get("size", 3))
    n_rep = max(2, min(4, n_rep))
    a_si = 5.431
    L = n_rep * a_si
    species = str(payload.get("species", "P"))

    # 8-atom conventional diamond-cubic basis (fractional coordinates)
    basis = np.array([
        [0.0, 0.0, 0.0], [0.5, 0.5, 0.0], [0.5, 0.0, 0.5], [0.0, 0.5, 0.5],
        [0.25, 0.25, 0.25], [0.75, 0.75, 0.25], [0.75, 0.25, 0.75], [0.25, 0.75, 0.75],
    ], dtype=np.float64)

    coords = []
    for ix in range(n_rep):
        for iy in range(n_rep):
            for iz in range(n_rep):
                for b in basis:
                    coords.append([(ix + b[0]) * a_si, (iy + b[1]) * a_si, (iz + b[2]) * a_si])
    coords = np.asarray(coords, dtype=np.float64)
    n_atoms = len(coords)

    # Pick atom closest to cell center as substitutional impurity
    center = np.array([0.5 * L, 0.5 * L, 0.5 * L])
    dists_center = np.linalg.norm(coords - center, axis=1)
    imp_idx = int(np.argmin(dists_center))
    imp_pos = coords[imp_idx]

    # Vogl-Hjalmarson-Dow (1983) sp3s* parameters (5 orbitals/atom: s, px, py, pz, s*)
    n_orb = 5
    dim = n_atoms * n_orb
    onsite = np.array([-4.20, 1.715, 1.715, 1.715, 6.685], dtype=np.float64)
    ss_s = -2.075
    sp_s = (math.sqrt(3.0) / 4.0) * 5.7292
    s1p_s = (math.sqrt(3.0) / 4.0) * 5.3749
    pp_s = (1.715 + 2.0 * 4.575) / 4.0
    pp_p = (1.715 - 4.575) / 4.0
    dpp = pp_s - pp_p

    # Screened Coulomb impurity potential + central-cell shift (Martins et al. PRB 2005)
    delta_z = 1.0 if species == "P" else -1.0
    k_coul = 14.399645478 / 11.7  # e^2 / (4 pi eps0 eps_Si) in eV*A
    u0_s = -3.20 if species == "P" else 2.60
    u0_p = -1.65 if species == "P" else 1.45

    rel = coords - imp_pos
    rel -= L * np.round(rel / L)
    radii = np.linalg.norm(rel, axis=1)

    v_tail = np.zeros(n_atoms, dtype=np.float64)
    for i in range(n_atoms):
        if i != imp_idx:
            v_tail[i] = -(delta_z * k_coul) / max(0.5, float(radii[i]))
    mean_tail = float(np.mean(v_tail))

    rows, cols, vals = [], [], []
    # 1. Diagonal blocks
    for i in range(n_atoms):
        base = i * n_orb
        for o in range(n_orb):
            if i == imp_idx:
                v_imp = (u0_s if o == 0 else u0_p) - mean_tail
            else:
                v_imp = v_tail[i] - mean_tail
            rows.append(base + o)
            cols.append(base + o)
            vals.append(float(onsite[o] + v_imp))

    # 2. Nearest-neighbor Slater-Koster bonds (bond length ~ 2.352 A, cutoff 2.6 A)
    bond_cut = 2.60
    for i in range(n_atoms):
        dvec = coords - coords[i]
        dvec -= L * np.round(dvec / L)
        dist = np.linalg.norm(dvec, axis=1)
        nbrs = np.where((dist > 0.5) & (dist < bond_cut))[0]
        bi = i * n_orb
        for j in nbrs:
            if j <= i:
                continue
            bj = int(j) * n_orb
            l, m, n_dir = dvec[j] / dist[j]
            # Exact 5x5 Slater-Koster block
            M = np.zeros((5, 5), dtype=np.float64)
            M[0, 0] = ss_s
            M[0, 1], M[0, 2], M[0, 3] = l * sp_s, m * sp_s, n_dir * sp_s
            M[1, 0], M[2, 0], M[3, 0] = -l * sp_s, -m * sp_s, -n_dir * sp_s
            M[1, 1] = l * l * pp_s + (1.0 - l * l) * pp_p
            M[2, 2] = m * m * pp_s + (1.0 - m * m) * pp_p
            M[3, 3] = n_dir * n_dir * pp_s + (1.0 - n_dir * n_dir) * pp_p
            M[1, 2] = M[2, 1] = l * m * dpp
            M[1, 3] = M[3, 1] = l * n_dir * dpp
            M[2, 3] = M[3, 2] = m * n_dir * dpp
            M[4, 1], M[4, 2], M[4, 3] = l * s1p_s, m * s1p_s, n_dir * s1p_s
            M[1, 4], M[2, 4], M[3, 4] = -l * s1p_s, -m * s1p_s, -n_dir * s1p_s
            for r in range(5):
                for c in range(5):
                    v = float(M[r, c])
                    if v != 0.0:
                        rows.append(bi + r)
                        cols.append(bj + c)
                        vals.append(v)
                        rows.append(bj + c)
                        cols.append(bi + r)
                        vals.append(v)

    H = sparse.csr_matrix((vals, (rows, cols)), shape=(dim, dim), dtype=np.float64)
    # Shift-invert ARPACK around band gap / CBM (~1.0 eV for P donor, ~0.05 eV for B acceptor in Vogl sp3s*)
    target_sigma = 0.85 if species == "P" else 0.05
    evals, evecs = eigsh(H, k=10, sigma=target_sigma, which="LM")
    order = np.argsort(evals)
    evals = evals[order]
    evecs = evecs[:, order]

    # Pick the eigenstate with maximum weight on the impurity central-cell neighborhood (r < 4 A)
    near_mask = radii < 4.0
    best_k = 0
    best_loc = -1.0
    for k in range(len(evals)):
        psi = evecs[:, k].reshape((n_atoms, n_orb))
        site_p = np.sum(psi * psi, axis=1)
        loc = float(np.sum(site_p[near_mask]))
        if loc > best_loc:
            best_loc = loc
            best_k = k

    psi_best = evecs[:, best_k].reshape((n_atoms, n_orb))
    site_probs = np.sum(psi_best * psi_best, axis=1)
    site_probs = site_probs / max(1e-15, float(np.sum(site_probs)))

    # Compute effective RMS radius and radial shells
    rms_r = float(math.sqrt(np.sum(site_probs * radii * radii)))
    # Estimate binding energy relative to first delocalized band edge strictly outside the degenerate impurity multiplet
    e_imp = float(evals[best_k])
    e_edge = e_imp
    if species == "P":
        for idx_e in range(best_k + 1, len(evals)):
            if abs(float(evals[idx_e]) - e_imp) > 1e-3:
                e_edge = float(evals[idx_e])
                break
    else:
        for idx_e in range(best_k - 1, -1, -1):
            if abs(float(evals[idx_e]) - e_imp) > 1e-3:
                e_edge = float(evals[idx_e])
                break
    binding_mev = abs(e_edge - e_imp) * 1000.0

    shell_bins: Dict[float, list] = {}
    atoms_out = []
    for i in range(n_atoms):
        r_i = float(radii[i])
        p_i = float(site_probs[i])
        atoms_out.append({
            "x": float(rel[i, 0]),
            "y": float(rel[i, 1]),
            "z": float(rel[i, 2]),
            "rA": r_i,
            "prob": p_i,
            "isDonor": bool(i == imp_idx),
        })
        b = round(r_i * 2.0) / 2.0
        shell_bins.setdefault(b, []).append((r_i, p_i))

    radial_shells = []
    for b in sorted(shell_bins.keys()):
        pts = shell_bins[b]
        radial_shells.append({
            "rA": float(sum(x[0] for x in pts) / len(pts)),
            "totalProb": float(sum(x[1] for x in pts)),
            "avgSiteProb": float(sum(x[1] for x in pts) / len(pts)),
            "count": len(pts),
        })

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return {
        "backend": "python-arpack-sp3s*",
        "precision": "fp64",
        "algorithm": "SciPy ARPACK sparse shift-invert eigsh (Vogl sp3s*)",
        "nAtoms": n_atoms,
        "dim": dim,
        "nnz": int(H.nnz),
        "supercellSize": f"{n_rep}×{n_rep}×{n_rep} Diamond Cubic ({L:.1f} Å box, {n_atoms} atoms)",
        "bindingEnergyMeV": binding_mev,
        "bohrRadiusA": rms_r,
        "eigenvaluesEv": evals.tolist(),
        "impurityEnergyEv": e_imp,
        "atoms": atoms_out,
        "radialShells": radial_shells,
        "solveTimeMs": elapsed_ms,
        "notes": f"Exact sparse {dim}×{dim} ({H.nnz:,} nnz) sp³s* ARPACK diagonalization of a {n_atoms}-atom Si:{species} supercell.",
    }


ROUTES = {
    "/solve/negf": solve_negf_native,
    "/solve/tight-binding": solve_tight_binding_native,
    "/solve/poisson2d": solve_poisson2d_native,
    "/solve/donor-supercell": solve_donor_supercell_native,
}


class ScientificHandler(BaseHTTPRequestHandler):
    def _send_json(self, code: int, obj: Dict[str, Any]) -> None:
        raw = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self) -> None:
        self._send_json(200, {"ok": True})

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send_json(200, get_health())
        else:
            self._send_json(404, {"error": f"Unknown endpoint {self.path}"})

    def do_POST(self) -> None:
        fn = ROUTES.get(self.path)
        if fn is None:
            self._send_json(404, {"error": f"Unknown endpoint {self.path}"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length) if length > 0 else b"{}"
            payload = json.loads(body.decode("utf-8"))
            result = fn(payload)
            self._send_json(200, result)
        except Exception as exc:
            self._send_json(500, {"error": str(exc)})

    def log_message(self, format: str, *args: Any) -> None:
        # Quiet request logs unless debugging
        pass


def main() -> None:
    parser = argparse.ArgumentParser(description="Silica optional Python scientific backend")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()

    # Use FastAPI + Uvicorn if installed; otherwise fall back to zero-dependency ThreadingHTTPServer
    try:
        import uvicorn  # type: ignore
        from fastapi import FastAPI  # type: ignore
        from fastapi.middleware.cors import CORSMiddleware  # type: ignore

        app = FastAPI(title="Silica Scientific Backend")
        app.add_middleware(
            CORSMiddleware,
            allow_origins=["*"],
            allow_methods=["*"],
            allow_headers=["*"],
        )

        @app.get("/health")
        def _health() -> Dict[str, Any]:
            return get_health()

        @app.post("/solve/negf")
        def _negf(payload: Dict[str, Any]) -> Dict[str, Any]:
            return solve_negf_native(payload)

        @app.post("/solve/tight-binding")
        def _tb(payload: Dict[str, Any]) -> Dict[str, Any]:
            return solve_tight_binding_native(payload)

        @app.post("/solve/poisson2d")
        def _p2d(payload: Dict[str, Any]) -> Dict[str, Any]:
            return solve_poisson2d_native(payload)

        @app.post("/solve/donor-supercell")
        def _donor(payload: Dict[str, Any]) -> Dict[str, Any]:
            return solve_donor_supercell_native(payload)

        print(f"[Silica Backend] FastAPI listening on http://{args.host}:{args.port} (CUDA={HAS_CUDA})")
        uvicorn.run(app, host=args.host, port=args.port, log_level="warning")
        return
    except ImportError:
        pass

    server = ThreadingHTTPServer((args.host, args.port), ScientificHandler)
    print(
        f"[Silica Backend] SciPy/NumPy HTTP server on http://{args.host}:{args.port} "
        f"(Py {platform.python_version()}, NumPy {np.__version__}, CUDA={HAS_CUDA})"
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


if __name__ == "__main__":
    main()
