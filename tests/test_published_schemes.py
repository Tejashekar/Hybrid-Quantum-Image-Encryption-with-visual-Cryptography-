"""Tests for classical equivalents of published quantum image ciphers."""
from __future__ import annotations

import numpy as np
import pytest

from research.attack import recover
from research.published_schemes import (NEQRXKey, neqrx_decrypt, neqrx_encrypt, neqrx_keystream,
                                        random_neqrx_key)

PAPER_KEY = NEQRXKey(P=1, Q=1, s=1, t=1, L0=0.5557924316949603, mu=3.9816188727791215)


def test_neqrx_reproduces_published_example():
    """NEQRX (arXiv:2204.07996v3) Table I / Fig. 8 worked example."""
    plain = np.array([[255, 0], [200, 100]], dtype=np.uint8)
    assert neqrx_encrypt(plain, PAPER_KEY).ravel().tolist() == [213, 37, 237, 78]
    assert np.array_equal(neqrx_decrypt(neqrx_encrypt(plain, PAPER_KEY), PAPER_KEY), plain)


@pytest.mark.parametrize("size", [4, 16, 64])
def test_neqrx_round_trips(size):
    key = random_neqrx_key(size, "test", 0)
    image = np.random.default_rng(size).integers(0, 256, (size, size), dtype=np.uint8)
    assert np.array_equal(neqrx_decrypt(neqrx_encrypt(image, key), key), image)


def test_neqrx_keystream_is_palindromic():
    stream = neqrx_keystream(random_neqrx_key(16, "test", 1), 256)
    assert np.array_equal(stream, stream[::-1])


@pytest.mark.parametrize("size", [8, 32])
def test_generic_recovery_breaks_neqrx_in_normal_use(size):
    key = random_neqrx_key(size, "test", 2)
    oracle = lambda image: neqrx_encrypt(image, key)          # NEQRX has no nonce
    recovered = recover(oracle, size)
    assert recovered.scalar is None and recovered.queries == 10 + int(np.log2(size * size))
    victim = np.random.default_rng(9).integers(0, 256, (size, size), dtype=np.uint8)
    assert np.array_equal(recovered.decrypt(oracle(victim)), victim)


def test_invalid_neqrx_keys_are_rejected():
    with pytest.raises(ValueError):
        neqrx_encrypt(np.zeros((4, 4), np.uint8), NEQRXKey(1, 1, 2, 1, 0.3, 3.9))
    with pytest.raises(ValueError):
        neqrx_encrypt(np.zeros((6, 6), np.uint8), NEQRXKey(1, 1, 1, 1, 0.3, 3.9))
