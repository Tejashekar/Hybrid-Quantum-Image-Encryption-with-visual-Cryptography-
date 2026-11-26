from __future__ import annotations

import base64
import os
import uuid
import hashlib
import json
import secrets
import tempfile
import time

import cv2
import numpy as np
from PIL import Image, PngImagePlugin
from flask import (
    Flask,
    abort,
    g,
    jsonify,
    redirect,
    request,
    send_from_directory,
    session,
    url_for,
)
from werkzeug.utils import secure_filename

from src.metrics import (
    calculate_differential_metrics,
    calculate_image_quality_metrics,
    calculate_security_metrics,
    calculate_storage_metrics,
    correlation_analysis,
    entropy,
    npcr_uaci,
    psnr,
)
from src.pipeline import (
    EncryptedImage,
    ResearchMetadata,
    ResearchPipelineConfig,
    ResearchShareBundle,
    decrypt_image,
    encrypt_and_share,
    encrypt_image,
    reconstruct_and_decrypt,
    IntegratedPipelineConfig,
)
from src import aead_mode
from src.key_derivation import artifact_auth_tag, validate_secret_key
from src.chaotic_key import chaotic_key_for_shape
from src.diffusion import (
    derive_diffusion_material,
    dense_gf256_diffusion,
    inverse_dense_gf256_diffusion,
    normalize_nonce,
)
from src.quantum_encryption import (
    QuantumInspiredConfig,
    derive_z_rotation_parameters,
    generate_random_key,
    inverse_quantum_inspired_transform,
    quantum_inspired_transform,
    xor_diffusion,
)
from src.preprocessing import load_image, preprocess
from src.visual_cryptography import ImageShare, generate_shares, reconstruct_from_shares

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:3000")
INPUT_DIR = os.path.join(BASE_DIR, "input")
OUTPUT_DIR = os.path.join(BASE_DIR, "output")
ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "bmp", "tif", "tiff"}
MAX_UPLOAD_SIZE_MB = 25

app = Flask(__name__)
app.secret_key = os.environ.get("FLASK_SECRET_KEY") or secrets.token_hex(32)
app.config["DEBUG"] = os.environ.get("FLASK_DEBUG", "").strip().lower() in {"1", "true", "yes", "on"}
app.config["UPLOAD_FOLDER"] = INPUT_DIR
app.config["OUTPUT_FOLDER"] = OUTPUT_DIR
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_SIZE_MB * 1024 * 1024

# Privacy: every session file (the 128x128 working image, ciphertext, shares, recovered
# image) is deleted after this many seconds. Uploaded originals are never kept at all.
ARTIFACT_TTL_SECONDS = int(os.environ.get("QCRYPT_ARTIFACT_TTL_SECONDS", str(30 * 60)))
SWEEP_INTERVAL_SECONDS = 60
_last_sweep = 0.0

# Session cookie hardening. Set QCRYPT_SECURE_COOKIES=1 when serving over HTTPS.
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = os.environ.get("QCRYPT_SECURE_COOKIES", "").strip().lower() in {
    "1", "true", "yes", "on"}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def ensure_directories() -> None:
    os.makedirs(INPUT_DIR, exist_ok=True)
    os.makedirs(OUTPUT_DIR, exist_ok=True)


@app.errorhandler(413)
def request_too_large(_error):
    return jsonify({"error": f"Image is larger than the {MAX_UPLOAD_SIZE_MB} MB upload limit."}), 413


def clear_api_artifacts(state: dict | None = None, *, older_than_seconds: int | None = None) -> None:
    """Remove this session's transient API files, or expired API files at startup."""
    directories = {"input": INPUT_DIR, "output": OUTPUT_DIR}
    names = []
    if state is not None:
        names.append(("input", state.get("api_original_filename")))
        for key in ("api_processed_filename", "api_encrypted_filename", "api_phase_filename",
                    "api_reconstructed_filename", "api_decrypted_filename"):
            names.append(("output", state.get(key)))
        names.extend(("output", name) for name in state.get("api_share_filenames", []))
    else:
        cutoff = time.time() - int(older_than_seconds or 0)
        for directory_name, directory in directories.items():
            if not os.path.isdir(directory):
                continue
            for name in os.listdir(directory):
                if name.startswith("api-"):
                    path = os.path.join(directory, name)
                    if os.path.isfile(path) and os.path.getmtime(path) < cutoff:
                        names.append((directory_name, name))
    for directory_name, name in names:
        if not name or os.path.basename(name) != name or not name.startswith("api-"):
            continue
        path = os.path.join(directories[directory_name], name)
        if os.path.isfile(path):
            os.remove(path)


def allowed_file(filename: str) -> bool:
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


def unique_name(prefix: str, suffix: str = ".png") -> str:
    return f"{prefix}_{uuid.uuid4().hex}{suffix}"


def save_gray_image(image: np.ndarray, filename: str) -> None:
    cv2.imwrite(os.path.join(OUTPUT_DIR, filename), image)


def _artifact_pnginfo(kind: str, nonce: bytes, auth_tag: bytes, configuration: str,
                      public_config: dict | None) -> PngImagePlugin.PngInfo:
    """Public, HMAC-authenticated metadata that makes a PNG decryptable on its own."""
    info = PngImagePlugin.PngInfo()
    info.add_text("qcrypt_format_version", "5")
    info.add_text("qcrypt_artifact", kind)
    info.add_text("qcrypt_nonce", normalize_nonce(nonce).hex())
    info.add_text("qcrypt_auth_tag", bytes(auth_tag).hex())
    info.add_text("qcrypt_configuration", configuration)
    if public_config is not None:
        info.add_text("qcrypt_public_config", json.dumps(public_config, sort_keys=True, separators=(",", ":")))
    return info


def save_ciphertext_artifact(image: np.ndarray, filename: str, nonce: bytes,
                             auth_tag: bytes, configuration: str,
                             public_config: dict | None = None) -> None:
    """Write v5 ciphertext with public nonce/config and keyed integrity tag."""
    info = _artifact_pnginfo("ciphertext", nonce, auth_tag, configuration, public_config)
    Image.fromarray(np.asarray(image, dtype=np.uint8)).save(
        os.path.join(OUTPUT_DIR, filename), format="PNG", pnginfo=info
    )


def save_share_artifact(share: np.ndarray, filename: str, index: int, nonce: bytes,
                        auth_tag: bytes, public_config: dict, configuration: str = "E") -> None:
    """Write one threshold share (configuration E or S) with its index and public metadata."""
    info = _artifact_pnginfo("share", nonce, auth_tag, configuration, public_config)
    info.add_text("qcrypt_share_index", str(int(index)))
    Image.fromarray(np.asarray(share, dtype=np.uint8)).save(
        os.path.join(OUTPUT_DIR, filename), format="PNG", pnginfo=info
    )


def load_ciphertext_nonce(filename: str) -> bytes | None:
    """Read version-5 public metadata; reject old artifacts explicitly."""
    path = os.path.join(OUTPUT_DIR, filename)
    with Image.open(path) as artifact:
        nonce_hex = artifact.info.get("qcrypt_nonce")
        version = artifact.info.get("qcrypt_format_version")
    if version != "5":
        raise ValueError("unsupported ciphertext artifact format; version 5 is required and legacy formats are not implicitly decrypted")
    if nonce_hex is None:
        raise ValueError("ciphertext artifact is missing its public nonce")
    try:
        nonce = bytes.fromhex(nonce_hex)
    except (TypeError, ValueError) as exc:
        raise ValueError("ciphertext artifact contains an invalid nonce") from exc
    return normalize_nonce(nonce)


def load_ciphertext_auth_metadata(filename: str) -> tuple[bytes, bytes, str]:
    path = os.path.join(OUTPUT_DIR, filename)
    with Image.open(path) as artifact:
        if artifact.info.get("qcrypt_format_version") != "5":
            raise ValueError("unsupported ciphertext artifact format; version 5 is required")
        nonce_hex = artifact.info.get("qcrypt_nonce")
        tag_hex = artifact.info.get("qcrypt_auth_tag")
        configuration = artifact.info.get("qcrypt_configuration")
    nonce = normalize_nonce(bytes.fromhex(nonce_hex)) if isinstance(nonce_hex, str) else None
    if nonce is None:
        raise ValueError("ciphertext artifact is missing its nonce")
    try:
        tag = bytes.fromhex(tag_hex) if isinstance(tag_hex, str) else b""
    except ValueError as exc:
        raise ValueError("ciphertext artifact contains invalid authentication metadata") from exc
    if configuration not in {"A", "B", "C", "D", "E", "S"} or len(tag) != _tag_length(configuration):
        raise ValueError("ciphertext artifact contains invalid authentication metadata")
    return nonce, tag, configuration


def _tag_length(configuration: str) -> int:
    """S carries a 16-byte AES-GCM-SIV tag; A-E carry a 32-byte HMAC-SHA-256 tag."""
    return aead_mode.TAG_BYTES if configuration == aead_mode.LABEL else 32


def load_gray_from_output(filename: str | None) -> np.ndarray | None:
    if not filename:
        return None
    path = os.path.join(OUTPUT_DIR, filename)
    if not os.path.exists(path):
        return None
    return cv2.imread(path, cv2.IMREAD_GRAYSCALE)


# ---------------------------------------------------------------------------
# Routes. The Next.js frontend is the only UI. The old Jinja form routes
# (/upload, /encrypt, /reconstruct, /metrics) were removed because they kept
# uploads and a key file on disk.
# ---------------------------------------------------------------------------

@app.route("/")
def home():
    return redirect(FRONTEND_URL)


def _session_files_present() -> bool:
    """False when this session refers to a working image that has already expired."""
    name = session.get("api_processed_filename")
    return not name or os.path.isfile(os.path.join(OUTPUT_DIR, name))


@app.before_request
def enforce_retention():
    """Sweep expired files (at most once a minute) and drop sessions whose files are gone."""
    global _last_sweep
    now = time.time()
    if now - _last_sweep >= SWEEP_INTERVAL_SECONDS:
        _last_sweep = now
        clear_api_artifacts(older_than_seconds=ARTIFACT_TTL_SECONDS)
    if request.path.startswith("/api/") and not _session_files_present():
        clear_api_artifacts(dict(session))
        session.clear()
        g.session_expired = True


@app.after_request
def privacy_headers(response):
    if request.path.startswith(("/api/", "/output/")):
        # Images and state are private to this session: never cache them anywhere.
        response.headers["Cache-Control"] = "no-store"
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("X-Frame-Options", "DENY")
    if request.is_secure:
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response


def _upload_first_error():
    if g.get("session_expired"):
        return jsonify({"error": f"Your files were deleted after {ARTIFACT_TTL_SECONDS // 60} minutes, "
                                 "as the retention policy requires. Upload the image again."}), 400
    return jsonify({"error": "Upload an image first."}), 400


# ---------------------------------------------------------------------------
# Research JSON API used by the Next.js laboratory
# ---------------------------------------------------------------------------

def _api_url(kind: str, filename: str | None):
    if not filename:
        return None
    # Only session outputs are served; uploaded originals are never stored (see api_upload).
    if kind != "output":
        raise ValueError(f"unsupported artifact location {kind!r}")
    return url_for("serve_output_file", filename=filename)


def _api_json_safe(value):
    if isinstance(value, dict):
        return {key: _api_json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_api_json_safe(item) for item in value]
    if isinstance(value, (float, np.floating)) and not np.isfinite(value):
        return "inf" if value > 0 else ("-inf" if value < 0 else None)
    if isinstance(value, np.integer):
        return int(value)
    return value


def _api_state():
    config = session.get("api_config")
    processed_url = _api_url("output", session.get("api_processed_filename"))
    # The uploaded original is never stored, so the 128x128 working image stands in for it.
    original_url = processed_url
    encrypted_url = _api_url("output", session.get("api_encrypted_filename"))
    reconstructed_url = _api_url("output", session.get("api_reconstructed_filename"))
    decrypted_url = _api_url("output", session.get("api_decrypted_filename"))
    return {
        "stage": session.get("api_stage", "idle"),
        "label": session.get("api_label"),
        "config": config,
        "image": {
            "original": original_url,
            "processed": processed_url,
            "original_filename": session.get("api_display_name"),
            "processed_shape": session.get("api_shape"),
            "original_dimensions": session.get("api_original_dimensions"),
            "dtype": "uint8" if session.get("api_processed_filename") else None,
        },
        "encrypted": encrypted_url,
        "reconstructed": reconstructed_url,
        "decrypted": decrypted_url,
        "original": original_url, "processed": processed_url, "encrypted_legacy": encrypted_url,
        "share1": None, "share2": None, "reconstructed_legacy": reconstructed_url, "decrypted_legacy": decrypted_url,
        "shares": [
            {"index": index, "url": _api_url("output", filename), "selected": False}
            for index, filename in enumerate(session.get("api_share_filenames", []), start=1)
        ],
        "metrics": _api_json_safe(session.get("api_metrics")),
        "threshold_verified": session.get("api_threshold_verified"),
        "retention_seconds": ARTIFACT_TTL_SECONDS,
    }


def _api_config(label: str, k: int = 2, n: int = 2):
    if label not in {"A", "B", "C", "D", "E"}:
        raise ValueError("unsupported configuration")
    if label == "E" and (k, n) not in {(2, 2), (2, 3), (3, 5), (3, 6)}:
        raise ValueError("unsupported threshold configuration")
    shape = (128, 128)
    seed_material = hashlib.sha256(f"q-crypt:{label}:{k}:{n}".encode()).digest()
    chaotic_seed = int.from_bytes(seed_material[:4], "big")
    sharing_seed = int.from_bytes(seed_material[4:8], "big")
    return ResearchPipelineConfig(
        image_shape=shape, x0=0.37, r=3.91, transient=1000,
        chaotic_seed=chaotic_seed, arnold_iterations=3,
        quantum=QuantumInspiredConfig(2, 6, 3),
        threshold_k=k, threshold_n=n, sharing_seed=sharing_seed,
    )


def _api_public_config(config):
    return config.to_dict()


def _api_direct_encrypt_artifact(image, label, config, secret_key: bytes, *, nonce: bytes | None = None):
    integrated = config.encryption_config() if isinstance(config, ResearchPipelineConfig) else config
    return encrypt_image(image, integrated, secret_key, nonce=nonce, configuration=label,
                         public_config=_api_public_config(config))


def _api_direct_encrypt(image, label, config, secret_key: bytes, *, nonce: bytes | None = None):
    return _api_direct_encrypt_artifact(image, label, config, secret_key, nonce=nonce).ciphertext


def _api_direct_decrypt(ciphertext, label, config, secret_key: bytes, *, nonce: bytes,
                        auth_tag: bytes):
    integrated = config.encryption_config() if isinstance(config, ResearchPipelineConfig) else config
    artifact = EncryptedImage(ciphertext, _api_public_config(config), nonce, auth_tag, label)
    return decrypt_image(artifact, integrated, secret_key)


def _api_secret_key(body):
    encoded = body.get("secret_key_hex") if isinstance(body, dict) else None
    if not isinstance(encoded, str) or len(encoded) != 64:
        raise ValueError("secret_key_hex is required as exactly 64 hexadecimal characters (32 bytes)")
    try:
        key = bytes.fromhex(encoded)
    except ValueError as exc:
        raise ValueError("secret_key_hex must contain only hexadecimal characters") from exc
    return validate_secret_key(key)


def _api_metrics(original, ciphertext, recovered=None, differential=None):
    security = calculate_security_metrics(original, ciphertext)
    result = {
        "entropy": security["entropy"],
        "correlation_horizontal": security["correlation_horizontal"],
        "correlation_vertical": security["correlation_vertical"],
        "correlation_diagonal": security["correlation_diagonal"],
    }
    if differential is not None:
        result.update(calculate_differential_metrics(ciphertext, differential))
    if recovered is not None:
        result.update(calculate_image_quality_metrics(original, recovered))
    return result


@app.get("/api/state")
def api_state():
    return jsonify(_api_state())


@app.post("/api/upload")
def api_upload():
    file = request.files.get("file")
    if file is None or not file.filename or not allowed_file(file.filename):
        return jsonify({"error": "Unable to decode image. Upload a PNG, JPG, BMP, or TIFF file."}), 400
    ensure_directories()
    # Privacy: the original upload is decoded from a temporary file that is deleted before
    # this request returns. Only the 128x128 grayscale working image is kept, and it expires.
    suffix = os.path.splitext(secure_filename(file.filename))[1] or ".png"
    handle, temp_path = tempfile.mkstemp(prefix="qcrypt-upload-", suffix=suffix)
    try:
        with os.fdopen(handle, "wb") as temp:
            file.save(temp)
        image = load_image(temp_path)
    finally:
        if os.path.isfile(temp_path):
            os.remove(temp_path)
    if image is None:
        return jsonify({"error": "Unable to decode image."}), 400
    try:
        processed = preprocess(image, size=(128, 128)).astype(np.uint8, copy=False)
    except Exception as exc:
        return jsonify({"error": f"Image preprocessing failed: {exc}"}), 400
    processed_filename = unique_name("api-processed")
    save_gray_image(processed, processed_filename)
    clear_api_artifacts(dict(session))
    session.clear()
    session.update({
        "api_processed_filename": processed_filename,
        "api_display_name": secure_filename(file.filename)[:80] or "image",
        "api_original_dimensions": [int(image.shape[1]), int(image.shape[0])],
        "api_shape": [128, 128], "api_stage": "processed",
    })
    return jsonify({"message": "Image processed.", "state": _api_state()})


@app.post("/api/clear")
def api_clear():
    """Delete every file this session created, immediately."""
    clear_api_artifacts(dict(session))
    session.clear()
    return jsonify({"message": "All files for this session were deleted.", "state": _api_state()})


@app.post("/api/encrypt")
def api_encrypt():
    if not session.get("api_processed_filename"):
        return _upload_first_error()
    body = request.get_json(silent=True) or {}
    label = str(body.get("configuration", "D")).upper()
    try:
        secret_key = _api_secret_key(body)
        k, n = int(body.get("k", 2)), int(body.get("n", 2))
        config = None if label == aead_mode.LABEL else _api_config(label, k, n)
        original = load_gray_from_output(session["api_processed_filename"])
        if original is None:
            raise ValueError("processed image is missing")
        nonce_hex = body.get("nonce_hex")
        if nonce_hex is not None:
            if not isinstance(nonce_hex, str):
                raise ValueError("nonce_hex must be a 32-character hexadecimal string")
            try:
                nonce = normalize_nonce(bytes.fromhex(nonce_hex))
            except ValueError as exc:
                raise ValueError("nonce_hex must encode exactly 16 bytes") from exc
        else:
            nonce = None
        old_artifacts = {
            "api_encrypted_filename": session.get("api_encrypted_filename"),
            # Clean phase sidecars created by the previous artifact format.
            "api_phase_filename": session.get("api_phase_filename"),
            "api_reconstructed_filename": session.get("api_reconstructed_filename"),
            "api_decrypted_filename": session.get("api_decrypted_filename"),
            "api_share_filenames": list(session.get("api_share_filenames", [])),
        }
        old_encrypted_filename = old_artifacts["api_encrypted_filename"]
        if label == aead_mode.LABEL:
            return _api_encrypt_secure(original, secret_key, nonce, bool(body.get("share")), k, n, old_artifacts)
        if label == "E":
            pipeline_started = time.perf_counter_ns()
            bundle = encrypt_and_share(original, config, secret_key, nonce=nonce)
            pipeline_ms = (time.perf_counter_ns() - pipeline_started) / 1_000_000
            shares = bundle.shares
            config_dict = bundle.metadata.config
            nonce = bundle.metadata.nonce
            auth_tag = bundle.metadata.auth_tag
            reconstruction_started = time.perf_counter_ns()
            ciphertext = reconstruct_from_shares(shares[:k], k, n)
            reconstruction_ms = (time.perf_counter_ns() - reconstruction_started) / 1_000_000
            encryption_ms = None
            share_ms = None
            share_files = []
            for position, share in enumerate(shares, start=1):
                name = unique_name(f"api-share-{position}")
                save_share_artifact(share, name, getattr(share, "index", position) or position,
                                    nonce, auth_tag, config_dict)
                share_files.append(name)
            threshold_verified = True
        else:
            encryption_started = time.perf_counter_ns()
            encrypted_artifact = _api_direct_encrypt_artifact(original, label, config, secret_key, nonce=nonce)
            ciphertext = encrypted_artifact.ciphertext
            nonce = encrypted_artifact.nonce
            auth_tag = encrypted_artifact.auth_tag
            encryption_ms = (time.perf_counter_ns() - encryption_started) / 1_000_000
            share_ms = reconstruction_ms = None
            config_dict = config.to_dict()
            share_files = []
            threshold_verified = None
        encrypted_filename = unique_name("api-encrypted")
        save_ciphertext_artifact(ciphertext, encrypted_filename, nonce, auth_tag, label, config_dict)
        differential = None
        if label != "A":
            changed = original.copy(); changed[0, 0] ^= np.uint8(1)
            differential = _api_direct_encrypt(changed, label, config, secret_key, nonce=nonce)
        metrics = _api_metrics(original, ciphertext, differential=differential)
        if differential is not None:
            # Audit C2: this one-bit plaintext comparison reuses the SAME nonce. It is a
            # structural diagnostic of the fixed-(key, nonce) affine map, not a security measure;
            # the differential ciphertext is never stored or returned.
            metrics["differential_nonce_policy"] = "same-nonce diagnostic (not a security measure)"
        metrics["encryption_time_ms"] = encryption_ms
        if label == "E":
            metrics.update(calculate_storage_metrics(original, ciphertext, shares))
            metrics["bytes_per_share"] = metrics["total_share_bytes"] / metrics["number_of_shares"]
            metrics["share_generation_time_ms"] = share_ms
            metrics["threshold_pipeline_time_ms"] = pipeline_ms
            metrics["reconstruction_time_ms"] = None
        clear_api_artifacts(old_artifacts)
        # Retire the old session-only phase sidecar reference after cleanup.
        session.pop("api_phase_filename", None)
        session.update({
            "api_label": label, "api_config": config_dict,
            "api_nonce": nonce.hex() if nonce is not None else None,
            "api_encrypted_filename": encrypted_filename,
            "api_share_filenames": share_files,
            "api_threshold_verified": threshold_verified,
            "api_metrics": metrics, "api_stage": "encrypted",
            "api_reconstructed_filename": None, "api_decrypted_filename": None,
        })
        return jsonify({"message": "Research encryption completed.", "state": _api_state()})
    except Exception as exc:
        return jsonify({"error": f"Encryption failed: {exc}"}), 400


def _api_encrypt_secure(original, secret_key, nonce, share, k, n, old_artifacts):
    """Configuration S: AES-256-GCM-SIV, optionally split into k-of-n shares."""
    started = time.perf_counter_ns()
    artifact = aead_mode.encrypt(original, secret_key, nonce=nonce,
                                 k=k if share else None, n=n if share else None)
    encryption_ms = (time.perf_counter_ns() - started) / 1_000_000
    shares, share_files, share_ms, verified = [], [], None, None
    if share:
        started = time.perf_counter_ns()
        shares = aead_mode.split(artifact, secret_key)
        share_ms = (time.perf_counter_ns() - started) / 1_000_000
        rebuilt = aead_mode.combine(shares[:k], artifact.nonce, artifact.tag, artifact.config)
        verified = bool(np.array_equal(rebuilt.ciphertext, artifact.ciphertext))
        for position, piece in enumerate(shares, start=1):
            name = unique_name(f"api-share-{position}")
            save_share_artifact(piece, name, getattr(piece, "index", position) or position,
                                artifact.nonce, artifact.tag, artifact.config, configuration=aead_mode.LABEL)
            share_files.append(name)
    encrypted_filename = unique_name("api-encrypted")
    save_ciphertext_artifact(artifact.ciphertext, encrypted_filename, artifact.nonce, artifact.tag,
                             aead_mode.LABEL, artifact.config)
    # Same structural diagnostic as B-E: one flipped plaintext bit under the SAME nonce.
    changed = original.copy(); changed[0, 0] ^= np.uint8(1)
    differential = aead_mode.encrypt(changed, secret_key, nonce=artifact.nonce,
                                     k=k if share else None, n=n if share else None).ciphertext
    metrics = _api_metrics(original, artifact.ciphertext, differential=differential)
    metrics["differential_nonce_policy"] = "same-nonce diagnostic (not a security measure)"
    metrics["encryption_time_ms"] = encryption_ms
    if share:
        metrics.update(calculate_storage_metrics(original, artifact.ciphertext, shares))
        metrics["bytes_per_share"] = metrics["total_share_bytes"] / metrics["number_of_shares"]
        metrics["share_generation_time_ms"] = share_ms
        metrics["threshold_pipeline_time_ms"] = encryption_ms + share_ms
        metrics["reconstruction_time_ms"] = None
    clear_api_artifacts(old_artifacts)
    session.pop("api_phase_filename", None)
    session.update({
        "api_label": aead_mode.LABEL, "api_config": artifact.config,
        "api_nonce": artifact.nonce.hex(),
        "api_encrypted_filename": encrypted_filename,
        "api_share_filenames": share_files,
        "api_threshold_verified": verified,
        "api_metrics": metrics, "api_stage": "encrypted",
        "api_reconstructed_filename": None, "api_decrypted_filename": None,
    })
    return jsonify({"message": "Encrypted with AES-256-GCM-SIV.", "state": _api_state()})


def _selected_share_paths(body, config_data):
    """Validate requested share indices against this session; returns (indices, k, n)."""
    indices = [int(value) for value in body.get("indices", [])]
    k, n = config_data["threshold"]["k"], config_data["threshold"]["n"]
    if len(indices) < k:
        raise ValueError(f"{k} shares are required for reconstruction.")
    all_files = session.get("api_share_filenames", [])
    if len(set(indices)) != len(indices) or any(index < 1 or index > len(all_files) for index in indices):
        raise ValueError("Select distinct shares from this encrypted image.")
    return indices, k, n


@app.post("/api/reconstruct")
def api_reconstruct():
    if g.get("session_expired"):
        return _upload_first_error()
    if session.get("api_label") not in {"A", "B", "C", "D", "E", "S"}:
        return jsonify({"error": "Run encryption before reconstruction."}), 400
    try:
        body = request.get_json(silent=True) or {}
        label = session["api_label"]
        artifact_filename = session["api_encrypted_filename"]
        # Audit C3: the secret key is required on every request and never cached server-side.
        secret_key = _api_secret_key(body)
        config_data = session["api_config"]
        nonce, auth_tag, artifact_configuration = load_ciphertext_auth_metadata(artifact_filename)
        if artifact_configuration != label:
            raise ValueError("ciphertext artifact configuration does not match the active session")
        session_nonce_hex = session.get("api_nonce")
        if session_nonce_hex is not None and nonce != normalize_nonce(bytes.fromhex(session_nonce_hex)):
            raise ValueError("ciphertext nonce does not match the active session")
        original = load_gray_from_output(session["api_processed_filename"])
        ciphertext = load_gray_from_output(session["api_encrypted_filename"])
        if original is None or ciphertext is None:
            raise ValueError("encrypted state is missing")
        if label == aead_mode.LABEL:
            reconstruction_ms = None
            started = time.perf_counter_ns()
            if config_data.get("threshold"):
                try:
                    indices, k, n = _selected_share_paths(body, config_data)
                except ValueError as exc:
                    return jsonify({"error": str(exc)}), 400
                all_files = session.get("api_share_filenames", [])
                shares = [ImageShare(cv2.imread(os.path.join(OUTPUT_DIR, all_files[index - 1]), cv2.IMREAD_GRAYSCALE), index)
                          for index in indices]
                rebuilt = aead_mode.combine(shares, nonce, auth_tag, config_data)
                recovered = aead_mode.decrypt(rebuilt, secret_key)
                reconstruction_decryption_ms = (time.perf_counter_ns() - started) / 1_000_000
                decryption_ms = None
                reconstructed = rebuilt.ciphertext
                verified = bool(np.array_equal(reconstructed, ciphertext))
            else:
                recovered = aead_mode.decrypt(
                    aead_mode.SecureArtifact(ciphertext, nonce, auth_tag, config_data), secret_key)
                decryption_ms = (time.perf_counter_ns() - started) / 1_000_000
                reconstruction_decryption_ms = None
                reconstructed, verified = ciphertext.copy(), True
        elif label == "E":
            indices = [int(value) for value in body.get("indices", [])]
            k, n = config_data["threshold"]["k"], config_data["threshold"]["n"]
            if len(indices) < k:
                return jsonify({"error": f"{k} shares are required for reconstruction."}), 400
            all_files = session.get("api_share_filenames", [])
            if len(set(indices)) != len(indices) or any(index < 1 or index > len(all_files) for index in indices):
                return jsonify({"error": "Select distinct shares from this encrypted image."}), 400
            shares = [ImageShare(cv2.imread(os.path.join(OUTPUT_DIR, all_files[index - 1]), cv2.IMREAD_GRAYSCALE), index) for index in indices]
            cfg = ResearchPipelineConfig.from_dict(config_data)
            reconstruction_started = time.perf_counter_ns()
            metadata = ResearchMetadata(config=config_data, nonce=nonce, auth_tag=auth_tag)
            recovered = reconstruct_and_decrypt(shares, cfg, secret_key, metadata)
            reconstruction_decryption_ms = (time.perf_counter_ns() - reconstruction_started) / 1_000_000
            reconstructed = reconstruct_from_shares(shares, k, n)
            reconstruction_ms = None
            decryption_ms = None
            verified = bool(np.array_equal(reconstructed, ciphertext))
        else:
            cfg = ResearchPipelineConfig.from_dict({**config_data, "threshold": config_data.get("threshold", {"k": 2, "n": 2}), "sharing_seed": None})
            reconstruction_ms = None
            decrypt_started = time.perf_counter_ns()
            recovered = _api_direct_decrypt(ciphertext, label, cfg, secret_key,
                                            nonce=nonce, auth_tag=auth_tag)
            decryption_ms = (time.perf_counter_ns() - decrypt_started) / 1_000_000
            reconstructed, verified = ciphertext, True
        if label not in {"E", aead_mode.LABEL}:
            reconstructed = ciphertext.copy()
            reconstruction_ms = None
            reconstruction_decryption_ms = None
        reconstructed_filename = unique_name("api-reconstructed")
        decrypted_filename = unique_name("api-decrypted")
        save_gray_image(reconstructed, reconstructed_filename)
        save_gray_image(recovered, decrypted_filename)
        clear_api_artifacts({
            "api_reconstructed_filename": session.get("api_reconstructed_filename"),
            "api_decrypted_filename": session.get("api_decrypted_filename"),
        })
        session.update({
            "api_reconstructed_filename": reconstructed_filename,
            "api_decrypted_filename": decrypted_filename,
            "api_threshold_verified": verified,
            "api_stage": "reconstructed",
            "api_metrics": {
                **(session.get("api_metrics") or {}),
                **calculate_image_quality_metrics(original, recovered),
                "reconstruction_time_ms": reconstruction_ms,
                "decryption_time_ms": decryption_ms,
                "reconstruction_decryption_time_ms": reconstruction_decryption_ms,
            },
        })
        return jsonify({"message": "Reconstruction and decryption completed.", "state": _api_state()})
    except Exception as exc:
        return jsonify({"error": f"Reconstruction failed: {exc}"}), 400


# ---------------------------------------------------------------------------
# Stateless decryption of uploaded artifacts (Decrypt tab)
# ---------------------------------------------------------------------------

MAX_DECRYPT_FILES = 16
MAX_ARTIFACT_SIDE = 4096


def _read_uploaded_artifact(upload) -> dict:
    """Decode one uploaded Q-CRYPT PNG and its public v5 metadata (nothing is written to disk)."""
    name = upload.filename or "file"
    try:
        with Image.open(upload.stream) as artifact:
            if artifact.format != "PNG":
                raise ValueError(f"{name}: only PNG artifacts downloaded from Q-CRYPT carry decryption metadata")
            if max(artifact.size) > MAX_ARTIFACT_SIDE:
                raise ValueError(f"{name}: image is too large to be a Q-CRYPT artifact")
            info = dict(artifact.info)
            # Grayscale artifacts re-saved as RGB keep identical channels, so "L" conversion is exact.
            pixels = np.asarray(artifact.convert("L") if artifact.mode != "L" else artifact, dtype=np.uint8).copy()
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"{name}: could not be read as an image") from exc

    if info.get("qcrypt_format_version") != "5":
        raise ValueError(f"{name}: no Q-CRYPT v5 metadata found. Upload the original PNG downloaded from the app, "
                         "not a screenshot or re-encoded copy")
    configuration = info.get("qcrypt_configuration")
    if configuration not in {"A", "B", "C", "D", "E", "S"}:
        raise ValueError(f"{name}: unknown configuration in metadata")
    try:
        nonce = normalize_nonce(bytes.fromhex(info.get("qcrypt_nonce", "")))
        tag = bytes.fromhex(info.get("qcrypt_auth_tag", ""))
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{name}: invalid nonce or authentication tag in metadata") from exc
    if len(tag) != _tag_length(configuration):
        raise ValueError(f"{name}: invalid authentication tag in metadata")
    public_config = None
    if info.get("qcrypt_public_config"):
        try:
            public_config = json.loads(info["qcrypt_public_config"])
        except json.JSONDecodeError as exc:
            raise ValueError(f"{name}: invalid configuration metadata") from exc
        if not isinstance(public_config, dict):
            raise ValueError(f"{name}: invalid configuration metadata")
    share_index = None
    if info.get("qcrypt_artifact") == "share" or "qcrypt_share_index" in info:
        try:
            share_index = int(info["qcrypt_share_index"])
        except (KeyError, ValueError) as exc:
            raise ValueError(f"{name}: share is missing its index") from exc
        if not 1 <= share_index <= 255:
            raise ValueError(f"{name}: invalid share index")
    return {
        "name": name, "pixels": pixels, "configuration": configuration, "nonce": nonce,
        "tag": tag, "public_config": public_config, "share_index": share_index,
    }


def _research_config_from_public(public_config: dict) -> ResearchPipelineConfig:
    try:
        return ResearchPipelineConfig.from_dict(public_config)
    except (KeyError, TypeError, ValueError) as exc:
        raise ValueError("artifact configuration metadata is incomplete or invalid") from exc


def _decrypt_ciphertext_artifact(item: dict, secret_key: bytes):
    """Decrypt one ciphertext PNG; returns (recovered, config)."""
    label = item["configuration"]
    if label == aead_mode.LABEL:
        if item["public_config"] is None:
            raise ValueError("configuration S artifact is missing its configuration metadata")
        artifact = aead_mode.SecureArtifact(item["pixels"], item["nonce"], item["tag"], item["public_config"])
        return aead_mode.decrypt(artifact, secret_key), None
    if item["public_config"] is not None:
        candidates = [_research_config_from_public(item["public_config"])]
    else:
        # Artifacts written before the config was embedded: the API's configs are a
        # deterministic function of (label, k, n), so try each; the HMAC tag picks the right one.
        presets = [(2, 3), (2, 2), (3, 5), (3, 6)] if label == "E" else [(2, 2)]
        candidates = [_api_config(label, k, n) for k, n in presets]
    last_error = None
    for config in candidates:
        artifact = EncryptedImage(item["pixels"], config.to_dict(), item["nonce"], item["tag"], label)
        try:
            return decrypt_image(artifact, config.encryption_config(), secret_key), config
        except ValueError as exc:
            last_error = exc
    raise last_error or ValueError("decryption failed")


def _decrypt_share_artifacts(items: list[dict], secret_key: bytes):
    """Reconstruct and decrypt from configuration-E share PNGs; returns (recovered, config, indices)."""
    first = items[0]
    if any(item["share_index"] is None for item in items):
        raise ValueError("upload either one ciphertext image or only share images, not a mix")
    for item in items[1:]:
        if (item["nonce"], item["tag"], item["public_config"]) != (first["nonce"], first["tag"], first["public_config"]):
            raise ValueError(f"{item['name']} belongs to a different encryption than {first['name']}")
    if first["public_config"] is None:
        raise ValueError("share metadata is missing its configuration")
    if any(item["configuration"] != first["configuration"] for item in items):
        raise ValueError("these shares come from different configurations")
    indices = [item["share_index"] for item in items]
    if len(set(indices)) != len(indices):
        raise ValueError("the same share was uploaded twice; select distinct shares")
    if first["configuration"] == aead_mode.LABEL:
        threshold = first["public_config"].get("threshold") or {}
        k, n = threshold.get("k"), threshold.get("n")
        if not k:
            raise ValueError("share metadata is missing its threshold")
        if len(items) < k:
            raise ValueError(f"this encryption uses a {k}-of-{n} threshold: "
                             f"upload at least {k} distinct shares (got {len(items)})")
        used = sorted(items, key=lambda item: item["share_index"])[:k]
        shares = [ImageShare(item["pixels"], item["share_index"]) for item in used]
        rebuilt = aead_mode.combine(shares, first["nonce"], first["tag"], first["public_config"])
        return aead_mode.decrypt(rebuilt, secret_key), None, [item["share_index"] for item in used]
    config = _research_config_from_public(first["public_config"])
    k = config.threshold_k
    if len(items) < k:
        raise ValueError(f"this encryption uses a {k}-of-{config.threshold_n} threshold: "
                         f"upload at least {k} distinct shares (got {len(items)})")
    used = sorted(items, key=lambda item: item["share_index"])[:k]
    shares = [ImageShare(item["pixels"], item["share_index"]) for item in used]
    metadata = ResearchMetadata(config=config.to_dict(), nonce=first["nonce"], auth_tag=first["tag"])
    recovered = reconstruct_and_decrypt(shares, config, secret_key, metadata)
    return recovered, config, [item["share_index"] for item in used]


@app.post("/api/decrypt")
def api_decrypt():
    """Decrypt uploaded artifacts without touching the session or the disk."""
    try:
        uploads = [upload for upload in request.files.getlist("files") if upload and upload.filename]
        if not uploads:
            raise ValueError("upload a ciphertext PNG or the share PNGs to decrypt")
        if len(uploads) > MAX_DECRYPT_FILES:
            raise ValueError(f"upload at most {MAX_DECRYPT_FILES} files")
        secret_key = _api_secret_key(request.form)
        items = [_read_uploaded_artifact(upload) for upload in uploads]
        started = time.perf_counter_ns()
        if any(item["share_index"] is not None for item in items):
            recovered, config, used = _decrypt_share_artifacts(items, secret_key)
            kind = "shares"
        else:
            if len(items) != 1:
                raise ValueError("upload a single ciphertext image (several files are only valid for shares)")
            recovered, config = _decrypt_ciphertext_artifact(items[0], secret_key)
            used, kind = [], "ciphertext"
        elapsed_ms = (time.perf_counter_ns() - started) / 1_000_000
        ok, encoded = cv2.imencode(".png", np.asarray(recovered, dtype=np.uint8))
        if not ok:
            raise ValueError("could not encode the recovered image")
        label = items[0]["configuration"]
        if label == aead_mode.LABEL:
            threshold = (items[0]["public_config"] or {}).get("threshold") if kind == "shares" else None
        else:
            threshold = {"k": config.threshold_k, "n": config.threshold_n} if label == "E" else None
        return jsonify({
            "message": "Authenticated and decrypted.",
            "recovered": "data:image/png;base64," + base64.b64encode(encoded.tobytes()).decode("ascii"),
            "artifact": kind,
            "configuration": label,
            "threshold": threshold,
            "shares_used": used,
            "files_received": len(items),
            "shape": [int(recovered.shape[1]), int(recovered.shape[0])],
            "nonce": items[0]["nonce"].hex(),
            "decryption_time_ms": elapsed_ms,
        })
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception:
        app.logger.exception("decrypt failed")
        return jsonify({"error": "Decryption failed unexpectedly."}), 500


@app.get("/api/experiment-results")
def api_experiment_results():
    path = os.path.join(BASE_DIR, "experiments", "results", "real-128", "results.json")
    if not os.path.exists(path):
        return jsonify({"rows": [], "count": 0})
    with open(path, encoding="utf-8") as handle:
        rows = json.load(handle)
    return jsonify({"rows": rows, "count": len(rows)})


# ---------------------------------------------------------------------------
# Static file serving
# ---------------------------------------------------------------------------

def _session_artifact_names() -> set[str]:
    """Filenames created for the current browser session (audit C4)."""
    names = {session.get(key) for key in (
        "api_processed_filename", "api_encrypted_filename",
        "api_reconstructed_filename", "api_decrypted_filename",
    )}
    names.update(session.get("api_share_filenames", []) or [])
    return {name for name in names if isinstance(name, str) and name}


@app.route("/output/<path:filename>")
def serve_output_file(filename: str):
    if filename not in _session_artifact_names():
        abort(404)
    return send_from_directory(OUTPUT_DIR, filename)


ensure_directories()
# Also purges originals stored by earlier versions (api-original_* in input/).
clear_api_artifacts(older_than_seconds=ARTIFACT_TTL_SECONDS)

if __name__ == "__main__":
    app.run(debug=app.config["DEBUG"])
