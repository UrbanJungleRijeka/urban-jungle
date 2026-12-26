// Whom to race (docs/ONLINE.md): Nevia, the own best, the first of the lists of 24 hours, week and all time, one chosen row of a list or the run of a link ('pick'), or nobody. Plus sending the own run to the lists. Everything works without the server: then Nevia drives.
import { Track, REV, valid, loadOwn } from './ghost2.js';
import { pack, unpack } from './ghost_pack.js';
import { goal } from './save.js';
export const KEYS = ['nevia', 'me', 'day', 'week', 'all', 'none'] /* what a player can choose for good; 'pick' is kept only while the page is open */, WINS = ['day', 'week', 'all'];
const AGAIN = 60000;             // ms until an answer of the lists is asked for again

export class Rivals {
  /** net = the module online.js, or null */
  constructor(arcade, net) { this.a = arcade; this.net = net; this.got = new Map(); this.pick = null; /* {id, o}: the chosen row of a list */ this.turn = 0; this.wait = null; /* circuit of the row that is being loaded */ try { net?.on?.('sent', e => this._old(e.track)); } catch { /* without news the lists are asked again after a minute */ } }
  /** the lists of this circuit have changed: ask again at the next look */
  _old(id) { for (const w of WINS) this._slot(id, w).t = -1e9; }
  _slot(id, win) { const k = `${id}/${win}`; let o = this.got.get(k); if (!o) this.got.set(k, o = { state: 'loading', nick: null, value: null, id: 0, run: null, t: -1e9, busy: false }); return o; }
  /** asks the three lists of a circuit, at most once a minute; never waits, never throws. 'rival' {id} when an answer changed something */
  ask(id) {
    if (!this.net) return; const def = this.a.C?.byId(id); if (!def) return;
    for (const win of WINS) { const o = this._slot(id, win), now = Date.now(); if (o.busy || now - o.t < AGAIN) continue; o.busy = true; o.t = now; this._load(def, win, o).catch(() => { if (!o.run) o.state = 'offline'; }).then(() => { o.busy = false; this.a.ctx.events.emit('rival', { id }); }); }
  }
  async _load(def, win, o) {
    const b = await this.net.board(def.id, win); if (!b.ok) { if (!o.run) o.state = 'offline'; return; } const r = b.rows.find(q => q.ghost); if (!r) { Object.assign(o, { state: 'empty', nick: null, value: null, run: null, id: 0 }); return; } if (o.run && o.id === r.ghost) { o.nick = r.nick; o.state = 'ready'; return; }
    if (!o.run) Object.assign(o, { nick: r.nick, value: r.value, state: 'loading' }); const bytes = await this.net.ghost(r.ghost), run = bytes && unpack(bytes); if (!run || run.id !== def.id || run.kind !== def.kind) { if (!o.run) o.state = 'offline'; return; } run.rev = REV; Object.assign(o, { state: 'ready', nick: String(r.nick), value: r.value, id: r.ghost, run });
  }
  /** races one row of a list {ghost, nick}, or the run of a link {ghost, nick, link: true}: loads the run and keeps it as the rival of this circuit ('pick') until setRival, another circuit or duel(id, null). Starts nothing, never throws.
   *  {ok: true} or {ok: false, why: 'offline' | 'gone' (no longer on the server) | 'bad' (not a run of this circuit) | 'late' (the player has chosen something else meanwhile)} */
  async duel(id, row) {
    const my = ++this.turn, no = why => ({ ok: false, why: my === this.turn ? why : 'late' }), def = this.a.C?.byId(id); this.wait = null; if (!row) { this.drop(id); return { ok: true }; } if (!def || !Number.isSafeInteger(row.ghost) || row.ghost < 1) return no('bad'); if (!this.net) return no('offline'); this.wait = id;
    try {
      const bytes = await this.net.ghost(row.ghost); if (!bytes) return no((await this.net.board(id, 'all')).ok ? 'gone' : 'offline'); const run = unpack(bytes); if (run) run.rev = REV; if (!run || run.id !== id || run.kind !== def.kind || !valid(run, { length: def.length })) return no('bad'); if (my !== this.turn) return no('late');
      this.pick = { id, o: { state: 'ready', nick: String(row.nick ?? ''), value: def.kind === 'race' ? Math.round(run.t * 1000) : run.score, id: row.ghost, run, link: row.link === true } }; this.a.ctx.events.emit('rival', { id }); return { ok: true };
    } catch { return no('offline'); }
  }
  /** the run of a link that this circuit is driven against, for the result: {nick, value: whole ms or points, link: true} or null. Also when it came too late for the start and its ghost was not on the road */
  sent(id) { const o = this.pick?.id === id ? this.pick.o : null; return o?.link ? { nick: o.nick, value: o.value, link: true } : null; }
  /** the chosen row counts no more; what was saved before counts again */
  drop(id) { if (this.pick?.id !== id) return false; this.pick = null; this.a.ctx.events.emit('rival', { id }); return true; }
  /** a circuit starts: a row chosen for another one is over, also one that is still being loaded */
  starts(id) { if (this.pick && this.pick.id !== id) this.pick = null; if (this.wait && this.wait !== id) { this.wait = null; this.turn++; } }
  /** the choices for the circuit card, always in this order, and the chosen row as a sixth while there is one. nick was typed by a stranger: textContent only */
  list(id) {
    const def = this.a.C?.byId(id); if (!def) return []; this.ask(id); const own = this.a.save.runs[id], race = def.kind === 'race', best = goal(def, 4), row = (key, t, score, state, nick = null) => ({ key, nick, t, score, state });
    return [row('nevia', best.t, best.score, 'ready', 'Nevia'), row('me', own?.t ?? null, own?.score ?? 0, own?.t === undefined || !this._own(id) ? 'empty' : 'ready'), ...WINS.map(w => { const o = this._slot(id, w); return row(w, race ? (o.value === null ? null : o.value / 1000) : o.run?.t ?? null, race ? 0 : o.value ?? 0, this.net ? o.state : 'offline', o.nick); }), ...(this.pick?.id === id ? [row('pick', this.pick.o.run.t, race ? 0 : this.pick.o.value, 'ready', this.pick.o.nick)] : [])];
  }
  _own(id) { try { return localStorage.getItem(`uj3.aghost.${id}`) !== null; } catch { return false; } }
  /** the wish, kept per circuit; null = nothing chosen: Nevia drives, splits against the own best as always */
  wish(id) { if (this.pick?.id === id) return 'pick'; const k = this.a.save.data.rival?.[id]; return KEYS.includes(k) ? k : null; }
  /** the rival who really drives. Without a choice the setting "ghosts on the circuit" can say nobody */
  now(id) { const k = this.wish(id); return k === 'pick' || k === 'none' || (k === null && this.a.ctx.settings?.arcadeGhosts === 'none') ? k ?? 'none' : k === null || k === 'nevia' ? 'nevia' : k === 'me' ? (this._own(id) ? 'me' : 'nevia') : this._slot(id, k).run ? k : 'nevia'; }
  set(id, key) { if (!KEYS.includes(key) || !this.a.C?.byId(id)) return false; this.turn++; if (this.pick?.id === id) this.pick = null; const d = this.a.save.data; d.rival = { ...(d.rival ?? {}), [id]: key }; this.a.save.write(); this.a.ctx.events.emit('rival', { id }); return true; }
  /** the track of a list ghost for this session, or null. One that does not fit the circuit is no rival */
  track(S) {
    const k = this.now(S.id), own = k === 'pick'; if (!own && !WINS.includes(k)) return null; const o = own ? this.pick.o : this._slot(S.id, k); if (!valid(o.run, S.B)) { if (own) this.pick = null; else { o.run = null; o.state = 'offline'; } return null; } if (o.track && o.of === o.run) return o.track;
    try { const T = new Track(o.run, 'top').settle(this.a.ctx.ground).measure(S.B, this.a.C.locate); T.nick = o.nick; o.of = o.run; return o.track = T; } catch { return null; }
  }
  /** after the flag. Only runs that the lists accept: normal car, no penalty, never put back. Nobody waits for the answer; it comes as 'ranked' {track, value, ok, why, queued, ghost: number of the recording for a link | null, places: {day, week, all} | null}. true = handed to the service, false = no list takes it */
  send(S, t, score, run, trial) {
    if (!this.net || trial || S.backs || S.pen > 0 || S.missed.length) return false; try { const ghost = pack(run, S.kind), g = unpack(ghost); if (!g) return false; /* longer than the lists take, or hardly a second */ const splits = g.s.map(q => Math.round(q * 1000)); void t; const value = S.kind === 'race' ? splits[splits.length - 1] : score; this.net.submit({ track: S.id, kind: S.kind, value, splits, ghost })?.then?.(r => { this._old(S.id); this.a.ctx.events.emit('ranked', { track: S.id, value, ok: !!r?.ok, why: r?.why ?? null, queued: !!r?.queued, ghost: r?.ok ? r.ghost ?? null : null, places: r?.places ?? null }); }).catch(() => {}); return true; } catch (e) { console.warn('[arcade] list', e); return false; }
  }
}

/** the nickname over a list ghost. One small sprite, drawn once per name; fades out with the ghost when it comes near */
export class NameTag {
  constructor(THREE, scene) { this.T = THREE; this.scene = scene; this.s = null; this.nick = null; }
  set(nick) {
    if (nick === this.nick) { return; } this.nick = nick; if (this.s) { this.scene.remove(this.s); this.s.material.map.dispose(); this.s.material.dispose(); this.s = null; } if (!nick) return;
    const c = document.createElement('canvas'), g = c.getContext('2d'), font = '600 44px system-ui, sans-serif'; g.font = font; c.width = Math.min(512, Math.ceil(g.measureText(nick).width) + 40); c.height = 72; g.font = font; g.fillStyle = 'rgba(12,16,20,.62)'; g.beginPath(); g.roundRect(0, 4, c.width, 64, 14); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(nick, c.width / 2, 38, c.width - 24);
    const map = new this.T.CanvasTexture(c); map.colorSpace = this.T.SRGBColorSpace; this.s = new this.T.Sprite(new this.T.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false })); this.w = c.width / c.height; this.s.visible = false; this.scene.add(this.s);
  }
  /** o = place of the ghost, or null; v = the player's car */
  update(o, v) { const s = this.s; if (!s) return; const d = o ? Math.hypot(o.x - v.pos.x, o.z - v.pos.z) : 0; s.visible = !!o && !o.done && d > 5 && d < 140; if (!s.visible) return; const h = Math.min(2.2, Math.max(0.42, d * 0.022)); s.scale.set(h * this.w, h, 1); s.position.set(o.x, o.y + 1.75 + h * 0.6, o.z); s.material.opacity = Math.min(1, (d - 5) / 5) * 0.95; }
}
