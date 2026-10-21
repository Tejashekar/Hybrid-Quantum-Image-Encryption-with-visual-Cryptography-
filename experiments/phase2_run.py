"""Run the Phase 6 evaluation as a provenance-linked Phase 2 evidence bundle.

The wrapper records the exact runner command and fixed protocol, copies the
source/dataset provenance into a fresh bundle, and captures combined
stdout/stderr. It never reads, generates, or stores the experiment key.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import subprocess
import sys

from experiments.phase6_security import (
    CONFIGURATIONS,
    DATASET_DIR,
    KEY_BIT_POSITIONS,
    PLAINTEXT_DELTAS,
    REPETITIONS,
)


REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PROVENANCE = Path("paper1_evidence/phase2/run_provenance.json")
DEFAULT_BUNDLE_ROOT = Path("paper1_evidence/phase2/runs")


def _git(*args: str) -> str:
    result = subprocess.run(
        ["git", "-C", str(REPO_ROOT), *args],
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    return result.stdout.strip()


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def run_bundle(
    *,
    provenance_path: Path = DEFAULT_PROVENANCE,
    bundle_root: Path = DEFAULT_BUNDLE_ROOT,
    image_dir: Path = DATASET_DIR,
    seed: int = 20261008,
) -> dict:
    provenance_path = provenance_path.resolve()
    bundle_root = bundle_root.resolve()
    image_dir = image_dir.resolve()

    if not provenance_path.is_file():
        raise FileNotFoundError(f"Provenance file not found: {provenance_path}")
    provenance_bytes = provenance_path.read_bytes()
    provenance = json.loads(provenance_bytes)
    if provenance.get("source", {}).get("worktree") != "clean":
        raise ValueError("Provenance does not identify a clean source worktree")

    dirty = _git("status", "--porcelain")
    if dirty:
        raise RuntimeError("Refusing to run: Git worktree is not clean")
    current_commit = _git("rev-parse", "HEAD")
    recorded_commit = provenance.get("source", {}).get("commit")
    if current_commit != recorded_commit:
        raise RuntimeError(
            "Provenance commit does not match current HEAD; commit the wrapper, "
            "capture fresh provenance, then retry"
        )

    dataset = provenance.get("dataset", {})
    recorded_dataset_path = dataset.get("dataset_location")
    try:
        current_dataset_path = image_dir.relative_to(REPO_ROOT).as_posix()
    except ValueError:
        current_dataset_path = f"external-data/{image_dir.name}"
    if recorded_dataset_path != current_dataset_path:
        raise RuntimeError(
            "Provenance dataset path does not match --image-dir; capture fresh "
            "provenance for this dataset"
        )
    expected_files = dataset.get("files")
    if not isinstance(expected_files, list):
        raise ValueError("Provenance dataset record is missing original-file hashes")
    current_files = []
    for path in sorted((item for item in image_dir.iterdir() if item.is_file()), key=lambda item: item.name.casefold()):
        contents = path.read_bytes()
        current_files.append({
            "filename": path.name,
            "bytes": len(contents),
            "sha256": hashlib.sha256(contents).hexdigest(),
        })
    if current_files != expected_files:
        raise RuntimeError(
            "Dataset files or hashes differ from provenance; capture fresh "
            "provenance before running"
        )

    run_id = provenance.get("run_id")
    if not run_id:
        raise ValueError("Provenance is missing run_id")
    bundle_dir = bundle_root / run_id
    if bundle_dir.exists():
        raise FileExistsError(f"Refusing to overwrite evidence bundle: {bundle_dir}")
    results_dir = bundle_dir / "results"
    bundle_dir.mkdir(parents=True)
    (bundle_dir / "run_provenance.json").write_bytes(provenance_bytes)

    command = [
        sys.executable,
        "-m",
        "experiments.phase6_security",
        "--output-dir",
        str(results_dir),
        "--image-dir",
        str(image_dir),
        "--seed",
        str(seed),
    ]
    parameters = {
        "schema_version": 1,
        "run_id": run_id,
        "started_utc": _utc_now(),
        "source_commit": current_commit,
        "source_tree": provenance.get("source", {}).get("git_tree"),
        "provenance_file": "run_provenance.json",
        "provenance_sha256": hashlib.sha256(provenance_bytes).hexdigest(),
        "dataset_path": current_dataset_path,
        "runner": "experiments.phase6_security",
        "command": command,
        "protocol": {
            "configurations": [
                label if label != "E" else f"E_{k}_of_{n}"
                for label, k, n in CONFIGURATIONS
            ],
            "timing_repetitions": REPETITIONS,
            "plaintext_deltas": list(PLAINTEXT_DELTAS),
            "key_bit_positions": list(KEY_BIT_POSITIONS),
            "seed": seed,
            "key_handling": "Loaded by the existing runner; key material is not recorded by this wrapper.",
        },
        "status": "running",
    }
    parameters_path = bundle_dir / "run_parameters.json"
    parameters_path.write_text(json.dumps(parameters, indent=2) + "\n", encoding="utf-8")

    log_path = bundle_dir / "run.log"
    try:
        with log_path.open("w", encoding="utf-8", newline="") as log_file:
            completed = subprocess.run(
                command,
                cwd=REPO_ROOT,
                stdout=log_file,
                stderr=subprocess.STDOUT,
                check=False,
            )
        parameters["finished_utc"] = _utc_now()
        parameters["exit_code"] = completed.returncode
        parameters["status"] = "completed" if completed.returncode == 0 else "failed"
    except BaseException as exc:
        parameters["finished_utc"] = _utc_now()
        parameters["status"] = "failed"
        parameters["error_type"] = type(exc).__name__
        parameters["error"] = str(exc)
        parameters_path.write_text(json.dumps(parameters, indent=2) + "\n", encoding="utf-8")
        raise
    finally:
        parameters_path.write_text(json.dumps(parameters, indent=2) + "\n", encoding="utf-8")

    if parameters.get("exit_code") != 0:
        raise subprocess.CalledProcessError(parameters["exit_code"], command)
    return {"run_id": run_id, "bundle_dir": str(bundle_dir), "results_dir": str(results_dir)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--provenance", type=Path, default=DEFAULT_PROVENANCE)
    parser.add_argument("--bundle-root", type=Path, default=DEFAULT_BUNDLE_ROOT)
    parser.add_argument("--image-dir", type=Path, default=DATASET_DIR)
    parser.add_argument("--seed", type=int, default=20261008)
    args = parser.parse_args()
    provenance_path = args.provenance if args.provenance.is_absolute() else REPO_ROOT / args.provenance
    bundle_root = args.bundle_root if args.bundle_root.is_absolute() else REPO_ROOT / args.bundle_root
    image_dir = args.image_dir if args.image_dir.is_absolute() else REPO_ROOT / args.image_dir
    result = run_bundle(
        provenance_path=provenance_path,
        bundle_root=bundle_root,
        image_dir=image_dir,
        seed=args.seed,
    )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
