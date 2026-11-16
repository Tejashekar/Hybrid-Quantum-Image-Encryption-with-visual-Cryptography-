"""Summarise experiments/results/paper2-v1 CSVs into tables (Markdown/CSV) and figures.

Reads only the recorded CSVs; computes no new measurements.
    python -m experiments.paper2_aggregate --results-dir experiments/results/paper2-v1
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import pandas as pd  # noqa: E402

SCHEMES = ["A", "B", "C", "D", "AES-256-GCM", "AES-256-GCM-SIV"]
# Validated categorical palette (dataviz reference instance, light mode), fixed order.
COLORS = dict(zip(SCHEMES, ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300"]))
MARKERS = dict(zip(SCHEMES, ["o", "s", "^", "D", "v", "P"]))
INK, MUTED, GRID = "#1f1f1e", "#6b6a64", "#e4e3df"


def _style(ax):
    ax.grid(axis="y", color=GRID, linewidth=0.8)
    ax.set_axisbelow(True)
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    for side in ("left", "bottom"):
        ax.spines[side].set_color(MUTED)
    ax.tick_params(colors=MUTED, labelcolor=INK, labelsize=8)


def _markdown(frame: pd.DataFrame) -> str:
    def cell(value) -> str:
        if isinstance(value, float):
            return "" if pd.isna(value) else f"{value:.4g}"
        return str(value)
    header = "| " + " | ".join(map(str, frame.columns)) + " |"
    rule = "|" + "---|" * len(frame.columns)
    body = ["| " + " | ".join(cell(v) for v in row) + " |" for row in frame.itertuples(index=False)]
    return "\n".join([header, rule, *body])


def summarise(results: Path) -> dict:
    out = {}
    e1 = pd.read_csv(results / "E1_attack_recovery.csv")
    out["E1"] = (e1.groupby(["scheme", "permutation_mode", "size"])
                 .agg(trials=("trial", "count"), model_applies=("model_applies", "mean"),
                      exact_recovery_rate=("victim_exact_recovery", "mean"),
                      chosen_plaintexts=("chosen_plaintexts", "max"),
                      median_attack_s=("attack_seconds", "median")).reset_index())
    e2 = pd.read_csv(results / "E2_structure.csv")
    profile_cols = [c for c in e2.columns if c.startswith("profile32_")]
    out["E2"] = (e2.groupby("scheme").agg(keys=("key_index", "count"),
                                          quadruples=("affine_quadruples", "sum"),
                                          nonzero_residuals=("nonzero_affine_residuals", "sum"),
                                          **{c.replace("profile32_", ""): (c, "mean") for c in profile_cols})
                 .reindex(SCHEMES).reset_index())
    e3 = pd.read_csv(results / "E3_differential_policy.csv")
    out["E3"] = (e3.groupby(["scheme", "nonce_policy", "xor_delta"])
                 .agg(images=("image_id", "count"), npcr_mean=("npcr", "mean"), uaci_mean=("uaci", "mean"),
                      uaci_sd=("uaci", "std"), max_distinct_xor_values=("distinct_xor_values", "max"),
                      wu_joint_pass=("wu_joint_pass", "sum")).reset_index())
    e4 = pd.read_csv(results / "E4_statistics.csv")
    stats = e4.groupby("scheme").agg(
        rows=("entropy_bits", "count"), entropy_mean=("entropy_bits", "mean"),
        corr_h_abs_mean=("corr_horizontal", lambda s: s.abs().mean()),
        chi2_p_below_001=("chi2_histogram_p", lambda s: int((s < 0.01).sum())),
        freq_p_below_001=("sp800_22_frequency_p", lambda s: int((s < 0.01).sum())),
        runs_p_below_001=("sp800_22_runs_p", lambda s: int((s < 0.01).sum())))
    out["E4"] = stats.reindex(SCHEMES).reset_index()
    e5 = pd.read_csv(results / "E5_key_sensitivity.csv")
    out["E5"] = (e5.groupby("scheme").agg(flips=("key_bit", "count"), npcr_mean=("npcr", "mean"),
                                          uaci_mean=("uaci", "mean"), wu_joint_pass=("wu_joint_pass", "sum"))
                 .reindex(SCHEMES).reset_index())
    e6 = pd.read_csv(results / "E6_tamper.csv")
    out["E6"] = (e6.groupby("scheme").agg(cases=("case", "count"), trials=("trials", "sum"),
                                          rejected=("rejected", "sum")).reindex(SCHEMES).reset_index())
    out["E7"] = pd.read_csv(results / "E7_performance.csv")
    out["E8"] = pd.read_csv(results / "E8_seedspace.csv")
    return out


def figure_differential(e3: pd.DataFrame, wu: dict, path: Path) -> None:
    data = e3[e3["xor_delta"] == 1]
    fig, axes = plt.subplots(1, 2, figsize=(7.2, 2.8), sharey=True)
    for ax, policy, title in zip(axes, ("same_nonce", "fresh_nonce"),
                                 ("Same nonce (reuse)", "Fresh nonce per encryption")):
        _style(ax)
        ax.axhspan(wu["uaci_low"], wu["uaci_high"], color=GRID, zorder=0)
        ax.text(5.4, wu["uaci_high"] + 1.2, "Wu 95% UACI band", ha="right", fontsize=7, color=MUTED)
        subset = data[data["nonce_policy"] == policy]
        for position, scheme in enumerate(SCHEMES):
            values = subset[subset["scheme"] == scheme]["uaci"]
            ax.scatter([position] * len(values), values, s=22, marker=MARKERS[scheme], color=COLORS[scheme],
                       edgecolor="white", linewidth=0.8, zorder=3)
        ax.set_xticks(range(len(SCHEMES)), ["A", "B", "C", "D", "GCM", "GCM-SIV"])
        ax.set_title(title, fontsize=9, color=INK, loc="left")
    axes[0].set_ylabel("UACI (%) for a 1-bit plaintext change", fontsize=8, color=INK)
    fig.tight_layout()
    fig.savefig(path.with_suffix(".png"), dpi=300)
    fig.savefig(path.with_suffix(".pdf"))
    plt.close(fig)


def figure_performance(e7: pd.DataFrame, path: Path) -> None:
    fig, ax = plt.subplots(figsize=(4.6, 3.2))
    _style(ax)
    for scheme in SCHEMES:
        rows = e7[e7["scheme"] == scheme].sort_values("size")
        ax.plot(rows["size"], rows["encrypt_ms_median"], color=COLORS[scheme], linewidth=2,
                marker=MARKERS[scheme], markersize=6, markeredgecolor="white", label=scheme)
    ax.set_xscale("log", base=2)
    ax.set_yscale("log")
    ax.set_xticks([64, 128, 256, 512], ["64²", "128²", "256²", "512²"])
    ax.set_xlabel("Image size (pixels)", fontsize=8, color=INK)
    ax.set_ylabel("Median encryption time (ms, log)", fontsize=8, color=INK)
    ax.legend(fontsize=7, frameon=False, loc="upper left")
    fig.tight_layout()
    fig.savefig(path.with_suffix(".png"), dpi=300)
    fig.savefig(path.with_suffix(".pdf"))
    plt.close(fig)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--results-dir", type=Path, default=Path("experiments/results/paper2-v1"))
    args = parser.parse_args()
    results = args.results_dir
    aggregates = results / "aggregates"
    aggregates.mkdir(exist_ok=True)
    tables = summarise(results)
    lines = ["# paper2-v1 aggregate tables", "", "Generated by `experiments/paper2_aggregate.py` from the CSVs in this directory.", ""]
    for name, frame in tables.items():
        frame.to_csv(aggregates / f"{name}_summary.csv", index=False)
        lines += [f"## {name}", "", _markdown(frame), ""]
    (aggregates / "TABLES.md").write_text("\n".join(lines), encoding="utf-8")
    metadata = json.loads((results / "run_metadata.json").read_text(encoding="utf-8"))
    figure_differential(pd.read_csv(results / "E3_differential_policy.csv"),
                        metadata["wu_critical_values_n16384"], aggregates / "fig_uaci_by_nonce_policy")
    figure_performance(tables["E7"], aggregates / "fig_encryption_time")
    print((aggregates / "TABLES.md").read_text(encoding="utf-8"))


if __name__ == "__main__":
    main()
