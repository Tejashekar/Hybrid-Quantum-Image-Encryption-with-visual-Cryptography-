"use client";

import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";

/*
 * Q-CRYPT cryptographic architecture, drawn from the implementation:
 * app.py (upload, retention), src/key_derivation.py (HKDF domains),
 * src/aead_mode.py (S), src/pipeline.py (A–E), src/visual_cryptography.py (sharing).
 */

type Node = { id: string; x: number; y: number; w: number; title: string; sub: string; tone?: "primary" | "input" | "muted" };
const H = 58;

const NODES: Node[] = [
  { id: "img", x: 20, y: 30, w: 210, title: "Your image", sub: "PNG · JPG · BMP · TIFF", tone: "input" },
  { id: "dec", x: 20, y: 120, w: 210, title: "Decoded in a temp file", sub: "original deleted at once" },
  { id: "work", x: 20, y: 210, w: 210, title: "128×128 grayscale", sub: "working copy · expires" },
  { id: "key", x: 20, y: 330, w: 210, title: "256-bit secret key", sub: "held in the browser", tone: "input" },
  { id: "nonce", x: 20, y: 420, w: 210, title: "16-byte nonce", sub: "fresh per encryption", tone: "input" },
  { id: "hkdf", x: 285, y: 375, w: 240, title: "HKDF-SHA-256", sub: "aead · research · auth · sharing", tone: "primary" },
  { id: "s", x: 570, y: 120, w: 220, title: "AES-256-GCM-SIV", sub: "configuration S · default", tone: "primary" },
  { id: "ae", x: 570, y: 215, w: 220, title: "Research layers A–E", sub: "chaos · Arnold · QI · GF(256)", tone: "muted" },
  { id: "hmac", x: 570, y: 310, w: 220, title: "HMAC-SHA-256 tag", sub: "authenticates A–E", tone: "muted" },
  { id: "share", x: 570, y: 420, w: 220, title: "GF(2⁸) k-of-n split", sub: "optional · S and E" },
  { id: "png", x: 850, y: 165, w: 170, title: "v5 PNG artifact", sub: "nonce · tag · config", tone: "primary" },
  { id: "shares", x: 850, y: 420, w: 170, title: "Shares 1…n", sub: "any k rebuild" },
  { id: "ttl", x: 850, y: 300, w: 170, title: "Deleted ≤ 30 min", sub: "or Delete now" },
];

type Edge = { from: string; to: string; primary?: boolean; dashed?: boolean; down?: boolean };
const EDGES: Edge[] = [
  { from: "img", to: "dec", down: true },
  { from: "dec", to: "work", down: true },
  { from: "work", to: "s", primary: true },
  { from: "work", to: "ae" },
  { from: "key", to: "hkdf", primary: true },
  { from: "nonce", to: "hkdf", primary: true },
  { from: "hkdf", to: "s", primary: true },
  { from: "hkdf", to: "ae" },
  { from: "hkdf", to: "hmac" },
  { from: "hkdf", to: "share" },
  { from: "s", to: "png", primary: true },
  { from: "ae", to: "png" },
  { from: "hmac", to: "png" },
  { from: "png", to: "share" },
  { from: "share", to: "shares" },
  { from: "png", to: "ttl", dashed: true, down: true },
];

const byId = Object.fromEntries(NODES.map((n) => [n.id, n]));

function edgePath(e: Edge): string {
  const a = byId[e.from];
  const b = byId[e.to];
  if (e.down) {
    const x1 = a.x + a.w / 2;
    const x2 = b.x + b.w / 2;
    return `M ${x1} ${a.y + H} C ${x1} ${a.y + H + 20}, ${x2} ${b.y - 20}, ${x2} ${b.y}`;
  }
  // png → share runs backwards (right column to middle column): route below
  if (b.x < a.x) {
    const x1 = a.x + a.w / 2;
    const y1 = a.y + H;
    const x2 = b.x + b.w;
    const y2 = b.y + H / 2;
    return `M ${x1} ${y1} C ${x1} ${y1 + 120}, ${x2 + 60} ${y2}, ${x2} ${y2}`;
  }
  const x1 = a.x + a.w;
  // Fan HKDF's four outputs from separate points so they stay distinguishable.
  const fan: Record<string, number> = { s: -18, ae: -6, hmac: 6, share: 18 };
  const y1 = a.y + H / 2 + (e.from === "hkdf" ? (fan[e.to] ?? 0) : 0);
  const x2 = b.x;
  const y2 = b.y + H / 2;
  const mx = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
}

export function ArchDiagram() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -15% 0px" });
  const reduce = useReducedMotion();

  return (
    <div ref={ref}>
      {/* Desktop / tablet: the full diagram */}
      <div className="panel-edge relative hidden overflow-hidden rounded-3xl bg-surface p-4 md:block">
        <div aria-hidden className="ambient pointer-events-none absolute -left-20 bottom-0 h-72 w-96 rounded-full opacity-40 blur-3xl" />
        <svg viewBox="0 0 1040 500" className="relative h-auto w-full" role="img" aria-labelledby="arch-title arch-desc">
          <title id="arch-title">Q-CRYPT cryptographic architecture</title>
          <desc id="arch-desc">
            The uploaded image is decoded and deleted, leaving a 128 by 128 grayscale working copy. The secret key and a
            fresh nonce feed HKDF-SHA-256, which derives separate keys for AES-256-GCM-SIV (the default), the research
            layers A to E, their HMAC tag, and the k-of-n sharing coefficients. The output is a version 5 PNG artifact
            that can be split into shares, and every working file is deleted within 30 minutes.
          </desc>
          <defs>
            <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L8 4 L0 8 z" fill="var(--line-strong)" />
            </marker>
            <marker id="arrow-hi" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L8 4 L0 8 z" fill="var(--highlight)" />
            </marker>
          </defs>

          {/* Edges draw in, then carry pulses */}
          {EDGES.map((e, i) => {
            const d = edgePath(e);
            const id = `edge-${e.from}-${e.to}`;
            return (
              <g key={id}>
                <motion.path
                  id={id}
                  d={d}
                  fill="none"
                  stroke={e.primary ? "var(--highlight)" : "var(--line-strong)"}
                  strokeOpacity={e.primary ? 0.85 : 1}
                  strokeWidth={e.primary ? 1.8 : 1.2}
                  strokeDasharray={e.dashed ? "4 5" : undefined}
                  markerEnd={`url(#${e.primary ? "arrow-hi" : "arrow"})`}
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={inView ? { pathLength: 1, opacity: 1 } : undefined}
                  transition={{ duration: 0.9, delay: 0.25 + i * 0.06, ease: [0.65, 0, 0.35, 1] }}
                />
                {inView && !reduce && !e.dashed && (
                  <circle r={e.primary ? 3 : 2.2} fill={e.primary ? "var(--highlight)" : "var(--accent)"} opacity="0.9">
                    <animateMotion
                      dur={`${e.primary ? 2.4 : 3.6}s`}
                      begin={`${1.4 + i * 0.15}s`}
                      repeatCount="indefinite"
                      calcMode="spline"
                      keyTimes="0;1"
                      keySplines="0.4 0 0.2 1"
                    >
                      <mpath href={`#${id}`} />
                    </animateMotion>
                  </circle>
                )}
              </g>
            );
          })}

          {/* Nodes */}
          {NODES.map((n, i) => (
            <motion.g
              key={n.id}
              initial={{ opacity: 0, y: 10 }}
              animate={inView ? { opacity: 1, y: 0 } : undefined}
              transition={{ duration: 0.6, delay: 0.1 + i * 0.05, ease: [0.16, 1, 0.3, 1] }}
            >
              <rect
                x={n.x}
                y={n.y}
                width={n.w}
                height={H}
                rx="12"
                fill={n.tone === "primary" ? "var(--accent-soft)" : "var(--subtle)"}
                stroke={n.tone === "primary" ? "var(--accent)" : "var(--line-strong)"}
                strokeWidth={n.tone === "primary" ? 1.4 : 1}
              />
              {n.tone === "input" && <rect x={n.x} y={n.y + 14} width="3" height={H - 28} rx="1.5" fill="var(--highlight)" />}
              <text x={n.x + 16} y={n.y + 25} fontSize="14" fontWeight="600" fill="var(--fg)">
                {n.title}
              </text>
              <text x={n.x + 16} y={n.y + 44} fontSize="11.5" fill="var(--muted)" className="font-mono">
                {n.sub}
              </text>
            </motion.g>
          ))}
        </svg>
        <div className="relative mt-2 flex flex-wrap gap-x-6 gap-y-2 px-2 pb-1 font-mono text-[11px] text-muted">
          <span className="flex items-center gap-2">
            <span className="h-0.5 w-6 rounded bg-highlight" /> default path (S)
          </span>
          <span className="flex items-center gap-2">
            <span className="h-px w-6 bg-line-strong" /> research &amp; optional paths
          </span>
          <span className="flex items-center gap-2">
            <span className="h-px w-6 border-t border-dashed border-line-strong" /> retention
          </span>
        </div>
      </div>

      {/* Phones: the same flow as a stacked sequence */}
      <ol className="space-y-2 md:hidden">
        {[
          ["Your image", "decoded in a temp file, original deleted at once"],
          ["128×128 grayscale", "the only working copy, expires in ≤ 30 min"],
          ["256-bit key + 16-byte nonce", "key stays in the browser, nonce is fresh each time"],
          ["HKDF-SHA-256", "separate keys for aead, research layers, HMAC, sharing"],
          ["AES-256-GCM-SIV (S, default)", "or research layers A–E + HMAC-SHA-256"],
          ["v5 PNG artifact", "nonce · tag · public config, optional k-of-n shares"],
        ].map(([t, s], i) => (
          <motion.li
            key={t}
            initial={{ opacity: 0, x: -12 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.07, duration: 0.5 }}
            className="panel-edge flex gap-3 rounded-2xl bg-surface px-4 py-3"
          >
            <span className="font-mono text-xs text-highlight">{String(i + 1).padStart(2, "0")}</span>
            <span>
              <span className="block text-sm font-medium">{t}</span>
              <span className="block text-xs text-muted">{s}</span>
            </span>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}
