"""Paper-2 evaluation: Q-CRYPT A-D vs AES-256-GCM vs AES-256-GCM-SIV under matched inputs.

Experiments (one CSV each, written to a NEW directory; existing archives are never touched):
  E1 attack_recovery       nonce-reuse chosen-plaintext recovery, by scheme and image size
  E2 structure             fixed-nonce affine residuals + single-bit difference profile
  E3 differential_policy   NPCR/UACI and Wu tests under same-nonce vs fresh-nonce policies
  E4 statistics            unique-nonce ciphertext diagnostics (entropy, correlation, chi2, SP 800-22 subset)
  E5 key_sensitivity       single key-bit flips, fixed plaintext and nonce
  E6 tamper                authentication rejection of modified artifacts
  E7 performance           encryption/decryption time, throughput, peak traced memory
  E8 seedspace             Logistic stream seed-entropy bound and collision checks

Keys and nonces are PUBLIC test values derived from SHA-256 of the master seed and a
purpose label, so any reader can rerun the evaluation bit-for-bit. They are not the
private Phase-6 experiment key. Statistics are diagnostics, not security proofs.

    python -m experiments.paper2_evaluation --output-dir experiments/results/paper2-v1
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import platform
import subprocess
import time
import tracemalloc
from datetime import datetime, timezone
from pathlib import Path

import cv2
import numpy as np
from scipy.special import erfc
from scipy.stats import chisquare, norm

from experiments.dataset_manifest import unique_dataset_records
from experiments.phase2_provenance import _cpu_model
from research.attack import ModelMismatch, recover
from research.schemes import (ALL_SCHEMES, QCRYPT_LABELS, Artifact, AuthenticationError, decrypt,
                              encrypt, fixed_nonce_oracle, research_config)
from research.seedspace import stream_seed_entropy_upper_bound_bits, symmetry_and_seed_collisions
from research.structure import affine_residuals, single_bit_difference_profile
from src.metrics import entropy, neighboring_correlations, npcr, uaci
from src.quantum_encryption import arnold_scramble

REPO_ROOT = Path(__file__).resolve().parents[1]
DATASET_DIR = REPO_ROOT / "experiments" / "real-input-7"
EXTRA_IMAGE_DIRS: list[Path] = []
DEFAULT_OUTPUT = REPO_ROOT / "experiments" / "results" / "paper2-v1"
MASTER_SEED = 20261116
EVAL_SIZE = 128
SOURCE_GLOBS = ("src/*.py", "research/*.py", "experiments/paper2_evaluation.py",
                "experiments/dataset_manifest.py", "requirements-lock.txt")


# --------------------------------------------------------------------------- material
def derived_bytes(purpose: str, index: int, length: int) -> bytes:
    out = hashlib.sha256(f"paper2:{MASTER_SEED}:{purpose}:{index}".encode()).digest()
    return (out * ((length // 32) + 1))[:length]


def test_key(index: int, purpose: str = "key") -> bytes:
    return derived_bytes(purpose, index, 32)


def test_nonce(index: int, purpose: str = "nonce") -> bytes:
    return derived_bytes(purpose, index, 16)


def synthetic_images(size: int) -> dict[str, np.ndarray]:
    y, x = np.mgrid[0:size, 0:size]
    images = {
        "gradient_horizontal": (x * 255 // max(size - 1, 1)),
        "gradient_vertical": (y * 255 // max(size - 1, 1)),
        "gradient_diagonal": ((x + y) * 255 // max(2 * size - 2, 1)),
        "gradient_radial": np.clip(np.hypot(x - size / 2, y - size / 2) * 255 / (size / 1.4142), 0, 255),
        "checker_1": ((x + y) % 2) * 255,
        "checker_8": (((x // 8) + (y // 8)) % 2) * 255,
        "constant_0": np.zeros((size, size)),
        "constant_128": np.full((size, size), 128),
        "constant_255": np.full((size, size), 255),
    }
    for seed in range(3):
        rng = np.random.default_rng(MASTER_SEED + seed)
        images[f"uniform_noise_{seed}"] = rng.integers(0, 256, (size, size))
        smooth = cv2.GaussianBlur(rng.normal(128, 60, (size, size)), (0, 0), sigmaX=3)
        images[f"smooth_noise_{seed}"] = np.clip(smooth, 0, 255)
    return {name: np.asarray(value).astype(np.uint8) for name, value in images.items()}


def dataset(size: int) -> list[dict]:
    rows = []
    for record in unique_dataset_records(DATASET_DIR, target_size=size):
        rows.append({"image_id": f"real-{record['content_hash'][:12]}", "kind": "real",
                     "independent": True, "image": record["processed"]})
    for name, image in synthetic_images(size).items():
        rows.append({"image_id": f"synthetic-{name}", "kind": "synthetic", "independent": False,
                     "image": image})
    # Extra real-image directories are appended last so the first entries (and the
    # test keys indexed by position) stay identical to a run without them.
    seen = {row["image_id"] for row in rows}
    for directory in EXTRA_IMAGE_DIRS:
        for record in unique_dataset_records(directory, target_size=size):
            image_id = f"real-{record['content_hash'][:12]}"
            if image_id not in seen:
                seen.add(image_id)
                rows.append({"image_id": image_id, "kind": "real", "independent": True,
                             "source": Path(directory).name, "image": record["processed"]})
    return rows


# --------------------------------------------------------------------------- statistics
def wu_critical_values(n: int, alpha: float = 0.05) -> dict:
    """Wu, Noonan & Agaian (2011) NPCR/UACI critical values for 8-bit images."""
    f = 255
    npcr_mu = f / (f + 1)
    npcr_sigma = math.sqrt(f / (n * (f + 1) ** 2))
    uaci_mu = (f + 2) / (3 * f + 3)
    uaci_sigma = math.sqrt((f + 2) * (f * f + 2 * f + 3) / (18 * (f + 1) ** 2 * n * f))
    z_one, z_two = norm.ppf(1 - alpha), norm.ppf(1 - alpha / 2)
    return {"npcr_min": 100 * (npcr_mu - z_one * npcr_sigma),
            "uaci_low": 100 * (uaci_mu - z_two * uaci_sigma),
            "uaci_high": 100 * (uaci_mu + z_two * uaci_sigma)}


def sp800_22_frequency_p(bits: np.ndarray) -> float:
    s = np.sum(2 * bits.astype(np.int64) - 1)
    return float(erfc(abs(s) / math.sqrt(bits.size) / math.sqrt(2)))


def sp800_22_runs_p(bits: np.ndarray) -> float:
    n = bits.size
    pi = bits.mean()
    if abs(pi - 0.5) >= 2 / math.sqrt(n):
        return 0.0
    runs = 1 + int(np.count_nonzero(bits[1:] != bits[:-1]))
    return float(erfc(abs(runs - 2 * n * pi * (1 - pi)) / (2 * math.sqrt(2 * n) * pi * (1 - pi))))


def compare(first: np.ndarray, second: np.ndarray, wu: dict) -> dict:
    n_value, u_value = npcr(first, second), uaci(first, second)
    return {"npcr": n_value, "uaci": u_value,
            "distinct_xor_values": int(len(np.unique((first ^ second)[(first ^ second) != 0]))),
            "wu_npcr_pass": n_value >= wu["npcr_min"],
            "wu_uaci_pass": wu["uaci_low"] <= u_value <= wu["uaci_high"],
            "wu_joint_pass": n_value >= wu["npcr_min"] and wu["uaci_low"] <= u_value <= wu["uaci_high"]}


# --------------------------------------------------------------------------- experiments
def e1_attack(log) -> list[dict]:
    rows = []
    for size, trials in ((32, 20), (64, 20), (128, 20), (256, 5)):
        victims = [entry["image"] for entry in dataset(size) if entry["kind"] == "real"]
        for scheme in ALL_SCHEMES:
            modes = ["learn"] + (["public_arnold"] if scheme == "D" else [])
            for mode in modes:
                for trial in range(trials):
                    key, nonce = test_key(trial, "e1-key"), test_nonce(trial, "e1-nonce")
                    oracle = fixed_nonce_oracle(scheme, key, nonce)
                    victim = victims[trial % len(victims)]
                    started = time.perf_counter()
                    row = {"experiment": "E1", "scheme": scheme, "size": size, "permutation_mode": mode,
                           "trial": trial, "victim_image": trial % len(victims)}
                    try:
                        permutation = "learn" if mode == "learn" else (
                            lambda index: arnold_scramble(index, research_config(size).arnold_iterations))
                        recovered = recover(oracle, size, index_permutation=permutation)
                        target = oracle(victim)          # victim ciphertext under the reused nonce
                        plain = recovered.decrypt(target)
                        row.update({"model_applies": True, "chosen_plaintexts": recovered.queries,
                                    "recovered_dense_scalar": recovered.scalar,
                                    "victim_exact_recovery": bool(np.array_equal(plain, victim)),
                                    "victim_byte_accuracy": float(np.mean(plain == victim))})
                    except ModelMismatch as exc:
                        row.update({"model_applies": False, "chosen_plaintexts": None,
                                    "recovered_dense_scalar": None, "victim_exact_recovery": False,
                                    "victim_byte_accuracy": None, "mismatch_reason": str(exc)})
                    row["attack_seconds"] = time.perf_counter() - started
                    rows.append(row)
            log(f"E1 size={size} scheme={scheme} done")
    return rows


def e2_structure(log) -> list[dict]:
    rows = []
    for scheme in ALL_SCHEMES:
        for key_index in range(10):
            key, nonce = test_key(key_index, "e2-key"), test_nonce(key_index, "e2-nonce")
            oracle = fixed_nonce_oracle(scheme, key, nonce)
            residuals = affine_residuals(oracle, EVAL_SIZE, 20, np.random.default_rng(MASTER_SEED + key_index))
            row = {"experiment": "E2", "scheme": scheme, "key_index": key_index, "size": EVAL_SIZE,
                   "affine_quadruples": 20, "nonzero_affine_residuals": residuals}
            if key_index < 3:
                base = np.random.default_rng(key_index).integers(0, 256, (32, 32), dtype=np.uint8)
                positions = np.random.default_rng(key_index + 100).choice(32 * 32, 16, replace=False)
                profile = single_bit_difference_profile(fixed_nonce_oracle(scheme, key, nonce), 32, base, positions)
                row.update({f"profile32_{name}": value for name, value in profile.items()})
            rows.append(row)
        log(f"E2 scheme={scheme} done")
    return rows


def e3_differential(log) -> list[dict]:
    rows = []
    entries = dataset(EVAL_SIZE)
    wu = wu_critical_values(EVAL_SIZE * EVAL_SIZE)
    centre = (EVAL_SIZE // 2, EVAL_SIZE // 2)
    for scheme in ALL_SCHEMES:
        for index, entry in enumerate(entries):
            key, nonce = test_key(index, "e3-key"), test_nonce(index, "e3-nonce")
            base = encrypt(scheme, entry["image"], key, nonce).ciphertext
            for delta in (1, 128):
                changed_image = entry["image"].copy()
                changed_image[centre] ^= np.uint8(delta)
                for policy in ("same_nonce", "fresh_nonce"):
                    other_nonce = nonce if policy == "same_nonce" else test_nonce(index, f"e3-fresh-{delta}")
                    changed = encrypt(scheme, changed_image, key, other_nonce).ciphertext
                    rows.append({"experiment": "E3", "scheme": scheme, "image_id": entry["image_id"],
                                 "kind": entry["kind"], "xor_delta": delta, "nonce_policy": policy,
                                 **compare(base, changed, wu)})
        log(f"E3 scheme={scheme} done")
    return rows


def e4_statistics(log) -> list[dict]:
    rows = []
    entries = dataset(EVAL_SIZE)
    for scheme in ALL_SCHEMES:
        for index, entry in enumerate(entries):
            for repetition in range(3):
                key = test_key(index, "e4-key")
                nonce = test_nonce(index * 10 + repetition, "e4-nonce")
                cipher = encrypt(scheme, entry["image"], key, nonce).ciphertext
                bits = np.unpackbits(cipher.reshape(-1))
                correlations = neighboring_correlations(cipher)
                rows.append({"experiment": "E4", "scheme": scheme, "image_id": entry["image_id"],
                             "kind": entry["kind"], "repetition": repetition,
                             "entropy_bits": entropy(cipher),
                             **{f"corr_{k}": v for k, v in correlations.items()},
                             "chi2_histogram_p": float(chisquare(np.bincount(cipher.reshape(-1), minlength=256)).pvalue),
                             "sp800_22_frequency_p": sp800_22_frequency_p(bits),
                             "sp800_22_runs_p": sp800_22_runs_p(bits)})
        log(f"E4 scheme={scheme} done")
    return rows


def e5_key_sensitivity(log) -> list[dict]:
    rows = []
    real = [entry for entry in dataset(EVAL_SIZE) if entry["kind"] == "real"]
    wu = wu_critical_values(EVAL_SIZE * EVAL_SIZE)
    for scheme in ALL_SCHEMES:
        for index, entry in enumerate(real):
            key, nonce = test_key(index, "e5-key"), test_nonce(index, "e5-nonce")
            base = encrypt(scheme, entry["image"], key, nonce).ciphertext
            for bit in range(0, 256, 17):
                flipped = bytearray(key)
                flipped[bit // 8] ^= 1 << (bit % 8)
                other = encrypt(scheme, entry["image"], bytes(flipped), nonce).ciphertext
                rows.append({"experiment": "E5", "scheme": scheme, "image_id": entry["image_id"],
                             "key_bit": bit, **compare(base, other, wu)})
        log(f"E5 scheme={scheme} done")
    return rows


def _tamper_cases(artifact: Artifact, rng: np.random.Generator):
    for trial in range(50):
        cipher = artifact.ciphertext.copy()
        cipher.flat[int(rng.integers(cipher.size))] ^= np.uint8(1 << int(rng.integers(8)))
        yield "ciphertext_bit_flip", Artifact(artifact.scheme, cipher, artifact.nonce, artifact.tag, artifact.metadata), None
    for trial in range(20):
        tag = bytearray(artifact.tag)
        tag[int(rng.integers(len(tag)))] ^= 1 << int(rng.integers(8))
        yield "tag_bit_flip", Artifact(artifact.scheme, artifact.ciphertext, artifact.nonce, bytes(tag), artifact.metadata), None
    nonce = bytearray(artifact.nonce)
    nonce[0] ^= 1
    yield "nonce_change", Artifact(artifact.scheme, artifact.ciphertext, bytes(nonce), artifact.tag, artifact.metadata), None
    yield "truncated_tag", Artifact(artifact.scheme, artifact.ciphertext, artifact.nonce, artifact.tag[:-1], artifact.metadata), None
    yield "wrong_key", artifact, bytes(32)
    if artifact.scheme in QCRYPT_LABELS:
        for field in ("x0", "r", "transient", "chaotic_seed", "arnold_iterations", "algorithm_version"):
            metadata = dict(artifact.metadata)
            value = metadata[field]
            metadata[field] = value + "-x" if isinstance(value, str) else (value + 1 if isinstance(value, int) else value + 1e-3)
            yield f"metadata_{field}", Artifact(artifact.scheme, artifact.ciphertext, artifact.nonce, artifact.tag, metadata), None
        yield "configuration_relabel", Artifact("B" if artifact.scheme != "B" else "C", artifact.ciphertext,
                                                artifact.nonce, artifact.tag, artifact.metadata), None
    else:
        other = "AES-256-GCM-SIV" if artifact.scheme == "AES-256-GCM" else "AES-256-GCM"
        yield "scheme_relabel_in_aad", Artifact(other, artifact.ciphertext, artifact.nonce, artifact.tag, artifact.metadata), None


def e6_tamper(log) -> list[dict]:
    rows = []
    real = [entry for entry in dataset(EVAL_SIZE) if entry["kind"] == "real"][:3]
    for scheme in ALL_SCHEMES:
        counts: dict[str, list[int]] = {}
        for index, entry in enumerate(real):
            key, nonce = test_key(index, "e6-key"), test_nonce(index, "e6-nonce")
            artifact = encrypt(scheme, entry["image"], key, nonce)
            rng = np.random.default_rng(MASTER_SEED + index)
            for case, modified, key_override in _tamper_cases(artifact, rng):
                try:
                    decrypt(modified, key_override or key)
                    rejected = 0
                except (AuthenticationError, ValueError):
                    rejected = 1
                counts.setdefault(case, []).append(rejected)
        for case, values in counts.items():
            rows.append({"experiment": "E6", "scheme": scheme, "case": case, "trials": len(values),
                         "rejected": int(sum(values)), "rejection_rate": sum(values) / len(values)})
        log(f"E6 scheme={scheme} done")
    return rows


def e7_performance(log) -> list[dict]:
    rows = []
    for size in (64, 128, 256, 512):
        image = np.random.default_rng(size).integers(0, 256, (size, size), dtype=np.uint8)
        key, nonce = test_key(size, "e7-key"), test_nonce(size, "e7-nonce")
        for scheme in ALL_SCHEMES:
            for _ in range(3):                                   # warm-up
                decrypt(encrypt(scheme, image, key, nonce), key)
            enc_ms, dec_ms = [], []
            for _ in range(15):
                started = time.perf_counter_ns()
                artifact = encrypt(scheme, image, key, nonce)
                enc_ms.append((time.perf_counter_ns() - started) / 1e6)
                started = time.perf_counter_ns()
                decrypt(artifact, key)
                dec_ms.append((time.perf_counter_ns() - started) / 1e6)
            tracemalloc.start()
            decrypt(encrypt(scheme, image, key, nonce), key)
            _, peak = tracemalloc.get_traced_memory()
            tracemalloc.stop()
            enc, dec = np.asarray(enc_ms), np.asarray(dec_ms)
            rows.append({"experiment": "E7", "scheme": scheme, "size": size, "bytes": image.size,
                         "repetitions": 15,
                         "encrypt_ms_median": float(np.median(enc)), "encrypt_ms_iqr": float(np.subtract(*np.percentile(enc, [75, 25]))),
                         "decrypt_ms_median": float(np.median(dec)), "decrypt_ms_iqr": float(np.subtract(*np.percentile(dec, [75, 25]))),
                         "encrypt_MB_per_s": image.size / 1e6 / (np.median(enc) / 1e3),
                         "peak_traced_memory_MB_roundtrip": peak / 1e6})
        log(f"E7 size={size} done")
    return rows


def e8_seedspace(log) -> list[dict]:
    row = {"experiment": "E8", **stream_seed_entropy_upper_bound_bits(),
           **symmetry_and_seed_collisions(1000, np.random.default_rng(MASTER_SEED))}
    log("E8 done")
    return [row]


# --------------------------------------------------------------------------- provenance / io
def _git(*args: str) -> str:
    try:
        return subprocess.run(["git", *args], cwd=REPO_ROOT, capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


def provenance() -> dict:
    import cryptography
    import scipy
    files = sorted({path for pattern in SOURCE_GLOBS for path in REPO_ROOT.glob(pattern)})
    return {
        "captured_utc": datetime.now(timezone.utc).isoformat(),
        "master_seed": MASTER_SEED,
        "key_policy": "public SHA-256-derived test keys/nonces (see derived_bytes); not the private Phase-6 key",
        "git_head": _git("rev-parse", "HEAD"), "git_branch": _git("branch", "--show-current"),
        "git_dirty_paths": _git("status", "--porcelain").splitlines(),
        "source_sha256": {str(path.relative_to(REPO_ROOT)).replace("\\", "/"): hashlib.sha256(path.read_bytes()).hexdigest()
                          for path in files},
        "dataset": {"directory": "experiments/real-input-7",
                    "extra_image_dirs": [str(Path(d)).replace("\\", "/") for d in EXTRA_IMAGE_DIRS],
                    "independent_real_images": sum(1 for e in dataset(16) if e["kind"] == "real"),
                    "synthetic_images": len(synthetic_images(8)),
                    "note": "synthetic images are structured probes, not independent natural-image samples"},
        "host": {"os": platform.platform(), "cpu": _cpu_model(), "python": platform.python_version()},
        "versions": {"numpy": np.__version__, "opencv": cv2.__version__, "scipy": scipy.__version__,
                     "cryptography": cryptography.__version__},
        "wu_critical_values_n16384": wu_critical_values(EVAL_SIZE * EVAL_SIZE),
    }


def write_csv(path: Path, rows: list[dict]) -> None:
    fields: list[str] = []
    for row in rows:
        fields.extend(key for key in row if key not in fields)
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


EXPERIMENTS = {"E1_attack_recovery": e1_attack, "E2_structure": e2_structure,
               "E3_differential_policy": e3_differential, "E4_statistics": e4_statistics,
               "E5_key_sensitivity": e5_key_sensitivity, "E6_tamper": e6_tamper,
               "E7_performance": e7_performance, "E8_seedspace": e8_seedspace}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--only", nargs="*", choices=sorted(EXPERIMENTS))
    parser.add_argument("--extra-image-dir", type=Path, action="append", default=[],
                        help="additional real-image directory, deduplicated by decoded content")
    args = parser.parse_args()
    EXTRA_IMAGE_DIRS.extend(args.extra_image_dir)
    output = args.output_dir
    if output.exists():
        raise SystemExit(f"refusing to overwrite existing results directory: {output}")
    output.mkdir(parents=True)
    log_path = output / "run.log"

    def log(message: str) -> None:
        line = f"{datetime.now(timezone.utc).isoformat()} {message}"
        print(line, flush=True)
        with log_path.open("a", encoding="utf-8") as handle:
            handle.write(line + "\n")

    (output / "run_metadata.json").write_text(json.dumps(provenance(), indent=2), encoding="utf-8")
    for name, experiment in EXPERIMENTS.items():
        if args.only and name not in args.only:
            continue
        started = time.perf_counter()
        rows = experiment(log)
        write_csv(output / f"{name}.csv", rows)
        log(f"{name}: {len(rows)} rows in {time.perf_counter() - started:.1f}s")
    log("complete")


if __name__ == "__main__":
    main()
