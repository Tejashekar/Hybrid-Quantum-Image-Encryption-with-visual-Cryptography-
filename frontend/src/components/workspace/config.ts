/** Static data and pure helpers shared by the workspace. No React, no animation. */

import { type ApiState, type Label } from "@/lib/api";

// S is the recommended, standard mode. A-E are the research pipelines studied in the paper.
export const CONFIGS: { id: Label; name: string; desc: string; research?: boolean }[] = [
  { id: "S", name: "Secure (recommended)", desc: "AES-256-GCM-SIV · authenticated · optional k-of-n shares" },
  { id: "A", name: "Classical XOR", desc: "XOR baseline", research: true },
  { id: "B", name: "Chaotic", desc: "Logistic material · XOR · GF(256) diffusion", research: true },
  { id: "C", name: "Quantum-inspired", desc: "Reversible QI ops · XOR · GF(256) diffusion", research: true },
  { id: "D", name: "Full hybrid", desc: "Arnold · QI · Logistic · XOR · GF(256)", research: true },
  { id: "E", name: "Threshold sharing", desc: "D + GF(2⁸) k-of-n secret sharing", research: true },
];

export const RESEARCH_CONFIGS = CONFIGS.filter((c) => c.research);

export const THRESHOLDS: [number, number][] = [
  [2, 2],
  [2, 3],
  [3, 5],
  [3, 6],
];

export const HEX_KEY = /^[0-9a-fA-F]{64}$/;

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/** A key is 64 hexadecimal characters (256 bits). */
export const isValidKey = (hex: string) => HEX_KEY.test(hex.trim());

export type Op = "upload" | "encrypt" | "reconstruct" | "";

export type Tab = "encrypt" | "decrypt" | "benchmarks";

export type Row = Record<string, unknown>;

export type Focus = "plain" | "cipher" | "recovered";

export function num(value: unknown): number | null {
  if (value === "inf") return Infinity;
  if (typeof value === "number" && !Number.isNaN(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value))) return Number(value);
  return null;
}

export function fmt(value: unknown, digits = 4, suffix = ""): string | null {
  const n = num(value);
  if (n === null) return null;
  if (n === Infinity) return "∞";
  return `${n.toFixed(digits)}${suffix}`;
}

export function serverThreshold(config: ApiState["config"]): [number, number] | null {
  const t = config?.threshold as { k?: number; n?: number } | undefined;
  return t?.k && t?.n ? [t.k, t.n] : null;
}

export function imageFormat(file: File): string | null {
  const byType: Record<string, string> = {
    "image/png": "PNG",
    "image/jpeg": "JPEG",
    "image/bmp": "BMP",
    "image/x-ms-bmp": "BMP",
    "image/tiff": "TIFF",
  };
  if (byType[file.type]) return byType[file.type];
  const ext = file.name.toLowerCase().match(/\.(png|jpe?g|bmp|tiff?)$/)?.[1];
  if (!ext) return null;
  return ext.startsWith("jp") ? "JPEG" : ext.startsWith("tif") ? "TIFF" : ext.toUpperCase();
}
