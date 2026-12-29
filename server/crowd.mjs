// The crowd race (docs/ONLINE.md, "Crowd race"): on every full and half hour all who wait race from the Riva to Preluk. Part of the live connection (live.mjs), in memory only.
// The clock, the places and the times are made here. A game only says where its car is; how far that is along the way is worked out here too.
// A game sends {crowd: 'join' | 'leave' | 'back', key (back only)}. It hears {crowd: {...}} with one of
//   in, n, on            ms to the next start, how many wait, how many race   (wait: whether oneself waits)
//   grid, key, in, n     the own grid place, the word to come back with, ms to the start
//   go, of               start            p, of, s, ends?   place, metres, ms until it closes, once a second
//   list, p, of, me, ms, ends   the results (ends 0 = final)        back, s, ms, in, of   in again        over   not in the race (any more)
import { randomBytes } from 'node:crypto';
import { STEP, FINISH, LINE, GRID } from './crowd_route.js';

export const CROWD = {
  every: 1800e3, /* ms: a race at every multiple of it */ grid: 20e3, /* this long before the start everybody is put on the grid */ late: 5e3, /* until this long before the start one can still come in */
  most: 720e3, after: 180e3, /* over so long after the start, or so long after the first one is there */ lost: 60e3, /* nothing heard from a car: out */
  tell: 1000, /* ms between two words about the places */ off: 30, /* m beside the way: does not count */ ahead: 150, /* m that may be skipped at once: a cut corner, not a shorter way */ speed: 85, /* m/s nobody can beat */ rows: 60, /* of the results */
};
const N = LINE.length / 3;
/** the place on the way nearest to x, z between a and b metres -> {s, d} */
export function along(x, y, z, a, b) {
  let s = -1, m = Infinity; for (let i = Math.max(0, Math.floor(a / STEP)), e = Math.min(N - 2, Math.floor(b / STEP)); i <= e; i++) {
    const o = i * 3, ax = LINE[o], az = LINE[o + 2], vx = LINE[o + 3] - ax, vz = LINE[o + 5] - az, l = vx * vx + vz * vz, t = l ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l)) : 0, d = Math.hypot(ax + vx * t - x, az + vz * t - z);
    if (d < m && Math.abs(LINE[o + 1] - y) < 14) { m = d; s = (i + t) * STEP; }
  } return { s, d: m };
}

export class Crowd {
  /** say(c, json) sends to one connection; all() -> everybody who is ready */
  constructor({ say, all, now = Date.now, rules = {} }) { Object.assign(this, { all, now, R: { ...CROWD, ...rules } }); this.say = (c, crowd) => { if (c && !c.ended) say(c, { crowd }); }; this.wait = new Map(); this.run = null; this.at = this._next(now()); this.told = ''; this.toldAt = 0; }
  _next(t) { return (Math.floor(t / this.R.every) + 1) * this.R.every; }
  /** the start one can still come to */
  _open() { return this.run && this.now() < this.run.at - this.R.late ? this.run.at : this.at; }
  /** for the menu and for everybody in the city: ms until the next start, how many wait, how many race now */
  view() { const t = this.now(), r = this.run, open = this._open(); return { in: Math.max(0, open - t), n: r && open === r.at ? r.list.size : this.wait.size, on: r && t >= r.at ? this._driving() : 0 }; }
  _driving() { let n = 0; for (const o of this.run.list.values()) if (o.ms === null && !o.out) n++; return n; }

  // ---------------------------------------------------------------- what a game says
  hello(c) { this.say(c, this.view()); }
  /** {crowd: 'join' | 'leave' | 'back', key} */
  word(c, j) {
    const w = j.crowd, mine = c.racer; if (w === 'leave') { this.wait.delete(c.id); if (mine) this._out(mine); c.racer = null; return this.say(c, { wait: false, ...this.view() }); }
    if (w === 'back') { const o = this.run && typeof j.key === 'string' ? this.run.list.get(j.key) : null; if (!o || o.out) return this.say(c, { over: true, ...this.view() }); if (o.c && o.c !== c) o.c.racer = null; o.c = c; c.racer = o; /* o.heard stays: how long he was silent decides how far he may have come */ this.run.news = true; return this.say(c, { back: true, s: Math.round(o.s), ms: o.ms, in: this.run.at - this.now(), of: this.run.list.size }); }
    if (w !== 'join' || (mine && this.run && !mine.out && mine.ms === null)) return; if (mine) c.racer = null; // done with the last one
    if (this.run && this.now() < this.run.at - this.R.late) return this._enter(c); this.wait.set(c.id, c); this.say(c, { wait: true, ...this.view() });
  }
  _enter(c) {
    const r = this.run, k = r.slots++, g = k % GRID.length, o = { key: randomBytes(9).toString('base64url'), c, id: c.id, nick: c.nick, colour: c.colour, s: GRID[g][4], line: 0, room: this.R.ahead, v: 0, heard: this.now(), was: 0, ms: null, out: false };
    r.list.set(o.key, o); c.racer = o; r.news = true; this.say(c, { grid: g, key: o.key, in: r.at - this.now(), n: r.list.size });
  }
  _out(o) { if (o.ms === null && !o.out) { o.out = true; if (this.run) this.run.news = true; } o.c = null; }
  gone(c) { this.wait.delete(c.id); const o = c.racer; if (o) { if (this.run && this.now() < this.run.at) this._drop(o); else if (o.c === c) o.c = null; /* he may come back with his key */ c.racer = null; } }
  _drop(o) { this.run.list.delete(o.key); this.run.news = true; }
  /** a car moved */
  pose(c, p) {
    const o = c.racer, r = this.run, t = this.now(); if (!o || !r || o.out || o.c !== c) return; const dt = Math.min(this.R.lost, t - o.heard) / 1000; o.heard = t; if (t < r.at || o.ms !== null) return;
    // the way ahead that is open to him: never faster than a car can go, and after a silence as far as he may have come in that time
    o.room = Math.min(o.room + dt * this.R.speed, Math.max(this.R.ahead, dt * this.R.speed)); const q = along(p.x, p.y, p.z, o.line - 120, o.line + o.room); if (q.s < 0 || q.d > this.R.off || (q.s === 0 && o.line === 0)) return;
    if (q.s > o.line) o.room -= q.s - o.line; o.line = q.s; const s = Math.max(o.s, q.s); if (s > o.s) { const k = Math.max(0.05, (t - (o.was || r.at)) / 1000); o.v = (s - o.s) / k; o.s = s; } o.was = t;
    if (o.s >= FINISH) { o.ms = Math.max(1, Math.round(t - r.at - Math.min(0.2, o.v > 1 ? (o.s - FINISH) / o.v : 0) * 1000)); if (r.first === null) { r.first = o.ms; r.ends = Math.min(r.ends, t + this.R.after); } r.news = true; }
  }

  // ---------------------------------------------------------------- what everybody is told
  /** the order: who is there by time, then who drives by the way behind him, last who gave up */
  order() { return [...this.run.list.values()].sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity) || a.out - b.out || b.s - a.s || 0); }
  _list(end) {
    const r = this.run, L = this.order(), rows = L.slice(0, this.R.rows).map(o => ({ i: o.id, nick: o.c ? o.nick = o.c.nick : o.nick, c: o.colour, ms: o.ms, s: o.ms === null ? Math.max(0, Math.round(o.s)) : undefined, out: o.out || (end && o.ms === null) || undefined })), ends = end ? 0 : Math.max(0, r.ends - this.now());
    L.forEach((o, i) => { if (o.c && (end || o.ms !== null)) this.say(o.c, { list: rows, p: i + 1, of: L.length, me: o.id, ms: o.ms, ends }); });
  }
  _close() { this._list(true); for (const o of this.run.list.values()) if (o.c) o.c.racer = null; this.run = null; }
  /** ten times a second */
  tick() {
    const t = this.now(), R = this.R;
    if (t >= this.at - R.grid) { if (this.run) this._close(); this.run = { at: this.at, ends: this.at + R.most, first: null, list: new Map(), slots: 0, news: false, listAt: 0, placeAt: 0, go: false }; const W = [...this.wait.values()]; this.wait.clear(); for (const c of W) this._enter(c); this.at = this._next(Math.max(t, this.at)); }
    const r = this.run; if (r) {
      if (t < r.at) { if (!r.list.size && t >= r.at - R.late) this.run = null; }
      else {
        if (!r.go) { r.go = true; for (const o of r.list.values()) { o.heard = Math.max(o.heard, r.at); this.say(o.c, { go: true, of: r.list.size }); } }
        for (const o of r.list.values()) if (o.ms === null && !o.out && t - o.heard > R.lost) { if (o.c) { this.say(o.c, { over: true, ...this.view() }); o.c.racer = null; } this._out(o); }
        if (!r.list.size || !this._driving() || t >= r.ends) this._close();
        else { if (t - r.placeAt >= R.tell) { r.placeAt = t; const L = this.order(); L.forEach((o, i) => { if (o.ms === null && !o.out) this.say(o.c, { p: i + 1, of: L.length, s: Math.max(0, Math.round(o.s)), ends: r.first === null ? undefined : Math.max(0, r.ends - t) }); }); } if (t - r.listAt >= (r.news ? R.tell : 5 * R.tell)) { r.listAt = t; r.news = false; if (r.first !== null) this._list(false); } }
      }
    }
    if (t - this.toldAt >= R.tell) { const v = this.view(), k = `${this._open()} ${v.n} ${v.on}`; if (k !== this.told) { this.told = k; this.toldAt = t; for (const c of this.all()) this.say(c, { ...v, wait: this.wait.has(c.id) }); } }
  }
}
