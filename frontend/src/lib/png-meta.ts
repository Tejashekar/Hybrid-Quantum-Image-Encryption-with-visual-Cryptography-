/**
 * Read-only PNG inspection in the browser: dimensions from IHDR and the text
 * chunks Q-CRYPT writes (qcrypt_*). Used only to *describe* a file before it is
 * sent; the server re-reads and authenticates everything itself.
 */

import type { Label } from "./api";

export type PngInfo = {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  text: Record<string, string>;
};

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const latin1 = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
const utf8 = (b: Uint8Array, from: number, to: number) => new TextDecoder().decode(b.subarray(from, to));

export function parsePng(buffer: ArrayBuffer): PngInfo | null {
  const b = new Uint8Array(buffer);
  if (b.length < 33 || SIGNATURE.some((v, i) => b[i] !== v)) return null;
  const view = new DataView(buffer);
  const info: PngInfo = { width: 0, height: 0, bitDepth: 0, colorType: 0, text: {} };
  let o = 8;
  while (o + 8 <= b.length) {
    const len = view.getUint32(o);
    const type = latin1(b, o + 4, o + 8);
    const start = o + 8;
    const end = start + len;
    if (end > b.length) break;
    if (type === "IHDR" && len >= 13) {
      info.width = view.getUint32(start);
      info.height = view.getUint32(start + 4);
      info.bitDepth = b[start + 8];
      info.colorType = b[start + 9];
    } else if (type === "tEXt") {
      const z = b.indexOf(0, start);
      if (z > start && z < end) info.text[latin1(b, start, z)] = latin1(b, z + 1, end);
    } else if (type === "iTXt") {
      // keyword \0 compressionFlag compressionMethod language \0 translatedKeyword \0 text
      const z = b.indexOf(0, start);
      if (z > start && z + 2 < end && b[z + 1] === 0) {
        const lang = b.indexOf(0, z + 3);
        const trans = lang >= 0 ? b.indexOf(0, lang + 1) : -1;
        if (trans >= 0 && trans < end) info.text[latin1(b, start, z)] = utf8(b, trans + 1, end);
      }
    } else if (type === "IEND") {
      break;
    }
    o = end + 4; // skip CRC
  }
  return info.width ? info : null;
}

const COLOR_TYPES: Record<number, string> = {
  0: "grayscale",
  2: "RGB",
  3: "indexed",
  4: "grayscale + alpha",
  6: "RGBA",
};
export const colorTypeName = (t: number) => COLOR_TYPES[t] ?? "unknown";

export type ArtifactMeta = {
  version: string;
  artifact: "ciphertext" | "share" | string;
  configuration: Label | string;
  nonce: string | null;
  tag: string | null;
  shareIndex: number | null;
  threshold: { k: number; n: number } | null;
};

/** The Q-CRYPT description embedded in a PNG, or null if the file carries none. */
export function artifactMeta(text: Record<string, string>): ArtifactMeta | null {
  if (!("qcrypt_format_version" in text)) return null;
  let threshold: ArtifactMeta["threshold"] = null;
  try {
    const pub = text.qcrypt_public_config ? JSON.parse(text.qcrypt_public_config) : null;
    const t = pub?.threshold;
    if (t && typeof t.k === "number" && typeof t.n === "number") threshold = { k: t.k, n: t.n };
  } catch {
    /* malformed public config: the server will reject it, we just don't describe it */
  }
  const idx = Number(text.qcrypt_share_index);
  return {
    version: text.qcrypt_format_version,
    artifact: text.qcrypt_artifact ?? "unknown",
    configuration: text.qcrypt_configuration ?? "?",
    nonce: text.qcrypt_nonce ?? null,
    tag: text.qcrypt_auth_tag ?? null,
    shareIndex: Number.isInteger(idx) ? idx : null,
    threshold,
  };
}

export const SCHEME: Record<string, string> = {
  S: "AES-256-GCM-SIV",
  A: "Research · HMAC-SHA-256",
  B: "Research · HMAC-SHA-256",
  C: "Research · HMAC-SHA-256",
  D: "Research · HMAC-SHA-256",
  E: "Research · HMAC-SHA-256",
};

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
