"use client";

import { useCallback, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "framer-motion";
import { useVisualRun } from "./hooks/use-visual-run";
import { useEncryptionSession } from "./hooks/use-encryption-session";
import { isValidKey, type Tab } from "./config";
import { classifyError, ErrorState, type WorkspaceError, type ErrorContext } from "./error-state";
import { WorkspaceToolbar, panelId, tabId } from "./workspace-toolbar";
import { Lightbox } from "./image-preview";
import { EncryptionTab } from "./encryption-tab";


// Secondary tabs load on first use.
const tabFallback = () => (
  <p className="py-16 text-center font-mono text-xs text-muted" role="status">
    Loading…
  </p>
);
const DecryptionTab = dynamic(() => import("./decryption-tab").then((m) => m.DecryptionTab), { loading: tabFallback });
const BenchmarksTab = dynamic(() => import("./benchmarks-tab").then((m) => m.BenchmarksTab), { loading: tabFallback });

/**
 * EncryptionWorkspace: the studio window. It owns what the tabs share (the key,
 * the error message, the server session, the encrypt tab's visual) so switching
 * tabs never loses work.
 */
export function EncryptionWorkspace() {
  const [tab, setTab] = useState<Tab>("encrypt");
  const [error, setErrorState] = useState<WorkspaceError | null>(null);
  const [secretKeyHex, setSecretKeyHex] = useState("");
  const [zoom, setZoom] = useState<{ src: string; caption: string } | null>(null);

  const setError = useCallback(
    (msg: string, context: ErrorContext = "general") => setErrorState(msg ? classifyError(msg, context) : null),
    [],
  );
  const clearError = useCallback(() => setErrorState(null), []);
  const session = useEncryptionSession(setError, clearError);
  const visual = useVisualRun();

  return (
    <div className="flex flex-col">
      <WorkspaceToolbar tab={tab} onTab={setTab} apiReady={session.apiReady} />

      <div className="w-full px-4 py-8 sm:px-8 sm:py-10">
        <ErrorState error={error} onDismiss={clearError} />

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            id={panelId}
            role="tabpanel"
            aria-labelledby={tabId(tab)}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
          >
            {tab === "encrypt" ? (
              <EncryptionTab
                session={session}
                visual={visual}
                secretKeyHex={secretKeyHex}
                setSecretKeyHex={setSecretKeyHex}
                error={error}
                onError={setError}
                onZoom={setZoom}
              />
            ) : tab === "decrypt" ? (
              <DecryptionTab
                keyHex={secretKeyHex}
                onKeyChange={setSecretKeyHex}
                keyValid={isValidKey(secretKeyHex)}
                onError={(msg) => setError(msg, "decrypt")}
                onZoom={setZoom}
              />
            ) : (
              <BenchmarksTab onError={(msg) => setError(msg)} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <Lightbox src={zoom?.src ?? null} caption={zoom?.caption ?? ""} onClose={() => setZoom(null)} />
    </div>
  );
}
