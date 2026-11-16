"""Finite structural measurements of fixed-(key, nonce) encryption maps.

* ``affine_residuals``: E(a)^E(b)^E(c)^E(a^b^c) is zero for every quadruple iff the
  map is GF(2)-affine on the tested inputs. A finite check, complementary to the
  algebraic lemma in docs/research/PAPER2_AFFINE_LEMMA.md.
* ``single_bit_difference_profile``: for every input bit flip, how many output
  bytes change (diffusion "coverage") and how many *distinct* XOR-difference values
  appear. Linear dense diffusion gives full coverage with at most two distinct
  values, which is why NPCR = 100% says nothing about nonlinearity.
"""
from __future__ import annotations

from typing import Callable

import numpy as np

Oracle = Callable[[np.ndarray], np.ndarray]


def affine_residuals(oracle: Oracle, size: int, trials: int, rng: np.random.Generator) -> int:
    nonzero = 0
    for _ in range(trials):
        a, b, c = (rng.integers(0, 256, (size, size), dtype=np.uint8) for _ in range(3))
        residual = oracle(a) ^ oracle(b) ^ oracle(c) ^ oracle(a ^ b ^ c)
        nonzero += int(np.any(residual))
    return nonzero


def single_bit_difference_profile(oracle: Oracle, size: int, base: np.ndarray,
                                  positions: np.ndarray) -> dict:
    """Flip each of the 8 bits at each listed flat position of ``base``."""
    reference = oracle(base)
    coverage, distinct = [], []
    for position in positions:
        for bit in range(8):
            changed = base.copy()
            changed.flat[int(position)] ^= np.uint8(1 << bit)
            delta = reference ^ oracle(changed)
            coverage.append(np.count_nonzero(delta) / delta.size)
            distinct.append(len(np.unique(delta[delta != 0])))
    coverage_array, distinct_array = np.asarray(coverage), np.asarray(distinct)
    return {
        "flips": int(coverage_array.size),
        "mean_changed_byte_fraction": float(coverage_array.mean()),
        "min_changed_byte_fraction": float(coverage_array.min()),
        "mean_distinct_xor_values": float(distinct_array.mean()),
        "max_distinct_xor_values": int(distinct_array.max()),
    }
