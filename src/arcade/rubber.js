// Old rubber on the asphalt of a circuit: what many cars before this one left in the drift zones and at the braking points. Laid along the recorded run of the circuit
// (public/data/ghosts/<id>.json), so it lies where a fast car really slides and brakes. Only geometry; the shader is pattern 5 of the road paint in dress_models.js. No solids.
import { Track, FLAG } from './ghost2.js';
import { locate } from '../game/circuits.js';

const AXLE = 1.255, HALF = 0.74, TYRE = 0.098, LIFT = 0.022, MOST = 11000, wrap = a => ((a % 360) + 540) % 360 - 180, clamp = (v, a, b) => v < a ? a : v > b ? b : v, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rnd = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** angle between where the car points and where it goes, degrees */
function slip(T, t) { const o = T.at(t - 0.04), x = o.x, z = o.z, q = T.at(t + 0.04), dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz); return d < 0.12 || d > 6 ? 0 : wrap(Math.atan2(dx, -dz) * 180 / Math.PI - q.h); }

/** the stretches of a run that leave rubber: [{ kind: 'slide' | 'brake', t0, t1 }], seconds on the clock of the run */
export function stretches(T, B, kind) {
  const { a, n, f, hz } = T, out = [], v = i => { const h = Math.max(0, i - 1), k = Math.min(n - 1, i + 1); return T.far(h, i) || T.far(i, k) ? 0 : Math.hypot(a[k * 4] - a[h * 4], a[k * 4 + 2] - a[h * 4 + 2]) * hz / Math.max(1, k - h); };
  let c = null;
  if (kind === 'drift') {
    const L = B.length, zone = s => (B.zones ?? []).some(z => { const len = z.s1 - z.s0 + (z.s1 < z.s0 ? L : 0), u = B.loop ? (((s - z.s0 + 8) % L) + L) % L : s - z.s0 + 8; return u >= 0 && u <= len + 18; });
    const end = () => { if (c && c.t1 - c.t0 > 0.5) out.push(c); c = null; };
    for (let i = 1; i < n; i++) { if (zone(T.along[i]) && Math.abs(slip(T, i / hz)) > 7 && v(i) > 4) (c ??= { kind: 'slide', t0: (i - 1) / hz }).t1 = (i + 1) / hz; else if (c && i / hz - c.t1 > 0.15) end(); } end();
  } else {
    const end = () => { if (c && c.v0 > 22 && c.v0 - c.v1 > 8 && (c.v0 - c.v1) / (c.t1 - c.t0) > 6) out.push(c); c = null; };
    for (let i = 1; i < n; i++) if (f[i] & FLAG.brake) { c ??= { kind: 'brake', t0: i / hz, v0: v(i) }; c.t1 = i / hz + 0.05; c.v1 = v(i); } else end(); end();
  }
  return out;
}

/** wear of the painted strips along the kerbs: 1 where a tyre of the recorded car ran over them, 0 from 1.3 m away. Written into the first number of aCol of the road paint */
function* scuff(T, geo) {
  const K = geo.attributes.aK.array, C = geo.attributes.aCol, P = geo.attributes.position.array, G = new Map(), key = (x, z) => Math.floor(x / 2) * 65536 + Math.floor(z / 2); let lx = 1e9, lz = 1e9, n = 0;
  for (let t = 0; t < T.n / T.hz; t += 0.0125) { const m = T.at(t); if (Math.hypot(m.x - lx, m.z - lz) < 0.6) continue; lx = m.x; lz = m.z; const h = m.h * Math.PI / 180, fx = Math.sin(h), fz = -Math.cos(h); for (const a of [-AXLE, AXLE]) for (const b of [-HALF, HALF]) { const x = lx + fx * a - fz * b, z = lz + fz * a + fx * b, k = key(x, z); let l = G.get(k); if (!l) G.set(k, l = []); l.push(x, m.y, z); } if (!(++n & 127)) yield; }
  for (let i = 0; i < K.length; i++) { if (K[i] !== 1 || C.array[i * 3 + 2] !== 0) continue; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let d = 9; for (let a = -2; a <= 2; a += 2) for (let b = -2; b <= 2; b += 2) { const l = G.get(key(x + a, z + b)); if (l) for (let q = 0; q < l.length; q += 3) if (Math.abs(l[q + 1] - y) < 2) d = Math.min(d, Math.hypot(l[q] - x, l[q + 2] - z)); } C.array[i * 3] = 1 - smooth(0.3, 1.3, d); if (!(i & 255)) yield; }
  C.needsUpdate = true; yield;
}

/** generator: may stop after every ribbon. Returns { p, u, c, k, ix } for the paint material: uv = across -1..1 and metres along, colour = strength, seed */
export function* rubber(ctx, B, def, run, strips = null) {
  const T = new Track(run, 'rubber').measure(B, locate), L = stretches(T, B, def.kind), R = rnd([...def.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 99)), G = { p: [], u: [], c: [], k: [], ix: [], places: L.length, metres: 0 }, o = {}, laps = def.laps ?? 1; yield;
  const ground = (x, z, y) => { const q = ctx.ground.sample(x, z, y + 0.9, o); return q.water || Math.abs(q.y - y) > 1.2 || /sidewalk|grass|wild|steps|pedestrian|pitch|rail/.test(q.surface) ? null : q.y; };
  /** one tyre over the time t0 .. t1. at(t) = [x, y, z, dir x, dir z, strength, half width] */
  function ribbon(t0, t1, gap, at) {
    const seed = R(); let last = null, along = R() * 40, open = false;
    for (let t = t0; t <= t1; t += 0.0125) {
      const q = at(t); if (!q) { open = false; last = null; continue; }
      if (last) { const d = Math.hypot(q[0] - last[0], q[2] - last[2]); if (d < gap && t + 0.0125 <= t1) continue; if (d > 3) { open = false; last = null; continue; } along += d; G.metres += d; }
      const nx = -q[4] * q[6], nz = q[3] * q[6], ya = ground(q[0] - nx, q[2] - nz, q[1]), yb = ground(q[0] + nx, q[2] + nz, q[1]); last = q; if (ya === null || yb === null) { open = false; continue; }
      const b = G.p.length / 3; G.p.push(q[0] - nx, ya + LIFT, q[2] - nz, q[0] + nx, yb + LIFT, q[2] + nz); G.u.push(-1, along, 1, along); G.c.push(q[5], seed, 0, q[5], seed, 0); G.k.push(5, 5); if (open) G.ix.push(b - 2, b - 1, b, b - 1, b + 1, b); open = true;
    }
  }
  const long = L.reduce((v, w) => v + w.t1 - w.t0, 0), most = clamp((def.laps ?? 1) * 190 / long, 3, 8); // long slides: fewer cars everywhere, so that the last zone gets as many as the first
  if (strips) yield* scuff(T, strips);
  for (const w of L) {
    const D = w.t1 - w.t0, slide = w.kind === 'slide', cars = Math.max(2, Math.round((slide ? most : 7) / laps)); // laps: the run itself comes by more than once
    for (let n = 0; n < cars; n++) {
      if (G.ix.length / 6 > MOST) return G;
      const g = (0.35 + 0.65 * R() ** 1.4) * (slide ? 1.4 : 1), side = (R() + R() - 1) * (slide ? 0.95 : 0.55), turn = (R() - 0.5) * (slide ? 13 : 0.8), len = slide ? 0.45 + 0.55 * R() : 0.28 + 0.5 * R(), from = slide ? w.t0 + D * (1 - len) * R() : Math.max(0.05, w.t0 + (R() - 0.25) * 0.35), to = from + D * len;
      // the place of the tyre: the car of the recording, moved sideways and turned a little
      const wheel = (ax, sx, weight) => ribbon(from, to, slide ? 0.7 : 1.3, t => {
        const e = T.at(t - 0.03), x0 = e.x, z0 = e.z, q = T.at(t + 0.03), vx = q.x - x0, vz = q.z - z0, v = Math.hypot(vx, vz); if (v < 0.06 || v > 5) return null;
        const dx = vx / v, dz = vz / v, be = Math.abs(slip(T, t)), m = T.at(t), h = (m.h + turn * smooth(0, 0.4, t - from)) * Math.PI / 180, fx = Math.sin(h), fz = -Math.cos(h);
        const fade = smooth(0, slide ? 0.35 : 0.12, t - from) * smooth(0, slide ? 0.45 : 0.3, to - t);
        return [m.x + fx * ax - fz * sx - dz * side, m.y, m.z + fz * ax + fx * sx + dx * side, dx, dz, g * weight * fade * (slide ? smooth(5, 22, be) : 1), TYRE + (slide ? 0.05 * Math.sin(be * Math.PI / 180) : 0)];
      });
      if (slide) { wheel(-AXLE, -HALF, 1); yield; wheel(-AXLE, HALF, 1); yield; if (n % 3 === 0) { wheel(AXLE, -HALF, 0.42); yield; wheel(AXLE, HALF, 0.42); yield; } } else { wheel(0, -HALF, 1); yield; wheel(0, HALF, 1); yield; }
    }
  }
  return G;
}
