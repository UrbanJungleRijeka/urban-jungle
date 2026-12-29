// The live connection of the game (docs/ONLINE.md, "Live"): who drives now, and where the others are. No DOM, no three.js; the same file runs in node for the tests.
// Nothing here throws, and without the service the game goes on alone: it is asked again later, more and more rarely.
// Nicknames were typed by strangers: show them with textContent only.
import { LIVE, RATE, BEAT, POSE, OUT, CARS, ALL, F, ONE, CAR, DOT, writePose, readPose } from './live_wire.js';
export { F };
const KEEP = 12, RETRY = [2, 5, 10, 20, 40, 60], turn = (a, b) => { const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; return d < 0 ? -1 : 1; };

/** one of the others: his last places, and where he is drawn now */
export class Track {
  constructor(id) { this.id = id; this.nick = null; this.colour = '#c23a22'; this.p = []; this.late = Infinity; this.gap = 100; this.wrap = 0; this.last = null; this.v = [0, 0, 0]; }
  /** a pose arrived at `now` (ms). His clock runs over every 65 s and is not ours: what counts is the pose that was least late */
  push(s, now) {
    if (this.last !== null) { const d = (s.t - this.last + 65536) % 65536; if (d > 60000) return; /* older than what is there */ this.wrap += d; } else this.wrap = s.t; this.last = s.t;
    const n = this.p.at(-1); let T = this.wrap; if (n && now - n.at > 20000) { this.p.length = 0; this.late = Infinity; } const e = { t: T, at: now, x: s.x, y: s.y, z: s.z, q: [...s.q], f: s.f }, late = now - T;
    this.late = late < this.late ? late : this.late + Math.min(5, (late - this.late) * 0.02); // both clocks drift a little
    const o = this.p.at(-1); if (o) { const dt = T - o.t; if (dt <= 0) return; if (dt < 1500) this.gap += (dt - this.gap) * 0.2; const d = Math.hypot(e.x - o.x, e.y - o.y, e.z - o.z); if (d > 8 + dt * 0.12) this.p.length = 0; /* put somewhere else on the map */ else if (turn(o.q, e.q) < 0) e.q = e.q.map(v => -v); }
    this.p.push(e); if (this.p.length > KEEP) this.p.shift();
  }
  /** how far behind he is drawn, ms: two places have to be there to go from one to the other */
  get delay() { return Math.min(1100, 60 + this.gap * 1.5); }
  /** his clock at `now`, as he is drawn. It never jumps when the line gets better or worse: it runs up to a tenth faster or slower until it is right */
  clock(now) { const w = this.late + this.delay, dt = now - (this.asked ?? now); this.asked = now; this.sh = this.sh === undefined || Math.abs(w - this.sh) > 1500 ? w : this.sh + Math.max(-0.1 * dt, Math.min(0.1 * dt, w - this.sh)); return now - this.sh; }
  /** where he is now -> {x, y, z, q, f, vx, vy, vz} in the object o, or null */
  at(now, o = {}) {
    const P = this.p, n = P.length; if (!n) return null; const T = this.clock(now); let i = n - 1; while (i > 0 && P[i].t > T) i--; const a = P[i], b = P[i + 1]; o.q ??= [0, 0, 0, 1];
    const V = k => { const u = P[Math.max(0, k - 1)], w = P[Math.min(n - 1, k + 1)], d = w.t - u.t; return d > 0 && d < 3000 ? [(w.x - u.x) / d, (w.y - u.y) / d, (w.z - u.z) / d] : [0, 0, 0]; };
    if (!b || T <= a.t) { // newer than all we know: a little further on the way, then he waits
      const s = b ? 0 : Math.max(0, Math.min(250, T - a.t)), v = a.f & F.still || !s ? [0, 0, 0] : V(i), k = s - s * s / 500; o.x = a.x + v[0] * k; o.y = a.y + v[1] * k; o.z = a.z + v[2] * k; for (let j = 0; j < 4; j++) o.q[j] = a.q[j]; const go = !b && T - a.t < 250 && !(a.f & F.still) ? 1000 * (1 - s / 250) : 0, w = go ? V(i) : v; o.vx = w[0] * go; o.vy = w[1] * go; o.vz = w[2] * go; o.f = a.f; return o;
    }
    const d = b.t - a.t, u = (T - a.t) / d, m = V(i), k = V(i + 1), h1 = u * u * (3 - 2 * u), h2 = u * (1 - u) * (1 - u) * d, h3 = -u * u * (1 - u) * d, long = d > 1500; // after a rest of many seconds: straight on
    for (const [c, j] of [['x', 0], ['y', 1], ['z', 2]]) o[c] = long ? a[c] + (b[c] - a[c]) * u : a[c] + (b[c] - a[c]) * h1 + m[j] * h2 + k[j] * h3; let l = 0; for (let j = 0; j < 4; j++) { o.q[j] = a.q[j] + (b.q[j] - a.q[j]) * u; l += o.q[j] ** 2; } l = Math.sqrt(l) || 1; for (let j = 0; j < 4; j++) o.q[j] /= l;
    o.vx = (b.x - a.x) / d * 1000; o.vy = (b.y - a.y) / d * 1000; o.vz = (b.z - a.z) / d * 1000; o.f = u < 0.5 ? a.f : b.f; return o;
  }
}

/** ask() -> promise of true when the service is there: asked before every try, so a missing service is no error in the page. url: where the service listens. who() -> 'id.key' | null, colour() -> '#rrggbb'. on: {count(n), cars()} */
export class Link {
  constructor({ url, who = () => null, colour = () => '#c23a22', now = () => performance.now(), Socket = globalThis.WebSocket, ask = null, on = {} }) { Object.assign(this, { url, who, colour, now, Socket, ask, on }); this.cars = new Map(); this.dots = []; this.players = this.city = null; this.id = null; this.tries = 0; this.next = 0; this.sent = 0; this.inside = false; this.last = null; this.told = ''; this.off = false; this.buf = new DataView(new ArrayBuffer(ONE)); }
  get open() { return !!this.met; }
  _card() { return JSON.stringify({ who: this.who(), colour: this.colour() }); }
  connect() {
    if (this.s || this.off || !this.Socket || this.asking || this.now() < this.next) return; if (this.ask && !this.there) { this.asking = true; const done = y => { this.asking = false; if (y) this.there = true; else this._lost(); }; this.ask().then(y => done(y === true), () => done(false)); return; } this.there = false; let s; try { s = this.s = new this.Socket(this.url); } catch { return this._lost(); } s.binaryType = 'arraybuffer'; this.since = this.now();
    s.onopen = () => { if (this.s !== s) return; this.told = this._card(); s.send(JSON.stringify({ live: LIVE, ...JSON.parse(this.told) })); this.sent = this.now(); }; s.onclose = e => { if (this.s !== s) return; if (e.code === 4000) this.off = true; /* this page is older than the service: alone until it is loaded again */ this._lost(); }; s.onerror = () => {}; s.onmessage = e => { if (this.s === s) try { this._read(e.data); } catch { /* not for us */ } };
  }
  _lost() { const was = this.met; this.s = null; this.met = this.inside = false; this.last = null; this.cars.clear(); this.dots = []; this.next = this.now() + RETRY[Math.min(this.tries++, RETRY.length - 1)] * 1000 * (0.8 + Math.random() * 0.4); if (was) { this.players = this.city = null; this.on.count?.(null); this.crowd = null; this.on.lost?.(); } this.on.cars?.(); }
  close() { const s = this.s; if (!s) return; this.s = null; this.tries = 0; this._lost(); this.tries = 0; this.next = 0; try { s.close(); } catch { /* gone */ } }
  _read(d) {
    if (typeof d === 'string') {
      const j = JSON.parse(d); if (j.crowd && typeof j.crowd === 'object') { if (typeof j.crowd.in === 'number') this.crowd = j.crowd; this.on.crowd?.(j.crowd); return; } if (j.hi) { this.met = true; this.id = j.hi; this.tries = 0; } if (Number.isInteger(j.players)) { this.players = j.players; this.city = j.city; this.on.count?.({ players: j.players, city: j.city }); }
      if (j.bye) { this.cars.delete(j.bye); this.on.cars?.(); } if (j.id && j.id !== this.id) { let c = this.cars.get(j.id); if (!c) this.cars.set(j.id, c = new Track(j.id)); c.nick = typeof j.nick === 'string' ? j.nick.slice(0, 16) : null; if (/^#[0-9a-f]{6}$/i.test(j.colour)) c.colour = j.colour; this.on.cars?.(); } return;
    }
    const v = new DataView(d), kind = v.getUint8(0); if (kind === CARS) { const now = this.now(); for (let o = 1; o + CAR <= v.byteLength; o += CAR) this.cars.get(v.getUint16(o, true))?.push(readPose(v, o + 2), now); }
    else if (kind === ALL) { const L = []; for (let o = 1; o + DOT <= v.byteLength; o += DOT) { const id = v.getUint16(o, true); if (id !== this.id) L.push({ id, x: v.getInt16(o + 2, true), z: v.getInt16(o + 4, true) }); } this.dots = L; }
  }
  /** a word of the crowd race (crowd.js) */
  tell(o) { if (this.met && this.s?.readyState === 1) this.s.send(JSON.stringify(o)); }
  /** every frame. p = {x, y, z, q: [x, y, z, w], f} in the city, or null: playing, but not there (a race, a menu) */
  step(p) {
    if (!this.s) return this.connect(); const s = this.s, now = this.now(); if (!this.met) { if (now - this.since > 10000) { this.s = null; try { s.close(); } catch { /* gone */ } this._lost(); } return; } if (s.readyState !== 1) return;
    if (now - (this.cardAt ?? 0) > 1000) { this.cardAt = now; const c = this._card(); if (c !== this.told) { this.told = c; s.send(c); } }
    if (!p) { if (this.inside || now - this.sent > BEAT * 1000) { s.send(new Uint8Array([OUT])); this.sent = now; if (this.inside) { this.inside = false; this.last = null; this.cars.clear(); this.dots = []; this.on.cars?.(); } } return; }
    if (now - this.sent < 1000 / RATE - 4) return; const o = this.last, moved = !o || Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z) > 0.015 || Math.abs(p.q[0] * o.q[0] + p.q[1] * o.q[1] + p.q[2] * o.q[2] + p.q[3] * o.q[3]) < 0.999998 || p.f !== (o.f & ~F.still);
    if (!moved && (o.f & F.still) && now - this.sent < BEAT * 1000) return; if (s.bufferedAmount > 4096) return; // a line that is stuck
    const q = { t: Math.round(now) & 65535, f: moved ? p.f : p.f | F.still, x: p.x, y: p.y, z: p.z, q: [...p.q] }; this.buf.setUint8(0, POSE); writePose(this.buf, 1, q); s.send(this.buf.buffer); this.last = q; this.sent = now; this.inside = true; // the last word before a rest says so, or the others would drive him on
  }
}
