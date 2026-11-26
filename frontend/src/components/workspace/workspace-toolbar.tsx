"use client";

/** The studio window's title bar: tabs with a sliding indicator, and API status. */

import { motion } from "framer-motion";
import { tabListKeys } from "@/lib/a11y";
import { type Tab } from "./config";

const ORDER: Tab[] = ["encrypt", "decrypt", "benchmarks"];
export const tabId = (t: Tab) => `studio-tab-${t}`;
export const panelId = "studio-panel";

export const PRIMARY_TABS: { id: Tab; label: string }[] = [
  { id: "encrypt", label: "Encrypt image" },
  { id: "decrypt", label: "Decrypt image" },
];

export function WorkspaceToolbar({ tab, onTab, apiReady }: { tab: Tab; onTab: (t: Tab) => void; apiReady: boolean | null }) {
  const status = apiReady === true ? "API online" : apiReady === false ? "API offline" : "Connecting";
  const dot = apiReady === true ? "bg-ok" : apiReady === false ? "bg-danger" : "bg-warn";
  const tabButton = (id: Tab, label: string, small = false) => (
    <button
      key={id}
      role="tab"
      id={tabId(id)}
      aria-selected={tab === id}
      aria-controls={panelId}
      tabIndex={tab === id ? 0 : -1}
      onClick={() => onTab(id)}
      className={`relative whitespace-nowrap rounded-lg px-3 py-1.5 transition-colors ${small ? "text-xs" : "text-sm"} ${
        tab === id ? "text-fg" : "text-muted hover:text-fg"
      }`}
    >
      {tab === id && (
        <motion.span
          layoutId="studio-tab"
          transition={{ type: "spring", stiffness: 420, damping: 34 }}
          className="absolute inset-0 rounded-lg border border-line-strong bg-subtle shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
        >
          <span className="absolute inset-x-3 -bottom-px h-px bg-gradient-to-r from-transparent via-highlight to-transparent" />
        </motion.span>
      )}
      <span className="relative">{label}</span>
    </button>
  );
  return (
    <div className="sticky top-14 z-30 border-b border-line bg-surface/85 backdrop-blur-xl">
      <div className="flex h-13 items-center justify-between gap-3 px-3 py-2 sm:px-5">
        <div className="flex min-w-0 items-center gap-4">
          <span className="hidden items-center gap-1.5 sm:flex" aria-hidden>
            <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
            <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
            <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
          </span>
          <div
            className="flex items-center gap-1 overflow-x-auto"
            role="tablist"
            aria-label="Studio views"
            onKeyDown={(e) => tabListKeys(e, ORDER, tab, onTab)}
          >
            {PRIMARY_TABS.map((t) => tabButton(t.id, t.label))}
            <span aria-hidden className="mx-1.5 h-4 w-px bg-line" />
            {tabButton("benchmarks", "Benchmarks", true)}
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-2 font-mono text-[11px] text-muted" title="Flask API">
          <span className={`relative h-1.5 w-1.5 rounded-full ${dot}`}>
            {apiReady === true && <span className={`absolute inset-0 animate-ping rounded-full ${dot} opacity-60`} />}
          </span>
          <span className="sr-only sm:not-sr-only" role="status">
            {status}
          </span>
        </span>
      </div>
    </div>
  );
}
