// Replay of the run just driven, from the result sheet. Loaded only on that click, so it costs nothing while driving; nothing is kept when it ends.
// Source: `arcade.lastRun`, the recording every finished run leaves in memory (src/arcade/ghost2.js, 10 poses a second). Path turns it into a smooth way, Director picks the cameras, Replay plays it.
// While it plays, the updates of input, game, arcade, vehicle and cameras are replaced by ours: no physics, no rules, no clock, no points. The car model, lamps, tyres, smoke, marks and sound read `vehicle.state` as always.
// Not recorded and therefore worked out here: tilt (from the ground), wheels, gear, revs, tyre slip (from the slide flag of the recording and the angle between nose and way, never from the physics).
import { ARCADE } from '../vehicle/phys/spec.js';
import { HZ, JUMP, FLAG } from '../arcade/ghost2.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => ((a + 540) % 360 + 360) % 360 - 180, DEG = 180 / Math.PI, ease = (dt, r) => 1 - Math.exp(-dt * r), RW = 0.305, G = 9.81;
export const RULE = { min: 3, len: 4.4, max: 6, step: 0.2, near: 3, far: 90, wall: 0.6, house: 1, edge: 0.5, slow: 0.35, slowFor: 1.7, slide: 1.2, dark: 4, beam: 0.06, beamWet: 0.025 };

/** the recording as a smooth way (cubic B-spline through the poses). Time 0..T without the seconds a penalty made the car stand still; `takes` are the pieces between two jumps */
export class Path {
  constructor(run) {
    const P = run.p, n = Math.floor(P.length / 5), hz = this.hz = run.hz || HZ, a = this.a = new Float32Array(n * 4), f = this.f = new Uint8Array(n), q = [0, 0, 0, 0]; for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) { q[k] += P[i * 5 + k]; a[i * 4 + k] = q[k] / (k < 3 ? 20 : 2); } f[i] = P[i * 5 + 4]; }
    const d = (i, j) => Math.hypot(a[i * 4] - a[j * 4], a[i * 4 + 2] - a[j * 4 + 2]), same = (i, j) => d(i, j) < 0.001 && a[i * 4 + 1] === a[j * 4 + 1] && a[i * 4 + 3] === a[j * 4 + 3], last = Math.min(n - 1, Math.max(1, Math.round(run.t * hz)));
    const takes = []; let cur = [0]; const shut = () => { if (cur.length > 5 || !takes.length) takes.push({ i: cur }); };
    for (let i = 1; i <= last; i++) {
      if (same(i, i - 1)) { let j = i; while (j < last && same(j + 1, i)) j++; if (j - i >= 7 && j < last && d(j, j + 1) > 0.3) { i = j; continue; } } // stands still and is then fast at once: the seconds of a penalty, not driving
      const p = cur[cur.length - 1], o = cur[cur.length - 2]; let jump = d(p, i) > JUMP || Math.abs(a[i * 4 + 3] - a[p * 4 + 3]) > 45; if (!jump && o !== undefined) jump = Math.hypot(a[i * 4] - 2 * a[p * 4] + a[o * 4], a[i * 4 + 2] - 2 * a[p * 4 + 2] + a[o * 4 + 2]) > 3.2;
      if (jump) { shut(); cur = [i]; } else cur.push(i);
    } shut(); let t = 0; for (const k of takes) { k.t0 = t; t += (k.i.length - 1) / hz; k.t1 = t; } this.takes = takes; this.T = t; this.o = this.fresh();
  }
  fresh() { return { x: 0, y: 0, z: 0, h: 0, vx: 0, vy: 0, vz: 0, hr: 0, ax: 0, az: 0, v: 0, beta: 0, f: 0, t: 0, take: 0 }; }
  take(t) { const K = this.takes; let k = 0; while (k < K.length - 1 && t >= K[k].t1) k++; return k; }
  /** pose at time t; keep = stay inside this take (for looking ahead or back) */
  at(t, o = this.o, keep = -1) {
    const k = keep >= 0 ? keep : this.take(t), K = this.takes[k], I = K.i, n = I.length, hz = this.hz, u = clamp((t - K.t0) * hz, 0, n - 1), i = Math.min(Math.max(0, n - 2), u | 0), g = u - i, A = this.a, P = (j, c) => j < 0 ? 2 * A[I[0] * 4 + c] - A[I[Math.min(1, n - 1)] * 4 + c] : j > n - 1 ? 2 * A[I[n - 1] * 4 + c] - A[I[Math.max(0, n - 2)] * 4 + c] : A[I[j] * 4 + c];
    const m = 1 - g, w0 = m * m * m / 6, w1 = (3 * g * g * g - 6 * g * g + 4) / 6, w2 = (-3 * g * g * g + 3 * g * g + 3 * g + 1) / 6, w3 = g * g * g / 6, d0 = -m * m / 2, d1 = (3 * g * g - 4 * g) / 2, d2 = (-3 * g * g + 2 * g + 1) / 2, d3 = g * g / 2, e0 = m, e1 = 3 * g - 2, e2 = 1 - 3 * g, e3 = g;
    const V = c => w0 * P(i - 1, c) + w1 * P(i, c) + w2 * P(i + 1, c) + w3 * P(i + 2, c), D = c => (d0 * P(i - 1, c) + d1 * P(i, c) + d2 * P(i + 1, c) + d3 * P(i + 2, c)) * hz, E = c => (e0 * P(i - 1, c) + e1 * P(i, c) + e2 * P(i + 1, c) + e3 * P(i + 2, c)) * hz * hz;
    o.x = V(0); o.y = V(1); o.z = V(2); o.h = V(3); o.vx = D(0); o.vy = D(1); o.vz = D(2); o.hr = D(3); o.ax = E(0); o.az = E(2); o.v = Math.hypot(o.vx, o.vz); o.beta = o.v > 3 ? wrap(Math.atan2(o.vx, -o.vz) * DEG - o.h) : 0; if (Math.abs(o.beta) > 100) o.beta = 0; o.f = this.f[I[Math.min(n - 1, Math.round(u))]]; o.t = I[i] / hz + g / hz; o.take = k; return o;
  }
  /** the longest slide {a, b} in seconds of the replay, or null. Gaps up to 0.3 s belong to it */
  slide() { let best = null; for (const K of this.takes) { let a = -1, b = -1; const end = () => { if (a >= 0 && b - a >= RULE.slide && (!best || b - a > best.b - best.a)) best = { a, b }; a = -1; }; K.i.forEach((s, j) => { const t = K.t0 + j / this.hz; if (this.f[s] & FLAG.slide) { if (a < 0) a = t; b = t; } else if (a >= 0 && t - b > 0.3) end(); }); end(); } return best; }
}

/** plans all shots before the first picture. A camera counts only if, at every fifth of a second of its shot, it stands above the ground, outside every house by 1 m, 0.6 m from any wall or pole, and sees the car */
export class Director {
  constructor(ctx, path, seed = 1) {
    this.ctx = ctx; this.P = path; this.clear = ctx.mods.cameras?.clear ?? null; this.r = seed * 7919 % 2147483647; this.list = []; this.g = {}; this.c = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, k: 4.2 }; this.q = path.fresh(); this.w = path.fresh(); this.used = {};
    const B = this.houses = [], a = path.a, n = a.length / 4; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < n; i++) { x0 = Math.min(x0, a[i * 4]); x1 = Math.max(x1, a[i * 4]); z0 = Math.min(z0, a[i * 4 + 2]); z1 = Math.max(z1, a[i * 4 + 2]); }
    const G = this.plants = [], F = ctx.mods.props?.flora; for (const [n, p] of Object.entries(F?.pools ?? {})) { const k = n.split('_')[0], tree = F.isTree(k); if (!(tree || /^(laurel|oleander|bougain|macchia|hedge|hedgeend|pampas)$/.test(n))) continue; const S = F.tall(n), m = p.mats; if (!m || !S) continue; // crowns and shrubs as upright cylinders
      for (let i = 0; i < p.n; i++) { const o = i * 16, x = m[o + 12], y = m[o + 13], z = m[o + 14]; if (x < x0 - 95 || x > x1 + 95 || z < z0 - 95 || z > z1 + 95) continue; const h = S.h * Math.hypot(m[o + 4], m[o + 5], m[o + 6]); G.push([x, z, S.w * Math.hypot(m[o], m[o + 1], m[o + 2]) * (tree ? 0.8 : 0.9), y + (tree && !/^(cypress|cedar)$/.test(k) ? h * 0.3 : 0), y + h]); } }
    this.wet = clamp((ctx.shared.uWet?.value ?? 0) * 2, 0, 1); this.posts = ctx.colliders.query((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2 + 95, -1e9, 1e9, []).filter(o => o.t !== 0 && o.x > x0 - 95 && o.x < x1 + 95 && o.z > z0 - 95 && o.z < z1 + 95); // lamps, signs, trunks
    for (const b of ctx.city?.buildings ?? []) { const R = b.ring; if (!(R?.length > 2)) continue; let u0 = 1e9, u1 = -1e9, w0 = 1e9, w1 = -1e9; for (const p of R) { u0 = Math.min(u0, p[0]); u1 = Math.max(u1, p[0]); w0 = Math.min(w0, p[1]); w1 = Math.max(w1, p[1]); } if (u1 > x0 - 40 && u0 < x1 + 40 && w1 > z0 - 40 && w0 < z1 + 40) B.push({ R, u0: u0 - 1, u1: u1 + 1, w0: w0 - 1, w1: w1 + 1, lo: b.minH ? b.y1 + b.minH : b.y0 - 2, hi: b.y1 + b.h + (b.roofH ?? 0) }); }
  }
  rnd() { this.r = this.r * 48271 % 2147483647; return this.r / 2147483647; }
  /** in a house, or less than 1 m from one */
  house(x, y, z) {
    for (const b of this.houses) { if (x < b.u0 || x > b.u1 || z < b.w0 || z > b.w1 || y > b.hi + 0.5 || y < b.lo) continue; const R = b.R; let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const ax = R[j][0], az = R[j][1], ex = R[i][0] - ax, ez = R[i][1] - az; if ((az > z) !== (R[i][1] > z) && x < ex * (z - az) / ez + ax) c = !c; const k = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1), 0, 1); if (Math.hypot(x - ax - ex * k, z - az - ez * k) < RULE.house) return true; } if (c) return true; } return false;
  }
  /** a wall, pole or trunk closer than d */
  tight(x, y, z, d = RULE.wall) { for (const o of this.ctx.colliders.query(x, z, d + 1, y - 0.3, y + 0.3, this.list)) { if (o.t !== 0) { if (Math.hypot(x - o.x, z - o.z) < o.r + d) return true; continue; } const ex = o.bx - o.ax, ez = o.bz - o.az, k = clamp(((x - o.ax) * ex + (z - o.az) * ez) / (ex * ex + ez * ez || 1), 0, 1); if (Math.hypot(x - o.ax - ex * k, z - o.az - ez * k) < d) return true; } return false; }
  /** nothing between the car and the lens: walls and houses, the hill */
  sees(q, x, y, z) {
    const cy = q.y + 0.9; if (this.clear(q.x, cy, q.z, x, y, z) < 0.9999) return false; const H = this.ctx.ground, d = Math.hypot(x - q.x, z - q.z); if (d > 6) for (let k = 1; k < 5; k++) { const s = k / 5; if (H.heightAt(q.x + (x - q.x) * s, q.z + (z - q.z) * s) > cy + (y - cy) * s - 0.15) return false; } return true;
  }
  /** plants that can come between a camera and the car during [a, b] */
  /** plants and posts within reach of any camera of the shot [a, b]: looked up once, not for every place that is tried */
  around(a, b, take) { const k = `${a} ${b} ${take}`; if (this.nk !== k) { this.nk = k; const [x0, x1, z0, z1] = this.box(a, b, take, this.P.at(a, this.w, take)), m = 60; this.nl = [this.plants.filter(p => p[0] + p[2] > x0 - m && p[0] - p[2] < x1 + m && p[1] + p[2] > z0 - m && p[1] - p[2] < z1 + m), this.posts.filter(o => o.x > x0 - m && o.x < x1 + m && o.z > z0 - m && o.z < z1 + m)]; } return this.nl; }
  green(a, b, take, s) { const [x0, x1, z0, z1] = this.box(a, b, take, s); return this.around(a, b, take)[0].filter(p => p[0] + p[2] > x0 && p[0] - p[2] < x1 && p[1] + p[2] > z0 && p[1] - p[2] < z1); }
  box(a, b, take, s) { let x0 = s.x, x1 = s.x, z0 = s.z, z1 = s.z; for (let t = a; ; t = Math.min(b, t + 0.5)) { const q = this.P.at(t, this.w, take); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); if (t >= b) break; } return [x0, x1, z0, z1]; }
  /** how much of the car a post hides, 0..1 */
  post(L, q, x, y, z) { const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz) || 1; let m = 0; for (const o of L) { const k = ((o.x - x) * dx + (o.z - z) * dz) / d; if (k < 0.5 || k > d - 0.5) continue; const h = y + (q.y + 0.8 - y) * k / d; if (h < o.y0 || h > o.y1) continue; const f = d / k, off = Math.abs((o.x - x) * dz - (o.z - z) * dx) / d * f, r = o.r * f; if (off < 1.4 + r) m = Math.max(m, 0.25 + Math.min(0.75, 2 * r / 3.5)); } return m; }
  /** a crown or a shrub covers the car */
  leaves(L, q, x, y, z) { const ay = q.y + 0.9, dx = x - q.x, dz = z - q.z, A = dx * dx + dz * dz || 1; for (const p of L) { const ex = q.x - p[0], ez = q.z - p[1], B = ex * dx + ez * dz, D = B * B - A * (ex * ex + ez * ez - p[2] * p[2]); if (D <= 0) continue; const r = Math.sqrt(D), s0 = Math.max(0, (-B - r) / A), s1 = Math.min(1, (-B + r) / A); if (s1 <= s0) continue; const y0 = ay + (y - ay) * s0, y1 = ay + (y - ay) * s1; if (Math.max(y0, y1) > p[3] && Math.min(y0, y1) < p[4]) return true; } return false; }
  /** direction the car goes, smooth also through a slide; at walking pace the nose decides */
  course(t, k, a, b) { const p = this.P, u = p.at(t - a, this.w, k), x = u.x, z = u.z, v = p.at(t + b, this.w, k); let dx = v.x - x, dz = v.z - z; const L = Math.hypot(dx, dz), q = p.at(t, this.w, k), s = clamp(L / 2.5, 0, 1), hx = Math.sin(q.h / DEG), hz = -Math.cos(q.h / DEG); dx = hx * (1 - s) + (L ? dx / L : 0) * s; dz = hz * (1 - s) + (L ? dz / L : 0) * s; const l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; }
  floor(x, z, y) { const g = this.ctx.ground.sample(x, z, y + 1.5, this.g); return g.water ? null : g.y; }
  /** camera of a shot at time t into this.c {x y z, look-at tx ty tz, k = half height of the picture at the car in metres} */
  place(s, t) {
    const c = this.c, q = this.P.at(t, this.q, s.take); c.tx = q.x; c.ty = q.y + 0.75; c.tz = q.z; c.k = s.k ?? 4; if (s.x !== undefined) { c.x = s.x; c.y = s.y; c.z = s.z; return q; }
    const at = (d, r, up, [ux, uz]) => { c.x = q.x + ux * d - uz * r; c.z = q.z + uz * d + ux * r; const f = this.floor(c.x, c.z, q.y); c.y = Math.max(q.y + up, (f !== null && f < q.y + 4 ? f : q.y) + 0.4); };
    if (s.kind === 'wheel') { const h = q.h / DEG; at(s.d, s.r, 0.55, [Math.sin(h), -Math.cos(h)]); c.tx += Math.sin(h) * s.d * 0.25; c.tz -= Math.cos(h) * s.d * 0.25; c.ty = q.y + 0.6; c.k = 1.85; }
    else if (s.kind === 'front') { at(7.2, s.r, 1.15, this.course(t, s.take, 0.15, 0.55)); c.k = 3; }
    else { const u = this.course(t, s.take, 0.45, 0.2); at(-6.4, 0, 2.15, u); c.tx += u[0] * 2; c.tz += u[1] * 2; c.ty = q.y + 0.95; c.k = 3.7; } return q;
  }
  /** points for a camera over the whole shot, or -1 when it breaks the rule */
  judge(s) {
    const { a, b } = s, n = Math.max(2, Math.ceil((b - a) / RULE.step)), c = this.c; let hid = 0, leaf = 0, turn = 0, was = null, slide = 0, far = 0, bar = 0, fog = 0; const fixed = s.x !== undefined; let G = null, N = null;
    if (fixed) { if (this.house(s.x, s.y, s.z) || this.tight(s.x, s.y, s.z)) return -1; G = this.green(a, b, s.take, s); const [x0, x1, z0, z1] = this.box(a, b, s.take, s); N = this.around(a, b, s.take)[1].filter(o => o.x > x0 - 1 && o.x < x1 + 1 && o.z > z0 - 1 && o.z < z1 + 1); if (G.some(p => Math.hypot(s.x - p[0], s.z - p[1]) < p[2] + 0.5 && s.y > p[3] - 0.5 && s.y < p[4] + 0.5)) return -1; }
    for (let i = 0; i <= n; i++) {
      const t = Math.min(b - 1e-4, a + (b - a) * i / n), q = this.place(s, t), d = Math.hypot(c.x - q.x, c.y - q.y - 0.75, c.z - q.z); if (d < RULE.near || d > (s.kind === 'finish' ? 115 : RULE.far)) return -1;
      if (!fixed && (this.house(c.x, c.y, c.z) || this.tight(c.x, c.y, c.z, 0.45))) return -1; if (!this.sees(q, c.x, c.y, c.z)) { if (++hid > 1 || t - a < RULE.edge || b - t < RULE.edge) return -1; }
      if (G?.length && this.leaves(G, q, c.x, c.y, c.z) && (++leaf > n * 0.2 || t - a < RULE.edge || b - t < RULE.edge)) return -1; // a branch may pass, a hedge may not
      if (N?.length) bar += this.post(N, q, c.x, c.y, c.z); if (fixed && this.wet) { const back = q.v > 10 ? clamp(-((c.x - q.x) * q.vx + (c.z - q.z) * q.vz) / d / q.v, 0, 1) : 0; fog += this.wet * (clamp((d - 20) / 25, 0, 1) + back * 0.7); } // the car's own spray: thick from behind and from afar
      const w = Math.atan2(c.tx - c.x, c.tz - c.z); if (was !== null) turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(w - was), Math.cos(w - was))) / ((b - a) / n)); was = w; if (q.f & FLAG.slide) slide++; far += d;
    } far /= n + 1; slide /= n + 1; bar /= n + 1; fog /= n + 1; s.turn = turn; if (turn > 2.6) return -1; // the car would fly through the picture
    return 1 - hid * 0.3 - leaf * 0.12 - clamp((turn - 1) * 0.45, 0, 0.8) - clamp((far - 32) * 0.02, 0, 0.6) - bar * 1.5 - fog * (s.kind === 'high' ? 0.12 : 0.45) + (s.kind === 'side' ? slide * 0.35 : 0);
  }
  stand(s, x, z, up, y0) { const f = this.floor(x, z, y0); if (f === null && s.kind !== 'high') return null; const g = f ?? 0; if (g > y0 + 5 || (g < y0 - 6 && s.kind !== 'high')) return null; s.x = x; s.z = z; s.y = s.kind === 'high' ? Math.max(y0, g) + up : Math.max(g + up, Math.min(y0 + 0.3, g + 3.2)); return s; }
  fixed(a, b, take, kind, where) { const out = []; for (const [t, along, side, up] of where) { const q = this.P.at(t, this.q, take), [ux, uz] = this.course(t, take, 0.3, 0.3), s = this.stand({ kind, a, b, take, k: kind === 'high' ? 7 : 4 }, q.x + ux * along - uz * side, q.z + uz * along + ux * side, up, q.y); if (s) out.push(s); } return out; }
  options(a, b, take, role) {
    const D = b - a, L = []; if (role === 'start') for (const al of [11, 17, 24, -7]) for (const w of [3.2, 5, 7]) for (const s of [-1, 1]) L.push([a, al, w * s, al < 0 ? 1.1 : 0.9]); if (role === 'finish') for (const w of [0, 1.4, -1.4]) for (const [al, up] of [[4.5, 3.1], [7, 3.6]]) L.push([b - 1e-4, al, w, up]); /* over the road just behind the line, under the lamps of the gantry: always free */ for (const s of [-1, 1]) { for (const al of [7, 11, 16]) for (const w of [1.8, 3.5, 5.5]) L.push([b - 1e-4, al, w * s, 1.1]); for (const [al, w, up] of [[-9, 9, 1.6], [9, 6, 6], [4, 11, 9], [12, 9, 12]]) L.push([b - 1e-4, al, w * s, up]); }
    if (role) return this.fixed(a, b, take, role, L); const side = [], high = []; for (const u of [0.4, 0.65, 0.9]) for (const s of [-1, 1]) for (const w of [5, 7.5, 11]) side.push([a + D * u, 0, w * s, 0.8 + this.rnd() * 1.1]); for (const s of [-1, 1]) for (const al of [6, 11, 17]) for (const w of [2.8, 5, 8.5]) side.push([b - 1e-4, al, w * s, 0.8 + this.rnd() * 0.9]); for (const u of [0.55, 0.85]) for (const s of [-1, 1]) for (const [w, h] of [[13, 15], [8, 21], [20, 12]]) high.push([a + D * u, 0, w * s, h]);
    const O = [...this.fixed(a, b, take, 'side', side), ...this.fixed(a, b, take, 'high', high)]; for (const s of [-1, 1]) O.push({ kind: 'wheel', a, b, take, d: -3.1, r: 1.95 * s }, { kind: 'wheel', a, b, take, d: 3.3, r: 2.1 * s }, { kind: 'front', a, b, take, r: 1.3 * s }); O.push({ kind: 'follow', a, b, take }); return O;
  }
  plan(slow) { const G = this.planning(slow); for (;;) { const r = G.next(); if (r.done) return r.value; } }
  /** the same with a stop after every place that was tried */
  *planning(slow) {
    const me = this, P = this.P, T = P.T, must = [0], soft = [], shots = []; for (const k of P.takes) must.push(k.t1); if (P.takes[0].t1 > 6.5) soft.push(3.4); if (slow) soft.push(slow.a - 0.5, slow.b + 0.4); // start and finish come first: they always have their own shot
    const pick = function* (O, was) { let best = null, bs = -1; for (const s of O) { if (s.kind === was) continue; const like = { side: 0.6, front: 0, wheel: 0.05, high: 0.2, follow: -0.1 }[s.kind] ?? 0.4; let p = me.clear ? me.judge(s) : -1; yield; if (p < 0) continue; p += like - (me.used[s.kind] ?? 0) * 0.16 + me.rnd() * 0.12; if (p > bs) { bs = p; best = s; } } return best; };
    const cuts = [...must], from = P.takes[P.takes.length - 1].t0; let fin = null; for (const l of [3.8, 3.2, 2.6, 2, 1.5]) { const a = T - l < from + 1.5 ? from : T - l; fin = yield* pick(this.options(a, T, P.takes.length - 1, 'finish'), null); if (fin || a === from) break; } if (fin && fin.a > from) cuts.push(fin.a); // as long as the road to the line can be seen
    for (const c of soft) if (c > 0 && c < T && cuts.every(q => Math.abs(q - c) > 2.2)) cuts.push(c); cuts.sort((p, q) => p - q); const S = []; for (let i = 1; i < cuts.length; i++) { const a = cuts[i - 1], b = cuts[i], d = b - a; if (d < 0.05) continue; const n = Math.max(1, d > RULE.max ? Math.round(d / RULE.len) : 1); let p = a; for (let k = 1; k <= n; k++) { const e = k === n ? b : a + d * (k + (this.rnd() - 0.5) * 0.3) / n; S.push([p, e]); p = e; } }
    for (const [i, [a, b]] of S.entries()) { const take = P.take((a + b) / 2), role = i === 0 ? 'start' : i === S.length - 1 ? 'finish' : null, was = shots[i - 1]?.kind; let s = role === 'start' ? yield* pick(this.options(a, b, take, role), null) : role && fin && Math.abs(fin.a - a) < 1e-6 ? fin : null; s ??= (yield* pick(this.options(a, b, take, null), was)) ?? { kind: 'follow', a, b, take, spare: true }; this.used[s.kind] = (this.used[s.kind] ?? 0) + 1; shots.push(s); } return shots;
  }
}

export class Replay {
  /** everything that takes time, 8 ms per frame, so that the click is never stuck. null when the result sheet is left meanwhile */
  static async prepare(ctx, run, alive = () => true) {
    const G = Replay.steps(ctx, run), frame = () => new Promise(r => { const id = setTimeout(r, 100); requestAnimationFrame(() => { clearTimeout(id); r(); }); }), t0 = performance.now(); let worst = 0, n = 0;
    for (;;) { await frame(); if (!alive()) return null; const t = performance.now(); let r; do r = G.next(); while (!r.done && performance.now() - t < 8); worst = Math.max(worst, performance.now() - t); n++; if (r.done) return { ...r.value, worst, pieces: n, took: performance.now() - t0 }; }
  }
  static *steps(ctx, run) {
    const P = new Path(run), s = P.slide(); let slow = null; yield; if (s) { let bt = (s.a + s.b) / 2, bb = 0; for (let t = s.a; t <= s.b; t += 0.1) { const b = Math.abs(P.at(t).beta); if (b > bb) { bb = b; bt = t; } } const L = Math.min(RULE.slowFor, s.b - s.a) / 2; bt = clamp(bt, s.a + L, s.b - L); slow = { a: bt - L, b: bt + L }; } yield;
    const D = new Director(ctx, P, +String(run.id).slice(1) + (run.id[0] === 'd' ? 31 : 3)); yield; return { P, slow, D, shots: yield* D.planning(slow) };
  }
  constructor(ctx, plan, { ghost = true } = {}) {
    const { THREE } = ctx, M = ctx.mods, A = M.arcade; this.ctx = ctx; this.S = A.session; this.P = plan.P; this.slow = plan.slow; this.D = plan.D; this.shots = plan.shots; this.planned = plan.took; this.worst = plan.worst; const C = M.cameras, bl = Object.getOwnPropertyDescriptor(C, 'blending');
    this.t = 0; this.i = -1; this.black = 0; this.dark = 1; this.done = false; this.over = 0; this.undo = []; if (bl?.configurable) { Object.defineProperty(C, 'blending', { configurable: true, enumerable: bl.enumerable, get: () => this.shots?.[this.i]?.kind === 'high' }); this.undo.push(() => Object.defineProperty(C, 'blending', bl)); } /* less motion blur in the high camera */ this.ghost = ghost; this.nevia = A.cars?.nevia?.track ? A.cars.nevia : null; this.gear = 1; this.boost = 0; this.spin = [0, 0, 0, 0]; this.off = 0; this.pull = 1; this.tilt = null; this.slip = [0, 0]; this.v3 = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0); this.nrm = new THREE.Vector3(0, 1, 0); this.q1 = new THREE.Quaternion(); this.eu = new THREE.Euler(0, 0, 0, 'YXZ'); this.g = {}; this.pose = this.P.fresh();
    const v = M.vehicle.state; this.rest = v.wheels.map(w => w.y - w.comp); this.before = { headlights: v.headlights, mode: M.cameras.mode, fade: ctx.shared.uNearFade?.value }; v.wheels.forEach((w, i) => { this.spin[i] = w.spin; });
    const swap = (m, f) => { if (!m?.update) return; const own = Object.hasOwn(m, 'update'), old = m.update; m.update = f((x, y) => old.call(m, x, y)); this.undo.push(() => { if (own) m.update = old; else delete m.update; }); }, slower = f => (step, dt) => f(step * this.rate, dt);
    swap(M.input, () => () => {}); swap(M.game, () => () => {}); swap(A, () => (step, dt) => this._safe(() => this._clock(step, dt))); swap(M.vehicle, () => step => this._safe(() => this._car(step * this.rate))); swap(M.cameras, () => (step, dt) => this._safe(() => this._camera(dt)));
    this.beams = []; M.car?.body?.traverse(o => { if (o.isSpotLight) this.beams.push(o); });
    for (const n of ['car', 'environment', 'streets', 'landmarks', 'buildings', 'props']) swap(M[n], slower); this.rate = 1; A.cars?.me?.hide(); A.cars?.nevia?.hide(); M.car?.fx?.wipe?.(); M.cameras.mode = 'far'; /* the sound listens from outside */
  }
  _safe(f) { if (this.done) return; try { f(); } catch (e) { console.error('[replay]', e); this.done = true; } }
  _clock(step, dt) {
    const { P, S, ctx } = this, A = ctx.mods.arcade; try { A.dress?.update?.(dt); } catch { /* the sheet comes back anyway */ } const T = P.T, w = this.slow; let r = 1; if (w) { const k = clamp(Math.min(this.t - w.a + 0.3, w.b + 0.3 - this.t) / 0.3, 0, 1); r = 1 - (1 - RULE.slow) * k * k * (3 - 2 * k); } if (T - this.t < 0.4) r = Math.min(r, 0.12 + (T - this.t) * 2.2); this.slowed = r < 0.6 && T - this.t > 0.4;
    if (this.i >= 0) this.t = Math.min(T, this.t + step * r); this.rate = this.t >= T ? 0 : r; if (this.t >= T) { this.over += dt; this.dark = clamp(this.over / 0.45, 0, 1); if (this.over > 0.5) this.done = true; } if (S) A._light?.(S, ctx.mods.vehicle.state, step);
    let i = this.i < 0 ? 0 : this.i; while (i < this.shots.length - 1 && this.t >= this.shots[i + 1].a) i++; if (i !== this.i) { this.i = i; this.cut = true; this.black = RULE.dark; }
  }
  /** the car as the recording has it */
  _car(h) {
    const { P, ctx, eu } = this, st = ctx.mods.vehicle.state, s = this.shots[this.i], q = P.at(this.t, this.pose, s.take), GR = ctx.ground, rad = q.h / DEG, fx = Math.sin(rad), fz = -Math.cos(rad), sp = q.vx * fx + q.vz * fz, lat = -q.vx * fz + q.vz * fx, W = 0.74, L = 1.255, y = (u, v) => { const g = GR.sample(q.x + fx * u - fz * v, q.z + fz * u + fx * v, q.y + 0.5, this.g); return Math.abs(g.y - q.y) < 0.8 ? g.y : q.y; }, jump = this.cut;
    const fl = y(L, -W), fr = y(L, W), rl = y(-L, -W), rr = y(-L, W), mid = (fl + fr + rl + rr) / 4, air = q.y - mid > 0.25, on = h > 0 ? h : 0; this.off += ((air ? q.y - mid : 0) - this.off) * (jump ? 1 : ease(on, 14)); const sl = (fl + fr - rl - rr) / 2 / 2.51, ss = (fr + rr - fl - rl) / 2 / 1.48; this.v3.set(-(sl * fx - ss * fz), 1, -(sl * fz + ss * fx)).normalize(); if (!air || jump) this.nrm.lerp(this.v3, jump ? 1 : ease(on, 14)).normalize();
    const gLon = clamp((q.ax * fx + q.az * fz) / G, -1.6, 1.6), gLat = clamp((-q.ax * fz + q.az * fx) / G, -1.8, 1.8); (this.tilt ??= [0, 0]); const k = jump ? 1 : ease(on, 9); this.tilt[0] += (gLon * 0.02 - this.tilt[0]) * k; this.tilt[1] += (gLat * 0.035 - this.tilt[1]) * k; const [px, rz] = this.tilt;
    st.pos.set(q.x, mid + this.off, q.z); st.quat.setFromUnitVectors(this.up, this.nrm).multiply(this.q1.setFromEuler(eu.set(px, -rad, rz))); st.vel.set(q.vx, q.vy, q.vz); st.speed = sp; st.heading = (q.h % 360 + 360) % 360; st.yawRate = q.hr / DEG; st.gLon = gLon; st.gLat = gLat;
    const slide = !!(q.f & FLAG.slide), brake = !!(q.f & FLAG.brake), boost = q.f & FLAG.boost ? 1 : 0; this.boost += (boost - this.boost) * ease(on, boost ? 14 : 8); st.boost = this.boost < 0.02 ? 0 : this.boost; st.boosting = st.boost > 0.05; st.brake = brake ? 0.8 : 0; st.throttle = brake || gLon < -0.35 ? 0 : 0.9; st.handbrake = 0; st.clutch = 0; st.scrape = 0; st.airborne = air; st.drifting = slide; st.driftAngle = q.beta; st.inWater = false;
    const R = ARCADE.ratios, rpm = n => Math.abs(sp) / RW * (R[n] ?? 11) * 9.549; while (this.gear < 5 && rpm(this.gear) > 5900) this.gear++; while (this.gear > 1 && rpm(this.gear) < 2500) this.gear--; st.gear = sp < -1 ? -1 : this.gear; st.rpm = clamp(rpm(this.gear), 950, 6400);
    const steer = Math.abs(sp) > 2 ? clamp(Math.atan2(lat + q.hr / DEG * L, Math.abs(sp)), -0.58, 0.58) : 0; st.steerAngle = steer; st.steer = steer / 0.59; const want = slide ? clamp(0.42 + Math.abs(q.beta) / 75, 0.42, 1) : clamp(Math.abs(gLat) * 0.07, 0, 0.13); this.slip[1] += (want - this.slip[1]) * (jump ? 1 : ease(on, 12)); this.slip[0] += ((slide ? 0.14 + Math.abs(q.beta) / 260 : brake && gLon < -0.7 ? 0.24 : 0.05) - this.slip[0]) * (jump ? 1 : ease(on, 12));
    st.wheels.forEach((w, i) => { const rear = i > 1; this.spin[i] += sp / RW * on * (rear && slide ? 1.25 : 1); w.spin = this.spin[i]; w.steer = rear ? 0 : steer; w.slip = this.slip[rear ? 1 : 0]; w.contact = !air; w.load = 2747 * (1 + (w.x > 0 ? -1 : 1) * gLat * 0.25 + (rear ? 1 : -1) * gLon * 0.2); w.comp = 0; w.y = this.rest[i] - (w.x * rz - w.z * px); w.surface = GR.sample(st.pos.x, st.pos.z, st.pos.y + 0.5, this.g).surface; }); st.surface = st.wheels[0].surface; st.onDeck = !!this.g.deck;
    const A = ctx.arcade; A.active = true; A.kind = this.S?.kind ?? A.kind; A.phase = 'result'; A.speed = clamp(q.v * 3.6 / 160, 0, 1); A.accel = clamp(gLon / 0.6, 0, 1); A.boost = st.boost; A.drift = q.v > 7 ? clamp((Math.abs(q.beta) - 10) / 25, 0, 1) : 0; A.beta = q.beta; A.kick = A.dark = 0;
    if (this.nevia) { const N = this.nevia; if (this.ghost) { N.update(q.t, st); if (N.mesh) N.mesh.material.uniforms.a.value *= 0.6; } else N.hide(); }
  }
  _camera(dt) {
    const { ctx, D } = this, s = this.shots[this.i], c = ctx.camera, q = D.place(s, this.t), p = D.c, st = ctx.mods.vehicle.state; let { x, y, z } = p; const jump = this.cut; this.cut = false;
    if (s.kind === 'follow') { const f = D.clear ? D.clear(q.x, q.y + 1.2, q.z, x, y, z) : 1; this.pull = jump || f < this.pull ? f : this.pull + (f - this.pull) * ease(dt, 1.8); x = q.x + (x - q.x) * this.pull; z = q.z + (z - q.z) * this.pull; y += (1 - this.pull) * 0.9; }
    if (s.x === undefined) { this.cy = jump ? y - st.pos.y : this.cy + (y - st.pos.y - this.cy) * ease(dt, 7); y = st.pos.y + this.cy; const f = D.floor(x, z, q.y); if (f !== null && f < q.y + 4) y = Math.max(y, f + 0.3); }
    c.position.set(x, y, z); c.up.set(0, 1, 0); c.lookAt(p.tx, p.ty, p.tz); const d = Math.hypot(x - p.tx, y - p.ty, z - p.tz), wide = Math.max(1, 1.45 / c.aspect), fov = clamp(2 * Math.atan(p.k * wide / d) * DEG, 15, wide > 1.2 ? 88 : 58); // an upright phone still shows the whole car
     this.fov = jump ? fov : this.fov + (fov - this.fov) * ease(dt, 6); const near = d > 12 ? 0.3 : 0.1; if (Math.abs(c.fov - this.fov) > 0.01 || c.near !== near) { c.fov = this.fov; c.near = near; c.updateProjectionMatrix(); } if (ctx.shared.uNearFade) ctx.shared.uNearFade.value = 1.2;
    if (this.beams.length) { const h = q.h / DEG, L = Math.hypot(x - q.x, z - q.z) || 1, u = clamp((((x - q.x) * Math.sin(h) - (z - q.z) * Math.cos(h)) / L + 0.15) / 0.6, 0, 1), k = 1 - (1 - (RULE.beam + (RULE.beamWet - RULE.beam) * clamp((ctx.shared.uWet?.value ?? 0) * 2, 0, 1)) * clamp(49 / (L * L), 0.012, 1)) * u * u * (3 - 2 * u); for (const l of this.beams) l.intensity *= k; } // seen from the front, and more so from far and low, their light on the road would blind the camera; the car sets them anew in every frame
    const N = this.nevia?.mesh; if (N?.visible) { // Nevia never stands in front of the car: gone when close to the lens or on the line to the car
      const ex = q.x - x, ez = q.z - z, L = Math.hypot(ex, ez) || 1, nx = N.position.x - x, nz = N.position.z - z, k = (nx * ex + nz * ez) / L, off = Math.abs(nx * ez - nz * ex) / L, close = Math.hypot(nx, nz) < 3, hide = close || (k > 0 && k < L + 1 && off < 2.4 + 1.6 * k / L); this.show = jump ? +!hide : close ? 0 : clamp((this.show ?? 1) + (hide ? -dt : dt) / 0.25, 0, 1);
      if (this.show < (this.nevia.solid?.uniforms.uS.value > 0.5 ? 0.5 : 0.05)) N.visible = false; else { N.material.uniforms.a.value *= this.show; if (this.show < 0.6) this.nevia.stop.visible = this.nevia.flame.visible = false; } }
    if (jump) { const E = ctx.mods.environment; E?.setTime?.(E.time); } // eye, shadow boxes and street reflections start again at the new place; the picture stays black until the last box is drawn
    if (this.t < this.P.T) { if (this.black > 0) { this.black--; this.dark = 1; } else this.dark = Math.max(0, this.dark - dt / 0.14); }
  }
  /** everything back as it was behind the result sheet: the body of the car never moved, so its state is simply published again */
  end() {
    if (!this.undo) return; for (const f of this.undo.reverse()) f(); this.undo = null; const M = this.ctx.mods, v = M.vehicle.state; this.nevia?.hide(); M.cameras.mode = this.before.mode; if (this.ctx.shared.uNearFade) this.ctx.shared.uNearFade.value = this.before.fade; v.headlights = this.before.headlights; v.wheels.forEach((w, i) => { w.y = this.rest[i]; }); M.vehicle.align?.(); M.car?.fx?.wipe?.(); M.cameras.snap?.(); const E = M.environment; E?.setTime?.(E.time); this.P = this.D = this.shots = this.S = null; this.done = true;
  }
}
