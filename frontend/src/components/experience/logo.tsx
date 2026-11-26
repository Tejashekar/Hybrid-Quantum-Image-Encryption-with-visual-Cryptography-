"use client";

import { useId } from "react";
import { motion } from "framer-motion";

/*
 * Q-CRYPT mark.
 * A Q-shaped lens over a 4×4 pixel grid split along its diagonal: the upper-left
 * pixels form an ordered gradient (plaintext), the lower-right are scrambled
 * (ciphertext), and the diagonal itself is the cut, lit in cyan. The tail of
 * the Q is a key, with a single bit cut into it.
 */

const GRID = 4;
const CELL = 5.4;
const GAP = 1.3;
const ORIGIN = 32 - (GRID * CELL + (GRID - 1) * GAP) / 2;
// Fixed "scrambled" intensities for the ciphertext half.
const SCRAMBLE = [0.95, 0.35, 0.7, 0.5, 0.85, 0.3];

type Pixel = { x: number; y: number; kind: "plain" | "cut" | "cipher"; level: number; order: number };

const PIXELS: Pixel[] = (() => {
  const out: Pixel[] = [];
  let s = 0;
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const d = r + c;
      const kind = d < GRID - 1 ? "plain" : d === GRID - 1 ? "cut" : "cipher";
      const level = kind === "plain" ? 0.35 + (d / (GRID - 2)) * 0.45 : kind === "cut" ? 1 : SCRAMBLE[s++ % SCRAMBLE.length];
      out.push({ x: ORIGIN + c * (CELL + GAP), y: ORIGIN + r * (CELL + GAP), kind, level, order: d });
    }
  }
  return out;
})();

export function QMark({
  size = 28,
  animate = false,
  delay = 0,
  className = "",
}: {
  size?: number;
  animate?: boolean;
  delay?: number;
  className?: string;
}) {
  const id = useId().replace(/:/g, "");
  const ease = [0.65, 0, 0.35, 1] as const;

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className} aria-hidden>
      <defs>
        <linearGradient id={`ring-${id}`} x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="var(--highlight)" />
          <stop offset="0.55" stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--violet)" />
        </linearGradient>
        {/* Same gradient, counter-rotated for the rotated ring group */}
        <linearGradient
          id={`ringr-${id}`}
          href={`#ring-${id}`}
          gradientTransform="rotate(135 32 32)"
        />
        <clipPath id={`lens-${id}`}>
          <circle cx="32" cy="32" r="16.2" />
        </clipPath>
      </defs>

      {/* Lens ring. Rotated with a plain SVG transform so the draw starts at the
          upper-left; a framer-motion rotate would pivot on the circle's own bbox. */}
      <g transform="rotate(-135 32 32)">
        <motion.circle
          cx="32"
          cy="32"
          r="21"
          stroke={`url(#ringr-${id})`}
          strokeWidth="4.2"
          strokeLinecap="round"
          initial={animate ? { pathLength: 0, opacity: 0 } : false}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 1.1, delay, ease }}
        />
      </g>

      {/* Pixel grid: plaintext → cut → ciphertext */}
      <g clipPath={`url(#lens-${id})`}>
        {PIXELS.map((p, i) => (
          <motion.rect
            key={i}
            x={p.x}
            y={p.y}
            width={CELL}
            height={CELL}
            rx="1"
            fill={p.kind === "cipher" ? "var(--accent)" : p.kind === "cut" ? "var(--highlight)" : "currentColor"}
            initial={animate ? { opacity: 0, scale: 0.3 } : false}
            animate={{ opacity: p.level, scale: 1 }}
            transition={{ duration: 0.45, delay: delay + 0.35 + p.order * 0.09, ease }}
            style={{ transformBox: "fill-box", originX: "50%", originY: "50%" }}
          />
        ))}
      </g>

      {/* Key tail with one cut bit */}
      <motion.path
        d="M47 47 L58 58 M53.2 53.2 L56.6 49.8"
        stroke={`url(#ring-${id})`}
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={animate ? { pathLength: 0 } : false}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.5, delay: delay + 0.95, ease }}
      />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-tight ${className}`}>
      <QMark size={24} className="text-fg" />
      <span>
        Q<span className="text-highlight">-</span>CRYPT
      </span>
    </span>
  );
}
