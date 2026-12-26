// Screens that talk to the server (docs/ONLINE.md): report a place (key P), nickname, best times. Mixed into Screens (same focus, keyboard, gamepad and mouse).
// Everything works without the server: a failure is one quiet line, nothing waits. What other players typed is shown with textContent only.
import { t, has, num, stamp } from './i18n.js';
import { esc } from './hud.js';
import { name, goal } from './arcade_hud.js';
import { photo } from './stage.js';
import { who } from './paint_screens.js';
import * as SPEC from '../vehicle/phys/spec.js';
/** a button of the painted look; its label is finished markup */
const pbtn = (a, html, cls, extra = '') => `<button type="button" data-f data-a="${a}" class="${cls}" ${extra}>${html}</button>`;
const btn = (a, label, cls = '', extra = '') => `<button type="button" data-f data-a="${a}" class="${/^p-| p-/.test(cls) ? cls : `a-btn ${cls}`}" ${extra}>${esc(label)}</button>`;
const KINDS = ['looks', 'missing', 'height', 'collision', 'driving', 'other'], NOTE = 400, WINS = ['day', 'week', 'all'];
const say = (e, s, cls = '') => { if (!e) return; e.textContent = s; e.className = `p-say say ${cls}`; };
/** the sentence for a refusal of online.js: the page's own one, else the general one */
const whyText = (w, page) => t(has(`${page}.${w}`) ? `${page}.${w}` : has(`why.${w}`) ? `why.${w}` : has(`${page}.bad`) ? `${page}.bad` : 'why.bad');
/** time or points of a list, as text */
export const mark = (kind, v) => !Number.isFinite(v) ? '–' : kind === 'drift' ? num(Math.round(v)) : stamp(v / 1000, 2);
const ago = s => !Number.isFinite(s) ? '' : s < 90 ? t('bo.now') : s < 5400 ? t('bo.min', { n: Math.round(s / 60) }) : s < 129600 ? t('bo.hour', { n: Math.round(s / 3600) }) : t('bo.day1', { n: Math.round(s / 86400) });
/** what the car faces: the first solid in its direction, from the colliders. A ray one metre above the road, so that a hill is no wall; kerbs and the edge of the quay do not count */
export function faced(ctx, { x, y, z }, deg, reach = 80) {
  const a = deg * Math.PI / 180, dx = Math.sin(a), dz = -Math.cos(a), G = ctx.ground, road = Math.abs(G.heightAt(x, z) - y) < 1.5, at = (px, pz) => road ? G.heightAt(px, pz) : y, list = []; let best = null, bt = reach;
  for (let s = 0; s < bt; s += 8) {
    const cx = x + dx * (s + 4), cz = z + dz * (s + 4), h = at(cx, cz); ctx.colliders.query(cx, cz, 5, h + 0.4, h + 2.6, list);
    for (const o of list) {
      if (o.kind === 'quay') continue; let d = Infinity;
      if (o.t === 1) { const fx = o.x - x, fz = o.z - z, b = fx * dx + fz * dz, q = fx * fx + fz * fz - b * b, r = Math.max(o.r, 0.25); if (q < r * r) d = b - Math.sqrt(r * r - q); }
      else { const ex = o.bx - o.ax, ez = o.bz - o.az, det = dx * ez - dz * ex; if (Math.abs(det) > 1e-9) { const fx = o.ax - x, fz = o.az - z, u = (fx * dz - fz * dx) / det; if (u >= -1e-6 && u <= 1 + 1e-6) d = (fx * ez - fz * ex) / det; } }
      if (d > 1.5 && d < bt) { bt = d; best = o; }
    }
  }
  if (!best) return null; const px = x + dx * bt, pz = z + dz * bt; return { point: [px, at(px, pz) + 1, pz], dist: bt, kind: best.kind };
}

export const ONLINE = {
  get net() { return this.ctx.mods.online ?? null; },
  /** a text field has the keys: letters go into it, only the way out of it is ours. True = the key is dealt with */
  _field(e) {
    const f = document.activeElement; if (!f || !this.el?.contains(f) || !/^(INPUT|TEXTAREA)$/.test(f.tagName)) return false; const c = e.code; e.stopImmediatePropagation(); if (e.isComposing || e.keyCode === 229) return true;
    if (c === 'Escape') { e.preventDefault(); if (!e.repeat) this.back(); return true; } if (c === 'Tab') return false; if (c === 'ArrowUp' || c === 'ArrowDown') { e.preventDefault(); this.move(0, c === 'ArrowUp' ? -1 : 1); return true; }
    if (c === 'Enter' || c === 'NumpadEnter') { e.preventDefault(); if (e.repeat) return true; if (f.dataset.enter) this.act(f.dataset.enter); else this.move(0, 1); } return true;
  },
  _actOnline(n, x) {
    switch (n) {
      case 'rk': { this.draft.kind = this.draft.kind === x ? null : x; for (const b of this.el.querySelectorAll('.p-chip')) this._chip(b); if (this.draft.kind) { this.el.querySelector('.p-chips').classList.remove('ask'); if (!this.sending) say(this.el.querySelector('[data-say]'), ''); } return true; }
      case 'race': this._boardRace(+x); return true;
      case 'sendrep': this._sendReport(); return true;
      case 'savenick': this._saveNick(); return true;
      case 'anynick': { const i = this.el.querySelector('input'), W = t('nick.words').split(' '); i.value = `${W[Math.floor(Math.random() * W.length)]} ${10 + Math.floor(Math.random() * 990)}`; this._nickHint(); return true; }
      case 'boretry': { const q = this.el.querySelector('.retry'); if (q.classList.contains('busy')) return true; q.classList.add('busy'); q.setAttribute('aria-disabled', 'true'); /* one question at a time, an answer can take 4 s */ this.net?.again?.(); /* ends the rest of 30 s after a failure */ this._boardFill(true).finally(() => { q.classList.remove('busy'); q.removeAttribute('aria-disabled'); }); return true; }
      case 'bw': this.win = x; this._boardFill(); return true;
      case 'removeme': this._removeMe(); return true;
      case 'linehelp': { const S = this.ctx.settings; S.lineHelp = 0.3; this.ui.saveSettings('lineHelp'); const e = this.el.querySelector('.a-offer'); if (e) { e.textContent = t('lh.on'); e.classList.add('ok'); } const f = this.el.querySelector('[data-a=rerun]'); if (f) this.focus(f, true); return true; }
      case 'boards': this.open('boards', x, true); return true;
    } return false;
  },

  // ---------------------------------------------------------------- report
  /** where the car stands and what it faces, taken once when the panel opens: nothing moves while it is open */
  _where() {
    const { ctx } = this, v = ctx.mods.vehicle?.state; if (!v) return null; const E = ctx.mods.environment, A = this.arc, S = A?.session, g = this.game, d = S ? this.ui.def(A.hud?.id) : null, r1 = q => Math.round(q * 10) / 10, deg = q => Math.round((q % 360 + 360) % 360);
    const e = ctx.camera.matrixWorld.elements, cam = Math.hypot(e[8], e[10]) > 0.05 ? deg(Math.atan2(-e[8], e[10]) * 180 / Math.PI) : null, F = faced(ctx, v.pos, v.heading), street = g?.hud?.street || g?.rules?.info?.edge.name || (() => { try { return ctx.roads.nearest(v.pos.x, v.pos.z, v.pos.y, 40, q => !!q.name)?.edge.name; } catch { return ''; } })() || '';
    const s = S && Number.isFinite(S.s) ? Math.round(S.s) : null, no = street ? this.ui.hud.house?.(v, street) : null;
    return { send: { pos: [v.pos.x, v.pos.y, v.pos.z].map(r1), heading: deg(v.heading), cam, face: F ? F.point.map(r1) : null, track: d?.id ?? null, s, time: Number.isFinite(E?.time) ? Math.round(E.time * 100) / 100 : null, weather: E?.weather ?? null, q: ctx.quality?.name ?? null }, place: d ? `${t(d.kind === 'drift' ? 'a.drifts' : 'a.race1')} ${d.id.slice(1)} ${name(d.name)}${s !== null ? `, ${num(s)} m` : ''}` : street ? `${street}${no ? ` ${no}` : ''}` : t('hud.unnamed'), ahead: F ? t('rep.ahead', { k: t(has(`rep.k.${F.kind}`) ? `rep.k.${F.kind}` : 'rep.k.thing'), m: Math.max(1, Math.round(F.dist)) }) : t('rep.free') };
  },
  _chip(b) { const on = b.dataset.a === `rk:${this.draft.kind}`; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); },
  _report() {
    this.draft ??= { kind: null, note: '' }; this.spot = this._where() ?? this.spot; const p = this.spot;
    return `<div class="p-panel p-report"><header class="p-head"><h2 class="st">${esc(t('rep.t'))}</h2></header><div class="p-body"><p class="at"><b>${esc(p?.place ?? '')}</b><span>${esc(p?.ahead ?? '')}</span></p><div class="form"><h3 id="rep-k">${esc(t('rep.kind'))}</h3><div class="p-chips" role="group" aria-labelledby="rep-k">${KINDS.map((k, i) => btn(`rk:${k}`, t(`rep.${k}`), 'p-chip', `aria-pressed="false" ${i ? '' : 'data-first'}`)).join('')}</div><h3><label for="rep-n">${esc(t('rep.note'))}</label></h3><textarea id="rep-n" class="p-field" data-f maxlength="${NOTE}" rows="3" spellcheck="false" autocomplete="off"></textarea><p class="hint"><span>${esc(t('rep.private'))}</span><em></em></p></div><p class="p-say" data-say role="status"></p>${btn('sendrep', t('rep.send'), 'p-go st')}<p class="hint sent">${esc(t('rep.what'))}</p></div><footer class="p-foot">${btn('back', t('rep.cancel'), 'p-btn')}<p class="attrib">© OpenStreetMap contributors</p></footer></div>`;
  },
  _report_on() { const f = this.el.querySelector('textarea'), n = this.el.querySelector('.hint em'), c = () => { this.draft.note = f.value; n.textContent = `${[...f.value].length}/${NOTE}`; }; f.value = this.draft.note; c(); f.addEventListener('input', c); f.addEventListener('focus', () => this.focus(f, true, true)); for (const b of this.el.querySelectorAll('.p-chip')) this._chip(b); },
  async _sendReport() {
    const el = this.el, line = el.querySelector('[data-say]'), go = el.querySelector('[data-a=sendrep]'); if (this.sending) return; if (!this.draft.kind) { /* without a kind nobody knows what to look for: asked for, the note stays */ el.querySelector('.p-chips').classList.add('ask'); say(line, t('rep.ask'), 'bad'); return this.focus(el.querySelector('.p-chip'), true); } if (!this.net || !this.spot) return say(line, t('why.offline'), 'bad');
    this.sending = true; go.classList.add('wait'); say(line, t('rep.sending')); const kept = { ...this.draft }, body = { ...this.spot.send, kind: kept.kind, note: kept.note }; let r; try { r = await this.net.report(body); if (r?.why === 'key') r = await this.net.report(body); /* the player is forgotten now, a report needs no nickname */ } catch { r = null; } this.sending = false; go.classList.remove('wait');
    const wait = !r || r.why === 'offline', ok = !!r?.ok || wait, text = r?.ok ? t('rep.thanks') : whyText(wait ? 'offline' : r.why, 'rep'); if (wait) this._holdReport(body); if (ok && this.draft.note === kept.note) this.draft = { kind: null, note: '' };
    if (this.el !== el) { this.ctx.events.emit('toast', { text: ok ? text : t('rep.kept'), kind: ok && !wait ? 'good' : 'warn' }); return; } // closed in the meantime
    say(line, text, r?.ok ? 'good' : wait ? '' : 'bad'); if (!ok) return; el.querySelector('.p-panel').classList.add('done'); go.dataset.a = 'back'; go.textContent = t('rep.go'); this.since = performance.now() + 250; /* a second press on Send must not close it unread */ this.focus(go, true);
  },

  /** no server: the report waits in memory only (a note never goes onto the disk) and is tried again every minute; five at most, the oldest goes first */
  _holdReport(body) { (this.held ??= []).push(body); if (this.held.length > 5) this.held.shift(); this.heldT ??= setInterval(() => this._sendHeld(), 60000); },
  async _sendHeld() {
    if (this.heldOn) return; this.heldOn = true; let sent = false; try { while (this.held.length) { const b = this.held[0], r = await this.net.report(b); if (r?.ok) sent = true; else if (!r || r.why === 'offline' || r.why === 'busy') break; const i = this.held.indexOf(b); if (i >= 0) this.held.splice(i, 1); } } catch { /* next minute */ } this.heldOn = false;
    if (!this.held.length) { clearInterval(this.heldT); this.heldT = null; } if (sent) this.ctx.events.emit('toast', { text: t('rep.late'), kind: 'good' });
  },

  // ---------------------------------------------------------------- nickname
  _nick() {
    const n = this.net?.nick?.() ?? ''; return `<div class="p-panel p-nick"><header class="p-head"><h2 class="st">${esc(t('nick.t'))}</h2></header><div class="p-body"><p class="why">${esc(t('nick.d'))}</p><h3><label for="nick-i">${esc(t('nick.label'))}</label></h3><input id="nick-i" class="p-field" type="text" data-f data-first data-enter="savenick" maxlength="24" spellcheck="false" autocomplete="off" autocapitalize="words"><p class="p-say say" role="status"></p><div class="p-two">${pbtn('savenick', `<b class="st">${esc(t('nick.save'))}</b>`, 'p-go')}${pbtn('anynick', esc(t('nick.any')), 'p-btn')}</div></div><footer class="p-foot">${pbtn('back', esc(n ? t('rep.cancel') : t('nick.later')), 'p-btn')}<p class="attrib">© OpenStreetMap contributors</p></footer></div>`;
  },
  _nick_on() { const i = this.el.querySelector('input'); i.value = this.net?.nick?.() ?? ''; i.addEventListener('input', () => this._nickHint()); i.addEventListener('focus', () => this.focus(i, true, true)); },
  /** while typing only what is certainly wrong is said, and "too short" never before the name is sent */
  _nickHint() { const i = this.el.querySelector('input'), w = i.value.trim() ? this.net?.badNick?.(i.value) : null; say(this.el.querySelector('.say'), w && w !== 'short' ? t(`nick.${w}`) : '', 'bad'); },
  async _saveNick() {
    const el = this.el, i = el.querySelector('input'), line = el.querySelector('.say'), go = el.querySelector('[data-a=savenick]'); if (this.sending) return; if (!this.net) return say(line, t('why.offline'), 'bad'); if (i.value.trim() && i.value.trim() === this.net.nick()) return this.back();
    this.sending = true; say(line, t('nick.saving')); go.classList.add('wait'); let r; try { r = await this.net.setNick(i.value); } catch { r = null; } this.sending = false; go.classList.remove('wait'); if (this.el !== el) return;
    if (!r?.ok) { say(line, whyText(r?.why ?? 'offline', 'nick'), 'bad'); return this.focus(i, true); }
    if (this.arg === 'back') return this.back(); /* asked for on the way to a link: straight back to the result, which shows what comes next */ say(line, t('nick.ok'), 'good'); el.querySelector('.p-panel').classList.add('done'); el.querySelector('.p-foot [data-a=back]').hidden = true; go.dataset.a = 'back'; go.querySelector('b').textContent = t('rep.go'); this.since = performance.now() + 250; this.focus(go, true);
  },

  // ---------------------------------------------------------------- the player's data on the server: a section of the settings, and the question before everything is deleted
  _netSection() { return this.net?.nick?.() ? `<section class="net"><h3 class="st">${esc(t('cr.net'))}</h3><p></p><div>${btn('go:nick', t('bo.change'))}${this.net.removeMe ? btn('go:forget', t('fo.row')) : ''}</div></section>` : ''; },
  _netName() { const p = this.el.querySelector('.net p'); if (p) p.textContent = t('bo.me', { n: this.net.nick() }); },
  _forget() { return `<div class="p-panel p-forget"><header class="p-head"><h2 class="st">${esc(t('fo.t'))}</h2></header><div class="p-body"><p class="why" data-n></p><p class="why">${esc(t('fo.what'))}</p><p class="why">${esc(t('fo.stay'))}</p><p class="p-say say" role="status"></p><div class="p-two">${pbtn('back', `<b class="st">${esc(t('rep.cancel'))}</b>`, 'p-go', 'data-first')}${pbtn('removeme', esc(t('fo.yes')), 'p-btn cut')}</div></div><footer class="p-foot"><p class="attrib">© OpenStreetMap contributors</p></footer></div>`; },
  _forget_on() { this.el.querySelector('[data-n]').textContent = t('fo.d', { n: this.net?.nick?.() ?? '' }); },
  async _removeMe() {
    const el = this.el, line = el.querySelector('.say'); if (this.sending) return; if (!this.net?.removeMe) return say(line, t('fo.offline'), 'bad'); this.sending = true; say(line, t('fo.wait')); let r; try { r = await this.net.removeMe(); } catch { r = null; } this.sending = false;
    if (r?.ok) { this.held?.splice(0); this.ui.sent = this.ui.ranked = null; } /* what waited here goes too */ if (this.el !== el) { this.ctx.events.emit('toast', { text: r?.ok ? t('fo.ok') : whyText(r?.why ?? 'offline', 'fo'), kind: r?.ok ? 'good' : 'warn' }); return; }
    if (!r?.ok) return say(line, whyText(r?.why ?? 'offline', 'fo'), 'bad'); say(line, t('fo.ok'), 'good'); el.querySelector('.p-panel').classList.add('done'); const b = el.querySelector('.p-go'); b.querySelector('b').textContent = t('rep.go'); this.since = performance.now() + 250; this.focus(b, true);
  },

  // ---------------------------------------------------------------- lists: one circuit, three windows of time
  _boards(id) {
    const L = this.ui.circuits; this.boardId = L.some(c => c.id === id) ? id : this.boardId ?? this.arc?.save?.last ?? L[0]?.id; this.win ??= 'day';
    return `<div class="p-page p-lists"><header class="p-head"><h2 class="st">${esc(t('bo.t'))}</h2></header><div class="p-body"><div class="pic"><small class="st"></small><h3 class="st"></h3><dl></dl></div><div class="bo"><div class="p-step step cyc" data-f data-first tabindex="-1"><button type="button" tabindex="-1" class="prev" aria-label="-"></button><b></b><button type="button" tabindex="-1" class="next" aria-label="+"></button></div><div class="p-tabs wins" role="group">${this._key('Q', 'LB')}${WINS.map(w => btn(`bw:${w}`, t(`bo.${w}`), 'p-tab st')).join('')}${this._key('E', 'RB')}</div><p class="p-say" data-say role="status"></p>${btn('boretry', t('bo.retry'), 'p-btn retry', 'hidden')}<div class="p-board"><ol></ol></div></div></div><footer class="p-foot"><button type="button" data-f data-a="back" class="p-btn">${this._key('Esc', 'B')} ${esc(t('back'))}</button><p class="who"></p>${btn('chlist', t('ch.b'), 'p-btn', 'hidden')}${btn('go:nick', t(this.net?.nick?.() ? 'bo.change' : 'bo.nick0'), 'p-btn')}<p class="attrib">© OpenStreetMap contributors</p></footer></div>`;
  },
  _boards_on() { const s = this.el.querySelector('.step'); s.addEventListener('pointerdown', e => { if (e.target.closest('.prev')) this._boardStep(-1); else if (e.target.closest('.next')) this._boardStep(1); }); const n = this.net?.nick?.(), w = this.el.querySelector('.p-foot .who'); w.textContent = n ? t('bo.me', { n }) : t('bo.none'); this._boardFill(); },
  _boardStep(d) { const L = this.ui.circuits, i = L.findIndex(c => c.id === this.boardId); this.boardId = L[(i + d + L.length) % L.length].id; this.ctx.events.emit('ui', { name: 'move' }); this._boardFill(); },
  _boardWin(d, go) { this.win = WINS[(WINS.indexOf(this.win) + d + 3) % 3]; if (go) this.focus(this.el.querySelector(`[data-a="bw:${this.win}"]`), true); this.ctx.events.emit('ui', { name: 'move' }); this._boardFill(); },
  /** a row with a recorded run is a button: Enter races it. One without stays a line to read */
  _boardRow(r, kind, can) { const li = document.createElement('li'), c = (tag, cls, s) => { const e = document.createElement(tag); e.className = cls; e.textContent = s; li.append(e); }; if (r.me) li.className = 'me'; if (can) { li.dataset.f = ''; li.dataset.a = `race:${r.place}`; li.tabIndex = -1; li.setAttribute('role', 'button'); this.boardRows.set(r.place, r); } else li.classList.add('norun'); c('b', 'st', `${r.place}.`); c('span', 'n', String(r.nick ?? '')); c('b', 'st v', mark(kind, r.value)); c('small', '', ago(r.age)); c('span', 'go', t(can ? 'bo.run' : 'bo.norun')); return li; },
  async _boardFill(again = false) {
    const el = this.el, d = this.ui.def(this.boardId), q = s => el.querySelector(s), key = this.boardKey = `${d.id}|${this.win}`, list = q('.bo ol'), line = q('[data-say]'), keep = this.cur?.dataset.a?.startsWith('race:') ? this.cur.dataset.a : null, run = this.arc?.save?.runs?.[d.id], drift = d.kind === 'drift', g = goal(d, 4);
    const no = `${t(drift ? 'a.drifts' : 'a.race1')} ${d.id.slice(1)}`; q('.step b').textContent = `${no} ${name(d.name)}`; q('.pic small').textContent = no; q('.pic h3').textContent = name(d.name); q('.pic').style.backgroundImage = `linear-gradient(#101d2100 30%,#101d21e8),url("${photo(d.id)}")`;
    q('.pic dl').innerHTML = [[t('a.m4'), drift ? num(g.score) : stamp(g.t, 2)], [t('a.you'), run ? drift ? num(run.best ?? run.score) : stamp(run.t, 2) : '–']].map(([a, b]) => `<div><dt>${esc(a)}</dt><dd class="st">${esc(b)}</dd></div>`).join(''); for (const b of el.querySelectorAll('.wins [data-a]')) { const on = b.dataset.a === `bw:${this.win}`; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    const more = q('.bo .retry'); if (keep) this.focus(q('.step'), true); /* the row goes, the choice may not hang on nothing */ list.replaceChildren(); this.boardRows = new Map(); this._duelStop(); this._chList(d, null); say(line, t('bo.loading')); if (!again) more.hidden = true; let r = null; try { r = await this.net?.board(d.id, this.win); } catch { /* as without a server */ } if (this.el !== el || this.boardKey !== key) return;
    const bad = !r?.ok && !['rules', 'refused'].includes(r?.why); if (!bad && this.cur === more) this.focus(q('.step'), true); more.hidden = !bad; if (!r?.ok) return say(line, whyText(r?.why ?? 'offline', 'bo'), 'bad'); const rows = r.rows ?? []; this._chList(d, rows.find(o => o.me) ?? r.me); if (!rows.length) return say(line, t('bo.empty')); say(line, ''); list.replaceChildren(...rows.map(o => this._boardRow(o, d.kind, this._canRun(d, o, rows)))); const same = keep && this.cur === q('.step') && list.querySelector(`[data-a="${keep}"]`); if (same) this.focus(same, true); if (r.me && !rows.some(o => o.me)) { const li = this._boardRow({ ...r.me, me: true }, d.kind, !!this.arc?.duel && this._canRun(d, r.me, rows)); li.classList.add('far'); list.append(li); }
  },

  // ---------------------------------------------------------------- the rival on the circuit card
  _rivalRow(d) { return this.arc?.rivals && this.ui.open1(d) ? `<div class="p-rivals" data-rival="${d.id}"></div>` : ''; },
  /** the choice of the player. arc.rival() says who drives: Nevia, as long as the chosen list has no run */
  _wish(id) { const now = this.arc.rival(id); return now === 'pick' ? now : this.arc.save?.data?.rival?.[id] ?? now; },
  _rivalPaint() {
    const e = this.el?.querySelector('[data-rival]'); if (!e) return; const d = this.ui.def(e.dataset.rival), drift = d.kind === 'drift', L = this.arc.rivals(d.id) ?? [], wish = this._wish(d.id), val = (tm, sc) => drift ? Number.isFinite(sc) ? num(sc) : '' : Number.isFinite(tm) ? stamp(tm, 2) : '', pace = goal(d, this.arc.pace?.(d.id) ?? 4);
    const each = L.filter(r => r.key === wish || r.state === 'ready' || r.state === 'loading').map(r => { const q = r.key === 'nevia' ? pace : r, ready = r.state === 'ready'; return { opp: r.key, nick: r.nick, run: ready && WINS.includes(r.key) ? `${r.nick}/${r.t}/${r.score}` : null, by: ready ? drift ? -q.score : q.t : 1e9, v: ready ? val(q.t, q.score) : t(r.key === 'me' && r.state === 'empty' ? 'ri.s.none' : `ri.s.${r.state}`) }; });
    const opps = each.filter(r => { const g = r.run ? each.filter(q => q.run === r.run) : []; if (g.length < 2) return true; if (r !== (g.find(q => q.opp === wish) ?? g[g.length - 1])) return false; r.tags = g.map(q => q.opp); return true; }); /* one run that leads several lists is one row. It stands for the chosen list, else for the longest */
    const rows = [...opps, ...[4, 3, 2, 1].map(m => { const g = goal(d, m); return { medal: m, by: drift ? -g.score : g.t, v: drift ? `${num(g.score)}\u2002${stamp(g.t, 0)}` : stamp(g.t, 2) }; })].map((r, i) => ({ ...r, i })).sort((a, b) => a.by - b.by || a.i - b.i); if (this.arc.duel) rows.push({ opp: 'none', v: '' }); /* nobody: the race side knows it since the same version */
    const on = rows.some(r => r.opp === wish) ? wish : 'nevia', key = JSON.stringify([on, rows.map(r => [r.opp, r.medal, r.v, r.nick, r.tags])]); if (e.dataset.k === key) return; e.dataset.k = key; const at = this.cur && e.contains(this.cur) ? this.cur.dataset.opp : null;
    e.innerHTML = who(rows, on); for (const li of e.querySelectorAll('[data-opp]')) { li.dataset.a = `drive:${d.id}`; const k = li.dataset.opp; if (WINS.includes(k) || k === 'pick') li.querySelector('.nm').textContent = String(opps.find(r => r.opp === k)?.nick ?? ''); const tags = opps.find(r => r.opp === k)?.tags; if (tags) { li.classList.add('p-same'); li.dataset.tags = tags.join(' '); li.querySelector('.w').replaceWith(...tags.map(w => Object.assign(document.createElement('i'), { className: 'w', textContent: t(`bo.${w}`) }))); } } if (at) this.focus(e.querySelector(`[data-opp="${at}"],[data-tags~="${at}"]`) ?? e.querySelector('.on'), true);
  },

  /** three hits in one race with the keys and no line help: the weak step is offered, once; the settings row stays for later */
  _offerLine(r) { const S = this.ctx.settings, d = this.ui.def(r.id); if (SPEC.DRIVE !== 'real' || d?.kind !== 'race' || (r.log?.hits ?? 0) < 3 || S.lineHelp > 0 || S.lineAsked && !r.offer || this.ctx.mods.input?.state?.device === 'gamepad') return ''; r.offer = true; if (!S.lineAsked) { S.lineAsked = true; this.ui.saveSettings('lineAsked'); } return `<div class="a-offer"><span>${esc(t('lh.ask'))}</span>${btn('linehelp', t('lh.yes'))}</div>`; },

  // ---------------------------------------------------------------- result sheet: the place in the lists, or the way into them
  /** what became of a finished run: {track, ok, why, queued}. Only a refusal says something, a result that waits is sent later by online.js */
  _ranked(e) { this.ui.ranked = e; if (!e.ok) this.ui.held = e; this._placeLine(); },
  _placeLine() {
    this._chPaint();
    const e = this.name === 'arcres' && this.el?.querySelector('.p-place'); if (!e) return; if (this.duel?.d && this.ui.sent?.track === this.duel.d.id && this.duel.got !== this.ui.sent) { this.duel.got = this.ui.sent; this._duelFill(); } /* the lists have changed */ this._duelPaint(); const N = this.net, id = this.arg?.id, line = s => { const p = document.createElement('p'); p.textContent = s; e.replaceChildren(p); }; e.replaceChildren(); if (!N || N.state?.online === false || SPEC.DRIVE !== 'real') return; const mine = this.ui.ranked?.track === id || this.ui.sent?.track === id; if (!mine && (this.arg.pen > 0 || this.arg.backs > 0)) return line(t('bo.clean')); /* such a run is not sent at all */
    if (!N.nick() && this._chState(this.arg).s === 'nick') return; /* "send it back" already leads to the nickname */ if (!N.nick()) { e.innerHTML = btn('go:nick', t('bo.join'), 'p-btn'); return; } const no = this.ui.ranked; if (no && no.track === id && !no.ok && no.why && no.why !== 'nick') line(no.queued ? t('bo.later') : whyText(no.why, 'bo')); else if (this.arg.chLate && !this._chState(this.arg).s) line(t('ch.none'));
  },
};
