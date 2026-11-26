"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { tabListKeys } from "@/lib/a11y";
import { Eyebrow, Reveal } from "./reveal";

const LAYERS = [
  { id: "aead", name: "AES-256-GCM-SIV (standard AEAD)", short: "AES" },
  { id: "logistic", name: "Logistic chaotic material", short: "Logistic" },
  { id: "arnold", name: "Arnold cat-map scrambling", short: "Arnold" },
  { id: "qi", name: "Quantum-inspired reversible ops", short: "QI ops" },
  { id: "xor", name: "Key-derived XOR mask", short: "XOR" },
  { id: "gf", name: "Dense GF(256) diffusion", short: "GF(256)" },
  { id: "share", name: "k-of-n threshold sharing", short: "Shares" },
] as const;

type LayerId = (typeof LAYERS)[number]["id"];

const CONFIGS: { id: string; name: string; layers: LayerId[]; note: string }[] = [
  { id: "S", name: "Secure (default)", layers: ["aead"], note: "AES-GCM-SIV tag · k-of-n shares optional" },
  { id: "A", name: "Classical XOR baseline", layers: ["xor"], note: "Research · HMAC-SHA-256 tag" },
  { id: "B", name: "Chaotic", layers: ["logistic", "xor", "gf"], note: "Research · HMAC-SHA-256 tag" },
  { id: "C", name: "Quantum-inspired", layers: ["qi", "xor", "gf"], note: "Research · HMAC-SHA-256 tag" },
  { id: "D", name: "Full hybrid", layers: ["logistic", "arnold", "qi", "xor", "gf"], note: "Research · HMAC-SHA-256 tag" },
  { id: "E", name: "Threshold sharing", layers: ["logistic", "arnold", "qi", "xor", "gf", "share"], note: "Research · HMAC-SHA-256 tag" },
];

export function Overview() {
  const [active, setActive] = useState("S");
  const current = CONFIGS.find((c) => c.id === active)!;

  return (
    <section id="overview" className="relative mx-auto max-w-7xl border-t border-line px-4 py-28 sm:px-6 sm:py-36">
      <Reveal>
        <Eyebrow index="02">The pipelines</Eyebrow>
        <h2 className="max-w-4xl text-[clamp(2rem,5vw,3.75rem)] font-semibold leading-[1.02] tracking-[-0.035em]">
          One standard, five experiments:{" "}
          <span className="font-serif font-normal italic tracking-[-0.01em] text-muted">which layers actually add security?</span>
        </h2>
        <p className="mt-6 max-w-2xl leading-relaxed text-muted">
          S is the mode to protect real images: standard AES-256-GCM-SIV. A to E stack chaotic maps, pixel
          scrambling, quantum-gate analogues and finite-field diffusion so each layer can be switched on and measured on
          its own. Pick one to see its stack.
        </p>
      </Reveal>

      <Reveal delay={0.1} className="mt-14">
        <div className="overflow-hidden rounded-3xl border border-line bg-surface">
          <div
            className="flex flex-wrap gap-2 border-b border-line p-3 sm:p-4"
            role="tablist"
            aria-label="Configuration"
            onKeyDown={(e) => tabListKeys(e, CONFIGS.map((c) => c.id), active, setActive)}
          >
            {CONFIGS.map((c) => (
              <button
                key={c.id}
                role="tab"
                id={`cfg-tab-${c.id}`}
                aria-selected={active === c.id}
                aria-controls="cfg-panel"
                tabIndex={active === c.id ? 0 : -1}
                onClick={() => setActive(c.id)}
                onMouseEnter={() => setActive(c.id)}
                className={`relative flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm transition-colors ${
                  active === c.id ? "text-accent-fg" : "text-muted hover:text-fg"
                }`}
              >
                {active === c.id && (
                  <motion.span
                    layoutId="cfg-pill"
                    className="absolute inset-0 rounded-full bg-[var(--accent-strong)]"
                    transition={{ type: "spring", stiffness: 400, damping: 34 }}
                  />
                )}
                <span className="relative font-mono text-xs">{c.id}</span>
                <span className="relative hidden sm:inline">{c.name}</span>
              </button>
            ))}
          </div>

          <div id="cfg-panel" role="tabpanel" aria-labelledby={`cfg-tab-${active}`} className="grid gap-px bg-line md:grid-cols-[1fr_1.4fr]">
            <div className="flex flex-col justify-between gap-8 bg-surface p-6 sm:p-8">
              <div>
                <p className="font-mono text-xs text-muted">Configuration</p>
                <p className="mt-2 text-[5.5rem] font-semibold leading-none tracking-[-0.06em] text-highlight">{current.id}</p>
                <p className="mt-3 text-xl font-medium">{current.name}</p>
              </div>
              <p className="font-mono text-xs leading-relaxed text-muted">
                {current.layers.length} layer{current.layers.length > 1 ? "s" : ""} · 256-bit key · {current.note}
              </p>
            </div>
            <ol className="bg-surface p-3 sm:p-4">
              {LAYERS.map((l, i) => {
                const on = current.layers.includes(l.id);
                return (
                  <li
                    key={l.id}
                    className={`flex items-center gap-4 rounded-xl px-4 py-3 transition-colors duration-500 ${
                      on ? "bg-accent-soft text-fg" : "text-muted"
                    }`}
                  >
                    <span className="font-mono text-xs text-muted">{String(i + 1).padStart(2, "0")}</span>
                    <span className="flex-1 text-sm sm:text-base">
                      {l.name}
                      <span className="sr-only">{on ? " (used)" : " (not used)"}</span>
                    </span>
                    <span
                      className={`h-2 w-2 rounded-full transition-all duration-500 ${
                        on ? "bg-highlight shadow-[0_0_8px_color-mix(in_srgb,var(--highlight)_50%,transparent)]" : "bg-line-strong"
                      }`}
                    />
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </Reveal>

      <Reveal delay={0.1}>
        <p className="mt-6 rounded-2xl border border-dashed border-line-strong px-5 py-4 text-sm leading-relaxed text-muted">
          <span className="font-medium text-fg">What it isn&apos;t.</span> The quantum-inspired layer is a classical
          simulation of reversible gate analogues. Nothing runs on quantum hardware, and Q-CRYPT makes no post-quantum or
          quantum-advantage claim. Threshold sharing is computational, not optical visual cryptography.
        </p>
      </Reveal>
    </section>
  );
}
