"""Capture source, dataset, and environment provenance before a Phase 2 run.

This utility performs no encryption and never loads or generates a key. It
requires a clean Git worktree so the recorded commit and tree identify the
source snapshot used for the subsequent experiment.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import platform
import subprocess
import uuid

from experiments.dataset_manifest import build_dataset_manifest


PACKAGE_DISTRIBUTIONS = {
    "numpy": "numpy",
    "opencv": "opencv-python",
    "scipy": "scipy",
    "flask": "Flask",
    "cryptography": "cryptography",
    "qiskit": "qiskit",
}


def _git(root: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", "-C", str(root), *args],
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    return result.stdout.strip()


def _cpu_model() -> str | None:
    model = platform.processor().strip()
    if model:
        return model
    if platform.system() == "Windows":
        try:
            import winreg

            with winreg.OpenKey(
                winreg.HKEY_LOCAL_MACHINE,
                r"HARDWARE\DESCRIPTION\System\CentralProcessor\0",
            ) as key:
                return str(winreg.QueryValueEx(key, "ProcessorNameString")[0]).strip()
        except (OSError, ImportError):
            return None
    return None


def _package_versions() -> dict[str, str | None]:
    versions: dict[str, str | None] = {"python": platform.python_version()}
    for display_name, distribution in PACKAGE_DISTRIBUTIONS.items():
        try:
            versions[display_name] = importlib.metadata.version(distribution)
        except importlib.metadata.PackageNotFoundError:
            versions[display_name] = None
    return versions


def _dataset_files(image_dir: Path, repo_root: Path) -> dict:
    manifest = build_dataset_manifest(image_dir)
    files = []
    for path in sorted((item for item in image_dir.iterdir() if item.is_file()), key=lambda item: item.name.casefold()):
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        files.append({"filename": path.name, "bytes": path.stat().st_size, "sha256": digest})
    try:
        location = image_dir.resolve().relative_to(repo_root.resolve()).as_posix()
    except ValueError:
        location = f"external-data/{image_dir.name}"
    manifest["dataset_location"] = location
    manifest["original_file_hash_method"] = "SHA-256 over original file bytes"
    manifest["files"] = files
    return manifest


def collect_provenance(repo_root: Path, image_dir: Path) -> dict:
    repo_root = repo_root.resolve()
    image_dir = image_dir.resolve()
    dirty = _git(repo_root, "status", "--porcelain")
    if dirty:
        raise RuntimeError(
            "Refusing provenance capture: Git worktree is not clean. "
            "Commit or otherwise resolve changes, then capture before running experiments."
        )

    try:
        exact_tag: str | None = _git(repo_root, "describe", "--tags", "--exact-match")
    except subprocess.CalledProcessError:
        exact_tag = None

    return {
        "schema_version": 1,
        "run_id": str(uuid.uuid4()),
        "captured_utc": datetime.now(timezone.utc).isoformat(),
        "source": {
            "commit": _git(repo_root, "rev-parse", "HEAD"),
            "git_tree": _git(repo_root, "rev-parse", "HEAD^{tree}"),
            "branch": _git(repo_root, "branch", "--show-current"),
            "exact_tag_at_head": exact_tag,
            "worktree": "clean",
            "hash_scope": "Git tree object for the committed source snapshot",
        },
        "environment": {
            "os": {
                "system": platform.system(),
                "release": platform.release(),
                "version": platform.version(),
                "machine": platform.machine(),
            },
            "cpu_model": _cpu_model(),
            "logical_cpu_count": os.cpu_count(),
            "versions": _package_versions(),
        },
        "dataset": _dataset_files(image_dir, repo_root),
        "secrets": "No key was read, generated, or stored by this provenance utility.",
    }


def write_provenance(repo_root: Path, image_dir: Path, output: Path) -> dict:
    output = output.resolve()
    if output.exists():
        raise FileExistsError(f"Refusing to overwrite provenance file: {output}")
    report = collect_provenance(repo_root, image_dir)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--image-dir", type=Path, default=Path("experiments/real-input-7"))
    parser.add_argument("--output", type=Path, default=Path("paper1_evidence/phase2/run_provenance.json"))
    args = parser.parse_args()
    repo_root = args.repo.resolve()
    image_dir = args.image_dir if args.image_dir.is_absolute() else repo_root / args.image_dir
    output = args.output if args.output.is_absolute() else repo_root / args.output
    report = write_provenance(repo_root, image_dir, output)
    print(json.dumps({"run_id": report["run_id"], "output": str(args.output), "source": report["source"]}, indent=2))


if __name__ == "__main__":
    main()
