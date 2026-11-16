# paper2-v1 results

Produced by `python -m experiments.paper2_evaluation --output-dir experiments/results/paper2-v1` on 2026-11-16. Aggregates, tables and figures were produced by `python -m experiments.paper2_aggregate`. The methodology and interpretation are in `docs/research/PAPER2_EVALUATION.md`.

| File | Experiment |
|---|---|
| `E1_attack_recovery.csv` | Nonce-reuse chosen-plaintext recovery |
| `E2_structure.csv` | Affine residuals and single-bit difference profile |
| `E3_differential_policy.csv` | NPCR/UACI/Wu under same-nonce vs fresh-nonce policies |
| `E4_statistics.csv` | Unique-nonce ciphertext diagnostics |
| `E5_key_sensitivity.csv` | Single key-bit flips |
| `E6_tamper.csv` | Authentication rejection |
| `E7_performance.csv` | Timing, throughput, peak traced memory |
| `E8_seedspace.csv` | Logistic seed-entropy bound and collision checks |
| `run_metadata.json` | Git HEAD, dirty paths, SHA-256 of every source file, host, versions, Wu critical values |
| `aggregates/` | Summary CSVs, `TABLES.md`, figures (PNG and PDF) |

- **Keys and nonces** are public SHA-256-derived test values (master seed 20261116), not the private Phase-6 key.
- **Dataset:** 5 independent real images from `experiments/real-input-7` (7 files, 5 unique contents) plus 15 synthetic structured probes. The synthetic probes are not independent samples.
- **Reproducibility check:** a full rerun of E1–E6 and E8 into a separate directory matched every non-timing column of this run exactly.
- **Caveat:** the tree was dirty at run time (see `git_dirty_paths`). The source hashes in `run_metadata.json` identify the exact code used.
- These statistics are diagnostics, not security proofs.
