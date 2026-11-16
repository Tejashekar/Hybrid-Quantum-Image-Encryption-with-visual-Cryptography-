"""Uniform interface over Q-CRYPT configurations A-D and matched AEAD baselines.

Every scheme maps a 2-D uint8 image, a 32-byte key and a 16-byte public nonce to
an image-shaped uint8 ciphertext plus a detached authentication tag, and binds
the same public header (scheme id, shape, nonce) as associated data. This lets
experiments vary only the scheme while holding inputs and nonce policy fixed.

AES baselines use the 32-byte key directly as the AES-256 key and the first 12
nonce bytes as the AEAD nonce (both RFC 5116 / SP 800-38D / RFC 8452 compliant
lengths). Truncation is documented: uniqueness of the 16-byte nonce is what the
experiments control, and every experiment states its nonce policy explicitly.
"""
from __future__ import annotations

from dataclasses import dataclass
import json
from typing import Callable

import numpy as np
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM, AESGCMSIV

from src.pipeline import EncryptedImage, IntegratedPipelineConfig, decrypt_image, encrypt_image
from src.quantum_encryption import QuantumInspiredConfig

QCRYPT_LABELS = ("A", "B", "C", "D")
AEAD_LABELS = ("AES-256-GCM", "AES-256-GCM-SIV")
ALL_SCHEMES = QCRYPT_LABELS + AEAD_LABELS
AES_TAG_BYTES = 16


class AuthenticationError(ValueError):
    """Raised when any scheme rejects an artifact."""


@dataclass(frozen=True)
class Artifact:
    scheme: str
    ciphertext: np.ndarray
    nonce: bytes
    tag: bytes
    metadata: dict


def research_config(size: int) -> IntegratedPipelineConfig:
    """The Flask API's public parameters (x0=0.37, r=3.91, CNOT 2->6, X bit 3, 3 Arnold steps)."""
    return IntegratedPipelineConfig(image_shape=(size, size), x0=0.37, r=3.91, transient=1000,
                                    chaotic_seed=20261116, arnold_iterations=3,
                                    quantum=QuantumInspiredConfig(2, 6, 3))


def _aead_header(scheme: str, shape: tuple[int, ...], nonce: bytes) -> bytes:
    return json.dumps({"scheme": scheme, "shape": list(shape), "nonce": nonce.hex()},
                      sort_keys=True, separators=(",", ":")).encode("utf-8")


def _aead(scheme: str, key: bytes):
    if len(key) != 32:
        raise ValueError("key must be 32 bytes")
    return AESGCM(key) if scheme == "AES-256-GCM" else AESGCMSIV(key)


def encrypt(scheme: str, image: np.ndarray, key: bytes, nonce: bytes) -> Artifact:
    image = np.asarray(image)
    if image.ndim != 2 or image.dtype != np.uint8 or image.shape[0] != image.shape[1]:
        raise ValueError("image must be a square 2-D uint8 array")
    if len(nonce) != 16:
        raise ValueError("nonce must be 16 bytes")
    if scheme in QCRYPT_LABELS:
        artifact = encrypt_image(image, research_config(image.shape[0]), key, nonce=nonce, configuration=scheme)
        return Artifact(scheme, artifact.ciphertext, artifact.nonce, artifact.auth_tag, artifact.metadata)
    if scheme in AEAD_LABELS:
        sealed = _aead(scheme, key).encrypt(nonce[:12], image.tobytes(order="C"),
                                            _aead_header(scheme, image.shape, nonce))
        body, tag = sealed[:-AES_TAG_BYTES], sealed[-AES_TAG_BYTES:]
        return Artifact(scheme, np.frombuffer(body, np.uint8).reshape(image.shape).copy(), nonce, tag,
                        {"scheme": scheme})
    raise ValueError(f"unknown scheme {scheme!r}")


def decrypt(artifact: Artifact, key: bytes) -> np.ndarray:
    """Verify then decrypt; raises AuthenticationError on any rejection."""
    shape = artifact.ciphertext.shape
    try:
        if artifact.scheme in QCRYPT_LABELS:
            encrypted = EncryptedImage(artifact.ciphertext, artifact.metadata, artifact.nonce,
                                       artifact.tag, artifact.scheme)
            return decrypt_image(encrypted, research_config(shape[0]), key)
        plain = _aead(artifact.scheme, key).decrypt(
            artifact.nonce[:12], artifact.ciphertext.tobytes(order="C") + artifact.tag,
            _aead_header(artifact.scheme, shape, artifact.nonce))
        return np.frombuffer(plain, np.uint8).reshape(shape).copy()
    except (ValueError, InvalidTag) as exc:
        raise AuthenticationError(str(exc) or type(exc).__name__) from exc


def fixed_nonce_oracle(scheme: str, key: bytes, nonce: bytes) -> Callable[[np.ndarray], np.ndarray]:
    """Chosen-plaintext oracle that (mis)uses one nonce for every query."""
    return lambda image: encrypt(scheme, image, key, nonce).ciphertext
