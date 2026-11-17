# Affine Structure of Quantum-Gate-Analogue Image Ciphers: A Constant-Query Nonce-Reuse Recovery Attack and a Matched AEAD Evaluation

> Draft manuscript, IEEE conference structure. Prose is ready to paste into an IEEE
> template (e.g. `IEEEtran`, conference mode). Author block, affiliations and emails
> are placeholders carried from the team's earlier submission — confirm them before use.
> Every quantitative claim is traceable to the committed results in
> `experiments/results/paper2-v1`, `paper2-v2-kodak` and `paper2-published-v1`, and to
> `docs/research/PAPER2_AFFINE_LEMMA.md`, `PAPER2_EVALUATION.md` and `PAPER2_LITERATURE.md`.

**Authors (confirm):** C. Tejas; Madhumala R. B.; Mayur Adiga; Pavan Kumar Nayak; Kishore Kumar NH; Saranya S. N.
**Affiliation (confirm):** Dept. of CSE (IoT, Cybersecurity incl. Blockchain), Dayananda Sagar Academy of Technology and Management, Bengaluru, India.

---

## Abstract

Image-encryption papers in the quantum and quantum-inspired literature are usually judged by output statistics — Shannon entropy, adjacent-pixel correlation, NPCR and UACI. These describe a ciphertext image, but they do not establish confidentiality against an adversary who can choose plaintexts. This paper studies a family of such ciphers whose building blocks are classical analogues of quantum gates: bit-pair mixing, controlled-NOT, bit flips, key-controlled rotations, and pixel permutations, combined with a key-derived XOR mask and a finite-field diffusion layer. We prove that, for a fixed key and public nonce, every cipher in this family computes an affine map over the binary field: the gate analogues contribute only invertible linear bit maps. From this we derive a recovery attack that needs 10 + ⌈log₂ n⌉ chosen plaintext images under a single reused nonce, independent of the gate set and of the pixel permutation, and only 10 when the permutation is public. The attack recovers an equivalent decryptor that inverts every other ciphertext produced under that nonce, and it recovers the secret finite-field scalar exactly. We verify the attack on a configurable research cipher (Q-CRYPT, configurations A–D) and on a published quantum image cipher (NEQRX / generalised affine transform plus logistic map), reproducing the latter's own worked example and then recovering 80 of 80 test images. Because NEQRX uses no nonce, the attack applies in its normal operation, not only under misuse. We then build a reproducible evaluation harness that runs the same inputs through AES-256-GCM and the nonce-misuse-resistant AES-256-GCM-SIV. On 29 independent natural images, the NPCR/UACI pass rate under fresh nonces is statistically independent of the scheme (χ², p = 0.955), so these metrics cannot rank the quantum-inspired ciphers against a standard block-cipher mode. We make no new-cipher, quantum-hardware, quantum-advantage or post-quantum claim; the contribution is a structural characterisation, a generic attack, and a matched-baseline methodology.

**Index Terms —** image encryption, cryptanalysis, chosen-plaintext attack, finite-field diffusion, authenticated encryption, nonce misuse, quantum-inspired computation.

---

## I. Introduction

A large body of work proposes image ciphers built from quantum image representations (such as NEQR and FRQI) or from classical operations named after quantum gates. These schemes are typically validated by reporting that the ciphertext has entropy close to 8 bits per pixel, near-zero adjacent-pixel correlation, and NPCR and UACI values near their ideal percentages. Such numbers describe how an output image looks. They are diagnostics, not security arguments: a cipher can score ideally on all of them and still leak its plaintext to an attacker who is allowed to encrypt chosen images.

This paper asks a sharper question about one recurring design pattern. Many of these ciphers diffuse pixels with a key stream combined by XOR (often drawn as a controlled-NOT acting on value qubits), scramble pixel positions with an affine or Arnold map, and mix bits with gate-style permutations. We show that this whole pattern, once the key and any public nonce are fixed, is an **affine map over GF(2)**. The "quantum-inspired" operations are, mathematically, a collection of invertible linear bit maps applied independently at each pixel. They change where information sits; they do not introduce the nonlinearity on which confidentiality against chosen-plaintext attack depends.

The consequence is a single, structural attack. With one key and one reused nonce, an adversary queries the all-zero image, the eight single-bit-plane constant images, and a handful of index images, and from these reconstructs an equivalent decryptor. The number of queries is 10 + ⌈log₂ n⌉ for an n-pixel image, dropping to 10 when the position permutation is public knowledge (as it is when an Arnold iteration count appears in public metadata). The cost does not grow with the number of gates, and the attacker never needs to know which gate analogues were used or in what order.

We make three contributions.

1. **A structural theorem.** We prove that the gate-analogue family, with fixed key and nonce, is GF(2)-affine, and we give its normal form (Section IV).
2. **A generic recovery attack.** We give a deterministic, permutation-agnostic chosen-plaintext attack with a constant query budget (Section V), and we confirm it on a configurable research cipher and on a published scheme, NEQRX (Section VII).
3. **A matched-baseline evaluation.** We run the quantum-inspired configurations and two standard AEAD modes, AES-256-GCM and AES-256-GCM-SIV, through one harness on identical images and nonce policies, and show that the usual image-encryption metrics track the nonce policy rather than the cipher (Section VI).

We do **not** propose a new cipher, and we make no claim of quantum-hardware execution, quantum advantage, post-quantum security, or an effective 256-bit security level. The attack technique — recovering an affine map from chosen-plaintext differences — is classical and well known for chaotic image ciphers. Our contribution is to characterise the quantum-gate-analogue class as a whole, to make the attack independent of the permutation and of the gate set, and to put these schemes on the same measuring bench as standard AEAD.

## II. Related Work

**Quantum and quantum-inspired image ciphers.** NEQR encodes a grayscale image into a quantum state but is not itself encryption. Later schemes combine such representations with affine or logistic maps, DNA coding, chaotic systems, geometric transforms, or quantum walks. The generalised-affine-transform-plus-logistic-map design of Liang, Tao and Zhou, and its efficient circuit realisation NEQRX, are representative and are analysed directly in this paper.

**Cryptanalysis of image ciphers.** Recovering an equivalent key from a few chosen plaintexts is established for classical permutation–diffusion and XOR-based image ciphers when the key stream is independent of the plaintext. Equivalent-key recovery from one known pair, universal chosen-ciphertext attacks on scheme families, and cryptanalyses of quantum-chaos-plus-DNA ciphers have all been reported. Our attack is an instance of this line of work; what is new is the class-level statement for gate-analogue ciphers and the constant, permutation-independent query budget.

**On the metrics.** Prior critical reviews show that entropy, correlation, NPCR and UACI do not separate weak designs from strong ones, and that deliberately insecure schemes can score as well as careful ones. Wu, Noonan and Agaian give finite-sample critical values for NPCR and UACI; these are diagnostic thresholds, not security criteria. Our Section VI makes this concrete by showing the pass rates are the same for a breakable cipher and for a standard AEAD mode.

**Standards.** HKDF, HMAC, AES, AES-GCM and the nonce-misuse-resistant AES-GCM-SIV are specified in published RFCs and NIST standards; we use them as baselines and as the key-derivation and authentication primitives of the research cipher.

A full literature note, including what is established versus what our search leaves open, is maintained alongside the artifacts.

## III. System and Threat Model

**Protected object.** We encrypt a preprocessed N×N grayscale `uint8` array. Preprocessing (centre-square crop, area resize, grayscale conversion) is lossy, so exact recovery is relative to the preprocessed array, not the original photograph.

**Key and nonce.** The research cipher takes a 32-byte secret key and a public 16-byte nonce. Key material for every stage is derived with HKDF-SHA-256, using the nonce as salt and explicit domain labels; artifacts carry an HMAC-SHA-256 tag over the public metadata and ciphertext, verified before any inversion. The published cipher NEQRX has no nonce at all.

**Adversaries.** We consider (i) a passive observer under unique nonces; (ii) a chosen-plaintext adversary who can cause encryptions under a repeated nonce — through a caller-supplied nonce, a deterministic nonce policy, or a client bug; and (iii) an active adversary who modifies artifacts. Side channels, endpoint compromise, key management and replay are out of scope; the construction has no replay protection by design.

**Nonce reuse.** For the XOR baseline, reusing a key and nonce exposes E(P₁) ⊕ E(P₂) = P₁ ⊕ P₂. More generally, for any fixed affine configuration, E(P₁) ⊕ E(P₂) = L(P₁ ⊕ P₂) with L linear. The research cipher generates a random nonce by default but accepts a caller nonce and does not detect reuse; NEQRX reuses key material on every image.

## IV. Affine Structure

Fix a key K and nonce ν. Every key-derived quantity — the HKDF outputs, the logistic key streams, the finite-field scalar, the rotation controls and amounts — is then a constant, and the encryption map E = E_{K,ν} acts on the space of 8n bits.

**Lemma (each stage is affine).** Over GF(2): a pixel permutation is linear; multiplication by a fixed field element is linear; XOR with a fixed mask is affine; the bit-pair mixing map (a, b) → (a ⊕ b, a) is linear; the controlled-NOT and bit-flip operations are linear or affine; a key-controlled rotation, whose amount is fixed once K and ν are fixed, is a linear bit permutation per byte; and the dense GF(2⁸) diffusion y_i = c·z_i ⊕ (⊕_j z_j), with z = x ⊕ mask, is affine because multiplication by c and XOR-summation are linear.

**Theorem (normal form).** For each configuration there exist a constant b, invertible 8×8 binary matrices M₁,…,M_n, a pixel permutation π, and a diffusion layer D (identity or the dense layer) such that

E(P) = D( M( π(P) ) ) ⊕ b,

where M applies M_i to byte i. The "quantum-inspired" operations are exactly the maps M_i. The dense layer is invertible for every valid scalar, so E is a bijection.

A corollary is that a one-pixel plaintext change produces a ciphertext difference that is constant on all but at most one byte under the dense layer. An NPCR of 100% is therefore a property of a *linear* layer, not evidence of nonlinearity. We confirm this empirically in Section VI: in a finite check, configurations A–D and AES-256-GCM produced zero affine-identity violations across hundreds of random quadruples per key, while the misuse-resistant AES-256-GCM-SIV violated the identity on every trial, as a non-affine scheme must. The theorem is the proof; the check corroborates it on concrete inputs. The full statements and proofs are provided with the artifacts.

## V. The Recovery Attack

**Setting.** The adversary has a chosen-plaintext oracle for E_{K,ν} under one reused nonce and wants to decrypt an unknown ciphertext produced under the same nonce.

**Procedure.**
1. Query the all-zero image to obtain the offset b.
2. Query the image with a single pixel set to 1. The support of the difference (one byte, or all bytes) reveals whether the dense layer is present, and if so the scalar c is read off directly as (outlier · w⁻¹) ⊕ 1. This recovers the secret finite-field scalar exactly.
3. For each of the eight bit planes, query the corresponding constant image. Constant images are fixed points of every pixel permutation, so after removing the dense layer each query yields one column of every per-pixel map M_i. This gives all the M_i, and hence their inverses.
4. If the permutation π is unknown, query ⌈log₂ n⌉ index images (pixel s carries bit t of s). After undoing the dense and per-pixel maps, these reveal π. If π is public, this step is skipped.
5. To decrypt any target ciphertext C under the same nonce, compute P = π⁻¹( M⁻¹( D⁻¹( C ⊕ b ) ) ).

Every step is exact, so recovery succeeds with probability one whenever the normal form holds. The budget is 10 + ⌈log₂ n⌉ chosen plaintexts, or 10 with a public permutation. The attacker never needs to know the gate set, the number of gates, or their key-controlled parameters — only that the cipher fits the normal form. The attack does not transfer across nonces: a decryptor recovered under one nonce fails under another.

Two remarks. First, the same procedure recovers AES-256-GCM plaintexts under a reused nonce, because counter-mode encryption is a translation (D is the identity, M_i are identities); Q-CRYPT configurations B–D are thus exactly as fragile as AES-GCM under nonce reuse, and no more robust. Second, the procedure correctly fails on AES-256-GCM-SIV, whose synthetic IV depends on the plaintext and therefore violates the normal form.

## VI. Matched-Baseline Evaluation

**Harness.** One interface maps (image, key, nonce) to a ciphertext and a detached authentication tag for six schemes: Q-CRYPT configurations A–D, AES-256-GCM and AES-256-GCM-SIV. Each scheme binds the same public header as associated data. Keys and nonces for the experiments are public values derived by SHA-256 from a fixed seed, so every run is bit-reproducible; they are not the project's private experiment key.

**Dataset.** We report on 29 independent natural images — five from the project and the 24-image Kodak suite — preprocessed to 128×128 grayscale, plus 15 synthetic structured probes (gradients, checkerboards, constants, noise) that are not counted as independent samples. A rerun that added the Kodak images reproduced the earlier 20-image rows exactly, since new images are appended without disturbing existing ones.

**Differential metrics follow the nonce policy, not the cipher.** Under a fresh nonce per encryption, all six schemes pass the Wu NPCR/UACI tests at indistinguishable rates: a chi-square test of independence between scheme and joint-pass outcome, over both tested plaintext deltas, gives p = 0.955. In other words, these metrics cannot tell a cipher that is trivially broken under nonce reuse (the XOR baseline, or AES-GCM) apart from the misuse-resistant AES-GCM-SIV. Under a reused nonce, configurations A–D and AES-GCM collapse — the XOR baseline changes one byte in 16,384, and B–D show the structural UACI fingerprint predicted by the theorem (values clustering near 50, 25, 12.5 and 6.25 %, reflecting a single shifted bit) — while only AES-GCM-SIV keeps normal statistics.

**Output statistics are indistinguishable.** Under unique nonces, mean ciphertext entropy is between 7.9887 and 7.9890 bits per pixel for every scheme, and mean absolute horizontal correlation is below 0.01. Across 87 ciphertexts per scheme, the number of chi-square or NIST SP 800-22 frequency/runs p-values below 0.01 never exceeds three, consistent with chance. No measured statistic separates the quantum-inspired configurations from the XOR baseline or from AES.

**Key sensitivity is a property of the key schedule.** Flipping one key bit gives mean NPCR near 99.6% and UACI near 33.4% for every scheme, including AES, so key sensitivity reflects the key-derivation function, not the transform layers.

**Authentication.** Every scheme rejected 100% of tampered artifacts in our tests — ciphertext and tag bit flips, nonce changes, truncated tags, wrong keys, and (for the research cipher) altered metadata fields and relabelled configurations.

**Cost.** At 512×512, median encryption time was about 38 ms for the XOR baseline and 86, 95 and 282 ms for configurations B, C and D, against about 0.21 ms for AES-256-GCM and 1.2 ms for AES-256-GCM-SIV. This compares a pure-Python/NumPy prototype with an optimised C implementation using hardware AES, so it reflects the practical cost of the prototype, not an intrinsic algorithmic ranking.

**Seed space of the chaotic generator.** For the configurations that use a logistic-map mask, the 128 bits of key material reach each stream through an initial value and a small warm-up count, bounding the per-stream seed entropy at about 64 bits; in sampling, distinct seeds and mirror-image initial values produced identical streams. This is an upper bound on seed entropy, not an attack.

## VII. Breaking a Published Scheme: NEQRX

To show that the result reaches beyond our own research cipher, we analyse NEQRX, the efficient-circuit realisation of the Liang–Tao–Zhou generalised-affine-transform-plus-logistic-map cipher. We implemented a classical computational-basis equivalent of its circuit, which is exact here because every gate permutes basis states. Our implementation reproduces the paper's own worked example — the plaintext [255, 0, 200, 100] encrypts to [213, 37, 237, 78] under its stated parameters — which fixes the indexing and quantisation unambiguously.

NEQRX fits the normal form with the dense layer absent: a logistic key stream combined by XOR, followed by an affine permutation of pixel positions. It has no nonce, so every encryption under a key is the "reused-nonce" oracle, and the attack therefore applies in normal operation rather than under misuse. Across image sizes from 32×32 to 256×256, the attack recovered every one of 80 test images exactly, using 20 to 26 chosen images. We also observe that its key stream is palindromic — pixel i and pixel n−1−i always share a key byte — an additional weakness independent of the main result. We did not analyse the journal version that adds reversible data hiding, which may differ.

Our literature search found no prior cryptanalysis of this scheme and no prior class-level affine characterisation of gate-analogue quantum image ciphers. That search was web-based rather than a systematic database query, so a citation-graph check on the target papers should precede any strong novelty claim.

## VIII. Limitations

The attack requires nonce reuse for ciphers that have a nonce; the research cipher generates random nonces by default. We give no formal IND-CPA or IND-CCA proof of any configuration; the observation that one configuration's confidentiality reduces to its key-derivation mask under unique nonces is an informal hybrid argument. The configurations that rely on the logistic map rest on a generator with at most about 64 bits of seed entropy per stream and no pseudorandomness proof. The dataset of 29 independent natural images is modest for statistical generalisation, although the structural results do not depend on it. The performance comparison is Python against optimised C. The published-scheme analysis covers one cipher in full and two others only by inspection of their design.

## IX. Conclusion and Future Work

For a fixed key and nonce, the quantum-gate-analogue image ciphers studied here are affine over GF(2), and a chosen-plaintext adversary recovers an equivalent decryptor with a constant number of queries, independent of the gate set and of the pixel permutation. Under unique nonces, no measured statistic distinguishes the quantum-inspired configurations from a standard block-cipher mode; under nonce reuse, they fall, while a nonce-misuse-resistant AEAD does not. The standard image-encryption metrics track the nonce policy, not the cipher. We confirmed the attack on a published scheme, NEQRX, in its normal operation.

Future work includes a systematic citation-graph literature review; applying the normal-form test to further published quantum and quantum-inspired ciphers; a formal IND-CPA treatment of a representative configuration under unique nonces; a nonce-misuse-resistant variant that derives the nonce from a pseudorandom function of the plaintext, evaluated with the same harness; and a native-code implementation for a fair performance comparison. The practical recommendation is direct: for image confidentiality, use a standardised authenticated-encryption mode with correct nonce handling; the quantum-inspired layers add no measured security property.

## Reproducibility

All code, the public derived keys, the image checksums, and the experiment outputs are provided with the project. The experiments regenerate bit-for-bit on reruns, because keys, nonces and image selection are deterministic; the runner refuses to overwrite an existing results directory. Detailed methodology, the theorem statements and proofs, and the literature note accompany the manuscript.

---

### Checklist before submission (not part of the paper)

- Confirm the author block, affiliations and emails.
- Replace Section-reference wording to match the IEEE template's numbering once pasted in.
- Add figures: the UACI-by-nonce-policy panel and the encryption-time plot are in `experiments/results/.../aggregates*/`. Add a data-flow diagram and a table of configurations A–D.
- Add the formal reference list (HKDF RFC 5869, HMAC RFC 2104, AES FIPS 197, GCM SP 800-38D, AES-GCM-SIV RFC 8452, NPCR/UACI Wu et al., NEQR, NEQRX, the cited cryptanalyses). DOIs are listed in `PAPER2_LITERATURE.md`.
- Run the Scholar citation check on NEQRX and Liang et al. before any "no prior cryptanalysis" claim.
- Consider notifying the NEQRX authors of the finding.
