"use client";

/** Small shared controls: steps, headings, segmented picker, key field, copy, icon transitions. */

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Copy, Eye, EyeOff, ZoomIn } from "lucide-react";

export function Step({ n, title, aside, children }: { n: string; title: string; aside?: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium">
          <span className="mr-2 font-mono text-xs text-muted">{n}</span>
          {title}
        </h2>
        {aside && <span className="text-xs text-muted">{aside}</span>}
      </div>
      {children}
    </div>
  );
}

export function SectionHeading({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <div className="mb-4 flex items-baseline justify-between gap-4">
      <h2 className="text-sm font-medium">{title}</h2>
      {right}
    </div>
  );
}

export function Segmented({
  options,
  value,
  onChange,
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1 rounded-lg bg-subtle p-1" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`relative rounded-md py-1.5 font-mono text-xs transition-colors duration-200 ${
            value === o.value ? "text-fg" : "text-muted hover:text-fg"
          }`}
        >
          {value === o.value && (
            <motion.span
              layoutId={`seg-${id}`}
              transition={{ type: "spring", stiffness: 500, damping: 38 }}
              className="absolute inset-0 rounded-md bg-surface shadow-sm ring-1 ring-line-strong"
            />
          )}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function KeyField({ value, onChange, valid }: { value: string; onChange: (v: string) => void; valid: boolean }) {
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  // Uncontrolled on purpose: React mirrors a controlled input's value into its HTML
  // `value` attribute, which would put the key in the DOM markup (devtools, extensions,
  // session replay). Here the key only ever lives in the input's value *property*.
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current && input.current.value !== value) input.current.value = value;
  }, [value]);

  const generate = () => {
    const bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    onChange(Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(""));
  };
  const copy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  const length = value.trim().length;

  return (
    <div className="space-y-2">
      <div
        className={`flex h-10 items-center rounded-lg border bg-surface pr-1 transition-colors focus-within:border-accent ${
          length === 0 ? "border-line-strong" : valid ? "border-ok/40" : "border-warn/50"
        }`}
      >
        <input
          ref={input}
          type={show ? "text" : "password"}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          placeholder="64 hex characters"
          aria-label="Secret key"
          aria-invalid={length > 0 && !valid}
          className="h-full min-w-0 flex-1 bg-transparent px-3 font-mono text-xs outline-none placeholder:text-muted"
        />
        <IconButton label={show ? "Hide key" : "Show key"} onClick={() => setShow(!show)}>
          <IconSwap id={show ? "hide" : "show"}>{show ? <EyeOff size={14} /> : <Eye size={14} />}</IconSwap>
        </IconButton>
        <IconButton label="Copy key" onClick={copy}>
          <IconSwap id={copied ? "done" : "copy"}>
            {copied ? (
              <span className="text-ok">
                <DrawnCheck size={14} />
              </span>
            ) : (
              <Copy size={14} />
            )}
          </IconSwap>
        </IconButton>
      </div>
      <div className="flex items-center justify-between text-xs">
        <button onClick={generate} className="text-highlight hover:underline">
          Generate random key
        </button>
        <span className={`font-mono tabular ${length === 0 ? "text-muted" : valid ? "text-ok" : "text-warn"}`}>
          {length}/64
        </span>
      </div>
      <p className="text-xs text-muted">Kept in this tab only. Sent with each request, never stored by the server.</p>
    </div>
  );
}

export function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="press grid h-8 w-8 place-items-center rounded-md text-muted hover:bg-subtle hover:text-fg"
    >
      {children}
    </button>
  );
}

export function Chip({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "accent" | "warn" }) {
  const cls =
    tone === "accent"
      ? "border-accent/40 text-highlight"
      : tone === "warn"
        ? "border-warn/40 text-warn"
        : "border-line text-muted";
  return <span className={`rounded border px-1.5 py-px font-mono text-[10px] ${cls}`}>{children}</span>;
}

export function CopyButton({ value, label, children }: { value: string; label: string; children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard blocked */
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      title={label}
      className={`press inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-xs hover:bg-subtle ${
        copied ? "text-ok" : "text-muted hover:text-fg"
      }`}
    >
      <IconSwap id={copied ? "done" : "copy"}>{copied ? <DrawnCheck size={13} /> : <Copy size={13} />}</IconSwap>
      {children && <span>{copied ? "Copied" : children}</span>}
    </button>
  );
}

/** Cross-fades between two icons with a small scale, keyed by `id`. */
export function IconSwap({ id, children }: { id: string; children: ReactNode }) {
  return (
    <span className="relative inline-grid place-items-center">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={id}
          initial={{ opacity: 0, scale: 0.6, filter: "blur(2px)" }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, scale: 0.6, filter: "blur(2px)" }}
          transition={{ duration: 0.2 }}
          className="inline-grid place-items-center"
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/** A checkmark that draws itself; used to confirm a copy. */
export function DrawnCheck({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <motion.path
        d="M4.5 12.5 L9.5 17.5 L19.5 6.5"
        stroke="currentColor"
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
      />
    </svg>
  );
}

export function ZoomButton({ onClick, label = "Zoom" }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="press grid h-8 w-8 place-items-center rounded-lg border border-line bg-surface/80 text-muted backdrop-blur-md hover:border-line-strong hover:text-fg"
    >
      <ZoomIn size={14} />
    </button>
  );
}

/**
 * Save a served file under a friendly name. The bytes are saved unchanged
 * (metadata included); if fetching fails, the link's normal navigation is used.
 */
export async function saveAs(e: { preventDefault: () => void }, url: string, name: string) {
  if (url.startsWith("data:") || url.startsWith("blob:")) return; // the download attribute already works
  e.preventDefault();
  try {
    const res = await fetch(url, { cache: "no-store", credentials: "include" });
    if (!res.ok) throw new Error(String(res.status));
    const href = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 4000);
  } catch {
    window.location.assign(url);
  }
}
