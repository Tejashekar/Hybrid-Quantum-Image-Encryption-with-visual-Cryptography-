# paper2-v2-kodak results

This directory replicates E3–E5 on **29 independent real images**: the 5 unique images in `experiments/real-input-7` plus the 24 Kodak Lossless True Color images in `experiments/kodak-24`. It also includes the 15 synthetic probes, which are not counted as independent.

```
python -m experiments.paper2_evaluation --output-dir experiments/results/paper2-v2-kodak \
    --extra-image-dir experiments/kodak-24 \
    --only E3_differential_policy E4_statistics E5_key_sensitivity
python -m experiments.paper2_aggregate --results-dir experiments/results/paper2-v2-kodak --real-only
```

- **Kodak source and checksums** are in `experiments/manifests/kodak-24.json`. Images were downloaded on 2026-11-17 from r0k.us/graphics/kodak/ and preprocessed with the project protocol: centre-crop to 512×512 and resize to 128×128 gray. The licence terms were not verified; check them before redistributing the images.
- **Consistency:** the extra images are appended after the original 20, so those 20 keep their per-image test keys. Their rows here are identical to `paper2-v1`.
- **Keys and nonces** are public SHA-256-derived test values.
- **Summaries:** `aggregates-real-only/` restricts to the 29 real images (this is the version reported in `docs/research/PAPER2_EVALUATION.md`). `aggregates/` includes the synthetic probes as well.
- These statistics are diagnostics, not security proofs.
