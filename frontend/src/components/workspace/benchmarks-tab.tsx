"use client";

/** Archived benchmark results for research configurations A–E. */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { fetchExperimentResults, type Label } from "@/lib/api";
import { RESEARCH_CONFIGS, num, fmt, type Row } from "./config";
import { SectionHeading, Segmented } from "./controls";

export function BenchmarksTab({ onError }: { onError: (msg: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<"all" | Label>("all");
  const errorRef = useRef(onError);
  useEffect(() => {
    errorRef.current = onError;
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows((await fetchExperimentResults()).rows);
    } catch (err) {
      errorRef.current(err instanceof Error ? err.message : "Failed to load benchmark results.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = useMemo(() => {
    if (!rows) return [];
    return RESEARCH_CONFIGS.map(({ id, name }) => {
      const subset = rows.filter((r) => r.configuration === id);
      const mean = (key: string, abs = false) => {
        const values = subset.map((r) => num(r[key])).filter((v): v is number => v !== null);
        if (!values.length) return null;
        return values.reduce((a, v) => a + (abs ? Math.abs(v) : v), 0) / values.length;
      };
      return {
        id,
        name,
        count: subset.length,
        entropy: mean("entropy"),
        corr: mean("correlation_horizontal", true),
        ms: mean("encryption_time_ms"),
      };
    }).filter((s) => s.count > 0);
  }, [rows]);

  const shown = (rows ?? []).filter((r) => filter === "all" || r.configuration === filter);

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Benchmarks</h1>
          <p className="mt-1 text-sm text-muted">
            Archived real-image results (<span className="font-mono">experiments/results/real-128</span>). Source
            files include duplicates: 5 unique images.
          </p>
        </div>
        <button
          onClick={() => void load()}
          disabled={loading}
          className="btn-secondary flex h-8 items-center gap-1.5 rounded-md px-3 text-xs disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Reload
        </button>
      </div>

      {rows && rows.length === 0 && <p className="text-sm text-muted">No archived results were found.</p>}

      {summary.length > 0 && (
        <div>
          <SectionHeading title="Mean by configuration" />
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="bg-subtle text-left text-xs text-muted">
                <tr>
                  <Th>Config</Th>
                  <Th align="right">Runs</Th>
                  <Th align="right">Entropy</Th>
                  <Th align="right">|Corr H|</Th>
                  <Th align="right">Encrypt ms</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {summary.map((s) => (
                  <tr key={s.id}>
                    <Td>
                      <span className="font-mono">{s.id}</span> <span className="text-muted">{s.name}</span>
                    </Td>
                    <Td align="right">{s.count}</Td>
                    <Td align="right">{fmt(s.entropy, 4) ?? "—"}</Td>
                    <Td align="right">{fmt(s.corr, 4) ?? "—"}</Td>
                    <Td align="right">{fmt(s.ms, 2) ?? "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {rows && rows.length > 0 && (
        <div>
          <SectionHeading
            title={`Runs · ${shown.length}`}
            right={
              <div className="w-64">
                <Segmented
                  options={[{ value: "all", label: "All" }, ...RESEARCH_CONFIGS.map((c) => ({ value: c.id, label: c.id }))]}
                  value={filter}
                  onChange={(v) => setFilter(v as "all" | Label)}
                />
              </div>
            }
          />
          <div className="max-h-[560px] overflow-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-subtle text-left text-xs text-muted">
                <tr>
                  <Th>Config</Th>
                  <Th>k/n</Th>
                  <Th>Image</Th>
                  <Th align="right">Entropy</Th>
                  <Th align="right">Corr H</Th>
                  <Th align="right">Corr V</Th>
                  <Th align="right">Corr D</Th>
                  <Th align="right">Encrypt ms</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((r, i) => (
                  <tr key={`${String(r.experiment_id ?? i)}-${i}`} className="hover:bg-subtle/50">
                    <Td>
                      <span className="font-mono">{String(r.configuration)}</span>
                    </Td>
                    <Td>
                      {r.configuration === "E" && r.threshold_k && r.threshold_n
                        ? `${String(r.threshold_k)}/${String(r.threshold_n)}`
                        : "—"}
                    </Td>
                    <Td>
                      <span className="block max-w-[180px] truncate text-muted" title={String(r.image_name)}>
                        {String(r.image_name)}
                      </span>
                    </Td>
                    <Td align="right">{fmt(r.entropy, 4) ?? "—"}</Td>
                    <Td align="right">{fmt(r.correlation_horizontal, 4) ?? "—"}</Td>
                    <Td align="right">{fmt(r.correlation_vertical, 4) ?? "—"}</Td>
                    <Td align="right">{fmt(r.correlation_diagonal, 4) ?? "—"}</Td>
                    <Td align="right">{fmt(r.encryption_time_ms, 2) ?? "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function Th({ children, align = "left" }: { children: ReactNode; align?: "left" | "right" }) {
  return <th className={`whitespace-nowrap px-3 py-2 font-medium ${align === "right" ? "text-right" : ""}`}>{children}</th>;
}

export function Td({ children, align = "left" }: { children: ReactNode; align?: "left" | "right" }) {
  return (
    <td className={`whitespace-nowrap px-3 py-2 ${align === "right" ? "text-right font-mono tabular" : ""}`}>
      {children}
    </td>
  );
}
