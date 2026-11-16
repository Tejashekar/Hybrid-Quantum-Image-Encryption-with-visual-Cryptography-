"""Tests for the paper-2 research package (schemes, attack, structure, seed space)."""
from __future__ import annotations

import numpy as np
import pytest

from research.attack import ModelMismatch, recover
from research.schemes import (ALL_SCHEMES, QCRYPT_LABELS, Artifact, AuthenticationError, decrypt,
                              encrypt, fixed_nonce_oracle, research_config)
from research.seedspace import stream_seed_entropy_upper_bound_bits, symmetry_and_seed_collisions
from research.structure import affine_residuals, single_bit_difference_profile
from src.diffusion import derive_diffusion_scalar
from src.quantum_encryption import arnold_scramble

KEY = bytes(range(32))
NONCE = bytes(16)
SIZE = 16


def _image(seed=0, size=SIZE):
    return np.random.default_rng(seed).integers(0, 256, (size, size), dtype=np.uint8)


@pytest.mark.parametrize("scheme", ALL_SCHEMES)
def test_every_scheme_round_trips(scheme):
    artifact = encrypt(scheme, _image(), KEY, NONCE)
    assert artifact.ciphertext.shape == (SIZE, SIZE)
    assert np.array_equal(decrypt(artifact, KEY), _image())


@pytest.mark.parametrize("scheme", ALL_SCHEMES)
def test_every_scheme_rejects_tampering_and_wrong_key(scheme):
    artifact = encrypt(scheme, _image(), KEY, NONCE)
    flipped = artifact.ciphertext.copy()
    flipped[3, 5] ^= 1
    for bad in (Artifact(scheme, flipped, artifact.nonce, artifact.tag, artifact.metadata),
                Artifact(scheme, artifact.ciphertext, bytes([1]) + NONCE[1:], artifact.tag, artifact.metadata)):
        with pytest.raises(AuthenticationError):
            decrypt(bad, KEY)
    with pytest.raises(AuthenticationError):
        decrypt(artifact, bytes(32))


@pytest.mark.parametrize("scheme", ["A", "B", "C", "D", "AES-256-GCM"])
def test_nonce_reuse_recovery_is_exact_without_knowing_the_permutation(scheme):
    oracle = fixed_nonce_oracle(scheme, KEY, NONCE)
    recovered = recover(oracle, SIZE)
    assert recovered.queries == 10 + 8          # log2(256) = 8 permutation probes
    victim = _image(seed=99)
    assert np.array_equal(recovered.decrypt(oracle(victim)), victim)


@pytest.mark.parametrize("scheme", ["B", "C", "D"])
def test_recovered_scalar_equals_the_secret_hkdf_scalar(scheme):
    recovered = recover(fixed_nonce_oracle(scheme, KEY, NONCE), SIZE, index_permutation="learn")
    metadata = encrypt(scheme, _image(), KEY, NONCE).metadata
    assert recovered.scalar == derive_diffusion_scalar(KEY, NONCE, configuration=scheme, context=metadata)


def test_public_arnold_permutation_needs_only_ten_queries():
    oracle = fixed_nonce_oracle("D", KEY, NONCE)
    iterations = research_config(SIZE).arnold_iterations
    recovered = recover(oracle, SIZE, index_permutation=lambda index: arnold_scramble(index, iterations))
    assert recovered.queries == 10
    assert np.array_equal(recovered.decrypt(oracle(_image(5))), _image(5))


def test_recovery_does_not_transfer_to_a_fresh_nonce():
    recovered = recover(fixed_nonce_oracle("D", KEY, NONCE), SIZE)
    other = encrypt("D", _image(7), KEY, bytes([9]) * 16).ciphertext
    assert not np.array_equal(recovered.decrypt(other), _image(7))


def test_misuse_resistant_aead_is_outside_the_model():
    with pytest.raises(ModelMismatch):
        recover(fixed_nonce_oracle("AES-256-GCM-SIV", KEY, NONCE), SIZE)


@pytest.mark.parametrize("scheme,expected_zero", [(s, True) for s in QCRYPT_LABELS]
                         + [("AES-256-GCM", True), ("AES-256-GCM-SIV", False)])
def test_fixed_nonce_affinity(scheme, expected_zero):
    residuals = affine_residuals(fixed_nonce_oracle(scheme, KEY, NONCE), SIZE, 10, np.random.default_rng(1))
    assert (residuals == 0) is expected_zero


def test_dense_layer_has_full_coverage_but_few_difference_values():
    profile = single_bit_difference_profile(fixed_nonce_oracle("B", KEY, NONCE), SIZE, _image(),
                                            np.array([0, 17, 255]))
    assert profile["min_changed_byte_fraction"] == 1.0
    assert profile["max_distinct_xor_values"] <= 2


def test_logistic_seed_entropy_bound_and_collisions():
    bound = stream_seed_entropy_upper_bound_bits()
    assert 53.0 < bound["x0_entropy_upper_bound_bits"] < 55.0
    assert bound["stream_seed_entropy_upper_bound_bits"] < 65.0
    collisions = symmetry_and_seed_collisions(20, np.random.default_rng(2), length=64)
    assert collisions["seed_vs_seed_plus_1000_identical"] == 20
