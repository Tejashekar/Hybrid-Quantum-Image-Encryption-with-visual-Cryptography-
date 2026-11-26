"use client";

import { useEffect, useRef } from "react";
import { visibleLoop } from "@/lib/visible-loop";

/**
 * A sparse field of slowly drifting particles with faint links between near
 * neighbours and a touch of pointer parallax. Pauses off-screen; static under
 * reduced motion.
 */
export function DriftField({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    type P = { x: number; y: number; vx: number; vy: number; z: number };
    let ps: P[] = [];
    let w = 0;
    let h = 0;
    let colors = { dot: "#c0352b", line: "#e7473c" };
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

    const readColors = () => {
      const s = getComputedStyle(document.documentElement);
      colors = {
        dot: s.getPropertyValue("--highlight").trim() || colors.dot,
        line: s.getPropertyValue("--accent").trim() || colors.line,
      };
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(90, (w * h) / 16000));
      ps = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.12,
        vy: (Math.random() - 0.5) * 0.12,
        z: 0.3 + Math.random() * 0.7, // depth: nearer particles are brighter and move more
      }));
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;
      const pos = ps.map((p) => {
        if (!reduce) {
          p.x = (p.x + p.vx * p.z + w) % w;
          p.y = (p.y + p.vy * p.z + h) % h;
        }
        return [p.x + pointer.x * p.z * 14, p.y + pointer.y * p.z * 14, p.z] as const;
      });

      ctx.strokeStyle = colors.line;
      ctx.lineWidth = 0.6;
      const MAX = 120;
      for (let i = 0; i < pos.length; i++) {
        for (let j = i + 1; j < pos.length; j++) {
          const dx = pos[i][0] - pos[j][0];
          const dy = pos[i][1] - pos[j][1];
          const d = Math.hypot(dx, dy);
          if (d > MAX) continue;
          ctx.globalAlpha = (1 - d / MAX) * 0.18 * Math.min(pos[i][2], pos[j][2]);
          ctx.beginPath();
          ctx.moveTo(pos[i][0], pos[i][1]);
          ctx.lineTo(pos[j][0], pos[j][1]);
          ctx.stroke();
        }
      }
      ctx.fillStyle = colors.dot;
      for (const [x, y, z] of pos) {
        ctx.globalAlpha = 0.15 + z * 0.5;
        ctx.beginPath();
        ctx.arc(x, y, 0.5 + z * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const onMove = (e: PointerEvent) => {
      pointer.tx = e.clientX / window.innerWidth - 0.5;
      pointer.ty = e.clientY / window.innerHeight - 0.5;
    };

    readColors();
    resize();
    const ro = new ResizeObserver(() => {
      resize();
      if (reduce) draw();
    });
    ro.observe(canvas);
    const mo = new MutationObserver(readColors);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    // Animate only while on screen and the tab is visible; static under reduced motion.
    let stopLoop = () => {};
    if (reduce) draw();
    else {
      stopLoop = visibleLoop(canvas, () => draw());
      window.addEventListener("pointermove", onMove, { passive: true });
    }
    return () => {
      stopLoop();
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className={`h-full w-full ${className}`} />;
}
