"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { NEQR_RESOURCES } from "@/content/journey";

const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * CNOT gates in the NEQR encryption circuit by image size (single series,
 * magnitude → horizontal bars in one hue, direct value labels, hover detail,
 * and a screen-reader table). Source: experiments/results/paper1-neqr/quantum.json.
 */
export function NeqrChart() {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...NEQR_RESOURCES.map((r) => r.cx));

  return (
    <figure className="panel-edge rounded-3xl bg-surface p-6">
      <figcaption>
        <p className="text-sm font-medium">CNOT gates in an NEQR encryption circuit</p>
        <p className="mt-1 text-xs text-muted">By image size · Qiskit transpile, all-to-all coupling</p>
      </figcaption>

      <div className="mt-6 space-y-3" role="presentation">
        {NEQR_RESOURCES.map((r, i) => {
          const pct = (r.cx / max) * 100;
          return (
            <div
              key={r.size}
              className="relative grid grid-cols-[52px_1fr] items-center gap-3"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              tabIndex={0}
              aria-label={`${r.size}: ${fmt(r.cx)} CNOT gates, ${r.qubits} qubits, depth ${fmt(r.depth)}`}
            >
              <span className="font-mono text-xs text-muted">{r.size}</span>
              <div className="relative flex h-7 items-center">
                <motion.span
                  className="h-3 origin-left rounded-r-[4px] bg-accent transition-opacity duration-200"
                  style={{ width: `max(${pct}%, 3px)`, opacity: hover === null || hover === i ? 1 : 0.45 }}
                  initial={{ scaleX: 0 }}
                  whileInView={{ scaleX: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 1.1, delay: 0.15 + i * 0.12, ease: [0.16, 1, 0.3, 1] }}
                />
                <span className="ml-2 font-mono text-xs tabular text-fg">{fmt(r.cx)}</span>
                {hover === i && (
                  <span
                    role="tooltip"
                    className="glass panel-edge absolute -top-9 left-0 z-10 whitespace-nowrap rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-muted backdrop-blur-md"
                  >
                    <span className="text-fg">{r.size}</span> · {r.qubits} qubits · {fmt(r.cx)} CX · depth {fmt(r.depth)}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-5 text-xs leading-relaxed text-muted">
        Going from 2×2 to 16×16 pixels multiplies the CNOT count by about 320×. The 128×128 studio pipeline runs as a
        classical simulation.
      </p>
      <p className="mt-2 font-mono text-[10px] text-muted/80">↳ experiments/results/paper1-neqr/quantum.json</p>

      {/* sr-only on a <table> itself does not clip its cells in every browser, so wrap it. */}
      <div className="sr-only">
      <table>
        <caption>CNOT gates, qubits and depth of the NEQR encryption circuit by image size</caption>
        <thead>
          <tr>
            <th>Image size</th>
            <th>Qubits</th>
            <th>CNOT gates</th>
            <th>Depth</th>
          </tr>
        </thead>
        <tbody>
          {NEQR_RESOURCES.map((r) => (
            <tr key={r.size}>
              <td>{r.size}</td>
              <td>{r.qubits}</td>
              <td>{r.cx}</td>
              <td>{r.depth}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}
