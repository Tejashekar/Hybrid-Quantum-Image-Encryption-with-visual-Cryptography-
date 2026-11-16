"""Regression tests for the 2026-11-16 audit fixes (C1-C4)."""
from __future__ import annotations

import dataclasses

import cv2
import numpy as np
import pytest

from src.pipeline import IntegratedPipelineConfig, decrypt_image, encrypt_image
from src.quantum_encryption import QuantumInspiredConfig

KEY = bytes(range(32))
NONCE = bytes(16)


def _config(**changes):
    base = IntegratedPipelineConfig(image_shape=(16, 16), x0=0.37, r=3.91, chaotic_seed=7,
                                    arnold_iterations=3, quantum=QuantumInspiredConfig(2, 6, 3))
    return dataclasses.replace(base, **changes)


def _image():
    return np.random.default_rng(3).integers(0, 256, (16, 16), dtype=np.uint8)


@pytest.mark.parametrize("label", ["A", "B", "C", "D"])
def test_matching_config_still_round_trips(label):
    artifact = encrypt_image(_image(), _config(), KEY, nonce=NONCE, configuration=label)
    assert np.array_equal(decrypt_image(artifact, _config(), KEY), _image())


@pytest.mark.parametrize("change", [
    {"arnold_iterations": 4}, {"r": 3.92}, {"x0": 0.38}, {"transient": 999},
    {"chaotic_seed": 8}, {"quantum": QuantumInspiredConfig(2, 5, 3)},
])
def test_c1_config_mismatch_is_rejected_instead_of_silent_wrong_plaintext(change):
    artifact = encrypt_image(_image(), _config(), KEY, nonce=NONCE, configuration="D")
    with pytest.raises(ValueError, match="does not match authenticated artifact metadata"):
        decrypt_image(artifact, _config(**change), KEY)


def test_c1_missing_inversion_field_is_rejected():
    metadata = _config().to_dict()
    del metadata["arnold_iterations"]
    artifact = encrypt_image(_image(), _config(), KEY, nonce=NONCE, configuration="D",
                             public_config=metadata)
    with pytest.raises(ValueError, match="arnold_iterations"):
        decrypt_image(artifact, _config(), KEY)


@pytest.fixture
def client():
    import app as flask_app
    flask_app.app.config["TESTING"] = True
    with flask_app.app.test_client() as test_client:
        yield test_client


def _upload(client):
    ok, encoded = cv2.imencode(".png", np.random.default_rng(1).integers(0, 256, (40, 40), dtype=np.uint8))
    assert ok
    from io import BytesIO
    response = client.post("/api/upload", data={"file": (BytesIO(encoded.tobytes()), "x.png")},
                           content_type="multipart/form-data")
    assert response.status_code == 200
    return response.get_json()["state"]


def test_c3_reconstruct_requires_key_on_every_request(client):
    _upload(client)
    key_hex = KEY.hex()
    assert client.post("/api/encrypt", json={"configuration": "D", "secret_key_hex": key_hex}).status_code == 200
    missing = client.post("/api/reconstruct", json={})
    assert missing.status_code == 400 and "secret_key_hex" in missing.get_json()["error"]
    present = client.post("/api/reconstruct", json={"secret_key_hex": key_hex})
    assert present.status_code == 200
    assert present.get_json()["state"]["metrics"]["psnr"] == "inf"


def test_c2_same_nonce_differential_is_labelled(client):
    _upload(client)
    state = client.post("/api/encrypt", json={"configuration": "B", "secret_key_hex": KEY.hex()}).get_json()["state"]
    assert state["metrics"]["differential_nonce_policy"].startswith("same-nonce diagnostic")


def test_c4_only_session_files_are_served(client):
    state = _upload(client)
    assert client.get(state["image"]["processed"]).status_code == 200
    assert client.get("/output/not-from-this-session.png").status_code == 404
    with client.session_transaction() as session:
        session.clear()
    assert client.get(state["image"]["processed"]).status_code == 404
