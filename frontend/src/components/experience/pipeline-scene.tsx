"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useMotionValueEvent, useScroll, useTransform } from "framer-motion";
import {
  arnoldDestinations,
  buildPlaintext,
  entropy,
  horizontalCorrelation,
  logisticStream,
} from "@/lib/cipher-demo";
import { Eyebrow } from "./reveal";

const N = 96; // demo resolution (the studio itself works at 128×128)
const ARNOLD_ROUNDS = 5;

const STAGES = [
  {
    key: "plain",
    title: "Plaintext",
    body: "A grayscale image: strong structure, neighbouring pixels nearly identical.",
  },
  {
    key: "arnold",
    title: "Arnold scrambling",
    body: `The cat map (x, y) → (x + y, x + 2y) mod ${N}, applied ${ARNOLD_ROUNDS} times. Every pixel moves; no value changes.`,
  },
  {
    key: "xor",
    title: "Logistic keystream · XOR",
    body: "A chaotic logistic-map stream is XORed in, row by row. Now the values change too.",
  },
  {
    key: "cipher",
    title: "Ciphertext",
    body: "Flat histogram, near-zero correlation. It looks secure, and that alone proves nothing. That's what the research tested.",
  },
] as const;

const BOUNDS = { plainEnd: 0.1, arnoldEnd: 0.42, xorEnd: 0.7 };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/* --------------------------------- Scene ---------------------------------- */

export function PipelineScene() {
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const entropyEl = useRef<HTMLSpanElement>(null);
  const corrEl = useRef<HTMLSpanElement>(null);
  const data = useRef<{
    plain: Uint8Array;
    dest: Uint32Array;
    ks: Uint8Array;
    frame: Uint8Array;
    img: ImageData;
  } | null>(null);
  const [stage, setStage] = useState(0);
  const [ctaOn, setCtaOn] = useState(false);

  const { scrollYProgress } = useScroll({ target: container, offset: ["start start", "end end"] });
  const sweep = useTransform(scrollYProgress, [BOUNDS.arnoldEnd, BOUNDS.xorEnd], ["0%", "100%"], { clamp: true });
  const sweepOpacity = useTransform(
    scrollYProgress,
    [BOUNDS.arnoldEnd - 0.01, BOUNDS.arnoldEnd + 0.02, BOUNDS.xorEnd - 0.02, BOUNDS.xorEnd],
    [0, 1, 1, 0],
  );
  const frameScale = useTransform(scrollYProgress, [0, 0.12, 0.85, 1], [0.9, 1, 1, 1.06]);
  const frameGlow = useTransform(scrollYProgress, [0.6, 0.8], [0, 1]);
  const cta = useTransform(scrollYProgress, [0.82, 0.94], [0, 1]);
  const ctaY = useTransform(scrollYProgress, [0.82, 0.94], [24, 0]);

  const draw = (p: number) => {
    const d = data.current;
    const cv = canvas.current;
    if (!d || !cv) return;
    const { plain, dest, ks, frame, img } = d;

    const tA = easeInOut(clamp01((p - BOUNDS.plainEnd) / (BOUNDS.arnoldEnd - BOUNDS.plainEnd)));
    const tX = clamp01((p - BOUNDS.arnoldEnd) / (BOUNDS.xorEnd - BOUNDS.arnoldEnd));

    if (tA < 1) {
      // Pixels travel from their source towards their Arnold destination.
      frame.fill(0);
      for (let i = 0; i < plain.length; i++) {
        const sx = i % N;
        const sy = (i / N) | 0;
        const di = dest[i];
        const dx = di % N;
        const dy = (di / N) | 0;
        // Stagger: pixels depart at slightly different times for a fluid swirl.
        const local = clamp01(tA * 1.35 - ((sx + sy) / (2 * N)) * 0.35);
        const x = Math.round(sx + (dx - sx) * local);
        const y = Math.round(sy + (dy - sy) * local);
        frame[y * N + x] = plain[i];
      }
      if (tA === 0) frame.set(plain);
    } else {
      const rowsDone = tX * N;
      for (let i = 0; i < plain.length; i++) {
        const di = dest[i];
        const row = (di / N) | 0;
        frame[di] = row < rowsDone ? plain[i] ^ ks[di] : plain[i];
      }
    }

    const px = img.data;
    for (let i = 0; i < frame.length; i++) {
      const v = frame[i];
      px[i * 4] = v;
      px[i * 4 + 1] = v;
      px[i * 4 + 2] = v;
      px[i * 4 + 3] = 255;
    }
    cv.getContext("2d")!.putImageData(img, 0, 0);

    if (entropyEl.current) entropyEl.current.textContent = entropy(frame).toFixed(3);
    if (corrEl.current) corrEl.current.textContent = horizontalCorrelation(frame, N).toFixed(3);
  };

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    cv.width = cv.height = N;
    data.current = {
      plain: buildPlaintext(N),
      dest: arnoldDestinations(N, ARNOLD_ROUNDS),
      ks: logisticStream(N * N),
      frame: new Uint8Array(N * N),
      img: new ImageData(N, N),
    };
    draw(scrollYProgress.get());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useMotionValueEvent(scrollYProgress, "change", (p) => {
    draw(p);
    const s = p < BOUNDS.plainEnd ? 0 : p < BOUNDS.arnoldEnd ? 1 : p < BOUNDS.xorEnd ? 2 : 3;
    setStage((prev) => (prev === s ? prev : s));
    // The CTA fades in near the end; until then it is out of the tab order
    // (state flips only when the threshold is crossed, so no per-frame renders).
    const on = p >= 0.86;
    setCtaOn((prev) => (prev === on ? prev : on));
  });

  return (
    <section id="pipeline" ref={container} className="relative h-[300vh] border-t border-line">
      <div className="sticky top-0 flex h-[100svh] flex-col overflow-hidden pt-14">
        <div className="bg-grid mask-radial pointer-events-none absolute inset-0 opacity-25" />
        <div className="relative mx-auto flex h-full w-full max-w-7xl flex-col justify-center gap-5 px-4 py-6 sm:px-6 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-16">
          {/* Narrative */}
          <div className="order-2 lg:order-1">
            <div className="hidden sm:block">
              <Eyebrow index="03">The pipeline</Eyebrow>
            </div>
            <h2 className="hidden text-[clamp(1.75rem,4vw,3rem)] font-semibold leading-[1.05] tracking-[-0.035em] sm:block">
              Watch an image{" "}
              <span className="font-serif font-normal italic tracking-[-0.01em] text-accent-gradient">become noise.</span>
            </h2>
            <ol className="mt-4 space-y-1 sm:mt-8">
              {STAGES.map((s, i) => {
                const on = i === stage;
                return (
                  <li
                    key={s.key}
                    aria-current={on ? "step" : undefined}
                    className={`rounded-2xl border px-4 py-3 transition-colors duration-500 ${
                      on ? "border-line-strong bg-surface text-fg" : "border-transparent text-muted"
                    } ${on ? "" : "hidden sm:block"}`}
                  >
                    <p className="flex items-center gap-3 text-sm font-medium">
                      <span className={`font-mono text-xs ${on ? "text-highlight" : "text-muted"}`}>
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {s.title}
                    </p>
                    <div
                      className={`grid transition-all duration-500 ${on ? "mt-2 grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
                    >
                      <p className="overflow-hidden pl-8 text-sm leading-relaxed text-muted">{s.body}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Canvas */}
          <div className="order-1 flex flex-col items-center lg:order-2">
            <motion.div style={{ scale: frameScale }} className="relative w-[min(78vw,56svh,560px)]">
              <motion.div
                aria-hidden
                style={{ opacity: frameGlow }}
                className="absolute -inset-10 rounded-full blur-3xl"
              >
                <div className="ambient h-full w-full rounded-full" />
              </motion.div>
              <div className="relative overflow-hidden rounded-2xl border border-line-strong bg-subtle p-2 window-glow">
                <div className="relative overflow-hidden rounded-xl">
                  <canvas
                    ref={canvas}
                    role="img"
                    aria-label={`Demo image at stage: ${STAGES[stage].title}`}
                    className="pixelated block aspect-square w-full"
                  />
                  <motion.div
                    aria-hidden
                    style={{ top: sweep, opacity: sweepOpacity }}
                    className="absolute inset-x-0 h-[3px] -translate-y-1/2 bg-highlight shadow-[0_0_14px_2px_color-mix(in_srgb,var(--highlight)_45%,transparent)]"
                  />
                </div>
                <div className="flex items-center justify-between px-2 pb-1 pt-3 font-mono text-[11px] text-muted">
                  <span>
                    {N}×{N} · uint8
                  </span>
                  <span className="flex gap-4">
                    <span>
                      H <span ref={entropyEl} className="tabular text-fg">0.000</span> bits
                    </span>
                    <span>
                      ρ<sub>h</sub> <span ref={corrEl} className="tabular text-fg">0.000</span>
                    </span>
                  </span>
                </div>
              </div>
            </motion.div>
            <p className="mt-4 hidden max-w-md text-center text-[11px] leading-relaxed text-muted/80 sm:block">
              Live in your browser: real Arnold and logistic-XOR steps on a demo image, with entropy (H) and adjacent-pixel
              correlation (ρ) measured each frame. The studio&apos;s server pipeline adds the quantum-inspired operations
              and GF(256) diffusion.
            </p>
            <motion.a
              href="#app"
              style={{ opacity: cta, y: ctaY }}
              tabIndex={ctaOn ? undefined : -1}
              aria-hidden={ctaOn ? undefined : true}
              className="btn-primary mt-5 flex h-10 items-center gap-2 rounded-full px-5 text-sm font-medium"
            >
              Now try it on your own image ↓
            </motion.a>
          </div>
        </div>
      </div>
    </section>
  );
}
