"""Generic chosen-plaintext recovery for fixed-(key, nonce) image ciphers of the form

    E(P) = D_c( M( pi(P) ) ) XOR b                                         (*)

where pi is any pixel permutation, M applies an independent invertible GF(2)-linear
8x8 bit map M_i at each pixel position, D_c is either the identity or the dense
GF(2^8) layer y_i = c*v_i XOR (XOR_j v_j) with c in [2, 255], and b is a constant.
Q-CRYPT A-D satisfy (*) for every fixed key and nonce (see docs/research/
PAPER2_AFFINE_LEMMA.md); so does any stream cipher, including AES-GCM, when a
nonce is reused.

Query plan (all under one reused nonce; no key material and no permutation needed):
  1  all-zero image                       -> b
  1  single pixel = 1                     -> identifies D (identity or c, recovered directly)
  8  constant images 2^k                  -> per-pixel columns M_i e_k (constants are
                                             fixed points of every permutation)
  ceil(log2 n) index bit-plane images     -> the permutation pi (skipped if pi is public)
Total 10 + ceil(log2 n) chosen plaintexts, or 10 when pi is public (e.g. Arnold with
public iteration count). No search over c or over key material is performed.

The recovered object decrypts any ciphertext produced under the same (key, nonce).
If an oracle does not satisfy (*), ``ModelMismatch`` is raised (expected for
nonce-misuse-resistant AEAD such as AES-GCM-SIV).
"""
from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Callable

import numpy as np

from src.visual_cryptography import _gf_mul

_BYTES = np.arange(256, dtype=np.uint8)
GF_MUL = _gf_mul(_BYTES[:, None], _BYTES[None, :])          # 256x256 Rijndael-field table
GF_INV = np.zeros(256, dtype=np.uint8)
for _a in range(1, 256):
    GF_INV[_a] = int(np.nonzero(GF_MUL[_a] == 1)[0][0])
_BIT_PLANES = np.unpackbits(_BYTES[None, :], axis=0, bitorder="little")  # 8 x 256


class ModelMismatch(Exception):
    """The oracle's behaviour is inconsistent with model (*)."""


@dataclass
class RecoveredTransform:
    size: int
    offset: np.ndarray            # b, flattened
    scalar: int | None            # c, or None when D is the identity
    inverse_tables: np.ndarray    # 256 x n: inverse of each per-pixel map M_i
    source_index: np.ndarray      # source_index[i] = plaintext position mapped to position i
    queries: int

    def _inverse_dense(self, y: np.ndarray) -> np.ndarray:
        if self.scalar is None:
            return y
        parity = y.size & 1
        total = GF_MUL[GF_INV[self.scalar ^ parity], np.bitwise_xor.reduce(y)]
        return GF_MUL[GF_INV[self.scalar], y ^ total]

    def decrypt(self, ciphertext: np.ndarray) -> np.ndarray:
        y = np.asarray(ciphertext, dtype=np.uint8).reshape(-1) ^ self.offset
        positions = np.arange(y.size)
        permuted = self.inverse_tables[self._inverse_dense(y), positions]
        plain = np.empty_like(permuted)
        plain[self.source_index] = permuted
        return plain.reshape(self.size, self.size)


def _identify_dense_layer(delta: np.ndarray) -> int | None:
    """From E(e_0) XOR E(0): one nonzero byte -> identity; n-1 equal + 1 outlier -> D_c."""
    nonzero = np.count_nonzero(delta)
    if nonzero == 1:
        return None
    if nonzero != delta.size:
        raise ModelMismatch(f"single-pixel difference touched {nonzero}/{delta.size} bytes")
    values, counts = np.unique(delta, return_counts=True)
    if delta.size == 2 or len(values) != 2 or sorted(counts.tolist()) != [1, delta.size - 1]:
        raise ModelMismatch("single-pixel difference is not 'constant plus one outlier'")
    w = values[np.argmax(counts)]
    outlier = values[np.argmin(counts)]
    c = int(GF_MUL[outlier, GF_INV[w]]) ^ 1            # outlier = (c XOR 1) * w
    if not 2 <= c <= 255:
        raise ModelMismatch("derived dense scalar outside [2, 255]")
    return c


def recover(oracle: Callable[[np.ndarray], np.ndarray], size: int, *,
            index_permutation: Callable[[np.ndarray], np.ndarray] | None | str = "learn") -> RecoveredTransform:
    """Recover an equivalent decryptor from chosen plaintexts under one reused nonce.

    ``index_permutation``: "learn" (unknown pi), None (no permutation), or a public
    callable mapping an index image to its permuted layout (e.g. Arnold scrambling).
    """
    n = size * size
    queries = 0

    def query(image: np.ndarray) -> np.ndarray:
        nonlocal queries
        queries += 1
        return np.asarray(oracle(image), dtype=np.uint8).reshape(-1)

    offset = query(np.zeros((size, size), np.uint8))
    single = np.zeros((size, size), np.uint8)
    single.flat[0] = 1
    scalar = _identify_dense_layer(query(single) ^ offset)
    partial = RecoveredTransform(size, offset, scalar, np.empty((256, 0), np.uint8), np.arange(n), 0)

    columns = np.stack([partial._inverse_dense(query(np.full((size, size), 1 << k, np.uint8)) ^ offset)
                        for k in range(8)])                                  # 8 x n
    forward = np.zeros((256, n), np.uint8)
    for k in range(8):
        forward ^= _BIT_PLANES[k][:, None] * columns[k][None, :]
    positions = np.arange(n)
    inverse = np.zeros((256, n), np.uint8)
    inverse[forward, positions[None, :]] = _BYTES[:, None]
    if not np.array_equal(np.take_along_axis(forward, inverse.astype(np.intp), axis=0),
                          np.broadcast_to(_BYTES[:, None], (256, n))):
        raise ModelMismatch("a per-pixel bit map is not invertible")
    partial.inverse_tables = inverse

    if index_permutation == "learn":
        source = np.zeros(n, dtype=np.int64)
        for bit in range(max(1, math.ceil(math.log2(n)))):
            plane = ((np.arange(n) >> bit) & 1).astype(np.uint8).reshape(size, size)
            recovered_bits = inverse[partial._inverse_dense(query(plane) ^ offset), positions]
            if np.any(recovered_bits > 1):
                raise ModelMismatch("permutation probe produced non-binary values")
            source |= recovered_bits.astype(np.int64) << bit
    elif index_permutation is None:
        source = np.arange(n)
    else:
        source = np.asarray(index_permutation(np.arange(n, dtype=np.int64).reshape(size, size))).reshape(-1)
    if not np.array_equal(np.sort(source), np.arange(n)):
        raise ModelMismatch("recovered pixel map is not a permutation")
    partial.source_index = source
    partial.queries = queries
    return partial
