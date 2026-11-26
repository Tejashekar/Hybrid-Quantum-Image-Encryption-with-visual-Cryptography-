"""Paper 1 (Phase 1): quantitative validation of configuration E (D + GF(2^8) k-of-n sharing).

Uses the same 29 independent real images (real-input-7 unique + Kodak-24) and the same
public SHA-256-derived test keys as experiments/paper2_evaluation.py.

  python -m experiments.paper1_sharing --output-dir experiments/results/paper1-v6-sharing
"""
from __future__ import annotations

import argparse
import csv
import itertools
import json
import platform
import time
from pathlib import Path

import numpy as np

from experiments import paper2_evaluation as p2
from src.metrics import entropy, neighboring_correlations
from src.pipeline import ResearchPipelineConfig, encrypt_and_share, reconstruct_and_decrypt
from src.visual_cryptography import ImageShare

THRESHOLDS = [(2, 2), (2, 3), (3, 5), (3, 6)]
TAMPER_TRIALS_PER_IMAGE = 10


def corr(a, b):
    a = a.astype(float).ravel(); b = b.astype(float).ravel()
    return float(np.corrcoef(a, b)[0, 1])


def rejects(fn):
    try:
        fn()
    except Exception as exc:  # authentication / validation failure
        return True, f"{type(exc).__name__}: {str(exc)[:60]}"
    return False, ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--output-dir", required=True)
    ap.add_argument("--threshold", default=None, help="k,n to run a single threshold")
    args = ap.parse_args()
    out = Path(args.output_dir)
    if out.exists():
        raise SystemExit(f"refusing to overwrite {out}")
    out.mkdir(parents=True)
    p2.EXTRA_IMAGE_DIRS.append(p2.REPO_ROOT / "experiments" / "kodak-24")
    rows_all = p2.dataset(128)
    real = [(i, r) for i, r in enumerate(rows_all) if r["independent"]]
    assert len(real) == 29, len(real)
    rng = np.random.default_rng(20261119)
    per_row, summary = [], {}
    todo = THRESHOLDS if args.threshold is None else [tuple(int(v) for v in args.threshold.split(","))]
    for (k, n) in todo:
        cfg = ResearchPipelineConfig(image_shape=(128, 128), threshold_k=k, threshold_n=n)
        s = {"images": 0, "subsets": 0, "subsets_exact": 0, "kminus1_forged_rejected": 0, "kminus1_trials": 0,
             "tamper_trials": 0, "tamper_rejected": 0, "substitution_trials": 0, "substitution_rejected": 0,
             "pixel_values_possible_with_k_minus_1": [], "share_entropy": [], "share_corr_plain_abs": [],
             "share_corr_cipher_abs": [], "share_adj_corr_h_abs": [], "share_ms": [], "reconstruct_ms": [],
             "reject_exception_types": set()}
        prev_bundle = None
        for idx, row in real:
            img = row["image"]
            key = p2.test_key(idx); nonce = p2.test_nonce(idx)
            t = time.perf_counter(); bundle = encrypt_and_share(img, cfg, key, nonce=nonce); t1 = time.perf_counter()
            shares, meta = bundle.shares, bundle.metadata
            # ciphertext for statistics: reconstruct from first k
            from src.visual_cryptography import reconstruct_from_shares
            cipher = reconstruct_from_shares(shares[:k], k, n)
            s["share_ms"].append((t1 - t) * 1e3)
            s["images"] += 1
            for sh in shares:
                a = np.asarray(sh, dtype=np.uint8)
                s["share_entropy"].append(entropy(a))
                s["share_corr_plain_abs"].append(abs(corr(a, img)))
                if (k, n) != (2, 2) or True:
                    s["share_corr_cipher_abs"].append(abs(corr(a, cipher)))
                s["share_adj_corr_h_abs"].append(abs(float(neighboring_correlations(a)["horizontal"])))
            # every k-subset reconstructs exactly
            for sub in itertools.combinations(range(n), k):
                t = time.perf_counter()
                rec = reconstruct_and_decrypt([shares[j] for j in sub], cfg, key, meta)
                s["reconstruct_ms"].append((time.perf_counter() - t) * 1e3)
                s["subsets"] += 1
                s["subsets_exact"] += int(np.array_equal(rec, img))
            # k-1 genuine shares + one forged share (random bytes, valid index)
            for _ in range(3):
                pick = list(rng.choice(n, k, replace=False))
                forged_idx = int(getattr(shares[pick[-1]], "index", pick[-1] + 1))
                forged = ImageShare(rng.integers(0, 256, img.shape, dtype=np.uint8), forged_idx)
                ok, et = rejects(lambda: reconstruct_and_decrypt([shares[j] for j in pick[:-1]] + [forged], cfg, key, meta))
                s["kminus1_trials"] += 1; s["kminus1_forged_rejected"] += int(ok); s["reject_exception_types"].add(et)
            # information-theoretic check at one pixel: with k-1 shares fixed, the missing share value
            # ranges over 256 values and so does the reconstructed ciphertext pixel
            pick = list(range(k))
            vals = set()
            yy, xx = int(rng.integers(0, 128)), int(rng.integers(0, 128))
            for g in range(256):
                tmp = [np.asarray(shares[j], dtype=np.uint8)[yy:yy + 1, xx:xx + 1] for j in pick]
                tmp = [ImageShare(v.copy(), int(getattr(shares[j], "index", j + 1))) for v, j in zip(tmp, pick)]
                tmp[-1][0, 0] = g
                vals.add(int(reconstruct_from_shares(tmp, k, n)[0, 0]))
            s["pixel_values_possible_with_k_minus_1"].append(len(vals))
            # single-byte tamper in one share of a valid subset
            for _ in range(TAMPER_TRIALS_PER_IMAGE):
                pick = list(rng.choice(n, k, replace=False))
                sel = [ImageShare(np.asarray(shares[j], dtype=np.uint8).copy(), int(getattr(shares[j], "index", j + 1))) for j in pick]
                victim = int(rng.integers(0, k)); y, x = rng.integers(0, 128, 2)
                sel[victim][y, x] ^= np.uint8(rng.integers(1, 256))
                ok, et = rejects(lambda: reconstruct_and_decrypt(sel, cfg, key, meta))
                s["tamper_trials"] += 1; s["tamper_rejected"] += int(ok); s["reject_exception_types"].add(et)
            # substitution: one share replaced by the same-index share of another image's bundle
            if prev_bundle is not None:
                pick = list(range(k))
                sel = [shares[j] for j in pick[:-1]] + [prev_bundle.shares[pick[-1]]]
                ok, et = rejects(lambda: reconstruct_and_decrypt(sel, cfg, key, meta))
                s["substitution_trials"] += 1; s["substitution_rejected"] += int(ok); s["reject_exception_types"].add(et)
            prev_bundle = bundle
            if idx == real[-1][0] and (k, n) == (3, 5):
                np.save(out / "fig_plain.npy", img); np.save(out / "fig_cipher.npy", cipher)
                np.save(out / "fig_shares.npy", np.stack([np.asarray(x, dtype=np.uint8) for x in shares]))
        res = {}
        for key_, v in s.items():
            if isinstance(v, list) and v and isinstance(v[0], (int, float)):
                arr = np.asarray(v, float)
                res[key_] = {"mean": float(arr.mean()), "min": float(arr.min()), "max": float(arr.max()),
                             "median": float(np.median(arr))}
            elif isinstance(v, set):
                res[key_] = sorted(v)
            else:
                res[key_] = v
        res["storage_bytes_per_share"] = 128 * 128
        res["storage_expansion_vs_ciphertext"] = n
        summary[f"({k},{n})"] = res
        print((k, n), json.dumps({a: b for a, b in res.items() if not isinstance(b, dict)}), flush=True)
    meta = {"captured": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "git_head": p2._git("rev-parse", "HEAD"),
            "python": platform.python_version(), "platform": platform.platform(),
            "images": 29, "keys": "public SHA-256 test keys from paper2_evaluation.test_key(index)"}
    json.dump({"metadata": meta, "summary": summary}, open(out / "summary.json", "w"), indent=1)
    print("DONE")


if __name__ == "__main__":
    main()
