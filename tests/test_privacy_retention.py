"""Privacy and retention guarantees of the Flask API.

These back the website's privacy statements: uploaded originals are never kept,
session files expire, users can delete their files at once, and the old form
routes that stored keys on disk are gone.
"""
import os
import tempfile
import time
from io import BytesIO
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

import app as flask_app

KEY_HEX = "11" * 32


@pytest.fixture()
def client():
    flask_app.app.config["TESTING"] = True
    with flask_app.app.test_client() as test_client:
        yield test_client
        with test_client.session_transaction() as session:
            flask_app.clear_api_artifacts(dict(session))
            session.clear()


def _png(seed=7, shape=(90, 70)):
    data = BytesIO()
    Image.fromarray(np.random.default_rng(seed).integers(0, 256, shape, dtype=np.uint8)).save(data, format="PNG")
    return data.getvalue()


def _upload(client, name="holiday-photo.png"):
    response = client.post("/api/upload", data={"file": (BytesIO(_png()), name)},
                           content_type="multipart/form-data")
    assert response.status_code == 200
    return response.get_json()["state"]


def _temp_uploads():
    return {name for name in os.listdir(tempfile.gettempdir()) if name.startswith("qcrypt-upload-")}


def test_upload_never_stores_the_original(client):
    before_input = set(os.listdir(flask_app.INPUT_DIR))
    before_temp = _temp_uploads()
    state = _upload(client)
    assert set(os.listdir(flask_app.INPUT_DIR)) == before_input
    assert _temp_uploads() == before_temp
    # Only the 128x128 working image is referenced; it stands in for the original preview.
    assert state["image"]["original"] == state["image"]["processed"]
    assert "/input/" not in repr(state)
    assert state["image"]["original_filename"] == "holiday-photo.png"
    assert state["retention_seconds"] == flask_app.ARTIFACT_TTL_SECONDS


def test_clear_deletes_every_session_file_immediately(client):
    state = _upload(client)
    encrypted = client.post("/api/encrypt", json={"configuration": "E", "k": 2, "n": 3,
                                                  "secret_key_hex": KEY_HEX}).get_json()["state"]
    urls = [state["image"]["processed"], encrypted["encrypted"], *[s["url"] for s in encrypted["shares"]]]
    paths = [Path(flask_app.OUTPUT_DIR) / url.rsplit("/", 1)[-1] for url in urls]
    assert all(path.is_file() for path in paths)

    cleared = client.post("/api/clear")
    assert cleared.status_code == 200
    assert cleared.get_json()["state"]["stage"] == "idle"
    assert not any(path.exists() for path in paths)
    assert all(client.get(url).status_code == 404 for url in urls)


def test_files_expire_and_the_session_is_told_why(client):
    state = _upload(client)
    processed = Path(flask_app.OUTPUT_DIR) / state["image"]["processed"].rsplit("/", 1)[-1]
    old = time.time() - flask_app.ARTIFACT_TTL_SECONDS - 5
    os.utime(processed, (old, old))
    flask_app._last_sweep = 0.0  # let the next request run the sweeper

    response = client.post("/api/encrypt", json={"configuration": "D", "secret_key_hex": KEY_HEX})
    assert response.status_code == 400
    assert "deleted after" in response.get_json()["error"]
    assert not processed.exists()
    assert client.get("/api/state").get_json()["stage"] == "idle"


@pytest.mark.parametrize("method,path", [
    ("post", "/upload"), ("post", "/encrypt"), ("post", "/reconstruct"), ("get", "/metrics"),
    ("get", "/input/anything.png"),
])
def test_legacy_routes_that_stored_keys_are_gone(client, method, path):
    assert getattr(client, method)(path).status_code == 404


def test_private_responses_are_not_cached_and_carry_security_headers(client):
    state = _upload(client)
    for response in (client.get("/api/state"), client.get(state["image"]["processed"])):
        assert response.headers["Cache-Control"] == "no-store"
        assert response.headers["X-Content-Type-Options"] == "nosniff"
        assert response.headers["Referrer-Policy"] == "no-referrer"
    assert flask_app.app.config["SESSION_COOKIE_HTTPONLY"] is True
    assert flask_app.app.config["SESSION_COOKIE_SAMESITE"] == "Lax"


def test_secret_key_is_never_written_to_disk(client):
    _upload(client)
    before = set(os.listdir(flask_app.OUTPUT_DIR))
    client.post("/api/encrypt", json={"configuration": "D", "secret_key_hex": KEY_HEX})
    created = set(os.listdir(flask_app.OUTPUT_DIR)) - before
    assert created and not any(name.endswith(".npy") for name in created)
    for name in created:
        assert KEY_HEX.encode() not in (Path(flask_app.OUTPUT_DIR) / name).read_bytes()
