"""Reconstruct signed Γ valence orbitals and fixed-geometry densities from the stored KS basis."""
import gzip
import hashlib
import json
import numpy as np
from pyscf.pbc import dft, gto
from pyscf.lib.parameters import BOHR
from dft_reference import OUT, A, REF


def fields(species, meta):
    mesh = meta["mesh"]
    fixed = meta["fixed"] or meta
    cell = gto.Cell(a=np.eye(3)*A, atom=list(zip([species]+['Si']*7, REF)),
                    unit="Angstrom", basis=meta["basis"], pseudo='gth-pade',
                    spin=int(species != "Si"), mesh=[mesh]*3, precision=1e-8, verbose=0).build()
    # Exported coefficients are Löwdin orthogonal. Undo that transformation before
    # evaluating Gaussian orbitals. Recover relative signs from C, never from |ψ|².
    s = cell.pbc_intor("int1e_ovlp", hermi=1)
    val, u = np.linalg.eigh(s)
    c = (u/np.sqrt(val)) @ u.T @ np.array(fixed["C"])
    psi = dft.numint.eval_ao(cell, cell.get_uniform_grids()) @ c / BOHR**1.5
    if np.max(abs(psi.imag)) > 1e-10:
        raise ArithmeticError("Unexpected complex Γ functions")
    psi = psi.real
    density = (psi**2) @ np.array(fixed["occ"])
    err = abs(density.mean()*A**3-meta["count"])
    if err > 1e-5:
        raise ArithmeticError(f"Grid electron count error {err}")
    arrays = [psi[:, k] for k in range(16)] if species == "Si" else [density]
    grids = np.array([f.reshape([mesh]*3).T for f in arrays], dtype="<f4")
    checks = {"integralError": float(err)}
    if species == "Si":
        basis = grids.reshape(16, -1).astype(np.float64)
        checks["gramError"] = float(np.max(abs(basis @ basis.T*A**3/mesh**3 - np.eye(16))))
        host = np.frombuffer(gzip.decompress((OUT/meta["densityFile"]).read_bytes()), dtype="<f4")
        checks["hostError"] = float(np.max(abs(2*(basis**2).sum(axis=0) - host[:mesh**3])))
        if max(checks.values()) > 1e-5:
            raise ArithmeticError(checks)
    return grids, checks


def main():
    for name in ("Si", "B", "P"):
        raw = (OUT/(name+".json")).read_bytes()
        data = json.loads(raw)
        grids, checks = fields(name, data)
        payload = gzip.compress(grids.tobytes(), compresslevel=6, mtime=0)
        filename = name + (".valence" if name == "Si" else ".fixed")
        (OUT/(filename+".f32.gz")).write_bytes(payload)
        record = dict(sourceSha256=hashlib.sha256(raw).hexdigest(),
                      sha256=hashlib.sha256(payload).hexdigest(), checks=checks,
                      mesh=data["mesh"], units="Å^(-3/2)" if name=="Si" else "electrons/Å³",
                      channels=len(grids), basis=data["basis"], gammaReal=True)
        (OUT/(filename+".json")).write_text(json.dumps(record, indent=2), encoding="utf8")
        print(filename, checks, len(payload))


if __name__ == "__main__":
    main()
