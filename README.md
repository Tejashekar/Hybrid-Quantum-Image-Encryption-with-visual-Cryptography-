# Q-CRYPT Research Interface

Q-CRYPT presents a configurable hybrid image encryption and threshold sharing research pipeline with measurements for recovery, security properties, and storage costs.

The active application architecture is a **Flask backend/API with a Next.js frontend**. The 128×128 large-image workflow is a **classical simulation of quantum-inspired transformations**; it does not execute on physical quantum hardware and is not post-quantum cryptography. Threshold sharing is GF(2^8)-based, with XOR as field addition; it is computational image sharing rather than optical visual cryptography.

## Configuration S: standard encryption (default)

The studio's default and recommended mode, **S**, encrypts the 128×128 working image with **AES-256-GCM-SIV** (RFC 8452), a standard nonce-misuse-resistant AEAD, implemented in `src/aead_mode.py` with the `cryptography` package. It does not use the chaotic or quantum-inspired layers.

- AES key: `HKDF-SHA-256(IKM = 32-byte secret key, salt = 16-byte public nonce, info = "QCRYPT aead" + public config)`. A fresh random nonce per encryption therefore gives a fresh key.
- AEAD nonce: the first 12 bytes of the public nonce. Associated data: canonical JSON of the configuration label, nonce and public configuration, so metadata edits are rejected.
- Artifacts use the existing v5 PNG format with `qcrypt_configuration = "S"` and the 16-byte GCM-SIV tag. A wrong key, or any changed pixel, tag, nonce or configuration byte, fails authentication.
- Optional k-of-n sharing (2/2, 2/3, 3/5, 3/6) splits the AES ciphertext with the existing GF(2^8) scheme and HKDF-derived coefficients. Confidentiality rests on AES-256-GCM-SIV; as with E, no information-theoretic secrecy claim is made for the shares.
- Under a repeated nonce, GCM-SIV reveals only whether two plaintexts were identical; the affine recovery attack against A–D does not apply (see Paper 2 below).

Tests: `tests/test_aead_mode.py` (including a known-answer check against `AESGCMSIV` directly) and `tests/test_secure_api.py` (studio flow, shares, Decrypt tab, wrong key, tampering).

## Privacy and retention

The server must process images unencrypted, so it is designed to keep as little as possible:

- **Originals are never stored.** `/api/upload` decodes the upload from a temporary file that is deleted before the request returns; only the 128×128 grayscale working image is kept.
- **Session files expire.** The working image, ciphertext, shares and recovered image are deleted after `QCRYPT_ARTIFACT_TTL_SECONDS` (default 1800 = 30 minutes). A sweeper runs during normal requests, at most once a minute, and again at startup.
- **Delete now.** `POST /api/clear` (the studio's *Delete now* control) deletes the session's files immediately.
- **Keys never touch disk.** The 256-bit key is sent with each request and never stored, logged or returned. The legacy form routes (`/upload`, `/encrypt`, `/reconstruct`, `/metrics`), one of which saved a key file, were removed; `/input/` is no longer served.
- **No caching.** `/api/*` and `/output/*` responses are `Cache-Control: no-store`, with `nosniff`, `no-referrer` and `X-Frame-Options: DENY` on every response.

Tests: `tests/test_privacy_retention.py`.

**Deploying over HTTPS** is required for these guarantees to hold on a network: serve Flask behind a TLS-terminating reverse proxy, set `QCRYPT_SECURE_COOKIES=1` (Secure session cookie) and a strong `FLASK_SECRET_KEY`. HSTS is sent automatically on HTTPS requests. The local development setup uses plain HTTP on localhost.

## Research configurations

- **A** — Classical XOR baseline
- **B** — Logistic chaotic material + XOR + dense GF(256) diffusion
- **C** — Quantum-inspired reversible transformations + XOR + dense GF(256) diffusion
- **D** — Logistic material + Arnold scrambling + quantum-inspired transformations + XOR + dense GF(256) diffusion
- **E** — D followed by GF(256)-based k-of-n threshold secret sharing

Supported E thresholds are (2,2), (2,3), (3,5), and (3,6). The validated research API is implemented in `src/pipeline.py`; the web interface calls those research primitives and the metric functions in `src/metrics.py`. The experiment runner and result files remain independent of the web interface.

The quantum-inspired layer applies a reversible bit-mixing analogue `(a,b) → (a XOR b,a)`, CNOT-inspired controlled XOR, an X-inspired bit flip, and a nonce-derived Z-inspired conditional bit rotation. These are classical reversible operations; the byte rotation is not a quantum Z phase operation.

Qiskit 2.3.0 is used only for small-scale validation of selected computational-basis correspondences between the classical reversible operations and explicitly constructed quantum circuits. The X-inspired bit flip, CNOT-inspired controlled XOR, and reversible bit-mixing analogue are exhaustively checked over their selected basis states. The genuine quantum Z gate is demonstrated separately as a phase operation; it is not the same transformation as the repository's conditional byte rotation. These checks do not establish equivalence for arbitrary superpositions. See [the Qiskit validation note](docs/research/QISKIT_VALIDATION.md) for scope and test details.

The main 128×128 workflow remains a classical simulation of quantum-inspired transformations. Qiskit does not execute the complete image pipeline, no quantum hardware execution or quantum advantage is claimed, and no post-quantum security claim is made.

For A–E, each encryption generates a fresh 16-byte public nonce. Key-separated HKDF material supplies each configuration's required keyed bytes; B–E also use nonce-bound Logistic material for the dense GF(256) diffusion and transformations. The dense transform uses polynomial `0x11B`. Ciphertext artifacts do not store masks, scalars, controls, or key streams. Configuration A remains the classical XOR baseline.

## Paper 2: structural cryptanalysis and matched-AEAD evaluation (2026-11-16)

- **Affine structure.** For a fixed key and nonce, every configuration A–D is GF(2)-affine: E(P) = D(M(π(P))) ⊕ b. The quantum-inspired operations contribute only per-pixel linear bit maps. See [PAPER2_AFFINE_LEMMA.md](docs/research/PAPER2_AFFINE_LEMMA.md).
- **Nonce reuse is a complete break.** `research/attack.py` recovers an equivalent decryptor for A–D, and for AES-256-GCM, from 10 + ⌈log₂ n⌉ chosen plaintexts under one reused nonce. With the public Arnold permutation, D needs only 10. AES-256-GCM-SIV resists the attack.
- **No security benefit from the QI layers.** Under unique nonces, no measured statistic separates B–D from A or from AES. The quantum-inspired layers add no measured security property.
- **Results and reruns.** Results are in `experiments/results/paper2-v1/`; methodology and full results are in [PAPER2_EVALUATION.md](docs/research/PAPER2_EVALUATION.md). To rerun: `python -m experiments.paper2_evaluation --output-dir <new dir>`.
- **Callers must never reuse a nonce with the same key.** The API accepts caller-supplied nonces for reproducibility but does not detect reuse.

Audit fixes in this revision. None of them changes the encryption function.
- `decrypt_image` rejects a config that differs from the authenticated metadata. Previously it returned a silently wrong image after a valid tag.
- The Flask API no longer caches secret keys server-side: `/api/reconstruct` requires `secret_key_hex` on every request.
- `/input` and `/output` serve only the current session's files.
- The same-nonce NPCR/UACI shown in the UI is labelled as a structural diagnostic.
- Pinned environment: `requirements-lock.txt`.

## Secret-key model (artifact format 5)

The active A–E research API requires a caller-supplied **32-byte (256-bit) secret key**. It is combined with a separate public 16-byte nonce through HKDF-SHA-256 (RFC 5869). Key separation uses the domain labels `QCRYPT diffusion`, `QCRYPT chaotic`, `QCRYPT scalar`, `QCRYPT xor`, `QCRYPT sharing`, and `QCRYPT authentication`; public configuration and dimensions are included as derivation context. Candidate-3's `c` is derived from the scalar domain as `2 + (byte mod 254)`. The active dense diffusion does not require an IV. The key, KDF outputs, masks, and generated streams are never serialized. Version-5 artifacts carry the nonce, public configuration/version metadata, and an HMAC-SHA-256 integrity tag; versions without this authenticated metadata are explicitly rejected by the new API.

The theoretical secret-key input space is 2^256 possibilities; the public nonce space is 2^128 and is not added to the secret-key size. Key length alone does not establish an effective security level, and the complete construction has not been established as conventional secure encryption. Reusing a nonce with the same key is undesirable. To reproduce experiments, set `QCRYPT_EXPERIMENT_KEY_HEX` to a fixed 64-character hex key held outside tracked files, or use the ignored `.env.phase7.local`; result metadata records only a SHA-256 key identifier. The browser UI requires a 64-character hexadecimal key for encryption and reconstruction; it keeps that value only in the current page's memory and never persists it in browser storage.

For Flask JSON endpoints, provide `secret_key_hex` (64 hex characters) to `/api/encrypt`; an optional `nonce_hex` (32 hex characters) is accepted for reproducible encryption. `/api/reconstruct` also requires `secret_key_hex` on every request. The server does not cache keys between requests, does not store them in the Flask session cookie, and does not return them in responses.

## Current real-image experiment

The preserved prior real-image result archive contains **56 successful result rows**. Its source directory contains seven filenames, but two pairs decode to duplicate image contents, leaving **five unique decoded image contents**. These results must not be described as seven independent images; this is a limitation of the current repository dataset. Corrected input handling and the center-crop preprocessing protocol are documented in [DATASET_PROTOCOL.md](docs/research/DATASET_PROTOCOL.md); new runs use a versioned output directory and do not overwrite this historical archive by default.

## Run the application

Start Flask first, then start the Next.js development server in a second terminal. Visiting `http://localhost:5000` redirects to the frontend at `http://localhost:3000`.

Install Python dependencies from the repository root:

```powershell
pip install -r requirements.txt
```

Install the existing Next.js dependencies:

```powershell
cd frontend
npm ci
```

Start Flask from a terminal at the repository root:

```powershell
python app.py
```

In another terminal, start the frontend:

```powershell
cd frontend
npm run dev
```

Open `http://localhost:5000`. Flask redirects the browser to the Q-CRYPT frontend at `http://localhost:3000`. The Next.js development server proxies `/api`, `/input`, and `/output` requests to Flask on port 5000, so Flask must remain running while using the frontend. The older server-rendered templates remain in the repository but are no longer served as the home page.

To use a different frontend address, set `FRONTEND_URL` before starting Flask. For example, in PowerShell: `$env:FRONTEND_URL = "http://localhost:3000"`.

For local development, the app starts without additional secret configuration; it generates a temporary runtime session key when `FLASK_SECRET_KEY` is not provided. You may set `FLASK_SECRET_KEY` in the process environment to use a consistent local session key. Debug mode is off by default and can be explicitly enabled for development with `FLASK_DEBUG=true`.

For network deployment, configure a strong `FLASK_SECRET_KEY`, keep Flask debug mode disabled, and serve the application through a production WSGI server. Do not use Flask's development server for deployment.

## API

- `GET /api/state` — current browser session state
- `POST /api/upload` — preprocess an explicitly supplied image to grayscale uint8 128×128
- `POST /api/encrypt` — run S (default; `"share": true` with `k`/`n` for shares) or A–E with the selected configuration and threshold
- `POST /api/reconstruct` — decrypt S or A–D, or reconstruct and decrypt S-with-shares or E from selected share indices
- `POST /api/decrypt` — stateless decryption of uploaded ciphertext or share PNGs (nothing is written to disk)
- `POST /api/clear` — delete this session's files immediately
- `GET /api/experiment-results` — read the existing real-image JSON results

Uploads must decode as supported image formats and be no larger than 25 MB. Invalid images and unsupported thresholds return errors; the upload endpoint does not fall back to synthetic input. Derived outputs use the ignored `output/` working directory for the active browser session and expire as described in *Privacy and retention*. A replacement upload clears that session's prior artifacts.

## Validation

Install the pinned environment (it includes `cryptography`, required by the paper-2 and configuration-S tests), then run the full suite. On 2026-11-21 it reported **360 passed**.

```powershell
pip install -r requirements-lock.txt
python -m pytest -q
```

Build the frontend:

```powershell
cd frontend
npm run build
npm run lint
```

## Project structure

```text
app.py                         Flask JSON API (S + research A–E), retention and privacy headers
src/                           Encryption (aead_mode.py = configuration S), sharing, preprocessing, metrics
tests/                         Research and integration tests
experiments/run_experiments.py Reproducible experiment runner
experiments/results/           Existing JSON and CSV experiment outputs
frontend/                      Next.js research interface
templates/                     Retained Flask templates
```
