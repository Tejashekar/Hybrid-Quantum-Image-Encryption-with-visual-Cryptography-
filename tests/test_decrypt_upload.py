"""Stateless /api/decrypt: decrypt uploaded ciphertext PNGs or k-of-n share PNGs."""
from __future__ import annotations

import base64
from io import BytesIO

import cv2
import numpy as np
import pytest
from PIL import Image, PngImagePlugin

KEY_HEX = bytes(range(32)).hex()
OTHER_KEY_HEX = bytes(range(1, 33)).hex()


@pytest.fixture
def client():
    import app as flask_app
    flask_app.app.config["TESTING"] = True
    with flask_app.app.test_client() as test_client:
        yield test_client


def _upload(client, seed=1):
    ok, encoded = cv2.imencode(".png", np.random.default_rng(seed).integers(0, 256, (40, 40), dtype=np.uint8))
    assert ok
    response = client.post("/api/upload", data={"file": (BytesIO(encoded.tobytes()), "x.png")},
                           content_type="multipart/form-data")
    assert response.status_code == 200
    return response.get_json()["state"]


def _encrypt(client, configuration, k=2, n=2, key_hex=KEY_HEX):
    response = client.post("/api/encrypt", json={"configuration": configuration, "k": k, "n": n,
                                                 "secret_key_hex": key_hex})
    assert response.status_code == 200, response.get_json()
    return response.get_json()["state"]


def _fetch(client, url) -> bytes:
    response = client.get(url)
    assert response.status_code == 200
    return response.data


def _processed(client, state) -> np.ndarray:
    return cv2.imdecode(np.frombuffer(_fetch(client, state["image"]["processed"]), np.uint8), cv2.IMREAD_GRAYSCALE)


def _decrypt(client, files: list[tuple[bytes, str]], key_hex=KEY_HEX):
    data = {"secret_key_hex": key_hex, "files": [(BytesIO(blob), name) for blob, name in files]}
    return client.post("/api/decrypt", data=data, content_type="multipart/form-data")


def _recovered(response) -> np.ndarray:
    payload = response.get_json()["recovered"].split(",", 1)[1]
    return cv2.imdecode(np.frombuffer(base64.b64decode(payload), np.uint8), cv2.IMREAD_GRAYSCALE)


@pytest.mark.parametrize("configuration", ["A", "B", "C", "D", "E"])
def test_uploaded_ciphertext_round_trips(client, configuration):
    _upload(client)
    state = _encrypt(client, configuration, 2, 3) if configuration == "E" else _encrypt(client, configuration)
    original = _processed(client, state)
    response = _decrypt(client, [(_fetch(client, state["encrypted"]), "cipher.png")])
    assert response.status_code == 200, response.get_json()
    body = response.get_json()
    assert body["artifact"] == "ciphertext" and body["configuration"] == configuration
    assert np.array_equal(_recovered(response), original)


@pytest.mark.parametrize("k,n,picked", [(2, 2, [1, 2]), (2, 3, [1, 3]), (3, 5, [2, 4, 5]), (3, 6, [6, 1, 3])])
def test_uploaded_shares_reconstruct(client, k, n, picked):
    _upload(client)
    state = _encrypt(client, "E", k, n)
    original = _processed(client, state)
    files = [(_fetch(client, state["shares"][i - 1]["url"]), f"share-{i}.png") for i in picked]
    response = _decrypt(client, files)
    assert response.status_code == 200, response.get_json()
    body = response.get_json()
    assert body["artifact"] == "shares" and body["threshold"] == {"k": k, "n": n}
    assert body["shares_used"] == sorted(picked)[:k]
    assert np.array_equal(_recovered(response), original)


def test_wrong_key_is_rejected(client):
    _upload(client)
    state = _encrypt(client, "D")
    response = _decrypt(client, [(_fetch(client, state["encrypted"]), "c.png")], key_hex=OTHER_KEY_HEX)
    assert response.status_code == 400
    assert "authentication failed" in response.get_json()["error"]


def test_too_few_and_duplicate_shares_are_rejected(client):
    _upload(client)
    state = _encrypt(client, "E", 3, 5)
    one = _fetch(client, state["shares"][0]["url"])
    two = _fetch(client, state["shares"][1]["url"])
    too_few = _decrypt(client, [(one, "1.png"), (two, "2.png")])
    assert too_few.status_code == 400 and "at least 3" in too_few.get_json()["error"]
    duplicate = _decrypt(client, [(one, "1.png"), (one, "1b.png"), (two, "2.png")])
    assert duplicate.status_code == 400 and "twice" in duplicate.get_json()["error"]


def test_shares_from_different_encryptions_are_rejected(client):
    _upload(client)
    first = _fetch(client, _encrypt(client, "E", 2, 3)["shares"][0]["url"])
    second = _fetch(client, _encrypt(client, "E", 2, 3)["shares"][1]["url"])
    response = _decrypt(client, [(first, "a.png"), (second, "b.png")])
    assert response.status_code == 400 and "different encryption" in response.get_json()["error"]


def test_files_without_metadata_are_rejected(client):
    ok, plain = cv2.imencode(".png", np.zeros((128, 128), np.uint8))
    response = _decrypt(client, [(plain.tobytes(), "plain.png")])
    assert response.status_code == 400 and "metadata" in response.get_json()["error"]
    ok, jpeg = cv2.imencode(".jpg", np.zeros((128, 128), np.uint8))
    assert _decrypt(client, [(jpeg.tobytes(), "x.jpg")]).status_code == 400
    assert _decrypt(client, []).status_code == 400


def test_missing_key_is_rejected(client):
    _upload(client)
    blob = _fetch(client, _encrypt(client, "D")["encrypted"])
    response = client.post("/api/decrypt", data={"files": [(BytesIO(blob), "c.png")]},
                           content_type="multipart/form-data")
    assert response.status_code == 400 and "secret_key_hex" in response.get_json()["error"]


@pytest.mark.parametrize("configuration,k,n", [("D", 2, 2), ("E", 3, 5)])
def test_older_ciphertext_without_embedded_config_still_decrypts(client, configuration, k, n):
    _upload(client)
    state = _encrypt(client, configuration, k, n)
    original = _processed(client, state)
    with Image.open(BytesIO(_fetch(client, state["encrypted"]))) as image:
        info = PngImagePlugin.PngInfo()
        for field in ("qcrypt_format_version", "qcrypt_nonce", "qcrypt_auth_tag", "qcrypt_configuration"):
            info.add_text(field, image.info[field])
        legacy = BytesIO()
        image.save(legacy, format="PNG", pnginfo=info)
    response = _decrypt(client, [(legacy.getvalue(), "legacy.png")])
    assert response.status_code == 200, response.get_json()
    assert np.array_equal(_recovered(response), original)


def test_decrypt_does_not_touch_the_session(client):
    _upload(client)
    state = _encrypt(client, "D")
    blob = _fetch(client, state["encrypted"])
    before = client.get("/api/state").get_json()
    assert _decrypt(client, [(blob, "c.png")]).status_code == 200
    assert client.get("/api/state").get_json() == before


def test_session_reconstruct_still_reads_metadata_shares(client):
    _upload(client)
    _encrypt(client, "E", 2, 3)
    response = client.post("/api/reconstruct", json={"indices": [2, 3], "secret_key_hex": KEY_HEX})
    assert response.status_code == 200
    assert response.get_json()["state"]["metrics"]["psnr"] == "inf"
