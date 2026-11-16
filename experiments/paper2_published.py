"""E9: apply the generic recovery attack to published quantum image ciphers.

Currently: NEQRX / Liang-Tao-Zhou GAT+LM (see research/published_schemes.py).
The scheme has no nonce, so the chosen-plaintext oracle is its normal use.
Keys are public SHA-256-derived test keys. Writes a NEW directory only.

    python -m experiments.paper2_published --output-dir experiments/results/paper2-published-v1
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import platform
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from experiments.dataset_manifest import unique_dataset_records
from experiments.paper2_evaluation import DATASET_DIR, REPO_ROOT, _git
from research.attack import ModelMismatch, recover
from research.published_schemes import neqrx_encrypt, random_neqrx_key


def run(output: Path) -> list[dict]:
    rows = []
    for size, trials in ((32, 20), (64, 20), (128, 20), (256, 20)):
        victims = [record["processed"] for record in unique_dataset_records(DATASET_DIR, target_size=size)]
        for trial in range(trials):
            key = random_neqrx_key(size, "e9", trial)
            oracle = lambda image, key=key: neqrx_encrypt(image, key)
            victim = victims[trial % len(victims)]
            started = time.perf_counter()
            row = {"experiment": "E9", "scheme": "NEQRX/GAT+LM", "size": size, "trial": trial,
                   "key_s": key.s, "key_t": key.t, "key_P": key.P, "key_Q": key.Q,
                   "key_L0": key.L0, "key_mu": key.mu, "victim_image": trial % len(victims)}
            try:
                recovered = recover(oracle, size)
                plain = recovered.decrypt(oracle(victim))
                row.update({"model_applies": True, "chosen_plaintexts": recovered.queries,
                            "dense_layer": "identity" if recovered.scalar is None else recovered.scalar,
                            "victim_exact_recovery": bool(np.array_equal(plain, victim))})
            except ModelMismatch as exc:
                row.update({"model_applies": False, "victim_exact_recovery": False, "mismatch_reason": str(exc)})
            row["attack_seconds"] = time.perf_counter() - started
            rows.append(row)
    return rows


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output-dir", type=Path, default=REPO_ROOT / "experiments/results/paper2-published-v1")
    output = parser.parse_args().output_dir
    if output.exists():
        raise SystemExit(f"refusing to overwrite existing results directory: {output}")
    output.mkdir(parents=True)
    rows = run(output)
    with (output / "E9_published_recovery.csv").open("w", newline="", encoding="utf-8") as handle:
        fields = list(dict.fromkeys(key for row in rows for key in row))
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)
    sources = ["research/published_schemes.py", "research/attack.py", "experiments/paper2_published.py"]
    metadata = {
        "captured_utc": datetime.now(timezone.utc).isoformat(),
        "git_head": _git("rev-parse", "HEAD"), "git_dirty_paths": _git("status", "--porcelain").splitlines(),
        "source_sha256": {path: hashlib.sha256((REPO_ROOT / path).read_bytes()).hexdigest() for path in sources},
        "scheme_reference": "NEQRX arXiv:2204.07996v3 (Algorithms 2-3, Eq. 3); Liang, Tao & Zhou, QIP 15 (2016)",
        "faithfulness_check": "reproduces the paper's worked example [255,0,200,100] -> [213,37,237,78]",
        "key_policy": "public SHA-256-derived test keys (random_neqrx_key); no nonce exists in the scheme",
        "host": {"os": platform.platform(), "python": platform.python_version()},
    }
    (output / "run_metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    summary: dict = {}
    for row in rows:
        entry = summary.setdefault(row["size"], {"trials": 0, "exact": 0, "queries": set()})
        entry["trials"] += 1
        entry["exact"] += int(row["victim_exact_recovery"])
        entry["queries"].add(row.get("chosen_plaintexts"))
    for size, entry in sorted(summary.items()):
        print(f"N={size}: exact {entry['exact']}/{entry['trials']}, chosen plaintexts {sorted(q for q in entry['queries'] if q)}")


if __name__ == "__main__":
    main()
