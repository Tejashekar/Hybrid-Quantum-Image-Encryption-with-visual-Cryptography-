"use client";

/** SuccessState pieces: the animated check, the encryption output panel, and the decryption result. */

import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { Download } from "lucide-react";
import { type DecryptResult, type Label } from "@/lib/api";
import { SCHEME, colorTypeName, formatBytes } from "@/lib/png-meta";
import { CONFIGS, fmt } from "./config";
import { CopyButton, saveAs } from "./controls";
import { useArtifactInfo } from "./hooks/use-artifact-info";

export function SuccessCheck({ animate = true, size = 40 }: { animate?: boolean; size?: number }) {
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <motion.span
        aria-hidden
        className="absolute inset-[-30%] rounded-full bg-[radial-gradient(circle,rgba(74,222,128,0.35),rgba(74,222,128,0.12)_45%,transparent_70%)] blur-md"
        initial={animate ? { opacity: 0, scale: 0.6 } : false}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.6 }}
      />
      <svg viewBox="0 0 40 40" width={size} height={size} className="relative" aria-hidden>
        <motion.circle
          cx="20"
          cy="20"
          r="17"
          fill="rgba(74,222,128,0.08)"
          stroke="var(--ok)"
          strokeWidth="2"
          initial={animate ? { pathLength: 0, opacity: 0 } : false}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
        />
        <motion.path
          d="M12.5 20.5 L17.8 25.6 L27.8 14.8"
          fill="none"
          stroke="var(--ok)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={animate ? { pathLength: 0 } : false}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.4, delay: 0.35, ease: "easeOut" }}
        />
      </svg>
    </span>
  );
}

export function EncryptionSuccess({
  url,
  label,
  threshold,
  shares,
  timeMs,
  animate,
}: {
  url: string;
  label: Label | null;
  threshold: [number, number] | null;
  shares: number;
  timeMs: number | null;
  animate: boolean;
}) {
  const info = useArtifactInfo(url);
  const meta = info?.meta;
  const cfg = (meta?.configuration as Label | undefined) ?? label ?? undefined;
  const filename = `qcrypt-cipher-${cfg ?? "x"}.png`;
  const png = info?.png;
  const t = meta?.threshold && shares ? meta.threshold : threshold && shares ? { k: threshold[0], n: threshold[1] } : null;
  const hex = info?.head.length ? info.head.map((b) => b.toString(16).padStart(2, "0")).join(" ") : null;

  // Everything here is public by design: it travels inside the PNG. The key never does.
  const safe = {
    file: filename,
    format: meta ? `Q-CRYPT v${meta.version}` : undefined,
    configuration: cfg,
    scheme: cfg ? SCHEME[cfg] : undefined,
    threshold: t ? `${t.k}-of-${t.n}` : undefined,
    nonce: meta?.nonce ?? undefined,
    auth_tag: meta?.tag ?? undefined,
    dimensions: png ? `${png.width}x${png.height}` : undefined,
    bytes: info?.size,
  };

  const rows: [string, ReactNode, string?][] = [
    ["Output file", filename],
    [
      "Image",
      png ? `PNG · ${colorTypeName(png.colorType)} · ${png.width}×${png.height}${info ? ` · ${formatBytes(info.size)}` : ""}` : "PNG",
    ],
    ["Configuration", cfg ? `${cfg} · ${CONFIGS.find((c) => c.id === cfg)?.name ?? ""}` : "—"],
    ["Integrity", cfg === "S" ? "AES-256-GCM-SIV (16-byte tag)" : "HMAC-SHA-256 (32-byte tag)"],
  ];
  if (t) rows.push(["Threshold", `${t.k} of ${t.n} shares`]);
  if (meta) rows.push(["Format", `Q-CRYPT v${meta.version} metadata embedded`]);
  if (meta?.nonce) rows.push(["Nonce", meta.nonce, meta.nonce]);
  if (meta?.tag) rows.push(["Auth tag", `${meta.tag.slice(0, 24)}…`, meta.tag]);
  if (timeMs !== null) rows.push(["Encryption time", `${timeMs.toFixed(2)} ms (server)`]);

  return (
    <motion.div
      initial={animate ? { opacity: 0, y: 14 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: "easeOut" }}
      className={`overflow-hidden rounded-2xl border bg-surface ${
        animate ? "border-ok/30 shadow-[0_0_50px_-20px_rgba(74,222,128,0.55)]" : "border-line"
      }`}
    >
      <div className="flex flex-wrap items-center gap-4 border-b border-line bg-[linear-gradient(90deg,rgba(74,222,128,0.07),rgba(74,222,128,0.03)_50%,transparent)] px-5 py-4">
        <SuccessCheck animate={animate} size={38} />
        <div className="min-w-0 flex-1">
          <p className="font-medium">Encrypted output generated</p>
          <p className="text-xs text-muted">
            {cfg ? SCHEME[cfg] : "Ciphertext"}
            {shares ? ` · ${shares} shares below` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <CopyButton value={JSON.stringify(safe, null, 2)} label="Copy metadata as JSON">
            Copy metadata
          </CopyButton>
          <a
            href={url}
            download={filename}
            onClick={(e) => void saveAs(e, url, filename)}
            className="btn-primary flex h-9 items-center gap-2 rounded-lg px-3.5 text-sm font-medium"
          >
            <Download size={14} /> Download
          </a>
        </div>
      </div>
      <div className="grid gap-6 p-5 md:grid-cols-[1fr_220px]">
        <dl className="divide-y divide-line text-sm">
          {rows.map(([k, v, copy]) => (
            <div key={k} className="flex items-center justify-between gap-4 py-1.5">
              <dt className="shrink-0 text-muted">{k}</dt>
              <dd className="flex min-w-0 items-center gap-1">
                <span className="truncate font-mono text-xs tabular" title={typeof copy === "string" ? copy : undefined}>
                  {v}
                </span>
                {copy && <CopyButton value={copy} label={`Copy ${k.toLowerCase()}`} />}
              </dd>
            </div>
          ))}
        </dl>
        <div>
          <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">Ciphertext preview</p>
          <div className="rounded-lg border border-line bg-subtle/60 p-3">
            {hex ? (
              <p className="break-all font-mono text-[11px] leading-relaxed text-highlight">{hex}</p>
            ) : (
              <p className="text-xs text-muted">Loading…</p>
            )}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            First {info?.head.length || 24} pixel values of the downloaded file, in hex. Safe to share: the key is never
            part of the output.
          </p>
        </div>
      </div>
    </motion.div>
  );
}

/** The decrypt tab's success state: the verified result, its details and the download. */
export function DecryptionSuccess({ result }: { result: DecryptResult }) {
  const configName = CONFIGS.find((c) => c.id === result.configuration)?.name;
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: "easeOut" }}
      className="overflow-hidden rounded-2xl border border-ok/30 bg-surface shadow-[0_0_50px_-20px_rgba(74,222,128,0.55)]"
    >
      <div className="flex flex-wrap items-center gap-4 border-b border-line bg-[linear-gradient(90deg,rgba(74,222,128,0.07),rgba(74,222,128,0.03)_50%,transparent)] px-5 py-4">
        <SuccessCheck size={38} />
        <div className="min-w-0 flex-1">
          <p className="font-medium">Authenticated and decrypted</p>
          <p className="text-xs text-muted">
            {result.configuration === "S" ? "AES-256-GCM-SIV tag verified" : "HMAC-SHA-256 tag verified"}
          </p>
        </div>
        <CopyButton value={result.nonce} label="Copy nonce">
          Copy nonce
        </CopyButton>
        <a
          href={result.recovered}
          download="qcrypt-recovered.png"
          onClick={(e) => void saveAs(e, result.recovered, "qcrypt-recovered.png")}
          className="btn-primary flex h-9 items-center gap-2 rounded-lg px-3.5 text-sm font-medium"
        >
          <Download size={14} /> Download
        </a>
      </div>
      <dl className="divide-y divide-line px-5 py-2 text-sm">
        {(
          [
            ["Integrity", result.configuration === "S" ? "AES-256-GCM-SIV tag verified" : "HMAC-SHA-256 tag verified"],
            ["Configuration", `${result.configuration} · ${configName ?? ""}`],
            [
              "Input",
              result.artifact === "shares" && result.threshold
                ? `Shares #${result.shares_used.join(", #")} (${result.threshold.k} of ${result.threshold.n} needed)`
                : "Single ciphertext image",
            ],
            ["Recovered image", `PNG · ${result.shape[0]}×${result.shape[1]} · qcrypt-recovered.png`],
            ["Nonce", result.nonce],
            ["Time", fmt(result.decryption_time_ms, 2, " ms (server)")],
          ] as [string, string | null][]
        ).map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 py-2">
            <dt className="shrink-0 text-muted">{label}</dt>
            <dd className="min-w-0 truncate text-right font-mono text-xs tabular" title={value ?? undefined}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {result.artifact === "shares" && result.files_received > result.shares_used.length && (
        <p className="px-5 pb-4 text-xs text-muted">
          {result.files_received - result.shares_used.length} extra share(s) weren&apos;t needed.
        </p>
      )}
    </motion.div>
  );
}
