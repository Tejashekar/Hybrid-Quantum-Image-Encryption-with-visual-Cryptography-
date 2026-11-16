# Paper 2 — Literature search and gap analysis (2026-11-16)

**Method.** Targeted web searches (general web, extended mode) on:
- quantum or quantum-inspired image encryption combined with cryptanalysis, chosen/known-plaintext, equivalent key, CNOT/XOR or linear attack, for 2021–2026;
- each candidate target scheme's title together with cryptanalysis/attack terms.

**Limitation.** This is **not** a systematic database search. Scopus, Web of Science and Google Scholar "cited-by" lists were not queried, and the full text of paywalled papers was not read. Before claiming novelty in a manuscript, run a Scholar cited-by check on each target paper listed in §3.

## 1. Established prior work (cite; do not claim)

| Work | Year | What it shows | Relation to this project |
|---|---|---|---|
| Li et al. and others: equivalent-key / XOR-equivalent CPA on chaotic image ciphers (e.g. arXiv:1503.06638, 1207.6536, 1610.02534, 1908.02553) | 2012–2019 | A few chosen images recover equivalent keys of plaintext-independent permutation/XOR ciphers | **The technique is known.** Theorem 2 is an instance of it. |
| Liu, Li & Hu, IEATD/IEACD, arXiv:2109.11718 | ≈2021 | KPA/CPA equivalent-key recovery; keystream reuse across stages | Same principle; classical chaotic scheme |
| Chen, Chen & Zhou, IEEE TMM 23, doi:10.1109/TMM.2020.3011315 | 2021 | Universal chosen-ciphertext attack on a family of permutation/modular schemes | Family-level result, but classical |
| Wen & Lin, "Cryptanalysis of an image encryption algorithm using quantum chaotic map and DNA coding", Expert Syst. Appl. 237 (2024) 121514 | 2023/24 | Differential + CPA (4 chosen images) breaks QCMDC-IEA | Closest prior work on a "quantum" image cipher, but a quantum-*chaos* + DNA design, attacked case by case |
| doi:10.1007/s11042-023-15003-x (MTAP) | 2023 | CPA on a quantum-chaotic-map + DNA cipher | Same comment |
| Li et al., "When an attacker meets a cipher-image in 2018", arXiv:1903.11764 | 2019 | Entropy/NPCR-style metrics fail to separate weak and strong designs | Supports E3/E4's methodological point |
| Wu, Noonan & Agaian, NPCR/UACI randomness tests | 2011 | Critical values | Used in E3/E5 (values reproduced) |
| RFC 8452, AES-GCM-SIV | 2019 | Nonce-misuse-resistant AEAD | Baseline in E1–E7 |

## 2. Gap supported by this search

I found **no** published result of any of the following kinds:
- (a) a characterisation of *gate-analogue* quantum image ciphers as a class (X/CNOT/SWAP/bit-rotation per pixel + pixel permutation + XOR keystream + GF(2^8)-linear diffusion) as GF(2)-affine;
- (b) a recovery attack generic over that class, whose query count does not depend on the gate set and does not require knowing the permutation;
- (c) cryptanalysis of the specific schemes in §3.

The prior quantum-related cryptanalyses found (Wen & Lin 2024; MTAP 2023) target quantum-*chaos* + DNA designs individually. This supports, but does not prove, the novelty of (a)–(c).

## 3. Published schemes checked against model (*)

| Scheme | Status | Evidence |
|---|---|---|
| **NEQRX / GAT+LM.** Liang, Tao & Zhou, QIP 15:2701 (2016), doi:10.1007/s11128-016-1304-1. Circuit realisation in Saini et al., arXiv:2204.07996v3 (2024), and IEEE TDSC 23(5) (2026), doi:10.1109/TDSC.2026.3707981 | **Inside (*); broken in normal use.** It has no nonce and a plaintext-independent keystream, so every encryption under a key is the "reused-nonce" oracle. | Reimplemented from arXiv v3 Algorithms 2–3 / Eq. 3. Reproduces the paper's worked example exactly ([255,0,200,100] → [213,37,237,78]). E9: 80/80 exact recoveries at N = 32–256 with 20–26 chosen images (`experiments/results/paper2-published-v1`). Extra weakness found: the keystream J ⊕ reverse(J) is a palindrome, so positions i and n−1−i share key bytes. No prior cryptanalysis found. **The TDSC journal version (which adds data hiding) was not checked and may differ.** |
| Gong et al., "Quantum image encryption algorithm based on quantum image XOR operations", IJTP 55:3234 (2016), doi:10.1007/s10773-016-2954-6 | **Likely inside (*)** from the abstract (XOR with a key image built from a semi-magic matrix) | Full equations not read; not implemented. No prior cryptanalysis found. |
| Zhou, Sun & Fan, "Quantum image Gray-code and bit-plane scrambling", QIP (2015), doi:10.1007/s11128-015-0964-6 | **Possibly inside (*).** The Gray code and bit-plane permutations are GF(2)-linear per pixel; the "or transform" is unverified | Full equations not read; not implemented. No prior cryptanalysis found. |

## 4. Recommended claims for the manuscript

- **Safe:**
  - "To our knowledge, no prior work characterises gate-analogue quantum image ciphers as GF(2)-affine as a class."
  - "We give a permutation-agnostic recovery requiring 10 + ⌈log₂ n⌉ chosen images."
  - "We show it breaks NEQRX/GAT+LM as specified in arXiv:2204.07996v3."
- **Not safe without more work:**
  - "First cryptanalysis of quantum image encryption." This is false; see Wen & Lin 2024.
  - Any claim about the TDSC 2026 version or the Gong/Zhou schemes until they are implemented from full text.
- **Ethics and courtesy.** Before submission, consider notifying the NEQRX authors of the finding.

## Sources

- https://arxiv.org/abs/2204.07996
- https://link.springer.com/article/10.1007/s11128-016-1304-1
- https://www.computer.org/csdl/journal/tq/2026/05/11585705/2hIwTBlesDu
- https://www.researchgate.net/publication/297663183_Quantum_Image_Encryption_Algorithm_Based_on_Quantum_Image_XOR_Operations
- https://portal.mardi4nfdi.de/wiki/Publication:501146
- https://www.sciencedirect.com/science/article/abs/pii/S095741742302016X
- https://www.researchgate.net/publication/378774980_Cryptanalysis_of_an_image_encryption_algorithm_using_quantum_chaotic_map_and_DNA_coding
- https://link.springer.com/article/10.1007/s11042-023-15003-x
- https://arxiv.org/pdf/2109.11718 · https://arxiv.org/pdf/1903.11987 · https://arxiv.org/pdf/1903.11764
- https://elmi.hbku.edu.qa/en/publications/neqrx-a-quantum-image-encryption-and-reversible-data-hiding-schem/
