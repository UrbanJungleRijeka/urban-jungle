// Shared landmark materials. Vertex colour = sqrt(linear albedo) in rgb, floodlight amount (or window seed for glass) in alpha.
import * as THREE from 'three';
import { reliefAtlas, RREG } from './relief.js';
import { free, sendOnce, wipe } from '../../core/free.js';
import { ROOMS } from './rooms.js';
import { drain } from './tile.js';
import { SHOP_GLSL, shopUniforms } from '../buildings/shops.js';
import { PLASTER, GLAZING } from '../buildings/finish.js';

const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
function finish(c, srgb, aniso) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
/** pause of a sliced run: the canvases draw what they have collected first, or all of it would come in one block later */
function* rest(...g) { for (const q of g) q.getImageData(0, 0, 1, 1); yield; }
function* normalFrom(c, k, aniso) { // height in red channel -> tangent normal map
  const W = c.width, H = c.height, s = c.getContext('2d').getImageData(0, 0, W, H).data; wipe(c); /* phones: nobody reads the heights again, 5 MB in all */ yield; const [o, g] = cv(W, H), im = g.createImageData(W, H), d = im.data; yield;
  const q = new Float32Array(W * H), part = (a, e) => { for (let i = a; i < e; i++) q[i] = s[i * 4] / 255 * k; }; for (let i = 0; i < q.length; i += 131072) { part(i, Math.min(q.length, i + 131072)); yield; } free(s);
  const rows = (a, e) => { for (let y = a; y < e; y++) { const r = y * W, u = ((y + H - 1) % H) * W, v = ((y + 1) % H) * W; for (let x = 0; x < W; x++) { const dx = q[r + (x + W - 1) % W] - q[r + (x + 1) % W], dy = q[v + x] - q[u + x], l = 127.5 / Math.sqrt(dx * dx + dy * dy + 1), i = (r + x) * 4; d[i] = dx * l + 127.5; d[i + 1] = dy * l + 127.5; d[i + 2] = l + 127.5; d[i + 3] = 255; } } };
  for (let y = 0; y < H; y += 48) { rows(y, Math.min(H, y + 48)); yield; } g.putImageData(im, 0, 0); free(q, d); yield; return finish(o, false, aniso);
}
const lin = v => { v /= 255; return v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
function* meanOf(c) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, m = [0, 0, 0], N = 52 * 8192; yield; let n = 0; const part = (a, e) => { for (let i = a; i < e; i += 52, n++) for (let k = 0; k < 3; k++) m[k] += lin(d[i + k]); }; for (let a = 0; a < d.length; a += N) { part(a, Math.min(d.length, a + N)); yield; } free(d); return m.map(v => v / n); }
/** dressed limestone, 4 x 4 m tile: courses of varying height, every block with its own tone, tilt and tooling, bevelled joints */
function* ashlar(aniso) {
  const S = 1024, [c, g] = cv(S, S), [hc, hg] = cv(S, S); g.fillStyle = '#8b867b'; g.fillRect(0, 0, S, S); hg.fillStyle = '#4c4c4c'; hg.fillRect(0, 0, S, S);
  const rows = [0, 98, 206, 296, 410, 506, 612, 724, 822, 930, S];
  for (let r = 0; r < rows.length - 1; r++) { const y = rows[r], h = rows[r + 1] - y, xs = []; let x = rnd() * 90; while (x < S - 70) { xs.push(Math.round(x)); x += 120 + rnd() * 160; }
    for (let i = 0; i < xs.length; i++) { const a = xs[i], w = (i + 1 < xs.length ? xs[i + 1] : xs[0] + S) - a, t = rnd(), v = 168 + t * 28, warm = (rnd() - 0.45) * 12, tilt = (rnd() - 0.5) * 20, e = 168 + rnd() * 34;
      for (const o of a + w > S ? [0, -S] : [0]) { const X = a + o + 1.6, W = w - 3.2, Y = y + 1.6, H = h - 3.2; g.fillStyle = `rgb(${v + warm * 0.5 | 0},${v | 0},${v - warm | 0})`; g.fillRect(X, Y, W, H);
        for (let k = 0; k < 4; k++) { hg.fillStyle = `rgb(${70 + k * 28},${70 + k * 28},${70 + k * 28})`; hg.fillRect(X + k * 1.3, Y + k * 1.3, W - k * 2.6, H - k * 2.6); } const q = hg.createLinearGradient(X, Y, X + W, Y + H * (rnd() < 0.5 ? 1 : -1)); q.addColorStop(0, `rgb(${e - tilt | 0},${e - tilt | 0},${e - tilt | 0})`); q.addColorStop(1, `rgb(${e + tilt | 0},${e + tilt | 0},${e + tilt | 0})`); hg.fillStyle = q; hg.fillRect(X + 5, Y + 5, W - 10, H - 10); } } yield* rest(g, hg); }
  for (let i = 0; i < 16000; i++) { if (i % 800 === 799) yield* rest(g, hg); const a = rnd() * 0.12, x = rnd() * S, y = rnd() * S, s = 1 + rnd() * 3; g.fillStyle = rnd() < 0.55 ? `rgba(58,54,46,${a})` : `rgba(255,253,244,${a})`; g.fillRect(x, y, s, s * (0.5 + rnd())); hg.fillStyle = `rgba(${rnd() < 0.6 ? '20,20,20' : '255,255,255'},${0.05 + rnd() * 0.12})`; hg.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 2 + rnd() * 7); }
  for (let i = 0; i < 90; i++) { if (i % 10 === 9) yield* rest(g); const x = rnd() * S, y = rnd() * S, r = 14 + rnd() * 60, q = g.createRadialGradient(x, y, 0, x, y, r), k = rnd() < 0.3 ? '120,84,44' : '62,60,54'; q.addColorStop(0, `rgba(${k},${0.05 + rnd() * 0.10})`); q.addColorStop(1, `rgba(${k},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
  yield* rest(g, hg); return { mean: yield* meanOf(c), map: finish(c, true, aniso), normalMap: yield* normalFrom(hc, 2.2, aniso) };
}
/** hard-fired facing brick, 1.28 x 1.28 m tile: 64 mm courses, 256 mm bricks, pale recessed mortar, quiet tone from brick to brick */
function* facing(aniso) {
  const S = 512, R = 20, N = 5, h = S / R, w = S / N, [c, g] = cv(S, S), [hc, hg] = cv(S, S); g.fillStyle = '#a89d8e'; g.fillRect(0, 0, S, S); hg.fillStyle = '#404040'; hg.fillRect(0, 0, S, S);
  for (let r = 0; r < R; r++) for (let i = 0; i < N; i++) { if (!i && r % 5 === 4) yield* rest(g, hg); const x = (i + (r & 1) / 2 + (rnd() - 0.5) * 0.05) * w, y = r * h, t = rnd(), v = (t < 0.05 ? 146 : 162) + rnd() * 20, k = (rnd() - 0.5) * 12, e = 180 + rnd() * 50 | 0;
    for (const o of x + w > S ? [0, -S] : [0]) { g.fillStyle = `rgb(${v + k | 0},${v | 0},${v - k | 0})`; g.fillRect(x + o + 1.6, y + 1.9, w - 3.2, h - 3.8); hg.fillStyle = '#8c8c8c'; hg.fillRect(x + o + 1.3, y + 1.6, w - 2.6, h - 3.2); hg.fillStyle = `rgb(${e},${e},${e})`; hg.fillRect(x + o + 2.6, y + 2.9, w - 5.2, h - 5.8); } }
  for (let i = 0; i < 9000; i++) { if (i % 900 === 899) yield* rest(g, hg); const x = rnd() * S, y = rnd() * S; g.fillStyle = `rgba(${rnd() < 0.5 ? '40,34,28' : '255,250,240'},${rnd() * 0.12})`; g.fillRect(x, y, 1 + rnd() * 2, 1); hg.fillStyle = `rgba(20,20,20,${rnd() * 0.16})`; hg.fillRect(x, y, 1 + rnd() * 2, 1); }
  yield* rest(g, hg); return { mean: yield* meanOf(c), map: finish(c, true, aniso), normalMap: yield* normalFrom(hc, 1.5, aniso) };
}
/** tileable noise, 256: r clouds, g rain streaks (fine across, long down), b fine grain, a patches */
function* noiseTex(aniso) {
  const S = 256, out = new Uint8Array(S * S * 4), lat = Array.from({ length: 4096 }, rnd), F = new Float32Array(S * S);
  const octave = (c, o, amp, nx, ny, a0, a1) => { for (let y = a0; y < a1; y++) { const v = y / S * ny, j = v | 0, t = v - j, ty = t * t * (3 - 2 * t), j0 = (j * 131 + o * 977 + c * 379) & 4095, j1 = (((j + 1) % ny) * 131 + o * 977 + c * 379) & 4095; for (let x = 0; x < S; x++) { const u = x / S * nx, i = u | 0, q = u - i, tx = q * q * (3 - 2 * q), i1 = (i + 1) % nx, a = lat[(j0 + i * 17) & 4095], b = lat[(j0 + i1 * 17) & 4095], d = lat[(j1 + i * 17) & 4095], e = lat[(j1 + i1 * 17) & 4095]; F[y * S + x] += amp * ((a + (b - a) * tx) * (1 - ty) + (d + (e - d) * tx) * ty); } } };
  const chan = function* (c, fx, fy, oct, gain = 0.5) {
    F.fill(0); let amp = 1; for (let o = 0; o < oct; o++, amp *= gain) for (let y = 0; y < S; y += 128) { octave(c, o, amp, fx << o, fy << o, y, y + 128); yield; }
    let lo = 1e9, hi = -1e9; for (const v of F) { if (v < lo) lo = v; if (v > hi) hi = v; } for (let i = 0; i < F.length; i++) out[i * 4 + c] = Math.round((F[i] - lo) / (hi - lo) * 255); yield;
  };
  yield* chan(0, 4, 4, 5, 0.55); yield* chan(1, 30, 3, 3, 0.6); yield* chan(2, 40, 40, 2, 0.6); yield* chan(3, 5, 6, 4, 0.5);
  const t = new THREE.DataTexture(out, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
/** leaded glazing, 1 x 1 m tile: grey-blue panes in lead cames, every pane tilted a little so it catches the sky differently */
function lead(aniso) {
  const S = 256, n = 6, q = S / n, [c, g] = cv(S, S), [o, h] = cv(S, S); g.fillStyle = '#262a2c'; g.fillRect(0, 0, S, S); h.fillStyle = '#8080ff'; h.fillRect(0, 0, S, S);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = 84 + rnd() * 16 | 0; g.fillStyle = `rgb(${v},${v + 5},${v + 9})`; g.fillRect(i * q + 2.5, j * q + 2.5, q - 5, q - 5); h.fillStyle = `rgb(${128 + (rnd() - 0.5) * 10 | 0},${128 + (rnd() - 0.5) * 10 | 0},252)`; h.fillRect(i * q + 2.5, j * q + 2.5, q - 5, q - 5); }
  return { map: finish(c, true, aniso), normalMap: finish(o, false, aniso) };
}
/** patinated copper: diagonal scale tiles, 2 x 2 m */
function* copper(aniso) {
  const S = 256, [c, g] = cv(S, S), [hc, hg] = cv(S, S); g.fillStyle = '#b4b4b4'; g.fillRect(0, 0, S, S); hg.fillStyle = '#808080'; hg.fillRect(0, 0, S, S);
  const n = 8, q = S / n;
  for (let j = -1; j <= n * 2; j++) for (let i = -1; i <= n; i++) {
    const x = (i + (j & 1) / 2) * q, y = j * q / 2, v = 160 + ((i + n) % n * 37 + (j + n * 2) % (n * 2) * 53) % 50; g.fillStyle = `rgb(${v},${v},${v})`; hg.fillStyle = '#c8c8c8';
    for (const k of [g, hg]) { k.beginPath(); k.moveTo(x + q / 2, y + q / 2 - 1.2); k.lineTo(x + q - 1.2, y); k.lineTo(x + q / 2, y - q / 2 + 1.2); k.lineTo(x + 1.2, y); k.fill(); }
  }
  yield* rest(g, hg); return { map: finish(c, true, aniso), normalMap: yield* normalFrom(hc, 1.1, aniso) };
}

export const REG = {}; // name -> [u0,v0,u1,v1] in the sign atlas
const atlas = aniso => drain(atlasSteps(aniso));
function* atlasSteps(aniso) {
  const W = 2048, H = 2048, [c, g] = cv(W, H); g.clearRect(0, 0, W, H);
  const reg = (n, x, y, w, h) => { REG[n] = [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H]; };
  const clock = (n, x, y, s, roman, hh, mm) => {
    reg(n, x, y, s, s); g.save(); g.translate(x + s / 2, y + s / 2); g.scale(s / 256, s / 256);
    const disc = (r, f) => { g.fillStyle = f; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); };
    disc(128, '#17181a'); disc(114, '#f4f2ea'); if (roman) { disc(52, '#17181a'); disc(48, '#f4f2ea'); }
    g.fillStyle = '#121315'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = roman ? '700 34px Georgia, serif' : '700 34px Arial, sans-serif';
    const R = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.save(); if (roman) { g.rotate(a); g.translate(0, -82); g.scale(0.8, 1.35); g.fillText(R[i], 0, 0); } else { g.translate(Math.sin(a) * 90, -Math.cos(a) * 90); g.fillText(String(i || 12), 0, 2); } g.restore(); }
    for (let i = 0; i < 60; i++) { g.save(); g.rotate(i * Math.PI / 30); g.fillRect(-1, -113, 2, i % 5 ? 4 : 8); g.restore(); }
    const hand = (a, l, w) => { g.save(); g.rotate(a); g.beginPath(); g.moveTo(-w, 18); g.lineTo(-w * 1.3, -l * 0.6); g.lineTo(0, -l); g.lineTo(w * 1.3, -l * 0.6); g.lineTo(w, 18); g.fill(); g.restore(); };
    hand((hh % 12 + mm / 60) * Math.PI / 6, 62, 6); hand(mm * Math.PI / 30, 96, 4); disc(9, '#121315'); g.restore();
  };
  clock('clockRoman', 0, 0, 256, true, 10, 9); clock('clockArab', 256, 0, 256, false, 10, 9); yield* rest(g);
  { // rose window
    reg('rose', 512, 0, 256, 256); g.save(); g.translate(640, 128); g.fillStyle = '#d9d4c6'; g.beginPath(); g.arc(0, 0, 127, 0, 7); g.fill(); g.fillStyle = '#23282e'; g.beginPath(); g.arc(0, 0, 98, 0, 7); g.fill();
    g.fillStyle = '#ddd8ca'; for (let i = 0; i < 12; i++) { g.save(); g.rotate(i * Math.PI / 6); g.fillRect(-5, -100, 10, 100); g.beginPath(); g.arc(0, -98, 25, 0, 7); g.arc(0, -98, 17, 0, 7, true); g.fill('evenodd'); g.restore(); } g.beginPath(); g.arc(0, 0, 24, 0, 7); g.fill(); g.fillStyle = '#23282e'; g.beginPath(); g.arc(0, 0, 13, 0, 7); g.fill(); g.restore();
  }
  yield* rest(g);
  { // terracotta relief panel
    reg('relief', 768, 0, 128, 256); g.save(); g.translate(768, 0); g.fillStyle = '#b4764a'; g.fillRect(0, 0, 128, 256); g.lineWidth = 7; g.lineCap = 'round';
    for (const [col, off] of [['#75452a', 3], ['#c98d5e', 0], ['#dfb387', -2]]) { g.strokeStyle = col; g.lineWidth = off === -2 ? 2.5 : 7; for (const m of [-1, 1]) for (let k = 0; k < 5; k++) { const y = 244 - k * 46 + off; g.beginPath(); g.moveTo(64 + off, y); g.bezierCurveTo(64 + m * 60, y - 4, 64 + m * 58, y - 46, 64 + m * 30, y - 38); g.bezierCurveTo(64 + m * 12, y - 32, 64 + m * 26, y - 14, 64 + m * 36, y - 24); g.stroke(); } g.beginPath(); g.moveTo(64 + off, 250); g.lineTo(64 + off, 26); g.stroke(); for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(64 + off, 40 + k * 46 + off, 9, 0, 7); g.stroke(); } g.fillStyle = col; const z = off === -2 ? 0.5 : 1; for (let k = 0; k < 5; k++) for (const m of [-1, 1]) for (const [dx, dy, r, a] of [[14, -8, 11, 0.9], [30, -2, 12, 1.5], [46, -16, 11, 0.4], [44, -34, 9, -0.4], [20, -26, 9, 1.2]]) { g.beginPath(); g.ellipse(64 + m * dx + off, 244 - k * 46 + dy + off, r * z, 4.5 * z, m * a, 0, 7); g.fill(); } }
    g.restore();
  }
  yield* rest(g);
  { // sculpture relief for pediments (pale stone) and mosaic lunette
    reg('frieze', 896, 0, 512, 128); g.save(); g.translate(896, 0); g.fillStyle = '#a89c80'; g.fillRect(0, 0, 512, 128);
    for (const [col, o] of [['#5d543f', 4], ['#d8cfb8', 0], ['#f0e9d8', -3]]) { g.fillStyle = col; for (let i = 0; i < 19; i++) { const x = 20 + i * 26 + o, h = 60 + 34 * Math.sin(i * 2.3); g.beginPath(); g.ellipse(x, 128 - h * 0.4 + o, o < 0 ? 5 : 10, h * 0.45, Math.sin(i * 1.7) * 0.35, 0, 7); g.fill(); g.beginPath(); g.arc(x + Math.sin(i) * 6, 128 - h * 0.95 + o, o < 0 ? 4 : 8, 0, 7); g.fill(); } }
    g.restore();
    reg('mosaic', 896, 128, 128, 128); const m = g.createImageData(128, 128); for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const i = (y * 128 + x) * 4, u = (x + 0.5) % 32 - 16, v = (y + 0.5) % 32 - 16, r = Math.hypot(u, v), a = Math.atan2(v, u), st = 11 + 3 * Math.cos(a * 8), ln = Math.min(Math.abs(r - st), Math.abs(Math.abs(u) + Math.abs(v) - 16), Math.abs(r - 4.5)), ed = Math.min(x, y, 127 - x, 127 - y), p = ed < 3 ? [205, 200, 188] : ln < 1.1 ? [206, 200, 184] : r < 4 ? [70, 98, 112] : r < st ? [184, 136, 58] : Math.abs(u) + Math.abs(v) > 20 ? [120, 58, 40] : [138, 72, 48], q = 0.86 + rnd() * 0.2; /* interlaced stars in gold and brick red, pale outlines */ m.data.set([p[0] * q, p[1] * q, p[2] * q, 255], i); } g.putImageData(m, 896, 128);
    reg('scagliola', 1024, 128, 128, 128); g.fillStyle = '#d8b983'; g.fillRect(1024, 128, 128, 128); g.strokeStyle = '#a5643a'; g.lineWidth = 5; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.arc(1040 + i * 32, 144 + j * 32, 11, 0, 7); g.stroke(); }
  }
  yield* rest(g);
  { // stucco festoons in neutral stone, tinted by the vertex colour
    const X = 1160, Y0 = 130, w = 512, h = 120; reg('garland', X, Y0, w, h); reg('garland1', X + 64, Y0, 256, h); g.save(); g.beginPath(); g.rect(X, Y0, w, h); g.clip(); g.translate(X, Y0); g.fillStyle = '#b3aa9a'; g.fillRect(0, 0, w, h); g.fillStyle = '#d9d1c2'; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);
    for (const [col, o, k] of [['#6a6255', 4, 1], ['#ded6c8', 0, 1], ['#fbf5ea', -2.5, 0.5]]) { g.fillStyle = col; const e = (x, y, a, b, r) => { g.beginPath(); g.ellipse(x + o, y + o, a * k, b * k, r, 0, 7); g.fill(); };
      for (let i = 0; i < 5; i++) { const x0 = i * 128; for (let j = 1; j < 12; j++) { const t = j / 12, q = Math.sin(Math.PI * t), x = x0 + 128 * t, y = 24 + 50 * q; e(x, y, 8 + 5 * q, 8 + 5 * q, 0); e(x - 5, y + 9 + 4 * q, 4 + 4 * q, 10, (t - 0.5) * 2.2 + 0.5); e(x + 5, y - 10 - 3 * q, 4, 7 + 3 * q, (t - 0.5) * 2.2 - 0.5); }
        e(x0, 22, 13, 13, 0); for (const m of [-1, 1]) { e(x0 + m * 7, 52, 4.5, 20, m * -0.25); e(x0 + m * 10, 84, 4, 14, m * -0.35); } e(x0, 70, 4, 22, 0); } }
    g.restore();
  }
  yield* rest(g);
  { // gothic corbel table: quatrefoil roundels over cusped brick arches
    const X = 1536, w = 512, h = 128; reg('corbel', X + 1, 1, w - 2, h - 2); g.save(); g.beginPath(); g.rect(X, 0, w, h); g.clip(); g.translate(X, 0); g.fillStyle = '#d8d1c2'; g.fillRect(0, 0, w, h); g.fillStyle = '#b9b09e'; g.fillRect(0, 58, w, 3); g.fillRect(0, 0, w, 3);
    for (let i = 0; i < 8; i++) { const x = 32 + i * 64; g.fillStyle = '#a79d8a'; g.beginPath(); g.arc(x, 31, 23, 0, 7); g.fill(); g.fillStyle = '#e6e0d2'; g.beginPath(); g.arc(x, 30, 20, 0, 7); g.fill(); g.fillStyle = '#b9674f'; for (const [a, c2] of [[0, -8], [0, 8], [-8, 0], [8, 0]]) { g.beginPath(); g.arc(x + a, 30 + c2, 8, 0, 7); g.fill(); } g.fillStyle = '#7f4330'; g.beginPath(); g.moveTo(x - 20, 128); g.lineTo(x - 20, 100); g.quadraticCurveTo(x - 19, 80, x, 66); g.quadraticCurveTo(x + 19, 80, x + 20, 100); g.lineTo(x + 20, 128); g.fill(); g.fillStyle = '#d8d1c2'; for (const m of [-1, 1]) { g.beginPath(); g.arc(x + m * 21, 97, 7, 0, 7); g.fill(); } } g.restore(); }
  yield* rest(g);
  { // blind gothic arcade with rose panels
    const X = 1684, V = 132, w = 352, h = 120; reg('gothic', X, V, w, h); g.save(); g.beginPath(); g.rect(X, V, w, h); g.clip(); g.translate(X, V); g.fillStyle = '#cdc5b5'; g.fillRect(0, 0, w, h); for (let i = 0; i < 6; i++) { const x = 29.3 + i * 58.7; g.fillStyle = '#8c4a36'; g.beginPath(); g.moveTo(x - 29, 0); g.lineTo(x + 29, 0); g.lineTo(x + 29, 30); g.lineTo(x, 4); g.lineTo(x - 29, 30); g.fill(); g.fillStyle = '#8f8674'; g.beginPath(); g.moveTo(x - 19, 116); g.lineTo(x - 19, 56); g.quadraticCurveTo(x - 17, 36, x, 24); g.quadraticCurveTo(x + 17, 36, x + 19, 56); g.lineTo(x + 19, 116); g.fill(); g.fillStyle = '#c58d78'; g.beginPath(); g.moveTo(x - 14, 116); g.lineTo(x - 14, 58); g.quadraticCurveTo(x - 12, 42, x, 34); g.quadraticCurveTo(x + 12, 42, x + 14, 58); g.lineTo(x + 14, 116); g.fill(); g.fillStyle = '#e2dccf'; g.fillRect(x + 26, 30, 7, 90); } g.restore(); }
  yield* rest(g);
  { // mosaic of angels, abstract
    const X = 1430, V = 264, w = 600, h = 72; reg('angels', X, V, w, h); for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) { if (!x && y % 18 === 15) yield* rest(g); const a = Math.abs(((x + 30) % 60) - 30), d = Math.hypot(a, y - 26), p = d < 9 ? [206, 160, 128] : d < 14 ? [196, 150, 60] : a < 6 + y * 0.22 && y > 30 ? [[150, 92, 98], [92, 116, 138], [172, 156, 130]][Math.floor((x + 30) / 60) % 3] : [104, 128, 128], q = 0.72 + rnd() * 0.5; g.fillStyle = `rgb(${p.map(v => Math.min(255, v * q | 0)).join(',')})`; g.fillRect(X + x, V + y, 3, 3); } }
  yield* rest(g); let nt = 0; const text = function* (n, s, x, y, w, h, font, col, bg) { reg(n, x, y, w, h); if (bg) { g.fillStyle = bg; g.fillRect(x, y, w, h); } g.fillStyle = col; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x + w / 2, y + h / 2 + 3, w - 8); if (++nt % 5) yield; else yield* rest(g); };
  yield* text('hnk', 'HRVATSKO NARODNO KAZALIŠTE IVANA pl. ZAJCA', 0, 264, 1400, 70, '600 50px Georgia, serif', '#8a6a24');
  yield* text('jadran', 'PALAČA JADRAN', 0, 340, 1024, 130, '700 112px Georgia, serif', '#2d5fae');
  yield* text('opera', 'OPERA', 1024, 340, 400, 130, 'italic 700 118px "Trebuchet MS", sans-serif', '#1d8a80');
  yield* text('dan', 'IIXX', 1408, 0, 128, 128, '700 50px Georgia, serif', '#17181a', '#efece2'); g.fillStyle = '#efece2'; g.fillRect(1408, 0, 128, 128); g.fillStyle = '#17181a'; g.font = '700 58px Georgia, serif'; g.fillText('X', 1472, 36); g.font = '700 58px Arial, sans-serif'; g.fillText('10', 1472, 94);
  yield* text('ribarnica', 'RIBARNICA', 0, 480, 700, 100, '700 84px Georgia, serif', '#4a5a52');
  yield* text('trznica', 'GRADSKA TRŽNICA', 0, 590, 900, 90, '700 76px Georgia, serif', '#5a4022');
  yield* text('exportdrvo', 'exportdrvo', 0, 690, 900, 120, '700 110px Arial, sans-serif', '#2d5f9e');
  yield* text('kolodvor', 'RIJEKA', 920, 690, 400, 120, '700 104px Arial, sans-serif', '#1c2a44');
  yield* text('botel', 'BOTEL MARINA', 920, 590, 560, 90, '700 74px Arial, sans-serif', '#f4f4f0');
  yield* text('bonavia', 'HOTEL BONAVIA', 720, 480, 620, 100, '600 74px Georgia, serif', '#e8d9a8');
  yield* text('kontinental', 'HOTEL KONTINENTAL', 0, 820, 860, 90, '700 74px Georgia, serif', '#e9e2cf');
  yield* text('luka', 'LUKA RIJEKA', 880, 820, 520, 90, '700 74px Arial, sans-serif', '#22406a');
  yield* text('transadria', 'TRANSADRIA', 0, 920, 560, 90, '700 80px Georgia, serif', '#d9c98a');
  yield* text('filo', 'FILODRAMMATICA', 580, 920, 700, 90, '600 72px Georgia, serif', '#5b4a2a');
  yield* text('ivex', 'IVEX', 1730, 924, 300, 84, '700 80px Arial, sans-serif', '#ece8dc');
  yield* text('spas', '9 · V · 1945', 1300, 920, 420, 90, '700 72px Georgia, serif', '#3a3a38');
  // shop fascias (invented traders), Radio Rijeka, Bonavia, Fenice
  for (const [i, [t, w, f, col]] of [['PEKARNICA', '700', 'Georgia, serif', '#f3e6c8'], ['Optika Vid', '600', 'Arial, sans-serif', '#f4f4f2'], ['LJEKARNA', '700', 'Arial, sans-serif', '#d9f2df'], ['Knjižara Val', 'italic 600', 'Georgia, serif', '#f0dfb4'], ['Zlatarna Morčić', '600', 'Georgia, serif', '#e9cd84'], ['CVJEĆARNICA', '600', 'Georgia, serif', '#e4f0d6'], ['moda KORZO', '700', '"Trebuchet MS", sans-serif', '#f6f6f4'], ['Kavana Toranj', 'italic 700', 'Georgia, serif', '#f2dcae'], ['Slastičarnica Bura', '600', 'Georgia, serif', '#f7d9dc'], ['Banka Kvarner', '700', 'Arial, sans-serif', '#eef3f8'], ['OBUĆA', '700', 'Arial, sans-serif', '#f4f1ea'], ['Turistička agencija', '600', 'Arial, sans-serif', '#dcebf5'], ['Duhan · Tisak', '700', 'Arial, sans-serif', '#f5ecc6'], ['Restoran Riva', 'italic 600', 'Georgia, serif', '#f1e2c0']].entries()) yield* text('shop' + i, t, (i % 4) * 512, 1040 + (i / 4 | 0) * 84, 508, 76, `${w} 56px ${f}`, col);
  { // Grand Hotel Bonavia, three lines of separate black letters
    yield* text('grand', 'GRAND', 1350, 488, 330, 76, '600 66px Arial, sans-serif', '#1b1c1e'); yield* text('hotel', 'HOTEL', 1700, 488, 330, 76, '600 66px Arial, sans-serif', '#1b1c1e'); yield* text('bonavia1', 'BONAVIA', 1500, 590, 420, 76, '600 66px Arial, sans-serif', '#1b1c1e'); }
  yield* text('robna', 'ROBNA KUĆA', 1430, 350, 600, 110, '700 92px Arial, sans-serif', '#ffffff'); yield* text('stedionica', 'ŠTEDIONICA', 1340, 700, 680, 100, '600 84px Arial, sans-serif', '#ffffff'); yield* text('sud', 'OPĆINSKI SUD', 1420, 822, 610, 84, '600 72px Georgia, serif', '#ffffff');
  // real shop names from OpenStreetMap, plain letters without logos
  yield* text('mlinar', 'Mlinar', 0, 1540, 508, 76, '600 58px Georgia, serif', '#ffffff'); yield* text('caj', 'Kuća Zelenog Čaja', 512, 1540, 508, 76, '600 52px Georgia, serif', '#ffffff');
  yield* text('n-dm', 'dm', 1024, 1540, 508, 76, '600 60px Arial, sans-serif', '#ffffff'); yield* text('n-deichmann', 'Deichmann', 1536, 1540, 508, 76, '600 60px Arial, sans-serif', '#ffffff'); yield* text('n-xl', 'XL bar', 0, 1624, 508, 76, '600 60px Arial, sans-serif', '#ffffff'); yield* text('n-gardens', 'Gardens', 512, 1624, 508, 76, '600 60px Arial, sans-serif', '#ffffff'); yield* text('n-wok', 'My Wok', 1024, 1624, 508, 76, '600 60px Arial, sans-serif', '#ffffff'); yield* text('n-ri', 'Caffe Bar RI', 1536, 1624, 508, 76, '600 60px Arial, sans-serif', '#ffffff');
  yield* text('n-azura', 'Azura - Lounge | Eat | Club', 0, 1708, 1020, 76, '600 60px Arial, sans-serif', '#ffffff'); yield* text('n-sprinter', 'Šprinter Café', 1024, 1708, 508, 76, '600 60px Arial, sans-serif', '#ffffff'); yield* text('n-addiko', 'Addiko Bank', 1536, 1708, 508, 76, '600 60px Arial, sans-serif', '#ffffff'); yield* text('n-korzo', 'Radio Korzo', 0, 1792, 508, 76, '600 60px Arial, sans-serif', '#ffffff'); yield* text('n-otp', 'OTP banka', 512, 1792, 508, 76, '600 60px Arial, sans-serif', '#ffffff'); yield* text('n-konzum', 'Konzum', 1024, 1792, 508, 76, '600 60px Arial, sans-serif', '#ffffff'); yield* text('n-spar', 'Spar', 1536, 1792, 508, 76, '600 60px Arial, sans-serif', '#ffffff');
  yield* text('n-knjiznica', 'Gradska knjižnica - periodika', 0, 1876, 1020, 76, '600 60px Arial, sans-serif', '#ffffff'); yield* text('n-poco', 'Poco Loco', 1024, 1876, 508, 76, '600 60px Arial, sans-serif', '#ffffff'); yield* text('n-prima', 'PrimaPharme', 1536, 1876, 508, 76, '600 60px Arial, sans-serif', '#ffffff'); yield* text('n-piccolo', 'Sandwich Bar Piccolo 2', 0, 1960, 764, 76, '600 60px Arial, sans-serif', '#ffffff'); yield* text('n-studenac', 'Studenac', 768, 1960, 508, 76, '600 60px Arial, sans-serif', '#ffffff');
  yield* text('n-agram', 'Agram Banka', 1280, 1960, 380, 76, '600 56px Arial, sans-serif', '#ffffff'); yield* text('n-eurocaffe', 'EuroCaffe Bar', 1664, 1960, 380, 76, '600 52px Arial, sans-serif', '#ffffff'); yield* text('n-dallas', 'DALLAS MUSIC SHOP RIJEKA', 0, 1501, 660, 38, '600 32px Arial, sans-serif', '#ffffff'); yield* text('n-petjedan', 'Pet Jedan Tapas Bar', 664, 1501, 500, 38, '600 32px Arial, sans-serif', '#ffffff'); yield* text('n-burek', 'Burek kod braće', 1168, 1501, 400, 38, '600 32px Arial, sans-serif', '#ffffff'); yield* text('n-cacao', 'Cacao', 1572, 1501, 200, 38, '600 32px Arial, sans-serif', '#ffffff'); yield* text('n-favbet', 'Favbet', 1776, 1501, 260, 38, '600 32px Arial, sans-serif', '#ffffff');
  yield* text('site', 'GRADILIŠTE · ZABRANJEN PRISTUP', 1024, 1292, 1000, 76, '700 52px Arial, sans-serif', '#1c1c1c', '#f0c22e'); yield* text('radio', 'RADIO RIJEKA', 0, 1390, 900, 110, '700 96px "Trebuchet MS", sans-serif', '#c2252c'); yield* text('fenice', 'TEATRO FENICE', 910, 1390, 1000, 110, '600 92px Georgia, serif', '#8d7446');
  yield* rest(g); const t = finish(c, true, aniso); t.premultiplyAlpha = true; return t;
}

/* world-space weathering: lime-wash clouds, rain streaks, soot and splash at the base, lichen on ledges, dirt under mouldings.
   m metres on the surface, g metres above the ground, up = normal.y, tone = random per block.
   low (weak computers and phones): the plain weathering of version 34, without mineralFinish and at full strength */
const weatherText = low => /* glsl */`
${low ? '' : PLASTER + '\n'}uniform sampler2D tN; varying vec3 vWp, vNw; varying vec2 vAux;
vec4 gN = vec4(.5);
${low ? '' : 'vec2 masonrySlope = vec2(0.); float gClean = 0.;\n'}vec3 weather(vec3 c, vec2 m, float g, float up, float tone, float wash, float dirt) {
  vec4 a = texture2D(tN, m / 13.7), b = texture2D(tN, m / 3.3 + .37), s = texture2D(tN, vec2(m.x / 4.3, m.y / 27. + a.r * .03));
${low ? '' : '  vec3 clean = c * (1. + (tone - .5) * .20);\n'}  gN = b; float L = dot(c, vec3(.3, .6, .1)), wall = 1. - smoothstep(.35, .75, abs(up));
  c *= 1. + wash * ((a.r - .5) * .62 + (b.r - .5) * .30 + (b.b - .5) * .10) + (tone - .5) * .20;
  c = mix(c, vec3(1.03, 1., .94) * L * 1.12, wash * .20 * smoothstep(.42, .78, a.a));
  c *= mix(vec3(1.), vec3(.83, .82, .805), wall * dirt * smoothstep(.56, .86, s.g) * (.35 + .65 * smoothstep(.3, .65, a.r)));
  float soot = clamp(exp(-max(g, 0.) * 1.15) * (.25 + 1.0 * b.r) + .30 * exp(-max(g, 0.) * .28) * a.a, 0., .82) * dirt;
  c = mix(c, (vec3(.055, .052, .047) + L * .30), soot * (wall * .85 + .15));
  c = mix(c, vec3(.105, .10, .088) + c * .38, smoothstep(.55, .9, up) * (.35 + .6 * b.r) * dirt);
${low ? '  c *= 1. - .30 * smoothstep(.3, .8, -up) * dirt; return c;' : `  #ifdef UJ_MASONRY
    vec4 chip = texture2D(tN, m/1.76 + a.ra*.047);
    vec4 vein = texture2D(tN, m*vec2(.51,.035)+b.ra*.016);
    float exposed = wall * (.42+.58*dirt) * (1.-.55*uNight) * (1.-.7*gClean); // gClean = 1: a wall that is kept clean (the railway station) gets less than a third of the new weathering
    c = mineralFinish(c, b, chip, vein, dirt, g, exposed);
    float run = smoothstep(.50,.75, .53*s.g + .32*vein.g + .15*chip.b);
    c *= 1.-exposed*(.12+.19*run);
    c = mix(c, vec3(dot(c,vec3(.29,.60,.11)))*vec3(1.05,1.,.92), exposed*.16);
    // Fine chisel marks under a broader, uneven layer of limewash.
    masonrySlope = exposed*((chip.rb-.5)*.24 + (b.ar-.5)*.13);
    masonrySlope.x += exposed*(vein.g-.5)*.08;
    masonrySlope *= buildingWeathering;
  #endif
  c *= 1. - .43 * smoothstep(.3, .8, -up) * dirt;
  return mix(clean, c, buildingWeathering);`}
}`;
/* wrought iron on flat sheets (kit.js, iron): how much of the pixel the iron covers, worked out instead of sampled, so it stays quiet at any distance. vW2.x * 128 = bars, vW2.y = height, 1 = top of the handrail (about 1 m) */
const RAILS = /* glsl */`vec2 rq = vec2(vW2.x * 128., vW2.y), rw = clamp(vec2(length(vec2(dFdx(rq.x), dFdy(rq.x))), length(vec2(dFdx(rq.y), dFdy(rq.y)))), vec2(1e-4), vec2(4.));
  if (vAux.y > .249) { const float bd = .135; // width of a bar as a part of the spacing
    vec2 bt = vec2(rq.x - .5 * rw.x, rq.x + .5 * rw.x) + .5 * bd, bi = floor(bt) * bd + min(fract(bt), vec2(bd)); float ba = clamp((bi.y - bi.x) / rw.x, 0., 1.) * step(.07, rq.y) * step(rq.y, .975);
    vec2 r0 = max(vec2(rq.y - .5 * rw.y), vec2(.07, .955)), r1 = min(vec2(rq.y + .5 * rw.y), vec2(.105, 1.)); float ra = clamp((max(r1.x - r0.x, 0.) + max(r1.y - r0.y, 0.)) / rw.y, 0., 1.);
    float ci = floor(rq.x), cd = abs(length(vec2((rq.x - ci - .5) / .42, (rq.y - .48) / .11)) - 1.) * .07, ca = rq.x > 0. && mod(ci, 2.) < .5 ? clamp((.007 - cd) / rw.y + .5, 0., 1.) * min(1., .014 / rw.y) * smoothstep(.09, .03, rw.y) : 0.;
    float al = 1. - (1. - ba) * (1. - ra) * (1. - ca); if (al < .004) discard; al = 1. - (1. - al) * (1. - al); /* iron seen against a bright wall reads darker than its share of the pixel */ diffuseColor = vec4(vec3(1.), al); } else `;
/* sheet roofs: standing seams every 56 cm that catch the light, dark runs beside them, cross joints, every sheet its own tone; green copper also shows several greens. sk = how much of a seamed roof, gr = green copper. vW2.x runs along the wall or round the dome, so the seams of a dome meet at its top */
const SEAMS = tile => /* glsl */`{ float cx = vW2.x * ${tile} / .56, cw = max(fwidth(cx) * .56, .002), cy = vW2.y * ${tile}, cf = fract(cx), cd = (.5 - abs(cf - .5)) * .56, ch = fract(sin(floor(cx) * 12.99) * 43758.5), fd = sk * smoothstep(.34, .10, cw);
    vec4 q0 = texture2D(tN, vec2(cx * .56, cy) / 5.1 + ch * .06), q1 = texture2D(tN, vec2(cx * .56 / 1.3, cy / 11.)); vec3 c = diffuseColor.rgb; float cl = dot(c, vec3(.3, .6, .1));
    c = mix(c, vec3(.74, 1.12, 1.06) * cl * 1.10, gr * .72 * smoothstep(.42, .68, q0.a)); c = mix(c, vec3(1.10, 1.02, .70) * cl * .66, gr * .60 * smoothstep(.52, .78, q0.r)); c *= 1. + fd * (ch - .5) * .26;
    float jy = cy / 2.1 + ch, jw = max(fwidth(cy), .002), jd = (.5 - abs(fract(jy) - .5)) * 2.1;
    c *= 1. - fd * .45 * exp(-cd * 9.) * smoothstep(.32, .68, q1.g); c *= 1. - fd * .50 * smoothstep(.014 + cw, .002, cd) * min(1., .028 / cw); c *= 1. - fd * .20 * smoothstep(.008 + jw, .001, jd) * min(1., .016 / jw);
    diffuseColor.rgb = c; cuS = -sign(cf - .5) * fd * .85 * smoothstep(.045 + cw, .008, cd) * min(1., .05 / cw); }`;
/* houses across the street in the panes: the sky only shows above them */
const RELIEF_GLSL = { // per-pixel relief on shared materials: rock-faced or dressed stone (masonry), thin cladding panels (solid). rG = slope along the wall and up
  masonry: /* glsl */`
    vec2 rG = vec2(0.), rM = vW2 * 4., rdx = dFdx(rM), rdy = dFdy(rM); float rpx = max(max(length(vec2(rdx.x, rdy.x)), length(vec2(rdx.y, rdy.y))), 1e-4), rfd = smoothstep(.045, .010, rpx);
    if (isP + isR > .5) { float s = isR > .5 ? 1.15 : .62; vec2 o = rM / s, gx = rdx / s, gy = rdy / s; vec2 n0 = textureGrad(tN, o, gx, gy).br, n1 = textureGrad(tN, o + vec2(.010, 0.), gx, gy).br, n2 = textureGrad(tN, o + vec2(0., .010), gx, gy).br; vec2 k = vec2(.72, .28); float h0 = dot(n0, k), dx = h0 - dot(n1, k), dy = h0 - dot(n2, k);
      if (isP > .5) { vec4 lg = textureGrad(tN, rM / 5.7, rdx / 5.7, rdy / 5.7); diffuseColor.rgb *= (.86 + .22 * h0) * (.90 + .18 * lg.r) * (1. - .10 * smoothstep(.45, .15, n0.x) * rfd); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.88, .86, .82), smoothstep(.55, .85, lg.a)); rG = vec2(dx, dy) * .85 * rfd; }
      else if (abs(vNw.y) < .5) { float row = floor(rM.y / .44), u = rM.x / .86 + .5 * mod(row, 2.) + .13 * sin(row * 7.3), id = fract(sin(dot(vec2(floor(u), row), vec2(12.99, 78.23))) * 43758.5); vec2 f = vec2((fract(u) - .5) * .86, (fract(rM.y / .44) - .5) * .44), e = vec2(.43, .22) - abs(f); float ed = min(e.x, e.y), mg = smoothstep(.030, .052 + rpx, ed), jo = smoothstep(.016 + rpx, .005, ed);
        diffuseColor.rgb *= (.88 + .22 * id) * mix(1.03, mix(.93, .60 + .74 * h0, rfd), mg) * (1. - (.22 + .20 * id) * jo); vec2 sd = e.x < e.y ? vec2(sign(f.x), 0.) : vec2(0., sign(f.y)); rG = vec2(dx, dy) * 2.3 * mg * rfd + sd * (smoothstep(.026, .036, ed) * smoothstep(.066, .050, ed) * .55 + jo * .5) * smoothstep(.03, .008, rpx); } }`,
  solid: /* glsl */`
    vec2 rG = vec2(0.); if (isR > .5 && abs(vNw.y) < .5) { vec2 m = vW2 * 3. / vec2(1.20, .90), f = fract(m), e = min(f, 1. - f) * vec2(1.20, .90), w = fwidth(vW2) * 3.; float jo = max(smoothstep(.006 + w.x, .002, e.x), smoothstep(.006 + w.y, .002, e.y)) * min(1., .012 / max(max(w.x, w.y), .004)), id = fract(sin(dot(floor(m), vec2(12.99, 78.23))) * 43758.5); diffuseColor.rgb *= (.955 + .09 * id) * (1. - .55 * jo); }`,
};
const STREET = /* glsl */`
  { vec3 Vd = normalize(vWp - cameraPosition), nn = normalize(vNw), wob = texture2D(tN, vWp.xz * .31 + vWp.y * .23).rgb - .5; vec3 Rw = reflect(Vd, normalize(nn + wob * .035)), tt = vec3(nn.z, 0., -nn.x);
    float k = 26. / max(dot(Rw, nn), .05); vec3 hp = vWp + Rw * k; float la = dot(hp, tt), hh = hp.y - cameraPosition.y + 1.6, bi = floor(la / 13.), h1 = fract(sin(bi * 12.99) * 43758.5), h2 = fract(h1 * 57.3);
    float top = 9. + 9. * h1, occ = smoothstep(top + .5, top - .5, hh), sf = smoothstep(260., 60., k), win = sf * step(.31, abs(fract(la / 2.9) - .5)) * step(.25, abs(fract(hh / 3.6) - .5)) * step(3.8, hh);
    vec3 fc = mix(vec3(.46, .33, .17), vec3(.44, .41, .35), h2) * mix(1., .35, win); fc = mix(vec3(.13), fc, smoothstep(-.4, .4, hh));
    vec3 le = iblIrradiance * .55;
    #if NUM_DIR_LIGHTS > 0
    le += directionalLights[0].color * max(0., dot(directionalLights[0].direction, -normalize((viewMatrix * vec4(nn, 0.)).xyz))) * .34;
    #endif
    sr_ = vec4(fc * le, occ * GLK); radiance = mix(radiance, sr_.rgb, sr_.a); }
`;
/* panes above the shops mirror a coarse picture of the street; at night its walls beside the lamps stood in the dark glass as pale slanted patches. The brighter the mirrored spot, the more it is held back */
const NIGHT_GLASS = /* glsl */`
  #if defined( RE_IndirectSpecular )
  { float rl_ = dot(reflectedLight.indirectSpecular, vec3(.3, .55, .15)); reflectedLight.indirectSpecular *= mix(1., 1. / (1. + rl_ * 20.), uNight * (1. - gCover)); }
  #endif
`;/* behind a pane is a room: grey skylight, little direct sun; the mirrored street stays sharp and faint (same treatment as buildings/facade.js). low: as in version 34, without the street cube and the daylight tint */
const paneEnd = low => /* glsl */`
  #if defined( RE_IndirectSpecular )
  { float pg_ = 1. - gCover; vec3 lw_ = vec3(.3, .55, .15), ca_ = max(diffuseColor.rgb, vec3(.003)); float ey_ = dot(reflectedLight.indirectDiffuse / ca_, lw_), fr_ = clamp(dot(reflectedLight.indirectSpecular, lw_) / max(dot(radiance, lw_), 1e-3), 0., 1.);
    reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, ca_ * ey_ * vec3(1.05, 1., .9), pg_); reflectedLight.directDiffuse *= 1. - ${low ? '.62' : '.78'} * pg_;
    vec3 sp_ = reflectedLight.indirectSpecular;${low ? ' sp_ = mix(sp_, vec3(dot(sp_, lw_)), .4); reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, mix(sp_, sr_.rgb * fr_, sr_.a * .7), pg_);' : `
    sp_ = mix(mix(sp_, vec3(dot(sp_, lw_)), .35), sr_.rgb*fr_, sr_.a*.65);
    vec3 paneRay = reflect(normalize(Vv),nW);
    #ifdef UJ_LOC
      // The local cube has the trees, parked cars and shopfronts at street level.
      float localWeight = ujLocP.x*(1.-smoothstep(27.,72.,length(vWp-ujProbe.xyz)));
      if (localWeight>.001 && pg_>.01) {
        float t = 24./max(.2,dot(nW,paneRay));
        if (paneRay.y<-.01) t = min(t,max(.3,vWp.y-ujProbe.y+1.6)/-paneRay.y);
        vec3 sampleDir = vWp + min(110.,t)*paneRay - ujProbe.xyz;
        vec3 street = textureLod(ujLoc,sampleDir,clamp(ujFoot,1.,ujLocP.y-1.)).rgb;
        sp_ = mix(sp_,street*envMapIntensity*fr_,localWeight*(1.-uNight)*.86);
      }
    #endif
    sp_ = daylightPane(sp_,paneRay.y,1.-uNight);
    reflectedLight.indirectDiffuse *= 1.-.33*pg_*(1.-uNight);
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, sp_,pg_);`} if (vColor.g > .02 && vColor.r + vColor.g < .04) reflectedLight.indirectSpecular *= vec3(.42, 1., 1.02); /* teal glass */ }
  #endif
`;

/** 0 = office hours, 1 = offices closed (from 19:30 to the morning). Set by landmarks.js from the time of day */
export const LATE = { value: 0 }, lateAt = h => { const u = h < 12 ? h + 24 : h, s = (a, b) => { const t = Math.min(1, Math.max(0, (u - a) / (b - a))); return t * t * (3 - 2 * t); }; return s(17.5, 19.5) * (1 - s(30.5, 32)); };
export { atlas };
export const makeMaterials = (ctx, pre) => drain(materialSteps(ctx, pre));
/** pre: height field of the carved ornament from landmarks.bin. carved = false: without that material (phones). span: uv come as 16 bits for -span..span (tile_pack.js) */
export function* materialSteps(ctx, pre = null, carved = true, span = null) {
  const T0 = performance.now(), lap = {}, tick = (n, v) => { lap[n] = Math.round(performance.now() - T0); return v; };
  const { textures: T, shared, quality } = ctx, lite = quality.name === 'low', WX = lite ? weatherText(true).replace(', b = texture2D(tN, m / 3.3 + .37), s = texture2D(tN, vec2(m.x / 4.3, m.y / 27. + a.r * .03))', ', b = a.argb, s = vec4(.5)') : weatherText(false), SX = lite ? '' : STREET, an = quality.aniso ?? 4, floodCol = { value: new THREE.Color(1.0, 0.66, 0.36).multiplyScalar(1.2) }, tN = { value: tick('noise', yield* noiseTex(an)) };
  const head = s => { s.uniforms.uNight = shared.uNight; s.uniforms.uWet = shared.uWet; s.uniforms.uFlood = floodCol; s.uniforms.uTime = shared.uTime; s.uniforms.tN = tN;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aux; varying vec2 vW2, vAux; varying vec3 vWp, vNw;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvNw = normalize(mat3(modelMatrix) * objectNormal);').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(position, 1.0)).xyz; vAux = aux;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvW2 = uv;'); };
  // phones: walls that differ only in numbers and small extras share one program, the numbers come as uniforms. ?fuse=0 switches it off, for comparisons
  const share = lite && quality.phone && ctx.params?.get('fuse') !== '0', white = share ? new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1) : null; if (white) white.needsUpdate = true;
  /** solid surfaces. tile = metres per uv unit; wash / dirt = strength of the weathering; patina = copper */
  const patch = (m, { mean = [1, 1, 1], chroma = 0, sign = false, keep = 1, stripe = null, lamp = false, tile = 3, wash = 1, dirt = 1, plain = false, patina = false, band = 0, cut = false, multi = null, old = false }) => {
    const num = v => typeof v === 'string' ? v : v.toFixed(2);
    m.vertexColors = true; m.dithering = false; const one = share && !sign && !multi && !cut && !plain && !band; if (one) m.roughnessMap ??= white; // white = times one: no second program for walls without a roughness picture
    const N = one ? { L: 'uL.x', chroma: 'uL.y', keep: 'uL.z', tile: 'uL.w', wash: 'uK.x', dirt: 'uK.y', mean: 'uMean' } : { L: (mean[0] * 0.3 + mean[1] * 0.6 + mean[2] * 0.1).toFixed(4), chroma: num(chroma), keep: num(keep), tile: tile.toFixed(2), wash: num(wash), dirt: num(dirt), mean: `vec3(${mean.map(v => v.toFixed(4)).join(',')})` };
    const own = one && { uL: { value: new THREE.Vector4(+(mean[0] * 0.3 + mean[1] * 0.6 + mean[2] * 0.1).toFixed(4), +num(chroma), +num(keep), +tile.toFixed(2)) }, uK: { value: new THREE.Vector2(+num(wash), +num(dirt)) }, uMean: { value: new THREE.Vector3(...mean.map(v => +v.toFixed(4))) }, uOn: { value: new THREE.Vector4(+!!stripe, +patina, +old, +lamp) }, uS: { value: new THREE.Vector3(...(stripe ? stripe.slice(0, 3).map(v => +v.toFixed(3)) : [1, 1, 1])) }, uSf: { value: stripe ? new THREE.Vector2(+(stripe[4] ?? 0.5).toFixed(2), +(3 / stripe[3]).toFixed(3)) : new THREE.Vector2(0.5, 1) } };
    m.onBeforeCompile = s => {
      head(s); if (one) Object.assign(s.uniforms, own);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vW2; uniform float uNight, uWet; uniform vec3 uFlood;\n${one ? 'uniform vec4 uL, uOn; uniform vec3 uMean, uS; uniform vec2 uK, uSf;\n' : ''}${WX}`)
        .replace('#include <map_fragment>', sign ? `vec4 tx = texture2D(map, vMapUv); ${lite ? '' : RAILS + '{ '}if (tx.a < 0.03) discard; diffuseColor = vec4(tx.rgb / tx.a, smoothstep(.12, .72, tx.a));${lite ? '' : ' }'}` : plain ? 'vec3 tx = vec3(1.0);' : `
          ${cut ? 'vec4 t4 = texture2D(map, vMapUv); if (t4.a < .02) discard; diffuseColor.a = t4.a; vec3 tx = t4.rgb;' : 'vec3 tx = texture2D(map, vMapUv).rgb;'} vec3 tn = mix(vec3(dot(tx, vec3(0.3, 0.6, 0.1)) / ${N.L}), tx / ${N.mean}, ${N.chroma});
          diffuseColor.rgb *= mix(vec3(1.0), tn, ${N.keep}) * ${multi === 'solid' ? 'mix(.88, 1., isP)' : multi ? 'mix(.82, .95, max(isP, isR))' : '0.9'};`)
        .replace('#include <color_fragment>', `diffuseColor.rgb *= vColor.rgb * vColor.rgb; ${one ? `if (uOn.x > .5 && abs(vNw.y) < 0.5) diffuseColor.rgb *= mix(vec3(1.0), uS, step(uSf.x, fract(vW2.y * uSf.y)));` : stripe ? `if (abs(vNw.y) < 0.5) diffuseColor.rgb *= mix(vec3(1.0), vec3(${stripe.slice(0, 3).map(v => v.toFixed(3)).join(',')}), step(${(stripe[4] ?? 0.5).toFixed(2)}, fract(vW2.y * ${(3 / stripe[3]).toFixed(3)})));` : ''}
          ${sign ? '' : `${patina || one ? `${one ? 'if (uOn.y > .5) ' : ''}{ vec4 pa = texture2D(tN, vWp.xz / 5.3 + vWp.y * .17), pb = texture2D(tN, vec2((vWp.x + vWp.z) / 2.1, vWp.y / 14.)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .60, .50) * dot(diffuseColor.rgb, vec3(.4, .8, .3)), .55 * smoothstep(.35, .75, pa.r)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.085, .062, .045), .62 * smoothstep(.55, .85, pb.g) * smoothstep(.35, .7, pa.a)); }` : ''}
          diffuseColor.rgb = weather(diffuseColor.rgb, vW2 * ${N.tile}, vAux.x * 64.0 - 2.0, vNw.y, fract(vAux.y * 4.0001), ${N.wash}, ${N.dirt}); diffuseColor.rgb *= 1.0 - 0.22 * uWet;`}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (sign ? '' : `roughnessFactor *= mix(${multi === 'masonry' ? '.52, 1.12' : '.74, 1.1'}, smoothstep(.28, .66, gN.r)) * (${multi === 'masonry' ? '.82 + .32 * fract(vAux.y * 4.0001)' : '1.'}); roughnessFactor = clamp(roughnessFactor, .12, 1.);\n`) + 'roughnessFactor *= 1.0 - (0.18 + 0.4 * smoothstep(0.3, 0.9, vNw.y)) * uWet;')
        .replace('#include <emissivemap_fragment>', sign ? 'totalEmissiveRadiance += diffuseColor.rgb * uNight * vColor.a * 0.9;' : `if (vColor.a > .49 && vColor.a < .82) { // floodlit sight: lamps every 6.5 m at the foot of the wall, second light in the vertices; brightest channel at most .25, see the night guide
            if (uNight > .01) { float hh = max(vAux.x * 64. - 2., 0.), ny = dot(normal, (viewMatrix * vec4(0., 1., 0., 0.)).xyz), ${lite ? 'po = .55 * exp(-hh / 7.)' : `su = (fract(vW2.x * ${tile.toFixed(2)} / 6.5) - .5) * 6.5, bw = 1.15 + .34 * hh, ds = 6.5 - abs(su), po = (exp(-su * su / (bw * bw)) + exp(-ds * ds / (bw * bw))) * exp(-hh / 7.) * smoothstep(-.3, 1.6, hh)`};
              vec3 gl = diffuseColor.rgb * uFlood * uNight * (.62 * po + .30 * clamp((vColor.a - .5) / .3, 0., 1.)) * clamp(.74 - .85 * ny, .06, 1.35); float gm = max(gl.r, gl.g), nk = max(step(distance(vWp.xz, vec2(177., 352.)), 36.), step(distance(vWp.xz, vec2(151.2, -30.3)), 22.)); /* theatre, St Vitus: soft limit instead of a hard one, the clean pale walls would all sit at it and glow */ totalEmissiveRadiance += gl * mix(.25 / max(.25, gm), .20 / (.25 + gm), nk); }
          } else totalEmissiveRadiance += diffuseColor.rgb * uFlood * (max(uNight, step(.985, vColor.a)) * vColor.a * (0.72 - 0.5 * vNw.y));` + (lamp || one ? (one ? ' if (uOn.w > .5)' : '') + ' totalEmissiveRadiance += vec3(1.0, 0.60, 0.28) * dot(tx, vec3(1.0)) * uNight * 0.55;' : ''));
      if (band) s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>') // rusticated courses: V grooves every band metres, staggered butt joints
        .replace('diffuseColor.rgb = weather(', `float bw = max(length(vec2(dFdx(vWp.y), dFdy(vWp.y))), 1e-4), by = vWp.y / ${band.toFixed(3)}, bf = (fract(by) - .5) * ${band.toFixed(3)}, bg = smoothstep(.055 + bw, .012, ${(band / 2).toFixed(3)} - abs(bf)), bx = vW2.x * ${tile.toFixed(2)} / 1.24 + .5 * mod(floor(by), 2.), bk = smoothstep(.022 + bw, .004, (.5 - abs(fract(bx) - .5)) * 1.24) * .55, bV = step(abs(vNw.y), .5) * ${multi ? 'isB' : '1.'};
          float btn = fract(sin(dot(floor(vec2(bx, by)), vec2(12.99, 78.23))) * 43758.5); diffuseColor.rgb *= mix(1., (1. - ${lite ? '.66' : '(.46 * (1. - smoothstep(.02, .11, bw)))'} * max(bg, bk)) * (.90 + .20 * btn), bV); diffuseColor.rgb = weather(`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(0., sign(bf) * bg * .85 * bV * smoothstep(.12, .03, bw), 0., 0.)).xyz);`);
      if (patina && !lite) s.fragmentShader = s.fragmentShader.replace('varying vec2 vW2;', 'varying vec2 vW2; float cuS = 0.;').replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse, opacity ); float gq = vColor.g / max(vColor.r, .01), gr = smoothstep(1.08, 1.22, gq), sk = max(gr, .6 * smoothstep(.93, .97, gq));').replace('diffuseColor.rgb = weather(', SEAMS(N.tile) + ' diffuseColor.rgb = weather(')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(vNw.z * cuS, 0., -vNw.x * cuS, 0.)).xyz);');
      if (old || one) s.fragmentShader = s.fragmentShader.replace('diffuseColor.rgb = weather(', `${one ? 'if (uOn.z > .5) ' : ''}{ // old yard brick: every brick of the 5 x 20 tile gets its own shade (never repeating), a few burnt or pale; damp dirt at the foot
          vec2 bq = vMapUv * vec2(5., 20.); float rw = floor(bq.y), cx = floor(bq.x - .5 * (1. - mod(rw, 2.))), fa = smoothstep(1.1, .3, max(length(vec2(dFdx(bq.x), dFdy(bq.x))), length(vec2(dFdx(bq.y), dFdy(bq.y))))), h1 = fract(sin(dot(vec2(cx, rw), vec2(12.99, 78.23))) * 43758.5), h2 = fract(sin(dot(vec2(cx, rw), vec2(39.35, 11.13))) * 24634.6), wa = (h1 - .5) * .54;
          vec3 bc = mix(.77, 1.19, h2) * vec3(1. + .40 * wa, 1. + .05 * wa, 1. - .40 * wa) * (h1 > .94 ? vec3(.66, .64, .66) : h1 < .05 ? vec3(1.22, 1.24, 1.23) : vec3(1.)); diffuseColor.rgb *= mix(vec3(.97), bc, fa * (1. - .35 * smoothstep(.21, .29, vColor.r * vColor.r)));
          vec4 n0 = texture2D(tN, vW2 * .11), n1 = texture2D(tN, vW2 * .55 + .31); float pt = texture2D(tN, vW2 * .24 + .17).a - .5; diffuseColor.rgb *= (.84 + .32 * n0.r) * (1. + .46 * pt) * vec3(1. + .10 * pt, 1., 1. - .10 * pt); float gh = vAux.x * 64. - 2. + (n1.r - .5) * .9 + (n0.a - .5) * .7; diffuseColor.rgb *= mix(vec3(.50, .49, .46), vec3(1.), smoothstep(.0, 1.05, gh)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.3, .6, .1))) * .9, .35 * smoothstep(2.1, .6, gh)); }
          diffuseColor.rgb = weather(`);
      if (multi) { s.fragmentShader = s.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse, opacity ); float fl = floor(vAux.y * 4.0001), isB = fl == 1. ? 1. : 0., isP = fl == 2. ? 1. : 0., isR = fl == 3. ? 1. : 0.;' + ' float cl = .75 * max(step(distance(vWp.xz, vec2(177., 352.)), 36.), step(distance(vWp.xz, vec2(151.2, -30.3)), 22.));' /* theatre, St Vitus: well kept */ + (multi === 'solid' ? ' cl = max(cl, step(-1030., vWp.x) * step(vWp.x, -868.) * step(-333., vWp.z) * step(vWp.z, -262.));' : '') + (lite ? '' : ' gClean = cl;'))
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + (multi === 'solid' ? 'roughnessFactor = mix(roughnessFactor, .46, isP);' : '')).replace('#include <clearcoat_normal_fragment_begin>', `normal = normalize(mix(normal, nonPerturbedNormal, ${multi === 'solid' ? 'max(isP, isR)' : 'max(.45 * isB, max(isP, isR))'}));\nnormal = normalize(normal + (viewMatrix * vec4(vec3(vNw.z, 0., -vNw.x) * rG.x + vec3(0., rG.y, 0.), 0.)).xyz);\n#include <clearcoat_normal_fragment_begin>`)
        .replace('diffuseColor.rgb = weather(', RELIEF_GLSL[multi] + ' diffuseColor.rgb = weather('); }
      if (!lite && (multi || cut || stripe || old)) {
        s.fragmentShader = '#define UJ_MASONRY\n' + s.fragmentShader.replace('#include <clearcoat_normal_fragment_begin>', `
          vec3 relief = vec3(vNw.z*masonrySlope.x, masonrySlope.y, -vNw.x*masonrySlope.x);
          normal = normalize(normal + mat3(viewMatrix)*relief);
          #include <clearcoat_normal_fragment_begin>`);
      }
      if (lamp && !one) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nvec4 sr_ = vec4(0.);\n' + SX.replace('GLK', '.8'));
    };
    m.customProgramCacheKey = () => one ? 'lm7:one' : `lm7:${sign}:${mean}:${chroma}:${keep}:${stripe}:${lamp}:${tile}:${wash}:${dirt}:${plain}:${patina}:${band}:${cut}:${multi}:${old}`; return m;
  };
  /** window glass: rooms, curtains, blinds, shop interiors and the reflected street. aux = pane size / 16 m */
  const pane = (m, shop) => {
    m.vertexColors = true; m.onBeforeCompile = s => {
      head(s); s.uniforms.uLate = LATE; if (shop) Object.assign(s.uniforms, shopUniforms(ctx)); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${shop && lite ? '#define FAC_LOW\n' : ''}varying vec2 vW2, vAux; varying vec3 vWp, vNw; uniform sampler2D tN; uniform float uNight, uWet, uLate;\n${ROOMS}\n${lite ? '' : GLAZING + '\n'}${shop ? SHOP_GLSL : ''}\nfloat gCover = 0.; vec3 gEm = vec3(0.);`)
        .replace('#include <color_fragment>', `
          vec2 sz = vAux * 16., q = vec2((vW2.x - .5) * sz.x, vW2.y * sz.y), pw = max(vec2(length(vec2(dFdx(q.x), dFdy(q.x))), length(vec2(dFdx(q.y), dFdy(q.y)))), vec2(1e-4));
          vec3 nW = normalize(vNw), tW = vec3(nW.z, 0., -nW.x), Vv = vWp - cameraPosition; vec2 par = clamp(vec2(dot(Vv, tW), Vv.y) / max(-dot(Vv, nW), 1e-3), -9., 9.);
          float sd = vColor.a, r1 = fract(sd * 91.7), r2 = fract(sd * 37.3), r3 = fract(sd * 53.9 + .21), on = step(fract(sd * 17.9), ${shop ? '.42' : 'vColor.g > .01 && vColor.r + vColor.g < .04 ? mix(.42, .10, uLate) : .42'}); vec3 ins; /* a trace of green = offices: most of them dark in the evening */
          ${shop ? `int kind = int(vColor.r * 255. + .5); bool of_ = vColor.g > .002; uint sh = fh(uint(sd * 255. + .5), kind, 11); if (of_) sh = (sh & ~3u) | ((sh >> 9) & 1u); /* two pictures of an office, half and half */ vec4 sr = shopRoom(vec2(q.x, q.y + .32), par, vec2(sz.x + .5, sz.y + .9), kind, sh, pw); ins = sr.rgb;
            vec3 lamp = kind == 3 || kind == 1 || kind == 6 ? vec3(1., .74, .45) : kind == 5 || kind == 7 ? vec3(.88, .96, 1.) : vec3(1., .86, .66); gEm = ins * lamp * sr.a * mix(.36, .92, uNight); ins *= .6;
            if (of_) { // office bays: each with its own switch, strength, warmth, lamp place and blind; they go off one after the other until 19:30. 202: two of the nine bays on Jadranski trg stay lit, 7 of all 32
              uint o = fh(uint(sd * 255. + .5), 5, 202); float lit = step(r8(o, 0), mix(.78, .20, uLate)), po = mix(.45, 1.1, r8(o, 8)) * lit; vec3 tc = mix(vec3(1.06, .92, .74), vec3(.92, 1.02, 1.12), r8(o, 16));
              float fa = .5 + .75 * exp(-1.2 * length((q - vec2((r8(sh, 12) - .5) * .5 * sz.x, .75 * sz.y)) / (sz * vec2(.55, .6)))); gEm *= tc * mix(mix(.55, .025, uNight), mix(1., fa, uNight), po);
              float bl = r8(o, 24), y1 = sz.y * (bl < .5 ? 2. : 1.35 - 1.1 * bl), cv = smoothstep(y1 - pw.y, y1 + pw.y, q.y) * .94, sl = mix(.72 + .34 * fract(q.y / .05), .89, smoothstep(.4, 1., pw.y / .05)); // blind lowered over a fifth to three quarters of the window
              ins = mix(ins, vec3(.40, .39, .36) * sl, cv); gEm = mix(gEm, vec3(1., .86, .66) * tc * (.15 * sl * po * uNight), cv); }`
      : `vec3 blind = vColor.rgb * vColor.rgb; float has = step(.002, blind.r + blind.g), tint = (1. - has) * vColor.b, ext = has * (r1 < .25 ? 0. : (r1 < .6 ? .25 + .5 * r2 : 1.)); gCover = step(1. - ext, vW2.y);
            vec3 rm = room(q + vec2(0., .8), par, vec2(max(sz.x + 1.5, 3.3), sz.y + 1.5), 3.8, r2) * .34; vec2 d = q + par * .09;
            float fold = .5 + .5 * sin(d.x * 37. + 2.2 * sin(d.x * 9. + r2 * 9.)), ff = smoothstep(.03, .1, pw.x), fo = mix(.62 + .38 * fold, .81, ff); vec3 lace = mix(vec3(.47, .455, .41), .25 + .5 * hue(r3 * 5.), .14) * fo; float cu = 0.;
            if (r1 > .80) cu = 0.; else if (r1 > .52) { float gap = sz.x * (.16 + .16 * r2); cu = smoothstep(gap, gap + .05 + pw.x, abs(d.x)) * .95; } else if (r1 > .22) cu = .80 + .12 * fold; else { cu = step(sz.y * (.35 + .5 * r3), d.y); lace = vec3(.46, .43, .35) * (.93 + .07 * sin(d.y * 60.) * (1. - ff)); }
            cu *= step(abs(d.x), sz.x * .5 + .1); ins = mix(rm, lace, cu); ins = mix(ins, ins * vec3(.10, .13, .17), tint); float sy = fract(q.y / .048), sl = mix(.55 + .55 * sy, .82, smoothstep(.4, 1., pw.y / .048)); ins = mix(ins, blind * sl, gCover);
            vec3 lamp = mix(vec3(1., .60, .27), vec3(1., .80, .54), r2); gEm = on * uNight * lamp * ins * mix(mix(2.5, .85, cu), .10, gCover) * (.65 + .7 * r3) * (1. + 4. * tint);`}
          ${shop ? '' : 'if (vColor.g > .02 && vColor.r + vColor.g < .04) ins = mix(ins, vec3(.004, .070, .076) * (.55 + .9 * r3), .85); /* teal glass: a trace of green in the colour */'}
          float edge = min(sz.x * .5 - abs(q.x), sz.y - q.y); ins *= mix(.45, 1., smoothstep(0., .16, edge)); diffuseColor.rgb = ins * (1. - .2 * uWet) + .016 * (1. - gCover) * (.4 + texture2D(tN, q * .45 + sd).r);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.045, .62, gCover);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gEm;')
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\nmaterial.specularColor = mix(vec3(${shop ? '.045' : `.10 + ${lite ? '-.04' : '.30'} * vColor.b * step(vColor.r + vColor.g, .04)`}), vec3(.03), gCover)${shop ? '' : ' * (vColor.g > .02 && vColor.r + vColor.g < .04 ? vec3(.22, .72, .76) : vec3(1.))'}; material.specularColorBlended = material.specularColor;`)
        .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nvec4 sr_ = vec4(0.);\n' + SX.replace('GLK', '(1. - gCover)')).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + paneEnd(lite) + (shop ? '' : NIGHT_GLASS));
    }; m.customProgramCacheKey = () => 'lmglass14:' + shop + lite; return m;
  };
  const S = THREE.MeshStandardMaterial, lib = (n, o = {}) => new S({ ...T.pbr(n), roughness: 1, metalness: 0, ...o });
  const as = tick('ashlar', yield* ashlar(an)), co = tick('copper', yield* copper(an)), br = tick('brick', yield* facing(an)), rl = carved ? tick('relief', yield* reliefAtlas(an, pre)) : null, sm = (v, low = v) => new THREE.Vector2(lite ? low : v, lite ? low : v), PL = [0.266, 0.255, 0.244];
  const course = t => { const c = t.clone(); c.repeat.set(1.28 / 1.3, 1.28 / 1.5); return c; }; // old bricks 250 x 65 mm with 10 mm joints: 13.3 courses per metre (the tile holds 5 x 20)
  const M = {
    solid: patch(lib('plaster', { normalScale: sm(1.12, 0.85) }), { mean: PL, keep: '.8 * (1. - max(isP, .85 * isR))', wash: 'mix(1., .35, max(max(isP, isR), cl))', dirt: 'mix(.85, .5, max(isP, isR)) * (1. - .6 * cl)', band: 0.52, multi: 'solid' }), // cl = 1 inside the outline of the railway station: kept clean (comparison agent, Sep 2026: cream and clean). // plaster, rusticated plaster, painted joinery and iron
    masonry: patch(new S({ map: as.map, normalMap: as.normalMap, normalScale: sm(1.45, 1.15), roughness: 0.9 }), { mean: as.mean, chroma: 'mix(.6, .4, isB)', keep: 'mix(.80, .42, isB) * (1. - max(isP, isR))', tile: 4, wash: 'mix(.55, .5, isB) * (1. - .5 * cl)', dirt: '1. - .55 * cl', multi: 'masonry' }), // coarse and fine ashlar
    stripe: patch(lib('plaster', { normalScale: sm(0.5) }), { mean: PL, stripe: [0.42, 0.40, 0.40, 1.1] }), stripeR: patch(lib('plaster', { normalScale: sm(0.5) }), { mean: PL, stripe: [0.78, 0.40, 0.72, 0.56, 0.68] }),
    stripeB: patch(new S({ map: br.map, normalMap: br.normalMap, normalScale: sm(0.6), roughness: 0.9 }), { mean: br.mean, chroma: 0.6, keep: 0.6, stripe: [1.52, 3.25, 4.1, 2.04, 0.34], tile: 1.28, dirt: 1.15 }),
    ...(carved && { orn: patch(new S({ map: rl.map, normalMap: rl.normalMap, normalScale: sm(1.55, 1), roughness: 0.88, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), { mean: [0.52, 0.51, 0.47], keep: 1, tile: 1, wash: 0.3, dirt: 0.8, cut: true }) }),
    lead: patch(new S({ ...lead(an), normalScale: sm(0.45), roughness: 0.16, metalness: 0.2, envMapIntensity: 1.0 }), { mean: [0.2, 0.2, 0.2], keep: 1, lamp: true, tile: 1, wash: 0.2, dirt: 0.2 }),
    brick: patch(new S({ map: br.map, normalMap: br.normalMap, normalScale: sm(0.9), roughness: 0.88 }), { mean: br.mean, chroma: 0.6, keep: 0.85, tile: 1.28, wash: 0.55, dirt: 0.7 }),
    opeka: patch(new S({ map: course(br.map), normalMap: course(br.normalMap), normalScale: sm(1.1), roughness: 0.92 }), { mean: br.mean, chroma: 0.6, keep: 0.95, tile: 1.28, wash: 0.5, dirt: 0.9, old: true }),
    rubble: patch(lib('stone_wall'), { mean: [0.25, 0.19, 0.13], chroma: 0.4, wash: 0.6 }),
    tiles: patch(lib('roof_tiles'), { mean: [0.311, 0.086, 0.027], chroma: 0.55, tile: 2.6, wash: 0.9, dirt: 0.35 }),
    copper: patch(new S({ map: co.map, normalMap: co.normalMap, normalScale: sm(0.45, 1), roughness: 0.62, metalness: 0.1 }), { mean: [0.42, 0.42, 0.42], keep: lite ? 0.8 : 'mix(.8, .22, sk)', tile: 2.4, wash: 0.5, dirt: 0, patina: true }),
    glass: pane(new S({ roughness: 0.05, metalness: 0 }), false),
    shop: pane(new S({ roughness: 0.05, metalness: 0 }), true),
    sign: patch(new S({ map: yield* atlasSteps(an), roughness: 0.6, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), { sign: true }),
    grime: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    water: new S({ color: 0x28545a, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.8 }),
    jet: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  };
  // run-off below sills and cornices, multiplied onto the wall. uv.x metres along the wall, uv.y 1 at the source, colour r = 0..1 across, b = rust, alpha = strength
  M.grime.onBeforeCompile = s => { head(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 color; varying vec4 vGc;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGc = color;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvW2 = uv;').replace('vNw = objectNormal;', '');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vW2; varying vec4 vGc; uniform sampler2D tN;')
      .replace('#include <color_fragment>', 'float st = texture2D(tN, vec2(vW2.x / 2.3, vW2.y * .06 + vGc.g * .7)).g, ln = texture2D(tN, vec2(vW2.x / 6.1, .37)).r, sd = smoothstep(0., .12, vGc.r) * smoothstep(1., .88, vGc.r), v = 1. - vW2.y; float a = vGc.a * sd * (smoothstep(.30, .75, st) * pow(max(0., 1. - v / (.45 + .6 * ln)), .8) + .55 * exp(-v * 7.)); diffuseColor.rgb = mix(vec3(1.), mix(vec3(.50, .47, .43), vec3(.62, .33, .17), vGc.b), clamp(a * .8, 0., .75));'); };
  M.grime.customProgramCacheKey = () => 'lmgrime';
  for (const t of [as.map, as.normalMap, co.map, co.normalMap, M.lead.map, M.lead.normalMap, M.sign.map, tN.value]) sendOnce(t); // phones: not the bricks, two materials share their picture
  tick('rest'); makeMaterials.lap = lap; M.caster = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); for (const [k, v] of Object.entries(M)) v.name = 'lm-' + k;
  M.jet.onBeforeCompile = s => {
    s.uniforms.uTime = shared.uTime; s.uniforms.uNight = shared.uNight; s.uniforms.tN = tN;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 color; varying vec2 vJ; varying vec3 vK;')
      .replace('#include <project_vertex>', 'vJ = uv; vK = color.rgb; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); vec3 jd = normalize(mat3(modelViewMatrix) * normal), js = cross(jd, normalize(mvPosition.xyz)); mvPosition.xyz += js / max(length(js), .15) * (uv.x - .5) * 1.2 * color.r; gl_Position = projectionMatrix * mvPosition;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vJ; varying vec3 vK; uniform float uTime, uNight; uniform sampler2D tN;')
      .replace('#include <color_fragment>', `float t = vJ.y, ed = 1. - abs(vJ.x * 2. - 1.), sd = vK.b * 7.3, sp = uTime * mix(.55, .4, vK.g); float n1 = texture2D(tN, vec2(vJ.x * .13 + sd, t * .45 - sp)).g, n2 = texture2D(tN, vec2(vJ.x * .22 + sd * 1.7, t * 1.9 - sp * 2.6)).b;
        float body = smoothstep(.22 + .30 * t, .62 + .12 * t, n1 * .62 + n2 * .38), a = mix((.80 - .42 * t) * (.25 + .75 * body) * smoothstep(0., .55, ed), .20 * smoothstep(0., .9, ed) * (.35 + .65 * n1) * smoothstep(1., .55, t), vK.g); diffuseColor.a = a * smoothstep(0., .03, t);
        diffuseColor.rgb = mix(vec3(.34, .42, .46), vec3(.80, .85, .88), body * .8 + .2 * n2) * mix(1., .30, uNight);`);
  };
  // basins under running fountains are never still: two drifting layers of ripples
  M.water.onBeforeCompile = s => { s.uniforms.uTime = shared.uTime; s.uniforms.tN = tN; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform float uTime; uniform sampler2D tN;').replace('#include <normal_fragment_maps>', 'vec4 wa = texture2D(tN, vWp.xz * .55 + vec2(uTime * .05, uTime * .031)), wb = texture2D(tN, vWp.zx * .93 - vec2(uTime * .043, uTime * .06)); normal = normalize(normal + (viewMatrix * vec4((wa.r - wb.a) * .34, 0., (wa.a - wb.r) * .34, 0.)).xyz);'); };
  if (span) for (const [k, m] of Object.entries(M)) if (k !== 'caster') { const f = m.onBeforeCompile, key = m.customProgramCacheKey(), R = span(k).toFixed(1); m.onBeforeCompile = (s, r) => { f.call(m, s, r); s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', THREE.ShaderChunk.uv_vertex.replace(/_UV, 1 /g, `_UV * ${R}, 1 `)).replace(/(vW2|vJ) = uv;/g, `$1 = uv * ${R};`).replace('(uv.x - .5)', `(uv.x * ${R} - .5)`); }; m.customProgramCacheKey = () => `uv${R}:${key}`; }
  return M;
}
/** metres per texture tile */
export { RREG };
export { TILE } from './tile.js';
