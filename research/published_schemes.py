"""Classical computational-basis equivalents of published quantum image ciphers.

These are used only to test whether Theorem 1's model (*) and the recovery
attack in ``research/attack.py`` apply beyond Q-CRYPT. Each function maps a
classical image to the image whose NEQR state the published circuit produces,
which is exact here because every gate in these circuits permutes basis states.

NEQRX / GAT+LM
    H.-R. Liang, X.-Y. Tao, N.-R. Zhou, "Quantum image encryption based on
    generalized affine transform and logistic map", Quantum Inf. Process. 15
    (2016) 2701-2724, doi:10.1007/s11128-016-1304-1; circuit realisation in
    R. Saini et al., "NEQRX: Efficient quantum image encryption with reduced
    circuit complexity", arXiv:2204.07996 (2022), and IEEE TDSC 23(5) (2026),
    doi:10.1109/TDSC.2026.3707981.
    Steps as specified in the NEQRX paper: diffusion
    C(Y,X) = f(Y,X) XOR J_YX XOR T_YX, where J_k = round(L_k * 2^8) mod 2^8 for the
    logistic orbit L_{k+1} = mu*L_k*(1-L_k) starting at L_0 (Algorithm 3), and
    T_YX = J_{2^{2n}-1-YX}. Then the generalized affine transform
    X' = (sX + P) mod 2^n, Y' = (tY + Q) mod 2^n (Eq. 3; Algorithm 2).
    Key: (P, Q, s, t, L0, mu). No nonce; the key stream is plaintext-independent.
    Indexing (J starts at L_0, YX = Y*2^n + X) was fixed by reproducing the
    paper's worked example (Table I / Fig. 8): plain [255, 0, 200, 100] ->
    cipher [213, 37, 237, 78] with s=t=P=Q=1, L0=0.5557924316949603,
    mu=3.9816188727791215 (see ``test_neqrx_reproduces_published_example``).
"""
from __future__ import annotations

from dataclasses import dataclass
import hashlib
import math

import numpy as np


@dataclass(frozen=True)
class NEQRXKey:
    P: int
    Q: int
    s: int
    t: int
    L0: float
    mu: float

    def validate(self, size: int) -> None:
        if size < 2 or size & (size - 1):
            raise ValueError("NEQRX images are 2^n x 2^n")
        if math.gcd(self.s, size) != 1 or math.gcd(self.t, size) != 1:
            raise ValueError("s and t must be coprime with 2^n")
        if not 0.0 < self.L0 < 1.0:
            raise ValueError("L0 must lie in (0, 1)")


def neqrx_keystream(key: NEQRXKey, count: int) -> np.ndarray:
    orbit = np.empty(count)
    value = key.L0
    for index in range(count):
        orbit[index] = value
        value = key.mu * value * (1.0 - value)
    j = (np.rint(orbit * 256.0).astype(np.int64) % 256).astype(np.uint8)
    return j ^ j[::-1]                       # J_YX XOR T_YX, with T_YX = J_{n-1-YX}


def neqrx_positions(key: NEQRXKey, size: int) -> tuple[np.ndarray, np.ndarray]:
    y, x = np.mgrid[0:size, 0:size]
    return (key.t * y + key.Q) % size, (key.s * x + key.P) % size


def neqrx_encrypt(image: np.ndarray, key: NEQRXKey) -> np.ndarray:
    image = np.asarray(image, dtype=np.uint8)
    size = image.shape[0]
    key.validate(size)
    diffused = image ^ neqrx_keystream(key, size * size).reshape(size, size)
    new_y, new_x = neqrx_positions(key, size)
    out = np.empty_like(diffused)
    out[new_y, new_x] = diffused
    return out


def neqrx_decrypt(ciphertext: np.ndarray, key: NEQRXKey) -> np.ndarray:
    ciphertext = np.asarray(ciphertext, dtype=np.uint8)
    size = ciphertext.shape[0]
    key.validate(size)
    new_y, new_x = neqrx_positions(key, size)
    return ciphertext[new_y, new_x] ^ neqrx_keystream(key, size * size).reshape(size, size)


def random_neqrx_key(size: int, label: str, index: int) -> NEQRXKey:
    """Deterministic public test key (not a secret) for reproducible experiments."""
    digest = hashlib.sha256(f"neqrx:{label}:{index}:{size}".encode()).digest()
    word = lambda offset: int.from_bytes(digest[offset:offset + 4], "big")
    return NEQRXKey(P=1 + word(0) % (size - 1), Q=1 + word(4) % (size - 1),
                    s=(word(8) % size) | 1, t=(word(12) % size) | 1,
                    L0=(word(16) + 1) / (2**32 + 2), mu=3.85 + 0.15 * word(20) / 2**32)
