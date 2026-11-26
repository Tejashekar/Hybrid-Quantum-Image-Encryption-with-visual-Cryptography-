"use client";

/** Download a served artifact once to describe it (read-only). */

import { useEffect, useState } from "react";

import { artifactMeta, parsePng, type ArtifactMeta, type PngInfo } from "@/lib/png-meta";

/** Download a served artifact once to describe it: size, PNG header, Q-CRYPT metadata, first pixel bytes. */
export type ArtifactInfo = { url: string; size: number; png: PngInfo | null; meta: ArtifactMeta | null; head: number[] };

export function useArtifactInfo(url: string | null) {
  const [info, setInfo] = useState<ArtifactInfo | null>(null);
  useEffect(() => {
    if (!url) return;
    let off = false;
    (async () => {
      try {
        const res = await fetch(url, { cache: "no-store", credentials: "include" });
        if (!res.ok) return;
        const blob = await res.blob();
        const png = parsePng(await blob.arrayBuffer());
        const head: number[] = [];
        try {
          const bmp = await createImageBitmap(blob);
          const w = Math.min(24, bmp.width);
          const c = document.createElement("canvas");
          c.width = w;
          c.height = 1;
          const x = c.getContext("2d")!;
          x.drawImage(bmp, 0, 0, w, 1, 0, 0, w, 1);
          const d = x.getImageData(0, 0, w, 1).data;
          for (let i = 0; i < w; i++) head.push(d[i * 4]);
        } catch {
          /* preview is optional */
        }
        if (!off) setInfo({ url, size: blob.size, png, meta: png ? artifactMeta(png.text) : null, head });
      } catch {
        /* the file may have expired; the card falls back to session data */
      }
    })();
    return () => {
      off = true;
    };
  }, [url]);
  return info && info.url === url ? info : null;
}
