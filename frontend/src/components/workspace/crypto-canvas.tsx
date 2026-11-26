"use client";

import { useEffect, useRef } from "react";

/**
 * A visual *representation* of an encrypt or decrypt request.
 *
 * It works on its own decoded copy of the images and never touches the
 * plaintext, the ciphertext or the request. The real operation runs on the
 * server; this canvas only reacts to its outcome:
 *  - while the request is in flight it scans (and, for encryption, pixelates and dissolves),
 *  - on success it reveals the image the server actually returned, ending on an exact copy of it,
 *  - on failure it glitches red and stops. No reveal is ever drawn for a failed request.
 */

export type CanvasRun = {
  id: number;
  mode: "encrypt" | "decrypt";
  from: string | null;
  to: string | null;
  status: "working" | "success" | "error";
};

type Px = { w: number; h: number; data: Uint8ClampedArray };

const MAX_SIDE = 192;

async function loadPixels(url: string): Promise<Px> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * s));
  const h = Math.max(1, Math.round(img.naturalHeight * s));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, w, h);
  return { w, h, data: ctx.getImageData(0, 0, w, h).data };
}

/** Nearest-neighbour resample so two images can be blended pixel for pixel. */
function resample(p: Px, w: number, h: number): Px {
  if (p.w === w && p.h === h) return p;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(p.h - 1, Math.floor((y * p.h) / h));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(p.w - 1, Math.floor((x * p.w) / w));
      const i = (y * w + x) * 4;
      const j = (sy * p.w + sx) * 4;
      data[i] = p.data[j];
      data[i + 1] = p.data[j + 1];
      data[i + 2] = p.data[j + 2];
      data[i + 3] = 255;
    }
  }
  return { w, h, data };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const lum = (d: Uint8ClampedArray, i: number) => (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0;

// Encryption choreography (ms). The reveal waits for the server's answer.
const E_PIXELATE = 650;
const E_DISSOLVE = 550;
const E_REVEAL = 600;
// Decryption choreography (ms).
const D_SCAN = 750;
const D_CONVERGE = 1100;
const ERR = 520;

type Particle = { x: number; y: number; vy: number; life: number };

export function CryptoCanvas({
  run,
  onSettled,
  className = "",
}: {
  run: CanvasRun | null;
  onSettled: (id: number) => void;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runRef = useRef(run);
  const settledRef = useRef(onSettled);
  useEffect(() => {
    runRef.current = run;
    settledRef.current = onSettled;
  });

  const runId = run?.id;
  useEffect(() => {
    const first = runRef.current;
    const canvas = canvasRef.current;
    if (!first || runId === undefined || !canvas) return;
    const ctx = canvas.getContext("2d")!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let cancelled = false;
    let settled = false;
    const settle = () => {
      if (settled || cancelled) return;
      settled = true;
      settledRef.current(runId);
    };

    let src: Px | null = null;
    let dst: Px | null = null;
    let dstLoading = false;
    let dstFailed = false;
    let buf: Px | null = null; // the frame being composed
    let starts: Float32Array | null = null; // decrypt: per-pixel start positions + delays
    const offscreen = document.createElement("canvas");
    const octx = offscreen.getContext("2d")!;
    const particles: Particle[] = [];

    const t0 = performance.now();
    let phase: "a" | "b" | "hold" | "reveal" | "error" = "a";
    let phaseStart = t0;
    let scanY = 0; // in buffer rows
    let showScan = true;

    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    const blit = (p: Px) => {
      fit();
      if (offscreen.width !== p.w || offscreen.height !== p.h) {
        offscreen.width = p.w;
        offscreen.height = p.h;
      }
      octx.putImageData(new ImageData(p.data as unknown as Uint8ClampedArray<ArrayBuffer>, p.w, p.h), 0, 0);
      const W = canvas.width;
      const H = canvas.height;
      const s = Math.min(W / p.w, H / p.h);
      const dw = p.w * s;
      const dh = p.h * s;
      const ox = (W - dw) / 2;
      const oy = (H - dh) / 2;
      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(offscreen, ox, oy, dw, dh);
      return { ox, oy, s, dw };
    };

    const drawScan = (r: { ox: number; oy: number; s: number; dw: number }, y: number, color: string) => {
      const sy = r.oy + y * r.s;
      const g = ctx.createLinearGradient(0, sy - 40 * r.s, 0, sy);
      g.addColorStop(0, "rgba(231,71,60,0)");
      g.addColorStop(1, color === "danger" ? "rgba(248,113,113,0.28)" : "rgba(231,71,60,0.22)");
      ctx.fillStyle = g;
      ctx.fillRect(r.ox, sy - 40 * r.s, r.dw, 40 * r.s);
      ctx.fillStyle = color === "danger" ? "rgba(248,113,113,0.95)" : "rgba(255,150,140,0.95)";
      ctx.shadowColor = color === "danger" ? "rgba(248,113,113,0.9)" : "rgba(231,71,60,0.9)";
      ctx.shadowBlur = 12 * (r.s / 3);
      ctx.fillRect(r.ox, sy - Math.max(1, r.s / 2), r.dw, Math.max(1.5, r.s * 0.8));
      ctx.shadowBlur = 0;
    };

    const drawParticles = (r: { ox: number; oy: number; s: number }) => {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.y += p.vy;
        p.life -= 1;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.fillStyle = `rgba(231,71,60,${Math.min(1, p.life / 30) * 0.9})`;
        const size = Math.max(1, r.s * 0.9);
        ctx.fillRect(r.ox + p.x * r.s, r.oy + p.y * r.s, size, size);
      }
    };

    const emit = (w: number, y: number, n: number) => {
      for (let i = 0; i < n; i++) {
        particles.push({ x: Math.random() * w, y, vy: -(0.25 + Math.random() * 1.1), life: 24 + Math.random() * 30 });
      }
    };

    // Rows shifted sideways during a glitch frame.
    const glitchRows = (h: number, now: number, strength: number) => {
      const rows = new Int16Array(h);
      if (((now / 70) | 0) % 6 !== 0) return rows;
      for (let k = 0; k < 3; k++) {
        const start = (Math.random() * h) | 0;
        const len = 2 + ((Math.random() * h * 0.06) | 0);
        const off = ((Math.random() - 0.5) * strength) | 0;
        for (let y = start; y < Math.min(h, start + len); y++) rows[y] = off;
      }
      return rows;
    };

    const maybeLoadDst = () => {
      const cur = runRef.current;
      if (!cur || cur.status !== "success" || !cur.to || dst || dstLoading || dstFailed) return;
      dstLoading = true;
      loadPixels(cur.to)
        .then((p) => {
          if (cancelled || !src) return;
          // Encrypt works in the plaintext's grid; decrypt in the recovered image's grid.
          if (cur.mode === "encrypt") dst = resample(p, src.w, src.h);
          else {
            dst = p;
            src = resample(src, p.w, p.h);
            buf = { w: p.w, h: p.h, data: new Uint8ClampedArray(p.w * p.h * 4) };
          }
        })
        .catch(() => {
          dstFailed = true;
        })
        .finally(() => {
          dstLoading = false;
        });
    };

    const frame = (now: number) => {
      if (cancelled) return;
      const cur = runRef.current;
      if (!cur || !src || !buf) return;
      maybeLoadDst();
      const { w, h } = src;
      const S = src.data;
      const B = buf.data;
      const status = cur.status;
      const pt = now - phaseStart;

      if (reduce) {
        if (status === "error" || (status === "success" && (dst || dstFailed))) return settle();
        raf = requestAnimationFrame(frame);
        return;
      }

      // A failed request interrupts whatever is playing.
      if (status === "error" && phase !== "error") {
        phase = "error";
        phaseStart = now;
      }
      // The server returned an image we can't read: settle and let the page show the file itself.
      if (status === "success" && dstFailed) return settle();

      if (cur.mode === "encrypt") {
        const glitch = phase === "b" || phase === "hold" || phase === "error" ? glitchRows(h, now, phase === "error" ? 18 : 10) : null;
        if (phase === "a") {
          scanY = clamp01(pt / E_PIXELATE) * h;
          if (pt >= E_PIXELATE) {
            phase = "b";
            phaseStart = now;
          }
        } else if (phase === "b") {
          scanY = clamp01(pt / E_DISSOLVE) * h;
          if (pt >= E_DISSOLVE) {
            phase = "hold";
            phaseStart = now;
          }
        } else if (phase === "hold") {
          scanY = ((pt % 900) / 900) * h;
          if (status === "success" && dst) {
            phase = "reveal";
            phaseStart = now;
          }
        } else if (phase === "reveal") {
          scanY = clamp01(pt / E_REVEAL) * h;
        }
        const block = 4;
        const errK = clamp01(pt / 200);
        // 0 plain · 1 pixelated · 2 noise · 3 real ciphertext · 4 error tint
        for (let y = 0; y < h; y++) {
          const shift = glitch ? glitch[y] : 0;
          const above = y < scanY;
          const by = Math.min(h - 1, y - (y % block) + (block >> 1));
          const kind =
            phase === "error" ? 4
            : phase === "a" ? (above ? 1 : 0)
            : phase === "b" ? (above ? 2 : 1)
            : phase === "hold" ? 2
            : above && dst ? 3
            : 2;
          for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            const xs = Math.min(w - 1, Math.max(0, x + shift));
            if (kind === 3) {
              // reveal: everything above the line is the real ciphertext, unaltered
              B[i] = dst!.data[i];
              B[i + 1] = dst!.data[i + 1];
              B[i + 2] = dst!.data[i + 2];
            } else if (kind === 2) {
              const v = (Math.random() * 256) | 0;
              B[i] = v * 0.62;
              B[i + 1] = v * 0.8;
              B[i + 2] = Math.min(255, v * 0.95 + 18);
            } else if (kind === 1) {
              const bx = Math.min(w - 1, xs - (xs % block) + (block >> 1));
              const v = lum(S, (by * w + bx) * 4);
              B[i] = v * 0.4;
              B[i + 1] = v * 0.72;
              B[i + 2] = Math.min(255, v * 0.92 + 36);
            } else {
              const v = lum(S, (y * w + xs) * 4);
              if (kind === 4) {
                B[i] = v + (Math.min(255, v * 0.9 + 70) - v) * errK;
                B[i + 1] = v + (v * 0.42 - v) * errK;
                B[i + 2] = v + (v * 0.48 - v) * errK;
              } else {
                B[i] = v;
                B[i + 1] = v;
                B[i + 2] = v;
              }
            }
            B[i + 3] = 255;
          }
        }
        const rect = blit(buf);
        if (phase !== "error" && phase !== "reveal") emit(w, scanY, phase === "a" ? 3 : 7);
        drawParticles(rect);
        if (phase !== "error" && showScan) drawScan(rect, scanY, "accent");
        if (phase === "reveal" && pt >= E_REVEAL) {
          // Final frame: the exact ciphertext, no effects.
          if (dst) blit(dst);
          return settle();
        }
        if (phase === "error" && pt >= ERR) {
          blit(src);
          return settle();
        }
      } else {
        // ---------------------------- decrypt ----------------------------
        if (phase === "a") {
          scanY = ((pt % D_SCAN) / D_SCAN) * h;
          if (pt >= D_SCAN && status === "success" && dst && buf.w === dst.w) {
            phase = "reveal";
            phaseStart = now;
            const n = dst.w * dst.h;
            starts = new Float32Array(n * 3);
            for (let k = 0; k < n; k++) {
              const ty = Math.floor(k / dst.w);
              starts[k * 3] = Math.random() * dst.w;
              starts[k * 3 + 1] = Math.random() * dst.h;
              starts[k * 3 + 2] = (ty / dst.h) * 380 + Math.random() * 180; // delay
            }
          }
        }
        if (phase === "a" || phase === "error") {
          const glitch = phase === "error" ? glitchRows(h, now, 18) : null;
          const k = phase === "error" ? clamp01(pt / 200) : 0;
          for (let y = 0; y < buf.h; y++) {
            const near = phase === "a" ? Math.max(0, 1 - Math.abs(y - scanY) / 5) : 0;
            const shift = glitch ? glitch[y] : 0;
            for (let x = 0; x < buf.w; x++) {
              const i = (y * buf.w + x) * 4;
              const xs = Math.min(buf.w - 1, Math.max(0, x + shift));
              const v = lum(S, (y * buf.w + xs) * 4);
              if (phase === "error") {
                B[i] = v + (Math.min(255, v * 0.9 + 70) - v) * k;
                B[i + 1] = v + (v * 0.42 - v) * k;
                B[i + 2] = v + (v * 0.48 - v) * k;
              } else {
                // a faint cyan "reading" band around the scan line
                B[i] = v * (1 - near * 0.5);
                B[i + 1] = Math.min(255, v + near * 70);
                B[i + 2] = Math.min(255, v + near * 110);
              }
              B[i + 3] = 255;
            }
          }
          const rect = blit(buf);
          if (phase === "a") drawScan(rect, scanY, "accent");
          if (phase === "error" && pt >= ERR) {
            blit(src);
            return settle();
          }
        } else if (phase === "reveal" && dst && starts) {
          const D = dst.data;
          const W = dst.w;
          const H = dst.h;
          const fade = 1 - clamp01(pt / 450); // the ciphertext fades out underneath
          for (let i = 0; i < W * H * 4; i += 4) {
            const v = lum(S, i) * fade * 0.55;
            B[i] = v * 0.5;
            B[i + 1] = v * 0.75;
            B[i + 2] = v;
            B[i + 3] = 255;
          }
          let done = true;
          for (let k = 0; k < W * H; k++) {
            const p = clamp01((pt - starts[k * 3 + 2]) / 650);
            if (p < 1) done = false;
            if (p <= 0) continue;
            const e = easeOut(p);
            const tx = k % W;
            const ty = (k / W) | 0;
            const x = Math.round(starts[k * 3] + (tx - starts[k * 3]) * e);
            const y = Math.round(starts[k * 3 + 1] + (ty - starts[k * 3 + 1]) * e);
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            const i = (y * W + x) * 4;
            const j = k * 4;
            // in flight: cyan-tinted; landed: the recovered value, exactly
            const tint = 1 - p;
            B[i] = D[j] * (1 - tint) + D[j] * 0.45 * tint;
            B[i + 1] = D[j + 1] * (1 - tint) + Math.min(255, D[j + 1] * 0.8 + 40) * tint;
            B[i + 2] = D[j + 2] * (1 - tint) + Math.min(255, D[j + 2] + 90) * tint;
          }
          blit(buf);
          if (done || pt > D_CONVERGE + 400) {
            blit(dst); // final frame: the exact recovered image
            return settle();
          }
        }
      }
      raf = requestAnimationFrame(frame);
    };

    (async () => {
      try {
        if (first.from) src = await loadPixels(first.from);
      } catch {
        src = null;
      }
      if (cancelled) return;
      if (!src) {
        // Nothing to animate from: just wait for the outcome.
        const wait = () => {
          if (cancelled) return;
          const s = runRef.current?.status;
          if (s && s !== "working") return settle();
          raf = requestAnimationFrame(wait);
        };
        raf = requestAnimationFrame(wait);
        return;
      }
      buf = { w: src.w, h: src.h, data: new Uint8ClampedArray(src.data) };
      showScan = true;
      raf = requestAnimationFrame(frame);
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [runId]);

  return <canvas ref={canvasRef} aria-hidden className={`h-full w-full ${className}`} />;
}
