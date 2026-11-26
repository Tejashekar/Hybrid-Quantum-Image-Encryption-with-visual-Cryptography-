"use client";

import type { MouseEvent } from "react";
import { motion } from "framer-motion";
import { EyeOff, FlaskConical, ShieldCheck, Split, type LucideIcon } from "lucide-react";
import { CipherVisual } from "./cipher-visual";
import { Eyebrow, Reveal } from "./reveal";

/*
 * Every technical statement here is drawn from README.md, docs/research
 * (FINAL_IMPLEMENTATION_STATUS, PHASE7_KEY_MODEL, DATASET_PROTOCOL,
 * QISKIT_VALIDATION, PAPER2_*) and the code it describes: src/aead_mode.py for
 * configuration S, app.py for retention. Each claim is covered by a test in
 * tests/ (test_aead_mode, test_secure_api, test_privacy_retention). Keep it that
 * way when editing.
 */

// Floating labels around the visual: real components of the pipeline. On wide
// screens they sit in the margins beside the frame; below that, in a row under it.
const LABELS: { text: string; className: string; dur: number }[] = [
  { text: "HKDF-SHA-256", className: "right-full mr-4 top-[10%]", dur: 6 },
  { text: "Arnold cat map", className: "right-full mr-8 top-[42%]", dur: 6.5 },
  { text: "Logistic map", className: "right-full mr-3 top-[74%]", dur: 7.5 },
  { text: "AES-256-GCM-SIV", className: "left-full ml-3 top-[4%]", dur: 7 },
  { text: "GF(2⁸) · 0x11B", className: "left-full ml-7 top-[36%]", dur: 5.5 },
  { text: "HMAC-SHA-256", className: "left-full ml-4 top-[68%]", dur: 6.2 },
];

const BLOCKS = [
  {
    title: "What it does",
    body: "Upload an image and Q-CRYPT prepares it as a 128×128 grayscale square. With a 256-bit key it encrypts the image using AES-256-GCM-SIV by default, can split the result into k-of-n shares, and recovers it exactly from the ciphertext or from any k shares.",
  },
  {
    title: "The problem",
    body: "Images are highly redundant: neighbouring pixels are nearly equal, so careless encryption leaks shapes. Many image ciphers are then judged only by statistics such as entropy, correlation and NPCR/UACI, which describe how a ciphertext looks, not whether an attacker can read it.",
  },
  {
    title: "Why it matters",
    body: "A sensitive picture shouldn't depend on one holder, one file, or a server that keeps copies. Threshold sharing spreads it across n parties so any k can rebuild it, authentication makes a wrong key or an altered file fail loudly, and the server keeps nothing it doesn't need.",
  },
  {
    title: "The approach",
    body: "Your 256-bit key is expanded by HKDF-SHA-256, with a fresh public nonce per encryption. The default mode seals the image with AES-256-GCM-SIV, a standard misuse-resistant AEAD. Five research pipelines (chaotic, Arnold, quantum-inspired, GF(256) diffusion) stay available for study.",
  },
];

const FACTS = [
  { value: "256-bit", label: "secret key, never stored by the server" },
  { value: "AES-256", label: "GCM-SIV by default" },
  { value: "2/2 → 3/6", label: "supported share thresholds" },
  { value: "360", label: "automated tests, all passing" },
];

const FEATURES: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: ShieldCheck,
    title: "Standard encryption by default",
    body: "Images are sealed with AES-256-GCM-SIV under an HKDF-derived key and a fresh nonce. A wrong key, or one changed pixel or metadata byte, is rejected.",
  },
  {
    icon: Split,
    title: "k-of-n image sharing",
    body: "Split the ciphertext into shares over GF(2⁸) at 2/2, 2/3, 3/5 or 3/6. Any k of them reconstruct it, and fewer are rejected.",
  },
  {
    icon: EyeOff,
    title: "Keeps nothing it doesn't need",
    body: "Your original upload is never stored and your key never touches disk. Working files are deleted after 30 minutes, or at once with Delete now.",
  },
  {
    icon: FlaskConical,
    title: "Research pipelines, measured",
    body: "Five experimental configurations, A–E, with entropy, correlation, NPCR/UACI, PSNR, SSIM, timing and storage reported on every run.",
  },
];

export function Introduction() {
  return (
    <section id="intro" className="relative overflow-hidden border-t border-line">
      {/* Gradient lighting */}
      <div
        aria-hidden
        className="ambient pointer-events-none absolute right-[-10%] top-24 h-[620px] w-[760px] rounded-full opacity-70 blur-3xl"
      />
      <div aria-hidden className="bg-grid mask-radial pointer-events-none absolute inset-0 opacity-20" />

      <div className="relative mx-auto max-w-7xl px-4 py-28 sm:px-6 sm:py-36">
        {/* Headline + visual */}
        <div className="grid items-center gap-16 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-6">
            <Reveal>
              <Eyebrow index="01">Introduction</Eyebrow>
              <h2 className="text-[clamp(2.5rem,5.6vw,4.75rem)] font-semibold leading-[0.98] tracking-[-0.045em]">
                <span className="text-gradient">Your Images Deserve </span>
                <span className="font-serif font-normal italic tracking-[-0.01em] text-accent-gradient">
                  Real Encryption.
                </span>
              </h2>
            </Reveal>
            <Reveal delay={0.1}>
              <p className="mt-8 max-w-xl text-lg leading-relaxed text-muted">
                Q-CRYPT encrypts images with a standard authenticated cipher, splits them into k-of-n shares, and keeps
                nothing on the server it doesn&apos;t need. Alongside it sits a research lab of chaotic and
                quantum-inspired pipelines, measured rather than taken on trust.
              </p>
            </Reveal>
          </div>

          <Reveal delay={0.15} className="lg:col-span-6">
            <div className="relative mx-auto w-full max-w-[360px]">
              {LABELS.map((l, i) => (
                // Plain wrapper owns the position; inner motion layers own fade and bob,
                // so framer's transforms never overwrite the placement.
                <span key={l.text} aria-hidden className={`absolute z-10 hidden xl:block ${l.className}`}>
                  <motion.span
                    className="glass panel-edge block whitespace-nowrap rounded-full px-3 py-1 font-mono text-[11px] text-muted backdrop-blur-md"
                    initial={{ opacity: 0, scale: 0.9 }}
                    whileInView={{ opacity: 1, scale: 1 }}
                    viewport={{ once: true }}
                    transition={{ delay: 0.5 + i * 0.12, duration: 0.6 }}
                  >
                    <span
                      className="qc-bob flex items-center gap-1.5"
                      style={{ "--bob-dur": `${l.dur}s` } as React.CSSProperties}
                    >
                      <span className="h-1 w-1 rounded-full bg-highlight" />
                      {l.text}
                    </span>
                  </motion.span>
                </span>
              ))}
              <CipherVisual />
              <ul aria-label="Pipeline components" className="mt-4 flex flex-wrap justify-center gap-2 xl:hidden">
                {LABELS.map((l) => (
                  <li
                    key={l.text}
                    className="panel-edge rounded-full bg-surface px-2.5 py-1 font-mono text-[10px] text-muted"
                  >
                    {l.text}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-center text-[11px] leading-relaxed text-muted/80">
                Research layers (Arnold + logistic XOR), illustrated in your browser. The default mode uses
                AES-256-GCM-SIV.
              </p>
            </div>
          </Reveal>
        </div>

        {/* Editorial blocks */}
        <div className="mt-24 grid gap-x-10 gap-y-12 border-t border-line pt-12 md:grid-cols-2 lg:grid-cols-4">
          {BLOCKS.map((b, i) => (
            <Reveal key={b.title} delay={i * 0.08}>
              <p className="font-mono text-xs text-highlight">{String(i + 1).padStart(2, "0")}</p>
              <h3 className="mt-3 text-lg font-medium tracking-tight">{b.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-muted">{b.body}</p>
            </Reveal>
          ))}
        </div>

        {/* What makes it interesting */}
        <Reveal className="mt-16">
          <div className="panel-edge relative overflow-hidden rounded-3xl bg-subtle px-6 py-8 sm:px-10 sm:py-10">
            <div
              aria-hidden
              className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-[radial-gradient(circle,var(--glow-violet),transparent_70%)]"
            />
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-highlight">What makes it different</p>
            <p className="mt-4 max-w-4xl text-xl leading-snug tracking-tight sm:text-2xl">
              The research found that the quantum-inspired configurations A–D are affine maps under a fixed key and
              nonce, and breakable if a nonce is reused. So the studio defaults to{" "}
              <span className="text-highlight">AES-256-GCM-SIV</span>, the misuse-resistant standard that attack does
              not break.{" "}
              <span className="text-muted">It publishes the weakness and ships the fix.</span>
            </p>
            <a href="#journey" className="mt-6 inline-block text-sm text-highlight hover:underline">
              Read how that was found →
            </a>
          </div>
        </Reveal>

        {/* Facts */}
        <Reveal className="mt-6">
          <dl className="panel-edge grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-line md:grid-cols-4">
            {FACTS.map((f) => (
              <div key={f.label} className="flex flex-col-reverse bg-surface px-5 py-5">
                <dt className="mt-1 text-xs text-muted">{f.label}</dt>
                <dd className="font-mono text-xl tracking-tight sm:text-2xl">{f.value}</dd>
              </div>
            ))}
          </dl>
        </Reveal>

        {/* Feature cards */}
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={i * 0.08} y={32}>
              <FeatureCard {...f} />
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function FeatureCard({ icon: Icon, title, body }: { icon: LucideIcon; title: string; body: string }) {
  // A soft spotlight that follows the pointer across the card.
  const onMove = (e: MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };
  return (
    <article
      onMouseMove={onMove}
      className="panel-edge card-interactive group relative h-full overflow-hidden rounded-3xl bg-subtle p-7"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        style={{ background: "radial-gradient(320px circle at var(--mx, 50%) var(--my, 0%), var(--accent-soft), transparent 70%)" }}
      />
      <span className="relative grid h-11 w-11 place-items-center rounded-xl border border-line-strong bg-surface text-highlight transition-all duration-500 group-hover:border-accent group-hover:shadow-[0_0_24px_-6px_var(--glow)]">
        <Icon size={19} strokeWidth={1.75} className="transition-transform duration-500 group-hover:scale-110" />
      </span>
      <h3 className="relative mt-6 text-lg font-medium tracking-tight">{title}</h3>
      <p className="relative mt-3 text-sm leading-relaxed text-muted">{body}</p>
    </article>
  );
}
