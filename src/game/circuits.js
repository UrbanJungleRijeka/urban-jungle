// Arcade circuits: 10 races and 10 drift runs on the real street network, and the geometry the game needs from them.
// Pure logic (no DOM, no three.js), so the same code runs in the game, in the test driver and in tools/check_circuits.mjs. Format and use: docs/ARCADE.md, Section 12.
// Distances are metres along one lap. The definitions are in circuits_data.js; after an edit run: node tools/check_circuits.mjs
import { DEFS } from './circuits_data.js';
import { bendSteps } from './circuit_bend.js';

const D2R = Math.PI / 180, wrap = a => ((a + 540) % 360) - 180, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const headingOf = (dx, dz) => (Math.atan2(dx, -dz) / D2R + 360) % 360;
export const STEP = 2;                     // metres between samples
/** the racing line never bends tighter than `least`; where it is under `want` a wider way through the junction is looked for. Metres */
export const RADIUS = { least: 6, want: 8 };
const CAR = 0.87, GAP = 0.45, KERB = 0.27, WIDE = 11;   // half width of the car, air the racing line leaves to a wall, and to a kerb step, farthest look to the side
/** what the pace line assumes: the arcade car as measured (0-100 5.15 s, 0-200 14.3 s, 100-0 25.7 m, 1.21 g at 40, 1.41 g at 90, 1.83 g at 200 km/h), without boost. m/s and m/s²
 *  use = share of tyres and brakes a very good driver holds; sideways grip = lat + down × v; wet = grip lost on a wet road; gold = ideal time × gold */
export const PACE = { use: 0.85, lat: 10.5, down: 0.134, brake: 15, acc: v => v < 14 ? 6.2 : v < 28 ? 4.8 : v < 40 ? 3.8 : v < 55.5 ? 2.65 : 0.5, vmax: 59, wet: 0.21, gold: 1.08 };
/** the realistic car of the races, for the places of the brake boards only: a careful good driver. brakes and tyres m/s2, wet = grip lost on a wet road, acc as measured to 200 km/h */
export const REALPACE = { lat: 9, brake: 8.6, wet: 0.3, vmax: 62, acc: v => v < 14 ? 5.2 : v < 28 ? 4 : v < 40 ? 2.6 : v < 50 ? 1.5 : 0.7 };
/** real boards stand this many metres before the bend; a bend gets them when the car must lose `drop` m/s and brake for `long` metres */
export const BRAKE = { at: [150, 100, 50], drop: 10, long: 40, far: 105 };
/** medal points that open each tier; index = tier - 1 */
export const TIERS = [0, 2, 4, 6, 8]; // bronze on the two races (or the two drift runs) of a tier opens the next one, so nobody has to do the other kind

export const CIRCUITS = DEFS, RACES = DEFS.filter(d => d.kind === 'race'), DRIFTS = DEFS.filter(d => d.kind === 'drift');
export const byId = id => DEFS.find(d => d.id === id) ?? null;

// ------------------------------------------------------------------ streets -> one polyline
/** streets are closed for the event: one-way signs do not count, private ground and the rim of the map do */
const nets = new WeakMap();
function network(city) {
  if (nets.has(city)) return nets.get(city); const M = city.meta, R = 13, inside = p => p[0] > M.x0 + R && p[0] < M.x1 - R && p[2] > M.z0 + R && p[2] < M.z1 - R;
  const ok = new Set(city.edges.filter(e => e.access !== 'no' && e.access !== 'private' && e.pts.every(inside))), at = city.nodes.map(() => []);
  city.edges.forEach((e, id) => { if (!ok.has(e)) return; at[e.a].push([id, true]); at[e.b].push([id, false]); }); const N = { ok, at }; nets.set(city, N); return N;
}
const len = e => e.cum[e.cum.length - 1];
/** heading of travel at the start or end of an edge, measured over about 6 m */
function dirAt(e, atEnd, fwd) {
  const P = fwd ? e.pts : [...e.pts].reverse(), n = P.length, far = (p, q) => Math.hypot(p[0] - q[0], p[2] - q[2]); let a, b, k;
  if (atEnd) { b = P[n - 1]; k = n - 2; while (k > 0 && far(P[k], b) < 6) k--; a = P[k]; } else { a = P[0]; k = 1; while (k < n - 1 && far(P[k], a) < 6) k++; b = P[k]; }
  return headingOf(b[0] - a[0], b[2] - a[2]);
}
/** hops [{id, fwd, s0, s1}] through all anchors in order; never turns round on the spot */
function* trace(def, city, roads) {
  const N = network(city), E = city.edges;
  const snaps = def.path.map(([x, z, k, y]) => { const svc = /s/.test(k ?? ''), s = roads.nearest(x, z, y ?? null, 45, e => N.ok.has(e) && (svc || e.cls !== 'service')); if (!s) throw new Error(`${def.id}: no road at ${x},${z}`); return s; });
  const leg = (A, dir, B, want = null) => { // dir: direction of travel at A, want: at B; null = any
    const best = new Map(), prev = new Map(), open = []; let end = null, endC = 1e9;
    const push = (k, c, p) => { if (c < (best.get(k) ?? 1e9)) { best.set(k, c); prev.set(k, p); open.push([c, k]); } }, fin = (c, k) => { if (c < endC && (want === null || k[1] === want)) { endC = c; end = k; } };
    for (const fwd of [true, false]) { if (dir !== null && dir !== fwd) continue; if (A.id === B.id && (fwd ? B.s > A.s + 0.5 : B.s < A.s - 0.5)) fin(Math.abs(B.s - A.s), [null, fwd]); push(A.id * 2 + (fwd ? 1 : 0), fwd ? len(E[A.id]) - A.s : A.s, null); }
    while (open.length) {
      let m = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[m][0]) m = i; const [c, k] = open.splice(m, 1)[0]; if (c > best.get(k)) continue; if (c >= endC) break;
      const id = k >> 1, fwd = !!(k & 1), n = fwd ? E[id].b : E[id].a, h = dirAt(E[id], true, fwd);
      for (const [q, f] of N.at[n]) { if (q === id) continue; const e = E[q], t = Math.abs(wrap(dirAt(e, false, f) - h)); if (t > 172) continue; const w = e.cls === 'service' ? 2.5 : 1, c2 = c + (t > 140 ? 60 : t > 50 ? 6 : 0), nk = q * 2 + (f ? 1 : 0); if (q === B.id) fin(c2 + (f ? B.s : len(e) - B.s) * w, [k, f]); push(nk, c2 + len(e) * w, k); }
    }
    if (!end) return null; const [k0, f] = end; if (k0 === null) return { cost: endC, dir: f, hops: [{ id: A.id, fwd: f, s0: A.s, s1: B.s }] };
    const hops = [{ id: B.id, fwd: f, s0: f ? 0 : len(E[B.id]), s1: B.s }]; for (let k = k0; k !== null; k = prev.get(k)) { const id = k >> 1, fw = !!(k & 1), L = len(E[id]), first = prev.get(k) === null; hops.unshift({ id, fwd: fw, s0: first ? A.s : fw ? 0 : L, s1: fw ? L : 0 }); } return { cost: endC, dir: f, hops };
  };
  // both directions at every anchor are kept until the end, so an anchor on the far carriageway or behind a corner never forces a detour
  const list = def.loop ? [...snaps, snaps[0]] : snaps; let win = null, stop = 0;
  for (const d0 of def.loop ? [true, false] : [null]) {
    let S = d0 === null ? [true, false].map(dir => ({ dir, cost: 0, legs: [] })) : [{ dir: d0, cost: 0, legs: [] }];
    for (let i = 1; i < list.length && S.length; i++) { const next = []; for (const want of def.loop && i === list.length - 1 ? [d0] : [true, false]) { let best = null; for (const s of S) { const r = leg(list[i - 1], s.dir, list[i], want); if (r && s.cost + r.cost < (best?.cost ?? 1e9)) best = { dir: want, cost: s.cost + r.cost, legs: [...s.legs, r.hops] }; yield; } if (best) next.push(best); } if (!next.length) stop = Math.max(stop, i); S = next; }
    for (const s of S) if (s.cost < (win?.cost ?? 1e9)) win = s;
  }
  if (!win) throw new Error(`${def.id}: the anchors do not connect${def.loop ? ' to a loop' : ''}, leg ${stop}`); return win.legs;
}
/** a course on open ground (car park, quay, yard), closed loop, or with loop: false from the first point to the last. def.free = width in metres; path = corners [x, z, 'g' = gate, radius]; the first point is the start line, on a straight (radius 0). Straights between them, exact arcs in the corners */
function drawn(def, { ground }) {
  const P = def.path, n = P.length, end = def.loop ? n : n - 1, raw = [], mark = [], put = (x, z) => { const l = raw[raw.length - 1], d = l ? Math.hypot(l[0] - x, l[2] - z) : 0; if (l && d < 0.02) return; const y = ground?.sample ? ground.sample(x, z, l ? l[1] + 0.6 : 1e4, G).y : 0, p = [x, y, z, def.free, 0, -1]; p.d = l ? l.d + d : 0; raw.push(p); };
  const line = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.round(L)); for (let k = 0; k <= m; k++) put(ax + (bx - ax) * k / m, az + (bz - az) * k / m); }, cut = P.map((q, i) => {
    const a = P[(i + n - 1) % n], b = P[(i + 1) % n], ul = Math.hypot(q[0] - a[0], q[1] - a[1]), vl = Math.hypot(b[0] - q[0], b[1] - q[1]), u = [(q[0] - a[0]) / ul, (q[1] - a[1]) / ul], v = [(b[0] - q[0]) / vl, (b[1] - q[1]) / vl], t = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]), R = i && i < end ? q[3] ?? 18 : 0; return { u, v, t, R, len: R * Math.tan(Math.abs(t) / 2), ul };
  });
  cut.forEach((c, i) => { if (!i && !def.loop) return; const e = cut[(i + n - 1) % n]; if (c.len + e.len > c.ul + 0.01) throw new Error(`${def.id}: corners ${(i + n - 1) % n} and ${i} overlap by ${(c.len + e.len - c.ul).toFixed(1)} m`); });
  mark.push(0); let x = P[0][0], z = P[0][1]; for (let i = 1; i <= end; i++) { const c = cut[i % n], q = P[i % n], ax = q[0] - c.u[0] * c.len, az = q[1] - c.u[1] * c.len; line(x, z, ax, az); if (i === end) { mark.push(raw[raw.length - 1].d); break; } const from = raw[raw.length - 1].d, s = Math.sign(c.t), cx = ax - c.u[1] * s * c.R, cz = az + c.u[0] * s * c.R, m = Math.max(1, Math.round(Math.abs(c.t) * c.R)); if (c.R > 0) for (let k = 1; k <= m; k++) { const a = c.t * k / m, dx = ax - cx, dz = az - cz; put(cx + dx * Math.cos(a) - dz * Math.sin(a), cz + dx * Math.sin(a) + dz * Math.cos(a)); } mark.push((from + raw[raw.length - 1].d) / 2); x = q[0] + c.v[0] * c.len; z = q[1] + c.v[1] * c.len; }
  return { raw, mark };
}
function polyline(hops, city) {
  const out = []; for (const h of hops) {
    const e = city.edges[h.id], c = e.cum, lo = Math.min(h.s0, h.s1), hi = Math.max(h.s0, h.s1), S = [lo]; for (const q of c) if (q > lo + 0.05 && q < hi - 0.05) S.push(q); S.push(hi); if (!h.fwd) S.reverse();
    for (const s of S) { let k = 0; while (k < c.length - 2 && c[k + 1] < s) k++; const a = e.pts[k], b = e.pts[k + 1], t = (s - c[k]) / (c[k + 1] - c[k] || 1); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, e.w, e.layer ? 1 : 0, h.id]); }
  } return out;
}

// ------------------------------------------------------------------ polyline -> circuit
const cache = new Map(), G = {}, open = new Map(); // open: half built circuits {def, ctx, it}
/** ctx = {city, roads, ground, colliders}. Call after 'ready', when every wall is known. fresh = true skips the cache. A circuit that buildAhead() has begun is finished, not begun again */
export function buildCircuit(def, ctx, fresh = false) {
  if (!fresh && cache.has(def.id)) return cache.get(def.id); const w = fresh ? null : open.get(def.id), it = w?.def === def && w.ctx === ctx ? w.it : steps(def, ctx); if (!fresh) open.delete(def.id);
  for (;;) { const q = it.next(); if (q.done) return q.value; }
}
/** the same in portions of about ms milliseconds, for a menu that has to stay quick: null = call again */
export function buildAhead(def, ctx, ms = 8) {
  if (cache.has(def.id)) return cache.get(def.id); let w = open.get(def.id); if (w?.def !== def || w.ctx !== ctx) open.set(def.id, w = { def, ctx, it: steps(def, ctx) }); const t = performance.now();
  try { do { const q = w.it.next(); if (q.done) { open.delete(def.id); return q.value; } } while (performance.now() - t < ms); } catch (e) { open.delete(def.id); throw e; } return null;
}
/** the work itself. A yield is a place to pause; never between a ground.sample(.., G) and the use of G */
function* steps(def, ctx) {
  const { city, roads, ground, colliders } = ctx, loop = !!def.loop; if (def.free) { const { raw, mark } = drawn(def, ctx); yield; return yield* finish(def, ctx, [], raw, mark, yield* shape(raw, loop, ctx, true)); }
  const legs = yield* trace(def, city, roads); yield;
  // ---- middle of the road, every 2 m
  const raw = [], mark = [0]; for (const h of legs) { for (const p of polyline(h, city)) { const l = raw[raw.length - 1], d = l ? Math.hypot(l[0] - p[0], l[2] - p[2]) : 0; if (l && d < 0.02) continue; p.d = l ? l.d + d : 0; raw.push(p); } mark.push(raw[raw.length - 1].d); }
  const laid = [], M = { ground, colliders }; for (let turn = 0; ; turn++) { const S = yield* shape(raw, loop, ctx), T = ground?.sample && turn < 3 ? tight(S, loop, laid) : []; yield; if (!T.length) return yield* finish(def, ctx, legs, raw, mark, S); for (const t of T.reverse()) { yield* relay(raw, mark, t, S, M, laid); yield; } }
}
/** radius of the racing line at sample i, from three points 4 m apart */
export function radiusAt(B, i) { const { p, n, loop } = B, J = i => loop ? (i % n + n) % n : clamp(i, 0, n - 1), a = J(i - 2) * 3, b = J(i) * 3, c = J(i + 2) * 3, ux = p[b] - p[a], uz = p[b + 2] - p[a + 2], vx = p[c] - p[b], vz = p[c + 2] - p[b + 2], cr = Math.abs(ux * vz - uz * vx); return cr < 1e-6 ? 1e6 : Math.hypot(ux, uz) * Math.hypot(vx, vz) * Math.hypot(ux + vx, uz + vz) / (2 * cr); }
/** stretches [from, to] in samples round every place where the line is tighter than wanted, last first is safe to replace */
function tight(S, loop, laid) {
  const { n, step } = S, B = { ...S, loop }, w = Math.round(34 / step), out = []; for (let i = 3; i < n - 3; i++) { if (radiusAt(B, i) >= (laid.length ? RADIUS.least + 0.5 : RADIUS.want) || laid.some(q => Math.hypot(q[0] - S.p[i * 3], q[1] - S.p[i * 3 + 2]) < 6)) continue; const a = Math.max(2, i - w), b = Math.min(n - 3, i + w), l = out[out.length - 1]; if (l && a <= l.b + 4) { l.b = b; l.at.push(i); } else out.push({ a, b, at: [i] }); }
  return out;
}
/** replaces one stretch of the middle line by a drivable way; no way found: it stays, and the place is remembered */
function* relay(raw, mark, { a, b, at }, S, M, laid) {
  const { c, step, deck } = S; for (const i of at) laid.push([S.p[i * 3], S.p[i * 3 + 2]]); const P = []; for (let i = a; i <= b; i++) P.push([c[i * 3], c[i * 3 + 1], c[i * 3 + 2], 0, deck[i]]); const w = yield* bendSteps(P, M); if (!w) return;
  const s0 = a * step, s1 = b * step, i0 = raw.findIndex(p => p.d > s0), i1 = raw.findIndex(p => p.d >= s1), old = raw.slice(Math.max(0, i0 - 1), i1 + 1), like = (x, z) => { let m = 1e9, r = old[0]; for (const o of old) { const d = (o[0] - x) ** 2 + (o[2] - z) ** 2; if (d < m) { m = d; r = o; } } return r; };
  const add = w.pts.map(([x, y, z, air]) => { const o = like(x, z), p = [x, y, z, 2 * air + 0.6, o[4], o[5]]; p.arc = true; return p; }); raw.splice(i0, i1 - i0, ...add); let d = 0; raw.forEach((p, i) => { if (i) d += Math.hypot(p[0] - raw[i - 1][0], p[2] - raw[i - 1][2]); p.d = d; });
  const e = raw[i0 + add.length - 1].d, k = (e - s0) / (s1 - s0); for (let i = 0; i < mark.length; i++) mark[i] = mark[i] <= s0 ? mark[i] : mark[i] >= s1 ? mark[i] + e - s1 : s0 + (mark[i] - s0) * k;
}
/** middle of the road, free room and racing line from the raw points */
/** free = the width in the data counts, not how far the asphalt goes */
function* shape(raw, loop, { ground, colliders }, free = false) {
  const total = raw[raw.length - 1].d, n = loop ? Math.round(total / STEP) : Math.round(total / STEP) + 1, step = loop ? total / n : total / (n - 1), c = new Float32Array(n * 3), wid = new Float32Array(n), deck = new Uint8Array(n), edge = new Int32Array(n);
  for (let i = 0, k = 0; i < n; i++) { const d = i * step; while (k < raw.length - 2 && raw[k + 1].d < d) k++; const a = raw[k], b = raw[k + 1], t = clamp((d - a.d) / (b.d - a.d || 1), 0, 1); for (let q = 0; q < 3; q++) c[i * 3 + q] = a[q] + (b[q] - a[q]) * t; wid[i] = Math.min(a[3], b[3]); deck[i] = a[4] | b[4]; edge[i] = b[5]; }
  const J = i => loop ? (i % n + n) % n : clamp(i, 0, n - 1);
  const arc = new Uint8Array(n); { let k = 0; for (let i = 0; i < n; i++) { while (k < raw.length - 2 && raw[k + 1].d < i * step) k++; arc[i] = raw[k].arc && raw[k + 1].arc ? 1 : 0; } }
  for (let pass = 0; pass < 6; pass++) { const o = c.slice(); for (let i = 0; i < n; i++) { if ((!loop && (i === 0 || i === n - 1)) || (pass > 0 && arc[i])) continue; for (let q = 0; q < 3; q++) c[i * 3 + q] = (o[J(i - 1) * 3 + q] + 2 * o[i * 3 + q] + o[J(i + 1) * 3 + q]) / 4; } yield; } // junction corners become short arcs
  const nx = new Float32Array(n), nz = new Float32Array(n), l = new Float32Array(n), r = new Float32Array(n), hard = new Uint8Array(n), q = [];
  for (let i = 0; i < n; i++) { const a = J(i - 2) * 3, b = J(i + 2) * 3, dx = c[b] - c[a], dz = c[b + 2] - c[a + 2], m = Math.hypot(dx, dz) || 1; nx[i] = -dz / m; nz[i] = dx / m; } // points to the right
  // ---- room to both sides: road surface, then walls, poles and parked cars
  for (let i = 0; i < n; i++) {
    const x = c[i * 3], y = c[i * 3 + 1], z = c[i * 3 + 2], half = wid[i] / 2; let L = half, R = half;
    if (ground?.sample && !free) { const see = s => { let bad = 0, h = y; for (let d = 0.5; d < WIDE; d += 0.5) { const g = ground.sample(x + nx[i] * d * s, z + nz[i] * d * s, h + 0.3, G), ok = !g.water && (g.surface === 'road' || g.surface === 'deck' || g.deck) && Math.abs(g.y - h) < 0.35; if (ok) { bad = 0; h = g.y; } else if (++bad > 1) return d - 1; } return WIDE; }; L = Math.max(half - 0.3, see(-1)); R = Math.max(half - 0.3, see(1)); }
    if (colliders) for (const o of colliders.query(x, z, WIDE + 2, y + 0.25, y + 1.4, q)) {
      if (o.kind === 'rail' || o.breakable || o.mass || o.race) continue; const k1 = o.t ? 0 : Math.min(80, Math.ceil(Math.hypot(o.bx - o.ax, o.bz - o.az) / 0.4)), rad = o.t ? o.r : 0;
      for (let k = 0; k <= k1; k++) { const px = (o.t ? o.x : o.ax + (o.bx - o.ax) * k / (k1 || 1)) - x, pz = (o.t ? o.z : o.az + (o.bz - o.az) * k / (k1 || 1)) - z, al = Math.abs(px * nz[i] - pz * nx[i]), la = px * nx[i] + pz * nz[i]; if (al > step * 0.6 + rad) continue; if (la >= 0) { if (la - rad < R) { R = la - rad; hard[i] |= 2; } } else if (-la - rad < L) { L = -la - rad; hard[i] |= 1; } }
    } l[i] = Math.max(0, L); r[i] = Math.max(0, R); if (i % 8 === 7) yield;
  }
  // ---- kerbs: the free width above knows walls and half metres; the wheels also have to stay off a kerb. First step of 5 cm or more to each side, found every half metre and then narrowed down to 3 cm
  const kl = l.slice(), kr = r.slice(); if (ground?.sample) for (let i = 0; i < n; i++) for (const u of [0, 0.5]) for (const s of [-1, 1]) { if (i % 8 === 7 && !u && s < 0) yield; // also halfway to the next sample: a pavement corner is a point
    const j = J(i + 1), X0 = c[i * 3] + (c[j * 3] - c[i * 3]) * u, Y0 = c[i * 3 + 1] + (c[j * 3 + 1] - c[i * 3 + 1]) * u, Z0 = c[i * 3 + 2] + (c[j * 3 + 2] - c[i * 3 + 2]) * u, most = s < 0 ? l[i] : r[i], g = (d, h) => ground.sample(X0 + nx[i] * d * s, Z0 + nz[i] * d * s, h + 0.35, G).y; let h = g(0, Y0), tilt = null;
    for (let d = 0.5; d <= most + 0.5; d += 0.5) { const y = g(d, h), rise = y - h; if (Math.abs(rise - (tilt ?? 0)) > (tilt === null ? 0.08 : 0.05)) { let a = d - 0.5, b = d; for (let q = 0; q < 4; q++) { const m = (a + b) / 2; if (Math.abs(g(m, h) - h - (tilt ?? 0) * (m - d + 0.5) * 2) > 0.035) b = m; else a = m; } for (const e of u ? [i, j] : [i]) { if (s < 0) kl[e] = Math.min(kl[e], a); else kr[e] = Math.min(kr[e], a); } break; } tilt = rise; h = y; }
  }
  // ---- racing line: least bending inside that room, from coarse to fine
  const lo = new Float32Array(n), hi = new Float32Array(n), off = new Float32Array(n), near = (A, i) => Math.min(A[J(i - 1)], A[i], A[J(i + 1)]);
  for (let i = 0; i < n; i++) { lo[i] = -(near(l, i) - CAR - GAP); hi[i] = near(r, i) - CAR - GAP; if (arc[i]) { lo[i] = Math.min(lo[i], 0); hi[i] = Math.max(hi[i], 0); } /* the search has proved the arc itself free, finer than the half metres above */ { const m = arc[i] ? -0.7 : -9; lo[i] = Math.max(lo[i], -Math.max(near(kl, i) - CAR - KERB, m)); hi[i] = Math.min(hi[i], Math.max(near(kr, i) - CAR - KERB, m)); } if (lo[i] > hi[i]) lo[i] = hi[i] = (lo[i] + hi[i]) / 2; off[i] = clamp(0, lo[i], hi[i]); }
  // on a searched arc the line may not cut inside so far that the arc gets tighter than wanted again
  for (let i = 0; i < n; i++) { if (!arc[i]) continue; const a = J(i - 2) * 3, m = i * 3, b = J(i + 2) * 3, ux = c[m] - c[a], uz = c[m + 2] - c[a + 2], vx = c[b] - c[m], vz = c[b + 2] - c[m + 2], t = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz), q = (Math.hypot(ux, uz) + Math.hypot(vx, vz)) / 2 / Math.max(1e-3, Math.abs(t)); if (q > 24) continue; const most = Math.max(0, q - RADIUS.want + 0.4); for (let j = i - 2; j <= i + 2; j++) { const e = J(j); if (t > 0) hi[e] = Math.max(lo[e], Math.min(hi[e], most)); else lo[e] = Math.min(hi[e], Math.max(lo[e], -most)); off[e] = clamp(off[e], lo[e], hi[e]); } }
  const X = i => c[i * 3] + nx[i] * off[i], Z = i => c[i * 3 + 2] + nz[i] * off[i];
  for (const [w, it] of [[12, 120], [6, 120], [3, 120], [2, 80], [1, 40]]) for (let k = 0; k < it; k++) for (let i = 0; i < n; i++) {
    if (!i && k % 8 === 7) yield; if (!loop && (i < 2 * w || i >= n - 2 * w)) continue; const a = J(i - 2 * w), b = J(i - w), d = J(i + w), e = J(i + 2 * w), tx = (-X(a) + 4 * X(b) + 4 * X(d) - X(e)) / 6 - c[i * 3], tz = (-Z(a) + 4 * Z(b) + 4 * Z(d) - Z(e)) / 6 - c[i * 3 + 2]; off[i] += (clamp(tx * nx[i] + tz * nz[i], lo[i], hi[i]) - off[i]) * 0.7;
  }
  for (let k = 0; k < 6; k++) { const o = off.slice(); for (let i = 0; i < n; i++) off[i] = clamp((o[J(i - 1)] + 2 * o[i] + o[J(i + 1)]) / 4, lo[i], hi[i]); }
  const p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { p[i * 3] = X(i); p[i * 3 + 1] = c[i * 3 + 1]; p[i * 3 + 2] = Z(i); }
  return { total, n, step, c, p, l, r, nx, nz, hard, deck, edge };
}
/** pace, corners, gates, zones: everything along the finished line */
function* finish(def, ctx, legs, raw, mark, S) {
  const { total, n, step, c, p, l, r, nx, nz, hard, deck, edge } = S, { city } = ctx, loop = !!def.loop, k = new Float32Array(n), J = i => loop ? (i % n + n) % n : clamp(i, 0, n - 1);
  const head = (A, i, w) => { const a = J(i - w) * 3, b = J(i + w) * 3; return headingOf(A[b] - A[a], A[b + 2] - A[a + 2]); }, seg = i => { const a = J(i) * 3, b = J(i + 1) * 3; return Math.hypot(p[b] - p[a], p[b + 2] - p[a + 2]) || 1e-3; };
  for (let i = 0; i < n; i++) { let L = 0; for (let j = -2; j < 2; j++) L += seg(i + j); k[i] = L > 1 && (loop || (i > 2 && i < n - 3)) ? wrap(head(p, J(i + 2), 1) - head(p, J(i - 2), 1)) * D2R / L : 0; } { const o = k.slice(); for (let i = 0; i < n; i++) k[i] = (o[J(i - 1)] + 2 * o[i] + o[J(i + 1)]) / 4; }
  // ---- pace: corner speed, then forward (engine, hill) and backward (brakes)
  const A = PACE, grip = 1 - A.wet * (def.wet ?? 0), top = new Float32Array(n), slope = i => (p[J(i + 2) * 3 + 1] - p[J(i - 2) * 3 + 1]) / (4 * step); for (let i = 0; i < n; i++) { const q = Math.max(1e-4, Math.abs(k[i])), a = A.lat * A.use * grip, b = A.down * A.use * grip; top[i] = Math.min(A.vmax, (b + Math.sqrt(b * b + 4 * a * q)) / (2 * q)); }
  const run = v0 => {
    const v = new Float32Array(n); let u = v0 ?? 15; for (let a = 0; a < (v0 === null ? 2 : 1); a++) for (let i = 0; i < n; i++) { u = Math.min(u, top[i]); v[i] = u; u = Math.sqrt(Math.max(9, u * u + 2 * (Math.min(A.acc(u), 8 * grip) - 9.81 * slope(i)) * seg(i))); }
    for (let a = 0; a < (loop ? 2 : 1); a++) for (let i = n - 1; i >= 0; i--) { const e = loop ? J(i + 1) : i + 1; if (e >= n || (v0 !== null && e === 0)) continue; v[i] = Math.min(v[i], Math.sqrt(v[e] * v[e] + 2 * Math.max(3, A.brake * A.use * grip * Math.max(0.35, Math.sqrt(1 - Math.min(1, (v[e] / top[e]) ** 4))) + 9.81 * slope(i)) * seg(i))); } let t = 0; for (let i = 0; i < (loop ? n : n - 1); i++) t += seg(i) / v[i]; return { v, t };
  };
  yield; const first = run(3), fly = loop ? run(null) : first, laps = def.laps ?? 1, ideal = first.t + (laps - 1) * fly.t; // seconds of a perfect run with this model
  // ---- corners of the racing line
  const corners = [], T = 1 / 70, lim = loop ? n + 60 : n; for (let i = 0; i < lim;) {
    if (Math.abs(k[J(i)]) < T) { i++; continue; } const s = Math.sign(k[J(i)]), i0 = i; let calm = 0, ang = 0, m = i; while (i < lim && calm < 5) { const v = k[J(i)]; if (v * s < T * 0.6) calm++; else calm = 0; ang += v * seg(i) / D2R; if (v * s > k[J(m)] * s) m = i; i++; }
    if (Math.abs(ang) < 22 || i0 >= n) continue; const R = 1 / Math.abs(k[J(m)]); corners.push({ s0: i0 * step, s: J(m) * step, s1: J(i - calm) * step, angle: Math.round(Math.abs(ang)), dir: s < 0 ? 'L' : 'R', radius: +R.toFixed(1), level: R < 14 || Math.abs(ang) > 110 ? 3 : R < 28 ? 2 : 1, v: fly.v[J(m)] });
  } if (loop && corners.length > 1 && Math.abs(corners[corners.length - 1].s - corners[0].s) < 6) corners.shift();
  /* a zone can lie in a bend too wide for a corner (70 to 120 m radius). It pays for the slide like one, but gets no warning and no board */
  const sweeps = []; for (const z of def.zones ?? []) { if (corners.some(q => q.s > z.at[0] && q.s < z.at[1])) continue; let a = -1, b = -1, ang = 0, m = -1; for (let i = Math.ceil(z.at[0] / step); i <= z.at[1] / step && i < n; i++) if (Math.abs(k[i]) > 1 / 240 && (a < 0 || k[i] * k[a] > 0)) { if (a < 0) a = i; b = i; ang += k[i] * seg(i) / D2R; if (m < 0 || Math.abs(k[i]) > Math.abs(k[m])) m = i; } if (m >= 0 && Math.abs(ang) >= 20 && Math.abs(k[m]) > 1 / 120) sweeps.push({ s0: a * step, s: m * step, s1: b * step, angle: Math.round(Math.abs(ang)), dir: ang < 0 ? 'L' : 'R', radius: +(1 / Math.abs(k[m])).toFixed(1), level: 1, v: fly.v[m], wide: true }); }
  // ---- things on the line
  const at = s => { const u = loop ? ((s % total) + total) % total : clamp(s, 0, total - 0.01), i = Math.min(Math.floor(u / step), n - 1), j = J(i + 1), f = u / step - i, g = (A2, q2) => A2[i * 3 + q2] + (A2[j * 3 + q2] - A2[i * 3 + q2]) * f; return { i, x: g(p, 0), y: g(p, 1), z: g(p, 2), cx: g(c, 0), cz: g(c, 2), heading: head(p, i, 2), road: head(c, i, 2), nx: nx[i], nz: nz[i], l: l[i], r: r[i] }; };
  const flat = (o, s) => { const a = at(s), mid = (a.r - a.l) / 2; return { ...o, s, x: a.cx + a.nx * mid, y: a.y, z: a.cz + a.nz * mid, heading: a.road, w: a.l + a.r }; }; // across the free width
  const gates = []; def.path.forEach((e, i) => { if (/g/.test(e[2] ?? '') && i) gates.push(flat({ i: gates.length }, mark[i])); }); const end = loop ? total : total - 14;
  if (!gates.length) { const m = Math.max(2, Math.round(end / 185)); for (let q = 1; q < m; q++) { let bs = 0, bv = 1e9; for (let s = end * q / m - 40; s <= end * q / m + 40; s += 4) { let v = Math.abs(s - end * q / m) / 4000; for (let j = -6; j <= 6; j++) v = Math.max(v, Math.abs(k[J(Math.round(s / step) + j)])); if (v < bv) { bv = v; bs = s; } } gates.push(flat({ i: gates.length }, bs)); } } // no gates in the data: about every 185 m, on the straightest bit there
  while (gates.length && gates[gates.length - 1].s > end - 40) gates.pop(); gates.push(flat({ i: gates.length, finish: true }, end));
  const clip = ([s, kind, side]) => { const a = at(s), e = side === 'L' ? -1 : 1, d = Math.max(1, (e < 0 ? a.l : a.r) - 0.35); return { s, kind, side, x: a.cx + a.nx * d * e, y: a.y, z: a.cz + a.nz * d * e, r: kind === 'in' ? 1.6 : 1.8 }; };
  const zones = (def.zones ?? []).map(z => ({ ...z, s0: z.at[0], s1: z.at[1], clips: (z.clips ?? []).map(clip) })), g0 = at(loop ? total - 12 : 3), start = { x: g0.x, y: g0.y, z: g0.z, heading: g0.heading, s: loop ? -12 : 3 };
  // On drift loops the flying lap cuts across the straight to set up the next
  // bend. From rest that tangent can point straight at the start gantry.
  if (loop && def.kind === 'drift') {
    const ahead = at(11);
    start.heading = (Math.atan2(ahead.cx - start.x, start.z - ahead.cz) * 180 / Math.PI + 360) % 360;
  }
  const gold = v => v.map(u => u / A.gold), B = { id: def.id, kind: def.kind, loop, laps, length: total, n, step, c, p, l, r, nx, nz, hard, deck, edge, k, v: gold(fly.v), v1: gold(first.v), ideal, lapIdeal: fly.t, start, gates, zones, corners, sweeps, at, coach: def.coach ?? [], closures: [], hops: legs.flat() };
  B.warn = warnings(B, def.warn); B.brake = def.kind === 'race' ? brakes(B, def) : []; yield; B.closures = yield* closures(B, city); cache.set(def.id, B); return B;
}
/** where the driver gets a sign (HUD arrow, boards): every bend of WARN.angle degrees, every place where the pace line loses WARN.drop m/s or more in a swing of WARN.swing degrees (a smaller kink is taken flat out), and the places named in the data (warn: [[s, dir]]).
 *  [{s0, s, s1, dir, level 1..3, angle, v, drop}] in driving order; s0 = where the bend begins, the distance to show; next = {dir, level} of a bend that follows within WARN.pair metres, else null */
export const WARN = { angle: 60, drop: 10, swing: 16, pair: 25 };
function warnings(B, named = []) {
  const { n, step, loop, length: L, v, k, corners } = B, J = i => loop ? (i % n + n) % n : clamp(i, 0, n - 1), out = [], from = (a, s) => { const u = s - a; return loop ? ((u + L / 2) % L + L) % L - L / 2 : u; }; // signed way from a to s
  const inside = (c, s) => from(c.s0, s) > -25 && from(c.s1, s) < 10, put = (c, drop) => { const w = out.find(q => q.c === c); if (w) w.drop = Math.max(w.drop, drop); else out.push({ c, drop }); };
  for (const c of corners) if (c.angle >= WARN.angle) put(c, 0);
  const place = (i, drop, d) => { const s = J(i) * step; if (out.some(q => inside(q.c, s))) return; const c = corners.find(q => inside(q, s)); if (c) { put(c, drop); return; } let ang = 0; const g = Math.sign(k[J(i)]); for (const e of [1, -1]) for (let q = e > 0 ? i : i - 1, m = 0; m < 25 && k[J(q)] * g > 0; q += e, m++) ang += k[J(q)] * step / D2R; if (!d && Math.abs(ang) < WARN.swing) return; const dir = d ?? (ang < 0 ? 'L' : 'R'), at = u => loop ? ((u % L) + L) % L : clamp(u, 0, L); put({ s0: at(s - 10), s, s1: at(s + 10), angle: Math.round(Math.abs(ang)), dir, level: v[J(i)] < 13 ? 3 : v[J(i)] < 20 ? 2 : 1, v: v[J(i)] }, drop); };
  for (let i = loop ? 0 : 2; i < n - (loop ? 0 : 1); i++) { if (!(v[J(i)] <= v[J(i - 1)] && v[J(i)] < v[J(i + 1)])) continue; let a = i; while (a > i - 90 && (loop || a > 0) && v[J(a - 1)] >= v[J(a)]) a--; const drop = v[J(a)] - v[J(i)]; if (drop >= WARN.drop) place(i, drop); }
  for (const [s, dir] of named) place(Math.round(s / step), 0, dir);
  const W = out.map(({ c, drop }) => ({ s0: c.s0, s: c.s, s1: c.s1, dir: c.dir, level: c.level, angle: c.angle, v: c.v, drop: +drop.toFixed(1) })).sort((a, b) => a.s0 - b.s0);
  W.forEach((w, i) => { const e = W[i + 1] ?? (loop ? W[0] : null), g = e && e !== w ? from(w.s1, e.s0) : 99; w.next = g > -20 && g < WARN.pair ? { dir: e.dir, level: e.level } : null; }); return W;
}
/** brake boards of a race: [{s, m: 150 (only where braking takes longer than BRAKE.far) | 100 | 50, dir, s0 = where the bend begins, from, to = speeds m/s, long = metres of braking}], in driving order. side = -1 left, 1 right: the outer side of the bend */
function brakes(B, def) {
  const { n, step, loop, length: L, k, p, start } = B, A = REALPACE, J = i => loop ? (i % n + n) % n : clamp(i, 0, n - 1), grip = 1 - A.wet * (def.wet ?? 0), v = new Float32Array(n), up = i => 9.81 * (p[J(i + 2) * 3 + 1] - p[J(i - 2) * 3 + 1]) / (4 * step), top = i => Math.min(A.vmax, Math.sqrt(A.lat * grip / Math.max(1e-4, Math.abs(k[J(i)])))), out = [];
  let u = 5; for (let i = loop ? -n : Math.max(0, Math.round((start?.s ?? 0) / step)); i < n; i++) { u = Math.min(u, top(i)); v[J(i)] = u; u = Math.sqrt(Math.max(9, u * u + 2 * (Math.min(A.acc(u), 7 * grip) - up(i)) * step)); } for (let i = loop ? 2 * n - 1 : n - 2; i >= 0; i--) { const e = v[J(i + 1)]; v[J(i)] = Math.min(v[J(i)], Math.sqrt(e * e + 2 * Math.max(2.5, A.brake * grip + up(i)) * step)); }
  for (let i = loop ? 0 : 2; i < n - (loop ? 0 : 1); i++) {
    if (!(v[J(i)] <= v[J(i - 1)] && v[J(i)] < v[J(i + 1)])) continue; let a = i; while (a > i - 200 && (loop || a > 0) && v[J(a - 1)] >= v[J(a)] - 0.02) a--; const from = v[J(a)], to = v[J(i)], long = (i - a) * step; if (from - to < BRAKE.drop || long < BRAKE.long) continue;
    let b = i; while (b > a && Math.abs(k[J(b - 1)]) > 1 / 90) b--; const s0 = b * step, side = k[J(i)] < 0 ? 1 : -1; for (const m of BRAKE.at) { const s = s0 - m; if (m > 100 && long < BRAKE.far) continue; if (!loop && s < (start?.s ?? 0) + 15) continue; let bend = false; for (let q = Math.round(s / step); q < b - 5; q++) if (Math.abs(k[J(q)]) > 1 / 45) bend = true; if (!bend) out.push({ s: loop ? ((s % L) + L) % L : s, m, dir: side > 0 ? 'L' : 'R', side, s0: loop ? ((s0 % L) + L) % L : s0, from: +from.toFixed(1), to: +to.toFixed(1), long: Math.round(long) }); }
  } return out;
}
/** mouths of the side streets: a barrier across each, clear of the free width of the circuit */
function* closures(B, city) {
  const N = network(city), E = city.edges, used = new Set(B.hops.map(h => h.id)), nodes = new Set(), out = []; for (const h of B.hops) { nodes.add(E[h.id].a); nodes.add(E[h.id].b); }
  const free = (x, y, z, w) => { for (let i = 0; i < B.n; i++) { if (Math.abs(B.c[i * 3 + 1] - y) > 4) continue; const dx = x - B.c[i * 3], dz = z - B.c[i * 3 + 2]; if (dx * dx + dz * dz > 900) continue; const al = Math.abs(dx * B.nz[i] - dz * B.nx[i]), la = dx * B.nx[i] + dz * B.nz[i]; if (al < 3 + w / 2 && la > -B.l[i] - 0.8 && la < B.r[i] + 0.8) return false; } return true; };
  const arms = (n, from, left, depth) => {
    for (const [id] of N.at[n]) {
      const e = E[id]; if (used.has(id) || id === from || e.tunnel || out.some(o => o.edge === id)) continue; const P = e.a === n ? e.pts : [...e.pts].reverse(); let s = 0, put = false;
      for (let k = 1; k < P.length && !put && s < left; k++) { const a = P[k - 1], b = P[k], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1e-3; for (let d = 0; d < L; d += 1) { if (s + d < 3) continue; const t = d / L, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t; if (free(x, y, z, e.w)) { out.push({ edge: id, x, y, z, heading: headingOf(b[0] - a[0], b[2] - a[2]), w: e.w }); put = true; break; } } s += L; }
      const m = e.a === n ? e.b : e.a; if (!put && depth < 3 && s < left && !nodes.has(m)) arms(m, id, left - s, depth + 1);
    }
  };
  for (const n of nodes) { arms(n, -1, 45, 0); yield; } return out;
}
const L0 = { i: 0, s: 0, off: 0, dist: 0, hx: 0, hz: 0 };
/** Where a point is on the circuit. hint = i of the last answer (-1: search everything). Returns one shared object: copy what you keep. off: metres right of the middle; hx, hz: direction of the circuit */
export function locate(B, x, z, y = null, hint = -1) {
  const { n, c, loop } = B; let m = -1, md = 1e9; const see = i => { if (loop) i = (i % n + n) % n; else if (i < 0 || i >= n) return; if (y !== null && Math.abs(c[i * 3 + 1] - y) > 4) return; const d = (c[i * 3] - x) ** 2 + (c[i * 3 + 2] - z) ** 2; if (d < md) { md = d; m = i; } };
  if (hint >= 0) for (let i = hint - 12; i <= hint + 25; i++) see(i); if (m < 0 || md > 900) for (let i = 0; i < n; i++) see(i); if (m < 0) { m = Math.max(0, hint); md = 1e6; }
  const dx = x - c[m * 3], dz = z - c[m * 3 + 2], fx = B.nz[m], fz = -B.nx[m], s = m * B.step + dx * fx + dz * fz; L0.i = m; L0.s = loop ? (s + B.length) % B.length : clamp(s, 0, B.length); L0.off = dx * B.nx[m] + dz * B.nz[m]; L0.dist = Math.sqrt(md); L0.hx = fx; L0.hz = fz; return L0;
}
/** speed along the circuit: below 0 = the wrong way */
export const along = (L, vx, vz) => vx * L.hx + vz * L.hz;
