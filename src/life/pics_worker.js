// Unpacks the pictures of the people in a thread of its own and packs them for the graphics card (BC1: half a byte per pixel, hair with holes), one person after the other. Without BC1 plain pixels.
const send = (m, t) => self.postMessage(m, t);
self.onmessage = async e => {
  const { url, size, bc, pick, cut } = e.data; try {
    const b = await (await fetch(url)).arrayBuffer(), n = new Uint32Array(b, 0, 1)[0], L = new Uint32Array(b, 4, n), at = []; let o = 4 + n * 4; for (const l of L) { at.push(o); o += l; } if (o !== b.byteLength) throw new Error('length');
    const list = pick ?? at.map((_, i) => i), c = new OffscreenCanvas(size, size), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
    for (let k = 0; k < list.length; k++) { const i = list[k], im = await createImageBitmap(new Blob([new Uint8Array(b, at[i], L[i])], { type: 'image/webp' }), { colorSpaceConversion: 'none' }); g.clearRect(0, 0, size, size); g.drawImage(im, 0, 0, size, size); im.close(); let a = g.getImageData(0, 0, size, size).data, s = size; const m = []; for (;;) { m.push(bc ? pack(a, s, cut) : new Uint8Array(a)); if (s === 1) break; a = half(a, s); s >>= 1; } send({ k, m, last: k === list.length - 1 }, m.map(x => x.buffer)); }
  } catch (x) { send({ error: String(x?.message ?? x) }); }
};
/** half the size; what is a hole does not darken the hair around it */
function half(a, s) { const h = s >> 1, o = new Uint8ClampedArray(h * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { let r = 0, g = 0, b = 0, w = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const p = ((y * 2 + j) * s + x * 2 + i) * 4, f = a[p + 3]; r += a[p] * f; g += a[p + 1] * f; b += a[p + 2] * f; w += f; } const q = (y * h + x) * 4; if (w) { o[q] = r / w; o[q + 1] = g / w; o[q + 2] = b / w; } o[q + 3] = w === 1020 ? 255 : Math.min(255, w / 4 * 1.12); } return o; }
function pack(a, s, cut) {
  const n = Math.max(1, s >> 2), out = new Uint8Array(n * n * 8), v = new DataView(out.buffer), P = new Float32Array(48), hole = new Uint8Array(16);
  for (let by = 0; by < n; by++) for (let bx = 0; bx < n; bx++) {
    let mr = 0, mg = 0, mb = 0, full = 0; for (let j = 0; j < 16; j++) { const x = Math.min(s - 1, bx * 4 + (j & 3)), y = Math.min(s - 1, by * 4 + (j >> 2)), p = (y * s + x) * 4; P[j * 3] = a[p]; P[j * 3 + 1] = a[p + 1]; P[j * 3 + 2] = a[p + 2]; if (hole[j] = cut && a[p + 3] < 128 ? 1 : 0) continue; full++; mr += a[p]; mg += a[p + 1]; mb += a[p + 2]; }
    const q = (by * n + bx) * 8; if (!full) { v.setUint32(q, 0xffff0000 | 0, true); v.setUint32(q + 4, 0xffffffff, true); continue; } mr /= full; mg /= full; mb /= full; let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0; for (let j = 0; j < 16; j++) { if (hole[j]) continue; const r = P[j * 3] - mr, g = P[j * 3 + 1] - mg, b = P[j * 3 + 2] - mb; rr += r * r; rg += r * g; rb += r * b; gg += g * g; gb += g * b; bb += b * b; }
    let x = 0.6, y = 0.65, z = 0.45; for (let i = 0; i < 4; i++) { const X = rr * x + rg * y + rb * z, Y = rg * x + gg * y + gb * z, Z = rb * x + gb * y + bb * z, l = Math.hypot(X, Y, Z); if (l < 1e-6) break; x = X / l; y = Y / l; z = Z / l; }
    let lo = 1e9, hi = -1e9; for (let j = 0; j < 16; j++) { if (hole[j]) continue; const t = (P[j * 3] - mr) * x + (P[j * 3 + 1] - mg) * y + (P[j * 3 + 2] - mb) * z; if (t < lo) lo = t; if (t > hi) hi = t; } const d = (hi - lo) / 24; lo += d; hi -= d;
    const c5 = t => { const f = (w, m, k) => Math.max(0, Math.min(m, Math.round((w + t * k) * m / 255))); return f(mr, 31, x) << 11 | f(mg, 63, y) << 5 | f(mb, 31, z); }; let c0 = c5(hi), c1 = c5(lo); const three = full < 16; if (three ? c0 > c1 : c0 < c1) { const t = c0; c0 = c1; c1 = t; }
    const e = (c, k) => k === 0 ? (c >> 11) * 255 / 31 : k === 1 ? (c >> 5 & 63) * 255 / 63 : (c & 31) * 255 / 31, r0 = e(c0, 0), g0 = e(c0, 1), b0 = e(c0, 2), dr = e(c1, 0) - r0, dg = e(c1, 1) - g0, db = e(c1, 2) - b0, ll = dr * dr + dg * dg + db * db; let bits = 0; const steps = three || c0 === c1 ? 2 : 3;
    for (let j = 15; j >= 0; j--) { let i = 0; if (hole[j]) i = 3; else if (ll) { const t = Math.max(0, Math.min(steps, Math.round(((P[j * 3] - r0) * dr + (P[j * 3 + 1] - g0) * dg + (P[j * 3 + 2] - b0) * db) / ll * steps))); i = t === 0 ? 0 : t === steps ? 1 : steps === 2 ? 2 : t + 1; } bits = bits << 2 | i; } v.setUint16(q, c0, true); v.setUint16(q + 2, c1, true); v.setUint32(q + 4, bits >>> 0, true);
  } return out;
}
