"use client";

/** ImageUploader (drag and drop) and UploadedImage (the preview card that replaces it). */

import Image from "next/image";
import { useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ArrowDownToLine, Eye, LoaderCircle, Trash2, Upload } from "lucide-react";
import { formatBytes } from "@/lib/png-meta";
import { IconSwap } from "./controls";

export function ImageUploader({
  onFiles,
  accept,
  multiple = false,
  busy = false,
  busyText = "Uploading",
  title,
  hint,
  label,
}: {
  onFiles: (files: File[]) => void;
  accept: string;
  multiple?: boolean;
  busy?: boolean;
  busyText?: string;
  title: ReactNode;
  hint: string;
  label: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [over, setOver] = useState(false);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-busy={busy}
      onClick={() => !busy && input.current?.click()}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !busy) {
          e.preventDefault();
          input.current?.click();
        }
      }}
      onDragEnter={(e) => {
        e.preventDefault();
        depth.current += 1;
        setOver(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        if (!busy) onFiles(Array.from(e.dataTransfer.files ?? []));
      }}
      data-over={over || undefined}
      className={`group relative isolate cursor-pointer overflow-hidden rounded-xl border p-5 outline-none transition-[border-color,box-shadow,background-color] duration-300 focus-visible:border-accent ${
        over
          ? "border-highlight bg-accent/[0.07] shadow-[0_0_0_4px_color-mix(in_srgb,var(--accent)_12%,transparent),0_0_40px_-8px_var(--glow)]"
          : "border-dashed border-line-strong bg-surface hover:border-accent/60 hover:bg-subtle/50"
      }`}
    >
      <input
        ref={input}
        type="file"
        multiple={multiple}
        accept={accept}
        className="hidden"
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      {/* light that gathers under the cursor's file */}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_80%_at_50%_0%,var(--glow),transparent_70%)] transition-opacity duration-500 ${
          over ? "opacity-60" : "opacity-0 group-hover:opacity-25"
        }`}
      />
      <div className="flex flex-col items-center gap-3 py-3 text-center">
        <motion.span
          animate={over ? { y: -6, scale: 1.1 } : { y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 400, damping: 20 }}
          className={`grid h-11 w-11 place-items-center rounded-xl border transition-colors ${
            over ? "border-highlight/60 bg-highlight/10 text-highlight" : "border-line bg-subtle text-muted group-hover:text-fg"
          }`}
        >
          {/* idle bob is a CSS animation (no main-thread frames); framer only handles the drag lift */}
          <span className={busy || over ? "" : "qc-float"}>
          <IconSwap id={busy ? "busy" : over ? "drop" : "idle"}>
            {busy ? (
              <LoaderCircle size={18} className="animate-spin" />
            ) : over ? (
              <ArrowDownToLine size={18} />
            ) : (
              <Upload size={18} />
            )}
          </IconSwap>
          </span>
        </motion.span>
        <div className="text-sm">
          {busy ? (
            <span className="text-muted">{busyText}</span>
          ) : over ? (
            <span className="font-medium text-highlight">Release to add {multiple ? "files" : "the image"}</span>
          ) : (
            title
          )}
          <span className="mt-1 block text-xs text-muted">{hint}</span>
        </div>
      </div>
      {busy && (
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-line">
          <span className="block h-full w-1/3 animate-[qc-indeterminate_1.1s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-highlight to-transparent" />
        </span>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Stages: each one is tied to a real event                                   */

export function UploadedImage({
  src,
  name,
  dimensions,
  meta,
  busy,
  onZoom,
  onReplace,
  onRemove,
}: {
  src: string | null;
  name: string | null;
  dimensions: number[] | null;
  meta: { size: number; format: string } | null;
  busy: boolean;
  onZoom: () => void;
  onReplace: (file?: File) => void;
  onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const display = name?.replace(/^api-original_[0-9a-f]+/, "image") ?? "Image";
  const facts = [
    meta?.format,
    dimensions ? `${dimensions[0]}×${dimensions[1]}` : null,
    meta ? formatBytes(meta.size) : null,
  ].filter(Boolean) as string[];
  return (
    <div className="panel-edge overflow-hidden rounded-xl border border-line bg-surface">
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/bmp,image/tiff"
        className="hidden"
        onChange={(e) => {
          onReplace(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="flex gap-3 p-3">
        <button
          type="button"
          onClick={onZoom}
          aria-label="Preview image"
          className="group relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-lg border border-line bg-subtle"
        >
          {src && (
            <motion.span
              key={src}
              initial={{ opacity: 0, filter: "blur(6px)", scale: 1.08 }}
              animate={{ opacity: 1, filter: "blur(0px)", scale: 1 }}
              transition={{ duration: 0.5 }}
              className="absolute inset-0"
            >
              <Image src={src} alt="Uploaded image" fill unoptimized className="pixelated object-cover" />
            </motion.span>
          )}
          <span className="absolute inset-0 grid place-items-center bg-bg/50 opacity-0 transition-opacity group-hover:opacity-100">
            <Eye size={14} />
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={display}>
            {display}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {facts.map((f) => (
              <span key={f} className="rounded border border-line px-1.5 py-px font-mono text-[10px] text-muted">
                {f}
              </span>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted">Working copy: 128×128 grayscale</p>
        </div>
      </div>
      <div className="flex border-t border-line text-xs">
        <button
          onClick={() => input.current?.click()}
          disabled={busy}
          className="press flex flex-1 items-center justify-center gap-1.5 py-2 text-muted hover:bg-subtle hover:text-fg disabled:opacity-40"
        >
          <Upload size={12} /> Replace
        </button>
        <span className="w-px bg-line" />
        <button
          onClick={onRemove}
          disabled={busy}
          className="press flex flex-1 items-center justify-center gap-1.5 py-2 text-muted hover:bg-danger/5 hover:text-danger disabled:opacity-40"
        >
          <Trash2 size={12} /> Remove
        </button>
      </div>
    </div>
  );
}
