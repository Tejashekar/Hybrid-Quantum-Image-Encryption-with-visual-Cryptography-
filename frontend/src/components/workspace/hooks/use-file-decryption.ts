"use client";

/**
 * Files picked in the Decrypt tab and the server's answer for them. Files are
 * described from their own bytes (read-only) and sent unchanged to the existing
 * `decryptFiles` service; nothing here animates.
 */

import { useEffect, useRef, useState } from "react";
import { decryptFiles, type DecryptResult } from "@/lib/api";
import { artifactMeta, parsePng, type ArtifactMeta, type PngInfo } from "@/lib/png-meta";

export type Picked = { id: string; file: File; url: string; png?: PngInfo | null; meta?: ArtifactMeta | null };
let pickedSeq = 0;

export function useFileDecryption({ onError, onStale }: { onError: (msg: string) => void; onStale: () => void }) {
  const [files, setFiles] = useState<Picked[]>([]);
  const [result, setResult] = useState<DecryptResult | null>(null);
  const [busy, setBusy] = useState(false);
  const filesRef = useRef<Picked[]>([]);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);
  // Release preview object URLs when leaving the tab.
  useEffect(() => () => filesRef.current.forEach((f) => URL.revokeObjectURL(f.url)), []);

  const stale = () => {
    setResult(null);
    onStale();
  };

  const addFiles = (incoming: File[]) => {
    const pngs = incoming.filter((f) => f.type === "image/png" || f.name.toLowerCase().endsWith(".png"));
    if (pngs.length < incoming.length) {
      const skipped = incoming.find((f) => !pngs.includes(f));
      onError(`${skipped?.name ?? "A file"}: only PNG artifacts downloaded from Q-CRYPT can be decrypted.`);
    }
    if (!pngs.length) return;
    stale();
    const known = new Set(filesRef.current.map((p) => `${p.file.name}:${p.file.size}:${p.file.lastModified}`));
    const fresh: Picked[] = pngs
      .filter((f) => !known.has(`${f.name}:${f.size}:${f.lastModified}`))
      .slice(0, Math.max(0, 16 - filesRef.current.length))
      .map((file) => ({ id: `f${++pickedSeq}`, file, url: URL.createObjectURL(file) }));
    if (!fresh.length) return;
    filesRef.current = [...filesRef.current, ...fresh];
    setFiles((prev) => [...prev, ...fresh]);
    // Describe each file from its own bytes (read-only).
    for (const p of fresh) {
      void p.file.arrayBuffer().then((buf) => {
        const png = parsePng(buf);
        const meta = png ? artifactMeta(png.text) : null;
        setFiles((prev) => prev.map((x) => (x.id === p.id ? { ...x, png, meta } : x)));
      });
    }
  };

  const remove = (id: string) => {
    stale();
    setFiles((prev) => {
      const gone = prev.find((p) => p.id === id);
      if (gone) URL.revokeObjectURL(gone.url);
      return prev.filter((p) => p.id !== id);
    });
  };

  const clearAll = () => {
    files.forEach((f) => URL.revokeObjectURL(f.url));
    setFiles([]);
    stale();
  };

  /** Send every picked file to the server. Resolves to the result, or the server's error message. */
  const decryptAll = async (keyHex: string): Promise<{ result: DecryptResult | null; error: string }> => {
    setBusy(true);
    setResult(null);
    try {
      const out = await decryptFiles(
        files.map((f) => f.file),
        keyHex,
      );
      setResult(out);
      return { result: out, error: "" };
    } catch (err) {
      return { result: null, error: err instanceof Error ? err.message : "Decryption failed." };
    } finally {
      setBusy(false);
    }
  };

  return { files, result, busy, addFiles, remove, clearAll, decryptAll };
}
