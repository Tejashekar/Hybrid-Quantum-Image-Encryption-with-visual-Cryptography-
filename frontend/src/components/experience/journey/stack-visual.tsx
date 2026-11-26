"use client";

import { Fragment } from "react";
import { motion } from "framer-motion";
import { ChevronRight } from "lucide-react";
import { DEVELOPMENT, STACK } from "@/content/journey";

/** Request flow through the system, with a pulse that travels along it. */
export function RequestFlow() {
  return (
    <div className="panel-edge relative overflow-hidden rounded-2xl bg-surface px-4 py-4">
      <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">Request flow</p>
      <div className="relative flex flex-wrap items-center gap-y-2">
        {DEVELOPMENT.flow.map((step, i) => (
          <Fragment key={step}>
            <motion.span
              initial={{ opacity: 0, y: 8 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.1 + i * 0.1, duration: 0.5 }}
              className={`rounded-full border px-3 py-1 font-mono text-xs ${
                i === 2 || i === 3 ? "border-accent/60 bg-accent-soft text-fg" : "border-line-strong bg-subtle text-muted"
              }`}
            >
              {step}
            </motion.span>
            {i < DEVELOPMENT.flow.length - 1 && <ChevronRight size={14} className="mx-1 text-line-strong" aria-hidden />}
          </Fragment>
        ))}
      </div>
      {/* Hidden by CSS under reduced motion, so server and client render the same markup. */}
      {/* transform-only sweep: a full-width track moved by translateX, carrying a short highlight */}
      <span aria-hidden className="qc-sweep absolute inset-x-0 bottom-0 h-px motion-reduce:hidden">
        <span className="block h-px w-24 bg-gradient-to-r from-transparent via-highlight to-transparent" />
      </span>
    </div>
  );
}

/** The technology stack as stacked strata, each layer rising into place. */
export function StackVisual() {
  return (
    <div className="relative" style={{ perspective: "1200px" }}>
      {STACK.map((layer, i) => (
        <motion.div
          key={layer.layer}
          initial={{ opacity: 0, y: 40, rotateX: 18 }}
          whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
          viewport={{ once: true, margin: "0px 0px -10% 0px" }}
          transition={{ duration: 0.9, delay: i * 0.12, ease: [0.16, 1, 0.3, 1] }}
          whileHover={{ y: -2, transition: { duration: 0.4 } }}
          className="panel-edge card-glow group relative mb-3 rounded-2xl bg-subtle p-4 sm:p-5"
          style={{
            marginLeft: `${i * 2}%`,
            marginRight: `${(STACK.length - 1 - i) * 2}%`,
            transformOrigin: "50% 100%",
          }}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="flex items-center gap-2 text-sm font-medium">
              <span className="font-mono text-[11px] text-highlight">L{STACK.length - i}</span>
              {layer.layer}
            </p>
            <p className="font-mono text-[11px] text-muted">{layer.note}</p>
          </div>
          <ul className="mt-3 flex flex-wrap gap-2">
            {layer.items.map(([name, version]) => (
              <li
                key={name}
                className="flex items-baseline gap-1.5 rounded-lg border border-line-strong bg-surface px-2.5 py-1 text-xs transition-colors group-hover:border-accent/40"
              >
                <span className="text-fg">{name}</span>
                <span className="font-mono text-[10px] text-muted">{version}</span>
              </li>
            ))}
          </ul>
        </motion.div>
      ))}
      <p className="mt-2 font-mono text-[10px] text-muted/80">↳ frontend/package.json · requirements-lock.txt</p>
    </div>
  );
}
