"use client";

/** Ciphertext statistics, recovery and timing reported by the server. */

import { type ApiState } from "@/lib/api";
import { fmt } from "./config";
import { SectionHeading } from "./controls";

export function Metrics({ metrics }: { metrics: ApiState["metrics"] }) {
  const m = metrics ?? {};
  const groups: { title: string; note?: string; rows: [string, string | null, string?][] }[] = [
    {
      title: "Ciphertext statistics",
      rows: [
        ["Entropy", fmt(m.entropy, 4), "ideal ≈ 8 bits/px"],
        ["Correlation · horizontal", fmt(m.correlation_horizontal, 4), "ideal ≈ 0"],
        ["Correlation · vertical", fmt(m.correlation_vertical, 4), "ideal ≈ 0"],
        ["Correlation · diagonal", fmt(m.correlation_diagonal, 4), "ideal ≈ 0"],
      ],
    },
    {
      title: "One-bit plaintext change",
      note: "Same key and nonce. A structural diagnostic of the fixed affine map, not a security measure.",
      rows: [
        ["NPCR", fmt(m.npcr, 2, "%")],
        ["UACI", fmt(m.uaci, 2, "%")],
      ],
    },
    {
      title: "Recovery",
      rows: [
        ["PSNR", m.psnr === "inf" ? "∞ dB" : fmt(m.psnr, 2, " dB")],
        ["SSIM", fmt(m.ssim, 4)],
        ["MSE", fmt(m.mse, 4)],
      ],
    },
    {
      title: "Timing",
      rows: [
        ["Encryption", fmt(m.encryption_time_ms, 2, " ms")],
        ["Encrypt + share", fmt(m.threshold_pipeline_time_ms, 2, " ms")],
        ["Decryption", fmt(m.decryption_time_ms, 2, " ms")],
        ["Reconstruct + decrypt", fmt(m.reconstruction_decryption_time_ms, 2, " ms")],
      ],
    },
    {
      title: "Storage",
      rows: [
        ["Shares", fmt(m.number_of_shares, 0)],
        ["Bytes per share", fmt(m.bytes_per_share, 0)],
        ["Overhead vs. original", fmt(m.storage_overhead_ratio, 2, "×")],
      ],
    },
  ];

  const visible = groups
    .map((g) => ({ ...g, rows: g.rows.filter(([, v]) => v !== null) }))
    .filter((g) => g.rows.length > 0);

  return (
    <div>
      <SectionHeading title="Metrics" />
      {visible.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
          Metrics appear after encryption.
        </p>
      ) : (
        <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
          {visible.map((g) => (
            <div key={g.title}>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{g.title}</h3>
              <dl className="divide-y divide-line border-y border-line">
                {g.rows.map(([label, value, hint]) => (
                  <div key={label} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                    <dt className="text-muted">
                      {label}
                      {hint && <span className="ml-2 text-xs opacity-70">{hint}</span>}
                    </dt>
                    <dd className="font-mono tabular">{value}</dd>
                  </div>
                ))}
              </dl>
              {g.note && <p className="mt-2 text-xs text-muted">{g.note}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
