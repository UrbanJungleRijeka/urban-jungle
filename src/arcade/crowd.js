// The crowd race on this side (docs/ONLINE.md, "Crowd race"): the queue, the grid, the way to Preluk and the results. The service (server/crowd.mjs) owns the clock, the places and the times.
// It runs on top of free roam: the mode stays 'free', so the cars, names and dots of the others are there as always. Only computers have the region the way leads through.
import * as THREE from 'three';
import { t, dist, plural, stamp } from '../ui/i18n.js';

const BEST = 'uj3.crowd', D2R = Math.PI / 180, OFF = 26, LEAD = 3, el = (tag, cls) => Object.assign(document.createElement(tag), { className: cls });
/** 754 -> 12:34 */
const mmss = s => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const waits = n => t(n ? `crowd.w${plural(n)}` : 'crowd.w0', { n });

export class Crowd {
  constructor(ctx, ui, link) {
    Object.assign(this, { ctx, ui, link }); this.next = null; this.wish = false; this.run = null; this.id = null; this.last = null; ctx.crowd = { racing: false };
    const R = ui.hud.root; this.line = el('div', 'cr-line'); this.line.hidden = true; this.lineT = el('span', ''); this.lineK = el('kbd', ''); this.lineK.textContent = 'J'; this.lineJ = el('span', 'j'); this.line.append(this.lineT, this.lineK, this.lineJ); R.append(this.line);
    this.box = el('section', 'cr-box'); this.box.hidden = true; this.box.innerHTML = '<b class="st"></b><p class="st"></p><span class="st"></span><i></i>'; [this.bP, this.bT, this.bL, this.bI] = this.box.children; R.append(this.box); this.hint = el('div', 'cr-hint'); this.hint.hidden = true; R.append(this.hint);
    link.on.crowd = c => this.read(c); link.on.lost = () => { this.next = null; }; if (link.crowd) this.read(link.crowd); if (ui.crowdWish) { ui.crowdWish = false; if (this.free) this.join(); }
    ctx.events.on('action', e => { if (ui.screen || !ctx.state.started || ctx.state.paused) return; if (e?.name === 'crowd' && !this.run && this.free && (this.next || this.wish)) this.toggle(); if (e?.name === 'reset' && this.run?.phase === 'run') this.putBack(); });
  }
  get game() { return this.ctx.mods.game; }
  /** free roam, where one can wait and race */
  get free() { const c = this.ctx, G = this.game; return c.state.started && G?.mode === 'free' && !G.mission && !c.mods.arcade?.session; }
  get waiting() { return this.wish; }
  /** seconds to the next start, or null when nobody knows */
  get left() { return this.next ? Math.max(0, (this.next.at - performance.now()) / 1000) : null; }
  get best() { const n = +(() => { try { return localStorage.getItem(BEST); } catch { return 0; } })(); return n > 0 ? n : null; }

  // ---------------------------------------------------------------- queue
  toggle() { this.wish ? this.leave() : this.join(); }
  join(quiet = false) { if (this.run?.phase === 'done') this._free(); if (this.run || this.wish) return; this.wish = true; this._way(); this.link.tell({ crowd: 'join' }); if (!quiet) this._say('crowd.joined', 'good'); }
  leave(quiet = false) { if (!this.wish) return; this.wish = false; this.link.tell({ crowd: 'leave' }); if (!quiet) this._say('crowd.left'); }
  _say(k, kind = 'info', p) { this.ctx.events.emit('toast', { text: t(k, p), kind }); }
  /** the file with the way: only who joins needs it */
  _way() { return this.way ??= import('./crowd_route.js').then(m => this.W = m, e => { this.way = null; throw e; }); }

  read(c) {
    const now = performance.now(); if (c.over) { this._took(c, now); if (this.run && this.run.phase !== 'done') { this._say('crowd.over', 'warn'); this._free(); } return; }
    if (c.grid !== undefined) { this.wish = false; this._grid(c, now); return; }
    if (c.back) { const r = this.run; if (r) { r.at = Math.min(r.at, now + c.in); r.s = c.s; r.of = c.of; } return; }
    if (c.list) { this._list(c, now); return; }
    if (c.go) { if (this.run) { this.run.of = c.of; this.run.at = Math.min(this.run.at, now); } return; }
    if (c.p) { const r = this.run; if (r) { r.p = c.p; r.of = c.of; r.s = c.s; r.sAt = now; r.ends = c.ends === undefined ? null : now + c.ends; } return; }
    this._took(c, now);
  }
  /** when the next one starts. The word that was least late is right */
  _took(c, now) { if (typeof c.in !== 'number') return; const at = now + c.in, o = this.next; this.next = { at: o && Math.abs(o.at - at) < 5000 ? Math.min(o.at, at) : at, n: c.n | 0, on: c.on | 0 }; }

  // ---------------------------------------------------------------- the race
  async _grid(c, now) {
    const G = this.game, r = this.run = { phase: 'come', key: c.key, at: now + c.in, g: c.grid, of: c.n, p: null, s: 0, off: 0, skip: 0, shown: 99, ends: null }; if (!this.free) { this.run = null; this.link.tell({ crowd: 'leave' }); if (this.ctx.state.started) this._say('crowd.missed', 'warn'); return; }
    try { await this._way(); } catch (e) { console.warn('[crowd] way', e); this.run = null; this.link.tell({ crowd: 'leave' }); return; } if (this.run !== r || !this.free) return;
    if (this.ui.screen) this.ui.close(); this.ctx.state.paused = false; r.phase = 'grid'; this.ctx.crowd.racing = true; const { GRID, FROM, TO } = this.W, g = GRID[r.g % GRID.length], V = this.ctx.mods.vehicle;
    // the same car for all: racing trim, whole and full; the own damage and fuel wait outside, as in the races
    G.dest = null; G._route(null); G._dm = null; G.markers.clear(); G.pois = []; G.prompt = null; G.story.clear(); G.style.reset(true); G.style.off = true; G._lend(); G.career.apply(false); V.arcade(true); G._heal(true); if (G.v) G.v.fuel = 1;
    G._place({ x: g[0], y: g[1], z: g[2], heading: g[3] }); this.ctx.mods.expansion?.stream.refresh(g[0], g[2]); this._hold(true); this.link.last = null;
    try { const R = r.route = G.nav.route(FROM, TO), F = this.W.FINISH; if (R.length > F) { R.length = R.turns[R.turns.length - 1].d = F; R.n = Math.min(R.n, Math.ceil(F / R.step) + 3); } /* ribbon and distances end at the finish, not where the road search did */ G._route(R); } catch (e) { console.warn('[crowd] route', e); } this._gates(); this.ctx.events.emit('mission', { phase: 'start', kind: 'crowd' });
  }
  _hold(on) { this.ctx.mods.input?.override?.(on ? { throttle: 0, brake: 1, handbrake: 1, steer: 0 } : null); this.held = on; }
  /** back onto the way, where the service saw the car last */
  putBack() {
    const r = this.run, P = r?.route?.p; if (!P || r.phase !== 'run') return; const n = r.route.n, i = Math.max(0, Math.min(n - 3, Math.round(Math.max(0, r.s) / r.route.step))), x = P[i * 3], z = P[i * 3 + 2], j = Math.min(n - 1, i + 2); this.game._place({ x, y: P[i * 3 + 1], z, heading: Math.atan2(P[j * 3] - x, -(P[j * 3 + 2] - z)) / D2R }); this.ctx.mods.expansion?.stream.refresh(x, z); r.route.i = i; r.off = r.skip = 0;
  }
  quit() { if (!this.run) return; this.link.tell({ crowd: 'leave' }); this._say('crowd.quitted'); this._free(); }
  /** the car is the player's own again. Another mode that has begun in the meantime has already seen to its own things */
  _free() {
    const r = this.run, G = this.game, S = this.ctx.mods.arcade?.session; if (!r) return; this.run = null; this.ctx.crowd.racing = false; this._gates(false); if (this.held) this._hold(false); this.box.hidden = this.hint.hidden = true; if (r.phase === 'come' || S) return;
    this.ctx.mods.vehicle.arcade(false); G.style.off = false; if (G.mission) return; G.style.reset(true); this.ctx.mods.car?.repair?.(); G._giveBack(); G.career.apply(true); if (G.mode === 'free') { G._route(null); G._freeMarkers(); }
  }
  _list(c, now) {
    const r = this.run, L = this.last = { list: c.list, p: c.p, of: c.of, me: c.me, ms: c.ms, ends: c.ends ? now + c.ends : null, best: this.last?.key === r?.key && r ? this.last.best : this.best, key: r?.key ?? this.last?.key, fresh: false };
    if (c.ms !== null) { L.fresh = !L.best || c.ms < L.best; if (L.fresh) try { localStorage.setItem(BEST, String(c.ms)); } catch { /* private window */ } }
    if (r && r.phase !== 'done') { r.phase = 'done'; r.t = c.ms; r.showAt = now + (c.ms === null ? 300 : 2600); r.p = c.p; if (c.ms !== null) this.ctx.events.emit('mission', { phase: 'finish', kind: 'crowd' }); } else if (this.ui.screen === 'crowd') this.ui.screens._crowdPaint(L);
  }

  // ---------------------------------------------------------------- every frame, also while the game is paused
  update() {
    const now = performance.now(), link = this.link, r = this.run;
    if (link.open && link.id !== this.id) { this.id = link.id; if (r && r.phase !== 'done') link.tell({ crowd: 'back', key: r.key }); else if (this.wish) link.tell({ crowd: 'join' }); }
    if (this.next && this.next.at < now - 1500) this.next.at += 1800e3; // the word about the next one is on its way
    if (this.wish && this.left !== null) { const l = this.left; if (l < 60 && l > 55 && this.soon !== Math.round(this.next.at / 6e4)) { this.soon = Math.round(this.next.at / 6e4); this._say('crowd.soon'); } }
    if (r && r.phase !== 'come' && !this.free) { if (r.phase !== 'done') link.tell({ crowd: 'leave' }); this._free(); } else if (r) this._drive(r, now); this._line();
  }
  _drive(r, now) {
    const v = this.ctx.mods.vehicle.state, left = (r.at - now) / 1000, FIN = this.W?.FINISH ?? 0;
    if (r.phase === 'grid') { const n = Math.ceil(left); if (n !== r.shown) { r.shown = n; if (n > 0 && n <= LEAD) this.ctx.events.emit('mission', { phase: 'count', n }); } if (left <= 0) { r.phase = 'run'; this._hold(false); this.ctx.mods.vehicle.align?.(); this.ctx.events.emit('mission', { phase: 'go', kind: 'crowd' }); } }
    if (r.phase === 'run' && r.route) {
      const R = r.route, md = Math.hypot(R.p[R.i * 3] - v.pos.x, R.p[R.i * 3 + 2] - v.pos.z), here = R.i * R.step, dt = Math.min(0.1, (now - (r.was ?? now)) / 1000); r.was = now; const started = r.s > 0 || here > 30; r.off = started && md > OFF ? r.off + dt : 0; r.skip = this.link.open && now - (r.sAt ?? 0) < 3000 && here - r.s > 260 ? r.skip + dt : 0;
      const say = r.skip > 3 ? 'crowd.skip' : r.off > 2 ? 'crowd.off' : ''; if (say !== r.say) { r.say = say; this.hint.hidden = !say; if (say) this.hint.textContent = t(say, { k: this.ctx.mods.input?.state?.device === 'gamepad' ? 'LS' : 'R' }); } if (here >= FIN && r.t === undefined) r.t = now - r.at; r.here = Math.min(here, Math.max(r.s, 0) + 260);
    } else if (!this.hint.hidden) this.hint.hidden = true;
    if (r.phase === 'done' && r.showAt && now > r.showAt && !this.ui.screen) { r.showAt = 0; this._free(); this.ui.open('crowd', this.last); return; }
    this._box(r, now, left, FIN);
  }
  _put(e, s) { if (e.textContent !== s) e.textContent = s; }
  _box(r, now, left, FIN) {
    this.box.hidden = false; const grid = r.phase === 'grid' || r.phase === 'come', solo = r.of < 2; this.box.classList.toggle('grid', grid); this._put(this.bP, grid ? mmss(left) : solo ? t('crowd.t') : r.p ? `${r.p}/${r.of}` : `–/${r.of}`); this.box.classList.toggle('solo', solo && !grid);
    this._put(this.bT, grid ? t('crowd.start') : stamp((r.t ?? now - r.at) / 1000, 1)); this._put(this.bL, grid ? (solo ? t('crowd.solo') : t(`crowd.n${plural(r.of)}`, { n: r.of })) : `${dist(Math.max(0, FIN - (r.here ?? 0)))} ${t('crowd.left.km')}`); this._put(this.bI, !this.link.open ? t('crowd.lost') : r.ends && r.phase === 'run' ? t('crowd.closes', { t: mmss((r.ends - now) / 1000) }) : '');
  }
  /** one small line over the map: when, how many wait, and the key */
  _line() {
    const on = !!this.next && this.link.open && this.free && !this.run; if (this.line.hidden === on) this.line.hidden = !on; if (!on) return; const pad = this.ctx.mods.input?.state?.device === 'gamepad', s = `${t(this.wish ? 'crowd.in' : 'crowd.next', { t: mmss(this.left) })}, ${waits(this.next.n)}`; if (s !== this.lineS) { this.lineS = s; this.lineT.textContent = s; } this._put(this.lineJ, pad ? '' : t(this.wish ? 'crowd.leave' : 'crowd.join')); this.lineK.hidden = pad; this.line.classList.toggle('on', this.wish);
  }

  // ---------------------------------------------------------------- start and finish over the road
  _gates(on = true) {
    if (this.gate) { this.ctx.scene.remove(this.gate); this.gate.traverse(o => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); this.gate = null; } if (!on || !this.run?.route) return; const G = this.gate = new THREE.Group(), R = this.run.route, nav = this.game.nav, g = this.ctx.ground; G.name = 'utrka svih: start i cilj';
    const steel = new THREE.MeshStandardMaterial({ color: 0x2a3338, roughness: 0.6, metalness: 0.4 }), dress = (s, word, sub, col) => {
      const i = Math.min(R.n - 2, Math.round(s / R.step)), P = R.p, n = nav.snap(P[i * 3], P[i * 3 + 2], { maxD: 20 }), h = Math.atan2(P[i * 3 + 3] - P[i * 3], -(P[i * 3 + 5] - P[i * 3 + 2])), c = n ? nav.point(n.id, n.s, true) : { x: P[i * 3], y: P[i * 3 + 1], z: P[i * 3 + 2] }, W = (n?.edge.w ?? 7) / 2 + 0.9, rx = Math.cos(h), rz = Math.sin(h), q = new THREE.Group(), H = 6.6; q.position.set(c.x, c.y, c.z); q.rotation.y = -h;
      for (const k of [-1, 1]) { const x = c.x + rx * W * k, z = c.z + rz * W * k, y = (g.heightAt(x, z, c.y + 1.5) ?? c.y) - c.y, p = new THREE.Mesh(new THREE.BoxGeometry(0.28, H - y + 0.4, 0.28), steel); p.position.set(W * k, (H + y - 0.4) / 2, 0); p.castShadow = true; q.add(p); }
      const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128; const x = cv.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 1024, 128); for (let a = 0; a < 6; a++) for (let b = 0; b < 4; b++) for (const o of [0, 1024 - 192]) { x.fillStyle = (a + b) % 2 ? '#f7f1df' : '#14262b'; x.fillRect(o + a * 32, b * 32, 32, 32); } x.fillStyle = '#fff6e2'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 84px Bahnschrift, "DIN Alternate", "Roboto Condensed", system-ui, sans-serif'; x.fillText(word, 512, sub ? 50 : 68); if (sub) { x.font = '600 34px Bahnschrift, "DIN Alternate", "Roboto Condensed", system-ui, sans-serif'; x.fillText(sub, 512, 106); }
      const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const face = new THREE.MeshStandardMaterial({ map, roughness: 0.8, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 }), w = W * 2, tall = Math.min(1.7, w / 8 * 1.1), box = new THREE.Mesh(new THREE.BoxGeometry(w + 0.28, tall + 0.16, 0.22), steel); box.position.y = H - tall / 2; box.castShadow = true; q.add(box);
      for (const k of [0, 1]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(w, tall), face); f.position.set(0, H - tall / 2, k ? -0.12 : 0.12); f.rotation.y = k ? Math.PI : 0; q.add(f); } G.add(q);
    };
    dress(4, 'START', t('crowd.way'), '#1b479c'); dress(this.W.FINISH, t('a.finish').toUpperCase(), 'Preluk', '#c23a22'); this.ctx.scene.add(G); this.ctx.warm?.add?.(G);
  }
}
