// Modelling side of the landmarks: builds every building at each level of detail. Runs in tools/bake_landmarks.mjs, or in the game with ?lmbuild=1.
import * as THREE from 'three';
import { Builder, edge, offset, bays, storeys, STRING, CORNICE } from './kit.js';
import { REG, atlas } from './materials.js';
import { RREG, reliefHeights } from './relief.js';
import { radio, fenice, zabica } from './town.js';
import { bonavia } from './bonavia.js';
import { kolodvor } from './kolodvor.js';
import { modello } from './modello.js';
import { robna, banka, sud, stupici, titov, silosi, resetka, ulaz } from './modern.js';
import { vijadukt } from './vijadukt.js';
import { luka, kontinental, nadvoznjak } from './front.js';
import { dizalice, ivex, mostic } from './harbour.js';
import { secerana, knjiznica } from './secerana.js';
import { administracija, rinaldi, splitska, toranjHauszmann } from './riva.js';
import { mostBranitelja, spomenVrt } from './spomenik.js';
import { lukVodovodna, vijaduktSkoljic } from './lukovi.js';
import { dimnjakHartera, skladisteBrajdica, portalBanska } from './istok.js';
import { halaVodovodna, uredRuziceva } from './dvorane.js';
import { galerija } from './galerija.js';
import { ploech } from './ploech.js';
import { stross } from './stross.js';
import { paviljoni, kucaRackoga } from './paviljoni.js';
import { terasaKovacica, terasaCiottina } from './stubiste.js';
import { sinagoga } from './sinagoga.js';
import { toranj, jadran, neboder } from './centre.js';
import { vid, hnk } from './culture.js';
import { trznice, ribarnica } from './market.js';
import { kosi, bdm, nikola, jeronim, kapucini, trsat, georgije } from './churches.js';
import { guverner, turska, filodrammatica, palace, exportdrvo, botel, monuments } from './city.js';



/** run all builders for levels 0..3; returns {parts: [{name, lv: [parts per level]}], skip, list, colliders, ms} */
export function buildAll(ctx, only = null, levels = [0, 1, 2, 3]) {
  if (!REG.hnk) atlas(1); if (!RREG.garland) reliefHeights(); // sign and ornament regions are registered while drawing
  const t0 = performance.now(), byId = new Map(ctx.city.buildings.map(b => [b.id, b])), skip = new Set(), list = [], byName = new Map(), colliders = [], lamps = []; let first = true;
  const C = { addSegment: (...a) => { if (first) colliders.push([0, ...a]); }, addCircle: (...a) => { if (first) colliders.push([1, ...a]); }, addRing: (r, y0, y1, k) => r.forEach((p, i) => { const q = r[(i + 1) % r.length]; C.addSegment(p[0], p[1], q[0], q[1], y0, y1, k); }) };
  const K = {
    ctx, city: ctx.city, G: ctx.ground, C, byId: id => byId.get(id), skip, list,
    /** take a building over from buildings.js; name = discovery entry */
    own(id, name, r = 45) { const o = byId.get(id); if (!o) { console.warn('landmark footprint missing', id, name); return null; } skip.add(id); if (name) { let x = 0, z = 0; for (const p of o.ring) { x += p[0]; z += p[1]; } K.point(name, x / o.ring.length, z / o.ring.length, r); } return o; },
    point(name, x, z, r = 35) { if (first) list.push({ name, x, z, r }); },
    b: name => { const b = new Builder(name); b.G = ctx.ground; return b; },
    done(b) { if (!byName.has(b.name)) byName.set(b.name, { name: b.name, lv: [] }); byName.get(b.name).lv[Builder.level] = b.parts(ctx.ground); },
    ringCollider(ring, y, top) { C.addRing(ring, y - 1, top, 'building'); },
    palazzo, flag,
    /** plain wall light of the last decades: a bulkhead drum or a short bar; lights the pavement like the lantern */
    wallLamp(b, F, u, v, w = 0, bar = 0) { const p = F(u, v, w + 0.3); if (first) lamps.push({ x: +p[0].toFixed(2), y: +p[1].toFixed(2), z: +p[2].toFixed(2) }); if (Builder.level > 1) return; const k = [b.m, b.c, b.d, b.flood], h = bar || 0.17; b.set('paint', '#3a3d3e', false); b.box(F, u - h - 0.03, u + h + 0.03, v - 0.02, v + 0.13, w, w + 0.17, true, false); b.set('paint', '#fff0d2', false); b.flood = () => 2.3; b.box(F, u - h, u + h, v - 0.09, v - 0.02, w + 0.02, w + 0.15, true, false); b.flood = k[3]; b.set(k[0], k[1], k[2]); },
    /** wall lantern on an iron arm; its light pool is drawn by the environment (landmarks.js hands lamps over) */
    lantern(b, F, u, v, w = 0, s = 1) { const p = F(u, v, w + 0.5 * s); if (first) lamps.push({ x: +p[0].toFixed(2), y: +p[1].toFixed(2), z: +p[2].toFixed(2) }); if (Builder.level > 1) return; const k = [b.m, b.c, b.d, b.flood], B = (a, e, y0, y1, w0, w1) => b.box(F, u + a * s, u + e * s, v + y0 * s, v + y1 * s, w + w0 * s, w + w1 * s, true, true); b.set('paint', '#1d2021', false); B(-0.05, 0.05, 0.28, 0.62, 0, 0.03); B(-0.018, 0.018, 0.5, 0.54, 0, 0.52); B(-0.17, 0.17, 0.3, 0.34, 0.33, 0.67); B(-0.09, 0.09, 0.34, 0.42, 0.41, 0.59); B(-0.11, 0.11, -0.2, -0.16, 0.39, 0.61); for (const a of [-1, 1]) for (const e of [-1, 1]) B(a * 0.125 - 0.012, a * 0.125 + 0.012, -0.18, 0.32, 0.5 + e * 0.125 - 0.012, 0.5 + e * 0.125 + 0.012); b.set('paint', '#fff0d2', false); b.flood = () => 2.3; B(-0.11, 0.11, -0.16, 0.3, 0.39, 0.61); b.flood = k[3]; b.set(k[0], k[1], k[2]); },
  };
  for (const level of levels) { Builder.level = level;
    for (const f of [toranj, jadran, neboder, vid, hnk, modello, trznice, ribarnica, guverner, kosi, bdm, nikola, jeronim, kapucini, trsat, turska, filodrammatica, palace, kolodvor, exportdrvo, botel, monuments, radio, bonavia, fenice, zabica, robna, banka, sud, stupici, titov, silosi, resetka, vijadukt, ulaz, ploech, stross, luka, kontinental, nadvoznjak, dizalice, ivex, mostic, galerija, lukVodovodna, vijaduktSkoljic, dimnjakHartera, skladisteBrajdica, portalBanska, halaVodovodna, uredRuziceva, georgije, paviljoni, secerana, knjiznica, mostBranitelja, spomenVrt, sinagoga, administracija, rinaldi, splitska, toranjHauszmann, kucaRackoga, terasaKovacica, terasaCiottina]) {
      if (only && !only.includes(f.name)) continue;
      const s = new Set(skip), n = list.length; try { f(K); } catch (e) { console.error(`[landmark ${f.name} level ${level}]`, e); if (first) { for (const id of skip) if (!s.has(id)) skip.delete(id); list.length = n; } }
    } first = false; }
  Builder.level = 0; return { parts: [...byName.values()], skip: [...skip], list, colliders, lamps, ms: Math.round(performance.now() - t0) };
}

const shopSeed = new Map();
/** Croatian tricolour on a short staff */
function flag(b, x, y, z, s = 1) { const F = (u, v, w) => [x + u * s, y + v * s, z + w * s], k = [b.m, b.c, b.d]; for (const [i, c] of ['#1f3f8f', '#f2f2f2', '#c8202c'].entries()) { b.set('plaster', c); b.box(F, 0.05, 1.6, i * 0.27, (i + 1) * 0.27, -0.01, 0.01, true, true); } b.set(...k); }

/** letters straight on a wall: at least 7 : 1 against it, the same rule as in buildings/signs.js. The hue stays, the letter gets darker on a light wall and lighter on a dark one */
const lum = h => [1, 3, 5].reduce((s, i, k) => s + [0.3, 0.6, 0.1][k] * (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2, 0);
export const ink = (h, wall) => { const w = lum(wall), up = w < 0.2; for (let k = 0; k < 10; k++) { const l = lum(h); if ((Math.max(l, w) + 0.05) / (Math.min(l, w) + 0.05) >= 7) break; h = '#' + [1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16); return Math.round(up ? v + (255 - v) / 4 : v * 0.8).toString(16).padStart(2, '0'); }).join(''); } return h; };
/** invented traders: fascia key, interior kind, fascia colour, joinery colour, awning */
export const TRADE = [['shop0', 1, '#5a3a22', '#4b2f1d', ['#e9dcc0', '#8a3b2a']], ['shop1', 9, '#23507a', '#2d3438', null], ['shop2', 5, '#1f6b45', '#dfe3df', null], ['shop3', 6, '#4a2230', '#3b1f28', ['#6d2f3b', null]], ['shop4', 9, '#22201e', '#2a2623', null], ['shop5', 7, '#36532f', '#33482e', ['#4f7446', '#ece6d4']], ['shop6', 2, '#1c1d1f', '#202224', null], ['shop7', 3, '#4c2f1c', '#3d2718', ['#e4d8bd', null]], ['shop8', 1, '#8c4a56', '#ded6cc', ['#e8c9c6', '#f3ece2']], ['shop9', 4, '#1d3f66', '#5c6166', null], ['shop10', 2, '#3a3a3c', '#2c2e30', null], ['shop11', 4, '#2b6a86', '#e4e4e0', null], ['shop12', 6, '#7c5a1e', '#4a3c22', null], ['shop13', 3, '#27403a', '#22352f', ['#2f5a4c', null]]];
const DOORS = ['#3f4a38', '#5b3a26', '#2f4a55', '#6a2f2a', '#4b3b2d'];
/** what stands in ground-floor bay j of n: a pair of shop bays, then a house door */
export const groundBay = (j, n, seed, r = 0.45) => { const g = n < 3 ? 0 : Math.floor(j / 3), p = n < 3 ? j : j % 3, t = TRADE[(seed * 5 + g * 3) % TRADE.length]; return n >= 3 && p === 2 ? { leaf: DOORS[(seed + g) % DOORS.length], trade: null, lead: false } : { shop: { k: t[1], c: t[3], rc: r > 0.4 && (seed + g) % 2 ? '#8d8678' : null, r, door: p === 0 && n > 1 ? 1 : n === 1 ? 0 : null }, trade: t, lead: p === 0, pair: p === 0 && j + 1 < n }; };

/** Generic 19th century town house on a footprint: shop floor, n upper storeys with trims and shutters, cornice, roof. */
function palazzo(b, o, { y, gh = 4.6, fl = 3, fh = 3.6, bay = 3, col = '#ddd', gcol = col, mat = 'plaster', gmat = 'plaster', trim = '#eee8da', win = [1.1, 1.9], arch = [], ped = [], shut = [], blind = null, frame = '#ece8dc', cornice = 0.7, skip = new Set(), plain = new Set(), roof = ['tiles', '#a8583c', 2, 1.3], shopArch = true, shop = null, top = 0.45, minW = 2.6, string = true, quoin = null, seed = 0, plinth = '#aaa496', shops = true, tint = null, gq = null, pipe = undefined, foot = false, mats = null, bare = [], gtone = null, owin = null }) {
  if (!shopSeed.has(o.id)) shopSeed.set(o.id, seed || shopSeed.size + 1); const sd = shopSeed.get(o.id);
  const r = o.ring, H = gh + fl * (Array.isArray(fh) ? fh.reduce((a, c) => a + c, 0) / fl : fh);
  r.forEach((_, i) => {
    if (skip.has(i)) return; const F = edge(r, i, y), W = F.W, n = Math.max(1, Math.round(W / (typeof bay === 'function' ? bay(i) : bay))); if (tint) [col, gcol] = tint(i); const front = j => gq?.(i, j, n) ?? (shops ? groundBay(j, n, sd + i) : {});
    if (plain.has(i) || W < minW) { b.set(gmat, gcol, false); b.rect(F, 0, W, -1.5, gh); b.set(mat, col); b.rect(F, 0, W, gh, H + top); return; }
    b.set(gmat, gcol, false); b.rect(F, 0, W, -1.5, 0); const sw = Math.min(W / n * 0.68, 2.6), sh = gh - 1.15, up = Array.from({ length: n }, (_, j) => b.over(F, W / n * (j + 0.5), 2)); // up = pavement in front of each bay
    storeys(b, F, 0, W, n, 0, [{ h: gh, ...(gtone && { pre: j => b.set(gmat, gtone(i, j, n), false) }), o: j => { if (up[j] > gh - 1.4) return null; const q = front(j); return { v: 0.04, w: q.leaf ? Math.min(1.7, sw) : shop?.[0] ?? sw, h: (shop?.[1] ?? sh) + 0.08, arch: shopArch ? 1 : 0, depth: 0.28, ...(shops || gq ? q : j % 3 === 1 ? { leaf: DOORS[(sd + i) % 5] } : { v: 0.95, h: (shop?.[1] ?? sh) - 0.83, frame: '#5a4d3e', trans: 1 }) }; }, tc: trim, t: (u, v, q, j) => {
      b.trim(F, u, v, q.w, q.h, 'plain', { sill: false, s: 0.18, rise: q.arch ? q.w / 2 : 0, d: 0.06, key: !!q.arch }); const s = W / n;
      if (q.lead && q.trade) { const x = q.pair ? u + s / 2 : u, w = q.pair ? s * 1.62 : s * 0.8, y = v + q.h + (shopArch ? 0.36 : 0.26), hh = Math.min(0.56, gh - y - 0.16), aw = q.trade[4]; if (hh > 0.3) b.fascia(F, x, y, w, hh, q.trade[0], (sd + j + i) % 5 < 3 && !q.trade[0].startsWith('n-') ? '!' + ink(q.trade[2], gcol) : q.trade[2], 1.1); if (aw && !shopArch) b.awning(F, x - w / 2 - 0.1, x + w / 2 + 0.1, y - 0.02, 1.25, aw[0], aw[1]); } } }]);
    for (let j = 0; j < n; j++) { const s = W / n, q = front(j), hw = (q.w ?? (q.leaf ? Math.min(1.7, sw) : shop?.[0] ?? sw)) / 2 + 0.18; if (up[j] > gh - 1.4) continue; b.set('ashlar', plinth, false); for (const [a, e] of [[s * j, s * (j + 0.5) - hw], [s * (j + 0.5) + hw, s * (j + 1)]]) if (e - a > 0.05) b.prof(F, a, e, Math.max(0, up[j]) - 1.2, [[0.07, 0], [0.07, 1.68], [0.03, 1.76], [0, 1.78]]); }
    b.set(mat, col, false); const fk = k => Array.isArray(fh) ? fh[k] : fh, fb = k => { let v = gh; for (let i = 0; i < k; i++) v += fk(i); return v; };
    // where the hill has buried the ground floor, the storey at pavement level takes over its doors, shop windows, stone facing and foot
    const street = (k, j) => { const g = up[j] - fb(k); return up[j] > gh - 1.4 && g > -1.2 && g < fk(k) - 2.4; };
    storeys(b, F, 0, W, n, gh, Array.from({ length: fl }, (_, k) => ({ h: fk(k), pre: j => { const s = street(k, j); b.set(s ? 'band' : mats?.[k]?.[0] ?? mat, s ? gcol : mats?.[k]?.[1] ?? col, false); }, o: j => { const g = up[j] - fb(k), h = Math.min(win[1], fk(k) - 1.3); if (street(k, j)) { const q = groundBay(j, n, sd + i, 0.3); return { v: Math.max(0.05, g + 0.03), w: q.leaf ? 1.5 : Math.min(W / n * 0.66, 2.5), h: fk(k) - 0.42 - Math.max(0.05, g + 0.03), depth: 0.3, ...q, street: true }; } if (g > 0.5) return fk(k) - 0.5 - g > 1.05 ? { v: g + 0.35, w: win[0], h: fk(k) - 0.85 - g, blind: blind ?? undefined, frame } : null; return { v: 0.85, w: win[0], h, arch: arch[k] ? 1 : 0, blind: blind ?? undefined, frame, ...owin?.(i, k, j) }; }, tc: trim,
      t: (u, v, q, j) => { if (q.street) { const x = W / n, hw = q.w / 2 + 0.2; b.trim(F, u, v, q.w, q.h, 'plain', { sill: false, s: 0.18, d: 0.08 }); b.set('ashlar', plinth, false); for (const [a, e] of [[x * j, u - hw], [u + hw, x * (j + 1)]]) if (e - a > 0.05) b.prof(F, a, e, v - 1.2, [[0.08, 0], [0.08, 1.75], [0.03, 1.83], [0, 1.85]]); b.set('plaster', trim, false); b.prof(F, x * j, x * (j + 1), fb(k + 1) - 0.12, STRING(0.14, 0.26)); if (q.trade?.[4] && q.lead) b.awning(F, u - q.w / 2 - 0.15, u + q.w / 2 + 0.15, v + q.h + 0.1, 1.1, q.trade[4][0], q.trade[4][1]); return; } if (Builder.level && bare.includes(k)) return; b.trim(F, u, v, q.w, q.h, arch[k] ? 'arch' : (typeof ped[k] === 'function' ? ped[k](i) : ped[k]) ?? 'plain', { rise: arch[k] ? q.w / 2 : 0, key: !!arch[k] }); const sc = typeof shut[k] === 'function' ? shut[k](i, j) : shut[k]; if (sc) b.shutters(F, u, v, q.w, q.h, sc, (j * 7 + k * 5 + i) % 4 !== 0); } })));
    b.set(mat, col, false); b.rect(F, 0, W, H, H + top);
    if (W > 6) { const foot0 = u => Math.max(-4, Math.min(0.05, b.over(F, u, 0.2, 0.2) + 0.02)); /* down to the ground where the street falls away */ b.pipe(F, 0.16, foot0(0.16), H + 0.05, 0.1, pipe); if (W > 24) b.pipe(F, W - 0.16, foot0(W - 0.16), H + 0.05, 0.1, pipe); const bs = W / n; for (let j = 0; j + 1 < n; j++) if ((j * 7 + i * 5 + sd * 3) % 9 === 4) b.aircon(F, bs * (j + 1), gh + 0.35 + ((j + sd) % 2 ? (Array.isArray(fh) ? fh[0] : fh) : 0)); }
    if (foot) for (let j = 0; j < n; j++) { const s = W / n, a = s * j, e = a + s, u = a + s / 2, g = Math.max(-4, up[j]), lo = Math.max(-4, Math.min(g, b.over(F, a + 0.15, 0.2), b.over(F, e - 0.15, 0.2))) - 0.5, st = up[j] > gh - 1.4 && street(0, j); let hw = 0, vb = 0, top = g + 0.62;
      if (up[j] <= gh - 1.4) { const q = front(j); hw = (q.w ?? (q.leaf ? Math.min(1.7, sw) : shop?.[0] ?? sw)) / 2 + 0.18; vb = q.v ?? 0.04; top = Math.max(0, up[j]) + 0.58; } else if (st) { const q = groundBay(j, n, sd + i, 0.3); hw = (q.leaf ? 1.5 : Math.min(s * 0.66, 2.5)) / 2 + 0.2; vb = gh + Math.max(0.05, up[j] - gh + 0.03); top = vb + 0.55; }
      b.set('ashlar', plinth, false); const strip = (p, q, t) => { if (q - p > 0.05 && t - lo > 0.12) b.prof(F, p, q, lo, [[0.075, 0], [0.075, t - lo - 0.08], [0.03, t - lo - 0.02], [0, t - lo]]); };
      if (!hw) strip(a, e, top); else { strip(u - hw, u + hw, Math.min(vb - 0.02, top)); strip(a, u - hw, top); strip(u + hw, e, top); }
      b.splash(F, a, e, Math.min(g, lo + 0.5) - 0.05, 0.6, 0.6, 0.085); }
    if (quoin) { b.set('plaster', quoin, false); for (const u of [0.35, W - 0.35]) b.box(F, u - 0.35, u + 0.35, gh, H, 0, 0.1, false); }
    if (cornice > 0.4) { b.set('plaster', trim); b.c = b.c.map(q => q * 0.93 | 0); b.dentils(F, 0.1, W - 0.1, H + 0.12, { w: 0.19, h: 0.17, d: cornice * 0.66, sp: 0.4 }); }
  });
  b.set('plaster', trim, false); const run = f => r.forEach((_, i) => { if (!skip.has(i)) f(i); });
  run(i => { if (string) b.ringProf(r, y + gh - 0.1, STRING(0.13, 0.26), true, i, i + 1); b.ringProf(r, y + H + 0.05, CORNICE(cornice, 0.5), true, i, i + 1); });
  const [rm, rc, ins, rh] = roof; b.set(rm, rc); if (rm === 'plaster') b.flat(r, y + H + 0.5); else b.loft(offset(r, cornice * 0.8), y + H + 0.55, [[ins + cornice * 0.8, rh]]);
  return y + H;
}
