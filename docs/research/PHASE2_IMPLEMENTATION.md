# Phase 2 implementation: reproducibility foundation

## Scope of the first slice

The Phase 2 plan is preliminary. Its first concrete treatment is reproducible
evaluation instrumentation: bind a future result bundle to a clean committed
source tree, declared runtime environment, and explicit dataset manifest. This
does not change the cipher, establish security, or claim a new sharing scheme.

`experiments/phase2_provenance.py` captures the commit and Git tree hashes,
branch/tag, operating system, CPU model, logical CPU count, required package
versions, original input-file SHA-256 hashes, decoded-content duplicate groups,
and preprocessing manifest. It refuses to capture provenance from a dirty
worktree and refuses to overwrite an existing report. It does not read or
generate an experiment key.

## Capture command

After this implementation is committed on a clean worktree, run from the
repository root:

```text
python -m experiments.phase2_provenance
```

The default report path is `paper1_evidence/phase2/run_provenance.json`. Use
`--repo`, `--image-dir`, and `--output` to select explicit locations. Capture
the report immediately before the associated experiment and keep it in the
same evidence bundle as that experiment's raw outputs. The run ID is the
bundle-level link; this initial slice does not yet orchestrate Phase 6 or
instrument peak memory.

## Still to implement

- An orchestration wrapper that copies this provenance into each new result
  bundle and records the exact command and run parameters without capturing
  secret values.
- Stage-level peak-memory measurement, if retained as a Phase 2 research
  question. The existing runner reports timing but does not measure peak
  memory.
- A predeclared treatment or ablation if Phase 2 is intended to claim a new
  algorithmic contribution. No visual-cryptography extension is assumed.
- Validation and retained logs before reporting any Phase 2 results.
