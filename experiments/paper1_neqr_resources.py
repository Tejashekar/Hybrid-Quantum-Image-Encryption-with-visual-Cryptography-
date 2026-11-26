"""NEQR circuits for the quantum-executable (affine) stage of Q-CRYPT:
NEQR preparation, Clifford bit layer (CNOT 2->6, X on bit 3), and
pixel-dependent key XOR. Reports resources and noisy-simulation accuracy."""
import json
import time

import numpy as np
from qiskit import QuantumCircuit, transpile
from qiskit.circuit.library import MCXGate
from qiskit.transpiler import CouplingMap
from qiskit_aer import AerSimulator
from qiskit_aer.noise import NoiseModel, ReadoutError, depolarizing_error

import cv2


def prep(im, s=128):
    """Centre-crop, grayscale, INTER_AREA resize (project preprocessing protocol)."""
    if im.ndim == 3:
        im = cv2.cvtColor(im, cv2.COLOR_RGB2GRAY)
    h, w = im.shape
    m = min(h, w)
    im = im[(h - m) // 2:(h - m) // 2 + m, (w - m) // 2:(w - m) // 2 + m]
    return cv2.resize(im, (s, s), interpolation=cv2.INTER_AREA).astype(np.uint8)

from skimage import data

Q = 8


def neqr_load(qc, img, pos, inten):
    """Adds NEQR loading of img (2^n x 2^n) via multi-controlled X."""
    n2 = len(pos)
    flat = img.ravel()
    for idx, val in enumerate(flat):
        if val == 0:
            continue
        zeros = [pos[b] for b in range(n2) if not (idx >> b) & 1]
        if zeros:
            qc.x(zeros)
        for b in range(Q):
            if (int(val) >> b) & 1:
                qc.mcx(pos, inten[b])
        if zeros:
            qc.x(zeros)


def encrypt_circuit(img, key, measure=True, decrypt=False):
    n2 = int(np.log2(img.size))
    qc = QuantumCircuit(n2 + Q, n2 + Q)
    pos = list(range(n2)); inten = list(range(n2, n2 + Q))
    qc.h(pos)
    neqr_load(qc, img, pos, inten)
    # Clifford layer: acts on all pixels in parallel (one gate each)
    qc.cx(inten[2], inten[6]); qc.x(inten[3])
    # pixel-dependent key XOR (same structure as NEQR loading)
    neqr_load(qc, key, pos, inten)
    if decrypt:
        neqr_load(qc, key, pos, inten)
        qc.x(inten[3]); qc.cx(inten[2], inten[6])
    if measure:
        qc.measure(range(n2 + Q), range(n2 + Q))
    return qc


def expected_cipher(img, key):
    v = img.copy()
    c = (v >> 2) & 1
    v = v ^ (c << 6).astype(np.uint8) ^ np.uint8(8)
    return v ^ key


def readout(counts, n2):
    """Majority intensity per position from measurement counts."""
    best = {}
    for bitstr, c in counts.items():
        b = int(bitstr, 2)
        p = b & ((1 << n2) - 1)
        val = b >> n2
        best.setdefault(p, {}).setdefault(val, 0)
        best[p][val] += c
    out = np.zeros(1 << n2, dtype=np.uint8)
    for p in range(1 << n2):
        if p in best:
            out[p] = max(best[p].items(), key=lambda kv: kv[1])[0]
    return out


def noise_model(p2):
    nm = NoiseModel()
    if p2 > 0:
        nm.add_all_qubit_quantum_error(depolarizing_error(p2 / 10, 1), ["sx", "x", "rz", "h"])
        nm.add_all_qubit_quantum_error(depolarizing_error(p2, 2), ["cx"])
        nm.add_all_qubit_readout_error(ReadoutError([[0.99, 0.01], [0.01, 0.99]]))
    return nm


def main():
    rng = np.random.default_rng(3)
    res = {"resources": {}, "noisy": {}, "mcx_cost": {}}
    basis = ["cx", "rz", "sx", "x"]
    cam = prep(data.camera(), 128)
    hh = CouplingMap.from_heavy_hex(5)
    # ---------------- per-MCX cost (no ancilla) for extrapolation
    for c in range(2, 15):
        qc = QuantumCircuit(c + 1); qc.mcx(list(range(c)), c)
        t = transpile(qc, basis_gates=basis, optimization_level=1)
        res["mcx_cost"][c] = int(t.count_ops().get("cx", 0))
    print("mcx", res["mcx_cost"])
    # ---------------- resources for 2x2 .. 16x16 blocks
    for s in (2, 4, 8, 16):
        blk = cam[:s, :s].copy()
        key = rng.integers(0, 256, (s, s), dtype=np.uint8)
        qc = encrypt_circuit(blk, key, measure=False)
        n_mcx = int(sum(1 for i in qc.data if i.operation.name == "mcx"))
        t0 = time.time()
        t_all = transpile(qc, basis_gates=basis, optimization_level=1)
        t_hh = transpile(qc, basis_gates=basis, coupling_map=hh, optimization_level=1, seed_transpiler=1) if s <= 8 else None
        res["resources"][f"{s}x{s}"] = {
            "qubits": qc.num_qubits, "mcx": n_mcx, "controls": int(2 * np.log2(s)),
            "depth_all2all": t_all.depth(), "cx_all2all": int(t_all.count_ops().get("cx", 0)),
            "depth_heavyhex": t_hh.depth() if t_hh else None,
            "cx_heavyhex": int(t_hh.count_ops().get("cx", 0)) if t_hh else None,
            "transpile_s": time.time() - t0}
        print(s, res["resources"][f"{s}x{s}"], flush=True)
    # ---------------- extrapolation to 128x128 (22 qubits, 14 controls)
    bits_img = int(np.unpackbits(cam).sum())
    key128 = rng.integers(0, 256, (128, 128), dtype=np.uint8)
    bits_key = int(np.unpackbits(key128).sum())
    mcx_total = bits_img + bits_key
    res["extrapolation_128"] = {"qubits": 22, "mcx": mcx_total, "cx_per_mcx": res["mcx_cost"][14],
                                "cx_estimate": mcx_total * res["mcx_cost"][14],
                                "shots_for_readout_lower_bound": 128 * 128}
    print(res["extrapolation_128"], flush=True)
    json.dump(res, open("experiments/results/paper1-neqr/quantum.json", "w"), indent=1)
    # ---------------- noisy simulation: encrypt and encrypt->decrypt roundtrip
    for s in (2, 4, 8):
        blk = cam[:s, :s].copy()
        key = rng.integers(0, 256, (s, s), dtype=np.uint8)
        n2 = int(np.log2(blk.size))
        exp_c = expected_cipher(blk, key).ravel()
        shots = (512 if s < 8 else 128) * blk.size
        for p2 in (0.0, 1e-3, 5e-3, 1e-2):
            sim = AerSimulator(noise_model=noise_model(p2))
            row = {}
            for mode in ("encrypt", "roundtrip"):
                qc = encrypt_circuit(blk, key, decrypt=(mode == "roundtrip"))
                tq = transpile(qc, basis_gates=basis, optimization_level=1)
                t0 = time.time()
                counts = sim.run(tq, shots=shots, seed_simulator=11).result().get_counts()
                out = readout(counts, n2)
                target = exp_c if mode == "encrypt" else blk.ravel()
                row[mode] = {"pixel_acc": float((out == target).mean() * 100),
                             "bit_acc": float((np.unpackbits(out) == np.unpackbits(target)).mean() * 100),
                             "cx": int(tq.count_ops().get("cx", 0)), "shots": shots, "sim_s": time.time() - t0}
            res["noisy"][f"{s}x{s}|p2={p2}"] = row
            print(s, p2, row, flush=True)
            json.dump(res, open("experiments/results/paper1-neqr/quantum.json", "w"), indent=1)
    

if __name__ == "__main__":
    main()
