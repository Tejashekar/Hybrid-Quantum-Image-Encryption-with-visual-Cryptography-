/*
 * Browser-side illustration of two Q-CRYPT stages, used by the landing-page
 * visuals: Arnold cat-map scrambling and a logistic-map keystream XOR, plus the
 * two ciphertext statistics the studio reports (entropy, adjacent correlation).
 * This is not the studio's cipher: the server pipeline also applies the
 * quantum-inspired operations and dense GF(256) diffusion, under an HKDF-derived key.
 */

/** A structured n×n grayscale test image: radial light, horizon bands and the Q-CRYPT mark. */
export function buildPlaintext(n: number): Uint8Array {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d")!;
  const bg = g.createRadialGradient(n * 0.35, n * 0.3, n * 0.04, n * 0.5, n * 0.5, n * 0.8);
  bg.addColorStop(0, "#d8d8d8");
  bg.addColorStop(1, "#1a1a1a");
  g.fillStyle = bg;
  g.fillRect(0, 0, n, n);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = `rgba(255,255,255,${0.05 + i * 0.02})`;
    g.fillRect(0, n * 0.74 + i * n * 0.04, n, Math.max(1, n * 0.02));
  }

  // The mark, in its 64-unit design space.
  const s = n / 64;
  g.strokeStyle = "#f4f4f4";
  g.lineCap = "round";
  g.lineWidth = 4.2 * s;
  g.beginPath();
  g.arc(32 * s, 32 * s, 21 * s, 0, Math.PI * 2);
  g.stroke();
  const cell = 5.4;
  const gap = 1.3;
  const origin = 32 - (4 * cell + 3 * gap) / 2;
  const scramble = [0.95, 0.35, 0.7, 0.5, 0.85, 0.3];
  let k = 0;
  for (let r = 0; r < 4; r++) {
    for (let col = 0; col < 4; col++) {
      const d = r + col;
      const level = d < 3 ? 0.35 + (d / 2) * 0.45 : d === 3 ? 1 : scramble[k++];
      const v = Math.round(50 + level * 205);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect((origin + col * (cell + gap)) * s, (origin + r * (cell + gap)) * s, cell * s, cell * s);
    }
  }
  g.beginPath();
  g.moveTo(47 * s, 47 * s);
  g.lineTo(58 * s, 58 * s);
  g.moveTo(53.2 * s, 53.2 * s);
  g.lineTo(56.6 * s, 49.8 * s);
  g.stroke();

  const rgba = g.getImageData(0, 0, n, n).data;
  const out = new Uint8Array(n * n);
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
  }
  return out;
}

/** dest[i] = index that pixel i lands on after `rounds` cat-map iterations (x, y) → (x + y, x + 2y) mod n. */
export function arnoldDestinations(n: number, rounds: number): Uint32Array {
  const dest = new Uint32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let a = x;
      let b = y;
      for (let r = 0; r < rounds; r++) {
        const na = (a + b) % n;
        const nb = (a + 2 * b) % n;
        a = na;
        b = nb;
      }
      dest[y * n + x] = b * n + a;
    }
  }
  return dest;
}

/** Bytes from the logistic map x ← r·x·(1 − x) in its chaotic regime (fixed demo seed). */
export function logisticStream(len: number, seed = 0.613947): Uint8Array {
  const out = new Uint8Array(len);
  let x = seed;
  const r = 3.99991;
  for (let i = 0; i < 200; i++) x = r * x * (1 - x);
  for (let i = 0; i < len; i++) {
    x = r * x * (1 - x);
    out[i] = Math.floor(x * 1e6) & 0xff;
  }
  return out;
}

/** Shannon entropy of the byte histogram, in bits per pixel (ideal ≈ 8). */
export function entropy(buf: Uint8Array): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < buf.length; i++) hist[buf[i]]++;
  let h = 0;
  for (let i = 0; i < 256; i++) {
    if (!hist[i]) continue;
    const p = hist[i] / buf.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/** Pearson correlation of horizontally adjacent pixel pairs (ideal ≈ 0 for ciphertext). */
export function horizontalCorrelation(buf: Uint8Array, n: number): number {
  let m = 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n - 1; x++) {
      const a = buf[y * n + x];
      const b = buf[y * n + x + 1];
      m++;
      sx += a;
      sy += b;
      sxx += a * a;
      syy += b * b;
      sxy += a * b;
    }
  }
  const cov = sxy / m - (sx / m) * (sy / m);
  const vx = sxx / m - (sx / m) ** 2;
  const vy = syy / m - (sy / m) ** 2;
  return vx > 0 && vy > 0 ? cov / Math.sqrt(vx * vy) : 0;
}

/** Full illustrative encryption: permute by Arnold, then XOR with the keystream. */
export function demoEncrypt(plain: Uint8Array, dest: Uint32Array, ks: Uint8Array): Uint8Array {
  const out = new Uint8Array(plain.length);
  for (let i = 0; i < plain.length; i++) out[dest[i]] = plain[i] ^ ks[dest[i]];
  return out;
}
