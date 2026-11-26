"use client";

import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { LoaderCircle, X } from "lucide-react";
import { formatBytes } from "@/lib/png-meta";
import { useVisualRun } from "./hooks/use-visual-run";
import { useFileDecryption } from "./hooks/use-file-decryption";
import { classifyError } from "./error-state";
import { Step, KeyField, IconButton, Chip } from "./controls";
import { ImageUploader } from "./image-uploader";
import { ImagePreview } from "./image-preview";
import { DecryptionProgress } from "./operation-progress";
import { DecryptionSuccess } from "./success-state";

/**
 * Decrypt tab: recover an image from downloaded ciphertext or share PNGs.
 * The files and the server call live in useFileDecryption; the visual follows
 * the call's real outcome and never shows success for a failed request.
 */
export function DecryptionTab({
  keyHex,
  onKeyChange,
  keyValid,
  onError,
  onZoom,
}: {
  keyHex: string;
  onKeyChange: (v: string) => void;
  keyValid: boolean;
  onError: (msg: string) => void;
  onZoom: (z: { src: string; caption: string }) => void;
}) {
  const visual = useVisualRun();
  const { files, result, busy, addFiles, remove, clearAll, decryptAll } = useFileDecryption({
    onError,
    onStale: visual.reset,
  });

  const decrypt = async () => {
    if (!files.length) {
      onError("Add a ciphertext PNG, or the share PNGs, first.");
      return;
    }
    if (!keyValid) {
      onError("Enter the 64-character hexadecimal key that was used for encryption.");
      return;
    }
    onError("");
    const id = visual.begin("decrypt", files[0].url);
    const { result: out, error } = await decryptAll(keyHex.trim());
    visual.finish(id, out?.recovered ?? null, error);
    if (!out) onError(error);
  };

  const { activity, run: canvasRun, running, settled, elapsed } = visual;
  const setSettledId = visual.settle;
  const showResult = result && settled;
  const still = showResult ? result.recovered : files[0]?.url ?? null;
  const st = activity?.status;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-12">
      <div role="group" aria-label="Decryption settings" data-controls className="space-y-8 lg:sticky lg:top-32 lg:self-start">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Decrypt an image</h1>
          <p className="mt-1 text-sm text-muted">
            Recover the original from a ciphertext PNG, or from k shares of a threshold encryption.
          </p>
        </div>

        <Step n="01" title="Encrypted images" aside={files.length ? `${files.length} added` : undefined}>
          <ImageUploader
            label="Add encrypted images"
            accept="image/png,.png"
            multiple
            onFiles={addFiles}
            title={
              <span>
                Drop cipher or share PNGs, or <span className="text-highlight">browse</span>
              </span>
            }
            hint="Select several files for shares"
          />
          <AnimatePresence initial={false}>
            {files.length > 0 && (
              <motion.ul
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface"
              >
                <AnimatePresence initial={false}>
                  {files.map((f) => (
                    <motion.li
                      key={f.id}
                      layout
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 8 }}
                      className="flex items-start gap-3 px-3 py-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => onZoom({ src: f.url, caption: f.file.name })}
                        aria-label={`Preview ${f.file.name}`}
                        className="relative mt-0.5 h-10 w-10 shrink-0 overflow-hidden rounded-md border border-line bg-subtle"
                      >
                        <Image src={f.url} alt="" fill unoptimized className="pixelated object-cover" />
                      </button>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm" title={f.file.name}>
                          {f.file.name}
                        </span>
                        <span className="mt-1 flex flex-wrap gap-1">
                          <Chip>{f.png ? `PNG · ${f.png.width}×${f.png.height}` : "PNG"}</Chip>
                          <Chip>{formatBytes(f.file.size)}</Chip>
                          {f.meta ? (
                            <Chip tone="accent">
                              {f.meta.artifact === "share" ? `Share #${f.meta.shareIndex ?? "?"}` : "Ciphertext"} ·{" "}
                              {f.meta.configuration} · v{f.meta.version}
                            </Chip>
                          ) : f.png === undefined ? (
                            <Chip>Reading…</Chip>
                          ) : (
                            <Chip tone="warn">No Q-CRYPT metadata</Chip>
                          )}
                        </span>
                      </span>
                      <IconButton label={`Remove ${f.file.name}`} onClick={() => remove(f.id)}>
                        <X size={14} />
                      </IconButton>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </motion.ul>
            )}
          </AnimatePresence>
          <p className="mt-2 text-xs text-muted">
            Use the PNGs downloaded from the studio. They carry the nonce and authentication tag; screenshots or re-saved
            copies don&apos;t.
          </p>
        </Step>

        <Step n="02" title="Secret key" aside="256-bit · HKDF-SHA-256">
          <KeyField value={keyHex} onChange={onKeyChange} valid={keyValid} />
        </Step>

        <div className="space-y-2">
          <button
            onClick={() => void decrypt()}
            disabled={!files.length || busy}
            className="btn-primary flex h-11 w-full items-center justify-center gap-2 rounded-lg text-sm font-medium disabled:cursor-not-allowed disabled:opacity-30"
          >
            {busy && <LoaderCircle size={16} className="animate-spin" />}
            {busy ? "Decrypting" : files.length > 1 ? `Reconstruct & decrypt` : "Decrypt"}
          </button>
          {files.length > 0 && (
            <button onClick={clearAll} className="w-full py-1 text-xs text-muted hover:text-fg">
              Clear files
            </button>
          )}
        </div>
      </div>

      <section className="min-w-0 space-y-10">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
          <ImagePreview
            still={still}
            caption={showResult ? "Recovered" : files.length > 1 ? `Share 1 of ${files.length}` : "Ciphertext"}
            run={canvasRun}
            running={running}
            onSettled={setSettledId}
            instant={Boolean(showResult)}
            failed={st === "error" && settled ? "decrypt" : null}
            failReason={activity?.error ? classifyError(activity.error, "decrypt").title : undefined}
            badge={running ? "Decrypting" : null}
            emptyText="Add an encrypted PNG to begin"
            onZoom={() => still && onZoom({ src: still, caption: showResult ? "Recovered" : "Encrypted input" })}
          />
          <DecryptionProgress files={files} activity={activity} settled={settled} elapsed={elapsed} result={result} />
        </div>

        {showResult && <DecryptionSuccess result={result} />}

        {!showResult && (
          <div className="rounded-xl border border-dashed border-line px-5 py-6 text-sm text-muted">
            <p className="mb-2 font-medium text-fg">What to upload</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <span className="text-fg">S without shares, or A–D:</span> the single ciphertext PNG.
              </li>
              <li>
                <span className="text-fg">S with shares, or E:</span> any k share PNGs (e.g. 2 of 3). The ciphertext PNG
                alone also works.
              </li>
              <li>The same secret key used for encryption. A wrong key or a modified file is rejected.</li>
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
