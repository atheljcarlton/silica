# Silica Optional Native Scientific Computing Backend

Silica runs 100% client-side in the browser (using **WebGPU / WGSL** compute kernels and **FP64 CPU Web Workers**) without requiring any local server.

For demanding FP64 electronic structure calculations, sparse direct Poisson benchmarks, or **independent cross-backend numerical verification** against SciPy/LAPACK/SuperLU, you can optionally start the local Python backend:

```bash
python backend/server.py
```

By default it listens on `http://127.0.0.1:8765` and exposes:
- `GET /health` — Python, NumPy, SciPy, PyTorch, and CUDA device capabilities
- `POST /solve/negf` — Independent FP64 dense complex matrix-inversion NEGF solver
- `POST /solve/tight-binding` — FP64 LAPACK `eigh` / ARPACK `eigsh` Hermitian eigensolver
- `POST /solve/poisson2d` — Exact sparse direct `spsolve` 2D Poisson benchmark

If `fastapi` and `uvicorn` are installed, the server upgrades automatically; otherwise it runs out of the box on Python's standard library `ThreadingHTTPServer` with CORS enabled for local browser connections.

## Periodic electronic structure

The teaching app reads precomputed periodic [PySCF](https://pyscf.org/) calculations from `public/reference`. The Python web service is optional. Use a Linux or WSL environment with Python 3.12 to regenerate the data. Run these commands from the project root. The last three commands replace the reference files in the checkout.

```sh
python3 -m venv ~/.cache/silica-dft/env
. ~/.cache/silica-dft/env/bin/activate
python -m pip install -r backend/requirements-dft.txt
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=4 MKL_NUM_THREADS=1
python -u backend/dft_reference.py all
python -u backend/dft_checks.py
node scripts/compare-reference.mjs
```

For a separate convergence experiment use `python backend/dft_reference.py Si --mesh 40 --output /tmp/si40`. The app's crystal mapping and valence projection require the conventional eight-site diamond cell and the shipped four-orbital basis per site. Use the sensitivity script for larger bases.

### What the snapshots measure

* The neutral periodic cells contain Si₈, Si₇P or Si₇B. Core electrons are represented by GTH-PADE pseudopotentials. Spin-averaged LDA with VWN correlation, Γ sampling, GTH-SZV basis, fixed 5.431 Å cell and Fermi smearing of 0.001 Hartree give 32, 33 or 31 explicit electrons. The smearing is numerical. Each impurity repeats every unit cell.
* Relaxation scans one radial mode of the four nearest neighbors at fixed volume. The energy decrease is relative to the same species at ideal coordinates. It is neither a formation energy nor a dilute ionization energy.
* JSON snapshots include orthogonalized eigenvectors, Hamiltonian, site populations, eigenvalues, occupations and convergence metadata. Each gzip stream contains little-endian float32 grids, x index fastest, first the valence electron density in electrons/Å³ and then one probability density per index in `gridStates`. The grid is periodic. The browser checks normalization and uses space-group operations for equivalent sites. The difference field includes electronic and structural changes.
* The minimal basis is strongly limiting. `sensitivity.json` shows the Si₈ Γ spacing changing from 2.784 eV to 0.505 eV with the larger DZVP basis. Mesh convergence alone cannot certify accuracy. These are exploratory calculations. Neither number represents a measured bulk band gap.
* `validation.json` compares fixed-site Löwdin populations and finite-cell spectra with empirical tight binding. Populations depend on basis and partition. The fitted [Boykin parameters](https://doi.org/10.1103/PhysRevB.69.115201) and screened impurity shifts are independent model inputs. The real-time vacancy example evolves under the exported fixed silicon Kohn–Sham Hamiltonian. It omits scattering and charge feedback.
* The thermal neutrality experiment uses a separate dilute-bulk model with [silicon reference parameters](https://www.ioffe.ru/SVA/NSM/Semicond/Si/bandstr.html). Quantum wires use a one-mode transport model. Devices solve continuum Poisson and carrier continuity using [Scharfetter–Gummel discretization](https://sesame.readthedocs.io/en/latest/physics/discretization.html). Those models have independent geometry, contacts, material inputs and validity ranges.

## Teaching path

Start the development server with `pnpm dev` and visit `/#guide`. The lesson dependency graph, pointers, instruments and assignment checks live in `src/sci/guide`. The notebook stores settings and readings locally. Use the notebook download to preserve measurements outside this browser. Open `/#workspace` for the circuit-building course.

`pnpm test` runs the numerical and integration tests. `pnpm test:guide` starts an isolated Vite server and checks the complete path in local Chrome. Use `CHROME_CHANNEL` for another Playwright-compatible Chromium channel, `GUIDE_URL` for an existing server, or `GUIDE_SHOTS` for an optional screenshot directory.
