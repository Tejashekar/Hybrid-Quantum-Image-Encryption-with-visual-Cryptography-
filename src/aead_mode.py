"""Configuration S: standard authenticated encryption for images.

S encrypts the 128x128 working image with AES-256-GCM-SIV (RFC 8452), a standard,
nonce-misuse-resistant AEAD. It is the configuration the studio recommends for
protecting images. Configurations A-E remain the research pipelines analysed in
docs/research; S does not use their chaotic or quantum-inspired layers.

Key model (same secret as A-E, separate domain):
  aes_key  = HKDF-SHA-256(IKM=secret_key, salt=nonce, info="QCRYPT aead" + context)  (32 bytes)
  AEAD nonce = first 12 bytes of the 16-byte public nonce
  AAD      = canonical JSON of {configuration, nonce, public config}
Because the AES key is derived per public nonce, a fresh 16-byte nonce gives a
fresh key. Under GCM-SIV, even a repeated nonce reveals only whether two
plaintexts were identical; it does not enable the A-D affine recovery attack.

Optional k-of-n sharing splits the AES ciphertext with the project's existing
GF(2^8) threshold scheme. Confidentiality then rests on AES-256-GCM-SIV; the
sharing layer adds the k-of-n availability requirement. As with E, no
information-theoretic secrecy claim is made for the shares.
"""
from __future__ import annotations

import json
import secrets
from dataclasses import dataclass

import numpy as np
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCMSIV

from .diffusion import normalize_nonce
from .key_derivation import derive_share_coefficients, hkdf_sha256, validate_secret_key
from .visual_cryptography import ImageShare, generate_shares, reconstruct_from_shares

LABEL = "S"
SCHEME = "AES-256-GCM-SIV"
TAG_BYTES = 16
SUPPORTED_THRESHOLDS = {(2, 2), (2, 3), (3, 5), (3, 6)}


@dataclass(frozen=True)
class SecureArtifact:
    ciphertext: np.ndarray  # uint8, same shape as the plaintext
    nonce: bytes            # 16-byte public nonce
    tag: bytes              # 16-byte GCM-SIV authentication tag
    config: dict            # public configuration (authenticated as AAD)


def public_config(shape: tuple[int, int], k: int | None = None, n: int | None = None) -> dict:
    """Public, authenticated description of an S artifact."""
    if len(shape) != 2 or min(shape) < 1:
        raise ValueError("image shape must be two positive dimensions")
    threshold = None
    if k is not None or n is not None:
        if (k, n) not in SUPPORTED_THRESHOLDS:
            raise ValueError("unsupported threshold configuration")
        threshold = {"k": int(k), "n": int(n)}
    return {"scheme": SCHEME, "version": 1, "image_shape": [int(shape[0]), int(shape[1])],
            "threshold": threshold}


def _aad(nonce: bytes, config: dict) -> bytes:
    return json.dumps({"configuration": LABEL, "nonce": nonce.hex(), "config": config},
                      sort_keys=True, separators=(",", ":")).encode("utf-8")


def _cipher(secret_key: bytes, nonce: bytes, config: dict) -> AESGCMSIV:
    key = hkdf_sha256(validate_secret_key(secret_key), nonce, "QCRYPT aead", 32, context=config)
    return AESGCMSIV(key)


def _validate_config(config: dict, shape: tuple[int, ...]) -> None:
    if not isinstance(config, dict) or config.get("scheme") != SCHEME or config.get("version") != 1:
        raise ValueError("artifact is not a configuration S (AES-256-GCM-SIV) artifact")
    if list(shape) != list(config.get("image_shape") or []):
        raise ValueError("ciphertext dimensions do not match the authenticated configuration")


def encrypt(image: np.ndarray, secret_key: bytes, *, nonce: bytes | None = None,
            k: int | None = None, n: int | None = None) -> SecureArtifact:
    """Encrypt a 2-D uint8 image. A fresh random 16-byte nonce is used unless one is supplied."""
    image = np.asarray(image)
    if image.ndim != 2 or image.dtype != np.uint8:
        raise ValueError("image must be a 2-D uint8 array")
    nonce = normalize_nonce(secrets.token_bytes(16) if nonce is None else nonce)
    config = public_config(image.shape, k, n)
    sealed = _cipher(secret_key, nonce, config).encrypt(nonce[:12], image.tobytes(order="C"), _aad(nonce, config))
    body, tag = sealed[:-TAG_BYTES], sealed[-TAG_BYTES:]
    return SecureArtifact(np.frombuffer(body, np.uint8).reshape(image.shape).copy(), nonce, tag, config)


def decrypt(artifact: SecureArtifact, secret_key: bytes) -> np.ndarray:
    """Verify and decrypt. Raises ValueError for a wrong key or any modified byte or metadata."""
    ciphertext = np.asarray(artifact.ciphertext, dtype=np.uint8)
    _validate_config(artifact.config, ciphertext.shape)
    if not isinstance(artifact.tag, bytes) or len(artifact.tag) != TAG_BYTES:
        raise ValueError("configuration S artifact is missing its 16-byte authentication tag")
    nonce = normalize_nonce(artifact.nonce)
    try:
        plain = _cipher(secret_key, nonce, artifact.config).decrypt(
            nonce[:12], ciphertext.tobytes(order="C") + artifact.tag, _aad(nonce, artifact.config))
    except InvalidTag as exc:
        raise ValueError("authentication failed: wrong key, or the image or its metadata was modified") from exc
    return np.frombuffer(plain, np.uint8).reshape(ciphertext.shape).copy()


def split(artifact: SecureArtifact, secret_key: bytes) -> list[ImageShare]:
    """Split the ciphertext into the configured k-of-n GF(2^8) shares."""
    threshold = artifact.config.get("threshold")
    if not threshold:
        raise ValueError("this artifact was not configured for sharing")
    k, n = threshold["k"], threshold["n"]
    count = (1 if (k, n) == (2, 2) else k - 1) * artifact.ciphertext.size
    coefficients = derive_share_coefficients(secret_key, artifact.nonce, artifact.config, count)
    return generate_shares(artifact.ciphertext, k, n, coefficient_bytes=coefficients)


def combine(shares, nonce: bytes, tag: bytes, config: dict) -> SecureArtifact:
    """Rebuild the ciphertext artifact from at least k shares (decrypt() then authenticates it)."""
    threshold = config.get("threshold") if isinstance(config, dict) else None
    if not threshold:
        raise ValueError("artifact configuration has no threshold")
    k, n = threshold["k"], threshold["n"]
    if len(shares) < k:
        raise ValueError(f"{k} shares are required for reconstruction")
    ciphertext = reconstruct_from_shares(list(shares)[:k], k, n)
    return SecureArtifact(np.asarray(ciphertext, dtype=np.uint8), normalize_nonce(nonce), tag, config)
