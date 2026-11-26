"use client";

/** EncryptionProgress / DecryptionProgress: steps that each tick on a real event. */

import { motion } from "framer-motion";
import { Check, LoaderCircle, X } from "lucide-react";
import { type ApiState, type DecryptResult } from "@/lib/api";
import { type Activity } from "./hooks/use-visual-run";
import { type Picked } from "./hooks/use-file-decryption";
import { fmt } from "./config";
import { classifyError } from "./error-state";

export type ProgressStatus = "pending" | "active" | "done" | "failed";

export type ProgressStep = { label: string; status: ProgressStatus; detail?: string };

export function OperationProgress({ items, title }: { items: ProgressStep[]; title: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface/60 p-4">
      <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-muted">{title}</p>
      <ol className="space-y-0" aria-live="polite">
        {items.map((s, i) => (
          <li key={s.label} className="relative flex gap-3 pb-3 last:pb-0">
            {i < items.length - 1 && (
              <span aria-hidden className="absolute left-[9px] top-5 h-[calc(100%-12px)] w-px bg-line">
                <motion.span
                  className="block w-full origin-top bg-highlight/70"
                  initial={false}
                  animate={{ scaleY: s.status === "done" ? 1 : 0 }}
                  transition={{ duration: 0.35 }}
                  style={{ height: "100%" }}
                />
              </span>
            )}
            <StageDot status={s.status} />
            <div className="min-w-0 pt-px">
              <p
                className={`text-sm leading-tight ${
                  s.status === "pending" ? "text-muted" : s.status === "failed" ? "text-danger" : "text-fg"
                }`}
              >
                {s.label}
                <span className="sr-only">
                  {" "}
                  ({s.status === "done" ? "complete" : s.status === "active" ? "in progress" : s.status})
                </span>
              </p>
              {s.detail && <p className="mt-0.5 truncate font-mono text-[11px] text-muted">{s.detail}</p>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function StageDot({ status }: { status: ProgressStatus }) {
  return (
    <span className="relative mt-0.5 grid h-[19px] w-[19px] shrink-0 place-items-center">
      {status === "active" && (
        <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-highlight/30" />
      )}
      <span
        className={`relative grid h-[19px] w-[19px] place-items-center rounded-full border text-[10px] transition-colors ${
          status === "done"
            ? "border-ok/60 bg-ok/15 text-ok"
            : status === "active"
              ? "border-highlight bg-highlight/10 text-highlight"
              : status === "failed"
                ? "border-danger/60 bg-danger/15 text-danger"
                : "border-line-strong text-muted"
        }`}
      >
        {status === "done" ? (
          <Check size={11} strokeWidth={3} />
        ) : status === "failed" ? (
          <X size={11} strokeWidth={3} />
        ) : status === "active" ? (
          <LoaderCircle size={11} className="animate-spin" />
        ) : (
          <span className="h-1 w-1 rounded-full bg-line-strong" />
        )}
      </span>
    </span>
  );
}

/** The stages shown beside the stage. Each status comes from something that really happened. */
export function sessionSteps({
  activity,
  settled,
  elapsed,
  state,
  hasProcessed,
  hasEncrypted,
  isLossless,
  psnr,
}: {
  activity: Activity | null;
  settled: boolean;
  elapsed: number;
  state: ApiState;
  hasProcessed: boolean;
  hasEncrypted: boolean;
  isLossless: boolean;
  psnr: number | null;
}): ProgressStep[] {
  const dims = state.image.original_dimensions;
  const loaded: ProgressStep = {
    label: "Image loaded",
    status: hasProcessed ? "done" : "pending",
    detail: hasProcessed ? `${dims ? `${dims[0]}×${dims[1]} → ` : ""}128×128 grayscale` : undefined,
  };
  const ms = `${Math.round(elapsed)} ms`;

  if (activity?.mode === "decrypt") {
    const st = activity.status;
    return [
      {
        label: activity.shares?.length ? "Shares selected" : "Ciphertext selected",
        status: "done",
        detail: activity.shares?.length ? `#${activity.shares.join(", #")}` : `config ${activity.label ?? "?"}`,
      },
      {
        label: "Decryption in progress",
        status: st === "working" ? "active" : st === "success" ? "done" : "failed",
        detail: st === "working" ? `${ms} elapsed` : st === "success" ? fmt(state.metrics?.decryption_time_ms ?? state.metrics?.reconstruction_decryption_time_ms, 2, " ms on the server") ?? ms : "rejected by the server",
      },
      {
        label: "Image recovered",
        status: st === "success" && settled ? "done" : "pending",
        detail: st === "success" && settled ? (isLossless ? "exact match" : fmt(psnr, 2, " dB PSNR") ?? undefined) : undefined,
      },
    ];
  }

  if (activity?.mode === "encrypt") {
    const st = activity.status;
    const t = activity.threshold;
    return [
      loaded,
      {
        label: "Encryption parameters prepared",
        status: "done",
        detail: `config ${activity.label}${t ? ` · ${t[0]} of ${t[1]}` : ""} · 256-bit key`,
      },
      {
        label: "Encryption in progress",
        status: st === "working" ? "active" : st === "success" ? "done" : "failed",
        detail:
          st === "working"
            ? `${ms} elapsed`
            : st === "success"
              ? fmt(state.metrics?.encryption_time_ms, 2, " ms on the server") ?? ms
              : "rejected by the server",
      },
      {
        label: "Encrypted output generated",
        status: st === "success" && settled ? "done" : "pending",
        detail:
          st === "success" && settled
            ? state.shares.length
              ? `ciphertext + ${state.shares.length} shares`
              : "ciphertext PNG"
            : undefined,
      },
    ];
  }

  // Nothing run in this visit yet.
  return [
    loaded,
    { label: "Encryption parameters prepared", status: hasEncrypted ? "done" : "pending" },
    { label: "Encryption in progress", status: hasEncrypted ? "done" : "pending" },
    {
      label: "Encrypted output generated",
      status: hasEncrypted ? "done" : "pending",
      detail: hasEncrypted ? "restored from this session" : undefined,
    },
  ];
}

/** Steps for the Decrypt tab, from the picked files and the request's real outcome. */
export function decryptionSteps({
  files,
  activity,
  settled,
  elapsed,
  result,
}: {
  files: Picked[];
  activity: Activity | null;
  settled: boolean;
  elapsed: number;
  result: DecryptResult | null;
}): ProgressStep[] {
  const described = files.filter((f) => f.meta);
  const first = described[0]?.meta;
  const shareCount = described.filter((f) => f.meta?.artifact === "share").length;
  const unknown = files.filter((f) => f.png !== undefined && !f.meta).length;
  const filesDetail = !files.length
    ? undefined
    : unknown === files.length
      ? "no Q-CRYPT metadata found"
      : shareCount
        ? `${shareCount} share${shareCount > 1 ? "s" : ""} · config ${first?.configuration}${first?.threshold ? ` · ${first.threshold.k} of ${first.threshold.n} needed` : ""}`
        : `ciphertext · config ${first?.configuration ?? "?"}`;

  const st = activity?.status;
  return [
    { label: "Encrypted files loaded", status: files.length ? "done" : "pending", detail: filesDetail },
    {
      label: "Authenticating and decrypting",
      status: !activity ? "pending" : st === "working" ? "active" : st === "success" ? "done" : "failed",
      detail: !activity
        ? undefined
        : st === "working"
          ? `${Math.round(elapsed)} ms elapsed`
          : st === "success" && result
            ? `${result.decryption_time_ms.toFixed(2)} ms on the server`
            : st === "error"
              ? classifyError(activity.error ?? "", "decrypt").title.toLowerCase()
              : undefined,
    },
    {
      label: "Original image recovered",
      status: st === "success" && settled ? "done" : "pending",
      detail: st === "success" && settled && result ? `${result.shape[0]}×${result.shape[1]} · tag verified` : undefined,
    },
  ];
}

/** Encrypt-tab progress (also covers decrypting the session's own ciphertext). */
export function EncryptionProgress(props: Parameters<typeof sessionSteps>[0]) {
  return (
    <OperationProgress
      title={props.activity?.mode === "decrypt" ? "Decryption" : "Encryption"}
      items={sessionSteps(props)}
    />
  );
}

/** Decrypt-tab progress. */
export function DecryptionProgress(props: Parameters<typeof decryptionSteps>[0]) {
  return <OperationProgress title="Decryption" items={decryptionSteps(props)} />;
}
