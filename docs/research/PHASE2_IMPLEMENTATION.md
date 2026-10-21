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

`experiments/phase2_run.py` runs the existing Phase 6 evaluation into a new
bundle, after checking that the worktree, source commit, dataset path, and
original dataset-file hashes still match the provenance record. It copies the
provenance and records the command, fixed protocol parameters, exit status, and
combined stdout/stderr log. It does not read, generate, or record key material.

## Capture command

After the provenance utility and run wrapper are committed on a clean
worktree, capture fresh provenance from the resulting source tree. The earlier
`run_provenance.json` identifies the commit before the wrapper was added and
must not be used for a run under the newer commit. Since the collector refuses
to overwrite reports, choose a new output filename:

```text
python -m experiments.phase2_provenance --output paper1_evidence/phase2/run_provenance_phase2.json
```

Then run the wrapper using that report:

```text
python -m experiments.phase2_run --provenance paper1_evidence/phase2/run_provenance_phase2.json
```

The provenance collector defaults to `paper1_evidence/phase2/run_provenance.json`;
use `--repo`, `--image-dir`, and `--output` to select explicit locations. The
wrapper accepts `--provenance`, `--bundle-root`, `--image-dir`, and `--seed`.
Each bundle is created under `paper1_evidence/phase2/runs/<run_id>/` with a
copied provenance record, `run_parameters.json`, `run.log`, and a `results/`
directory. The wrapper does not execute until explicitly invoked.

## Still to implement

- Stage-level peak-memory measurement, if retained as a Phase 2 research
  question. The existing runner reports timing but does not measure peak
  memory.
- A predeclared treatment or ablation if Phase 2 is intended to claim a new
  algorithmic contribution. No visual-cryptography extension is assumed.
- Validation and retained logs before reporting any Phase 2 results.
