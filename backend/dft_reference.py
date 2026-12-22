"""Reproducible, periodic Si8 reference. Execute with PySCF, outside the UI process."""
import argparse
import gzip
import hashlib
import json
import time
from pathlib import Path
import numpy as np
import pyscf
from pyscf.pbc import gto, dft
from pyscf.pbc.dft import rks
from pyscf.lib.parameters import BOHR
from scipy.constants import physical_constants
HARTREE2EV=physical_constants['Hartree energy in eV'][0]
from scipy.special import expit, xlogy
from scipy.optimize import brentq, minimize_scalar

A = 5.431
SIGMA = 0.001  # Hartree. Spin-averaged ensemble, including odd N.
REF = np.array([[0,0,0],[0,2,2],[2,0,2],[2,2,0],[1,1,1],[1,3,3],[3,1,3],[3,3,1]])*A/4
MODE = np.zeros_like(REF)
MODE[4:] = np.sign(A/2-REF[4:])/np.sqrt(3)
OUT = Path(__file__).resolve().parents[1]/"public"/"reference"

def solve(species, dr, mesh, basis):
    t=time.perf_counter()
    pos=REF+dr*MODE
    cell=gto.Cell(a=np.eye(3)*A, atom=list(zip([species]+['Si']*7,pos)), unit="Angstrom",
                  basis=basis,pseudo='gth-pade',spin=int(species!='Si'),mesh=[mesh]*3,
                  precision=1e-8,verbose=0).build()
    # Explicit spin-restricted finite-temperature KS ensemble. No magnetic splitting.
    ks=rks.RKS(cell,xc='lda,vwn')
    def occupation(e,coeff=None):
        mu=brentq(lambda m: 2*expit((m-e)/SIGMA).sum()-cell.nelectron,e.min()-2,e.max()+2)
        ks.mu=mu
        return 2*expit((mu-e)/SIGMA)
    ks.get_occ=occupation
    ks.conv_tol=1e-8
    ks.conv_tol_grad=1e-5
    ks.max_cycle=70
    ks.kernel()
    f=ks.mo_occ/2
    ks.free=ks.e_tot+2*SIGMA*np.sum(xlogy(f,f)+xlogy(1-f,1-f))
    if not ks.converged or abs(ks.mo_occ.sum()-cell.nelectron)>1e-7:
        raise ArithmeticError('SCF or electron count failed')
    print(species,mesh,basis,'r',round(dr,5),'F',round(ks.free,9),'Ha','N',ks.mo_occ.sum(),'t',round(time.perf_counter()-t,2),flush=True)
    return ks

def project(ks):
    cell=ks.cell
    S=ks.get_ovlp()
    eig,U=np.linalg.eigh(S)
    if eig.min()<=1e-7: raise ArithmeticError('Linearly dependent basis')
    C=(U*np.sqrt(eig))@U.T@ks.mo_coeff
    H=(C*ks.mo_energy)@C.T*HARTREE2EV
    D=ks.make_rdm1()
    residual=ks.get_fock(dm=D)@ks.mo_coeff-(S@ks.mo_coeff)*ks.mo_energy
    parts=cell.aoslice_by_atom()[:,2:]
    weights=np.array([(C[a:b]**2).sum(axis=0) for a,b in parts]).T
    return dict(energies=ks.mo_energy*HARTREE2EV,mu=ks.mu*HARTREE2EV,occ=ks.mo_occ,
                C=C,H=H,weights=weights,aoRanges=parts,site=ks.mo_occ@weights,
                ortho=float(np.max(abs(C.T@C-np.eye(C.shape[1])))),
                residual=float(np.max(abs(residual))*HARTREE2EV),
                chargeError=float(abs(ks.mo_occ.sum()-cell.nelectron)))

def encode(obj):
    if isinstance(obj,np.ndarray): return obj.tolist()
    if isinstance(obj,np.generic): return obj.item()
    raise TypeError(type(obj))

def generate(species,mesh,basis,output):
    initial=solve(species,0,mesh,basis)
    scan={0.:initial.free}
    def energy(dr):
        if dr not in scan: scan[dr]=solve(species,dr,mesh,basis).free
        return scan[dr]
    # Retain Td symmetry, fixed lattice. The nearest shell is the sole free coordinate.
    dr=0.
    if species!='Si':
        minimum=minimize_scalar(energy,bounds=(-.32,.19),method='bounded',options={'xatol':.001})
        if not minimum.success or abs(minimum.x+.32)<.002 or abs(minimum.x-.19)<.002:
            raise ArithmeticError('Unbracketed radial relaxation')
        dr=minimum.x
    ks=initial if dr==0 else solve(species,dr,mesh,basis)
    data=project(ks)
    cell=ks.cell
    coords=cell.get_uniform_grids()
    # PySCF grid order is (x,y,z) C contiguous. Browser volumes are x-fastest.
    psi=dft.numint.eval_ao(cell,coords)@ks.mo_coeff
    dens=abs(psi)**2@ks.mo_occ
    error=abs(dens.mean()*cell.vol-cell.nelectron)
    if error>.01: raise ArithmeticError('Real-space quadrature failed')
    index=np.arange(11,21)
    arrays=[dens/BOHR**3]+[abs(psi[:,k])**2/BOHR**3 for k in index]
    grids=np.array([g.reshape([mesh]*3).T for g in arrays],dtype='<f4')
    packed=gzip.compress(grids.tobytes(),compresslevel=6,mtime=0)
    output.mkdir(parents=True,exist_ok=True)
    name=species+'.f32.gz'
    data.update(species=species,mesh=mesh,edges=[A]*3,densityFile=name,sha256=hashlib.sha256(packed).hexdigest(),
                gridStates=index,count=cell.nelectron,positions=cell.atom_coords(unit='Angstrom'),
                displacement=dr,relaxationEv=(initial.free-ks.free)*HARTREE2EV,
                scan=sorted([[x,(e-initial.free)*HARTREE2EV] for x,e in scan.items()]),
                scf=ks.converged,cycles=ks.cycles,integralError=error,freeEnergyHa=ks.free,
                basis=basis,version=pyscf.__version__,sigmaEv=SIGMA*HARTREE2EV,
                fixed=project(initial) if dr else None,
                provenance={'functional':'LDA Slater exchange + VWN correlation','pseudo':'GTH-PADE',
                'geometry':'diamond Si, fixed a = 5.431 Å, nearest four atoms along Td breathing mode',
                'ensemble':'spin-unpolarized, Fermi-Dirac, periodic Γ only, overall neutral',
                'population':'symmetric Löwdin orthogonalization of the Gaussian AO basis',
                'density':'pseudovalence electrons/Å³, ground-state SCF at relaxed geometry',
                'effectiveHamiltonian':'S^(-1/2) F S^(-1/2), eV, reconstructed from full KS eigenpairs',
                'scfToleranceHa':1e-8})
    (output/name).write_bytes(packed)
    (output/(species+'.json')).write_text(json.dumps(data,default=encode,allow_nan=False),encoding='utf8')
    print('Exported',species,'grid error',error,'relaxation eV',data['relaxationEv'],flush=True)

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('species',choices=['Si','P','B','all'],default='all',nargs='?')
    ap.add_argument('--mesh',type=int,default=36)
    ap.add_argument('--basis',default='gth-szv')
    ap.add_argument('--output',type=Path,default=OUT)
    args=ap.parse_args()
    for species in (['Si','P','B'] if args.species=='all' else [args.species]):
        generate(species,args.mesh,args.basis,args.output)
