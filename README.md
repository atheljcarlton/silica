<p align="center">
  <img src="docs/header.png" alt="SILICA — Quantum Physics · CMOS · 92.9M MOSFETs · Tetris" width="760" />
</p>

<p align="center">
  <strong>From Quantum Wavefunctions to a 92.9-Million-MOSFET Hack Computer — Zero Hidden Layers.</strong>
</p>

<p align="center">
  An interactive computational semiconductor physics laboratory, 3D physical CMOS die workbench, hierarchical 92.9M-MOSFET full-die explorer, and Nand2Tetris-compatible course from transistors to Tetris.
</p>

---

## Visual Tour

### 1. Guided Semiconductor Physics Course & Interactive Deep Explorers
Start from zero quantum prerequisites with a 24-lesson **Look → Try → Compare → Explain** guided curriculum featuring live computed figures, annotated pointers, and four bespoke interactive **Deep Explorers** (`Waves`, `Bands`, `Carriers`, `Devices`) — including complex phase-spoke dials, SSH topological edge states, PySCF 3D DFT density subtraction, and pinned A/B device traces.

| Guided Semiconductor Physics Course | Deep Band Explorer (Phase Spokes & Bandgap Opening) |
| :---: | :---: |
| ![Guided Semiconductor Physics Course](docs/screenshots/01-guided-course.png) | ![Deep Band Explorer](docs/screenshots/02-deep-explorer-bands.png) |

---

### 2. Real-Time 2D Open-Boundary Quantum Waves & 3D Brillouin Zone
Every observable is computed directly from numerical solvers — no scripted particle animations and no periodic wrap-around artifacts:
- **2D Split-Step FFT TDSE with 20-cell Cubic Complex Absorbing Potential (CAP):** Watch Bragg reflection at $k_x = \pi/a$, double-slit interference, gate-oxide tunneling, resonant tunneling diodes, or paint your own 2D potentials live.
- **Linked 3D Silicon First Brillouin Zone ↔ 3D Diamond Bloch Crystal:** Explore Silicon's 6 conduction $\Delta$-valleys in reciprocal space alongside live `sp³d⁵s*` tight-binding $E(k)$ tangent velocity $v_g$ and effective-mass curvature $m^*$.

| 2D Open-Boundary Bragg Crystal (Split-Step TDSE + CAP) | Linked 3D Brillouin Zone ↔ 3D Diamond Bloch Crystal |
| :---: | :---: |
| ![2D Open-Boundary Wave Sandbox](docs/screenshots/03-wave-sandbox-2d.png) | ![Linked 3D Brillouin Zone and Bloch Crystal](docs/screenshots/04-brillouin-bloch-3d.png) |

---

### 3. 2D Paintable TCAD MOSFET, 3D FinFET/GAA Scaling & CMOS Extraction
Bridge quantum transport to real digital transistors across **Si / Ge / 4H-SiC**, temperature $T$, and oxide thickness $t_{\text{ox}}$:
- **2D Variable-$\varepsilon$ Poisson + Scharfetter–Gummel TCAD:** Paint `SiO₂`, High-$\kappa$ `HfO₂`, `n⁺`/`p⁺` implants, probe local $(\varphi, E_c, E_v, n, p, |E|, |J|)$ with a Virtual Multimeter, and trace live $I_D$–$V_{GS}$ / $I_D$–$V_{DS}$ curves.
- **3D Gate Scaling (Planar vs. FinFET vs. GAA Nanosheet):** Compare 1-sided, 3-sided, and 4-sided gate wrap electrostatics, DIBL, subthreshold swing $S$, and WKB gate-oxide tunneling, then extract compact NMOS/PMOS models into a KCL/MNA CMOS inverter.

| 3D FinFET / GAA Nanosheet Electrostatics & TCAD Inspector | 3D Physical CMOS Silicon Die Workbench |
| :---: | :---: |
| ![3D FinFET and GAA Nanosheet Scaling](docs/screenshots/05-finfet-gaa-3d.png) | ![3D CMOS Silicon Die Workbench](docs/screenshots/07-cmos-workbench-3d.png) |

---

### 4. 92.9-Million-MOSFET Full Die Explorer & VLSI Floorplanner
Wire the complete **Nand2Tetris Hack Computer** from exposed 3D CMOS transistors (n-well, active silicon, poly gates, contacts, M1/M2 metal routing, vias, and live DRC diagnostics) through ALU, RAM16K, CPU, Assembler, VM, Jack Compiler, OS, and playable **Hack Tetris** — then explore the **entire 92,909,120-MOSFET chip** in real time:
- **Wavefront-Gated Interconnects & Recursive LOD:** Zoom seamlessly from top-level `ROM32K / CPU / RAM16K / Screen` slabs down through `ALU → Add16 → FullAdder → HalfAdder → Xor → NAND → 4 MOSFETs`.
- **Live Hack Disassembler, Critical-Path Highlighter & VLSI Floorplanner:** Inspect decoded instructions (`ROM[PC]`), illuminate the max-arrival ripple-carry chain, optimize chip area/wirelength/power with Simulated Annealing, or click any live gate transistor to **Dive Inside Transistor (Live 2D PDE)**.

<p align="center">
  <img src="docs/screenshots/06-full-die-92m.png" alt="92.9-Million-MOSFET Hack Computer Full Die Explorer" width="100%" />
</p>

---

## Architecture & Physics Solvers

| Layer | Numerical Models & Features |
| :--- | :--- |
| **Quantum Mechanics** | 1D Crank–Nicolson TDSE & 2D Split-Step FFT TDSE with open cubic CAP absorbing boundaries (`P_in + P_abs = 1`), analytical Gaussian spreading, and barrier tunneling. |
| **Electronic Structure** | Diamond-cubic Si `sp³s*` / `sp³d⁵s*` tight-binding, 3D Truncated Octahedron Brillouin Zone, PySCF DFT reference snapshots (`Si`, `P`, `B`), radial effective-mass donor/acceptor solver, and SSH topological chains. |
| **Carriers & Transport** | Unitary Peierls Bloch oscillations ($m^* < 0$) + exact $N-1$ valence-sea hole identity ($|J_{\text{sea}} - J_{\text{hole}}| < 10^{-12}$), $O(N)$ RGF NEGF with Büttiker electron–phonon dephasing probes ($R \propto L$ Ohm's Law emergence), and Fermi–Dirac thermal neutrality. |
| **Semiconductor Devices** | Coupled 3×3 block-Newton transient 1D Poisson–Scharfetter–Gummel P–N junction formation & Diode $I$–$V$, 1D MOS Capacitor band bending & LF/HF $C$–$V$, 2D variable-$\varepsilon$ TCAD MOSFET, 3D Planar/FinFET/GAA electrostatics, and PDE-extracted MNA CMOS inverter. |
| **CMOS to Full Computer** | 3D physical die renderer & DRC checker, live interactive HDL simulator, 15-chapter Nand2Tetris-compatible hardware/software course (with playable Hack Tetris), 92.9M-MOSFET hierarchical Full Die, SA VLSI Floorplanner, and `.silica.json` project checkpoints. |

---

## Quick Start

```bash
# Install dependencies
pnpm install   # or: npm install

# Start the interactive development server
pnpm dev       # or: npm run dev

# Build for production
pnpm build     # or: npm run build

# Run the full physics, CMOS, curriculum, and Full Die test suite (73 tests)
node --test tests/*.test.js
```

### Optional Native Python Scientific Backend (SciPy / ARPACK / PySCF)
Silica runs 100% in the browser out of the box. For cross-backend NEGF verification and 216-atom sparse ARPACK donor eigensolves, you can optionally run the local FastAPI backend:

```bash
pip install fastapi uvicorn numpy scipy
uvicorn backend.server:app --port 8765
```

---

## Validation

Every physical solver, CMOS circuit rule, hardware/software lesson, and Full Die invariant is verified by automated tests in [`tests/`](tests/):
- `node --test tests/*.test.js` — **73 / 73 tests passing** across `bandDive`, `carrierDive`, `cmos`, `course`, `curriculum`, `deviceDive`, `fulldie`, `guide`, `physics`, `reference`, `sci`, `semiconductors`, and `waveDive`.
