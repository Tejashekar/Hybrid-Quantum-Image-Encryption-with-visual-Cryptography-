"use client";

/** ErrorState: turns server and client failures into specific, honest messages. */

import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, FileWarning, KeyRound, ShieldAlert, WifiOff, X } from "lucide-react";

export type ErrorKind = "format" | "key" | "auth" | "unsupported" | "corrupted" | "shares" | "offline" | "expired" | "failed";

export type WorkspaceError = { kind: ErrorKind; title: string; message: string; hint?: string };

export type ErrorContext = "upload" | "encrypt" | "decrypt" | "general";

export const sentence = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s).replace(/([^.])$/, "$1.");

/** Turn a server or client message into a specific, honest error state. */
export function classifyError(raw: string, context: ErrorContext = "general"): WorkspaceError {
  const message = sentence(raw.trim());
  const m = raw.toLowerCase();
  if (/failed to fetch|networkerror|offline|status 50[234]/.test(m))
    return { kind: "offline", title: "Can't reach the Q-CRYPT API", message, hint: "Start Flask from the project's venv on port 5000, then try again." };
  if (/deleted after/.test(m))
    return { kind: "expired", title: "Session files expired", message, hint: "Upload the image again to continue." };
  if (/larger than|too large/.test(m))
    return { kind: "format", title: "File too large", message };
  if (/only png|could not be read as an image|unable to decode|upload a png, jpg|not a supported image/.test(m))
    return {
      kind: "format",
      title: "Invalid file format",
      message,
      hint: context === "decrypt" ? "Decrypt accepts the PNG files downloaded from Q-CRYPT." : "Use a PNG, JPG, BMP or TIFF image.",
    };
  if (/secret_key_hex|hexadecimal key|hexadecimal characters|64-character/.test(m))
    return { kind: "key", title: "Missing or invalid key", message, hint: "A key is 64 hexadecimal characters (256 bits)." };
  if (/invalid (nonce or )?authentication tag in metadata|invalid nonce|invalid configuration metadata|incomplete or invalid|missing its|invalid share index|invalid authentication metadata/.test(m))
    return {
      kind: "corrupted",
      title: "Corrupted data",
      message,
      hint: "The file's Q-CRYPT metadata is damaged. Use an untouched copy of the downloaded PNG.",
    };
  if (/authentication failed/.test(m))
    return {
      kind: "auth",
      title: "Wrong key or modified file",
      message,
      hint: "The integrity check failed, so nothing was decrypted. Check the key, and that the file wasn't edited, resized or re-saved.",
    };
  if (/no q-crypt v5 metadata|unsupported ciphertext artifact format|unknown configuration|legacy/.test(m))
    return {
      kind: "unsupported",
      title: "Unsupported encrypted file",
      message,
      hint: "Only version-5 PNGs downloaded from this app carry the metadata needed to decrypt.",
    };
  if (/shares|threshold|different encryption|different configurations|not a mix/.test(m))
    return { kind: "shares", title: "These shares can't be combined", message };
  return {
    kind: "failed",
    title: context === "encrypt" ? "Encryption failed" : context === "decrypt" ? "Decryption failed" : context === "upload" ? "Upload failed" : "Something went wrong",
    message,
  };
}

export const ERROR_ICON: Record<ErrorKind, typeof AlertTriangle> = {
  format: FileWarning,
  key: KeyRound,
  auth: ShieldAlert,
  unsupported: FileWarning,
  corrupted: ShieldAlert,
  shares: AlertTriangle,
  offline: WifiOff,
  expired: AlertTriangle,
  failed: AlertTriangle,
};

export function ErrorState({ error, onDismiss }: { error: WorkspaceError | null; onDismiss: () => void }) {
  const Icon = error ? ERROR_ICON[error.kind] : AlertTriangle;
  return (
    <AnimatePresence initial={false}>
      {error && (
        <motion.div
          key={error.title + error.message}
          role="alert"
          initial={{ opacity: 0, y: -8, height: 0 }}
          animate={{ opacity: 1, y: 0, height: "auto" }}
          exit={{ opacity: 0, y: -6, height: 0 }}
          transition={{ duration: 0.25 }}
          className="overflow-hidden"
        >
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/[0.06] px-4 py-3.5 shadow-[0_0_30px_-12px_rgba(248,113,113,0.5)]">
            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-danger/15 text-danger">
              <Icon size={15} />
            </span>
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium text-danger" data-error-kind={error.kind}>
                {error.title}
              </p>
              <p className="mt-0.5 break-words text-muted">{error.message}</p>
              {error.hint && <p className="mt-1 text-xs text-fg/80">{error.hint}</p>}
            </div>
            <button onClick={onDismiss} aria-label="Dismiss" className="shrink-0 text-muted opacity-70 hover:opacity-100">
              <X size={16} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
