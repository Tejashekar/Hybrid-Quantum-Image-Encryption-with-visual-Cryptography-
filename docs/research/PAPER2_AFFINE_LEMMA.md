# Paper 2 — Affine structure of Q-CRYPT and a constant-query nonce-reuse recovery

This note gives the algebraic statements behind `research/attack.py` and `research/structure.py`. It refers to the code exactly as frozen at tag `paper1-baseline-v5`; the cipher in `src/` was not changed for this analysis.

## Notation

- An image has n = N² pixels, flattened row-major. A ciphertext or plaintext is an element of V = GF(2)^{8n}, viewed as n bytes.
- ⊕ is XOR. For bytes, "·" is multiplication in GF(2^8) = GF(2)[x]/(x⁸+x⁴+x³+x+1).
- Fix a secret key K, a nonce ν and the public configuration. Every quantity derived from them is then a constant: the HKDF outputs, Logistic streams k1, k2 and K_x, the scalar c, the rotation controls κᵢ and the amounts ρᵢ. Write E = E_{K,ν} for the resulting map V → V.

## Lemma 1 (each stage is GF(2)-affine)

For fixed (K, ν), every stage of configurations A–D is an affine map on V.

| Stage (source) | Map | Type |
|---|---|---|
| Arnold scrambling `arnold_scramble` | pixel permutation π (public: iteration count is in metadata) | linear (permutation matrix Π ⊗ I₈) |
| Bit-pair mixing `(a,b) → (a⊕b, a)` | per-byte 8×8 matrix B | linear |
| CNOT-inspired `t ← t ⊕ c` | per-byte matrix N_{c,t} | linear |
| X-inspired flip of bit x | v ↦ v ⊕ e_x in every byte | affine (translation) |
| Conditional rotation: left-rotate byte i by ρᵢ if κᵢ = 1 | per-byte bit permutation R_i = Rot^{κᵢρᵢ} (κ, ρ fixed by (K,ν)) | linear |
| Keyed XOR `xor_diffusion` with K_x | v ↦ v ⊕ K_x | affine |
| Dense GF(256) diffusion: zᵢ = vᵢ ⊕ k1ᵢ, yᵢ = c·zᵢ ⊕ ⊕ⱼ zⱼ | D_c(v ⊕ k1), D_c = I_n ⊗ M_c + J_n ⊗ I₈ | affine; M_c is multiplication-by-c, which is GF(2)-linear |

*Proof.* Multiplication by a fixed field element is GF(2)-linear. XOR-summation is linear. The rotation amount and control at each pixel are constants once (K, ν) is fixed, so they are not data-dependent. ∎

## Theorem 1 (normal form)

For each configuration and each fixed (K, ν) there are constants b ∈ V, invertible 8×8 binary matrices M₁,…,M_n, a pixel permutation π, and a layer D ∈ {I, D_c} such that

  E(P) = D( M( π(P) ) ) ⊕ b,  where M acts as Mᵢ on byte i.   (*)

The parameters are:

| Config | π | Mᵢ | D |
|---|---|---|---|
| A | id | I₈ | I |
| B | id | I₈ | D_c |
| C | id | Rᵢ N_{c,t} B | D_c |
| D | Arnold³ | Rᵢ N_{c,t} B | D_c |

*Proof.* Compose the stages of Lemma 1 in the order of `src/pipeline.py:encrypt_image`. Collect every translation (the X flip, K_x, and D_c(k1)) into b. This is valid because D_c is linear: D_c(x ⊕ K_x ⊕ k1) = D_c(x) ⊕ D_c(K_x ⊕ k1). ∎

**Invertibility.** D_c is invertible iff c ≠ 0 and c ⊕ (n mod 2) ≠ 0. On D_c(z), the XOR of all outputs is (c ⊕ (n mod 2))·⊕zⱼ, which gives the inverse used by `inverse_dense_gf256_diffusion`. Both conditions hold for c ∈ [2, 255].

**Corollary 1 (nonce reuse).** E(P₁) ⊕ E(P₂) = L(P₁ ⊕ P₂), where L = D ∘ M ∘ π is linear. For B, a single-pixel difference produces a ciphertext difference that is constant on n − 1 bytes. NPCR = 100% is therefore a consequence of a *linear* layer, not evidence of nonlinearity.

The finite checks in `research/structure.py` confirm (*) on random inputs. The theorem is the proof; the checks are corroboration.

## Theorem 2 (constant-query equivalent-transformation recovery)

Let N ≥ 2, so n ≥ 4. An adversary with a chosen-plaintext oracle for E_{K,ν} (one reused nonce) recovers a map that decrypts every ciphertext under (K, ν). The cost is 10 + ⌈log₂ n⌉ chosen plaintexts. It falls to 10 when π is public, as for Arnold scrambling with the iteration count in metadata. No key search is needed and no key-derived value is guessed.

*Algorithm and proof.*

1. **Offset.** Query the all-zero image and get b = E(0).
2. **Diffusion layer.** Query the image with only pixel 0 set to 1. Let j = π(0) and w = M_j·e₀, which is non-zero because M_j is invertible. Then E(e) ⊕ b equals:
   - w at position j and 0 elsewhere, if D = I; or
   - (c ⊕ 1)·w at position j and w elsewhere, if D = D_c.
   
   The two cases are distinguished by the support size (1 or n). Because n ≥ 4, the value w is the unique majority value, and c = (outlier · w⁻¹) ⊕ 1. This recovers the HKDF-derived secret scalar exactly; the test `test_recovered_scalar_equals_the_secret_hkdf_scalar` checks it.
3. **Per-pixel maps.** For k = 0…7, query the constant image 2^k. Constant images are fixed by *every* pixel permutation, so D⁻¹(E(2^k) ⊕ b) has byte Mᵢ e_k at every position i. This yields every column of every Mᵢ. Build the inverse tables Mᵢ⁻¹; non-invertibility signals a model mismatch.
4. **Permutation** (only if π is unknown). For t = 0…⌈log₂ n⌉−1, query the image whose pixel s holds bit t of s. Applying D⁻¹, then the Mᵢ⁻¹, gives at position i the bit t of π⁻¹(i). Together the queries give π⁻¹.
5. **Decryption.** For any C produced under (K, ν), P = π⁻¹( M⁻¹( D⁻¹(C ⊕ b) ) ).

Every step is exact, so the success probability is 1 whenever (*) holds. ∎

**Remarks.**

1. The Q-CRYPT "quantum-inspired" layer is exactly the family {Mᵢ}. The attack never needs to know which gate analogues were used, how many there were, or their key-controlled parameters. Any composition of X, CNOT, SWAP-like bit mixing, key-controlled bit rotations, and pixel permutations falls within (*).
2. The same algorithm recovers AES-256-GCM plaintexts under a reused nonce (D = I, Mᵢ = I), because CTR mode is a translation. It fails, correctly, on AES-256-GCM-SIV: the synthetic IV depends on the plaintext, so (*) does not hold. Q-CRYPT B–D are therefore *exactly as fragile as AES-GCM* under nonce reuse, and not more robust. AES-GCM's GHASH authentication also fails under nonce reuse (Joux's "forbidden attack"); Q-CRYPT's HMAC-SHA-256 tag does not have that weakness. This last point is cited, not tested here.
3. The attack does not transfer across nonces (`test_recovery_does_not_transfer_to_a_fresh_nonce`).

## Proposition 3 (what the quantum-inspired layers contribute under unique nonces)

Assume HKDF-SHA-256 outputs for distinct nonces are indistinguishable from independent uniform strings (the PRF assumption on HMAC-SHA-256).

- **Configuration C.** C = D_c( F(P) ⊕ K_x ⊕ k1 ), where K_x is a fresh HKDF output (domain `QCRYPT xor`) and F is a bijection determined by other, separated material. Under the assumption, K_x is uniform and independent of F, so F(P) ⊕ K_x is uniform for every P. Applying the bijection D_c(· ⊕ k1) keeps it uniform. C's single-message indistinguishability therefore follows from K_x alone: it holds *whether or not* F (the quantum-inspired layer) and D_c are present. Configuration A already has this property. The QI and dense layers neither add to nor subtract from it.
- **Configurations B and D.** The XOR mask K_x and the dense mask k1 are Logistic-map streams, not HKDF outputs. Each stream is a deterministic function of (x0, seed mod 1000) taken from 16 HKDF bytes. That gives at most ≈ 54.0 + 9.97 ≈ 64 bits of seed entropy per stream (`research/seedspace.py`), and the Logistic map has no pseudorandomness proof. B and D therefore *replace* a PRF-based mask with a non-cryptographic generator. No reduction comparable to C's is available. This is a theoretical gap, not a demonstrated attack.

**Consequence.** No configuration's confidentiality is attributable to the quantum-inspired operations. With unique nonces, the best-supported configurations (A and C) owe their confidentiality to HKDF. With reused nonces, B, C and D are recovered by Theorem 2.

## Scope and limitations

- These are statements about the frozen v5 algorithm, not about every "quantum image encryption" scheme. A scheme that contains a genuinely nonlinear operation, such as Toffoli/CCNOT on data bits, S-boxes, data-dependent permutations, or plaintext-dependent keys, is outside (*). Each such scheme needs its own analysis.
- Theorem 2 needs nonce reuse. The API generates random 16-byte nonces by default, but accepts caller nonces and does not detect reuse. Before the audit fixes, the web app's own NPCR diagnostic reused nonces internally.
- Proposition 3 is a standard hybrid argument stated informally. It is not a full IND-CPA proof of the deployed system.
