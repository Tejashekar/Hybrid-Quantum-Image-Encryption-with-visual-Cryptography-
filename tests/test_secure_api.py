"""Configuration S through the Flask API: studio flow, shares, and the Decrypt tab."""
from io import BytesIO

import cv2
import numpy as np
import pytest
from PIL import Image

import app as flask_app

KEY_HEX = "a5" * 32
WRONG_KEY_HEX = "5a" * 32


@pytest.fixture()
def client():
    flask_app.app.config["TESTING"] = True
    with flask_app.app.test_client() as test_client:
        yield test_client
        with test_client.session_transaction() as session:
            flask_app.clear_api_artifacts(dict(session))
            session.clear()


def _upload(client):
    data = BytesIO()
    Image.fromarray(np.random.default_rng(5).integers(0, 256, (100, 140), dtype=np.uint8)).save(data, format="PNG")
    response = client.post("/api/upload", data={"file": (BytesIO(data.getvalue()), "x.png")},
                           content_type="multipart/form-data")
    assert response.status_code == 200
    return response.get_json()["state"]


def _gray(client, url):
    return cv2.imdecode(np.frombuffer(client.get(url).data, np.uint8), cv2.IMREAD_GRAYSCALE)


def _decrypt(client, payloads, key_hex=KEY_HEX):
    files = [(BytesIO(blob), f"f{i}.png") for i, blob in enumerate(payloads)]
    return client.post("/api/decrypt", data={"files": files, "secret_key_hex": key_hex},
                       content_type="multipart/form-data")


def _recovered(response):
    import base64
    raw = base64.b64decode(response.get_json()["recovered"].split(",", 1)[1])
    return cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_GRAYSCALE)


def test_s_encrypts_and_decrypts_exactly_in_the_studio(client):
    state = _upload(client)
    encrypted = client.post("/api/encrypt", json={"configuration": "S", "secret_key_hex": KEY_HEX})
    assert encrypted.status_code == 200, encrypted.get_json()
    enc_state = encrypted.get_json()["state"]
    assert enc_state["label"] == "S" and enc_state["shares"] == []
    assert enc_state["config"]["scheme"] == "AES-256-GCM-SIV"
    metrics = enc_state["metrics"]
    assert 7.9 < metrics["entropy"] <= 8 and metrics["encryption_time_ms"] is not None

    with Image.open(BytesIO(client.get(enc_state["encrypted"]).data)) as artifact:
        assert artifact.info["qcrypt_configuration"] == "S"
        assert len(bytes.fromhex(artifact.info["qcrypt_auth_tag"])) == 16

    wrong = client.post("/api/reconstruct", json={"secret_key_hex": WRONG_KEY_HEX})
    assert wrong.status_code == 400 and "authentication failed" in wrong.get_json()["error"]
    right = client.post("/api/reconstruct", json={"secret_key_hex": KEY_HEX})
    assert right.status_code == 200
    final = right.get_json()["state"]
    assert final["metrics"]["psnr"] == "inf"
    assert np.array_equal(_gray(client, final["decrypted"]), _gray(client, state["image"]["processed"]))


def test_s_with_shares_reconstructs_from_any_k(client):
    state = _upload(client)
    enc_state = client.post("/api/encrypt", json={"configuration": "S", "share": True, "k": 2, "n": 3,
                                                  "secret_key_hex": KEY_HEX}).get_json()["state"]
    assert len(enc_state["shares"]) == 3 and enc_state["threshold_verified"] is True
    assert enc_state["config"]["threshold"] == {"k": 2, "n": 3}
    too_few = client.post("/api/reconstruct", json={"indices": [2], "secret_key_hex": KEY_HEX})
    assert too_few.status_code == 400
    final = client.post("/api/reconstruct", json={"indices": [1, 3], "secret_key_hex": KEY_HEX}).get_json()["state"]
    assert final["threshold_verified"] is True
    assert np.array_equal(_gray(client, final["decrypted"]), _gray(client, state["image"]["processed"]))


def test_decrypt_tab_accepts_s_ciphertext_and_rejects_wrong_key_or_tampering(client):
    state = _upload(client)
    enc_state = client.post("/api/encrypt", json={"configuration": "S", "secret_key_hex": KEY_HEX}).get_json()["state"]
    png = client.get(enc_state["encrypted"]).data
    processed = _gray(client, state["image"]["processed"])

    ok = _decrypt(client, [png])
    assert ok.status_code == 200, ok.get_json()
    assert ok.get_json()["configuration"] == "S"
    assert np.array_equal(_recovered(ok), processed)

    assert _decrypt(client, [png], WRONG_KEY_HEX).status_code == 400

    with Image.open(BytesIO(png)) as artifact:
        info, pixels = artifact.info, np.asarray(artifact).copy()
    pixels[10, 10] ^= 1
    meta = flask_app.PngImagePlugin.PngInfo()
    for key, value in info.items():
        if isinstance(value, str):
            meta.add_text(key, value)
    tampered = BytesIO()
    Image.fromarray(pixels).save(tampered, format="PNG", pnginfo=meta)
    rejected = _decrypt(client, [tampered.getvalue()])
    assert rejected.status_code == 400 and "authentication failed" in rejected.get_json()["error"]


def test_decrypt_tab_accepts_k_of_n_s_shares(client):
    state = _upload(client)
    enc_state = client.post("/api/encrypt", json={"configuration": "S", "share": True, "k": 3, "n": 5,
                                                  "secret_key_hex": KEY_HEX}).get_json()["state"]
    blobs = [client.get(share["url"]).data for share in enc_state["shares"]]
    assert _decrypt(client, blobs[:2]).status_code == 400
    response = _decrypt(client, [blobs[0], blobs[2], blobs[4]])
    assert response.status_code == 200, response.get_json()
    body = response.get_json()
    assert body["artifact"] == "shares" and body["threshold"] == {"k": 3, "n": 5}
    assert np.array_equal(_recovered(response), _gray(client, state["image"]["processed"]))
