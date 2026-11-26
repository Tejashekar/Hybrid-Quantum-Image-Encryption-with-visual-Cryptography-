"use client";

/**
 * The studio's server session: the uploaded image, the chosen configuration and
 * the artifacts the server produced. Every operation goes through the existing
 * service in `@/lib/api`; nothing here animates or touches pixels.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { clearSession, empty, encryptImage, fetchState, reconstruct, uploadImage, type ApiState, type Label } from "@/lib/api";
import { MAX_UPLOAD_BYTES, imageFormat, num, serverThreshold, type Op } from "../config";
import type { ErrorContext } from "../error-state";

type Report = (message: string, context?: ErrorContext) => void;

export function useEncryptionSession(onError: Report, clearError: () => void) {
  const [state, setState] = useState<ApiState>(empty);
  const [configuration, setConfiguration] = useState<Label>("S");
  const [shareS, setShareS] = useState(false);
  const [threshold, setThreshold] = useState<[number, number]>([2, 3]);
  const [selectedShares, setSelectedShares] = useState<number[]>([]);
  const [operation, setOperation] = useState<Op>("");
  const [apiReady, setApiReady] = useState<boolean | null>(null);
  const [fileMeta, setFileMeta] = useState<{ size: number; format: string } | null>(null);
  const lock = useRef(false);

  useEffect(() => {
    fetchState()
      .then((current) => {
        setState(current);
        setApiReady(true);
        if (current.label) setConfiguration(current.label);
        const t = serverThreshold(current.config);
        if (t) setThreshold(t);
        if (current.label === "S") setShareS(Boolean(t));
      })
      .catch(() => {
        setApiReady(false);
        onError("The Q-CRYPT API is offline. Start Flask on port 5000, then reload.");
      });
  }, [onError]);

  /** Runs one request. Resolves to the new state, or null if it failed (the error is reported). */
  const run = useCallback(
    async (op: Exclude<Op, "">, task: () => Promise<{ state: ApiState }>, context: ErrorContext) => {
      if (lock.current) return null;
      lock.current = true;
      clearError();
      setOperation(op);
      try {
        const res = await task();
        setState(res.state);
        setApiReady(true);
        return res.state;
      } catch (err) {
        onError(err instanceof Error ? err.message : "Request failed.", context);
        return null;
      } finally {
        lock.current = false;
        setOperation("");
      }
    },
    [onError, clearError],
  );

  // What the server actually encrypted, which may differ from the current form selection.
  const encryptedLabel = state.label;
  const encryptedThreshold = serverThreshold(state.config);
  const isShareMode = state.shares.length > 0;
  const requiredShares = encryptedThreshold?.[0] ?? threshold[0];
  const hasDecrypted = Boolean(state.decrypted);
  const psnr = num(state.metrics?.psnr);
  const hasEncrypted = Boolean(state.encrypted);
  // Whether the current form would produce shares, and with which threshold.
  const wantsShares = configuration === "E" || (configuration === "S" && shareS);

  const upload = async (file?: File) => {
    if (!file || lock.current) return null;
    const format = imageFormat(file);
    if (!format) {
      onError(`${file.name} is not a supported image. Use PNG, JPG, BMP or TIFF.`, "upload");
      return null;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      onError(`${file.name} is larger than the 25 MB upload limit.`, "upload");
      return null;
    }
    setSelectedShares([]);
    const next = await run("upload", () => uploadImage(file), "upload");
    if (next) setFileMeta({ size: file.size, format });
    return next;
  };

  const encrypt = (keyHex: string) => {
    setSelectedShares([]);
    return run(
      "encrypt",
      () =>
        encryptImage(
          configuration,
          wantsShares ? threshold[0] : 2,
          wantsShares ? threshold[1] : 2,
          keyHex,
          configuration === "S" && shareS,
        ),
      "encrypt",
    );
  };

  const decrypt = (indices: number[], keyHex: string) =>
    run("reconstruct", () => reconstruct(indices, keyHex), "decrypt");

  const clear = async () => {
    setSelectedShares([]);
    const next = await run("upload", () => clearSession(), "general");
    if (next) setFileMeta(null);
    return next;
  };

  return {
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
    apiReady,
    fileMeta,
    busy: operation !== "",
    encryptedLabel,
    encryptedThreshold,
    isShareMode,
    requiredShares,
    hasProcessed: Boolean(state.image.processed),
    hasEncrypted,
    hasDecrypted,
    psnr,
    isLossless: hasDecrypted && psnr === Infinity,
    wantsShares,
    settingsChanged:
      hasEncrypted &&
      (configuration !== encryptedLabel ||
        wantsShares !== Boolean(encryptedThreshold) ||
        (wantsShares && (threshold[0] !== encryptedThreshold?.[0] || threshold[1] !== encryptedThreshold?.[1]))),
    retentionMinutes: Math.round((state.retention_seconds ?? 1800) / 60),
    upload,
    encrypt,
    decrypt,
    clear,
  };
}

export type EncryptionSession = ReturnType<typeof useEncryptionSession>;
