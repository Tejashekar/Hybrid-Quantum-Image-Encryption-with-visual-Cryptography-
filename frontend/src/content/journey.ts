/*
 * ─────────────────────────────────────────────────────────────────────────────
 *  Development journey content (the "documentary" section of the site).
 *
 *  Every fact below comes from the repository; its source is noted beside it.
 *  Anything the repository cannot tell us is a `todo(...)` placeholder: the page
 *  renders it as an amber "needs your input" box. Replace each one with a plain
 *  string once you have the fact. Search this file for `todo(` to find them all.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export type Todo = { todo: string };
export type Copy = string | Todo;
export const todo = (prompt: string): Todo => ({ todo: prompt });
export const isTodo = (c: Copy): c is Todo => typeof c !== "string";

export type Card = { title: string; body: Copy; source?: string };
export type Stat = { value: string; label: string; detail?: string; source: string; tone?: "finding" };

/* ----------------------------------------------------------------------------- 01 */
export const IDEA = {
  when: "First commit · 9 Sep 2026", // git log
  title: "The idea",
  headline: "Images carry more than they show.",
  lede:
    "Photos, scanned documents and medical images hold faces, signatures and records. Images are also unusually hard to encrypt well: they are large, highly redundant, and the usual ways of judging an image cipher measure how its output looks rather than whether it can be read.",
  // The starting concept, from docs/implementation/01–09 (titles: "Quantum Image Encryption + Visual Cryptography").
  origin:
    "The project began as a quantum-image-encryption idea: represent the image the way NEQR does, scramble it with chaotic maps and gate-style operations, then split it with visual cryptography, all simulated classically.",
  motivation: todo(
    "Your personal motivation. What made you choose this problem (a course or final-year project, a supervisor's suggestion, a paper you read, a real incident)? And when did you actually start, if before the first commit on 9 Sep 2026?",
  ),
  challenges: [
    {
      title: "Redundancy",
      body: "Neighbouring pixels are nearly identical, with adjacent-pixel correlation close to 1. Encryption that preserves any structure leaks shapes.",
    },
    {
      title: "Exact reversibility",
      body: "A 128×128 image is 16,384 bytes, and every layer must invert exactly per pixel, or the recovered image is not the original.",
    },
    {
      title: "Single points of trust",
      body: "One key-holder, one file or one server is a single point of failure, which motivated k-of-n threshold sharing.",
    },
    {
      title: "Weak evidence",
      body: "Image-cipher papers often argue security from entropy, correlation and NPCR/UACI. Those are statistics about the output, not attacks.",
      source: "docs/research/PAPER2_MANUSCRIPT.md",
    },
  ] as Card[],
};

/* ----------------------------------------------------------------------------- 02 */
// experiments/results/paper1-neqr/quantum.json → resources (all-to-all transpilation)
export const NEQR_RESOURCES = [
  { size: "2×2", qubits: 10, cx: 217, depth: 366 },
  { size: "4×4", qubits: 12, cx: 1935, depth: 4829 },
  { size: "8×8", qubits: 14, cx: 10839, depth: 28328 },
  { size: "16×16", qubits: 16, cx: 69593, depth: 182034 },
];

export const RESEARCH = {
  when: "Up to the 20 Oct 2026 freeze",
  title: "Research and exploration",
  headline: "Every idea got tested before it was trusted.",
  lede: "Before the pipeline was frozen, each building block was explored on its own, and several changed shape once they were measured.",
  threads: [
    {
      title: "Quantum image representation (NEQR)",
      body: "NEQR encryption circuits were built in Qiskit and transpiled at 2×2 to 16×16 pixels. Gate counts grow steeply with image size (chart), and the 128×128 studio pipeline runs as a classical simulation.",
      source: "experiments/paper1_neqr_resources.py",
    },
    {
      title: "Gate analogues, checked against real circuits",
      body: "Qiskit 2.3.0 exhaustively checked the X-inspired flip (2 basis states), the CNOT-inspired XOR (4) and the bit-mixing map (256). The Z-inspired byte rotation is documented as not equivalent to a true Z phase gate.",
      source: "docs/research/QISKIT_VALIDATION.md",
    },
    {
      title: "Chaos and scrambling",
      body: "Logistic-map key material and Arnold cat-map permutations were studied as separate, switchable layers (configurations B and D), with key-separated HKDF seeding.",
      source: "src/chaotic_key.py · docs/research/PHASE7_KEY_MODEL.md",
    },
    {
      title: "From visual cryptography to k-of-n sharing",
      body: "The original (2,2) XOR visual-cryptography split was generalised to GF(2⁸) threshold sharing at 2/2, 2/3, 3/5 and 3/6.",
      source: "docs/implementation/05_visual_cryptography.md · src/visual_cryptography.py",
    },
    {
      title: "An honest dataset",
      body: "An audit found that seven input filenames held only five distinct images. The results say so, and later work added the 24-image Kodak suite (29 images in total).",
      source: "docs/research/DATASET_PROTOCOL.md · PAPER2_EVALUATION.md",
    },
  ] as Card[],
  milestone: { date: "20 Oct 2026", text: "Implementation frozen for the first paper's evaluation." }, // git log
  paper1: {
    title: "Q-CRYPT: A Classical Image-Encryption and Threshold-Sharing Research Prototype", // latex_stash/main.tex
    status: todo("Paper 1 status: where was it submitted or presented, and is it under review, accepted or published?"),
  },
};

/* ----------------------------------------------------------------------------- 03 */
export const APPROACH = {
  when: "Phases 6–7, then 21 Nov 2026",
  title: "The cryptographic approach",
  headline: "One key, separated by purpose, sealed by a standard.",
  lede: "Every encryption starts from a caller-held 256-bit key and a fresh public nonce. HKDF-SHA-256 turns them into separate keys for each purpose, so no two layers ever share key material.",
  facts: [
    { title: "Key", body: "32 bytes, generated or pasted in the browser, sent with each request, never stored, logged or returned.", source: "README · Secret-key model" },
    { title: "Nonce", body: "16 random public bytes per encryption, stored in the artifact. Never reuse one with the same key.", source: "src/diffusion.py · normalize_nonce" },
    { title: "Default cipher (S)", body: "AES-256-GCM-SIV (RFC 8452): authenticated and misuse-resistant. One changed byte of pixels or metadata is rejected.", source: "src/aead_mode.py" },
    { title: "Research ciphers (A–E)", body: "Logistic chaos, Arnold scrambling, quantum-inspired bit operations, XOR and dense GF(256) diffusion (poly 0x11B), sealed with an HMAC-SHA-256 tag.", source: "src/pipeline.py · src/key_derivation.py" },
    { title: "Sharing", body: "Optional GF(2⁸) k-of-n split of the ciphertext with HKDF-derived coefficients. Any k shares rebuild it, and fewer are rejected.", source: "src/visual_cryptography.py" },
    { title: "Data handling", body: "The original upload is decoded from a temporary file and deleted at once. The 128×128 working files expire after 30 minutes.", source: "app.py · api_upload, enforce_retention" },
  ] as Card[],
};

/* ----------------------------------------------------------------------------- 04 */
// Versions: frontend/package.json and requirements-lock.txt
export const STACK = [
  {
    layer: "Interface",
    note: "The studio and this site",
    items: [
      ["Next.js", "16.1.6"],
      ["React", "19.2.3"],
      ["TypeScript", "5"],
      ["Tailwind CSS", "4"],
      ["Framer Motion", "12.35"],
    ],
  },
  {
    layer: "API",
    note: "JSON endpoints, retention, headers",
    items: [
      ["Flask", "3.1.3"],
      ["Werkzeug", "3.1.6"],
    ],
  },
  {
    layer: "Crypto & imaging core",
    note: "src/: preprocessing, ciphers, sharing, metrics",
    items: [
      ["Python", "3"],
      ["NumPy", "2.4.2"],
      ["OpenCV", "4.13"],
      ["Pillow", "12.1.1"],
      ["cryptography", "46.0.3"],
    ],
  },
  {
    layer: "Research & validation",
    note: "experiments/, research/, tests/",
    items: [
      ["Qiskit", "2.3.0"],
      ["pytest", "9.0.2"],
      ["SciPy", "1.17.1"],
      ["pandas", "2.3.3"],
      ["matplotlib", "3.10.8"],
    ],
  },
] as const;

export const CODEBASE: Stat[] = [
  { value: "14", label: "core modules", detail: "2,061 lines in src/", source: "src/*.py" },
  { value: "937", label: "lines of Flask API", source: "app.py" },
  { value: "13", label: "experiment scripts", detail: "2,892 lines", source: "experiments/*.py" },
  { value: "23", label: "design & research docs", source: "docs/" },
];

export const DEVELOPMENT = {
  when: "Repository history · Sep–Nov 2026",
  title: "Development",
  headline: "A research codebase with a product on top.",
  lede: "The pipeline lives in plain Python modules that both the experiments and the web API import, so the studio runs the same code the papers measured. An earlier Flask/Jinja interface (still in templates/ and pages/) was replaced by a Next.js studio, and the legacy routes were removed on 21 Nov 2026.",
  flow: ["Browser", "Next.js studio", "Flask JSON API", "src/ pipeline", "output/ · expires"],
  process: todo(
    "How you built it: your role and any teammates, your editor and tools, AI assistants or code generators you used, reviews with a supervisor, and roughly how long each phase took.",
  ),
};

/* ----------------------------------------------------------------------------- 05 */
export const VALIDATION = {
  when: "Oct–Nov 2026",
  title: "Testing and validation",
  headline: "Measured, attacked, and published, including the parts that failed.",
  lede: "Testing went beyond unit tests: the ciphers were attacked, compared with standard AES modes on the same inputs, and the threshold sharing was stress-tested with forgeries and tampering.",
  stats: [
    { value: "360", label: "automated tests passing", detail: "28 test files · 21 Nov 2026", source: "python -m pytest -q" },
    { value: "100%", label: "exact plaintext recovery, configs A–D", detail: "nonce-reuse attack with 20–26 chosen images (10 with a public Arnold map), 32–256 px", source: "experiments/results/paper2-v1 · E1", tone: "finding" },
    { value: "80 / 80", label: "NEQRX test images recovered", detail: "a published quantum image cipher, 32–256 px", source: "paper2-published-v1 · E9", tone: "finding" },
    { value: "0%", label: "recovery against AES-256-GCM-SIV", detail: "the attack model does not apply; now the default mode", source: "paper2-v1 · E1" },
    { value: "986 / 986", label: "share subsets reconstructed exactly", detail: "29 images · thresholds 2/2, 2/3, 3/5, 3/6", source: "paper1-v6-sharing" },
    { value: "1,508", label: "forgery and tamper attempts, all rejected", detail: "348 k−1 forgeries + 1,160 modified shares", source: "paper1-v6-sharing" },
    { value: "p = 0.955", label: "NPCR/UACI pass rate vs scheme (χ²)", detail: "29 natural images: the metrics cannot tell the ciphers from AES", source: "docs/research/PAPER2_EVALUATION.md" },
    { value: "7.988", label: "ciphertext entropy, even for plain XOR", detail: "every configuration A–E scored ≈ 7.988 bits/px", source: "PHASE6_SECURITY_EVALUATION.md" },
  ] as Stat[],
  paper2: {
    title:
      "Affine Structure of Quantum-Gate-Analogue Image Ciphers: A Constant-Query Nonce-Reuse Recovery Attack and a Matched AEAD Evaluation", // docs/research/PAPER2_MANUSCRIPT.md
    status: todo("Paper 2 status: the manuscript targets ICICNCT-2026. Has it been submitted, accepted or presented? Add the date."),
  },
};

/* ----------------------------------------------------------------------------- 06 */
export const PRODUCT = {
  when: "21 Nov 2026",
  title: "The final product",
  headline: "From research to a studio you can use.",
  lede: "Everything above runs below: standard encryption by default, k-of-n sharing, a Decrypt tab for files you saved, and the research configurations with their metrics on every run.",
  capabilities: [
    "AES-256-GCM-SIV by default",
    "Share thresholds 2/2 → 3/6",
    "Tamper-evident PNG artifacts",
    "Originals never stored",
    "Research configs A–E",
    "Live security metrics",
  ],
  team: todo(
    "Team and credits: confirm the authors and roles to show here. The Paper 2 draft lists names marked '(confirm)'. Add your supervisor or guide and institution if you want them credited.",
  ),
};
