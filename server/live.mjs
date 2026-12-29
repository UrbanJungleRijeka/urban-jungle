// Who drives now, and where: the live connection of docs/ONLINE.md. Lives in memory only; nothing of it is stored or logged.
// WebSocket without a package: only what a browser sends us is understood (short, whole, masked messages), anything else ends the connection.
import { createHash } from 'node:crypto';
import { LIVE, POSE, OUT, CARS, ALL, POSE_BYTES, ONE, CAR, DOT, readPose, fits } from './live_wire.js';
import { Crowd } from './crowd.mjs';

export const RULES = {
  most: 200, visitor: 40, /* open connections at once: all, one address. A school may share one. 200 take a third of a core on the server, 300 would take all that the unit allows */
  near: 20, sight: 1500, close: 300, /* cars a player is sent, how far away they may be, and up to where they come at the full rate */
  tick: 100, slow: 5, /* ms between two rounds; far cars only every fifth */ count: 5000, dots: 2000,
  size: 512, /* bytes of one message */ rate: 25, burst: 60, /* messages per second */
  silent: 45000, /* ms without a word: gone (a phone in a pocket, a cut line) */ hello: 5000, back: 48 * 1024, stuck: 512 * 1024, /* bytes that wait for a slow line: skip a round, give up */
};
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11', COLOUR = /^#[0-9a-f]{6}$/i;
const frame = (op, b) => { const n = b.length, h = Buffer.alloc(n < 126 ? 2 : 4); h[0] = 0x80 | op; if (n < 126) h[1] = n; else { h[1] = 126; h.writeUInt16BE(n, 2); } return Buffer.concat([h, b]); };

export class Live {
  /** store.auth(...) knows nicknames; limits hashes addresses */
  constructor({ store, limits, rules = {}, now = Date.now, log = console.error }) {
    Object.assign(this, { store, limits, now, log, R: { ...RULES, ...rules } }); this.all = new Map(); this.by = new Map(); this.next = 1; this.round = 0; this.told = ''; this.bytes = 0;
    this.crowd = new Crowd({ say: (c, j) => this.say(c, j), all: () => [...this.all.values()].filter(c => c.ready), now, rules: rules.crowd });
    this.timer = setInterval(() => { try { this.tick(); } catch (e) { log('[live]', e?.code ?? e?.name, String(e?.stack ?? '').split('\n')[1]?.trim() ?? ''); } }, this.R.tick); this.timer.unref?.();
  }
  /** for the menu and the home page: players = who drives now in any mode, city = those of them in free roam, where they meet */
  count() { let players = 0, city = 0; for (const c of this.all.values()) if (c.ready) { players++; if (c.pose) city++; } return { players, city }; }
  /** the same with the next crowd race, for the game's menu */
  view() { return { ...this.count(), crowd: this.crowd.view() }; }

  // ---------------------------------------------------------------- opening
  /** the upgrade event of the http server */
  open(req, sock) {
    const no = code => { sock.end(`HTTP/1.1 ${code}\r\nconnection: close\r\ncache-control: no-store\r\ncontent-length: 0\r\n\r\n`); setTimeout(() => sock.destroy(), 500).unref(); }; sock.on('error', () => sock.destroy());
    const path = (req.url ?? '').split('?')[0].replace(/^\/(urban-jungle\/)?(api\/)?/, ''), key = req.headers['sec-websocket-key']; if (path !== 'live' || req.method !== 'GET' || !/^websocket$/i.test(req.headers.upgrade ?? '') || req.headers['sec-websocket-version'] !== '13' || !/^[A-Za-z0-9+/]{22}==$/.test(key ?? '')) return no('400 Bad Request');
    let from = null; try { from = new URL(req.headers.origin).host; } catch { /* no browser */ } if (!from || from !== req.headers.host) return no('403 Forbidden'); // a page of another site must not bring its visitors here
    const v = this.limits.visitor(req.headers['x-real-ip']); if (!this.limits.take('any', v) || !this.limits.take('live', v) || (this.by.get(v.v) ?? 0) >= this.R.visitor || this.all.size >= this.R.most) return no('503 Service Unavailable');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-accept: ${createHash('sha1').update(key + GUID).digest('base64')}\r\n\r\n`); sock.setTimeout(0); sock.setNoDelay(true);
    let id = this.next; while (this.all.has(id)) id = id % 65535 + 1; this.next = id % 65535 + 1;
    const c = { id, v: v.v, sock, buf: Buffer.alloc(0), ready: false, nick: null, colour: '#c23a22', pose: null, seq: 0, seen: new Map(), born: this.now(), heard: this.now(), left: this.R.burst, filled: this.now() }; this.all.set(id, c); this.by.set(v.v, (this.by.get(v.v) ?? 0) + 1);
    sock.on('data', b => this._data(c, b)); sock.on('close', () => this._gone(c)); sock.on('end', () => this.drop(c));
  }
  _gone(c) { if (!this.all.delete(c.id)) return; this.crowd.gone(c); const n = this.by.get(c.v) - 1; n > 0 ? this.by.set(c.v, n) : this.by.delete(c.v); for (const o of this.all.values()) if (o.seen.delete(c.id)) this.say(o, { bye: c.id }); }
  /** code: 1000 fine, 1002 not our language, 1008 too much, 1001 the service ends, 4000 the game is older than the service */
  drop(c, code = 1000) { if (c.ended) return; c.ended = true; const b = Buffer.alloc(2); b.writeUInt16BE(code); if (c.sock.writable) c.sock.end(frame(8, b)); this._gone(c); setTimeout(() => c.sock.destroy(), 500).unref(); }

  // ---------------------------------------------------------------- reading
  _data(c, b) {
    if (c.ended) return; c.buf = c.buf.length ? Buffer.concat([c.buf, b]) : b;
    for (;;) {
      const q = c.buf; if (c.ended || q.length < 2) return; const op = q[0] & 15, n7 = q[1] & 127, at = n7 === 126 ? 4 : 2; if (q[0] & 0x70 || !(q[0] & 0x80) || !(q[1] & 0x80) || n7 === 127 || op === 0) return this.drop(c, 1002); if (q.length < at) return;
      const n = n7 === 126 ? q.readUInt16BE(2) : n7; if (n > this.R.size || (op > 7 && n > 125)) return this.drop(c, 1008); const end = at + 4 + n; if (q.length < end) return;
      const m = Buffer.allocUnsafe(n); for (let i = 0; i < n; i++) m[i] = q[at + 4 + i] ^ q[at + (i & 3)]; c.buf = q.subarray(end);
      const t = this.now(); c.left = Math.min(this.R.burst, c.left + (t - c.filled) / 1000 * this.R.rate); c.filled = t; if (--c.left < 0) return this.drop(c, 1008); c.heard = t;
      if (op === 8) return this.drop(c); if (op === 9) { this._send(c, frame(10, m)); continue; } if (op === 10) continue; if (op === 1) this._text(c, m); else if (op === 2) this._pose(c, m); else return this.drop(c, 1002);
    }
  }
  /** the first word: {live, who: 'id.key' | null, colour}; later {colour} or {who} after a new nickname, or {crowd: ...} (crowd.mjs) */
  _text(c, m) {
    let j; try { j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(m)); } catch { return this.drop(c, 1002); } if (!j || typeof j !== 'object' || Array.isArray(j)) return this.drop(c, 1002);
    if (!c.ready) { if (j.live !== LIVE) return this.drop(c, 4000); c.ready = true; }
    if ('crowd' in j && c.met) return this.crowd.word(c, j);
    if (typeof j.colour === 'string' && COLOUR.test(j.colour)) c.colour = j.colour.toLowerCase();
    if ('who' in j) { const p = typeof j.who === 'string' && j.who.length < 200 && !this.limits.spent('denied', c) ? this.store.auth(`Bearer ${j.who}`) : null; if (!p && j.who) this.limits.take('denied', { v: c.v, w: null }); c.nick = p?.nick ?? null; }
    if (!c.met) { c.met = true; this.say(c, { hi: c.id, ...this.count() }); this.crowd.hello(c); } else for (const o of this.all.values()) if (o.seen.has(c.id)) this.say(o, this._card(c));
  }
  _card(c) { return { id: c.id, nick: c.nick, colour: c.colour }; }
  _pose(c, m) {
    if (!c.ready) return this.drop(c, 1002); if (m.length === 1 && m[0] === OUT) { this._leave(c); return; } if (m.length !== ONE || m[0] !== POSE) return this.drop(c, 1002);
    const p = readPose(new DataView(m.buffer, m.byteOffset, m.length), 1); if (!fits(p)) return this.drop(c, 1002); c.pose = p; c.raw = m.subarray(1); c.seq++; if (c.racer) this.crowd.pose(c, p);
  }
  /** no longer in the city: in a race, in the menu, or the page is hidden */
  _leave(c) { if (!c.pose) return; c.pose = c.raw = null; c.seen.clear(); for (const o of this.all.values()) if (o.seen.delete(c.id)) this.say(o, { bye: c.id }); }

  // ---------------------------------------------------------------- telling
  _send(c, b) { if (c.ended || !c.sock.writable) return; if (c.sock.writableLength > this.R.stuck) return this.drop(c, 1008); this.bytes += b.length; c.sock.write(b); }
  say(c, j) { this._send(c, frame(1, Buffer.from(JSON.stringify(j)))); }
  tick() {
    this.crowd.tick(); const t = this.now(), R = this.R, k = this.round++, L = []; for (const c of [...this.all.values()]) { if (t - c.heard > R.silent || (!c.ready && t - c.born > R.hello)) this.drop(c); else if (c.pose) L.push(c); }
    for (const c of L) {
      const near = []; for (const o of L) { if (o === c) continue; const d = (o.pose.x - c.pose.x) ** 2 + (o.pose.z - c.pose.z) ** 2, w = c.seen.has(o.id) ? 1.2 : 1; /* no coming and going at the rim */ if (d < (R.sight * w) ** 2) near.push([d / (w * w), o, d]); }
      if (near.length > R.near) { near.sort((a, b) => a[0] - b[0]); near.length = R.near; }
      const ids = new Set(near.map(n => n[1].id)); for (const id of [...c.seen.keys()]) if (!ids.has(id)) { c.seen.delete(id); this.say(c, { bye: id }); } if (c.sock.writableLength > R.back) continue; // a slow line: rather fewer pictures than old ones
      const out = []; for (const [, o, d] of near) { const had = c.seen.get(o.id); if (had === undefined) this.say(c, this._card(o)); if (had === o.seq || (had !== undefined && d > R.close ** 2 && (k + o.id) % R.slow)) continue; c.seen.set(o.id, o.seq); out.push(o); }
      if (out.length) { const b = Buffer.alloc(1 + out.length * CAR); b[0] = CARS; out.forEach((o, i) => { b.writeUInt16LE(o.id, 1 + i * CAR); o.raw.copy(b, 3 + i * CAR, 0, POSE_BYTES); }); this._send(c, frame(2, b)); }
    }
    if (k % Math.round(R.dots / R.tick) === 0 && L.length > 1) { // where everybody is, for the map: whole metres
      const b = Buffer.alloc(1 + L.length * DOT); b[0] = ALL; L.forEach((o, i) => { b.writeUInt16LE(o.id, 1 + i * DOT); b.writeInt16LE(Math.round(o.pose.x), 3 + i * DOT); b.writeInt16LE(Math.round(o.pose.z), 5 + i * DOT); }); const f = frame(2, b); for (const c of L) if (c.sock.writableLength <= R.back) this._send(c, f);
    }
    if (k % Math.round(R.count / R.tick) === 0) { const n = this.count(), s = `${n.players} ${n.city}`; if (s !== this.told) { this.told = s; for (const c of this.all.values()) if (c.ready) this.say(c, n); } }
  }
  close() { clearInterval(this.timer); for (const c of [...this.all.values()]) this.drop(c, 1001); }
}
