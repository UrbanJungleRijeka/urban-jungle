// Turns raw footprints into a facade plan: style + colours per building, and for every outer wall its bays, party walls,
// street frontage, floor lines on sloping ground, ground floor uses and drive-through passages. No geometry here.
import { ringArea } from './skeleton.js';
import { FILL, RUST, TEX, style } from './facade.js';
import { ACCENT, FRONTS, palette, specOf, villa, zoneOf, lowRoof } from './places.js';

export const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const pip = (r, x, z) => { let i = false; for (let a = 0, b = r.length - 1; a < r.length; b = a++) { const p = r[a], q = r[b]; if ((p[1] > z) !== (q[1] > z) && x < (q[0] - p[0]) * (z - p[1]) / (q[1] - p[1]) + p[0]) i = !i; } return i; };
const lin = h => [16, 8, 0].map(s => { const c = ((h >> s) & 255) / 255; return c <= 0.04 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const L = s => s.split(' ').map(h => lin(parseInt(h, 16)));
// sampled by eye from street photos of the centre: ochre, Habsburg yellow, sand, cream, pink, terracotta, greys
const PAL = {
  historic: L('d9982f e0aa3c c98a35 e6b62e e0a55a b5563a c8694a d08a66 b86a55 e6cf98 e9dcbc ece7da c9ae78 ddd0b2 b89a4c c98f7a 8d8478 e8c97c a8502f b9a68c 9aa6a0 d6b48a'),
  house: L('ece4d0 f0ece0 e2bd6a dba850 dc9f78 dcd2bc ebcf92 c8bca6 d08a5c c4cfae e9dfc8 b98a58 e6b87a'),
  apartment: L('d6cfc0 c9c4b8 e2dccd bdb8ad d8c7a6 cfbfa8 dfd9ce c3b49a d9b99a b7b9b6'),
  tower: L('e2ded4 d2cdc2 e6e2d8 dccdb2 dedad2'), industrial: L('b9b4a6 a8a59c c7b998 b59f84 9fa3a3'), utility: L('b8b3a8 cbc5b8 a9a69e d0c6ae'), church: L('e6dcc0 dcd3bd d9cba4'), kiosk: L('d8d6cf 4a5450 7d8784 c9c1ae 39423f b9b4a8'),
};
const SHUTTERS = L('1b3527 24402f 1d3a2e 33503c 48655a 43261a 56301f 4f221d d8d4c8 c9c8c0 5c6a55 3a2418 6b5a48 8d9488'), AWN = L('7a2320 2e4a3a d8cdb4 8a6a3c 34465a 5a5a56 b8a888 6a2a34'), FRAMES = L('2a2622 3a2a1e 1f2a26 4a4a48 6a5a44 c8c2b4 5a2420');
// the old town under the castle: beige and grey roughcast, brown shutters
const OLD = L('cdbfae c4b5a0 bfae98 d0c3ac c9b594 b8a994 d6c6a8 c2b29c d9b98a b9b0a4'), BROWN = L('4a3530 43261a 5a3a28 3a2a22 5e4030 7a4a2c');
export const ROOFS = L('c8b8a8 b4a89c 9c948c bcb4ac d8bca4 8f8880 a89484 ccc0b0 948e86 86807a c4a898 b8b0a4 dcc0a4 aca49c 9a8d80 d0c8c0'), SHEET = L('8d9192 7b7f80 6a6d6d 9a9890 857c72 5f6663');
const pick = (a, r) => a[Math.floor(r() * a.length) % a.length], mul = (c, k) => c.map(v => Math.min(0.86, v * k)), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export class Footprints {
  constructor(list) {
    this.C = 24; this.g = new Map(); this.list = list; this.bb = list.map(b => { let a = 1e9, c = 1e9, d = -1e9, e = -1e9; for (const p of b.ring) { a = Math.min(a, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[0]); e = Math.max(e, p[1]); } return [a, c, d, e]; });
    list.forEach((b, i) => { if (b.type === 'roof') return; const q = this.bb[i]; for (let x = Math.floor(q[0] / 24); x <= Math.floor(q[2] / 24); x++) for (let z = Math.floor(q[1] / 24); z <= Math.floor(q[3] / 24); z++) { const k = x * 4096 + z; if (!this.g.has(k)) this.g.set(k, []); this.g.get(k).push(i); } });
  }
  inside(i, x, z) { const q = this.bb[i], b = this.list[i]; return x > q[0] && x < q[2] && z > q[1] && z < q[3] && pip(b.ring, x, z) && !b.holes.some(h => pip(h, x, z)); }
  /** Forget buildings that nobody draws; `soft` ones are drawn by landmarks, so their exact shape is not known here. */
  drop(gone) { for (const [k, l] of this.g) { const q = l.filter(i => !gone.has(i)); if (q.length !== l.length) this.g.set(k, q); } }
  /** highest eaves of another building over this point, or -Infinity; .who = its index */
  top(x, z, self) { let t = -Infinity; this.who = -1; for (const i of this.g.get(Math.floor(x / 24) * 4096 + Math.floor(z / 24)) ?? []) if (i !== self) { const b = this.list[i], y = b.y1 + b.h; if (y > t && this.inside(i, x, z)) { t = y; this.who = i; } } return t; }
}

/**
 * Footprints drawn inside other footprints. Building parts replace their outline only where they cover all of it; otherwise the
 * outline stays and only parts rising above it are kept (they reach the ground too). Other nested buildings: the outer one wins.
 */
export function* nested(list, fp, skip) {
  const drop = new Set(), kids = new Map(), at = (x, z) => fp.g.get(Math.floor(x / 24) * 4096 + Math.floor(z / 24)) ?? [];
  for (let i = 0; i < list.length; i++) { yield; const a = list[i];
    if (a.type === 'roof') continue; const q = fp.bb[i], out = new Map(); let n = 0;
    for (let u = 1; u < 7; u++) for (let v = 1; v < 7; v++) { const x = q[0] + (q[2] - q[0]) * u / 7, z = q[1] + (q[3] - q[1]) * v / 7; if (!fp.inside(i, x, z)) continue; n++; for (const j of at(x, z)) if (j !== i && list[j].area > a.area && fp.inside(j, x, z)) out.set(j, (out.get(j) ?? 0) + 1); }
    for (const [j, k] of out) if (k > n * 0.8) { if (!kids.has(j)) kids.set(j, []); kids.get(j).push(i); }
  }
  for (const [j, l] of kids) { yield;
    const o = list[j], q = fp.bb[j], top = o.y1 + o.h, parts = l.filter(i => list[i].part && !skip.has(list[i].id)); if (skip.has(o.id)) { for (const i of l) drop.add(i); continue; }
    let n = 0, c = 0; if (parts.length) for (let u = 0; u < 40; u++) for (let v = 0; v < 40; v++) { const x = q[0] + (q[2] - q[0]) * (u + 0.5) / 40, z = q[1] + (q[3] - q[1]) * (v + 0.5) / 40; if (fp.inside(j, x, z)) { n++; if (parts.some(i => fp.inside(i, x, z))) c++; } }
    if (n && c > n * 0.98) { drop.add(j); continue; } for (const i of l) if (list[i].y1 + list[i].h < top + (list[i].part ? 1.5 : 6)) drop.add(i);
  }
  return drop;
}

/** Road centrelines at street level (layer 0, or "tunnels" that are really building passages) that run through a footprint: [{edge, pts, hw}] per building index. */
export function* passages(city, fp, ground) {
  const out = new Map();
  for (let id = 0; id < city.edges.length; id++) { yield; const e = city.edges[id];
    if (e.layer && !(e.tunnel && e.pts.every(p => Math.abs(p[1] - ground.heightAt(p[0], p[2])) < 2.6))) continue; let run = null;
    const flush = () => { if (run && run.len > 1.5) { const l = out.get(run.b) ?? []; l.push(run); out.set(run.b, l); } run = null; };
    for (let k = 1; k < e.pts.length; k++) {
      const p = e.pts[k - 1], q = e.pts[k], D = Math.hypot(q[0] - p[0], q[2] - p[2]), n = Math.max(1, Math.ceil(D / 0.5));
      for (let s = k > 1 ? 1 : 0; s <= n; s++) {
        const t = s / n, x = p[0] + (q[0] - p[0]) * t, z = p[2] + (q[2] - p[2]) * t; let b = -1;
        for (const i of fp.g.get(Math.floor(x / 24) * 4096 + Math.floor(z / 24)) ?? []) if (fp.inside(i, x, z)) { b = i; break; }
        if (run && run.b !== b) flush();
        if (b < 0) continue;
        const pt = [x, p[1] + (q[1] - p[1]) * t, z]; if (!run) run = { b, id, hw: e.w / 2 + (e.w > 5 ? 1.7 : 0.45), pts: [], len: 0, start: k === 1 && s === 0, end: false };
        const o = run.pts.at(-1); if (o) run.len += Math.hypot(x - o[0], z - o[2]); run.pts.push(pt); run.dx = q[0] - p[0]; run.dz = q[2] - p[2];
        if (k === e.pts.length - 1 && s === n) run.end = true;
      }
    }
    flush();
  }
  return out;
}

const BRICKS = L('b08d6c a98a68 b5987c 936a56'), QUARRY = L('b0a592 a39a8a b5ac9b'), SLABS = L('cfc4ae b8ab98 d8cdb8 9c958a c9b79a');
/** the wall material of a house; never two neighbours with the same scan by chance alone: facade.js also gives each its own cut, mirror and scale */
function family(B, S, wear, r) {
  const v = r(); if (B.old) return v < 0.52 ? TEX.ROUGH : v < 0.6 ? TEX.RUBBLE : v < 0.84 ? TEX.LIME : TEX.WORN;
  if (S === 'historic') return wear < 0.2 ? (v < 0.72 ? TEX.SMOOTH : v < 0.84 ? TEX.ROUGH : TEX.LIME) : v < 0.5 ? TEX.LIME : v < 0.72 ? TEX.ROUGH : v < 0.92 ? TEX.WORN : TEX.SMOOTH;
  if (S === 'apartment') return v < 0.42 ? TEX.SMOOTH : v < 0.72 ? TEX.ROUGH : v < 0.8 ? TEX.BRICK : TEX.LIME;
  if (S === 'house') return v < 0.4 ? TEX.SMOOTH : v < 0.72 ? TEX.ROUGH : TEX.LIME;
  if (S === 'industrial' || S === 'utility') return v < 0.4 ? TEX.WORN : v < 0.65 ? TEX.CONCRETE : v < 0.8 ? TEX.BRICK : TEX.LIME;
  return S === 'kiosk' ? TEX.SMOOTH : TEX.LIME;
}
export function planBuilding(b, bi, near) {
  const seed = (Math.imul((Math.abs(b.sid ?? b.id) % 1e9) | 0, 2654435761) ^ 0x5bd1e995) >>> 0, r = rng(seed), kiosk = b.type === 'kiosk' || (b.area < 48 && b.h < 5 && !b.foot && b.style !== 'utility' && b.style !== 'church'), n0 = b.ring.length, X0 = b.ring.reduce((s, p) => s + p[0], 0) / n0, zone = zoneOf(b, X0, b.ring.reduce((s, p) => s + p[1], 0) / n0), spec = specOf(b, X0), S = kiosk ? 'kiosk' : spec.as ?? (b.villa ? 'house' : zone.old && (b.style === 'apartment' || b.style === 'house') && b.levels > 2 && b.levels < 7 ? 'historic' : b.style), hist = S === 'historic', B = { b, bi, seed, r, hist, y0: spec.footY ?? b.y0, y1: b.y1, yE: b.y1 + b.h };
  B.ring = ringArea(b.ring) > 0 ? b.ring : [...b.ring].reverse(); B.holes = b.holes.map(h => ringArea(h) > 0 ? [...h].reverse() : h);
  let cx = 0, cz = 0; for (const p of B.ring) { cx += p[0]; cz += p[1]; } B.cx = cx / B.ring.length; B.cz = cz / B.ring.length; B.old = Math.hypot(B.cx - 105, B.cz + 35) < 112 && (hist || S === 'house' || S === 'apartment') && !(b.levels > 7);
  // floors
  let nf = Math.max(1, Math.round(b.levels || b.h / 3.3)); if (!spec.hall && (b.h / nf > 5.2 || b.h / nf < 2.5)) nf = Math.max(1, Math.round(b.h / (hist ? 3.7 : 3.1)));
  const one = !spec.low && !spec.eave && (nf === 1 || spec.hall || b.h < 5.2); B.top = one ? 0 : hist ? (b.h / nf < 3.5 ? 0.6 : 0.75) : 0.4; B.Hg = one ? b.h : S === 'industrial' ? Math.min(b.h, 4.6) : hist ? (b.h / nf < 3.5 ? 3.75 : 4.25) : S === 'tower' ? 3.7 : S === 'church' ? b.h : 3.25;
  B.up = one || S === 'church' ? 0 : Math.max(0, nf - 1); if (B.up && (b.h - B.Hg - B.top) / B.up < 2.6) B.up = Math.max(1, Math.floor((b.h - B.Hg - B.top) / 2.8)); B.Hf = B.up ? (b.h - B.Hg - B.top) / B.up : 3.2;
  if (B.up && B.Hf < 2.3) { B.up = 0; B.Hg = b.h; }
  if (spec.eave) { B.top = 0.4; B.Hg = spec.hg ?? 3.25; B.up = 0; B.Hf = spec.hf ?? 3.2; } if (spec.floors) { [B.up, B.Hf] = spec.floors; B.top = 0.75; B.Hg = b.h - B.top - B.up * B.Hf; }      // floors: so many storeys of this height under the roof edge, the ground floor takes the rest
  // colour: never the same as a neighbour's
  const grey = !B.old && r() < zone.share ? palette(zone, S) : null, pal = B.old ? OLD : grey ? L(grey) : hist || S === 'house' ? L(ACCENT) : PAL[S] ?? PAL.house; let ci = 0; for (let k = 0; k < 12; k++) { ci = Math.floor(r() * pal.length); if (!near(B.cx, B.cz, pal[ci], k)) break; } B.ci = ci; B.pc = pal[ci];
  let col = pal[ci]; if (b.color) col = b.color === 'white' ? lin(0xe8e6df) : /^#/.test(b.color) ? mix(lin(parseInt(b.color.slice(1), 16)), [0.6, 0.55, 0.45], 0.3) : col; col = mul(col, 0.88 + r() * 0.2); { const y = col[0] * 0.3 + col[1] * 0.6 + col[2] * 0.1; col = mix(col, [y * 1.03, y, y * 0.93], B.old || grey ? 0.06 : zone.clean ? 0.15 : 0.35); } if (spec.col ?? b.tint) { col = L(spec.col ?? b.tint)[0]; const y = col[0] * 0.3 + col[1] * 0.6 + col[2] * 0.1; col = mix(col, [y * 1.04, y, y * 0.92], spec.strong ? 0.05 : 0.28); } { const y = col[0] * 0.3 + col[1] * 0.6 + col[2] * 0.1; if (y > 0.36) col = mul(col, (0.36 + (y - 0.36) * 0.45) / y); } if (!spec.strong && !spec.long && !b.tint && (hist || S === 'house' || S === 'apartment')) { const own = spec.col || b.color, h = seed, k = own ? 0.75 : 1, l = 1 + (((h >>> 9) & 255) / 255 - 0.5) * 0.32 * k, t = (((h >>> 17) & 255) / 255 - 0.5) * 0.2 * k; col = [col[0] * l * (1 + t * 0.6), col[1] * l, col[2] * l * (1 - t)]; } /* neighbours differ a little in brightness and warmth; houses with a colour of their own less; long houses in several parts stay in one colour; no random draw */ B.col = col;      // pale render is never paper white in the sun
  const wear0 = spec.wear ?? (B.old ? (r() < 0.2 ? 0.12 : 0.34 + r() * 0.4) : hist ? (r() < 0.42 ? 0.04 + r() * 0.12 : 0.3 + r() * 0.5) : S === 'house' ? r() * 0.3 : r() * 0.32) * (!zone.clean && hist ? 1.25 : 1), grime = hist && !B.old ? spec.grime ?? zone.grime ?? 0 : 0, wear = grime ? Math.max(wear0, 0.6) : wear0, light = lin(pick([0xe6e0d2, 0xddd4c0, 0xece8de, 0xe2dac8], r));
  B.trim = hist && r() < 0.25 ? mul(col, 1.18) : B.old || (!zone.clean && hist) ? mul(light, 0.72) : light; if (spec.trim) B.trim = L(spec.trim)[0]; if (grime) { col = B.col = mul(col, 1 - grime); B.trim = mul(B.trim, 1 - grime * 0.8); } B.roofCol = b.roofColor === 'gray' ? [0.4, 0.4, 0.4] : pick(ROOFS, r); B.acc = pick(B.old && r() < 0.85 ? BROWN : SHUTTERS, r); if (spec.acc ?? (zone.acc && r() < zone.accShare)) B.acc = pick(L(spec.acc ?? zone.acc), r); B.panel = pick(L('e8e4da c08a74 8fa0a8 d8c08a c9c4ba 9c8f7c'), r); B.frame = pick(FRAMES, r); B.awn = pick(AWN, r); B.awnings = r() < 0.55; B.kind = S; B.plain = !!spec.plain; if (spec.panel) B.panel = L(spec.panel)[0]; if (spec.frame) B.frame = L(spec.frame)[0]; if (hist && !spec.soot && !spec.stone && (spec.fronts || (!zone.clean && !B.old && !B.plain && r() < 0.25))) B.fronts = L(FRONTS);     // shop fronts painted one by one
  const base = { seed: seed & 65535, wear, clean: spec.wear != null && spec.wear <= 0.35 /* seen clean: less of the new stains */, col, trim: B.trim, acc: B.acc, tex: b.tint ? TEX.LIME : spec.tex ? TEX[spec.tex] : b.mat === 'stone' ? TEX.STONE : b.mat === 'concrete' ? TEX.CONCRETE : family(B, S, wear, rng(seed ^ 0x51ab)) }, W = B.W = {}; if (spec.skip) r(); /* one draw less than before: the bays stay where they were */ if (base.tex === TEX.BRICK) base.col = B.col = spec.col ? col : pick(BRICKS, r); else if (base.tex === TEX.RUBBLE) { const k = pick(QUARRY, r); base.col = B.col = spec.col ? col : k; base.trim = B.trim = spec.col && spec.trim ? B.trim : [0.52, 0.48, 0.4]; } const calm = { ...base, tex: base.tex === TEX.STONE ? TEX.STONE : TEX.SMOOTH };
  B.bay = hist ? 2.75 + r() * 0.55 : S === 'house' ? 3 + r() * 0.8 : S === 'industrial' ? 4.5 : S === 'church' ? 4.2 : 3 + r() * 0.5; if (spec.bay) B.bay = spec.bay; /* width of a window column */ B.ov = hist ? 0.62 : S === 'house' ? 0.45 : 0.35;
  const g = [B.bay, B.Hf, 1], big = b.area > 900; B.hood = 0; B.balc = 0;
  if (b.mat === 'glass' || kiosk || spec.glass || (b.type === 'office' && !hist && !spec.as) || /Robna kuća Rijeka/.test(b.name ?? '')) { B.glassy = true; W.up = { ...base, g, o: [B.bay / 2 - 0.04, B.up ? 0.85 : 0.1, B.Hf - 0.12, 0], fill: FILL.CURTAIN, depth: 0.06, col: spec.glass ? col : kiosk ? mix(col, [0.4, 0.42, 0.43], 0.4) : mix(col, [0.45, 0.43, 0.39], 0.78), trim: [0.4, 0.41, 0.42] }; }
  else if (hist) {
    const hw = 0.46 + r() * 0.13, low = B.Hf < 3.25, y0 = (low ? 0.62 : 0.8) + r() * 0.12, y1 = Math.min(B.Hf - (low ? 0.42 : 0.62), y0 + 1.95 + r() * 0.25), arch = r() < 0.12 && !low; B.hood = r() < 0.4 ? 2 : r() < 0.75 ? 1 : 0; if (arch) B.hood = 0; if (low) B.hood = Math.min(1, B.hood);
    W.up = { ...base, g, o: [hw, y0, y1, arch ? hw : 0], fill: FILL.WINDOW, mun: (r() < 0.5 ? 1 : 2) + (r() < 0.22 ? 128 : 0), shut: arch ? 0 : r() < 0.8 ? 1 : 0, sw: 0.13 + r() * 0.06, depth: 0.3, rust: r() < 0.45 && !B.old ? RUST.QUOINS : 0 }; B.balc = r() < 0.62 ? 1 + Math.floor(r() * 2.6) : 0; B.modil = r() < 0.4; B.courses = r() < 0.6 ? 2 : 1; if (spec.modil) B.modil = true; if (spec.courses) B.courses = spec.courses;
  } else if (S === 'house') { const hw = 0.5 + r() * 0.16; W.up = { ...base, g, o: [hw, 0.9, 2.25, 0], fill: FILL.WINDOW, mun: r() < 0.6 ? 0 : 1, shut: r() < 0.7 ? 1 : 0, sw: r() < 0.5 ? 0.1 : 0, depth: 0.24 }; if (!W.up.shut) W.up.fill = FILL.BLIND; if (r() < 0.45) B.balc = 4; }
  else if (S === 'tower') { const lo = r() < 0.6; W.up = { ...base, g, o: lo ? [B.bay / 2 - 0.16, 1.02, B.Hf - 0.18, 0] : [0.85, 0.85, 2.3, 0], fill: lo ? FILL.LOGGIA : FILL.BLIND, mun: 0, depth: lo ? 1.15 : 0.14, sw: 0, trim: B.panel }; W.alt = { ...base, g, o: [0.75, 0.9, 2.25, 0], fill: FILL.BLIND, mun: 0, depth: 0.14 }; }
  else if (S === 'industrial') { W.up = { ...base, g, o: [B.bay / 2 - 0.5, 0.6, Math.min(2.6, B.Hf - 0.3), 0], fill: FILL.INDUSTRIAL, depth: 0.14, wear: 0.4 + r() * 0.4 }; }
  else { const lo = r() < 0.35; W.up = { ...base, g, o: lo ? [B.bay / 2 - 0.2, 1.0, B.Hf - 0.22, 0] : [0.62 + r() * 0.32, 0.88, 2.28, 0], fill: lo ? FILL.LOGGIA : FILL.BLIND, mun: r() < 0.5 ? 0 : 3, depth: lo ? 1.05 : 0.15, trim: lo ? B.panel : B.trim, tex: r() < 0.22 ? TEX.CONCRETE : base.tex }; W.alt = { ...base, g, o: [0.6 + r() * 0.2, 0.9, 2.25, 0], fill: FILL.BLIND, mun: 0, depth: 0.15 }; B.balc = !lo && r() < 0.65 ? 5 : 0; if (spec.joined !== undefined && lo) { W.up = { ...W.up, fill: FILL.BLIND, o: [0.8, 0.88, 2.28, 0], depth: 0.15, trim: B.trim }; } }
  if (B.plain) { B.hood = 0; B.balc = 0; if (W.up) W.up.rust = 0; } if (spec.bare && W.up) W.up.shut = 0;
  if (spec.fill && W.up) W.up = { ...W.up, fill: FILL[spec.fill], shut: 0, o: [B.bay / 2 - 0.3, spec.tall ? 0.08 : 1, B.Hf - (spec.tall ? 0.1 : 0.3), 0], depth: spec.fill === 'LOGGIA' ? 1.1 : 0.2, rust: 0 }; if (spec.store || spec.noalt) W.alt = null; if (spec.boxes && W.up) { W.up = { ...W.up, fill: FILL.BLIND, mun: 0, shut: 0, sw: 0, o: [Math.min(1.05, B.bay / 2 - 0.35), 0.55, B.Hf - 0.45, 0], depth: 0.1, rust: RUST.PANELS, trim: [0.03, 0.03, 0.03] }; W.alt = null; }
  if (spec.grooves && W.up) W.up.rust = RUST.LINES;
  if (spec.ends) { W.up = { ...W.up, fill: FILL.LOGGIA, o: [B.bay / 2 - 0.16, 1.02, B.Hf - 0.18, 0], depth: 1.15 }; }
  { // what the spec of a single house overrides
    const u = W.up; B.spec = spec; B.lowRoof = lowRoof(b); if (spec.solid) B.solid = true; if (spec.awn) { B.awnings = true; B.awnAll = true; B.awn = pick(L(spec.awn), r); } if (spec.awn1) { B.awnings = B.awnAll = true; B.awn = L(spec.awn1)[0]; } if (spec.noawn) B.awnings = false; if (spec.balc !== undefined) B.balc = spec.balc; if (spec.hood !== undefined) B.hood = spec.hood; B.long = spec.long ?? 0; if (B.long) B.balc = 0;
    if (u) { if (spec.shut !== undefined) u.shut = spec.shut ? 1 : 0; if (spec.noq && u.rust === RUST.QUOINS) u.rust = 0; if (spec.quoins) u.rust = RUST.QUOINS; if (spec.dark) u.mun |= 128; if (spec.accframe && u.fill === FILL.WINDOW) u.mun |= 64; /* window frames in the accent colour */ if (spec.blinds) { u.fill = FILL.BLIND; u.mun = 0; } if (spec.wide) { u.fill = FILL.BLIND; u.mun = 0; u.shut = 0; u.o = [Math.min(0.85, B.bay / 2 - 0.4), 0.95, 2.22, 0]; } if (spec.win && u.o[3] < 0.02) { u.o = [u.o[0], u.o[1], u.o[2], spec.win === 'seg' ? 0.17 : u.o[0]]; u.shut = 0; B.hood = 0; } if (spec.bands) u.rust = RUST.BANDS; if (spec.blocked) { u.fill = FILL.BLOCKED; u.shut = 0; } }
    const q = rng(seed ^ 0x77e1); if (u && u.fill === FILL.BLIND && (spec.joined ?? (S === 'apartment' && q() < 0.34))) { // post-war fronts: the windows of a storey form one band
      B.joined = true; u.mun = 3; u.shut = 0; u.sw = 0; u.trim = light; u.o = [B.bay / 2 - 0.05, 0.94, Math.min(B.Hf - 0.3, 2.5), 0]; if (spec.joined === 2) W.alt = { ...u, o: [0.62, 0.94, Math.min(B.Hf - 0.3, 2.5), 0], mun: 0 }; else W.alt = null; if (spec.balc === undefined && B.balc === 5) B.balc = 0; if (spec.blind || q() < 0.4) { B.acc = u.acc = spec.blind ? L(spec.blind)[0] : pick(L('7a5c40 8b7355 6e6a60 a08d6c 5c6b5a'), q); u.mun |= 64; if (W.alt) { W.alt.acc = u.acc; W.alt.mun |= 64; } } }
    if (u && hist && !B.plain && u.fill === FILL.WINDOW && B.up > 2) { // tall windows on the first floor, small ones under the eaves
      const o = u.o, a = q(), t = q(), c = q(), arch = !o[3] && (spec.win1 === 'arch' || c < 0.16); if (arch || spec.win1 || a < 0.5) B.o1 = [o[0] + 0.04, Math.max(0.42, o[1] - 0.3), Math.min(B.Hf - (arch ? 0.42 : 0.55), o[2] + 0.22), arch ? o[0] + 0.04 : o[3] ? o[0] + 0.04 : 0];
      if (t < 0.4) B.oT = [o[0] - 0.02, o[1] + 0.12, Math.max(o[1] + 1.05, o[2] - 0.42), o[3]]; else if (t < 0.58 && !o[3]) B.oT = [o[0] + 0.03, 1.02, 1.92, 0]; }
    if (spec.topwin && u) B.oT = [Math.max(0.3, u.o[0] - 0.05), 1.05, 1.85, 0];      // low row of small windows under the cornice
    if (spec.blocks && u) u.rust = RUST.BLOCKS;      // the whole front of rough stone blocks
    if (spec.sq || spec.segs) for (const o of [u?.o, B.o1, B.oT]) if (o) o[3] = spec.segs ? 0.17 : 0;      // straight window heads
    if (spec.midarch && u && B.up > 2) { const o = u.o, hw = Math.max(o[0], 0.5); B.o1 = [hw, o[1] - 0.2, o[2] + 0.1, 0]; B.oT = [hw - 0.04, 1, Math.min(o[2] - 0.35, B.Hf - 1.2), 0]; u.o = [hw, o[1], Math.min(o[2] + 0.1, B.Hf - 0.75), hw]; u.shut = 0; B.hood = 0; }      // midarch: middle rows with round windows, the first and the last row straight; value = colour of the hoods over the round ones
    B.villa = villa(b, B.cx, B.cz); if (B.villa) B.balc = spec.stair ? 0 : 4;
  }
  if (b.fins) { W.up.col = [0.62, 0.62, 0.6]; W.up.trim = [0.5, 0.51, 0.52]; }
  // ground floor
  const stone = spec.rock ? L(spec.rock)[0] : lin(pick([0xc9c3b4, 0xb5afa3, 0xd2ccbf, 0xb9b0a0], r)), sooty = hist && (!!spec.soot || (!!zone.soot && r() < 0.65)), ashlar = (r() < 0.3 || sooty || !!spec.stone) && hist && !B.old && !B.fronts && !spec.ground, gcol = spec.ground ? L(spec.ground)[0] : hist ? (ashlar ? (sooty ? mul(stone, zone.soot ?? 0.3) : zone.clean ? stone : mul(stone, 0.78)) : r() < 0.4 ? mul(col, 0.94) : mix(col, lin(pick([0xe0d6c0, 0xd9ccac, 0xb7a384, 0xc4baa8, 0xa89d8c], r)), 0.75)) : r() < 0.4 ? mul(col, 0.75) : col; B.archShop = hist && ((spec.arch ?? r() < 0.42) || !!spec.archs) && !B.fronts;
  const slab = !B.old && !ashlar && !spec.ground && (S === 'tower' || S === 'apartment' || b.type === 'office' || b.type === 'retail') && r() < 0.6, gb = { ...base, col: slab ? pick(SLABS, r) : B.old || base.tex === TEX.BRICK ? (r() < 0.75 ? base.col : mul(base.col, 0.86)) : gcol, ...(spec.gcol ? { col: L(spec.gcol)[0] } : spec.bossed || spec.gown ? { col: gcol } : null), tex: spec.bossed ? TEX.STONE : spec.gtex ? TEX[spec.gtex] : ashlar ? TEX.STONE : slab ? TEX.SLAB : spec.ground && spec.canopy ? TEX.SLAB : hist && !B.old && wear0 < 0.2 && r() < 0.3 ? TEX.LUSTRO : base.tex, g: [B.bay, spec.aged ? 164 : 64, 1], rust: spec.bossed || spec.gblocks ? RUST.BLOCKS : spec.smooth ? 0 : spec.bands ? RUST.BANDS : hist ? (ashlar ? RUST.BLOCKS : (spec.lines || r() < 0.35) && !B.old && !B.fronts ? RUST.LINES : 0) : 0 }; if (spec.gjoint) gb.rust = RUST.LINES; if (grime) gb.col = mul(gb.col, 1 - grime * 0.7); if (S === 'tower' || (S === 'apartment' && (W.up.tex === TEX.CONCRETE || r() < 0.4))) { W.up.rust = RUST.PANELS; if (W.alt) W.alt.rust = RUST.PANELS; if (S === 'tower') { W.up.tex = TEX.CONCRETE; if (W.alt) W.alt.tex = TEX.CONCRETE; } } if (spec.plaster) for (const o of [W.up, W.alt]) if (o) { o.tex = base.tex; o.fade = true; if (o.rust === RUST.PANELS) o.rust = 0; } /* painted plaster: no joints of panels, no bare concrete, fades towards the top */ W.ground = gb; W.blank = style({ ...base, seed: base.seed }); W.gblank = style(gb); W.trim = style({ ...calm, col: B.trim, wear: 0.15 }); W.stone = style({ ...base, col: mul(stone, 0.9), wear: 0.2, tex: TEX.STONE });
  W.gutter = style({ ...calm, col: spec.gutter ? L(spec.gutter)[0] : [0.2, 0.15, 0.11], wear: 0 }); W.brick = style({ ...base, col: [0.4, 0.2, 0.125], wear: 0.1, tex: TEX.BRICK }); W.soff = style({ ...calm, col: spec.soff ? L(spec.soff)[0] : S === 'house' ? [0.5, 0.46, 0.4] : B.trim, wear: 0.1 }); B.big = big;
  { const g6 = [0.42, 0.385, 0.325], k = b.color || spec.col ? 0.25 : 0.4; W.fire0 = { ...base, col: mix(base.col, g6, k), rust: 6, wear: Math.max(0.42, wear), tex: base.tex === TEX.SMOOTH || base.tex === TEX.LUSTRO || base.tex === TEX.SLAB ? (seed % 3 ? TEX.LIME : TEX.WORN) : base.tex, g: [0, 0, 0, 0] }; if (spec.fireCol) W.fire0 = { ...W.fire0, col: L(spec.fireCol)[0], tex: TEX[spec.fireTex ?? 'BRICK'] }; W.fireG = style(W.fire0); }
  // roof
  const rf = b.roof === 'flat' && (hist || S === 'house' || S === 'church' || (S === 'apartment' && r() < 0.4)) ? 'hipped' : b.roof ?? 'hipped'; /* 'flat' is only a size based guess in the data */ B.flat = rf === 'flat' || B.glassy || (S === 'utility' && r() < 0.5) || S === 'tower'; B.pitch = rf === 'pyramidal' ? 0.55 : S === 'house' ? 0.4 + r() * 0.07 : S === 'industrial' ? 0.26 : S === 'church' ? 0.6 : 0.36 + r() * 0.05; B.maxRoof = b.roofH ?? (rf === 'pyramidal' ? 7 : hist ? 4.6 : S === 'house' ? 3.7 : 4);
  if (spec.flat) B.flat = true; else if (spec.tiles) B.flat = false; if (spec.ov) B.ov = spec.ov; B.gabled = spec.gable || rf === 'gabled' || S === 'church' || S === 'industrial' || (rf === 'hipped' && S === 'house' && r() < 0.4); B.parapet = B.flat && !spec.ruin ? (one ? 0.25 : 0.85) : 0; if (spec.parapet) B.parapet = spec.parapet; if (kiosk) { B.ov = 0.3; W.ground.rust = 0; W.ground.col = col; W.gblank = style(W.ground); } B.roofKind = S === 'industrial' && r() < 0.6 ? 2 : 0; if (B.roofKind === 2) B.roofCol = pick(L('8a8f90 7a6a60 8a6252 a0a4a2'), r); { const q = rng(seed ^ 0x3c1d); if (!B.roofKind && !B.old && !B.flat && q() < (S === 'apartment' ? 0.5 : S === 'historic' ? 0.13 : S === 'house' ? 0.09 : 0)) { B.roofKind = 2; B.roofCol = pick(SHEET, q); } B.flatCol = pick(L('c4beb4 9b978f b8a99a 6f6d6a a7a39b 8d857c c9b8a4'), q); }
  if (spec.tiles) { B.roofKind = 0; B.roofCol = pick(ROOFS, rng(seed ^ 5)); } if (spec.roofc) B.roofCol = L(spec.roofc)[0]; if (spec.sheet) B.roofKind = 2; if (spec.flatc) B.flatCol = L(spec.flatc)[0]; if (spec.ruin) { B.ruin = true; B.flat = true; }
  if (b.type === 'garages') { B.acc = pick(L('d6d3c8 c9c6bc b9b3a4 d6d3c8 7d8784 5a6e5c'), r); if (spec.acc && spec.own) B.acc = L(spec.acc)[0]; B.flat = true; B.parapet = 0.3; B.ov = 0.12; B.bay = 2.9; B.roofCol = [0.11, 0.11, 0.05]; }
  return B;
}

const STREET = new Set(['road', 'sidewalk', 'pedestrian', 'parking', 'steps']);
/** pieces of ground that lost their pavement (city.json: was 'sidewalk') still lie between a house and its street: front doors look for them */
const PAVED = new WeakMap(), pavedOnce = (city, x, z) => {
  let G = PAVED.get(city); if (!G) { PAVED.set(city, G = new Map()); for (const k of ['grass', 'paved', 'wild']) for (const s of city.surfaces?.[k] ?? []) if (s.was === 'sidewalk') { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of s.ring) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); } for (let i = Math.floor(x0 / 16); i <= Math.floor(x1 / 16); i++) for (let j = Math.floor(z0 / 16); j <= Math.floor(z1 / 16); j++) { const q = i * 4096 + j; if (!G.has(q)) G.set(q, []); G.get(q).push(s); } } }
  const inside = r => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  return (G.get(Math.floor(x / 16) * 4096 + Math.floor(z / 16)) ?? []).some(s => inside(s.ring) && !(s.holes ?? []).some(inside));
};
const twin = (B, fp, x, z) => { for (const i of fp.g.get(Math.floor(x / 24) * 4096 + Math.floor(z / 24)) ?? []) if (i !== B.bi && fp.list[i].part && fp.list[i].area < B.b.area && fp.list[i].y1 + fp.list[i].h > B.yE + 1 && fp.inside(i, x, z)) return true; return false; };
/** Splits a ring edge at passages and lays out bays. Pushes wall records to B.walls. */
export function planWalls(B, fp, ground, pass) {
  B.walls = []; const { b } = B, rings = [B.ring, ...B.holes]; let wi = 0; B.edgeInfo = [];
  rings.forEach((ring, ri) => {
    const info = []; B.edgeInfo.push(info);
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length], D = Math.hypot(q[0] - p[0], q[1] - p[1]); const rec = { open: 0, hide: 0, front: false, len: D }; info.push(rec); if (D < 0.05) return;
      const dx = (q[0] - p[0]) / D, dz = (q[1] - p[1]) / D, cuts = [];
      for (const r of pass ?? []) for (const [k, d] of [[0, 1], [r.pts.length - 1, -1]]) { // does this passage end lie on this edge
        const e = r.pts[k], s = (e[0] - p[0]) * dx + (e[2] - p[1]) * dz, dist = Math.abs((e[0] - p[0]) * dz - (e[2] - p[1]) * dx); void d;
        const o0 = r.pts[k ? Math.max(0, k - 4) : Math.min(r.pts.length - 1, 4)], ol = Math.hypot(e[0] - o0[0], e[2] - o0[2]) || 1, face = Math.abs(((e[0] - o0[0]) * dz - (e[2] - o0[2]) * dx) / ol), stub = k ? r.end : r.start;
        if (dist < (stub ? 1.7 : 0.8) && face > (stub ? 0.6 : 0.3) && s > -r.hw && s < D + r.hw) { const o = r.pts[k ? Math.max(0, k - 4) : Math.min(r.pts.length - 1, 4)], cs = Math.max(0.35, Math.abs(((e[0] - o[0]) * dz - (e[2] - o[2]) * dx) / (Math.hypot(e[0] - o[0], e[2] - o[2]) || 1))); r[k ? 'openEnd' : 'openStart'] = true; cuts.push([Math.max(0, s - r.hw / cs), Math.min(D, s + r.hw / cs), e[1]]); }
      }
      cuts.sort((a, c) => a[0] - c[0]); const parts = []; let s = 0; for (const c of cuts) { if (c[1] <= s) continue; if (c[0] > s + 0.05) parts.push([s, c[0], null]); parts.push([Math.max(s, c[0]), c[1], c[2]]); s = c[1]; } if (D > s + 0.05) parts.push([s, D, null]);
      for (const [s0, s1, gate] of parts) {
        const len = s1 - s0, w = { B, ax: p[0] + dx * s0, az: p[1] + dz * s0, dx, dz, nx: dz, nz: -dx, L: len, gate, ri, seed: (B.seed + 977 * wi++) & 65535, runs: [], bays: [] };
        let n = len < 1.5 ? 0 : Math.max(1, Math.round((len - 0.7) / B.bay)); w.n = n; w.m = n ? Math.min(0.5, len * 0.12) : 0; w.bw = n ? (len - 2 * w.m) / n : len; if (n && w.bw < 1.5) { w.n = n = 0; w.m = 0; w.bw = len; } { const c = B.spec.bays?.find(c => Math.hypot(w.ax + dx * len / 2 - c[0], w.az + dz * len / 2 - c[1]) < 1.5); if (c) { w.n = n = c[2]; w.m = Math.min(0.5, len * 0.12); w.bw = (len - 2 * w.m) / n; } } /* bays: [[x, z, number]]: so many windows side by side on this wall */ if ((B.spec.drum && len > 1.5 && len < 3) || (B.spec.single && Math.hypot(w.ax + dx * len / 2 - B.spec.single[0], w.az + dz * len / 2 - B.spec.single[1]) < 1.5)) { w.n = n = 1; w.m = 0; w.bw = len; }
        // frontage
        let hit = 0, walk = false; for (const f of [0.2, 0.5, 0.8]) for (const o of [1.2, 2.6, 4.5, 7, 11, 16]) { const x = w.ax + dx * len * f + w.nx * o, z = w.az + dz * len * f + w.nz * o; if (fp.top(x, z, B.bi) > -Infinity) break; let sf = ground.surfaceAt(x, z); if ((sf === 'grass' || sf === 'paved' || sf === 'wild') && pavedOnce(ground.city, x, z)) sf = 'sidewalk'; if (sf === 'parking' && B.spec?.yard) continue; // yard: the worn asphalt before this house is a yard, the pavement behind it counts
        if (STREET.has(sf)) { hit++; if (o < 5 && (sf === 'sidewalk' || sf === 'pedestrian')) walk = true; break; } }
        { // what stands across the street: distance and roof line, for the window reflections
          let best = 0, bd = 0, bt = 0; const cx = w.ax + dx * len / 2, cz = w.az + dz * len / 2; for (const o of [3, 5, 7, 9, 12, 15, 19, 24, 30, 38, 48, 60]) { const t = fp.top(cx + w.nx * o, cz + w.nz * o, B.bi); if (t === -Infinity) continue; const k = (t - B.y1 - 4) / o; if (k > best) { best = k; bd = o; bt = t; } if (o > 12 && best > 0.6) break; }
          w.opp = bd ? Math.min(127, Math.round(bd * 2)) + 128 * Math.max(1, Math.round(bt * 2)) : 0; }
        w.front = hit >= 2 && ri === 0; w.walk = walk && w.front; if (w.front) rec.front = true;
        // bays: party walls and floor lines
        const yT = B.y1 + B.Hg, cnt = Math.max(1, n); let cur = null;
        for (let k = 0; k < cnt; k++) {
          const u = n ? w.m + (k + 0.5) * w.bw : len / 2, x = w.ax + dx * u, z = w.az + dz * u, half = w.bw * 0.45;
          let c = fp.top(x + w.nx * 0.7, z + w.nz * 0.7, B.bi), who = fp.who; if (n <= 1) { const c2 = fp.top(x + w.nx * 0.25, z + w.nz * 0.25, B.bi); if (c2 > c) { c = c2; who = fp.who; } } const g = [-half, 0, half].map(h => ground.heightAt(x + dx * h + w.nx * 0.6, z + dz * h + w.nz * 0.6)), gMax = Math.max(...g), gMin = Math.min(...g);
          let lv = 0; if (B.up || B.Hg > 5 || B.villa || B.spec?.low || B.spec?.eave) while (yT - (lv + 1) * B.Hf - gMax > 2.75 && lv < 8) lv++; if (!B.up && !B.villa && !B.spec?.low && !B.spec?.eave) lv = 0; if (B.spec?.level) lv = 0; if (B.spec?.foot && lv >= B.spec.foot) { lv = B.spec.foot; } for (const q of B.spec?.rows ?? []) if (w.nx * q[0] + w.nz * q[1] > 0.97) lv = q[2]; /* rows: [[nx, nz, n]]: n rows above the ground floor on the walls that look this way, seen so on the street */ const dug = B.spec?.eave && yT - lv * B.Hf - gMax < 2.4;
          let y = yT - lv * B.Hf, rows = B.up + lv, state = 'open', bot = y; const ends = [0, k ? -w.bw / 2 : 0.06 - u, k < cnt - 1 ? w.bw / 2 : len - u - 0.06], slot = c > -Infinity && ends.some(h => fp.top(x + dx * h + w.nx * 0.36, z + dz * h + w.nz * 0.36, B.bi) < c - 0.5), soft = slot || (c > -Infinity && fp.soft?.has(who)), tw = ends.map(h => twin(B, fp, x + dx * h - w.nx * 0.5, z + dz * h - w.nz * 0.5)), tall = tw.some(Boolean), out = tall && !tw.every(Boolean) ? 0.03 : 0;
          if (out) { state = 'blank'; bot = gMin - 0.6; } else if (tall) state = 'hidden';                                             // a taller part stands flush in this wall
          else if (c > B.yE - 0.05 && !soft) state = 'hidden'; else if (c > B.yE - 3) { state = 'blank'; bot = soft ? gMin - 0.6 : c - 1.2; }
          else if (dug) { state = 'blank'; bot = Math.min(gMin - 0.6, B.yE - 0.5); } else if (c > gMax + 1.5) { if (B.hist && c - gMax > 7.5 && !(B.spec.over && w.nx * B.spec.over[0] + w.nz * B.spec.over[1] > 0.97)) { state = 'blank'; bot = c - 1.2; } else { state = 'above'; let j = -lv; while (yT + j * B.Hf < c - 0.2 && j < B.up) j++; y = yT + j * B.Hf; rows = B.up - j; bot = c - 1; } if (soft) bot = gMin - 0.6; }
          const party = tall || c > B.yE - 3;
          const half2 = n ? w.bw / 2 : len / 2, open = !party; if (open) rec.open += half2 * 2; else rec.hide += half2 * 2;
          const key = `${out}${state}|${y.toFixed(2)}|${rows}`; if (cur && cur.key === key) { cur.i1 = k; cur.bot = Math.min(cur.bot, bot); } else w.runs.push(cur = { key, state, i0: k, i1: k, y, rows, lv, bot, out });
          if (state === 'open') w.bays.push({ i: k, x, z, yT: y, g: gMax + 0.13, gd: Math.max(...[-0.7, 0, 0.7].map(h => ground.heightAt(x + dx * h + w.nx * 0.45, z + dz * h + w.nz * 0.45))) + 0.13, fall: gMax - gMin, gs: gMax - gMin > 0.22 && w.front ? [-4, -3, -2, -1, 0, 1, 2, 3, 4].map(h => ground.heightAt(x + dx * h * w.bw / 8 + w.nx * 0.35, z + dz * h * w.bw / 8 + w.nz * 0.35)) : null, g0: ground.heightAt(x - dx * half2 + w.nx * 0.2, z - dz * half2 + w.nz * 0.2), g1: ground.heightAt(x + dx * half2 + w.nx * 0.2, z + dz * half2 + w.nz * 0.2), gMin, use: null, sign: null });
        }
        B.walls.push(w);
      }
    });
  });
  void b;
  // side walls towards a gap are often blind: the next house was never built or is gone
  const bare = w => { const p = B.spec.fireAt; return !!p && w.n > 0 && w.bays.length > 0 && Math.hypot(w.ax + w.dx * w.L / 2 - p[0], w.az + w.dz * w.L / 2 - p[1]) < 3; }; if ((B.hist || B.spec.iron) && !B.plain && !B.glassy && !B.archWall) { const m = B.walls.filter(w => w.front && w.n).sort((a, c) => c.L - a.L)[0]; if (m) for (const w of B.walls) { if (!bare(w) && (!B.hist || w === m || w.ri || (w.walk && !B.spec.fire) || w.gate !== null || w.L < 6.5 || w.L > 19 || !w.n || w.runs.length !== 1 || w.runs[0].state !== 'open' || Math.abs(w.dx * m.dx + w.dz * m.dz) > 0.35 || (w.seed * 13 + B.seed) % 100 > (B.spec.fire ? 99 : B.spec.fire === false ? -1 : 27))) continue; w.fire = true; w.bays0 = w.bays; const g = Math.min(...w.bays.map(q => q.gMin)); w.g = w.bays.reduce((s, q) => Math.min(s, q.g), 1e9) - 0.13; w.runs = [{ state: 'blank', i0: 0, i1: w.n - 1, y: B.y1, rows: 0, lv: 0, bot: g - 0.6, out: 0, ground: true }]; w.bays = []; } }
}

// interior behind the glass: 0 closed, 11..21 see KIND, 1 bakery, 2 clothes, 3 cafe / bar, 4 bank / office, 5 pharmacy, 6 books, 7 grocery, 8 hairdresser and services, 9 optician, 10 phones
const KIND = [[11, /tobacco|newsagent|trafik|tisak|duhan/i], [12, /jewel|watch|zlatar|zlato|urar|srebr|argentum/i], [13, /butcher|mesnic/i], [14, /florist|flower|cvje|garden/i], [21, /greengrocer|voće|farm/i], [16, /shoes|obuć|postolar|bag|leather/i], [1, /bakery|pastry|confectionery|ice_cream|pekar|slasti|chocolate/i], [19, /wine|alcohol|vinotek|deli|cheese|beverages/i], [17, /restaurant|pizz|konoba|bistro|buffet|trattoria|grill/i], [24, /fast_food|sandwich|burger|kebab|snack/i], [3, /cafe|caffe|coffee|kavana|tea\b/i], [22, /\bbar\b|pub|nightclub|gambling|casino/i], [23, /hostel|hotel|guest|studio|driving_school|community|social/i], [9, /optic|optik/i], [10, /mobile_phone|electronics|computer|telecom|mobitel|hifi/i], [25, /chemist|perfum|cosmet|beauty_supply|drogerij/i], [5, /pharmacy|doctors|dentist|clinic|hospital|health|ljekarn/i], [15, /antique|antikvar|gallery|galerij|museum|muzej|gift|art$|craft|suvenir/i], [6, /books|stationery|library|music|copyshop|knjiž|papir|foto|camera|photo/i], [18, /travel|estate|insurance|nekretn|agencij|ticket|car_rental/i], [20, /houseware|household|fabric|curtain|tekstil|textile|furniture|interior|hardware|doityourself|željez|kitchen|paint|lamps|toys/i], [2, /clothes|fashion|sports|tailor|outdoor|boutique|moda|butik|kroja/i], [7, /supermarket|convenience|kiosk|dairy|variety|food|agrarian|department/i], [4, /bank|bureau|post_office|pošta|police|courthouse|lottery|school|office/i], [8, /hairdresser|beauty|friz|salon|massage|laundry/i]];
/** trade first, then trade and name together */
export const signKind = (type, name) => KIND.find(k => k[1].test(type ?? ''))?.[0] ?? (type === 'cinema' ? 23 : type === 'lighting' ? 20 : shopKind(`${type} ${name}`));
export const shopKind = t => KIND.find(k => k[1].test(t))?.[0] ?? [2, 15, 20, 6, 16, 18, 8][[...t].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 7];
/** Bays of one shop share an interior: a sign rules its own bay and the next two, unsigned stretches get something of their own. */
const recent = [], twin2 = (k, R) => (k === 3 && R() < 0.45 ? 26 : k === 2 && R() < 0.4 ? 27 : k);     // a second picture for the trades that are everywhere
/** rows beside the race circuits in which the same shop window stood two to four times within a few houses */
const VARY = new Set([102273993, 437182259, -6483051, 489083937, -7184644, 453590153]), APART = 22, town = new WeakMap(), MIXED = [2, 20, 6, 16, 15, 8, 27, 25, 14, 19, 12, 9, 18, 26, 11, 23, 5, 4];
/** Unnamed shops of these houses take another trade when the same window already stands within APART metres. No draw from R, so the rest of the town stays as it is; the list hangs on the footprints, which every build makes anew */
function vary(B) {
  let all = town.get(B.fp); if (!all) town.set(B.fp, all = []); const own = []; for (const w of B.walls) for (const q of w.bays) if (q.use === 'shop') { if (!q.ri || !own.length) own.push({ l: [], w }); own.at(-1).l.push(q); }
  for (const s of own) { s.x = s.l.reduce((a, q) => a + q.x, 0) / s.l.length; s.z = s.l.reduce((a, q) => a + q.z, 0) / s.l.length; s.k = s.l[0].kind; s.free = VARY.has(B.b.id) && !B.spec?.office && !s.l.some(q => q.text || q.sign); if (!s.free) all.push(s); }
  for (const s of own) if (s.free) { const gap = k => all.reduce((m, o) => (o.k === k ? Math.min(m, Math.hypot(o.x - s.x, o.z - s.z)) : m), 1e9);
    if (gap(s.k) < APART) { const n = MIXED.length, h = (s.w.seed + s.l[0].i * 5) % n; let best = s.k, d = gap(s.k); for (let i = 0; i < n && d < APART; i++) { const k = MIXED[(h + i) % n], g = gap(k); if (g > d) { d = g; best = k; } } s.k = best; for (const q of s.l) q.kind = best; } all.push(s); }
}
export function planShops(B, trade, R, centre) {
  const used = k => { recent.push(k); if (recent.length > 5) recent.shift(); };
  for (const w of B.walls) {
    let prev = -9, kind = -1, real = null, left = 0, grp = [], paint = null;
    for (const q of w.bays) {
      if (q.use !== 'shop') { left = 0; grp = []; continue; } if (grp.length && grp.at(-1).i !== q.i - 1) left = 0; let t = q.sign, nk = null; if (!t && w.walk && centre && !q.nos && !B.spec?.office && left < 1 && q.i - prev > 1 && R() < 0.42) { const v = trade(q.x, q.z, R); if (v) { t = v.n; nk = v.kind; } }
      if (t) { q.text = t; prev = q.i; real = q.sign ? signKind(q.signType, t) : null; kind = nk ?? shopKind(q.sign ? `${q.signType} ${t}` : t); used(kind); kind = twin2(kind, R); grp = []; left = R() < 0.45 ? 2 : 1; paint = B.fronts?.[Math.floor(R() * B.fronts.length)]; } else if (left < 1) { real = null; { const v = !B.spec?.office && R() < 0.74 ? trade(q.x, q.z, R) : null; kind = B.spec?.office ? 4 : v ? v.kind : [0, 0, 4, 18, 23, 20][Math.floor(R() * 5.99)]; } used(kind); kind = twin2(kind, R); grp = []; left = R() < 0.5 ? 2 : 1; paint = B.fronts?.[Math.floor(R() * B.fronts.length)]; }
      q.kind = real === null || (real === 3 && kind === 26) || (real === 2 && kind === 27) ? kind : real; q.paint = paint; left--; grp.push(q); const mir = grp.length > 1 ? grp[0].mir : R() < 0.5; grp.forEach((o, i) => { o.ri = i; o.rn = Math.min(3, grp.length); o.mir = mir; });     // bays of one shop share one room
    }
    if (B.spec?.cafe) for (const q of w.bays) if (q.use === 'shop' && Math.hypot(q.x - B.spec.cafe[0], q.z - B.spec.cafe[1]) < B.spec.cafe[2]) { q.kind = 3; q.ri = 0; q.rn = 1; }      // seen as a cafe: set after the draws, the neighbours keep theirs
  }
  if (B.spec?.uses) for (const w of B.walls) for (const q of w.bays) if (q.mute) q.text = null;      // uses with x: nobody saw a name here
  if (B.spec?.winonly) for (const w of B.walls) for (const q of w.bays) if (q.use === 'shop' && Math.hypot(q.x - B.spec.winonly[0], q.z - B.spec.winonly[1]) < B.spec.winonly[2]) { q.ri = 1; q.rn = 2; }      // winonly: shop window without a door
  vary(B);
}

/** wood or metal of a shop front by its trade; null = as the house has it */
const FRONT = { 3: ['1b2a22', '2a1512', '15161a', '3a2413', '20303a'], 17: ['3a2413', '2a1512', '4a2c16'], 1: ['4a2c16', '5c3a1e', 'c9bfa8'], 4: ['9a9c9e', '5d6063'], 5: ['c9cdca', '2c6a45'], 7: ['9a9c9e', '7c8083'], 10: ['26282b', '9a9c9e'], 12: ['2a1512', '1c1a18'] }; FRONT[22] = FRONT[26] = FRONT[3]; FRONT[24] = ['7a1f1a', '26282b', 'b8842a'];
export const frontOf = (B, q) => { const D = B.spec?.doors; if (D) return L(q.x > D[0] && q.x < D[1] ? D[2] : D[3])[0]; const l = B.fronts || B.glassy ? null : FRONT[q.kind]; return l ? L(l[(B.seed + (q.i - (q.ri ?? 0)) * 3) % l.length])[0] : B.frame; };
/** lowest and highest ground in front of a bay between a and b (metres from its middle; one number: both sides) */
export const groundIn = (q, w, a, b = -a) => { if (!q.gs) return [q.gMin, q.g - 0.13]; if (a > b) [a, b] = [b, a]; const at = u => { const t = Math.min(7.999, Math.max(0, (u / w.bw + 0.5) * 8)), i = Math.floor(t); return q.gs[i] + (q.gs[i + 1] - q.gs[i]) * (t - i); }; let lo = 1e9, hi = -1e9; for (let k = 0; k <= 8; k++) { const y = at(a + (b - a) * k / 8); lo = Math.min(lo, y); hi = Math.max(hi, y); } return [lo, hi]; };
/** Ground floor uses. Signs were attached to bays before this runs. */
export function planGround(B, centre) {
  const { r, hist, kind } = B; let doors = 0; const byBays = l => l.filter(w => w.n && w.bays.length).sort((a, c) => c.L - a.L)[0], door = B.spec?.main ? B.spec.main : B.b.tint ? [0, 1].map(k => (B.b.ring[0][k] + B.b.ring[1][k]) / 2) : null, main = door ? B.walls.reduce((m, w) => { const d = Math.hypot(w.ax + w.dx * w.L / 2 - door[0], w.az + w.dz * w.L / 2 - door[1]); return d < m[0] ? [d, w] : m; }, [1e9, null])[1] : byBays(B.walls.filter(w => w.front)) ?? byBays(B.walls) ?? B.walls[0];      // garages open to the lane
  const shops = hist ? (centre ? 0.93 : 0.5) : kind === 'apartment' ? (centre ? 0.6 : 0.22) : kind === 'tower' ? 0.5 : B.b.type === 'retail' ? 0.9 : 0.03, trade = (B.spec?.shops ?? r() < shops) && !B.plain, keep = B.spec?.shops === 'keep';
  if (B.spec?.mural) { const [mx, mz] = B.spec.mural; let m = 0; for (const w of B.walls) { if (w.gate !== null || w.L < 8) continue; const x = mx - w.ax - w.dx * w.L / 2, z = mz - w.az - w.dz * w.L / 2, s = (x * w.nx + z * w.nz) / (Math.hypot(x, z) || 1) * Math.min(w.L, 24); if (s > m) { m = s; B.mural = w; } } }
  if (B.spec?.quay) { const { at, h } = B.spec.quay, w = B.walls.find(w => w.L > 60 && Math.abs((at[0] - w.ax) * w.nx + (at[1] - w.az) * w.nz) < 1.5); if (w) { B.quay = w; for (const q of w.bays) q.g += h - 0.1; } }      // quay: loading ramp before this wall, doors and windows start from its floor
  for (const w of B.walls) {
    if (w.gate !== null) { w.bays.forEach(q => { q.use = 'gate'; }); continue; }
    const mid = w.bays.length ? w.bays[B.spec?.mid ?? Math.floor(w.bays.length / 2)] ?? null : null, every = 6 + Math.floor(r() * 3);
    for (const q of w.bays) {
      const H = q.yT - q.g, wide = w.bw > 2.1 && w.n > 0; if (!w.n) { q.use = 'blank'; continue; }
      if (B.spec?.store && (q.use === 'door' || q.use === 'window')) q.use = 'blank';
      if (B.spec?.counter) q.use = w.nx * B.spec.counter[0] + w.nz * B.spec.counter[1] > 0.8 ? 'shop' : 'blank';
      else if (q.sign && !B.spec?.hall) q.use = 'shop';
      else if (H < 2.3) q.use = 'blank';
      else if (kind === 'utility') q.use = w === main && wide && !B.ruin && !B.spec?.noroll ? 'roller' : 'blank';
      else if (kind === 'industrial' && B.spec?.hdoor && w === main && q === mid) { q.use = 'door'; doors++; }      // hdoor: a hall with a front door
      else if (kind === 'industrial') q.use = B.spec?.nowin ? 'blank' : !B.spec?.noroll && w.L > 14 && q.i % 3 === 1 ? 'roller' : B.spec?.bricked && w.front ? 'closed' : 'high';
      else if (B.spec?.gates && w.front && q.i % 4 === 1) q.use = 'roller';
      else if (kind === 'church') q.use = q === mid && w === main ? 'door' : 'tall';
      else if (B.glassy && !B.spec?.open) q.use = kind === 'kiosk' && !w.front && q.i % 2 ? 'blank' : 'shop';
      else if (w === main && (q === mid || (w.n > every && q.i % every === 2))) { q.use = 'door'; doors++; }
      else if (w.front && trade && wide && (w.walk || B.spec?.shops) && (!B.spec?.shopAt || Math.hypot(w.ax + w.dx * w.L / 2 - B.spec.shopAt[0], w.az + w.dz * w.L / 2 - B.spec.shopAt[1]) < 3) && (!B.spec?.noShop || Math.hypot(q.x - B.spec.noShop[0], q.z - B.spec.noShop[1]) > B.spec.noShop[2])) { const v = r() < 0.84; q.use = v && (keep || !q.nos) ? 'shop' : 'window'; }
      else if (kind === 'house' && w.front && wide && r() < (B.villa ? 0.5 : 0.16) && !B.spec?.noroll) q.use = 'roller';
      else q.use = w.front || r() < 0.7 ? 'window' : 'blank';
      if (B.spec?.foot && q.yT - q.g > 5.2) { q.use = 'blank'; q.sign = null; } if (B.spec?.open && w.front && q.use === 'window') q.use = 'blank'; if (q.use === 'shop' && !wide && !q.sign) q.use = 'window'; { const c = B.spec?.clear; if ((c && Math.hypot(q.x - c[0], q.z - c[1]) < c[2]) || B.spec?.plainAt?.some(p => Math.hypot(w.ax + w.dx * w.L / 2 - p[0], w.az + w.dz * w.L / 2 - p[1]) < 1.5)) { q.use = 'blank'; q.sign = null; } } if (B.spec?.uses && !w.ri) { const u = B.spec.uses.find(u => Math.hypot(q.x - u[0], q.z - u[1]) < 1.3); if (u) { if (u[2] === 'door') doors++; q.use = u[2]; q.wide = u[3]; if (u[4] === 'x') { q.sign = null; q.mute = true; } else if (u[4]) { const o = w.bays.find(b => b.i === q.i + u[4]); if (o?.sign) { q.sign = o.sign; o.sign = null; } } } }      // uses: [[x, z, use, half width]]: what stands in the bay at this place; clear: a stretch of wall kept free for a painting of props
 if (B.spec?.closed && w.front && (q.use === 'shop' || q.use === 'window')) { q.use = 'closed'; q.sign = null; }
      { const g = B.spec?.pillared; if (g && !q.sign && g.at.some(p => Math.hypot(w.ax + w.dx * w.L / 2 - p[0], w.az + w.dz * w.L / 2 - p[1]) < 2.5)) { q.use = 'blank'; q.paint = L(g.col)[0]; q.hole = g.bays.includes(q.i); } }      // concrete ground floor with dark openings between pillars
      { const g = B.spec?.metal; if (g && !q.sign && q.use !== 'gate' && q.i <= g.last && g.at.some(p => Math.hypot(w.ax + w.dx * w.L / 2 - p[0], w.az + w.dz * w.L / 2 - p[1]) < 2.5)) { q.use = 'blank'; q.paint = L(g.col)[0]; q.pane = true; } }      // metal: grey metal ground floor with one large pane in every bay
      for (const [x, z, r, h] of B.spec?.tint ?? []) if (Math.hypot(q.x - x, q.z - z) < r) q.paint = L(h)[0];
      if (q.use === 'roller') { const [lo, hi] = groundIn(q, w, Math.min(w.bw / 2 - 0.2, kind === 'industrial' ? 1.9 : 1.35)); const alt = kind === 'industrial' ? 'high' : 'window'; if (q.fall > 1 && B.b.type !== 'garages') q.use = alt; else if (hi - lo > 0.55 && B.b.type !== 'garages') q.draw = alt; /* looks like a window; for the trees (props/flora/blocked.js) it stays a garage door, so nothing solid moves */ else q.g = Math.min(q.g - 0.1, hi + 0.03); } if (q.use === 'door') q.g = Math.min(q.g, q.gd - (q.fall > 0.3 ? 0.08 : 0)) + (B.spec?.flight ? 0.5 : 0); if (w === B.mural && q.use !== 'door') q.use = 'blank';      // on a steep street a door stands on the ground in front of itself, not on the highest point of its bay
    }
  }
  for (const [x, z] of B.spec?.entry ?? []) { let m = null, d0 = 1.6; for (const w of B.walls) if (w.front && w.n && w.gate === null) for (const q of w.bays) { const d = Math.hypot(q.x - x, q.z - z); if (q.use === 'window' && !q.sign && d < d0) { d0 = d; m = q; } } if (m) { m.draw = 'door'; m.g = Math.min(m.g, m.gd - (m.fall > 0.3 ? 0.08 : 0)); } }      // entry: [[x, z], ...] a window bay that is an entrance in reality. Only the look: the planting reads q.use and stays as it is
  for (const V of [B.spec?.vault, B.spec?.vault2]) if (V) { const [x, z] = V; let m = null, d0 = 6; for (const w of B.walls) if (w.front && w.n && w.gate === null) for (const q of w.bays) { const d = Math.hypot(q.x - x, q.z - z); if (q.use !== 'door' && q.draw !== 'vault' && !q.sign && q.yT - q.g > 2.6 && d < d0) { d0 = d; m = q; } } if (m) m.draw = 'vault'; }      // passage arch: only the look, the wall stays closed for cars
}
