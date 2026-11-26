"use client";

import { useEffect, useRef, useState } from "react";
import { visibleLoop } from "@/lib/visible-loop";
import { arnoldDestinations, buildPlaintext, demoEncrypt, entropy, horizontalCorrelation, logisticStream } from "@/lib/cipher-demo";

const N = 64;
// Loop timing (ms): hold plaintext → encrypt sweep → hold ciphertext → decrypt sweep.
const HOLD_PLAIN = 1400;
const SWEEP = 1900;
const HOLD_CIPHER = 2200;
const CYCLE = HOLD_PLAIN + SWEEP + HOLD_CIPHER + SWEEP;

type Label = "Plaintext" | "Encrypting" | "Ciphertext" | "Decrypting";

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** Where the diagonal cut sits (0 = top-left corner, 1 = bottom-right) at time t in the loop. */
function cutAt(t: number): { cut: number; label: Label } {
  const m = t % CYCLE;
  if (m < HOLD_PLAIN) return { cut: 0, label: "Plaintext" };
  if (m < HOLD_PLAIN + SWEEP) return { cut: easeInOut((m - HOLD_PLAIN) / SWEEP), label: "Encrypting" };
  if (m < HOLD_PLAIN + SWEEP + HOLD_CIPHER) return { cut: 1, label: "Ciphertext" };
  return { cut: 1 - easeInOut((m - HOLD_PLAIN - SWEEP - HOLD_CIPHER) / SWEEP), label: "Decrypting" };
}

/**
 * An image being encrypted and decrypted on a loop. A cyan diagonal cut sweeps
 * across it; behind the cut the pixels are the (Arnold + logistic-XOR)
 * ciphertext. Entropy and correlation are measured from each frame.
 */
export function CipherVisual() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const hEl = useRef<HTMLSpanElement>(null);
  const rEl = useRef<HTMLSpanElement>(null);
  const [label, setLabel] = useState<Label>("Plaintext");

  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    cv.width = cv.height = N;

    const plain = buildPlaintext(N);
    const cipher = demoEncrypt(plain, arnoldDestinations(N, 5), logisticStream(N * N, 0.271828));
    const frame = new Uint8Array(N * N);
    const img = new ImageData(N, N);
    const css = getComputedStyle(document.documentElement);
    const hex = (css.getPropertyValue("--highlight").trim() || "#c0352b").replace("#", "");
    const cyan = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));

    const render = (cut: number) => {
      const c = cut * (2 * N + 2) - 1; // anti-diagonal position x + y = c
      const px = img.data;
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const i = y * N + x;
          const d = x + y - c;
          const v = d < 0 ? cipher[i] : plain[i];
          frame[i] = v;
          const edge = cut > 0 && cut < 1 && Math.abs(d) < 1.2;
          px[i * 4] = edge ? cyan[0] : v;
          px[i * 4 + 1] = edge ? cyan[1] : v;
          px[i * 4 + 2] = edge ? cyan[2] : v;
          px[i * 4 + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      if (hEl.current) hEl.current.textContent = entropy(frame).toFixed(2);
      if (rEl.current) rEl.current.textContent = horizontalCorrelation(frame, N).toFixed(2);
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      render(0.5);
      return;
    }

    let elapsed = 0;
    let lastLabel: Label = "Plaintext";
    // Runs only while on screen and the tab is visible; no frames are scheduled otherwise.
    return visibleLoop(cv, (_now, dt) => {
      elapsed += dt;
      const { cut, label: l } = cutAt(elapsed);
      render(cut);
      if (l !== lastLabel) {
        lastLabel = l;
        setLabel(l); // re-renders only when the caption changes, not every frame
      }
    });
  }, []);

  return (
    <figure className="window-glow relative overflow-hidden rounded-2xl bg-subtle p-2">
      <div className="flex items-center justify-between px-2 pb-2 pt-1 font-mono text-[11px] text-muted">
        <span className="flex items-center gap-2">
          <span
            className={`h-1.5 w-1.5 rounded-full transition-colors ${
              label === "Ciphertext" ? "bg-accent" : label === "Plaintext" ? "bg-muted" : "bg-highlight"
            }`}
          />
          <span className="text-fg">{label}</span>
        </span>
        <span>{N}×{N} · uint8</span>
      </div>
      <canvas
        ref={canvas}
        role="img"
        aria-label="An image being encrypted into noise and decrypted back, on a loop"
        className="pixelated block aspect-square w-full rounded-xl"
      />
      <figcaption className="flex items-center justify-between px-2 pb-1 pt-2.5 font-mono text-[11px] text-muted">
        <span>Arnold + logistic XOR</span>
        <span className="flex gap-3">
          <span>
            H <span ref={hEl} className="tabular text-fg">0.00</span>
          </span>
          <span>
            ρ <span ref={rEl} className="tabular text-fg">0.00</span>
          </span>
        </span>
      </figcaption>
    </figure>
  );
}
