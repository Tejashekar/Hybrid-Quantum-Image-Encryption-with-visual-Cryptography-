# Paper 2 — Structural cryptanalysis and matched-AEAD evaluation of Q-CRYPT

**Status:** implemented and run on 2026-11-16. Results directory: `experiments/results/paper2-v1/` (raw CSVs, `run_metadata.json`, `run.log`, `aggregates/`). The algebra is in [PAPER2_AFFINE_LEMMA.md](PAPER2_AFFINE_LEMMA.md). The baseline cipher in `src/` is frozen at git tag `paper1-baseline-v5`. The audit fixes C1–C4 change only misuse and server behaviour; they do not change the encryption function.

## 1. Research question and contribution statement

**Question.** Do the reversible "quantum-inspired" byte operations (X, CNOT, bit-pair mixing, key-controlled rotation) give Q-CRYPT any measurable security property beyond a standard keystream-plus-MAC construction? How does Q-CRYPT compare with standard AEAD on identical inputs and nonce policies?

**What was already known.**
- Equivalent-key and chosen-plaintext attacks on permutation-diffusion and XOR-based image ciphers are well established. Examples: Liu, Li & Hu, arXiv:2109.11718; Chen, Chen & Zhou, IEEE TMM 23 (2021); the 2023 cryptanalyses of quantum-chaos/DNA image ciphers.
- Entropy, correlation and NPCR/UACI are known not to measure security (e.g. arXiv:1903.11764).
- Nonce reuse breaks CTR/GCM; misuse-resistant AEAD exists (RFC 8452).

**What this project adds.**
1. **A structural theorem** (Lemma 1, Theorem 1). For a fixed key and nonce, every Q-CRYPT configuration is E(P) = D(M(π(P))) ⊕ b, with per-pixel invertible binary maps Mᵢ, a pixel permutation π and an optional dense GF(2^8) layer D_c. The quantum-gate analogues contribute only the linear maps Mᵢ.
2. **A generic, deterministic recovery attack** (Theorem 2, `research/attack.py`). It needs 10 + ⌈log₂ n⌉ chosen plaintexts under a reused nonce, or 10 if π is public. It needs no knowledge of the gate set or the permutation, and no key search. It recovers the secret HKDF-derived diffusion scalar exactly.
3. **A matched evaluation harness** (`research/schemes.py`, `experiments/paper2_evaluation.py`). It runs Q-CRYPT A–D, AES-256-GCM and AES-256-GCM-SIV on identical images, keys and nonce policies. It shows that the standard image-encryption metrics track the **nonce policy**, not the transforms.
4. **A reduction-style observation** (Proposition 3). Under unique nonces, configuration C's confidentiality follows from its HKDF mask alone. B and D substitute a Logistic-map mask whose per-stream seed entropy is at most ≈ 64 bits.

**What is *not* claimed.** No new cipher; no proof of the deployed system's IND-CPA/CCA security; no quantum execution, quantum advantage or post-quantum security. The attack technique (difference-based recovery of an affine map) is not new in itself. The contribution is the class-level characterisation for gate-analogue image ciphers and the matched-baseline methodology. A systematic Scopus/Scholar search for prior class-level results on quantum-inspired image ciphers was **not** completed and is required before submission.

## 2. Threat model

- **Asset:** a preprocessed N×N grayscale uint8 array. Preprocessing is lossy and out of scope.
- **Secret:** a 32-byte key K. **Public:** the 16-byte nonce, the configuration and the public parameters.
- **Adversaries considered:**
  - (i) a passive observer under unique nonces;
  - (ii) a chosen-plaintext adversary who can cause encryptions under a *reused* nonce. This happens through a caller-supplied `nonce`, a deterministic nonce policy, or a buggy client. The pre-audit web app reused nonces internally.
  - (iii) an active adversary who modifies artifacts.
- **Out of scope:** side channels, endpoint compromise, key management, replay (no freshness state exists; replay is possible by design).

## 3. Methodology

| Exp | Hypothesis | Independent variables | Dependent variables | Data | Trials | Baselines |
|---|---|---|---|---|---|---|
| E1 | Under nonce reuse, A–D (and GCM) are fully recovered with 10 + ⌈log₂ n⌉ queries; GCM-SIV is not | scheme, N ∈ {32, 64, 128, 256}, permutation known/unknown | model fit, exact victim recovery, queries, time | victims = 5 real images (cycled) | 20 keys per (scheme, N ≤ 128); 5 at N = 256 | GCM, GCM-SIV |
| E2 | Fixed-nonce maps of A–D are affine; dense diffusion gives full coverage with ≤ 2 difference values | scheme | nonzero affine residuals; changed-byte fraction; distinct XOR values | random | 10 keys × 20 quadruples (N = 128); 3 keys × 128 bit flips (N = 32) | GCM, GCM-SIV |
| E3 | NPCR/UACI and Wu pass/fail track the nonce policy | scheme, policy (same/fresh), delta ∈ {1, 128} | NPCR, UACI, Wu joint pass | 5 real + 15 synthetic | 20 images | GCM, GCM-SIV |
| E4 | Under unique nonces all schemes have indistinguishable output statistics | scheme | entropy, \|corr\|, χ² p, SP 800-22 frequency/runs p | 20 images × 3 nonces | 60 per scheme | GCM, GCM-SIV |
| E5 | Key sensitivity is a property of the KDF | key bit | NPCR, UACI, Wu | 5 real | 16 bits × 5 images | GCM, GCM-SIV |
| E6 | All modifications are rejected | tamper case | rejection | 3 real | 222–240 per scheme | GCM, GCM-SIV |
| E7 | Cost of the QI pipeline vs AEAD | scheme, N ∈ {64…512} | median/IQR ms, MB/s, peak traced memory | seeded random | 3 warm-up + 15 reps | GCM, GCM-SIV |
| E8 | Logistic seed entropy ≪ 128 bits | — | analytic bound; collision counts | — | 1000 samples | — |

**Notes.**
- Keys and nonces are **public SHA-256-derived test values** (seed 20261116), so the whole run is bit-reproducible by anyone. They are not the private Phase-6 key.
- Only **5 real images are independent**. The 15 synthetic images are structured probes (gradients, checkerboards, constants, noise) and are not counted as independent natural-image samples.
- Wu critical values for N = 16384 were computed from Wu et al. (2011) formulas and match the published values: NPCR ≥ 99.5292%, UACI ∈ [33.1012, 33.8259]%.
- Provenance: `run_metadata.json` records the git HEAD, the dirty paths, SHA-256 of every source file used, the host CPU, OS, and package versions.

## 4. Results

### E1 — nonce-reuse recovery (`aggregates/E1_summary.csv`)

| Scheme | Permutation | N = 32 | 64 | 128 | 256 | Chosen plaintexts (N = 32 / 64 / 128 / 256) |
|---|---|---|---|---|---|---|
| A, B, C, D, AES-256-GCM | learned | 20/20 exact | 20/20 | 20/20 | 5/5 | 20 / 22 / 24 / 26 |
| D | public Arnold | 20/20 | 20/20 | 20/20 | 5/5 | 10 at every size |
| AES-256-GCM-SIV | — | model rejected in 65/65 trials; 0 recoveries | | | | — |

Median attack time at N = 256 is 0.33 s (GCM) to 2.2 s (D, learned permutation). The recovered scalar equals the secret HKDF scalar (unit test).

### E2 — structure (`E2_summary.csv`)

| Scheme | Nonzero affine residuals | Mean fraction of output bytes changed by 1 input bit | Max distinct XOR-difference values |
|---|---|---|---|
| A | 0/200 | 0.098% (1 byte) | 1 |
| B, C, D | 0/200 each | 100% | **2** |
| AES-256-GCM | 0/200 | 0.098% | 1 |
| AES-256-GCM-SIV | 200/200 | 99.6% | 255 |

**Interpretation.** The dense GF(256) layer gives full coverage (NPCR = 100%) but at most two distinct difference values. It is diffusion without nonlinearity.

### E3 — differential metrics depend on the nonce policy (`E3_summary.csv`, Fig. `fig_uaci_by_nonce_policy`)

| Scheme | Same nonce, δ = 1: NPCR / UACI / Wu pass | Fresh nonce, δ = 1: NPCR / UACI / Wu pass |
|---|---|---|
| A | 0.0061% / 0.00002% / 0/20 | 99.61% / 33.45% / 18/20 |
| B | 100% / 0.395% / 0/20 | 99.60% / 33.49% / 17/20 |
| C | 100% / 16.6% (SD 21.2) / 0/20 | 99.62% / 33.41% / 20/20 |
| D | 100% / 16.5% (SD 22.7) / 0/20 | 99.61% / 33.45% / 19/20 |
| AES-256-GCM | 0.0061% / 0.00002% / 0/20 | 99.62% / 33.44% / 20/20 |
| AES-256-GCM-SIV | 99.63% / 33.49% / 18/20 | 99.61% / 33.48% / 19/20 |

**Interpretation.**
- Under fresh nonces every scheme, including the trivially breakable-under-reuse A and GCM, "passes" at about the rate expected from two α = 0.05 tests. Wu's tests therefore cannot rank these schemes.
- Under reuse, only the misuse-resistant AEAD keeps the statistics.
- B–D's 100% NPCR coexists with full recoverability (E1).

### E4 — unique-nonce statistics (`E4_summary.csv`)

Mean entropy is 7.989 bits/pixel for every scheme, and mean |horizontal correlation| is ≤ 0.008. Out of 60 samples per scheme, the number of p < 0.01 results was:

| Scheme | χ² | SP 800-22 frequency | SP 800-22 runs |
|---|---|---|---|
| A | 0 | 0 | 0 |
| B | 0 | 0 | 0 |
| C | 1 | 0 | 0 |
| D | 0 | 0 | 1 |
| GCM | 1 | 0 | 0 |
| GCM-SIV | 3 | 1 | 0 |

All are consistent with chance at this sample size. **No statistic separates the quantum-inspired configurations from A or from AES.**

### E5 — key sensitivity (`E5_summary.csv`)

All schemes: mean NPCR 99.60–99.61% and UACI 33.41–33.51%. Wu joint passes were 67–76 of 80 for every scheme, including AES. Key sensitivity is a KDF/PRF property and says nothing about the transform layers.

### E6 — authentication (`E6_summary.csv`)

**100% rejection** for every scheme. Q-CRYPT: 240/240 across 12 cases (ciphertext and tag bit flips, nonce change, truncated tag, wrong key, six metadata fields, configuration relabel). AES-GCM and AES-GCM-SIV: 222/222 each.

### E7 — performance (`E7_summary.csv`, Fig. `fig_encryption_time`)

Median encryption time at 512×512:

| Scheme | Time |
|---|---|
| A | 38 ms |
| B | 86 ms |
| C | 95 ms |
| D | 282 ms |
| AES-256-GCM | 0.21 ms |
| AES-256-GCM-SIV | 1.2 ms |

Peak traced memory for a round trip is 13.4 MB for B–D and 0.8 MB for A and AES. **Caveat:** Q-CRYPT is pure Python/NumPy, while AES runs in OpenSSL C with AES-NI. The comparison shows the practical cost of the deployed prototype, not an intrinsic algorithmic ranking.

Host: AMD Ryzen 5 7535U, Windows, Python 3.11.9, cryptography 46.0.3.

### E8 — Logistic seed space (`E8_seedspace.csv`)

- 128 HKDF bits reach each Logistic stream through x0 (≤ 54.0 bits of entropy as a float64) and seed mod 1000 (≤ 9.97 bits), giving **≤ 64.0 bits** per stream.
- Empirically, seed s and s + 1000 produced identical streams in 1000/1000 samples.
- x0 and 1 − x0 produced identical streams in 530/1000 samples. This holds whenever 1 − x0 is exactly representable.
- This is an upper bound, not an attack.

### E3–E5 replication on 29 independent real images (`experiments/results/paper2-v2-kodak`)

**Data.** The 5 project images plus the 24-image Kodak Lossless True Color suite (`experiments/kodak-24`; SHA-256 checksums in `experiments/manifests/kodak-24.json`), run through the same preprocessing to 128×128 gray.
- **Command:** `paper2_evaluation --extra-image-dir experiments/kodak-24 --only E3 E4 E5`.
- **Consistency check:** the rows for the original 20 images inside this run are identical to `paper2-v1`.
- **Summaries:** real images only, in `aggregates-real-only/`.

E3 at δ = 1, n = 29 real images, Wu joint pass with Wilson 95% CI:

| Scheme | Same nonce: NPCR / UACI / Wu pass | Fresh nonce: NPCR / UACI / Wu pass |
|---|---|---|
| A | 0.0061% / 0.000% / 0/29 (0.00–0.12) | 99.62% / 33.49% / 26/29 (0.74–0.96) |
| B | 100% / 0.394% / 0/29 (0.00–0.12) | 99.61% / 33.47% / 24/29 (0.65–0.92) |
| C | 100% / 15.6% (SD 20.9) / 0/29 | 99.62% / 33.44% / 27/29 (0.78–0.98) |
| D | 100% / 9.4% (SD 15.6) / 0/29 | 99.61% / 33.49% / 27/29 (0.78–0.98) |
| AES-256-GCM | 0.0061% / 0.000% / 0/29 | 99.63% / 33.47% / 26/29 (0.74–0.96) |
| AES-256-GCM-SIV | 99.62% / 33.42% / 28/29 (0.83–0.99) | 99.62% / 33.52% / 28/29 (0.83–0.99) |

- **Wu pass rate under fresh nonces does not depend on the scheme.** χ² test of independence over 348 rows (both deltas): p = 0.955. This is the replicated central methodological result: these tests cannot rank Q-CRYPT A–D against AES.
- **Structural fingerprint.** For C and D under a same nonce, the UACI values cluster near 50, 25, 12.5, 6.25… %. The fixed-nonce difference is a single bit shifted by the per-pixel rotation, as Theorem 1 predicts.
- **E4** (87 ciphertexts per scheme): mean entropy 7.9887–7.9890 bits/pixel for every scheme. At most 3 of 87 χ² and at most 2 of 87 SP 800-22 p-values per scheme fell below 0.01, consistent with chance.
- **E5** (464 key-bit flips per scheme): NPCR 99.60–99.61% and UACI 33.45–33.47% for every scheme. Wu joint passes ranged from 408/464 (A) to 424/464 (GCM-SIV).

### E9 — the attack on a published scheme: NEQRX / GAT+LM (`experiments/results/paper2-published-v1`)

NEQRX (Saini et al., arXiv:2204.07996v3; IEEE TDSC 2026) implements the Liang–Tao–Zhou (QIP 2016) cipher: a logistic-keystream XOR followed by a generalized affine pixel transform. It has no nonce.
- The classical reimplementation in `research/published_schemes.py` reproduces the paper's worked example exactly.
- Results: N = 32, 64, 128 and 256 each gave **20/20 exact recoveries**, with 20, 22, 24 and 26 chosen images respectively. The fitted dense layer is the identity.
- Because there is no nonce, this is the scheme's **normal use**, not misuse.
- Extra observation: the keystream J ⊕ reverse(J) is palindromic.

The TDSC journal version was not checked. Literature context is in [PAPER2_LITERATURE.md](PAPER2_LITERATURE.md).

## 5. Security limitations (remaining)

1. No IND-CPA/IND-CCA proof of the deployed system. Proposition 3 is an informal hybrid argument for C only.
2. B and D depend on a non-cryptographic generator with ≤ 64-bit seed entropy per stream.
3. Nonce uniqueness is not enforced; a caller-supplied nonce is accepted. A misuse-resistant design (SIV-style) or nonce-reuse detection would be required for robustness.
4. No replay protection; no side-channel evaluation.
5. The dataset is now 29 independent real images (§E3–E5 replication below): 5 from the project plus the 24-image Kodak suite. That is still modest for statistical generalisation. E1/E2 are algebraic and do not depend on the dataset.
6. Performance numbers compare Python against optimised C.

## 6. Reproducibility

```powershell
.venv\Scripts\python.exe -m pip install -r requirements-lock.txt
.venv\Scripts\python.exe -m pytest -q
.venv\Scripts\python.exe -m experiments.paper2_evaluation --output-dir experiments/results/paper2-rerun
.venv\Scripts\python.exe -m experiments.paper2_aggregate --results-dir experiments/results/paper2-rerun
```

All non-timing columns should match `paper2-v1` bit-for-bit, because the keys, nonces and images are deterministic. The runner refuses to overwrite an existing directory.
