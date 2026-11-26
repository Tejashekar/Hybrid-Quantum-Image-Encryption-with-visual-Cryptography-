export type Label = "S" | "A" | "B" | "C" | "D" | "E";
export interface ApiState {
  stage: string;
  label: Label | null;
  config: Record<string, unknown> | null;
  image: { original: string | null; processed: string | null; original_filename: string | null; original_dimensions: number[] | null; processed_shape: number[] | null; dtype: string | null };
  encrypted: string | null;
  reconstructed: string | null;
  decrypted: string | null;
  shares: { index: number; url: string; selected: boolean }[];
  metrics: Record<string, number | string | null> | null;
  threshold_verified: boolean | null;
  retention_seconds?: number;
  original: string | null; processed: string | null; encrypted_legacy: string | null; share1: string | null; share2: string | null; reconstructed_legacy: string | null; decrypted_legacy: string | null;
}
export const empty: ApiState = { stage: "idle", label: null, config: null, image: { original: null, processed: null, original_filename: null, original_dimensions: null, processed_shape: null, dtype: null }, encrypted: null, reconstructed: null, decrypted: null, shares: [], metrics: null, threshold_verified: null, original: null, processed: null, encrypted_legacy: null, share1: null, share2: null, reconstructed_legacy: null, decrypted_legacy: null };
async function request<T>(url: string, init?: RequestInit): Promise<T> { const response = await fetch(url, { ...init, credentials: "include" }); const isJson = response.headers.get("content-type")?.includes("application/json"); const body = isJson ? await response.json() as { error?: string } : null; if (!response.ok) throw new Error(body?.error ?? `Request failed with status ${response.status}.`); if (!body) throw new Error("The research API returned an unexpected response."); return body as T; }
export async function fetchState() { return request<ApiState>("/api/state"); }
export async function uploadImage(file: File) { const data = new FormData(); data.append("file", file); return request<{ message: string; state: ApiState }>("/api/upload", { method: "POST", body: data }); }
export async function encryptImage(configuration: Label, k: number, n: number, secretKeyHex: string, share = false) { return request<{ message: string; state: ApiState }>("/api/encrypt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ configuration, k, n, share, secret_key_hex: secretKeyHex }) }); }
/** Delete every file this browser session created on the server, immediately. */
export async function clearSession() { return request<{ message: string; state: ApiState }>("/api/clear", { method: "POST" }); }
export async function reconstruct(indices: number[], secretKeyHex?: string) { return request<{ message: string; state: ApiState }>("/api/reconstruct", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ indices, ...(secretKeyHex ? { secret_key_hex: secretKeyHex } : {}) }) }); }
export interface DecryptResult {
  message: string;
  recovered: string;
  artifact: "ciphertext" | "shares";
  configuration: Label;
  threshold: { k: number; n: number } | null;
  shares_used: number[];
  files_received: number;
  shape: [number, number];
  nonce: string;
  decryption_time_ms: number;
}
export async function decryptFiles(files: File[], secretKeyHex: string) { const data = new FormData(); files.forEach((file) => data.append("files", file)); data.append("secret_key_hex", secretKeyHex); return request<DecryptResult>("/api/decrypt", { method: "POST", body: data }); }
export async function fetchExperimentResults() { return request<{ rows: Record<string, unknown>[]; count: number }>("/api/experiment-results"); }
// Compatibility exports for the earlier section components retained in the repository.
export interface PipelineState { original: string | null; processed: string | null; encrypted: string | null; share1: string | null; share2: string | null; reconstructed: string | null; decrypted: string | null; }
export interface Metrics { entropy_encrypted: number; correlation_encrypted: number; npcr: number; uaci: number; psnr_original_vs_decrypted: number | string; }
export async function runEncrypt(secretKeyHex = "") { return encryptImage("D", 2, 2, secretKeyHex); }
export async function runReconstruct(_share1?: File, _share2?: File, secretKeyHex?: string) { void _share1; void _share2; return reconstruct([1, 2], secretKeyHex); }
export async function fetchMetrics(): Promise<{ metrics: Metrics | null; state: PipelineState }> { const state = await fetchState(); return { metrics: state.metrics as Metrics | null, state: state as unknown as PipelineState }; }
export function outputUrl(filename: string) { return `/output/${filename}`; }
export function inputUrl(filename: string) { return `/input/${filename}`; }
