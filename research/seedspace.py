"""How much HKDF output actually reaches each Logistic-map stream.

``src/key_derivation.py:keyed_logistic_parameters`` turns 16 HKDF bytes into
x0 = (u + 1) / (2^64 + 1) (a float64) and a 64-bit seed, but
``src/chaotic_key.py:logistic_sequence`` only uses ``seed % 1000`` as extra warm-up
iterations, and the map satisfies f(x) = f(1 - x). Each stream is therefore a
deterministic function of (x0, seed % 1000), which bounds its seed entropy far
below the 128 bits supplied. This is an upper bound on per-stream seed entropy,
not an attack.
"""
from __future__ import annotations

import math

import numpy as np

from src.chaotic_key import chaotic_key_stream


def x0_entropy_upper_bound_bits(mantissa_bits: int = 52, source_bits: int = 64) -> float:
    """Entropy of float64((u+1)/(2^64+1)) for uniform 64-bit u, binade by binade.

    Binade k (x in [2^-k, 2^-k+1)) holds probability ~2^-k and
    min(2^mantissa, 2^(source-k)) reachable doubles, each ~equiprobable.
    """
    total = 0.0
    for k in range(1, source_bits + 1):
        probability = 2.0 ** -k
        reachable_bits = min(mantissa_bits, source_bits - k)
        total += probability * (k + reachable_bits)
    return total


def stream_seed_entropy_upper_bound_bits() -> dict:
    x0_bits = x0_entropy_upper_bound_bits()
    warmup_bits = math.log2(1000)
    return {
        "hkdf_bits_supplied": 128,
        "x0_entropy_upper_bound_bits": round(x0_bits, 3),
        "seed_mod_1000_bits": round(warmup_bits, 3),
        "stream_seed_entropy_upper_bound_bits": round(x0_bits + warmup_bits, 3),
        "note": "upper bound; the f(x)=f(1-x) symmetry and float rounding can only lower it",
    }


def symmetry_and_seed_collisions(samples: int, rng: np.random.Generator, length: int = 256,
                                 r: float = 3.91, transient: int = 1000) -> dict:
    """Empirically confirm the two collision classes on random (x0, seed) pairs."""
    mirror_equal = seed_equal = 0
    for _ in range(samples):
        x0 = float(rng.uniform(1e-6, 1 - 1e-6))
        seed = int(rng.integers(0, 2**62))
        base = chaotic_key_stream(length, x0=x0, r=r, transient=transient, seed=seed)
        mirror_equal += np.array_equal(base, chaotic_key_stream(length, x0=1.0 - x0, r=r,
                                                                transient=transient, seed=seed))
        seed_equal += np.array_equal(base, chaotic_key_stream(length, x0=x0, r=r,
                                                              transient=transient, seed=seed + 1000))
    return {"samples": samples, "stream_length": length,
            "x0_vs_1_minus_x0_identical": int(mirror_equal),
            "seed_vs_seed_plus_1000_identical": int(seed_equal)}
