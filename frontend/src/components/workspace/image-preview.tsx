"use client";

/** ImagePreview (the large stage that hosts the visualization), the pipeline filmstrip, and the zoom lightbox. */

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Download, ImageIcon, LoaderCircle, X } from "lucide-react";
import { CryptoCanvas, type CanvasRun } from "./crypto-canvas";
import { type Focus } from "./config";
import { SectionHeading, ZoomButton, saveAs } from "./controls";

export const FOCUS_LABEL: Record<Focus, string> = {
  plain: "Plaintext · 128×128",
  cipher: "Ciphertext",
  recovered: "Recovered",
};

export function ImagePreview({
  still,
  caption,
  run,
  running,
  onSettled,
  instant,
  failed,
  failReason,
  badge,
  emptyText,
  onZoom,
}: {
  still: string | null;
  caption: string;
  run: CanvasRun | null;
  running: boolean;
  onSettled: (id: number) => void;
  instant: boolean;
  failed: "encrypt" | "decrypt" | null;
  failReason?: string;
  badge: string | null;
  emptyText: string;
  onZoom: () => void;
}) {
  return (
    <div data-stage className="relative mx-auto aspect-square w-full max-w-[520px]">
      <div
        className={`relative h-full w-full overflow-hidden rounded-2xl border bg-subtle transition-[border-color,box-shadow] duration-500 ${
          running
            ? "border-highlight/40 shadow-[0_0_0_1px_color-mix(in_srgb,var(--accent)_15%,transparent),0_0_60px_-12px_var(--glow)]"
            : failed
              ? "border-danger/40"
              : "border-line"
        }`}
      >
        <div aria-hidden className="bg-grid absolute inset-0 opacity-40" />
        {still ? (
          <motion.div
            key={still}
            initial={instant ? false : { opacity: 0, filter: "blur(12px)", scale: 1.03 }}
            animate={{ opacity: running ? 0 : 1, filter: "blur(0px)", scale: 1 }}
            transition={{ duration: running ? 0.15 : 0.6, ease: "easeOut" }}
            className="absolute inset-0"
          >
            <Image src={still} alt={caption} fill unoptimized className="pixelated object-contain" />
          </motion.div>
        ) : (
          !running && (
            <div className="absolute inset-0 grid place-items-center text-center text-sm text-muted">
              <span className="flex flex-col items-center gap-3">
                <ImageIcon size={22} className="opacity-60" />
                {emptyText}
              </span>
            </div>
          )
        )}

        <AnimatePresence>
          {running && run && (
            <motion.div
              key={run.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.25 } }}
              className="absolute inset-0"
            >
              <CryptoCanvas run={run} onSettled={onSettled} />
            </motion.div>
          )}
        </AnimatePresence>

        {/* chrome */}
        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between">
          <span className="rounded-md border border-line bg-surface/80 px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-muted backdrop-blur-md">
            {running ? (run?.mode === "encrypt" ? "Plaintext → ciphertext" : "Ciphertext → plaintext") : caption}
          </span>
          {still && !running && (
            <span className="pointer-events-auto">
              <ZoomButton onClick={onZoom} label={`Zoom: ${caption}`} />
            </span>
          )}
        </div>
        <AnimatePresence>
          {badge && (
            <motion.span
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-highlight/30 bg-surface/85 px-3 py-1.5 font-mono text-[11px] text-highlight backdrop-blur-md"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-highlight" />
              {badge}
            </motion.span>
          )}
          {failed && !running && (
            <motion.span
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-danger/40 bg-surface/90 px-3 py-1.5 text-xs text-danger backdrop-blur-md"
            >
              <X size={12} /> {failed === "encrypt" ? "Not encrypted" : "Not decrypted"}
              {failReason ? ` · ${failReason}` : ""}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function Filmstrip({
  items,
  active,
  onSelect,
}: {
  items: { id: Focus; label: string; src: string | null; download: string; note?: string; pending?: string }[];
  active: Focus | null;
  onSelect: (f: Focus) => void;
}) {
  return (
    <div>
      <SectionHeading title="Pipeline" />
      <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 sm:gap-3">
        {items.map((it, i) => (
          <div key={it.id} className="contents">
            {i > 0 && <ArrowRight size={14} className="mx-auto text-muted" />}
            <figure className="min-w-0">
              <button
                type="button"
                disabled={!it.src}
                onClick={() => onSelect(it.id)}
                aria-pressed={active === it.id}
                aria-label={`Show ${it.label.toLowerCase()}`}
                className={`group relative block aspect-square w-full overflow-hidden rounded-lg border bg-subtle transition-[border-color,box-shadow] ${
                  active === it.id && it.src
                    ? "border-highlight/60 shadow-[0_0_24px_-8px_var(--glow)]"
                    : "border-line enabled:hover:border-line-strong"
                }`}
              >
                {it.src ? (
                  <Image
                    src={it.src}
                    alt={it.label}
                    fill
                    unoptimized
                    className="pixelated object-contain transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                ) : (
                  <span className="grid h-full place-items-center px-2 text-center text-[11px] text-muted">
                    {it.pending ? (
                      <span className="flex items-center gap-1.5 text-highlight">
                        <LoaderCircle size={12} className="animate-spin" /> {it.pending}
                      </span>
                    ) : (
                      "Not yet"
                    )}
                  </span>
                )}
              </button>
              <figcaption className="mt-1.5 flex items-center justify-between gap-1 text-xs">
                <span className={active === it.id ? "font-medium text-fg" : "text-muted"}>{it.label}</span>
                {it.note ? (
                  <span className="truncate text-ok">{it.note}</span>
                ) : (
                  it.src && (
                    <a
                      href={it.src}
                      download={it.download}
                      onClick={(e) => it.src && void saveAs(e, it.src, it.download)}
                      aria-label={`Download ${it.label.toLowerCase()}`}
                      className="text-muted hover:text-fg"
                    >
                      <Download size={12} />
                    </a>
                  )
                )}
              </figcaption>
            </figure>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Lightbox({ src, caption, onClose }: { src: string | null; caption: string; onClose: () => void }) {
  const [pixels, setPixels] = useState(true);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!src) return;
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "Tab") return;
      // focus trap: cycle between the dialog's own controls
      const items = [...document.querySelectorAll<HTMLElement>('[role="dialog"] button')];
      if (!items.length) return;
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : i === items.length - 1 ? 0 : i + 1;
      e.preventDefault();
      items[next].focus();
    };
    window.addEventListener("keydown", onKey);
    const t = setTimeout(() => closeRef.current?.focus(), 60);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [src, onClose]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {src && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={caption}
          className="fixed inset-0 z-[80] grid place-items-center bg-bg/80 p-6 backdrop-blur-lg backdrop-saturate-150"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
          transition={{ duration: 0.25 }}
          onClick={onClose}
        >
          <motion.figure
            initial={{ scale: 0.94, y: 12 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 30 }}
            className="flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="window-glow relative h-[min(78vh,78vw)] w-[min(78vh,78vw)] overflow-hidden rounded-2xl border border-line bg-subtle">
              <Image src={src} alt={caption} fill unoptimized className={`object-contain ${pixels ? "pixelated" : ""}`} />
            </div>
            <figcaption className="mt-4 flex items-center gap-4 text-sm">
              <span className="text-muted">{caption}</span>
              <button onClick={() => setPixels(!pixels)} className="text-xs text-highlight hover:underline">
                {pixels ? "Smooth" : "Show pixels"}
              </button>
              <button
                ref={closeRef}
                onClick={onClose}
                className="press flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs text-muted hover:border-line-strong hover:text-fg"
              >
                <X size={12} /> Close
              </button>
            </figcaption>
          </motion.figure>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
