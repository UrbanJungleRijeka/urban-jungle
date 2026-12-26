// Rijeka around the car: harbour, bells, port, night hills. Positions come from the baked city data; one listener = the camera.
import './places.js';
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, rnd = (a, b) => a + (b - a) * Math.random();
const TOWER = [38, 34, 104], VID = [140, 40, -19], ASSUMPTION = [230, 30, 117], PORTS = [[950, 6, 600], [-900, 6, -180]], MOORING = [[-60, 190], [-230, 110], [60, 260], [250, 260], [330, 130], [-320, 300], [160, 400]], FERRY = [-280, 385], YARD = [900, 8, 590];
const between = (h, a, b) => clamp((h - a) / (b - a));
/** A loop at a place. Its source runs only while it is heard, so a silent place costs nothing. */
class Slot {
  constructor(sc, name, dest, at = null, ref = 6, roll = 1) { this.sc = sc; this.name = name; this.p = at && sc.panner(at[0], at[1], at[2], ref, roll); this.p?.connect(dest); this.out = sc.G(0, this.p ?? dest); this.k = sc.K(this.out.gain, 0, 0.6); this.s = null; this.idle = 0; this.x = 1e9; this.z = 0; }
  set(v, tau) {
    if (v > 0.002) { this.idle = 0; if (!this.s) { if (!this.sc.has(this.name)) return; const s = this.s = this.sc.ac.createBufferSource(); s.buffer = this.sc.buffer(this.name); s.loop = true; s.connect(this.out); s.start(0, Math.random() * s.buffer.duration); } } else { v = 0; if (this.s && ++this.idle > 9) { this.s.stop(); this.s.disconnect(); this.s = null; } }
    this.k.set(v, tau);
  }
}

export class Ambience {
  constructor(sc) {
    this.sc = sc; const { ctx } = sc, city = ctx.city, m = city?.meta, inside = (x, z) => !m || (x > m.x0 + 3 && x < m.x1 - 3 && z > m.z0 + 3 && z < m.z1 - 3), shore = [], river = [], hill = [], trees = [];
    for (const p of city?.sea ?? []) for (const r of [p.ring, ...(p.holes ?? [])]) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 18)); for (let k = 0; k < n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; if (inside(x, z)) shore.push(x, 0, z); } }
    for (const p of city?.river ?? []) { let x = 0, z = 0; for (const q of p.ring) { x += q[0] / p.ring.length; z += q[1] / p.ring.length; } if (Number.isFinite(x)) river.push(x, (p.y0 + p.y1) / 2, z); }
    for (const p of city?.points ?? []) if (p.type === 'tree') { trees.push(p.x, p.y + 5, p.z); if (p.y > 28) hill.push(p.x, p.y + 6, p.z); }
    const cafes = this.cafes = []; for (const p of city?.points ?? []) if (/^(cafe|bar|pub)$/.test(p.type)) { const q = cafes.find(k => Math.hypot(k.x - p.x, k.z - p.z) < 28); if (q) { q.x = (q.x * q.n + p.x) / (q.n + 1); q.z = (q.z * q.n + p.z) / (q.n + 1); q.n++; } else cafes.push({ x: p.x, y: p.y + 1.3, z: p.z, n: 1 }); }
    this.sets = { shore, river, trees, hill }; this.hit = { i: -1, d: 1e9 }; this.slot = {};
    for (const [k, name, ref, roll] of [['water', 'water', 5, 1.3], ['river', 'river', 6, 1.3], ['crick', 'crickets', 9, 1], ['port0', 'port', 90, 1.2], ['port1', 'port', 90, 1.2]]) {
      this.slot[k] = new Slot(sc, name, sc.ambIn, k === 'port0' ? PORTS[0] : k === 'port1' ? PORTS[1] : [0, 0, 0], ref, roll); }
    this.slot.yard = new Slot(sc, 'yard', sc.ambIn, YARD, 85, 1.1); this.slot.ferry = new Slot(sc, 'ferry', sc.ambIn, [FERRY[0], 5, FERRY[1]], 38, 1.2); this.talk = [0, 1].map(() => new Slot(sc, 'murmur', sc.ambIn, [0, 0, 0], 8, 1.25));
    this.slot.hall = new Slot(sc, 'hall', sc.amb); this.slot.roof = new Slot(sc, 'roofRain', sc.amb); this.slot.eaves = new Slot(sc, 'eaves', sc.amb, [0, 0, 0], 5, 1.2); this.edge = sc.gal ? Array.from({ length: 12 }, (_, i) => sc.gal.at(3.5 + i * 6.3, 4.5, 1.6)) : [];
    this.next = { cup: 1, rope: 3, box: 4, crane: 12, drip: 1, gull: 2, clink: 1, owl: 6, bird: 3, port: 9, ship: rnd(50, 140), rev: rnd(30, 70) }; this.owl = { n: 0, i: -1 }; this.bells = []; this.hour = null; this.scan = 0; this.dSea = 1e9; this.high = 0; this.dTree = 1e9;
  }
  /** one-shot, but not before its buffer exists */
  _say(name, dest, o) { if (this.sc.has(name)) this.sc.play(name, dest, o); }
  /** the two nearest groups of cafes talk; a voice keeps its place until it has faded out */
  _cafes(c, level) {
    let a = null, b = null, da = 95, db = 95; if (level > 0) for (const q of this.cafes) { const d = Math.hypot(q.x - c.x, q.z - c.z); if (d < da) { b = a; db = da; a = q; da = d; } else if (d < db) { b = q; db = d; } } const want = [a, b].filter(Boolean); this.cafe = a; this.dCafe = da;
    for (const s of this.talk) { const i = want.indexOf(s.at); if (i >= 0) { want.splice(i, 1); s.go = 1; } else s.go = 0; } for (const s of this.talk) { if (!s.go && want.length && (s.k.v === 0 || !s.s)) { const q = s.at = want.shift(), t = this.sc.ac.currentTime; s.go = 1; if (s.p.positionX) { s.p.positionX.setValueAtTime(q.x, t); s.p.positionY.setValueAtTime(q.y, t); s.p.positionZ.setValueAtTime(q.z, t); } else s.p.setPosition(q.x, q.y, q.z); } s.set(s.go ? level * Math.min(1.25, 0.8 + 0.15 * s.at.n) : 0, s.go ? 0.35 : 0.12); }
  }
  _near(name, x, z) { const a = this.sets[name], h = this.hit; h.i = -1; h.d = 1e18; for (let i = 0; i < a.length; i += 3) { const d = (a[i] - x) ** 2 + (a[i + 2] - z) ** 2; if (d < h.d) { h.d = d; h.i = i; } } h.d = Math.sqrt(h.d); return h; }
  _move(slot, name, h) { const s = this.slot[slot], a = this.sets[name], p = s.p, t = this.sc.ac.currentTime; if (h.i < 0) return; const x = a[h.i], y = a[h.i + 1], z = a[h.i + 2]; if (x === s.x && z === s.z) return; const jump = Math.hypot(x - s.x, z - s.z) > 80; s.x = x; s.z = z; if (!p.positionX) return p.setPosition(x, y, z); if (jump) { p.positionX.setTargetAtTime(x, t, 0.1); p.positionY.setTargetAtTime(y, t, 0.1); p.positionZ.setTargetAtTime(z, t, 0.1); } else { p.positionX.setTargetAtTime(x, t, 0.35); p.positionY.setTargetAtTime(y, t, 0.35); p.positionZ.setTargetAtTime(z, t, 0.35); } }
  update(dt, now) {
    const { sc, slot, next } = this, { ctx } = sc, c = ctx.camera.position, night = clamp(ctx.shared?.uNight?.value ?? 0), rain = clamp(ctx.shared?.uRain?.value ?? 0), wx = String(ctx.mods.environment?.weather ?? ''), w = ctx.mods.environment?.wind, windy = w ? clamp(Math.hypot(w.x, w.z) / 17) : /bura/i.test(wx) ? 1 : 0.15, dry = 1 - 0.85 * rain;
    this.scan -= dt; if (this.scan <= 0) { this.scan = 0.4;
      let h = this._near('shore', c.x, c.z); this.dSea = h.d; this._move('water', 'shore', h); slot.water.set(h.d < 260 ? 0.55 * (0.8 + 0.7 * windy) : 0);
      h = this._near('river', c.x, c.z); this._move('river', 'river', h); slot.river.set(h.d < 220 ? 0.4 : 0);
      h = this._near('trees', c.x, c.z); this.dTree = h.d; h = this._near('hill', c.x, c.z); this._move('crick', 'hill', h);
      const g = ctx.ground?.heightAt?.(c.x, c.z) ?? 0; this.high = clamp((g - 14) / 40); slot.crick.set(night > 0.4 ? 0.3 * night * dry * (1 - windy * 0.8) * clamp(1.25 - h.d / 260) : 0);
      const day = 1 - 0.6 * night; slot.port0.set(0.5 * day); slot.port1.set(0.34 * day);
      // cafes: a few guests by day, full from six in the evening, empty after one; rain and bura drive people inside
      const hr = +(ctx.mods.environment?.time ?? 12), late = hr < 5 ? hr + 24 : hr, guests = between(late, 6.5, 9) * (0.3 + 0.7 * between(late, 16, 18)) * (1 - between(late, 23.2, 25.4)) * (1 - 0.8 * rain) * (1 - 0.5 * windy); this.guests = guests; this._cafes(c, 0.5 * guests);
      this.dYard = Math.hypot(YARD[0] - c.x, YARD[2] - c.z); slot.yard.set(this.dYard < 800 ? 0.3 : 0); slot.ferry.set(Math.hypot(FERRY[0] - c.x, FERRY[1] - c.z) < 480 ? 0.3 : 0);
      const inside = Math.max(sc.tunnel, 0.8 * sc.hall), cab = sc.view === 'cockpit' ? 0.6 : 1; slot.hall.set(0.2 * inside * cab, 0.3); slot.roof.set(0.3 * rain * sc.hall * cab, 0.3);
      let e = null, ed = 45; for (const p of this.edge) { const d = Math.hypot(p[0] - c.x, p[2] - c.z); if (d < ed) { ed = d; e = p; } } if (e && rain > 0.02) { const p = slot.eaves.p, t = sc.ac.currentTime; if (p.positionX) { const far = slot.eaves.s ? 0.2 : 0.001; p.positionX.setTargetAtTime(e[0], t, far); p.positionY.setTargetAtTime(e[1], t, far); p.positionZ.setTargetAtTime(e[2], t, far); } else p.setPosition(...e); } slot.eaves.set(e ? 0.34 * rain * cab * (1 - 0.7 * sc.tunnel) : 0, 0.3); }
    const out = sc.ambIn;
    if ((next.gull -= dt) <= 0) { const a = clamp(1 - this.dSea / 420) * (1 - 0.93 * night) * dry; next.gull = a > 0.03 ? rnd(1.6, 7) / (0.25 + a) : 3; if (a > 0.03 && Math.random() < 0.35 + 0.65 * a) { const th = rnd(0, 6.283), r = rnd(14, 90), o = { gain: 0.26 * (0.5 + 0.5 * a), rate: rnd(0.88, 1.12), at: [c.x + Math.cos(th) * r, 14 + rnd(0, 22), c.z + Math.sin(th) * r], ref: 15 }; this._say('gull' + (Math.random() * 4 | 0), out, o); if (Math.random() < 0.3) this._say('gull' + (Math.random() * 4 | 0), out, { ...o, delay: rnd(0.4, 1.5), rate: rnd(0.85, 1.1), gain: o.gain * 0.6 }); } }
    if ((next.clink -= dt) <= 0) { next.clink = rnd(0.12, 0.8) / (0.35 + windy); let b = null, bd = 170; for (const m of MOORING) { const d = Math.hypot(m[0] - c.x, m[1] - c.z); if (d < bd) { bd = d; b = m; } } if (b) this._say('clink' + (Math.random() * 3 | 0), out, { gain: rnd(0.02, 0.09) * (0.7 + windy), rate: rnd(0.9, 1.12), at: [b[0] + rnd(-25, 25), 7, b[1] + rnd(-25, 25)], ref: 12 }); else next.clink = 1; }
    if ((next.cup -= dt) <= 0) { const q = this.cafe, g = this.guests ?? 0; next.cup = rnd(0.5, 2.6) / (0.3 + g); if (q && g > 0.05 && this.dCafe < 60) this._say(Math.random() < 0.55 ? 'cup' : Math.random() < 0.7 ? 'spoon' : 'chair', out, { gain: rnd(0.1, 0.3) * (0.5 + 0.5 * g), rate: rnd(0.88, 1.14), at: [q.x + rnd(-6, 6), q.y, q.z + rnd(-6, 6)], ref: 6, roll: 1.2 }); }
    if ((next.rope -= dt) <= 0) { next.rope = rnd(2, 7) / (0.6 + windy); let b = null, bd = 130; for (const m of MOORING) { const d = Math.hypot(m[0] - c.x, m[1] - c.z); if (d < bd) { bd = d; b = m; } } if (b) this._say(Math.random() < 0.6 ? 'rope' : 'fender', out, { gain: rnd(0.12, 0.3) * (0.8 + 0.5 * windy), rate: rnd(0.8, 1.15), at: [b[0] + rnd(-20, 20), 4, b[1] + rnd(-20, 20)], ref: 14 }); }
    if ((next.box -= dt) <= 0) { next.box = rnd(6, 19); if (this.dYard < 800) this._say('box', out, { gain: rnd(0.25, 0.55), rate: rnd(0.85, 1.15), at: [YARD[0] + rnd(-90, 120), 9, YARD[2] + rnd(-30, 60)], ref: 95, lp: 2600 }); }
    if ((next.crane -= dt) <= 0) { next.crane = rnd(24, 55); if (this.dYard < 700) this._say('crane', out, { gain: rnd(0.13, 0.22), rate: rnd(0.94, 1.06), at: [YARD[0] + rnd(-60, 100), 22, YARD[2] + 30], ref: 95, lp: 3000 }); }
    // drops fall from the slab while the city is wet; they go through the echo of the car, so the space answers
    if ((next.drip -= dt) <= 0) { const wet = clamp(ctx.shared?.uWet?.value ?? 0), i = Math.max(sc.hall, sc.tunnel); next.drip = i > 0.4 && wet > 0.15 ? rnd(0.12, 1.1) / (0.4 + wet) : 0.5; if (i > 0.4 && wet > 0.15) this._say('drip' + (Math.random() * 3 | 0), sc.hit, { gain: rnd(0.05, 0.16), rate: rnd(0.8, 1.3), at: [c.x + rnd(-9, 9), c.y - 1, c.z + rnd(-9, 9)], ref: 4 }); }
    if ((next.owl -= dt) <= 0) { // scops owl: one clear note every 2.8 s for a minute, then another bird elsewhere
      const o = this.owl, a = this.sets.hill; if (night < 0.6 || this.high < 0.05 || rain > 0.4 || !a.length) { next.owl = 5; o.n = 0; } else { if (o.n <= 0) { o.n = 14 + Math.random() * 12 | 0; o.i = -1; for (let k = 0; k < 40; k++) { const i = (Math.random() * a.length / 3 | 0) * 3, d = Math.hypot(a[i] - c.x, a[i + 2] - c.z); if (d > 35 && d < 260) { o.i = i; break; } } o.r = rnd(0.95, 1.06); } next.owl = --o.n > 0 ? rnd(2.72, 2.9) : rnd(9, 25); if (o.i >= 0) this._say('owl', out, { gain: 0.24, rate: o.r, at: [a[o.i], a[o.i + 1], a[o.i + 2]], ref: 30 }); } }
    if ((next.bird -= dt) <= 0) { const a = clamp(1 - this.dTree / 60) * (1 - night) * dry * (1 - 0.6 * windy); next.bird = rnd(1.5, 6) / (0.3 + a); if (a > 0.05) this._say('bird' + (Math.random() * 3 | 0), out, { gain: 0.075 * a, rate: rnd(0.9, 1.15), at: [c.x + rnd(-30, 30), c.y + rnd(3, 10), c.z + rnd(-30, 30)], ref: 12 }); }
    if ((next.port -= dt) <= 0) { next.port = rnd(7, 26) * (1 + night); const p = PORTS[Math.random() < 0.65 ? 0 : 1]; this._say('bang', out, { gain: rnd(0.25, 0.6), rate: rnd(0.8, 1.2), at: [p[0] + rnd(-90, 90), 8, p[2] + rnd(-60, 60)], ref: 110, lp: 900 }); }
    if ((next.rev -= dt) <= 0) { next.rev = rnd(60, 150); if (night < 0.7) this._say('reverse', out, { gain: 0.045, rate: rnd(0.94, 1.05), at: PORTS[0], ref: 110 }); }
    if ((next.ship -= dt) <= 0) { next.ship = rnd(240, 520); this._say('shiphorn', out, { gain: 0.3, rate: rnd(0.8, 1.1), at: [-500, 12, 620], ref: 220 }); }
    this._clock(dt);
  }
  /** Strikes the hour when the game clock passes it (not when the time is set by hand). */
  _clock(dt) {
    const env = this.sc.ctx.mods.environment, h = env?.time; if (Number.isFinite(h)) { const p = this.hour; this.hour = h; if (p !== null) { const d = ((h - p) % 24 + 24) % 24; if (d > 0 && d < 0.1 && Math.floor(h) !== Math.floor(p)) this.strike(Math.floor(h)); } }
    for (let i = this.bells.length - 1; i >= 0; i--) { const b = this.bells[i]; if ((b.t -= dt) <= 0) { this._say(b.n, this.sc.ambIn, { gain: b.g, rate: b.r ?? 1, at: b.at, ref: 55, roll: 1.05 }); this.bells.splice(i, 1); } }
  }
  strike(h) { const n = (h + 11) % 12 + 1, q = h < 6 || h > 22 ? 0.55 : 1; this.bells.length = 0; for (let i = 0; i < n; i++) { this.bells.push({ t: i * 1.9, n: 'bellTower', g: 0.75 * q, at: TOWER }, { t: 5.5 + i * 2.3, n: 'bellVid', g: 0.6 * q, at: VID }); }
    if (h === 12) for (let i = 0; i < 26; i++) this.bells.push({ t: 27 + i * 1.12 + 0.05 * (i % 3), n: 'bellAssumption', g: 0.45 * Math.min(1, (26 - i) / 6), at: ASSUMPTION }, { t: 27.5 + i * 1.31, n: 'bellVid', g: 0.35 * Math.min(1, (26 - i) / 6), r: 1.12, at: VID }); }
}
