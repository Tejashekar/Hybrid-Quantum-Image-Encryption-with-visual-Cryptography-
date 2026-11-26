"""Configuration S: AES-256-GCM-SIV image encryption (src/aead_mode.py)."""
from dataclasses import replace
from itertools import combinations

import numpy as np
import pytest
from cryptography.hazmat.primitives.ciphers.aead import AESGCMSIV

from src import aead_mode
from src.key_derivation import hkdf_sha256

KEY = bytes(range(32))
OTHER_KEY = bytes(range(1, 33))


def _image(seed=1, shape=(128, 128)):
    return np.random.default_rng(seed).integers(0, 256, shape, dtype=np.uint8)


def test_round_trip_is_exact():
    image = _image()
    artifact = aead_mode.encrypt(image, KEY)
    assert artifact.ciphertext.shape == image.shape and artifact.ciphertext.dtype == np.uint8
    assert len(artifact.nonce) == 16 and len(artifact.tag) == 16
    assert np.array_equal(aead_mode.decrypt(artifact, KEY), image)


def test_matches_aes_256_gcm_siv_with_the_documented_key_schedule():
    image = _image(2, (16, 16))
    nonce = b"N" * 16
    artifact = aead_mode.encrypt(image, KEY, nonce=nonce)
    aes_key = hkdf_sha256(KEY, nonce, "QCRYPT aead", 32, context=artifact.config)
    expected = AESGCMSIV(aes_key).encrypt(nonce[:12], image.tobytes(), aead_mode._aad(nonce, artifact.config))
    assert artifact.ciphertext.tobytes() + artifact.tag == expected


def test_fresh_nonce_each_encryption():
    image = _image()
    first, second = aead_mode.encrypt(image, KEY), aead_mode.encrypt(image, KEY)
    assert first.nonce != second.nonce
    assert not np.array_equal(first.ciphertext, second.ciphertext)


def test_wrong_key_is_rejected():
    artifact = aead_mode.encrypt(_image(), KEY)
    with pytest.raises(ValueError, match="authentication failed"):
        aead_mode.decrypt(artifact, OTHER_KEY)


def test_any_single_modified_byte_is_rejected():
    artifact = aead_mode.encrypt(_image(), KEY)
    for position in (0, 8191, 16383):
        tampered = artifact.ciphertext.copy()
        tampered.flat[position] ^= 1
        with pytest.raises(ValueError, match="authentication failed"):
            aead_mode.decrypt(replace(artifact, ciphertext=tampered), KEY)
    with pytest.raises(ValueError, match="authentication failed"):
        aead_mode.decrypt(replace(artifact, tag=bytes([artifact.tag[0] ^ 1]) + artifact.tag[1:]), KEY)


def test_metadata_is_authenticated():
    artifact = aead_mode.encrypt(_image(), KEY, k=2, n=3)
    with pytest.raises(ValueError):
        aead_mode.decrypt(replace(artifact, nonce=b"x" * 16), KEY)
    with pytest.raises(ValueError):
        aead_mode.decrypt(replace(artifact, config={**artifact.config, "threshold": {"k": 3, "n": 5}}), KEY)


def test_same_nonce_reuse_only_reveals_equality():
    """GCM-SIV: a repeated nonce leaks whether plaintexts were equal, and nothing structural."""
    nonce = b"R" * 16
    a, b = _image(3), _image(3)
    b[0, 0] ^= 1
    first = aead_mode.encrypt(a, KEY, nonce=nonce)
    again = aead_mode.encrypt(a, KEY, nonce=nonce)
    changed = aead_mode.encrypt(b, KEY, nonce=nonce)
    assert np.array_equal(first.ciphertext, again.ciphertext)  # equality is visible
    differing = np.count_nonzero(first.ciphertext != changed.ciphertext) / first.ciphertext.size
    assert differing > 0.99  # a one-bit change re-randomises the whole ciphertext


@pytest.mark.parametrize("k,n", sorted(aead_mode.SUPPORTED_THRESHOLDS))
def test_any_k_shares_recover_and_fewer_are_rejected(k, n):
    image = _image(4)
    artifact = aead_mode.encrypt(image, KEY, k=k, n=n)
    shares = aead_mode.split(artifact, KEY)
    assert len(shares) == n
    for subset in combinations(shares, k):
        rebuilt = aead_mode.combine(subset, artifact.nonce, artifact.tag, artifact.config)
        assert np.array_equal(aead_mode.decrypt(rebuilt, KEY), image)
    with pytest.raises(ValueError, match="shares are required"):
        aead_mode.combine(shares[: k - 1], artifact.nonce, artifact.tag, artifact.config)


def test_unsupported_threshold_and_bad_input_are_rejected():
    with pytest.raises(ValueError):
        aead_mode.encrypt(_image(), KEY, k=4, n=7)
    with pytest.raises(ValueError):
        aead_mode.encrypt(np.zeros((4, 4, 3), np.uint8), KEY)
    with pytest.raises(ValueError):
        aead_mode.encrypt(_image(), b"short")
