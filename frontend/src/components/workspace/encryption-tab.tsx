"use client";

import Image from "next/image";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Download, LoaderCircle } from "lucide-react";
import { type VisualRun } from "./hooks/use-visual-run";
import { type EncryptionSession } from "./hooks/use-encryption-session";
import { CONFIGS, THRESHOLDS, isValidKey, num, fmt, type Focus } from "./config";
import { type WorkspaceError, type ErrorContext } from "./error-state";
import { Step, SectionHeading, Segmented, KeyField, DrawnCheck, saveAs } from "./controls";
import { ImageUploader, UploadedImage } from "./image-uploader";
import { FOCUS_LABEL, ImagePreview, Filmstrip } from "./image-preview";
import { EncryptionProgress } from "./operation-progress";
import { SuccessCheck, EncryptionSuccess } from "./success-state";
import { Metrics } from "./metrics";

/**
 * Encrypt tab: upload, configure, encrypt, and (for the session's own
 * ciphertext) decrypt. Server work goes through the session; the visual follows
 * each request's real outcome.
 */
export function EncryptionTab({
  session,
  visual,
  secretKeyHex,
  setSecretKeyHex,
  error,
  onError,
  onZoom: setZoom,
}: {
  session: EncryptionSession;
  visual: VisualRun;
  secretKeyHex: string;
  setSecretKeyHex: (v: string) => void;
  error: WorkspaceError | null;
  onError: (message: string, context?: ErrorContext) => void;
  onZoom: (z: { src: string; caption: string }) => void;
}) {
  const {
    state,
    configuration,
    setConfiguration,
    shareS,
    setShareS,
    threshold,
    setThreshold,
    selectedShares,
    setSelectedShares,
    operation,
    fileMeta,
    busy,
    encryptedLabel,
    encryptedThreshold,
    isShareMode,
    requiredShares,
    hasProcessed,
    hasEncrypted,
    hasDecrypted,
    psnr,
    isLossless,
    wantsShares,
    settingsChanged,
    retentionMinutes,
  } = session;
  const { activity, run: canvasRun, running, settledId, elapsed, freshSuccess } = visual;
  const [focus, setFocus] = useState<Focus | null>(null); // null: follow the latest artifact
  const keyIsValid = isValidKey(secretKeyHex);

  const handleFile = async (file?: File) => {
    if (await session.upload(file)) {
      setFocus("plain");
      visual.reset();
    }
  };

  const handleClear = async () => {
    if (await session.clear()) {
      setFocus("plain");
      visual.reset();
    }
  };

  const handleEncrypt = async () => {
    if (busy) return;
    if (!keyIsValid) {
      onError("Enter or generate a 64-character hexadecimal key (256 bits).", "encrypt");
      return;
    }
    const id = visual.begin("encrypt", state.image.original, {
      label: configuration,
      threshold: wantsShares ? threshold : null,
    });
    const next = await session.encrypt(secretKeyHex.trim());
    visual.finish(id, next?.encrypted ?? null, next ? undefined : "failed");
  };

  const handleDecrypt = async (indices?: number[]) => {
    if (busy) return;
    if (!keyIsValid) {
      onError("Enter the 64-character hexadecimal key that was used for encryption.", "decrypt");
      return;
    }
    const chosen = indices ?? (isShareMode ? selectedShares : []);
    if (isShareMode && chosen.length < requiredShares) {
      onError(`Select at least ${requiredShares} shares.`, "decrypt");
      return;
    }
    const id = visual.begin("decrypt", state.encrypted, { label: encryptedLabel ?? undefined, shares: chosen });
    const next = await session.decrypt(chosen, secretKeyHex.trim());
    visual.finish(id, next?.decrypted ?? null, next ? undefined : "failed");
  };

  const handleAutoReconstruct = () => {
    const auto = state.shares.slice(0, requiredShares).map((s) => s.index);
    setSelectedShares(auto);
    void handleDecrypt(auto);
  };

  // When a visual finishes, show what it revealed.
  const onSettled = (id: number) => {
    visual.settle(id);
    if (canvasRun?.id === id && canvasRun.status === "success") {
      setFocus(canvasRun.mode === "encrypt" ? "cipher" : "recovered");
    }
  };

  // The image the preview shows when nothing is animating.
  const sources: Record<Focus, string | null> = {
    plain: state.image.original,
    cipher: state.encrypted,
    recovered: state.decrypted,
  };
  const wanted: Focus = focus ?? (hasDecrypted ? "recovered" : hasEncrypted ? "cipher" : "plain");
  const shownFocus: Focus = sources[wanted] ? wanted : hasEncrypted ? "cipher" : "plain";
  const still = sources[shownFocus];
  const progress = {
    activity,
    settled: settledId === activity?.id,
    elapsed,
    state,
    hasProcessed,
    hasEncrypted,
    isLossless,
    psnr,
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-12">
      {/* ------------------------------ Controls ------------------------------ */}
      <div role="group" aria-label="Encryption settings" data-controls className="space-y-8 lg:sticky lg:top-32 lg:self-start">
        <Step n="01" title="Image">
          <AnimatePresence mode="wait" initial={false}>
            {hasProcessed && operation !== "upload" ? (
              <motion.div
                key="preview"
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.25 }}
              >
                <UploadedImage
                  src={state.image.original}
                  name={state.image.original_filename}
                  dimensions={state.image.original_dimensions}
                  meta={fileMeta}
                  busy={busy}
                  onZoom={() =>
                    state.image.original && setZoom({ src: state.image.original, caption: "Plaintext · 128×128" })
                  }
                  onReplace={(f) => void handleFile(f)}
                  onRemove={() => void handleClear()}
                />
              </motion.div>
            ) : (
              <motion.div key="upload" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <ImageUploader
                  label="Upload image"
                  accept="image/png,image/jpeg,image/bmp,image/tiff"
                  busy={operation === "upload"}
                  busyText="Preprocessing on the server"
                  onFiles={(files) => void handleFile(files[0])}
                  title={
                    <span>
                      Drop an image or <span className="text-highlight">browse</span>
                    </span>
                  }
                  hint="PNG, JPG, BMP, TIFF · up to 25 MB"
                />
              </motion.div>
            )}
          </AnimatePresence>
          <p className="mt-2 text-xs text-muted">
            The original is never stored. Working files auto-delete after {retentionMinutes} min.
          </p>
        </Step>

        <Step n="02" title="Configuration">
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {CONFIGS.map((cfg) => {
              const active = configuration === cfg.id;
              return (
                <div key={cfg.id}>
                  {cfg.id === "A" && (
                    <p className="bg-subtle/40 px-3.5 py-1.5 font-mono text-[10px] uppercase tracking-wider text-muted">
                      Research configurations
                    </p>
                  )}
                  <button
                    onClick={() => setConfiguration(cfg.id)}
                    aria-pressed={active}
                    className={`relative flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors duration-200 ${
                      active ? "" : "hover:bg-subtle/50"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="config-active"
                        transition={{ type: "spring", stiffness: 420, damping: 36 }}
                        className="absolute inset-0 bg-subtle shadow-[inset_2px_0_0_var(--highlight)]"
                      />
                    )}
                    <span
                      className={`relative grid h-6 w-6 shrink-0 place-items-center rounded-md font-mono text-xs transition-colors duration-300 ${
                        active ? "bg-fg text-bg" : "border border-line text-muted"
                      }`}
                    >
                      {cfg.id}
                    </span>
                    <span className="relative min-w-0 flex-1">
                      <span className="block text-sm font-medium">{cfg.name}</span>
                      <span className="block truncate text-xs text-muted">{cfg.desc}</span>
                    </span>
                    {active && (
                      <motion.span
                        initial={{ scale: 0.4, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="relative shrink-0 text-highlight"
                      >
                        <DrawnCheck size={15} />
                      </motion.span>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {configuration === "S" && (
            <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={shareS}
                onChange={(e) => setShareS(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              Split into k-of-n shares
            </label>
          )}
          {CONFIGS.find((c) => c.id === configuration)?.research && (
            <p className="mt-3 text-xs leading-relaxed text-warn">
              Research configuration. The project&apos;s own analysis shows A–D are breakable if a nonce is
              ever reused. Use S to protect real images.
            </p>
          )}

          {wantsShares && (
            <div className="mt-4">
              <div className="mb-2 flex items-baseline justify-between text-xs">
                <span className="text-muted">Threshold (k of n)</span>
                <span className="font-mono">
                  {threshold[0]} of {threshold[1]}
                </span>
              </div>
              <Segmented
                options={THRESHOLDS.map(([k, n]) => ({ value: `${k}-${n}`, label: `${k}/${n}` }))}
                value={`${threshold[0]}-${threshold[1]}`}
                onChange={(v) => {
                  const [k, n] = v.split("-").map(Number);
                  setThreshold([k, n]);
                }}
              />
            </div>
          )}
        </Step>

        <Step n="03" title="Secret key" aside="256-bit · HKDF-SHA-256">
          <KeyField value={secretKeyHex} onChange={setSecretKeyHex} valid={keyIsValid} />
        </Step>

        <div className="space-y-2">
          <button
            onClick={() => void handleEncrypt()}
            disabled={!hasProcessed || busy}
            className="btn-primary flex h-11 w-full items-center justify-center gap-2 rounded-lg text-sm font-medium disabled:cursor-not-allowed disabled:opacity-30"
          >
            {operation === "encrypt" ? <LoaderCircle size={16} className="animate-spin" /> : null}
            {operation === "encrypt" ? "Encrypting" : "Encrypt"}
          </button>

          {hasEncrypted && (
            <button
              onClick={() => (isShareMode ? handleAutoReconstruct() : void handleDecrypt())}
              disabled={busy || (isShareMode && state.shares.length < requiredShares)}
              className="btn-secondary flex h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40"
            >
              {operation === "reconstruct" ? <LoaderCircle size={16} className="animate-spin" /> : null}
              {isShareMode ? `Reconstruct from first ${requiredShares} shares` : "Decrypt"}
            </button>
          )}

          {settingsChanged && (
            <p className="pt-1 text-xs text-warn">
              Settings differ from the current ciphertext (config {encryptedLabel}
              {encryptedThreshold ? `, ${encryptedThreshold[0]}/${encryptedThreshold[1]}` : ""}). Encrypt again
              to apply them.
            </p>
          )}
        </div>
      </div>

      {/* ------------------------------ Output ------------------------------ */}
      <section className="min-w-0 space-y-10">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
          <ImagePreview
            still={still}
            caption={FOCUS_LABEL[shownFocus]}
            run={canvasRun}
            running={running}
            onSettled={onSettled}
            instant={settledId === canvasRun?.id && canvasRun?.to === still}
            failed={activity?.status === "error" && settledId === activity.id ? activity.mode : null}
            failReason={error?.title}
            badge={
              running
                ? activity?.mode === "encrypt"
                  ? "Encrypting"
                  : "Decrypting"
                : null
            }
            emptyText="Upload an image to begin"
            onZoom={() => still && setZoom({ src: still, caption: FOCUS_LABEL[shownFocus] })}
          />
          <div className="space-y-4">
            <EncryptionProgress {...progress} />
            {shownFocus === "recovered" && hasDecrypted && !running && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center gap-3 rounded-xl border border-ok/25 bg-ok/[0.05] p-4"
              >
                <SuccessCheck animate={freshSuccess && activity?.mode === "decrypt"} size={34} />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium">{isLossless ? "Exact match" : "Recovered"}</p>
                  <p className="text-xs text-muted">
                    {isLossless ? "Identical to the 128×128 plaintext" : fmt(psnr, 2, " dB PSNR")}
                  </p>
                </div>
                <a
                  href={state.decrypted!}
                  download="qcrypt-recovered.png"
                  onClick={(e) => void saveAs(e, state.decrypted!, "qcrypt-recovered.png")}
                  aria-label="Download recovered image"
                  className="grid h-8 w-8 place-items-center rounded-md border border-line text-muted hover:text-fg"
                >
                  <Download size={14} />
                </a>
              </motion.div>
            )}
          </div>
        </div>

        <Filmstrip
          items={[
            { id: "plain", label: "Plaintext", src: state.image.original, download: "qcrypt-plaintext-128.png" },
            {
              id: "cipher",
              label: "Ciphertext",
              src: running && activity?.mode === "encrypt" ? null : state.encrypted,
              pending: running && activity?.mode === "encrypt" ? "Encrypting" : undefined,
              download: `qcrypt-cipher-${encryptedLabel ?? "x"}.png`,
            },
            {
              id: "recovered",
              label: "Recovered",
              src: running && activity?.mode === "decrypt" ? null : state.decrypted,
              pending: running && activity?.mode === "decrypt" ? "Decrypting" : undefined,
              download: "qcrypt-recovered.png",
              note: hasDecrypted && !running ? (isLossless ? "Exact match" : fmt(psnr, 2, " dB") ?? undefined) : undefined,
            },
          ]}
          active={running ? null : shownFocus}
          onSelect={(f) => !running && setFocus(f)}
        />

        {hasEncrypted && !(running && activity?.mode === "encrypt") && (
          <EncryptionSuccess
            url={state.encrypted!}
            label={encryptedLabel}
            threshold={encryptedThreshold}
            shares={state.shares.length}
            timeMs={num(state.metrics?.encryption_time_ms)}
            animate={freshSuccess && activity?.mode === "encrypt"}
          />
        )}

        {isShareMode && state.shares.length > 0 && (
          <div>
            <SectionHeading
              title={`Shares · ${state.shares.length}`}
              right={
                <span className="text-xs text-muted">
                  <span className={selectedShares.length >= requiredShares ? "text-ok" : ""}>
                    {selectedShares.length}
                  </span>{" "}
                  selected · {requiredShares} needed
                </span>
              }
            />
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
              {state.shares.map((share, i) => {
                const on = selectedShares.includes(share.index);
                return (
                  <motion.div
                    key={share.url}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.05 }}
                  >
                    <button
                      onClick={() =>
                        setSelectedShares((prev) =>
                          prev.includes(share.index)
                            ? prev.filter((x) => x !== share.index)
                            : [...prev, share.index],
                        )
                      }
                      aria-pressed={on}
                      aria-label={`Select share ${share.index}`}
                      className={`relative block aspect-square w-full overflow-hidden rounded-md border bg-subtle transition-colors ${
                        on ? "border-accent ring-1 ring-accent" : "border-line hover:border-line-strong"
                      }`}
                    >
                      <Image src={share.url} alt={`Share ${share.index}`} fill unoptimized className="pixelated object-cover" />
                      {on && (
                        <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-[var(--accent-strong)] text-accent-fg">
                          <Check size={12} />
                        </span>
                      )}
                    </button>
                    <div className="mt-1.5 flex items-center justify-between">
                      <span className={`font-mono text-xs ${on ? "text-fg" : "text-muted"}`}>#{share.index}</span>
                      <a
                        href={share.url}
                        download={`qcrypt-share-${share.index}.png`}
                        aria-label={`Download share ${share.index}`}
                        title="Download share"
                        className="text-muted hover:text-fg"
                      >
                        <Download size={12} />
                      </a>
                    </div>
                  </motion.div>
                );
              })}
            </div>
            <div className="mt-4 flex items-center justify-between gap-4">
              <span className="text-xs text-muted">Pick any {requiredShares} distinct shares.</span>
              <button
                onClick={() => void handleDecrypt()}
                disabled={selectedShares.length < requiredShares || busy}
                className="press flex h-8 items-center gap-1.5 rounded-md bg-fg px-3 text-xs font-medium text-bg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
              >
                {operation === "reconstruct" && <LoaderCircle size={13} className="animate-spin" />}
                Reconstruct selected
              </button>
            </div>
          </div>
        )}

        <Metrics metrics={state.metrics} />
      </section>
    </div>
  );
}
