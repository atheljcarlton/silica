"""Sensitivity checks, same geometry. No transfer of converged claims across calculations."""
from dft_reference import *
import sys
def bands_at_gamma(ks):
    return float((ks.mo_energy[16]-ks.mo_energy[15])*HARTREE2EV)
def sensitivity():
    a=solve("Si",0,32,"gth-szv")
    b=solve("Si",0,40,"gth-szv")
    c=solve("Si",0,36,"gth-dzvp")
    result={'mesh32':bands_at_gamma(a),'mesh40':bands_at_gamma(b),'dzvp36':bands_at_gamma(c)}
    (OUT/'sensitivity.json').write_text(json.dumps(result))
    print(result,flush=True)
    # Evaluate a non-self-consistent k path in the converged Gamma-cell potential.
    # Orthogonal Brillouin zone of the eight-atom conventional cell, not the FCC primitive path.
    k=np.linspace(0,.5,13)
    path=b.cell.get_abs_kpts(np.stack([k,k*0,k*0],axis=-1))
    values,_=b.get_bands(path)
    result.update(k=k.tolist(),bands=((np.array(values)-b.mo_energy[15])*HARTREE2EV).tolist())
    (OUT/'sensitivity.json').write_text(json.dumps(result))
if __name__=='__main__': sensitivity()
