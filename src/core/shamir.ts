// Shamir secret sharing over GF(256), byte by byte (AES polynomial 0x11b).
const EXP = new Uint8Array(510);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x ^= (x << 1) ^ (x & 0x80 ? 0x11b : 0); // multiply by the generator, 3
}
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const div = (a: number, b: number) => (a ? EXP[LOG[a] + 255 - LOG[b]] : 0);

/** Split into n shares, any k of which rebuild the secret. Share i has x = i + 1. */
export function split(secret: Uint8Array, n: number, k: number): Uint8Array[] {
  if (k < 2 || k > n || n > 255) throw new Error('Need 2 <= k <= n <= 255');
  const shares = Array.from({ length: n }, () => new Uint8Array(secret.length));
  const coef = new Uint8Array(k);
  for (let b = 0; b < secret.length; b++) {
    crypto.getRandomValues(coef);
    coef[0] = secret[b];
    for (let i = 0; i < n; i++) {
      let y = 0;
      for (let c = k - 1; c >= 0; c--) y = mul(y, i + 1) ^ coef[c];
      shares[i][b] = y;
    }
  }
  return shares;
}

/** Rebuild from a map of voice index (0-based) to share. */
export function combine(shares: Map<number, Uint8Array>): Uint8Array {
  const pts = [...shares].map(([v, s]) => [v + 1, s] as const);
  const out = new Uint8Array(pts[0][1].length);
  for (const [xi, yi] of pts) {
    let l = 1;
    for (const [xj] of pts) if (xj !== xi) l = mul(l, div(xj, xj ^ xi));
    for (let b = 0; b < out.length; b++) out[b] ^= mul(yi[b], l);
  }
  return out;
}
