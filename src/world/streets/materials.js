// Street materials. Ground shaders work in world metres (no uv unwrap): uv attribute = (kind, angle | tunnel metres), color = (centre, tint, spare, daylight).
import * as THREE from 'three';
import { free, sendOnce, sendNow, wipe } from '../../core/free.js';
import { RUN } from '../../core/device.js';
import { rng, hash2 } from './soup.js';
import { LABELS } from './raster.js';
import { buildField } from './field.js';
import { scanTextures } from './packtex.js';
import { HEAD, ASPHALT, YARD, PATCH, PAVING, PAVING_FN } from './ground_glsl.js';
import { inYard } from './yard.js';
import { embedded } from './surfaces.js'; import { pinkWalk, TRACK_GLSL } from './ground_places.js';
import { pavingZone, DARK_TUBE } from './zones.js';
import { now } from './pieces.js';
import { BASE } from '../../core/load.js';
import { buildWear, COLS } from './wear.js';
import { fuse } from './phone_mats.js';
let noise_ = null;
/** traffic and repairs (wear.js): the download starts with this module, a worker unpacks it beside the rest of the loading. Phones: unpacked it is 42 MB, and the race module already brings this file for its noise, long before the streets. There the download starts with the materials and the worker when the road field is there */
let file = null, early = null; const fetched = () => file ??= fetch(`${BASE}data/wear.bin`).then(r => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); });
const wear = () => early ??= (async () => { const b = await fetched(); file = null; return new Promise((ok, no) => { const w = new Worker(new URL('./wear_worker.js', import.meta.url), { type: 'module' }), end = f => e => { w.terminate(); f(e); }; w.onmessage = end(e => e.data.lane ? ok(e.data) : no(new Error(e.data.error))); w.onerror = end(e => no(new Error(e.message || 'wear worker'))); w.postMessage(b, [b]); }); })(); if (!RUN.lite) wear().catch(() => {});

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; }

/** tileable RGBA fractal value noise, 256 px; one copy for everybody (the wet mirror puts its puddles where the ground shader has them, see FINISH) */
export const noiseTexture = () => (noise_ ??= now(makeNoise()));
function* noiseSteps() { if (!noise_) { const t = yield* makeNoise(); noise_ ??= t; } return noise_; }
function* makeNoise() {
  const N = 256, d = new Uint8Array(N * N * 4), R = rng(7);
  for (let ch = 0; ch < 4; ch++) {
    const acc = new Float32Array(N * N); let amp = 1;
    for (const f of [4, 8, 16, 32, 64]) {
      const g = Float32Array.from({ length: f * f }, R), s = f / N;
      for (let y = 0; y < N; y++) { const v = y * s, j = v | 0, b = v - j, q = b * b * (3 - 2 * b), j1 = (j + 1) % f; for (let x = 0; x < N; x++) { const u = x * s, i = u | 0, a = u - i, p = a * a * (3 - 2 * a), i1 = (i + 1) % f; acc[y * N + x] += amp * ((g[j * f + i] * (1 - p) + g[j * f + i1] * p) * (1 - q) + (g[j1 * f + i] * (1 - p) + g[j1 * f + i1] * p) * q); } }
      amp *= 0.55; yield;
    }
    let lo = 1e9, hi = -1e9; for (const v of acc) { lo = Math.min(lo, v); hi = Math.max(hi, v); } for (let i = 0; i < N * N; i++) d[i * 4 + ch] = (acc[i] - lo) / (hi - lo) * 255;
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

const mapTexture = (data, W, H, format, srgb, aniso) => { const t = new THREE.DataTexture(data, W, H, format); t.unpackAlignment = 1; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };

/** Average ground colour per square metre for the distance mesh, from the surface labels and the zebra crossings. */
export function* farMap(ctx, zebras, steep, field) { // generator: yields between rows
  const { ground: G, city } = ctx, m = city.meta, s = 1, W = Math.round((m.x1 - m.x0) * s), H = Math.round((m.z1 - m.z0) * s), px = new Uint8Array(W * H * 4), R = G.labelled, k = G._rasterScale / s;
  // linear means of the close-up shaders, same order as LABELS; index 0 = building outlines and yards
  const LIN = [[0.20, 0.195, 0.183], ...LABELS.map(n => ({ wild: [0.084, 0.088, 0.042], paved: [0.208, 0.203, 0.191], grass: [0.064, 0.081, 0.021], pitch: [0.09, 0.17, 0.11], rail: [0.18, 0.155, 0.135], parking: [0.142, 0.141, 0.138], sidewalk: [0.165, 0.162, 0.156], pedestrian: [0.295, 0.257, 0.213], steps: [0.27, 0.25, 0.22], road: [0.118, 0.117, 0.115] })[n])];
  const LUT = new Uint8Array(4096), PAL = LIN.map(c => c.map(v => v * 4095 | 0)); for (let i = 0; i < 4096; i++) { const v = i / 4095; LUT[i] = Math.round(255 * (v < 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); }
  const lin = c => c.map(v => v * 4095 | 0), GARDEN = lin([0.082, 0.088, 0.045]), ROAD = LABELS.indexOf('road') + 1, AGE = Array.from({ length: 256 }, (_, i) => lin([0.056 + 0.125 * i / 255, 0.056 + 0.121 * i / 255, 0.057 + 0.113 * i / 255])), ZONE = { 1: lin([0.350, 0.288, 0.243]), 12: lin([0.230, 0.157, 0.124]), 3: lin([0.222, 0.216, 0.2]), 4: lin([0.235, 0.226, 0.205]), 6: lin([0.29, 0.28, 0.255]), 5: lin([0.345, 0.315, 0.26]), 9: lin([0.29, 0.278, 0.248]), 10: lin([0.142, 0.14, 0.135]), 11: lin([0.385, 0.354, 0.296]), 7: lin([0.16, 0.155, 0.143]), 8: lin([0.15, 0.147, 0.14]) }, PED = LABELS.indexOf('pedestrian') + 1, YARD = LABELS.indexOf('paved') + 1, zones = new Map(), zoneAt = (x, y) => { const q = (x >> 3) * 4096 + (y >> 3); let v = zones.get(q); if (!v) zones.set(q, v = ZONE[pavingZone(m.x0 + x, m.z0 + y)]); return v; }, RAIL = LABELS.indexOf('rail') + 1, SW = LABELS.indexOf('sidewalk') + 1, CS = [0.218, 0.21, 0.194].map(v => v * 4095 | 0), PINK = lin([0.224, 0.142, 0.119]);
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    let r = 0, g = 0, b = 0, n = 0, yard = PAL[YARD]; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const v = R ? G.label(x * k + i, y * k + j) : 10; let c = PAL[v]; if (v === ROAD) c = AGE[field.state[((y >> 1) * field.w2 + (x >> 1)) * 4]]; else if (v === SW) { const dx = m.x0 + x - 40, dz = (m.z0 + y - 60) * 1.1; if (pinkWalk(m.x0 + x, m.z0 + y)) c = PINK; else if (dx * dx + dz * dz < 389000) c = CS; } else if (v === RAIL && embedded(m.x0 + x, m.z0 + y)) c = PAL[2]; else if (v === PED) c = zoneAt(x, y); else if (v === YARD && !i && !j) c = yard = steep.at(m.x0 + x, m.z0 + y) > 0 ? GARDEN : PAL[YARD]; else if (v === YARD) c = yard; r += c[0]; g += c[1]; b += c[2]; n++; }
    px[o] = LUT[r / n | 0]; px[o + 1] = LUT[g / n | 0]; px[o + 2] = LUT[b / n | 0]; px[o + 3] = 255; if (x === W - 1) yield;
  }
  const paint = (x, z, c, a) => { const i = Math.floor((x - m.x0) * s), j = Math.floor((z - m.z0) * s); if (i < 0 || j < 0 || i >= W || j >= H) return; const o = (j * W + i) * 4; for (let q = 0; q < 3; q++) px[o + q] += (LUT[c[q] * 4095 | 0] - px[o + q]) * a; };
  for (const z of zebras) for (let u = -z.half + 0.5; u < z.half; u++) for (let v = -z.width / 2 + 0.5; v < z.width / 2; v++) paint(z.x + z.dir.x * u - z.dir.z * v, z.z + z.dir.z * u + z.dir.x * v, [0.5, 0.5, 0.48], 0.6);
  for (const p of city.surfaces.pitch) { const c = [[0.09, 0.2, 0.13], [0.27, 0.1, 0.065], [0.24, 0.23, 0.215]][hash2(p.ring[0][0], p.ring[0][1]) < 0.4 ? 0 : hash2(p.ring[0][0], p.ring[0][1]) < 0.7 ? 1 : 2], xs = p.ring.map(q => q[0]), zs = p.ring.map(q => q[1]); for (let x = Math.min(...xs) + 0.5; x < Math.max(...xs); x++) for (let z = Math.min(...zs) + 0.5; z < Math.max(...zs); z++) if (G.surfaceAt(x, z) === 'pitch') paint(x, z, c, 1); yield; }
  return mapTexture(px, W, H, THREE.RGBAFormat, true, 4);
}

/** Dressed limestone blocks: colour + normal, 4 x 4 m. */
function* ashlar(aniso, renderer) {
  const N = 1024, [c, g] = canvas(N, N), [hc, h] = canvas(N, N), R = rng(11), tall = [0.44, 0.31, 0.55, 0.38, 0.27, 0.48, 0.34, 0.62, 0.30, 0.31], total = tall.reduce((a, b) => a + b), rows = tall.length; // heights of the courses, about metres (the tile is 4 m)
  g.fillStyle = '#8f897c'; g.fillRect(0, 0, N, N); h.fillStyle = '#4c4c4c'; h.fillRect(0, 0, N, N);
  for (let r = 0, y0 = 0; r < rows; r++) {
    const rh = tall[r] / total * N, y = y0; y0 += rh;
    const n = Math.round(4 / (tall[r] * (1.5 + R() * 0.5))), w = Array.from({ length: n }, () => 0.5 + R() * 1.1), sum = w.reduce((a, b) => a + b); let x = (R() * 0.5) * N / n; const x00 = x;
    for (let i = 0; i < n; i++) {
      const bw = w[i] / sum * N, cut = rh > 105 && R() < 0.22 ? 0.4 + R() * 0.2 : 0; for (const [q0, q1] of cut ? [[0, cut], [cut, 1]] : [[0, 1]]) { const L = 158 + R() * 44, warm = 3 + R() * 9, tx = R() * 6.28, lean = 10 + R() * 26, yy = y + q0 * rh, bh = (q1 - q0) * rh; for (const off of [0, -N]) {
        g.fillStyle = `rgb(${L},${L - 4 - warm * 0.4},${L - 14 - warm})`; g.beginPath(); g.roundRect(x + off + 1.4, yy + 1.4, bw - 2.8, bh - 2.8, 2.5); g.fill();
        const cx = x + off + bw / 2, cy = yy + bh / 2, q = Math.max(bw, bh) / 2, lg = h.createLinearGradient(cx - Math.cos(tx) * q, cy - Math.sin(tx) * q, cx + Math.cos(tx) * q, cy + Math.sin(tx) * q); lg.addColorStop(0, `rgb(${[0, 0, 0].fill(Math.round(128 - lean))})`); lg.addColorStop(1, `rgb(${[0, 0, 0].fill(Math.round(128 + lean))})`); h.fillStyle = lg; h.beginPath(); h.roundRect(x + off + 1.4, yy + 1.4, bw - 2.8, bh - 2.8, 2.5); h.fill();
      } } x += bw;
    } void x00; yield;
  }
  for (let i = 0; i < 26000; i++) { if (i % 400 === 0) yield; const x = R() * N, y = R() * N, r = 0.6 + R() * R() * 2.8, d = R() < 0.55; g.fillStyle = d ? `rgba(60,54,44,${0.05 + R() * 0.1})` : `rgba(255,250,235,${0.04 + R() * 0.08})`; g.beginPath(); g.ellipse(x, y, r * (1 + R()), r, R() * 3, 0, 7); g.fill(); }
  for (let i = 0; i < 32000; i++) { if (i % 400 === 0) yield; const x = R() * N, y = R() * N, r = i < 2600 ? 5 + R() * 10 : 0.8 + R() * R() * 4, a = R() * 3.14; h.fillStyle = R() < 0.5 ? `rgba(0,0,0,${0.05 + R() * 0.1})` : `rgba(255,255,255,${0.04 + R() * 0.08})`; for (const ox of x < 9 ? [0, N] : x > N - 9 ? [0, -N] : [0]) { h.beginPath(); h.ellipse(x + ox, y, r * 1.8, r * 0.7, a, 0, 7); h.fill(); } } // tooled, uneven faces
  for (let i = 0; i < 40; i++) { const x = R() * N, w = 6 + R() * 30, G = g.createLinearGradient(0, 0, 0, N); G.addColorStop(0, 'rgba(50,46,38,0)'); G.addColorStop(R() * 0.5 + 0.2, `rgba(50,46,38,${R() * 0.16})`); G.addColorStop(1, 'rgba(50,46,38,0)'); g.fillStyle = G; g.fillRect(x, 0, w, N); }
  yield; const map = new THREE.CanvasTexture(c), H = h.getImageData(0, 0, N, N).data; wipe(hc); yield; const nd = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) { const up = ((y + N - 1) % N) * N, dn = ((y + 1) % N) * N, r = y * N; if (y % 32 === 0) yield; for (let x = 0; x < N; x++) { const dx = (H[(r + (x + N - 1) % N) * 4] - H[(r + (x + 1) % N) * 4]) / 90, dy = (H[(dn + x) * 4] - H[(up + x) * 4]) / 90, l = 127.5 / Math.sqrt(dx * dx + dy * dy + 1), o = (r + x) * 4; nd[o] = dx * l + 127.5; nd[o + 1] = dy * l + 127.5; nd[o + 2] = l + 127.5; nd[o + 3] = 255; } }
  yield; const nc = canvas(N, N); nc[1].putImageData(new ImageData(new Uint8ClampedArray(nd.buffer), N, N), 0, 0); free(H, nd); const nor = new THREE.CanvasTexture(nc[0]);
  map.colorSpace = THREE.SRGBColorSpace; for (const t of [map, nor]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; } sendNow(renderer, map); yield; sendNow(renderer, nor); return { map, normalMap: nor };
}

// ---------------------------------------------------------------- decal atlas, regions in pixels [x, y, w, h]; the last 512 rows (cast iron, tactile slabs) have a relief map as well
const IRON = 1280;
export const AT = { fill: [8, 8, 48, 48], voda: [0, IRON, 512, 512], kanal: [512, IRON, 512, 512], cover: [1024, IRON, 256, 256], drain: [1280, IRON, 256, 256], lid: [1024, IRON + 256, 256, 256], valve: [1280, IRON + 256, 256, 256], tactile: [1536, IRON, 512, 512], BUS: [0, 256, 512, 256], STOP: [512, 256, 512, 256], VLAK: [1024, 256, 512, 256], GARAZA: [512, 0, 512, 256], SKOLA: [1024, 0, 512, 256], LIMIT: [1792, 768, 256, 512], T35: [1536, 0, 256, 512], DANGER: [1792, 0, 256, 512], T: [0, 512, 256, 512], L: [256, 512, 256, 512], R: [512, 512, 256, 512], LT: [768, 512, 256, 512], TR: [1024, 512, 256, 512], LR: [1280, 512, 256, 512], LTR: [1536, 512, 256, 512], P: [1792, 512, 256, 256], ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map(n => [`D${n}`, [(n - 1) * 192, 1024, 192, 256]])) };
const ATLAS_H = 1792;
function* decalAtlas(aniso, renderer) {
  const W = 2048, H = ATLAS_H, [c, g] = canvas(W, H), R = rng(23), base = {};
  const reg = (k, col, fn) => { const [x, y, w, h] = AT[k]; base[k] = col; g.save(); g.beginPath(); g.rect(x + 1, y + 1, w - 2, h - 2); g.clip(); g.translate(x, y); fn(w, h); g.restore(); };
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); base.fill = [255, 255, 255];
  // ---- cast iron. Every shape goes to the colour sheet and to a height sheet (black = low), from which the relief is derived
  const [hc, h] = canvas(W, 512); h.fillStyle = '#404040'; h.fillRect(0, 0, W, 512); const both = (k, col, fn) => { reg(k, col, (w, q) => fn(g, false, w, q)); const [x, y, w, q] = AT[k]; h.save(); h.beginPath(); h.rect(x + 1, y - IRON + 1, w - 2, q - 2); h.clip(); h.translate(x, y - IRON); fn(h, true, w, q); h.restore(); };
  const tone = (c, hi, col, height) => { c.fillStyle = c.strokeStyle = hi ? `rgb(${height},${height},${height})` : col; }, disc = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }, ring = (c, x, y, r, w) => { c.lineWidth = w; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); };
  const arc = (c, t, r, a0, up) => { c.font = '900 40px Arial, Helvetica, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; const w = [...t].map(q => c.measureText(q).width + 5), sum = w.reduce((a, b) => a + b); let a = a0 - (up ? 1 : -1) * sum / 2 / r; [...t].forEach((q, i) => { a += (up ? 1 : -1) * w[i] / 2 / r; c.save(); c.translate(256 + Math.cos(a) * r, 256 + Math.sin(a) * r); c.rotate(a + (up ? Math.PI / 2 : -Math.PI / 2)); c.fillText(q, 0, 0); c.restore(); a += (up ? 1 : -1) * w[i] / 2 / r; }); };
  const REC = '#262423', TOP = '#67625b', MID = '#43403b', BODY = [70, 67, 62];
  /** thin rust in the gap between lid and frame, in patches: on a square lid along its sides, on a round one along the ring of radius r */
  const rust = (k, n, r) => reg(k, base[k], w => { const m = w / 2, f = R() * 6.28; for (let i = 0; i < n; i++) { const a = R() * 6.28; if (Math.sin(a * 2 + f) + Math.sin(a * 5 + f * 3) * 0.6 < 0.15) continue; const q = r + (R() - 0.5) * w * 0.035, c = Math.cos(a), s = Math.sin(a), l = k === 'cover' || k === 'lid' || k === 'drain' ? 1 / Math.max(Math.abs(c), Math.abs(s)) : 1; g.fillStyle = `rgba(${88 + R() * 16 | 0},${56 + R() * 8 | 0},36,${0.10 + 0.22 * R()})`; g.beginPath(); g.ellipse(m + c * q * l, m + s * q * l, w * (0.006 + 0.016 * R()), w * (0.004 + 0.007 * R()), a + 1.57, 0, 7); g.fill(); } });
  const round = (k, word, mid, star) => both(k, BODY, (c, hi) => {
    tone(c, hi, '#57534c', 92); disc(c, 256, 256, 250); tone(c, hi, '#3b3834', 84); ring(c, 256, 256, 247, 7); // mortar collar
    tone(c, hi, MID, 150); disc(c, 256, 256, 226); tone(c, hi, '#141210', 10); ring(c, 256, 256, 204, 7); tone(c, hi, REC, 105); disc(c, 256, 256, 199); tone(c, hi, TOP, 175); ring(c, 256, 256, 194, 8); ring(c, 256, 256, 134, 7); arc(c, word, 164, -Math.PI / 2, true); arc(c, 'RIJEKA', 164, Math.PI / 2, false); disc(c, 256 - 164, 256, 9); disc(c, 256 + 164, 256, 9);
    c.save(); c.beginPath(); c.arc(256, 256, 128, 0, 7); c.clip(); if (star) for (let i = 0; i < 12; i++) { c.save(); c.translate(256, 256); c.rotate(i * Math.PI / 6); for (let r = 58; r < 128; r += 23) c.fillRect(r, -r * 0.13, 15, r * 0.26); c.restore(); } else for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) { c.save(); c.translate(256 + x * 23, 256 + y * 23); c.rotate((x + y) % 2 ? 0.785 : -0.785); c.fillRect(-9, -3.5, 18, 7); c.restore(); } c.restore();
    tone(c, hi, REC, 105); disc(c, 256, 256, 47); tone(c, hi, TOP, 175); ring(c, 256, 256, 44, 5); c.font = '900 34px Arial, Helvetica, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(mid, 256, 258); tone(c, hi, '#0d0c0b', 0); for (const a of [0.6, 3.74]) { c.beginPath(); c.roundRect(256 + Math.cos(a) * 100 - 11, 256 + Math.sin(a) * 100 - 7, 22, 14, 5); c.fill(); } });
  yield; round('voda', 'VODOVOD', 'V', false); yield; round('kanal', 'KANALIZACIJA', 'K', true);
  const square = (k, t, col) => both(k, BODY, (c, hi) => { tone(c, hi, '#55514a', 92); c.fillRect(3, 3, 250, 250); tone(c, hi, col[0], 150); c.fillRect(14, 14, 228, 228); tone(c, hi, '#12100e', 8); c.lineWidth = 5; c.strokeRect(27, 27, 202, 202); tone(c, hi, col[1], 110); c.fillRect(31, 31, 194, 194); tone(c, hi, col[2], 172); for (let y = 0; y < 11; y++) for (let x = 0; x < 11; x++) { if (y > 3 && y < 7 && x > 1 && x < 9) continue; c.save(); c.translate(43 + x * 17, 43 + y * 17); c.rotate((x + y) % 2 ? 0.785 : -0.785); c.fillRect(-6, -2.5, 12, 5); c.restore(); } c.font = '900 36px Arial, Helvetica, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, 128, 130); });
  yield; square('cover', 'EL', ['#45403a', '#292523', '#69625a']); square('lid', 'TK', [MID, REC, TOP]); rust('cover', 260, 101); rust('lid', 120, 101); rust('voda', 200, 206); rust('kanal', 200, 206);
  yield; both('drain', [66, 58, 52], (c, hi) => { tone(c, hi, '#4d4a44', 90); c.fillRect(2, 2, 252, 252); tone(c, hi, '#45413b', 140); c.fillRect(12, 12, 232, 232); tone(c, hi, '#050505', 0); c.fillRect(24, 24, 208, 208); tone(c, hi, '#625d56', 150); for (let i = 0; i <= 8; i++) c.fillRect(24 + i * 24.6 - 0, 24, 11, 208); c.fillRect(24, 122, 208, 12); c.fillRect(24, 70, 208, 6); c.fillRect(24, 180, 208, 6); });
  yield; both('valve', BODY, (c, hi) => { tone(c, hi, '#5a564f', 95); disc(c, 128, 128, 122); tone(c, hi, MID, 150); disc(c, 128, 128, 92); tone(c, hi, '#141210', 10); ring(c, 128, 128, 74, 6); tone(c, hi, REC, 110); disc(c, 128, 128, 70); tone(c, hi, TOP, 172); c.font = '900 46px Arial, Helvetica, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('VODA', 128, 130, 116); });
  yield; both('tactile', [172, 161, 137], (c, hi) => { tone(c, hi, '#aca189', 110); c.fillRect(0, 0, 512, 512); if (!hi) for (let i = 0; i < 4; i++) { c.fillStyle = `rgba(90,80,60,${0.03 + 0.05 * R()})`; c.fillRect((i % 2) * 256, (i >> 1) * 256, 256, 256); } tone(c, hi, '#5f574a', 60); c.fillRect(0, 254, 512, 4); c.fillRect(254, 0, 4, 512); for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) for (const [r, v, col] of [[14, 135, '#a89d80'], [11.5, 175, '#b5ab90'], [9, 200, '#bdb399']]) { tone(c, hi, col, v); disc(c, 21.3 + x * 42.67, 21.3 + y * 42.67, r); } });
  // grime in the low parts, bright wear on the high ones
  yield; { const X = g.getImageData(0, IRON, W, 512), D = X.data; yield; const Q = h.getImageData(0, 0, W, 512).data; for (let i = 0; i < D.length; i += 4) { if (i % 262144 === 0) yield; if (D[i + 3] < 200) continue; const v = Q[i] / 255, k = (0.72 + 0.5 * v) * (0.9 + 0.2 * R()); D[i] *= k; D[i + 1] *= k; D[i + 2] *= k; } g.putImageData(X, 0, IRON); free(D, Q); }
  yield; const HD = h.getImageData(0, 0, W, 512).data; wipe(hc); const nd = new Uint8Array(W * 512 * 4); for (let y = 0; y < 512; y++) { const up = Math.max(0, y - 1) * W, dn = Math.min(511, y + 1) * W, r = y * W; if (y % 16 === 0) yield; for (let x = 0; x < W; x++) { const dx = (HD[(r + (x ? x - 1 : 0)) * 4] - HD[(r + (x < W - 1 ? x + 1 : x)) * 4]) / 95, dy = (HD[(dn + x) * 4] - HD[(up + x) * 4]) / 95, l = 127.5 / Math.sqrt(dx * dx + dy * dy + 1), o = ((511 - y) * W + x) * 4; nd[o] = dx * l + 127.5; nd[o + 1] = dy * l + 127.5; nd[o + 2] = HD[(r + x) * 4]; nd[o + 3] = 255; } }
  free(HD); const relief = new THREE.DataTexture(nd, W, 512); relief.magFilter = THREE.LinearFilter; relief.minFilter = THREE.LinearMipmapLinearFilter; relief.generateMipmaps = true; relief.anisotropy = aniso; relief.needsUpdate = true; sendNow(renderer, relief);
  const white = [255, 255, 255]; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let n = 1; n <= 8; n++, yield) reg(`D${n}`, white, (w, h) => { g.fillStyle = '#fff'; g.font = '900 250px Arial, Helvetica, sans-serif'; g.save(); g.translate(w / 2, h / 2 + 12); g.scale(1.15, 1.2); g.fillText(String(n), 0, 0); g.restore(); });
  for (const [k, t] of [['BUS', 'BUS'], ['STOP', 'STOP'], ['VLAK', 'VLAK']]) reg(k, white, (w, h) => { g.fillStyle = '#fff'; g.font = '900 210px Arial, Helvetica, sans-serif'; g.save(); g.translate(w / 2, h / 2 + 10); const mw = g.measureText(t).width; g.scale((w - 36) / mw, 1.3); g.fillText(t, 0, 0); g.restore(); });
  reg('GARAZA', white, (w, h) => { g.fillStyle = '#fff'; g.font = '900 210px Arial, Helvetica, sans-serif'; g.save(); g.translate(w / 2, h / 2 + 20); g.scale((w - 36) / g.measureText('GARAŽA').width, 1); g.fillText('GARAŽA', 0, 0); g.restore(); }); // lower than BUS: the hook of the Ž needs room
  reg('SKOLA', white, (w, h) => { g.fillStyle = '#fff'; g.font = '900 210px Arial, Helvetica, sans-serif'; g.save(); g.translate(w / 2, h / 2 + 20); g.scale((w - 36) / g.measureText('ŠKOLA').width, 1); g.fillText('ŠKOLA', 0, 0); g.restore(); });
  reg('P', white, (w, h) => { g.fillStyle = '#fff'; g.font = '900 230px Arial, Helvetica, sans-serif'; g.fillText('P', w / 2, h / 2 + 12); });
  // arrows, 2 m wide x 5 m long cells (128 px/m across, 102 px/m along), tip at the top
  const stem = (x, y0, y1) => g.fillRect(x - 10, y1, 20, y0 - y1), head = (x, y) => { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 38, y + 150); g.lineTo(x - 38, y + 150); g.closePath(); g.fill(); };
  const side = (x, y, d) => { g.beginPath(); g.moveTo(x - 10 * d, y + 150); g.lineTo(x - 10 * d, y + 60); g.quadraticCurveTo(x - 10 * d, y - 4, x + 34 * d, y - 26); g.lineTo(x + 34 * d, y - 78); g.lineTo(x + 92 * d, y + 8); g.lineTo(x + 34 * d, y + 86); g.lineTo(x + 34 * d, y + 34); g.quadraticCurveTo(x + 10 * d, y + 40, x + 10 * d, y + 84); g.lineTo(x + 10 * d, y + 150); g.closePath(); g.fill(); };
  const A = { T: () => { stem(128, 500, 140); head(128, 10); }, L: () => { stem(150, 500, 230); side(150, 90, -1); }, R: () => { stem(106, 500, 230); side(106, 90, 1); }, LT: () => { stem(150, 500, 140); head(150, 10); side(150, 230, -1); }, TR: () => { stem(106, 500, 140); head(106, 10); side(106, 230, 1); }, LR: () => { stem(128, 500, 230); side(128, 90, -1); side(128, 90, 1); }, LTR: () => { stem(128, 500, 140); head(128, 10); side(128, 230, -1); side(128, 230, 1); } };
  for (const k in A) reg(k, white, () => { g.fillStyle = '#fff'; A[k](); });
  // signs painted on the road, drawn out for a low eye: laid 2.5 times as long as wide. Red and black are in the picture, the vertex colour stays white
  const RED = [170, 40, 32], red = 'rgb(170,40,32)', oval = (x, y, a, b) => { g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); }, tri = (x, y0, y1, w) => { g.beginPath(); g.moveTo(x, y0); g.lineTo(x + w, y1); g.lineTo(x - w, y1); g.closePath(); g.fill(); };
  const worn = n => { g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < n; i++) { g.fillStyle = `rgba(0,0,0,${0.25 + 0.6 * R()})`; g.beginPath(); g.ellipse(R() * 256, R() * 512, 1.5 + R() * R() * 9, 3 + R() * R() * 26, (R() - 0.5) * 0.5, 0, 7); g.fill(); } g.globalCompositeOperation = 'source-over'; };
  yield; reg('T35', RED, () => { g.fillStyle = red; oval(128, 256, 122, 250); g.fillStyle = '#fff'; oval(128, 256, 97, 199); g.fillStyle = '#16171a'; g.font = '900 80px Arial, Helvetica, sans-serif'; g.save(); g.translate(128, 262); const mw = g.measureText('3,5 t').width; g.scale(158 / mw, 2.35); g.fillText('3,5 t', 0, 0); g.restore(); worn(170); });
  yield; reg('LIMIT', RED, () => { g.fillStyle = red; oval(128, 256, 122, 250); g.fillStyle = '#fff'; oval(128, 256, 94, 193); g.fillStyle = '#16171a'; g.font = '900 100px Arial, Helvetica, sans-serif'; g.save(); g.translate(128, 264); g.scale(128 / g.measureText('50').width, 2.6); g.fillText('50', 0, 0); g.restore(); worn(170); });
  // our own motif: the front of a rail car, seen head on
  yield; reg('DANGER', RED, () => { g.fillStyle = red; tri(128, 6, 504, 122); g.fillStyle = '#fff'; tri(128, 118, 462, 84); g.fillStyle = '#16171a'; g.beginPath(); g.roundRect(94, 268, 68, 150, [22, 22, 8, 8]); g.fill(); g.fillRect(84, 434, 88, 12); g.fillStyle = '#fff'; g.fillRect(103, 296, 21, 52); g.fillRect(132, 296, 21, 52); oval(107, 390, 6, 13); oval(149, 390, 6, 13); worn(150); });
  // colour bleed into transparent pixels, so mip levels keep clean edges
  yield; const im = g.getImageData(0, 0, W, H), d = im.data; wipe(c); for (const k in AT) { yield; const [x, y, w, h] = AT[k], b = base[k]; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const o = (j * W + i) * 4; if (d[o + 3] < 8) { d[o] = b[0]; d[o + 1] = b[1]; d[o + 2] = b[2]; d[o + 3] = 0; } } }
  yield; const flip = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++, y % 256 ? 0 : yield) flip.set(d.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
  const t = new THREE.DataTexture(flip, W, H); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; free(d); return { map: sendNow(renderer, t), relief };
}
/** atlas region -> [u0, v0, u1, v1], v0 = bottom edge */
export const atUV = k => { const [x, y, w, h] = AT[k], e = 1.5; return [(x + e) / 2048, 1 - (y + h - e) / ATLAS_H, (x + w - e) / 2048, 1 - (y + e) / ATLAS_H]; };

function fenceTexture() { const [c, g] = canvas(128, 128); g.strokeStyle = '#9aa09c'; g.lineWidth = 3; for (let i = -4; i <= 8; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 128, 128); g.moveTo(i * 32, 0); g.lineTo(i * 32 - 128, 128); g.stroke(); } const d = new Uint8Array(g.getImageData(0, 0, 128, 128).data.buffer); for (let i = 0; i < d.length; i += 4) { d[i] = 0x9a; d[i + 1] = 0xa0; d[i + 2] = 0x9c; } /* the same grey in the holes too, or the small mip levels turn black */ const t = new THREE.DataTexture(d, c.width, c.height, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; return t; }

// ---------------------------------------------------------------- shaders
const VS_HEAD = 'varying vec3 vP; varying vec3 vNw; varying vec2 vG; varying vec4 vC;\n';
// Lamp light in tunnels: a pool every 9 m. In the underpass of DARK_TUBE there are no ceiling lamps: only a weak even light, tuned here
const D3 = v => v.toFixed(5), TUBE_LIGHT = 'vec3(1.,.84,.66)*.17', TUBE = `float darkTube(vec3 p){ vec2 q=p.xz-vec2(${D3(DARK_TUBE.x)},${D3(DARK_TUBE.z)}), d=vec2(${D3(DARK_TUBE.dx)},${D3(DARK_TUBE.dz)}); return step(abs(dot(q,vec2(-d.y,d.x))),${D3(DARK_TUBE.side + 0.6)})*(1.-smoothstep(${D3(DARK_TUBE.half)},${D3(DARK_TUBE.half + 2)},abs(dot(q,d)))); }\nvec3 tubeLight(vec3 p, float night){ float in_=max(0.,${D3(DARK_TUBE.half - 0.4)}-abs(dot(p.xz-vec2(${D3(DARK_TUBE.x)},${D3(DARK_TUBE.z)}),vec2(${D3(DARK_TUBE.dx)},${D3(DARK_TUBE.dz)})))); return ${TUBE_LIGHT}+vec3(.92,.92,.97)*.235*exp(-in_*.28)*(1.-night); } /* daylight reaches a few metres in from the mouths, or the road would turn dark along a ruled line */\n`;
const GROUND_VS = s => { s.vertexShader = (VS_HEAD + s.vertexShader).replace('#include <begin_vertex>', '#include <begin_vertex>\n vP = position; vNw = normal; vG = uv; vC = color;'); };
export const LAMPS = 14; // street lamps mirrored in wet ground, nearest first; filled by streets.js
const lampU = { uLamp: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) }, uLampC: { value: Array.from({ length: LAMPS }, () => new THREE.Vector3(1, 0.74, 0.45)) }, uLampN: { value: 0 } };
const FS_HEAD = `${TUBE}#define LAMPS ${LAMPS}
varying vec3 vP; varying vec3 vNw; varying vec2 vG; varying vec4 vC;
uniform sampler2D tN; uniform float uWet, uPuddle, uRain, uTime, uNight; uniform vec4 uLamp[LAMPS]; uniform vec3 uLampC[LAMPS]; uniform int uLampN;
float lum(vec3 c){ return dot(c, vec3(.3,.59,.11)); }
vec3 nmap(vec4 t, float k){ vec3 n = t.xyz*2.-1.; return vec3(n.x*k, 0., -n.y*k); }
// raindrop rings
vec2 ripple(vec2 p){ vec2 g=vec2(0.); for(int i=0;i<2;i++){ vec2 q=p*(5.+float(i)*2.3)+float(i)*7.7, c=floor(q), f=fract(q)-.5; vec4 h=textureLod(tN,(c+.5)/256.*37.,0.); vec2 o=(h.xy-.5)*.5; float t=fract(uTime*(.9+h.z*.5)+h.w*7.), d=length(f-o), w=smoothstep(.09,.0,abs(d-t*.45))*(1.-t); g+=(f-o)/max(d,.01)*w; } return g; }
`;
// variables a shader body must set: vec3 alb; float rgh; vec3 bump (world tangent offset); float porous
const FINISH = `
  float wetK = uWet * vC.a * dryK; float flat_ = smoothstep(.985,.9985,vNw.y);
  // standing water, level uPuddle: the same pattern and limits as PUDDLE_GLSL in env/puddles.js, which draws the mirror image and splashes. It outlives the wet film; on a dry road the mirror does all of it (on low quality this shader does)
  float pudS = (1.-uPuddle)*.17, pud = smoothstep(.545+pudS,.625+pudS, n2.b*.55 + n1.b*.39 + n3.b*.06 + pudBias*1.35) * flat_ * smoothstep(0.,.12,uPuddle) * smoothstep(0.,.5,vC.a) * (1.-smoothstep(.3,.8,soak)); // none on earth: the mirror (env/wetmirror.js) and the splashes leave it out as well
#ifdef LOWQ
  pud *= dryK; alb *= mix(1.,.55,pud*(1.-wetK));
#else
  pud *= smoothstep(.1,.6,wetK);
#endif
  alb *= mix(1., mix(.58,.32,porous), wetK*(1.-pud*.15)); float film = mix(.09,.24,smoothstep(.35,.7,n2.g*.6+n2.r*.4))*mix(.62,1.,smoothstep(.5,.85,porous)); film = mix(film, .70, soak); rgh = mix(rgh, film, wetK*.94); rgh = mix(rgh, .08, pud); bump *= (1.-pud)*(1.-wetK*mix(.72,.15,soak));
  // rings are about 2 cm wide: gone before they get smaller than a pixel, otherwise they sparkle
  vec2 fp = fwidth(vP.xz); bump *= 1.-wetK*.92*smoothstep(.02,.09,max(fp.x,fp.y)); // wet relief smaller than a pixel would glitter under the lamps
  vec3 dN_ = fwidth(vNw+bump*.35); float glint = min(.12, .5*dot(dN_,dN_)); float seen = 1.-smoothstep(.004,.013,max(fp.x,fp.y));
  if (uRain*wetK*seen > .02) bump.xz += ripple(vP.xz) * .16 * uRain * (pud*.8+.08) * seen;
  diffuseColor.rgb = alb;`;
function groundMaterial(name, uniforms, body, shared, low = false, opts = {}, deep = false, fn = '') {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, ...opts }); mat.name = `streets-${name}`;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms, { uWet: shared.uWet, uPuddle: shared.uPuddle ?? { value: 0 }, uRain: shared.uRain, uTime: shared.uTime, uNight: shared.uNight }, lampU); GROUND_VS(s);
    s.vertexShader = s.vertexShader.replace(VS_HEAD, `${VS_HEAD}attribute vec4 color;\n`);
    s.fragmentShader = ((low ? '#define LOWQ\n' : '') + (deep ? '#define PARALLAX\n' : '') + FS_HEAD + (uniforms.tS ? 'precision highp sampler2DArray;\n' : '') + Object.keys(uniforms).filter(k => k !== 'tN').map(k => `uniform ${k === 'tS' || k === 'tT' ? 'sampler2DArray' : k === 'tFrame' || k === 'tRow' || k === 'tPole' ? 'highp sampler2D' : 'sampler2D'} ${k};`).join('\n') + (uniforms.tS ? HEAD : '') + (name === 'paving' ? PAVING_FN : '') + fn + '\n' + s.fragmentShader)
      .replace('#include <map_fragment>', `vec4 n1=texture2D(tN,vP.xz*.0047), n2=texture2D(tN,vP.zx*.0390), n3=texture2D(tN,vP.xz*.31); vec3 alb=vec3(.2), bump=vec3(0.); float rgh=.9, porous=1., pudBias=0., dryK=1., soak=0.;\n${body}\n${FINISH}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rgh,.03,1.);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix*vec4(normalize(normalize(vNw)+bump),0.)).xyz); { vec3 dn = fwidth(normal); roughnessFactor = min(1., sqrt(roughnessFactor*roughnessFactor + min(.3, .6*dot(dn,dn)))); }')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        if(uLampN>0 && uWet*vC.a>.05){ vec3 Vw=normalize(cameraPosition-vP), Nw=normalize(vec3(vNw.x,vNw.y,vNw.z)+vec3(bump.x,0.,bump.z)*.35); float nv=max(dot(Nw,Vw),.03), al=${name === 'paving' ? 'mix(.0055,.0015,pud)' : 'mix(.0032,.0012,pud)'}+glint, F0=.02; vec3 sum=vec3(0.);
          for(int i=0;i<LAMPS;i++){ if(i>=uLampN) break; vec3 Dl=uLamp[i].xyz-vP; float d2=dot(Dl,Dl); Dl*=inversesqrt(d2); vec3 Hl=normalize(Vw+Dl); float nh=max(dot(Nw,Hl),0.), nl=max(dot(Nw,Dl),0.), q=nh*nh*(al-1.)+1., F=F0+(1.-F0)*pow(1.-max(dot(Vw,Hl),0.),5.); sum+=uLampC[i]*uLamp[i].w*F*al/(q*q)*nl/(nl*nv*4.+.08)/(d2+30.); }
          sum*=wetK*(1.-.92*soak*(1.-pud)); reflectedLight.directSpecular += ${name === 'paving' ? 'min(sum,vec3(.9))' : 'sum*.40/(.40+max(sum.r,max(sum.g,sum.b)))'}; }
        #ifdef FINE
        // Sparse stone facets, attenuated before the grain gets sub-pixel.
        // Modulate the actual lit surface, so sparkle cannot survive in shadow.
        float facet = smoothstep(.60,.82, d.a*.57 + n3.r*.43) * (1.-smoothstep(.007,.045,px));
        float skim = 1.-smoothstep(.10,.62,dot(normalize(cameraPosition-vP),vNw));
        reflectedLight.directSpecular *= 1. + facet * skim * 2.4 * (1.-wetK);
        reflectedLight.directDiffuse *= 1. + facet * skim * .15 * (1.-wetK);
        #endif
        { float day=vC.a; if(day<.995){ reflectedLight.indirectDiffuse*=day; reflectedLight.directDiffuse*=day; reflectedLight.indirectSpecular*=day; reflectedLight.directSpecular*=day; float c=abs(fract(vG.y/9.)-.5)*9.; reflectedLight.indirectDiffuse += alb*mix(vec3(1.,.72,.4)*(1.-day)*(.35+1.5*exp(-c*c*.10)),tubeLight(vP,uNight),darkTube(vP)); } }`);
  };
  mat.customProgramCacheKey = () => `streets-${name}${low ? 'L' : ''}${deep ? 'P' : ''}`; return mat;
}

/** Rock on steep ground: the photo of the rock faces, from three sides, with its relief */
const ROCK_SIDE = `const vec3 rkW=vec3(.3,.59,.11);
  // one side of the rock photo, 5 m wide: light and dark (1 = mean), the same photo three times larger and turned against the repeat, and its relief along the two axes of the side
  void rkPl(vec2 u, vec2 gx, vec2 gy, float w, float m, vec3 T, vec3 B, inout float g, inout float s, inout vec3 b){ u*=.2; gx*=.2; gy*=.2; const mat2 R=mat2(.34,.13,-.13,.34); float f=dot(textureGrad(tR,u,gx,gy).rgb,rkW)/m, l=1.;
#ifndef ROCKLOW
    l=dot(textureGrad(tR,R*u+vec2(.31,.77),R*gx,R*gy).rgb,rkW)/m;
#endif
    g+=w*f*mix(1.,l,.55); s+=w*f;
#ifndef ROCKLOW
    vec2 N=textureGrad(tRn,u,gx,gy).xy*2.-1.; b+=w*(T*N.x+B*N.y)*.95;
#endif
  }
  // Pale karst limestone on steep ground: the photo laid on from three sides, so that no slope smears it; dark water and a little rust run down from above. ledge: where earth and grass can hold; crisp: light and dark of the photo, for the edge of the grass
  vec3 rockSide(vec3 p, vec3 n, out float ledge, out vec3 bp, out float crisp){
    vec3 fc=cross(dFdx(p),dFdy(p)); fc*=sign(dot(fc,n))/max(length(fc),1e-9); vec3 a=abs(normalize(n+fc*1.5)), w=vec3(a.x,a.y*.92,a.z); w*=w; w*=w*w; w/=w.x+w.y+w.z; w*=step(vec3(.05),w); w/=w.x+w.y+w.z;
    vec4 e=texture2D(tN,vec2(p.x-p.z*.7,p.y*2.2)*.0083), f=texture2D(tN,vec2(p.x+p.z,p.y*1.6+p.x*.3)*.047); vec3 q=p+(e.gbr-.5)*2.6, dx=dFdx(q), dy=dFdy(q); // slightly bent: the repeat does not line up
    float m=max(dot(textureLod(tR,vec2(.5),20.).rgb,rkW),.01), g=0.; crisp=0.; bp=vec3(0.);
    if(w.z>0.) rkPl(q.xy,dx.xy,dy.xy,w.z,m,vec3(1.,0.,0.),vec3(0.,1.,0.),g,crisp,bp); if(w.x>0.) rkPl(q.zy+vec2(2.3,0.),dx.zy,dy.zy,w.x,m,vec3(0.,0.,1.),vec3(0.,1.,0.),g,crisp,bp); if(w.y>0.) rkPl(q.xz+vec2(0.,3.1),dx.xz,dy.xz,w.y,m,vec3(1.,0.,0.),vec3(0.,0.,1.),g,crisp,bp);
    bp-=n*dot(bp,n); ledge=smoothstep(.50,.70,f.g*.6+e.b*.4);
    vec3 c=mix(vec3(1.05,1.,.90),vec3(.96,.99,1.04),smoothstep(.3,.7,e.g*.7+f.b*.3));
#ifndef ROCKLOW
    float k=smoothstep(.40,.60,a.x/max(a.x+a.z,1e-4)), wall=smoothstep(.72,.42,n.y); vec4 s1=mix(texture2D(tN,vec2(p.x*.095,p.y*.0075)),texture2D(tN,vec2(p.z*.095+.4,p.y*.0075)),k);
    float run=wall*smoothstep(.50,.68,s1.g*.62+s1.b*.38)*smoothstep(.40,.60,e.a*.6+f.r*.4), rust=wall*smoothstep(.56,.72,s1.r*.7+f.g*.3)*smoothstep(.45,.60,e.b);
    c*=mix(vec3(1.),vec3(.52,.515,.50),run*.7); c*=mix(vec3(1.),vec3(1.06,.86,.62),rust*.6);
#endif
    return clamp(g*(.76+.34*e.r+.16*f.r),.12,1.9)*c; }`;
const SOFT = `
  float kind=floor(vG.x+.5); vec2 uv=vec2(vP.x,-vP.z), ub=mat2(.8,.6,-.6,.8)*uv; float mx=smoothstep(.4,.6,n2.r), fw_=length(fwidth(uv)), ed=0.; if(fw_<.6) ed=smoothstep(0.,.065,textureLod(tLane,(vP.xz-uW.xy)*uW.zw,0.).a)*(1.-smoothstep(.25,.6,fw_)); // ed: beside asphalt, read only where it shows
  vec4 gA=texture2D(tG,uv/2.6), gB=texture2D(tG,ub/3.7); vec3 gc=mix(gA.rgb,gB.rgb,mx); float gl=lum(gc); vec3 gb=nmap(mix(texture2D(tGn,uv/2.6),texture2D(tGn,ub/3.7),mx),1.);
  vec3 vv=texture2D(tV,uv/2.2).rgb; float vl=lum(vv)/.28; vec3 vb=nmap(texture2D(tVn,uv/2.2),.9);
  vec3 lush=mix(vec3(.55,.95,.30),vec3(.85,1.0,.42),n1.r)*mix(.55,.95,n2.g), dry=vec3(.98,.88,.52)*.9; float dr=smoothstep(.5,.8,n1.g*.6+n2.b*.4);
  rgh=.95; soak = kind<1.5 ? 1. : kind<2.5 ? .8 : 0.; // grass and earth, gravel, sports ground
  if(kind<.5){ alb=mix(gc,vec3(gl),.55)*mix(lush,dry,dr*.35)*.62; bump=gb; { float e=smoothstep(.30,.62,max(vC.b,ed*1.35)*(.45+.55*n3.b+.35*n2.a)); alb=mix(alb,vec3(.135,.122,.085)*clamp(vl,.5,1.6),e*.8); bump=mix(gb,vb,e); } // bare earth where feet and wheels cut the edge
    float sh=vNw.y+(n2.g-.5)*.12+(n1.r-.5)*.08+(n3.g-.5)*.24; if(sh<.78){ float led, cr_; vec3 rb, rk=rockSide(vP,vNw,led,rb,cr_); float st=smoothstep(.735,.665,sh+led*.34*smoothstep(.22,.55,vNw.y)+(cr_-1.)*-.09); float ea=.88*smoothstep(.525,.605,vNw.y+(n3.g-.5)*.16-(cr_-1.)*.10); alb=mix(alb,mix(vec3(.262,.256,.240)*rk,vec3(.116,.095,.060)*clamp(vl,.5,1.6)*(.75+.5*n3.b),ea),st); bump=mix(bump,mix(rb,vb+rb*.35,ea),st); rgh=mix(rgh,.80+.12*clamp(cr_-.8,0.,1.),st); soak-=.6*st; } } // no lawn grows on more than about 45 degrees
  else if(kind<1.5){ float soil=max(smoothstep(.56,.72,n2.a*.6+n1.b*.4),smoothstep(.30,.62,ed*1.35*(.45+.55*n3.b+.35*n2.a))); alb=mix(gc,vec3(gl),.45)*mix(lush*.85,dry,.2+dr*.5)*.58; alb=mix(alb,vec3(.135,.126,.080)*clamp(vl,.5,1.6),soil*.6); bump=mix(gb,vb,soil);
    float sh=vNw.y+(n2.g-.5)*.12+(n3.g-.5)*.24; if(sh<.88){ float led, cr_; vec3 rb, rk=rockSide(vP,vNw,led,rb,cr_); float st=smoothstep(.83,.75,sh+led*.40*smoothstep(.22,.55,vNw.y)+(cr_-1.)*-.09); float ea=.88*smoothstep(.525,.605,vNw.y+(n3.g-.5)*.16-(cr_-1.)*.10); alb=mix(alb,mix(vec3(.262,.256,.240)*rk,vec3(.116,.095,.060)*clamp(vl,.5,1.6)*(.75+.5*n3.b),ea),st); bump=mix(bump,mix(rb,vb+rb*.35,ea),st); rgh=mix(rgh,.80+.12*clamp(cr_-.8,0.,1.),st); soak-=.6*st; } }
  else if(kind<2.5){ alb=vec3(.215,.20,.185)*clamp(vl,.35,1.7)*(.75+.5*n2.g); alb=mix(alb,vec3(.15,.095,.06),.35*smoothstep(.4,.8,n1.r)); bump=vb*1.3;
    if(vP.x>326.&&vP.x<502.&&vP.z>384.&&vP.z<464.){ float dt=${TRACK_GLSL}+(n3.g-.5)*.9+(n2.a-.5)*.7, gr_=max(smoothstep(1.35,1.95,dt)*.94,.80*smoothstep(.60,.72,n2.a*.45+n3.g*.35+n1.b*.20)); alb=mix(vec3(.255,.251,.238)*clamp(vl,.35,1.7)*(.80+.40*n2.g),mix(gc,vec3(gl),.45)*mix(lush*.9,dry,.25+dr*.4)*.60,gr_); bump=mix(vb*1.3,gb,gr_); soak=mix(.8,1.,gr_); } } // Hinka Bačića: the harbour track in pale grey ballast, grass on both sides
  else { alb=vC.g<.4?vec3(.078,.108,.082):vC.g<.7?vec3(.175,.098,.076):vec3(.200,.193,.182); alb=mix(alb,vec3(.115,.112,.106),.75*smoothstep(.46,.68,n2.g*.45+n3.r*.30+n1.b*.25)); alb*=(.72+.50*n2.a)*(.82+.36*n3.g)*clamp(.7+.3*vl,.6,1.3); bump=vb*.25; }
  porous=.8; pudBias=-.06;`;

// distance mesh: uv.x = 0 colour from the world map, 1 = vertex colour
const FAR = `alb = vG.x > .5 ? vC.rgb : texture2D(tFar,(vP.xz-uW.xy)*uW.zw).rgb; alb *= (.80+.40*smoothstep(.2,.8,n1.r*.7+n2.a*.3)); rgh=.9; porous=.9; pudBias=-.03;`;

/** Standard materials with a wet response, plus optional extra colour code. */
function wetHook(mat, shared, name, scale, extra = '', post = '', arrays = null) {
  const K = (1 / scale).toFixed(5); // uv attributes are plain metres; scale = metres per texture tile
  mat.onBeforeCompile = s => { s.uniforms.uWet = shared.uWet; Object.assign(s.uniforms, arrays); s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv*=${K};\n#endif\n#ifdef USE_NORMALMAP\n vNormalMapUv*=${K};\n#endif\n#ifdef USE_ROUGHNESSMAP\n vRoughnessMapUv*=${K};\n#endif`); s.fragmentShader = `uniform float uWet;\n${arrays ? `precision highp sampler2DArray;\n${Object.keys(arrays).map(k => `uniform sampler2DArray ${k};`).join('\n')}\n` : ''}${s.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>\n${extra}\n diffuseColor.rgb *= mix(1.,.66,uWet);`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .32, uWet*.7);').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${post}`); };
  mat.customProgramCacheKey = () => `streets-w-${name}`; mat.name = `streets-${name}`; return mat;
}

/** generator: yields between the textures and inside the long ones */
export function* makeMaterials(ctx, field) {
  if (RUN.lite) fetched().catch(() => {});
  field ??= { lane: new Uint8Array(4), state: new Uint8Array(4), W: 1, H: 1, w2: 1, h2: 1 }; const low = ctx.quality.name === 'low';
  const { tex, pbr } = ctx.textures, sh = ctx.shared, m = ctx.city.meta, tN = { value: yield* noiseSteps() }, U = (f, srgb) => ({ value: tex(f, srgb) }), an = ctx.quality.aniso;
  const world = c => c.replaceAll('uW.xy', `vec2(${m.x0.toFixed(1)},${m.z0.toFixed(1)})`).replaceAll('uW.zw', `vec2(${(1 / (m.x1 - m.x0)).toFixed(9)},${(1 / (m.z1 - m.z0)).toFixed(9)})`);
  const mapOf = (d, W, H, mips) => { const t = mapTexture(d, W, H, THREE.RGBAFormat, false, 1); if (!mips) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } return { value: t }; }, det = scanTextures(ctx, an);
  const tLane = mapOf(field.lane, field.W, field.H), tState = mapOf(field.state, field.w2, field.h2, true), nearest = (d, w, h, type) => { const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, type); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return { value: t }; }, tFrame = nearest(new Uint8Array(4), 1, 1, THREE.UnsignedByteType), tRow = nearest(new Float32Array(COLS * 4), COLS, 1, THREE.FloatType), tS = { value: det.tS }, tT = { value: det.tT }, tWall = { value: new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat) }, tPole = nearest(new Uint8Array(4), 1, 1, THREE.UnsignedByteType), tCr = U('street_craze.webp'), deep = ['high', 'ultra'].includes(ctx.quality.name);
  yield; const fine = ctx.quality.ao ? '\n#define FINE\n' : ''; // the last grain of the dry road: high and ultra
  const asphalt = groundMaterial('asphalt', { tN, tS, tT, tCr, tLane, tState, tFrame, tRow }, world(ASPHALT), sh, low, {}, false, fine), yard = low ? null : groundMaterial('yard', { tN, tS, tT, tLane, tY: U('street_yard.png') }, world(YARD), sh, false, {}, false, fine); // the harbour ground: from medium quality up
  const patch = groundMaterial('patch', { tN, tS, tT, ...(fine ? { tCr } : {}), tLane, tState, tFrame, tRow }, world(PATCH), sh, low, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }, false, fine);
  const tFar = { value: null }, far = groundMaterial('far', { tN, tFar }, world(FAR), sh);
  const paving = groundMaterial('paving', { tN, tS, tT, tWall, tPole }, world(PAVING), sh, low, {}, deep);
  const soft = groundMaterial('soft', { tN, tLane, tG: U('grass_diff.jpg', true), tGn: U('grass_nor.jpg'), tV: U('gravel_diff.jpg', true), tVn: U('gravel_nor.jpg'), tR: U('rock_diff.jpg', true), ...(low ? {} : { tRn: U('rock_nor.jpg') }) }, world(SOFT), sh, false, {}, false, (low ? '\n#define ROCKLOW\n' : '') + ROCK_SIDE);
  const std = (o, name, scale, extra, post, arrays) => wetHook(new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true, ...o }), sh, name, scale, extra, post, arrays);
  yield; const con = pbr('concrete'), GREY = 'float gy=dot(diffuseColor.rgb,vec3(.3,.59,.11));';
  // concrete map mean is dark (.13): normalise it to 1 so that vertex colours mean what they say. alpha .5/.6 = stones with joints every 1.0 / 1.6 m along u
  const JOINT = `diffuseColor.rgb = (dot(texture2D(map,vMapUv*.37).rgb,vec3(.3,.59,.11))/.13*.45+.55)*vColor.rgb*.52; { float a_=vColor.a, st=a_<.55?1.:1.6; if(a_<.7){ float q=vMapUv.x*2./st, w=fwidth(q), f=min(fract(q),1.-fract(q)); diffuseColor.rgb*=(1.-.45*(1.-smoothstep(.003,.007+w,f))*clamp(1.-w*4.,0.,1.))*(.88+.24*fract(sin(floor(q)*12.9898)*437.58)); } } diffuseColor.a=1.;`;
  // pale limestone kerbs: stones of 1 m, each its own tone, rubbed black by tyres on the face, chipped along the edge
  const KERB = `vec2 kSt=vec2(0.); { float a_=vColor.a, st=a_<.55?1.:1.6; vec2 k=vMapUv*2.; float q=k.x/st, id=floor(q), w=fwidth(q), f=min(fract(q),1.-fract(q)), h1=fract(sin(id*12.9898+4.1)*437.585), h2_=fract(sin(id*78.233)*191.37), g=texture(tS,vec3(k*vec2(.5)+h1*vec2(3.7,1.9),2.)).b*2.5, g2=dot(texture2D(map,vMapUv*vec2(.45,.6)+.3).rgb,vec3(.3,.59,.11))/.13;
    vec3 c=vColor.rgb*.44*mix(vec3(1.02,1.,.95),vec3(.93,.95,.98),h2_)*(.76+.38*h1)*(.62+.38*g); kSt=vec2(h1-.5,h2_-.5); float face=smoothstep(-.012,.006,k.y)*step(a_,.55), rub=face*smoothstep(.8,1.2,g2+h2_*.3); c*=1.-.34*rub*smoothstep(.12,.05,k.y); c*=1.-.20*smoothstep(.9,1.3,g2); c*=1.-.50*face*smoothstep(.05,.12,k.y+(g2-1.)*.05); c*=1.+.14*(1.-smoothstep(.004,.022,abs(k.y+.012)))*step(a_,.55); /* rubber on the upper half of the face, dirt at its foot, a pale rubbed edge */
    float chip=smoothstep(1.16,1.30,g+.25*h2_)*(1.-smoothstep(.0,.05,abs(k.y+.02)))*step(a_,.55); c*=1.-.35*chip; c*=1.-.70*(1.-smoothstep(.005,mix(.010,.034,step(.80,h2_))/st+w,f))*clamp(1.-w*2.,0.,1.);${low ? '' : `
    { float bnd=smoothstep(.03,.30,texture2D(tState,(vKp.xz-uW.xy)*uW.zw).g), sm=dot(texture2D(map,vMapUv*vec2(.12,.55)+.17).rgb,vec3(.3,.59,.11))/.13, rb=bnd*step(a_,.55)*smoothstep(1.02-.30*bnd,1.22-.22*bnd,sm+(g2-1.)*.3)*smoothstep(-.17,-.04,k.y+(g2-1.)*.05)*(1.-smoothstep(.06,.12,k.y)); c=mix(c,vec3(.030,.030,.031),rb*.80); } /* in bends tyres leave long black smears on the edge */`} diffuseColor.rgb=c; } diffuseColor.a=1.;`;
  const KLAMP = `{ float day=clamp((vColor.a-.1)/.39,0.,1.); if(day<.98){ float c=abs(fract(vMapUv.x*2./9.)-.5)*9.; reflectedLight.indirectDiffuse*=day; reflectedLight.directDiffuse*=day; reflectedLight.indirectSpecular*=day; reflectedLight.directSpecular*=day; reflectedLight.indirectDiffuse+=diffuseColor.rgb*mix(vec3(1.,.72,.4)*(1.-day)*(.35+1.5*exp(-c*c*.10)),tubeLight(vKp,uTubeN),darkTube(vKp)); } }`;
  const placed = mat => { const was = mat.onBeforeCompile; mat.onBeforeCompile = s => { was(s); s.uniforms.uTubeN = sh.uNight; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vKp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKp=position;'); s.fragmentShader = `varying vec3 vKp; uniform float uTubeN;\n${TUBE}${s.fragmentShader}`; }; return mat; };
  const kerb = std({ ...con, normalScale: new THREE.Vector2(0.5, 0.5) }, 'kerb', 2, world(KERB), KLAMP, { tS }); placed(kerb); kerb.polygonOffset = true;
  if (!low) { const was = kerb.onBeforeCompile; kerb.onBeforeCompile = s => { was(s); s.uniforms.tState = tState; s.fragmentShader = `uniform sampler2D tState;\n${s.fragmentShader}`.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+(viewMatrix*vec4(kSt.x*.17,0.,kSt.y*.17,0.)).xyz);'); }; } // no stone lies quite like its neighbour kerb.polygonOffsetFactor = -1; kerb.polygonOffsetUnits = -1;
  const concrete = std({ ...con, normalScale: new THREE.Vector2(0.6, 0.6) }, 'concrete', 2, JOINT);
  const LAMP = `{ float c=abs(fract(vMapUv.x*2./9.)-.5)*9.; float day=vColor.a; reflectedLight.indirectDiffuse*=day; reflectedLight.directDiffuse*=day; reflectedLight.indirectSpecular*=day; reflectedLight.directSpecular*=day; reflectedLight.indirectDiffuse += diffuseColor.rgb*mix(vec3(1.,.72,.4)*(1.-day)*(.3+1.9*exp(-c*c*.16)),tubeLight(vKp,uTubeN),darkTube(vKp)); }`;
  const tunnel = std({ ...con, normalScale: new THREE.Vector2(0.6, 0.6) }, 'tunnel', 2, `${JOINT.replace('a_=vColor.a', 'a_=1.')}`, LAMP); placed(tunnel);
  yield; const stone = std({ ...(yield* ashlar(an, ctx.renderer)), roughness: 0.86 }, 'stone', 4, 'diffuseColor.a=1.;');
  /* Rubble walls. The photo (2.6 m) is read once, but it jumps to another place of itself along wandering lines, so no stone comes back in a row; joints are pale in one place and open and dark in the next; tone changes over 5 to 10 m, water runs down from the coping and dries at different heights, the foot is dark. vColor.a = height above the ground in front of the face, -1 to 15 m (wallPrep). The roughness photo was 0.93 to 0.94 all over: one number */
  const WALL = `vec2 wX=dFdx(vMapUv), wY=dFdy(vMapUv), wP=vMapUv*2.6, wU; {
    vec4 b=texture2D(tN,wP*vec2(.036,.060)+.41), c=texture2D(tN,wP*vec2(.29,.33)), s=textureLod(tN,vec2(wP.x*.31+.2,wP.x*.043),log2(max((abs(wX.x)+abs(wY.x))*206.,1e-4))); float ft=vColor.a*16.-1.;
    wU=vMapUv+floor(b.r*8.+(c.r-.5)*.5)*vec2(.377,.613); vec3 t=textureGrad(map,wU,wX,wY).rgb; float g=dot(t,vec3(.3,.59,.11)), mo=smoothstep(.13,.25,g);
    t=mix(t,g*vec3(1.03,1.,.95),.45)*max(1.,.06/max(g,.001))*mix(mix(.92,.86,mo),mix(1.14,.28,mo),smoothstep(.50,.54,b.g*.6+c.b*.4));
    t*=1.62*mix(.76,1.26,smoothstep(.32,.68,b.b*.8+c.a*.2))*(.76+.48*c.g)*mix(vec3(.97,1.,1.03),vec3(1.03,1.,.95),b.g);
    float dry=(s.r-.35)*3.6; t*=1.-.46*smoothstep(.50,.66,s.g*.7+s.a*.3)*smoothstep(.40,.56,s.b)*smoothstep(dry-.1,dry+1.1,ft); float foot=1.-smoothstep(.05,.65,ft-(c.a-.5)*.5); t*=mix(vec3(1.),vec3(.50,.48,.45),foot*.95);
    diffuseColor.rgb*=mix(t,vec3(.052,.064,.028)*(.6+2.*g),mo*min(1.,smoothstep(.56,.70,b.a*.75+c.r*.25)*.7+foot*.5*smoothstep(.45,.65,b.a))*.65); }`;
  const wall = std({ ...pbr('stone_wall'), roughnessMap: null, roughness: 0.937, normalScale: new THREE.Vector2(1.3, 1.3) }, 'wall', 2.6, 'diffuseColor.a=1.;');
  { const was = wall.onBeforeCompile; wall.onBeforeCompile = s => { was(s); s.uniforms.tN = tN; s.fragmentShader = `uniform sampler2D tN;\n${s.fragmentShader}`.replace('#include <map_fragment>', WALL).replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replaceAll('texture2D( normalMap, vNormalMapUv )', 'textureGrad( normalMap, wU, wX, wY )')); }; }
  /** called by batches.js for every array of this material: the unused alpha gets the height above the ground, half a metre in front of the face. Negative below ground: the walls reach down there. A corner stands over or under one of the last three: same ground */
  const wallPrep = ({ P, N, C }) => { const K = new Float64Array(12).fill(NaN); for (let i = 0, n = P.length / 3, q = 0; i < n; i++) { const nx = N[i * 4], nz = N[i * 4 + 2], l = Math.hypot(nx, nz), k = l > 9000 ? 0.5 / l : 0, x = P[i * 3] + nx * k, z = P[i * 3 + 2] + nz * k; let h = NaN; for (let j = 0; j < 12; j += 3) if (Math.abs(K[j] - x) < 0.02 && Math.abs(K[j + 1] - z) < 0.02) { h = K[j + 2]; break; } if (h !== h) { h = ctx.ground.heightAt(x, z); K[q] = x; K[q + 1] = z; K[q + 2] = h; q = (q + 3) % 12; } C[i * 4 + 3] = Math.max(0, Math.min(255, Math.round((P[i * 3 + 1] - h + 1) * 255 / 16))); } };
  const rock = std({ ...pbr('rock'), normalScale: new THREE.Vector2(1.4, 1.4), side: THREE.DoubleSide }, 'rock', 5, `${GREY} { vec3 w_=vec3(.3,.59,.11); float m_=max(dot(textureLod(map,vec2(.5),20.).rgb,w_),.01), a_=dot(texture2D(map,mat2(.34,.13,-.13,.34)*vMapUv+vec2(.31,.77)).rgb,w_)/m_, b_=dot(texture2D(map,mat2(.03,.075,-.075,.03)*vMapUv+vec2(.63,.18)).rgb,w_)/m_, k_=mix(1.,a_,.55)*mix(1.,b_,.45); gy*=k_; diffuseColor.rgb*=k_; } /* the same photo 3 and 12 times larger, turned: hides the repeat */ diffuseColor.rgb=vec3(gy)*vec3(1.07,1.,.89)*3.2; { vec3 h_=vColor.rgb; float hi_=max(h_.r,max(h_.g,h_.b)), lo_=min(h_.r,min(h_.g,h_.b)); diffuseColor.rgb*=mix(vec3(1.),mix(vec3(1.),h_/max(dot(h_,vec3(.3,.59,.11)),.01),.40)*.80,smoothstep(.36,.50,1.-lo_/max(hi_,.01))); } /* two fifths of the hue (all of it looked orange) and a little darker, only for clearly coloured rock (Račkoga, u13): all others are below .31 and stay as they are */ { vec3 w_=vec3(.3,.59,.11); float m_=max(dot(textureLod(map,vec2(.5),20.).rgb,w_),.01), p_=dot(texture2D(map,vec2(vMapUv.x*.62+vMapUv.y*.05,vMapUv.y*.035+.4),2.).rgb,w_)/m_, q_=dot(texture2D(map,vec2(vMapUv.x*.41-vMapUv.y*.04+.37,vMapUv.y*.03+.8),2.).rgb,w_)/m_; float up_=abs(dot(normalize(vNormal),viewMatrix[1].xyz)), wm=1.-smoothstep(.40,.65,up_); diffuseColor.rgb*=1.-.34*wm*(1.-smoothstep(.66,.96,p_)); diffuseColor.rgb*=mix(vec3(1.),vec3(1.06,.90,.64),.6*wm*smoothstep(1.04,1.32,q_)); } /* water marks: dark and ochre, running down; none where the rock lies flat, there they looked like a smeared picture */ diffuseColor.a=1.;`);
  const metal = std({ roughness: 0.5, metalness: 0.55, side: THREE.DoubleSide }, 'metal', 1, 'diffuseColor.a=1.;');
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.7, 2.1) }); lamp.name = 'streets-lamp';
  const fence = new THREE.MeshStandardMaterial({ map: fenceTexture(), alphaTest: 0.03, transparent: true, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.3 }); fence.name = 'streets-fence';
  yield; const atlas = yield* decalAtlas(an, ctx.renderer), uRes = { value: new THREE.Vector2(1920, 1080) }, PO = { transparent: true, depthWrite: false, roughness: 0.52, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 };
  const decal = new THREE.MeshStandardMaterial({ map: atlas.map, vertexColors: true, ...PO }), line = new THREE.MeshStandardMaterial({ vertexColors: true, ...PO }); decal.name = 'streets-decal'; line.name = 'streets-line';
  /* thermoplastic paint: sinks between the stones as it wears, goes first where wheels run, and shines back at headlights (glass beads) */
  const PAINT_HEAD = world(`${TUBE}#define LAMPS ${LAMPS}
precision highp sampler2DArray; uniform float uWet; uniform vec4 uLamp[LAMPS]; uniform vec3 uLampC[LAMPS]; uniform int uLampN; uniform highp sampler2D tFrame, tRow; uniform sampler2D tN, tLane${low ? '' : ', tRe'}; uniform sampler2DArray tS; varying vec3 vP; float pTun=0.; float pBead=0.; vec2 pBump=vec2(0.); float pIron=0.;
     float edge_(vec3 c){ vec2 a=dFdx(c.xy), b=dFdy(c.xy); float f=1.2*sqrt(dot(a,a)+dot(b,b)); if(c.z<=0.||f<=0.) return 1.; float s=length(c.xy); return clamp((c.z-s)/f+.5,0.,1.)-clamp((-c.z-s)/f+.5,0.,1.); } // share of a pixel (1.2 wide) that the line covers: the edge fades instead of climbing in steps, a line thinner than a pixel gets fainter
    float paintCover(vec3 lat_){ vec2 p=vP.xz, dx=dFdx(p), dy=dFdy(p); float px=max(length(dx),length(dy)); vec4 a=texture2D(tN,p*.55), b=texture2D(tN,p*.021), c=texture2D(tN,p.yx*2.7), L=texture2D(tLane,(p-uW.xy)*uW.zw); float lw=3., T=.6; { vec4 F=floor(texelFetch(tFrame,ivec2(p-uW.xy),0)*255.+.5); int id=int(mod(F.g,16.)*256.+F.b); if(id>0){ lw=texelFetch(tRow,ivec2(0,id),0).w; T=texelFetch(tRow,ivec2(3,id),0).w; } }
      float u=abs(fract(((L.r*65280.+L.g*255.)/65535.*24.-12.)/lw+.5)-.5)*lw, wh=smoothstep(.2,.9,L.b)*(.45+.75*T)*exp(-pow((u-.77)/.33,2.));
      float w=a.r*.40+c.g*.36+b.r*.24, near=clamp(1.-px*30.,0.,1.); vec4 d=vec4(.5,.5,.4,.45); if(px<.034) d=textureGrad(tS,vec3(p/1.6,1.),dx/1.6,dy/1.6); float t=.28+.29*wh, k=smoothstep(t-.03,t+.15,w+(.45-d.a)*.42*near);
${low ? '' : `      // Faded binder between the beads lets the aggregate show through paint.
      float wear=smoothstep(.32,.68,.44*c.b+.38*a.g+.18*b.a);
      float chips=1.-smoothstep(.19,.42,c.r*.48+a.r*.32+.20*d.a);
      k*=1.-((.10+.14*wh)*(1.-wear)+.54*chips)*(1.-uWet); // in the rain the marks have to be found under the mirror image: there the paint is whole
`}      pBump=(d.xy*2.-1.)*${low ? '.5' : '.72'}*near; pBead=k*(.5+c.b); return k*(1.-.16*wh); }`);
  const RETRO = `
    if(pTun>.5){ reflectedLight.directDiffuse*=.05; reflectedLight.indirectDiffuse=reflectedLight.indirectDiffuse*.05+diffuseColor.rgb*mix(vec3(1.,.72,.4)*.85,${TUBE_LIGHT},darkTube(vP)); reflectedLight.indirectSpecular*=.05; reflectedLight.directSpecular*=.05; } // under the tunnel lamps, as the asphalt
    #if NUM_SPOT_LIGHTS > 0
      { IncidentLight dl_; float rr=0.; for(int i=0;i<NUM_SPOT_LIGHTS;i++){ getSpotLightInfo(spotLights[i],geometryPosition,dl_); float q=pow(clamp(dot(dl_.direction,geometryViewDir),0.,1.),90.); reflectedLight.directDiffuse+=dl_.color*diffuseColor.rgb*(q*.55*pBead*(1.-pIron)*(1.-.7*uWet)); } }
    #endif
    if(uLampN>0 && uWet>.05 && pTun<.5){ vec3 Vw=normalize(cameraPosition-vP), Nw=inverseTransformDirection(normalize(vNormal),viewMatrix); float nv=max(dot(Nw,Vw),.03), al=.0040, F0=.02; vec3 sum=vec3(0.); // the street lamps in the film of water, as in the ground shaders
      for(int i=0;i<LAMPS;i++){ if(i>=uLampN) break; vec3 Dl=uLamp[i].xyz-vP; float d2=dot(Dl,Dl); Dl*=inversesqrt(d2); vec3 Hl=normalize(Vw+Dl); float nh=max(dot(Nw,Hl),0.), nl=max(dot(Nw,Dl),0.), q=nh*nh*(al-1.)+1., F=F0+(1.-F0)*pow(1.-max(dot(Vw,Hl),0.),5.); sum+=uLampC[i]*uLamp[i].w*F*al/(q*q)*nl/(nl*nv*4.+.08)/(d2+30.); }
      sum*=uWet*.9; reflectedLight.directSpecular+=sum*.40/(.40+max(sum.r,max(sum.g,sum.b))); }`;
  const paint = (mat, isLine) => { mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uWet: sh.uWet, tN, tLane, tFrame, tRow, tS, uRes }, lampU); if (!isLine && !low) s.uniforms.tRe = { value: atlas.relief };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vP;${isLine ? ' varying vec3 vCov; uniform vec2 uRes;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vP=position; ${isLine ? 'vCov=vec3(0.); { vec3 lat=vec3(uv.x,0.,uv.y); mat4 M=projectionMatrix*modelViewMatrix; float h=length(lat); vec4 c1=M*vec4(position,1.), c0=M*vec4(position-lat,1.), c2=M*vec4(position+cross(normal,lat)*(.3/max(h,1e-4)),1.); vCov=vec3(uv,h); if(min(c0.w,min(c1.w,c2.w))>.2){ vec2 q=c1.xy/c1.w, a=(q-c0.xy/c0.w)*uRes*.5, t=(c2.xy/c2.w-q)*uRes*.5; float px=abs(a.x*t.y-a.y*t.x)/max(length(t),1e-4), k=min(1.+.65/max(px,1e-4),14.); transformed+=lat*(k-1.); vCov.xy*=k; } }' : ''}`); // room for the fading edge: .65 pixels on each side, at a right angle to the line as it lies on the screen
    s.fragmentShader = `${PAINT_HEAD}${isLine ? 'varying vec3 vCov;\n' : ''}\n${s.fragmentShader}`
      .replace('#include <map_fragment>', isLine ? '' : low || !deep ? '#include <map_fragment>' : `vec2 cUv=vMapUv; { vec2 px_=dFdx(vP.xz), py_=dFdy(vP.xz), ux=dFdx(vMapUv), uy=dFdy(vMapUv); float dt=px_.x*py_.y-px_.y*py_.x; if(vMapUv.y<.285714&&abs(dt)>1e-12&&max(length(px_),length(py_))<.008){ vec3 V=normalize(cameraPosition-vP); vec2 t=-V.xz/max(V.y,.15); for(int i=0;i<2;i++){ float y=(1.-texture2D(tRe,vec2(cUv.x,cUv.y/.285714)).z)*.014; vec2 w=t*y, g=vec2(w.x*py_.y-w.y*py_.x,px_.x*w.y-px_.y*w.x)/dt; cUv=vMapUv+ux*g.x+uy*g.y; } } }
 diffuseColor*=textureGrad(map,cUv,dFdx(vMapUv),dFdy(vMapUv));`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { ${isLine ? '' : 'pIron=step(vMapUv.y,.285714);'} vec4 b=texture2D(tN,vP.xz*.021), e=texture2D(tN,vP.zx*.7); if(vColor.r<.5&&vColor.b<.45&&pIron<.5){ pTun=1.; diffuseColor.rgb/=vec3(.4,.34,.25); } float k=paintCover(vec3(0.)); ${isLine ? '' : 'if(vColor.b<.2&&vColor.r>.8) k=mix(k,1.,.55); if(vMapUv.x>.25&&vMapUv.x<.75&&vMapUv.y>.857143) k=mix(k,1.,.65); /* cells GARAZA and SKOLA */ /* BUS and other yellow words are painted afresh more often */'} diffuseColor.a*=mix(k*.95,1.,pIron)${isLine ? '*edge_(vCov)' : ''}; diffuseColor.rgb*=mix((.33+.18*b.g+.13*e.r)*(vColor.b<.45?vec3(1.,.90,1.05):vec3(1.,.985,.94)),vec3(1.16+.36*e.g),pIron)*mix(1.,${low ? '.74' : 'mix(.96,.74,pIron)'},uWet); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor=mix(roughnessFactor,.24,uWet*.85);')
      .replace('#include <normal_fragment_maps>', `{ vec3 wn=vec3(pBump.x,0.,pBump.y); normal=normalize(normal+(viewMatrix*vec4(wn,0.)).xyz*(1.-.8*uWet)); }
        ${isLine || low ? '' : 'if(pIron>.5){ vec4 r_=texture2D(tRe,vec2(' + (deep ? 'cUv.x,cUv.y' : 'vMapUv.x,vMapUv.y') + '/.285714)); vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition); vec2 s0=dFdx(vMapUv*vec2(2048.,1792.)), s1=dFdy(vMapUv*vec2(2048.,1792.)); vec3 N=normalize(vNormal), a1=cross(q1,N), a0=cross(N,q0), T=a1*s0.x+a0*s1.x, B=a1*s0.y+a0*s1.y; float dt=max(dot(T,T),dot(B,B)), sc=dt==0.?0.:inversesqrt(dt); vec2 m_=r_.xy*2.-1.; normal=normalize(T*(m_.x*sc)+B*(m_.y*sc)+N*max(.2,sqrt(max(0.,1.-dot(m_,m_))))); float hi=smoothstep(.45,.7,r_.z), ts=step(.75,vMapUv.x); roughnessFactor=mix(mix(mix(.95,.34,hi),.85,ts),.2,uWet*.7); metalnessFactor=mix(.12+.38*hi,0.,ts); }'}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${RETRO}`);
  }; mat.customProgramCacheKey = () => `streets-${isLine ? 'line' : 'decal'}${low ? 'L' : ''}`; };
  paint(decal, false); paint(line, true);
  if (ctx.quality.phone && ctx.params?.get('fuse') !== '0') fuse({ asphalt, patch, soft, far, wall, stone, concrete, tunnel, kerb, rock, metal, fence, decal, line }); // fewer programs, same picture
  // the ground shaders are the expensive ones: drawn after buildings, props and car, so whatever those hide costs nothing
  return {
    asphalt: { material: asphalt, order: 6, ...(yard && { split: ['asphalt:yard', inYard] }) }, ...(yard && { 'asphalt:yard': { material: yard, order: 6 } }), paving: { material: paving, order: 6 }, soft: { material: soft, order: 7 }, far: { material: far, order: 8, receive: false, map: tFar }, kerb: { material: kerb, order: 5 }, concrete: { material: concrete, cast: true }, tunnel: { material: tunnel }, stone: { material: stone, cast: true }, wall: { material: wall, cast: true, prep: wallPrep }, terrace: { material: wall, cast: true }, rock: { material: rock, cast: true },
    metal: { material: metal, cast: true }, lamp: { material: lamp, receive: false }, fence: { material: fence }, patch: { material: patch, order: -7 }, decal: { material: decal, order: -5 }, line: { material: line, order: -4 },
    uniforms: { res: uRes.value, lamps: lampU }, field,
    ready: null,
    /** the road field is unpacked by a worker while the materials are being made */
    setField(f) {
      f ??= buildField(ctx.city, ctx.ground); this.field = f; const set = (t, d, w, h) => { t.image = { data: d, width: w, height: h }; t.dispose(); t.needsUpdate = true; };
      this.ready = Promise.all([det.ready, wear().catch(e => { console.warn('[streets] wear.bin not used, making it now:', e.message); return buildWear(ctx.city, []); }).then(w => { // lanes come from wear.js, the distance to the kerb from field.js
        for (let i = 3; i < w.lane.length; i += 4) w.lane[i] = f.lane[i]; for (let i = 0; i < w.bend.length; i++) f.state[i * 4 + 1] = w.bend[i]; early = null; free(f.lane); f.lane = null; /* setField() runs only once */ /* nobody reads the lanes again; the pictures below hold the data until it is on the card */ // the old channel "cracking" followed from the age anyway
        for (const q of [tLane, tFrame, tWall]) sendOnce(q.value); /* tState is also read while driving */ set(tLane.value, w.lane, w.W, w.H); set(tState.value, f.state, f.w2, f.h2); set(tFrame.value, w.frame, w.W, w.H); if (w.wall) { const q = tWall.value; q.magFilter = q.minFilter = THREE.LinearFilter; q.unpackAlignment = 1; set(q, w.wall, w.W, w.H); set(tPole.value, w.pole, w.w4, w.h4); } set(tRow.value, w.rows, COLS, w.rows.length / COLS / 4); if (RUN.small) for (const q of [tLane, tFrame, tWall]) ctx.renderer.initTexture(q.value); /* 38 MB: now, not with the first picture */ })]); this.ready.catch(() => {});
    },
  };
}
