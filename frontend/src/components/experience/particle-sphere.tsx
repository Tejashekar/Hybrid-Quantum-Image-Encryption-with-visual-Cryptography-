"use client";

import { useEffect, useRef } from "react";

const COUNT = 150;
const LINK = 0.36; // max chord length (unit sphere) for a connection
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

type Particle = {
  // Target on the unit sphere
  sx: number;
  sy: number;
  sz: number;
  // Scattered start position (screen space, relative to centre, in radii)
  ox: number;
  oy: number;
  delay: number;
};

/**
 * Particles drift in from a scattered field, settle onto a Fibonacci sphere,
 * and link to their neighbours as they arrive, forming a rotating lattice.
 * When `exiting` turns true, the lattice expands slightly and fades out.
 */
export function ParticleSphere({ className = "", exiting = false }: { className?: string; exiting?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const exitRef = useRef(exiting);
  useEffect(() => {
    exitRef.current = exiting;
  }, [exiting]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const particles: Particle[] = [];
    for (let i = 0; i < COUNT; i++) {
      const y = 1 - (i / (COUNT - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const theta = GOLDEN * i;
      const angle = Math.random() * Math.PI * 2;
      const dist = 1.6 + Math.random() * 2.2;
      particles.push({
        sx: Math.cos(theta) * r,
        sy: y,
        sz: Math.sin(theta) * r,
        ox: Math.cos(angle) * dist,
        oy: Math.sin(angle) * dist * 0.7,
        delay: Math.random() * 0.45,
      });
    }
    const links: [number, number][] = [];
    for (let i = 0; i < COUNT; i++) {
      for (let j = i + 1; j < COUNT; j++) {
        const a = particles[i];
        const b = particles[j];
        const d = Math.hypot(a.sx - b.sx, a.sy - b.sy, a.sz - b.sz);
        if (d < LINK) links.push([i, j]);
      }
    }

    const css = getComputedStyle(document.documentElement);
    const highlight = css.getPropertyValue("--highlight").trim() || "#c0352b";
    const accent = css.getPropertyValue("--accent").trim() || "#e7473c";

    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const pos = new Float32Array(COUNT * 3); // projected x, y, depth (0 back – 1 front)
    const arrived = new Float32Array(COUNT);
    const start = performance.now();
    let exitStart = 0;
    let raf = 0;

    const ease = (t: number) => 1 - Math.pow(1 - t, 3);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const t = (now - start) / 1000;
      const R = Math.min(w, h) * 0.3;
      const cx = w / 2;
      const cy = h / 2;
      const rotY = t * 0.35;
      const tilt = -0.35;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(tilt);
      const sinX = Math.sin(tilt);

      if (exitRef.current && !exitStart) exitStart = now;
      const exit = exitStart ? Math.min(1, (now - exitStart) / 700) : 0;
      const scale = 1 + ease(exit) * 0.25;

      for (let i = 0; i < COUNT; i++) {
        const p = particles[i];
        // rotate around Y, then tilt around X
        const x1 = p.sx * cosY + p.sz * sinY;
        const z1 = -p.sx * sinY + p.sz * cosY;
        const y2 = p.sy * cosX - z1 * sinX;
        const z2 = p.sy * sinX + z1 * cosX;
        const persp = 1 / (1.9 - z2 * 0.55);
        const tx = x1 * persp * 1.9;
        const ty = y2 * persp * 1.9;
        const k = ease(Math.min(1, Math.max(0, (t - 0.15 - p.delay) / 1.1)));
        arrived[i] = k;
        pos[i * 3] = cx + (p.ox + (tx - p.ox) * k) * R * scale;
        pos[i * 3 + 1] = cy + (p.oy + (ty - p.oy) * k) * R * scale;
        pos[i * 3 + 2] = (z2 + 1) / 2;
      }

      ctx.clearRect(0, 0, w, h);
      const fade = 1 - exit;

      ctx.lineWidth = 0.6;
      ctx.strokeStyle = accent;
      for (const [a, b] of links) {
        const k = Math.min(arrived[a], arrived[b]);
        if (k < 0.6) continue;
        const depth = (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2;
        ctx.globalAlpha = ((k - 0.6) / 0.4) * (0.08 + depth * 0.4) * fade;
        ctx.beginPath();
        ctx.moveTo(pos[a * 3], pos[a * 3 + 1]);
        ctx.lineTo(pos[b * 3], pos[b * 3 + 1]);
        ctx.stroke();
      }

      ctx.fillStyle = highlight;
      for (let i = 0; i < COUNT; i++) {
        const depth = pos[i * 3 + 2];
        const intro = Math.min(1, t / 0.4);
        ctx.globalAlpha = (0.25 + depth * 0.75) * intro * fade;
        ctx.beginPath();
        ctx.arc(pos[i * 3], pos[i * 3 + 1], 0.6 + depth * 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={ref} aria-hidden className={className} />;
}
