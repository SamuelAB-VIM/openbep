// VIM Flex pages have no crypto.subtle (they are not on https), and the building code engine stamps its report with a SHA-256.
(function () {
  function sha256(bytes) {
    const K = [], H = []; for (let n = 2, c = 0; c < 64; n++) { let p = true; for (let i = 2; i * i <= n; i++) if (n % i === 0) { p = false; break; } if (!p) continue; const f = (x) => ((x - Math.floor(x)) * 4294967296) | 0; if (c < 8) H.push(f(Math.sqrt(n))); K.push(f(Math.cbrt(n))); c++; }
    const len = bytes.length, m = new Uint8Array(((len + 72) >> 6) << 6), v = new DataView(m.buffer), w = new Int32Array(64), r = (x, n) => (x >>> n) | (x << (32 - n));
    m.set(bytes); m[len] = 128; v.setUint32(m.length - 8, Math.floor(len / 536870912)); v.setUint32(m.length - 4, (len * 8) >>> 0);
    for (let o = 0; o < m.length; o += 64) {
      for (let i = 0; i < 64; i++) w[i] = i < 16 ? v.getInt32(o + i * 4) : (w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0;
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) { const t = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, u = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0; h = g; g = f; f = e; e = (d + t) | 0; d = c; c = b; b = a; a = (t + u) | 0; }
      [a, b, c, d, e, f, g, h].forEach((x, i) => (H[i] = (H[i] + x) | 0));
    }
    const out = new DataView(new ArrayBuffer(32)); H.forEach((x, i) => out.setInt32(i * 4, x)); return out.buffer;
  }
  if (typeof module === "object" && module.exports) module.exports = sha256;
  else if (!crypto.subtle) Object.defineProperty(crypto, "subtle", { value: { digest: async (_, b) => sha256(new Uint8Array(b.buffer || b)) } });
})();
