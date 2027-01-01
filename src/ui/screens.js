// Menus: one stack of screens, all built from focusable [data-f] elements; mouse, arrow keys and gamepad share the same code path.
import * as SPEC from '../vehicle/phys/spec.js';
import { t, has, euro, dist, clock, lap, hour, setLang, getLang, byThumb } from './i18n.js';
import { esc, glyph } from './hud.js';
import { BOARDS, stars, disc } from './boards.js';
import { PHOTOS } from '../game/photo.js';
import { ARCADE } from './arcade_screens.js';
import { CROWD } from './crowd_screens.js';
import { name, GRIP } from './arcade_hud.js';
const get = (o, p) => p.split('.').reduce((a, k) => a?.[k], o), put = (o, p, v) => { const k = p.split('.'), l = k.pop(); let a = o; for (const q of k) a = typeof a[q] === 'object' && a[q] ? a[q] : (a[q] = {}); a[l] = v; };
/** a button of the painted look; its label is finished markup */
const VEH = { car: '<svg viewBox="0 0 64 32" aria-hidden="true"><path d="M3 22c0-5 2-7 8-8l9-1c5-5 9-7 16-7 8 0 12 3 16 8 6 1 9 3 9 8v3h-6a6 6 0 0 0-12 0H23a6 6 0 0 0-12 0H3zM17 20a5 5 0 1 0 .01 0M49 20a5 5 0 1 0 .01 0"/></svg>', heli: '<svg viewBox="0 0 64 32" aria-hidden="true"><path d="M4 3h36v2H24v3h4c5 0 8 3 9 6l20 1 3-7h3l-1 11-24 2c-2 4-6 5-11 5h-7C12 26 7 22 7 17c0-6 5-9 13-9h1V5H4zM11 17h10v-6c-6 0-10 2-10 6zM10 29h26v2H10zM17 26h2v4h-2zM29 26h2v4h-2z"/></svg>' };
const pbtn = (a, html, cls, extra = '') => `<button type="button" data-f data-a="${a}" class="${cls}" ${extra}>${html}</button>`;
const btn = (a, label, cls = '', extra = '') => `<button type="button" data-f data-a="${a}" class="a-btn ${cls}" ${extra}>${esc(label)}</button>`;

const CAR = SPEC.DRIVE;
const DRIVE = /^(continue|free|job|lesson|trial|offer|cp|retry|first|drive|roam|crowd|rerun|again)$/; // these start a drive, which can take most of a second

import { ONLINE } from './online_screens.js';
import { MENU } from './menu.js';
import { DUEL } from './duel.js';
import { CHALLENGE } from './challenge.js';
import { settings, SET_TABS } from './paint_screens.js';
import { Edges } from './edges.js';
import { PHONE, RUN } from '../core/device.js';
import { findMapPose } from '../vehicle/phys/respawn.js';
import './map_move.css';
export class Screens {
  constructor(ui) { this.ui = ui; this.ctx = ui.ctx; this.name = null; this.stack = []; this.el = null; this.pad = []; this.rep = 0; this.keys = new Set(); this.sel = {}; this.edges = new Edges(); this._input(); }
  get game() { return this.ctx.mods.game; } get arc() { return this.ui.arc; }

  open(name, arg, push = false) {
    if (push && this.name) this.stack.push([this.name, this.arg, [...this.el.querySelectorAll('[data-f]')].indexOf(this.cur)]); else if (!push) this.stack.length = 0; this._mount(name, arg);
  }
  _mount(name, arg) {
    this._leave(); this.name = name; this.arg = arg; this.since = performance.now(); const d = document.createElement('div'); d.className = `screen s-${name}`; d.setAttribute('role', 'dialog'); d.innerHTML = this[`_${name}`](arg); this.el = d; if (this.wanted) this._mark(); this.ui.root.append(d); this.ui.onScreen(name); this.pad = this._pressed(); this[`_${name}_on`]?.(arg); this.edges.mount(d);
    for (const r of d.querySelectorAll('[data-set]')) this._paintRow(r); const f = d.querySelector('[data-first]') ?? d.querySelector('.body [data-f]') ?? d.querySelector('[data-f]'); if (f && name !== 'brief') this.focus(f, true, name === 'arcres');
  }
  _leave() { this._duelStop?.(); if (this.name) this[`_${this.name}_off`]?.(); this.el?.remove(); this.el = null; this.edges.mount(null); this.map = null; this.keys.clear(); }
  close() { this._leave(); this.name = null; this.stack.length = 0; this.ui.onScreen(null); }
  refresh() { if (!this.name) return; const i = [...this.el.querySelectorAll('[data-f]')].indexOf(this.cur); const { name, arg } = this; this._mount(name, arg); const f = this.el.querySelectorAll('[data-f]')[i]; if (f) this.focus(f, true); }
  back() {
    this.ctx.events.emit('ui', { name: 'back' }); if (this.name === 'brief' && this.ui.early) { this.wanted = null; this.ctx.want(null); } /* changed their mind: the city goes on, no drive starts */ if (this.name === 'arcres') return this.act('go:tracklist'); if (this.stack.length) { const [n, a, i] = this.stack.pop(); this._mount(n, a); const f = this.el.querySelectorAll('[data-f]')[i]; if (f) this.focus(f, true); return; }
    if (['main', 'over'].includes(this.name)) return; if (this.arc?.session) return this.act('resume'); if (this.name === 'result' && this.arg?.shift) return; if (this.name === 'result' || this.name === 'settle') return this.act('resume'); if (['pause', 'map', 'photo'].includes(this.name)) return this.act('resume'); if (this.game?.mode) return this.act('resume'); this._mount('main');
  }

  // ---------------------------------------------------------------- focus + input
  /** still = chosen by the mouse: the list must not move under it */
  focus(e, quiet, still) { if (!e || e === this.cur && e.classList.contains('f')) return; this.cur?.classList.remove('f'); this.cur = e; e.classList.add('f'); try { e.focus({ preventScroll: true }); } catch { /* detached */ } if (!still && !e.classList.contains('book')) this.edges.show(e); if (e.dataset.sel) this._select(e.dataset.sel); if (!quiet) this.ctx.events.emit('ui', { name: 'move' }); }
  move(dx, dy) {
    if (dy && /^(races|drifts)$/.test(this.name) && this._oppMove(dy)) return;
    if (dy && this.name === 'controls') { this.el.querySelector('.body').scrollTop += dy * 90; return; } // only one button here, so up and down scroll the table
    if (dy && /cards|book/.test(this.cur?.className ?? '')) { const b = this.cur.closest('.body'), y = b.scrollTop; b.scrollTop += dy * 130; if (b.scrollTop !== y) return; }
    const list = [...this.el.querySelectorAll('[data-f]')].filter(e => e.offsetParent !== null || e.getClientRects().length); if (!list.length) return; const c = this.cur && list.includes(this.cur) ? this.cur.getBoundingClientRect() : null; if (!c) return this.focus(list[0]);
    let best = null, bs = 1e9; for (const e of list) { if (e === this.cur) continue; const r = e.getBoundingClientRect(), ax = dx ? (dx > 0 ? r.left - c.right : c.left - r.right) : (dy > 0 ? r.top - c.bottom : c.top - r.bottom); if (ax < -6) continue; const off = dx ? Math.max(0, r.top - c.bottom, c.top - r.bottom) : Math.max(0, r.left - c.right, c.left - r.right), mid = dx ? Math.abs((r.top + r.bottom - c.top - c.bottom) / 2) : Math.abs((r.left + r.right - c.left - c.right) / 2), s = Math.max(0, ax) + off * 4 + mid * 0.25; if (s < bs) { bs = s; best = e; } }
    if (!best && dy) best = dy > 0 ? list[0] : list[list.length - 1]; if (dy && /^bw:/.test(best?.dataset.a ?? '')) best = this.el.querySelector('[data-a^="bw:"].on') ?? best; /* up and down reach the chosen time span, wherever the bar stands */ if (best) this.focus(best);
  }
  _nav(k) { // left right up down ok back
    if (!this.name) return; if (this.name === 'map' && this._mapKey(k)) return; if (k === 'left' || k === 'right') { const d = k === 'left' ? -1 : 1; if (this.name === 'boards') return /^bw:/.test(this.cur?.dataset.a) ? this._boardWin(d, true) : this._boardStep(d); } if ((k === 'left' || k === 'right') && /^(races|drifts)$/.test(this.name)) return this._step(k === 'left' ? -1 : 1); if (this.cur?.dataset.look) { if (k === 'left' || k === 'right') return this._lookStep(this.cur, k === 'right' ? 1 : -1); if (k === 'ok') return this._lookBuy(this.cur); } const s = this.cur?.dataset.set; if (this.cur?.dataset.lens !== undefined && (k === 'left' || k === 'right')) return this._lens(k === 'right' ? 3 : -3); if (s && (k === 'left' || k === 'right')) return this._adjust(this.cur, k === 'right' ? 1 : -1);
    if (k === 'back') return this.back(); if (this.name === 'brief') return; if (k === 'ok' && this.cur?.dataset.opp) this._oppSet(this.cur); /* chosen and started with one press */ if (k === 'ok' && this.name === 'boards' && this.cur?.classList.contains('step')) return this._boardStep(1); if (k === 'ok') { if (this.name === 'arcres' && performance.now() - this.openT < 450) return; if (s) return this._adjust(this.cur, 1, true); if (this.cur) this._click(this.cur, true); return; } this.move(k === 'right' ? 1 : k === 'left' ? -1 : 0, k === 'down' ? 1 : k === 'up' ? -1 : 0);
  }
  _click(e, direct) { if (e.dataset.opp && !direct && !e.classList.contains('on')) { this.focus(e, true, true); this._oppSet(e); this.ctx.events.emit('ui', { name: 'move' }); return; } /* the mouse chooses first, a second click starts */ if (e.dataset.sel && !direct && !(e.classList.contains('sel') && /^(races|drifts)$/.test(this.name)) /* the chosen card drives */) { this.focus(e); return; } this.ctx.events.emit('ui', { name: 'ok' }); this.press(e.dataset.a); }
  _input() {
    const K = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'ok', NumpadEnter: 'ok', Space: 'ok', Escape: 'back', Backspace: 'back' };
    addEventListener('keydown', e => { // capture phase: while a screen is open nothing reaches the car
      const boot = document.querySelector('#boot:not(.gone)'); if (boot) { const b = boot.querySelector('button'); if (b && document.activeElement !== b) b.focus(); if (!b) { e.stopImmediatePropagation(); if (!/^F\d/.test(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault(); } return; } // the loading poster covers the menu: no key may press a button nobody sees. After an error it has a button of its own
      if (!this.name && e.repeat && e.code === this.eat) { e.stopImmediatePropagation(); e.preventDefault(); return; } // the key that closed a screen (R, Enter) is not a driving key until it is let go
      if (this.name && e.timeStamp >= this.since && this._field(e)) return; if (!this.name || e.ctrlKey || e.metaKey || e.altKey) return; e.stopImmediatePropagation(); const c = e.code; if (/^F\d/.test(c)) return; e.preventDefault(); if (e.timeStamp < this.since) return; /* pressed before this page was there: a busy browser hands presses over late */ this.eat = c; if (!e.repeat && this._keyArcade(c)) return; if (this.name === 'photo') { if (/^Key[WASDQE]$/.test(c)) { this.keys.add(c); return; } if (c === 'KeyH') return this.act('hide'); if (c === 'KeyO') return this.back(); }
      if (this.name === 'settings' && /^Key[QE]$/.test(c) && !e.repeat) return this._setTab(null, c === 'KeyQ' ? -1 : 1); if (this.name === 'map' && c === 'KeyM') return this.back(); if (this.name === 'map' && /^(Key[WASD]|Equal|Minus|NumpadAdd|NumpadSubtract)$/.test(c)) { this.keys.add(c); this.mapPad = true; return; } if (this.name === 'pause' && c === 'KeyP' && !e.repeat) return this.act('go:report');
      if (this.name === 'map' && !e.repeat) {
        if (c === 'KeyT') return this._moveMode();
        if (c === 'KeyF') return this._flipSpawn();
        if (c === 'Home') return this._mapWide();
      }
      if (c === 'Tab') { const l = [...this.el.querySelectorAll('[data-f]')].filter(e => e.getClientRects().length), i = l.indexOf(this.cur); if (this.name === 'map') this.mapPad = false; return this.focus(l[(i + (e.shiftKey ? -1 : 1) + l.length) % l.length]); } if (K[c] && !(e.repeat && (K[c] === 'ok' || K[c] === 'back'))) this._nav(K[c]);
    }, true);
    addEventListener('keyup', e => { this.keys.delete(e.code); if (e.code === this.eat) this.eat = null; }, true);
    const root = this.ui.root; root.addEventListener('click', e => { const f = e.target.closest?.('[data-f]'); if (!f || !this.name || !this.el.contains(f) || e.timeStamp < this.since) return; if (f.dataset.set || f.dataset.look) return; this._click(f, f.dataset.sel || f.dataset.opp ? false : true); });
    root.addEventListener('pointermove', e => { const f = e.target.closest?.('[data-f]'); if (f && this.name && !f.dataset.sel && f !== this.cur && (e.movementX || e.movementY) && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) this.focus(f, true, true); /* whoever types keeps the field */ });
    root.addEventListener('dblclick', e => { const f = e.target.closest?.('[data-sel]'); if (f && this.name && e.timeStamp >= this.since) this.press(f.dataset.a); });
    root.addEventListener('pointerdown', e => { const r = e.target.closest?.('[data-set]'); if (!r || !this.name || e.timeStamp < this.since) return; this.focus(r, true, true); const sl = e.target.closest('.slide'); if (sl) { const mv = q => { const b = sl.getBoundingClientRect(); this._setFrac(r, Math.min(1, Math.max(0, (q.clientX - b.left) / b.width))); }; mv(e); const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); } else if (e.target.closest('.prev')) this._adjust(r, -1); else if (e.target.closest('.next, .val')) this._adjust(r, 1, true); });
  }
  _pressed() { const o = []; for (const p of navigator.getGamepads?.() ?? []) if (p?.connected) { p.buttons.forEach((b, i) => { if (b.value > 0.5) o[i] = true; }); const [x, y] = p.axes; if (x < -0.6) o[14] = true; if (x > 0.6) o[15] = true; if (y < -0.6) o[12] = true; if (y > 0.6) o[13] = true; break; } return o; }
  update(dt) {
    if (!this.name) return;
    const now = this._pressed();
    if (this.name === 'map') {
      if (now[2] && !this.pad[2]) this._moveMode();
      if (now[3] && !this.pad[3]) this._flipSpawn();
      if (now[4] && !this.pad[4]) this._mapWide();
    }
    const M = { 0: 'ok', 1: 'back', 12: 'up', 13: 'down', 14: 'left', 15: 'right' }; this.rep -= dt; let held = false; if (this.name === 'settings') { const d = now[5] && !this.pad[5] ? 1 : now[4] && !this.pad[4] ? -1 : 0; if (d) { this._setTab(null, d); this.pad = now; return; } } if (this._padArcade(now)) { this.pad = now; return; }
    for (const i in M) { if (!now[i]) continue; const dir = i > 5; if (!this.pad[i]) { this._nav(M[i]); this.rep = 0.4; if (!this.name) break; } else if (dir) { held = true; if (this.rep <= 0) { this._nav(M[i]); this.rep = 0.11; } } } if (now[9] && !this.pad[9] && ['pause', 'map', 'photo'].includes(this.name)) this.back(); void held; this.pad = now; this[`_${this.name}_tick`]?.(dt); this.edges.update();
  }

  // ---------------------------------------------------------------- actions
  /** the chosen drive stays pressed until the city is there */
  _mark() { for (const e of this.el?.querySelectorAll('[data-a]') ?? []) e.classList.toggle('wait', e.dataset.a === this.wanted); }
  _shut(n, x) { return n === 'drive' ? !(this.ui.def(x) && this.ui.open1(this.ui.def(x))) : n === 'job' && !!this.game && !this.game.career.open(this.game.jobs.find(j => j.id === x)); }
  /** a button or key of the player: a drive starts one picture later, so the button is seen as pressed first. Leaving the screen in between cancels it */
  press(a) {
    const [n, x] = (a ?? '').split(':'); if (!DRIVE.test(n) || this.ui.early || this._shut(n, x)) return this.act(a); if (this.due) return; const at = this.name, me = this.due = {}; this.wanted = a; this._mark();
    const go = () => { if (this.due !== me) return; this.due = null; if (this.wanted === a) this.wanted = null; if (this.name === at) this.act(a); if (this.name) this._mark(); }; if (/^(first|drive|roam)$/.test(n) || n === 'crowd' && at === 'main') { const d = this.ui.def(n === 'first' ? 'r01' : x); return this.ui.wipe.run(go, name(d?.name) || t(n === 'crowd' ? 'crowd.t' : 'a.roam'), d?.id); } requestAnimationFrame(() => setTimeout(go)); setTimeout(go, 250); // no pictures come in a hidden tab
  }
  act(a) {
    if (!a) return; const [n, x] = a.split(':');
    if (this.ui.early && (/^(continue|free|job|lesson|trial|offer|cp|retry|first|drive|roam|crowd|google|sv|photo|replay|rerun|again)$/.test(n) || a === 'go:garage' || a === 'go:photo' || a === 'go:report' || a === 'go:map')) { // needs the city: main.js keeps it and starts it by itself; the button answers at once
      if (this._shut(n, x)) return n === 'drive' ? this._actArcade(n, x) : this.cur?.classList.add('nope');
      this.wanted = a; this._mark(); this.ctx.want(() => { this.wanted = null; this.act(a); }, a === 'go:garage' ? ['Garaža se otvara čim grad bude gotov', 'The garage opens as soon as the city is there'] : n === 'continue' ? undefined : this.el?.querySelector(`[data-a="${a}"] b`)?.textContent); /* the name stands in the text that waits for the city */ if (/^(first|drive|roam|crowd|free)$/.test(n)) this.open('brief', n === 'first' ? 'r01' : x, true); return; }
    if (this._actCrowd(n) || this._actOnline(n, x) || this._actChallenge(n) || this._actArcade(n, x)) return; const g = this.game, P = () => { this.close(); };
    switch (n) {
      case 'settab': return this._setTab(x); case 'setmore': return this._setMoreRows();
      case 'go': return this.open(x, undefined, true); case 'back': return this.back(); case 'resume': if (!g?.mode) return this.open('main'); return P();
      case 'continue': case 'free': if (g?.isNew) g.startIntro(); else g?.startFree(); if (!g) { this.ctx.state.paused = false; this.ctx.state.started = true; } return P();
      case 'job': if (g && !g.career.open(g.jobs.find(j => j.id === x))) return this.cur?.classList.add('nope'); if (x === 'proba' ? g?.startIntro() : g?.startJob(x)) P(); return; case 'lesson': if (g?.startLesson(x)) P(); return; case 'trial': if (g?.startTrial(x)) P(); return; case 'retry': g?.retry(); return P(); case 'cp': g?.resume(); return P(); case 'offer': if (g?.startOffer(+x)) P(); return; case 'skipoffer': { const s = g?.career.shiftDone({ ok: false }, { id: g.last.def.id, fines: this.arg?.fines ?? 0, terms: g.last.terms }); return s && s.i < 4 ? this._mount('shift') : this.act('endshift'); }
      case 'endshift': { const r = g?.career.endShift(); if (!r) return this.act('resume'); if (!r.log.length) return g.mode ? this.act('resume') : this.open('main'); return this._mount('settle', r); } case 'buy': if (g?.career.buyUpgrade(x)) this.ctx.events.emit('ui', { name: 'buy' }); else this.ctx.events.emit('toast', { text: t(g?.career.cost(x) === null ? 'up.max' : 'toast.nomoney'), kind: 'warn' }); return this._garageKeep(); case 'cheat': return this._cheatTry(); case 'fix': g?.repair(); return this._garageKeep(); case 'shoot': return this._shoot(); case 'road': P(); this.ctx.events.emit('action', { name: 'reset' }); return; case 'lang': this.ctx.settings.lang = x; setLang(x); this.ui.saveSettings('lang'); return this.refresh(); case 'abort': g?.abort(); return P(); case 'again': g?.newCareer(); return P();
      case 'ch': return this._chAct?.(x); /* the arrival page of a link (menu.js) */
      case 'main': this.ui.crowd?.leave(true); g?.quit(); return this.open('main'); case 'repair': if (g?.repair()) this.refresh(); return; case 'sv': return this.ui.streetView(); case 'photo': return this.open('photo', undefined, true);
      case 'google': this.ctx.mods.google?.toggle?.(); return P(); case 'reload': { const u = new URL(location.href); if (this.drove && u.searchParams.has('drive')) { u.searchParams.delete('drive'); return location.replace(u.href); } /* chosen here: the address no longer says otherwise */ return location.reload(); } case 'list': return this._mount({ jobs: 'jobs', school: 'school', trial: 'trial', shift: 'shift' }[x] ?? 'jobs');
      case 'movecar': return this._moveMode();
      case 'veh': return void this._take(x);
      case 'flipcar': return this._flipSpawn();
      case 'wide': return this._mapWide();
      case 'placecar': if (this.moving && this.game?.moveCar(this.spawn?.pose)) this.close(); return;
      case 'cleardest': g?.setGPS(null); return; case 'me': return this._mapMe(); case 'save': return this.ui.savePhoto(); case 'hide': return this.el.classList.toggle('bare');
    }
  }

  // ---------------------------------------------------------------- main + pause
  _main() { return this.ui.arcadeOn ? this._poster() : this._classic(); }
  /** the old main menu: career, jobs, school, trials, album. Behind the poster it has a way back */
  _classic() {
    const g = this.game, p = g?.profile, sub = this.name === 'classic', row = (a, b, d, cls = '', x = '') => `<button type="button" data-f data-a="${a}" ${x} class="a-row ${cls}"><b class="st">${esc(b)}</b><span>${esc(d)}</span></button>`, mode = (a, k) => row(a, t(`mode.${k}`), t(`mode.${k}.d`)), done = g ? g.jobs.filter(j => p.jobs[j.id]).length : 0, on = p?.played && !g.isNew, k = g?.isNew ? 'first' : 'free';
    return `<div class="a-poster old"><i class="a-dots"></i><i class="a-stripes"></i>${sub ? `<h2 class="st">${esc(t('a.classic'))}</h2>` : '<h1 class="st"><span>Urban</span><span>Jungle</span></h1>'}<p class="a-sub">${esc(t('menu.sub'))}</p>${on ? this._rank() : ''}<nav>${on ? row('continue', t('menu.continue'), t('menu.continue.d', { m: euro(p.money), p: p.points, j: done, n: g.jobs.length }), 'top sm', 'data-first') : row('free', t(`mode.${k}`), t(`mode.${k}.d`), 'top sm', 'data-first')}${g?.isNew ? '' : mode('go:shift', 'shift')}${mode('go:jobs', 'jobs')}${mode('go:school', 'school')}${mode('go:trial', 'trial')}</nav><div class="a-small">${sub ? btn('back', t('back')) : ''}${g?.isNew ? '' : btn('go:garage', t('menu.garage'))}${btn('go:album', t('menu.album'))}${sub ? '' : `${btn('go:settings', t('menu.settings'))}${btn('go:controls', t('menu.controls'))}${btn('go:credits', t('menu.credits'))}<span>${['hr', 'en'].map(l => btn(`lang:${l}`, l.toUpperCase(), getLang() === l ? 'on' : '', `lang="${l}"`)).join('')}</span>`}</div>${this.ui.touchOnly ? `<p class="need">${esc(t('menu.need'))}</p>` : ''}</div><p class="attrib">© OpenStreetMap contributors</p>`;
  }
  get _air() { return this.ctx.mods.vehicle?.state?.flying === true; }
  /** what to move in: only in free roam. The chosen one carries on right away */
  _vehicle() {
    const air = this._air, one = (k, on) => pbtn(`veh:${k}`, `${VEH[k]}<b class="st">${esc(t(`veh.${k}`))}</b>${on ? '' : `<span>${esc(t(`veh.${k}.d`))}</span>`}${on ? `<em>${esc(t('veh.now'))}</em>` : ''}`, `p-row p-veh${on ? ' on' : ''}`, on ? 'data-first' : '');
    return `<div class="p-panel p-pause"><header class="p-head"><small class="st">${esc(t('mode.free'))}</small><h2 class="st">${esc(t('pause.vehicle'))}</h2></header><div class="p-body"><nav class="p-rows p-vehs">${one('car', !air)}${one('heli', air)}</nav><p class="why">${esc(t(byThumb() ? 'veh.how.th' : 'veh.how'))}</p></div><footer class="p-foot">${pbtn('back', `${this._key('Esc', 'B')} ${esc(t('back'))}`, 'p-btn')}</footer></div>`;
  }
  async _take(k) {
    const V = this.ctx.mods.vehicle; if (k === 'car') { V.land(); return this.close(); } if (this._air) return this.close(); if (this.flyT) return; this.flyT = true; this.cur?.classList.add('wait'); let r = 'no'; try { r = await V.fly(); } finally { this.flyT = false; }
    if (this.name !== 'vehicle') { if (r === 'ok' && !this.game?.canFly) V.land(); return; } this.cur?.classList.remove('wait'); if (r === 'ok') return this.close(); this.cur?.classList.add('nope'); this.ctx.events.emit('toast', { text: t(r === 'roof' ? 'veh.roof' : 'veh.no'), kind: 'warn' }); const w = this.el?.querySelector('.why'); if (w) w.textContent = t(r === 'roof' ? 'veh.roof' : 'veh.no');
  }
  /** pause of free drive or of a task: the way on and the places to go as rows, the rest in two columns */
  _pause() {
    if (this.arc?.session) return this._arcpause(); const g = this.game, w = g?.rules.info?.edge.name, m = g?.mission, h = m ? t(`${m.def.ns}.${m.id}.t`) : w || t('mode.free'), row = (a, k, right = '', x = '') => pbtn(a, `<b class="st">${esc(t(k))}</b>${right}`, 'p-row', x), key = (a, b) => { const k = this._key(a, b); return k ? `<em>${k}</em>` : ''; }, sum = k => `<em class="st">${this._sum(k)}<small>/${this._of(k)}</small></em>`, more = a => pbtn(a[0], esc(t(a[1])), 'p-btn');
    const rows = [row('resume', 'pause.resume', key('Esc', 'Menu'), 'data-first'), ...(m ? [row('retry', 'retry'), row('abort', 'pause.abort')] : this.ui.arcadeOn ? [row('go:races', 'a.races', sum('race')), row('go:drifts', 'a.drifts', sum('drift'))] : []), row('go:map', 'pause.map'), ...(g?.canFly ? [row('go:vehicle', 'pause.vehicle', `<em>${esc(t(this._air ? 'veh.heli' : 'veh.car'))}</em>`)] : []), ...(!m && this.ui.crowd?.next ? [pbtn(this.game.racing ? 'uncrowd' : 'crowd', `<b class="st">${esc(this.game.racing ? t('crowd.quit') : t('crowd.t'))}</b>${this.game.racing ? '' : `<em>${esc(this.ui.crowd.wish ? t('crowd.leave') : t('crowd.join'))}</em>`}`, 'p-row')] : []), ...(m ? [] : [row('go:garage', 'menu.garage')]), row('go:report', 'pause.report', key('P', '')), row('photo', 'pause.photo', key('O', ''))];
    const rest = [...(m ? [] : [['go:shift', 'mode.shift'], ['go:jobs', 'mode.jobs'], ['go:school', 'mode.school'], ['go:trial', 'mode.trial'], ['go:album', 'menu.album']]), ['go:settings', 'menu.settings'], ['go:controls', 'menu.controls'], ...(this._air ? [] : [['road', 'ctl.reset']]), ['sv', 'pause.sv'], ...(this.ctx.mods.google?.available ? [['google', 'pause.google']] : [])];
    return `<div class="p-panel p-pause"><header class="p-head"><small class="st">${esc(t('pause.t'))}${m || !w ? '' : `, ${esc(t('mode.free'))}`}</small><h2 class="st ${h.length > 22 ? 'xs' : h.length > 14 ? 'sm' : ''}">${esc(h)}</h2></header><div class="p-body"><nav class="p-rows">${rows.join('')}${row('main', 'pause.menu')}</nav><nav class="p-small">${rest.map(more).join('')}</nav></div><footer class="p-foot"><p class="attrib">© OpenStreetMap contributors</p></footer></div>`;
  }
  _sheet(title, body, foot = '', cls = '') { return `<div class="a-sheet a-page ${cls}"><i class="a-stripes"></i><header><h2 class="st">${esc(title)}</h2><button type="button" data-f data-a="back" class="a-btn">${this._key('Esc', 'B')} ${esc(t('back'))}</button></header><div class="body">${body}</div>${foot ? `<footer>${foot}</footer>` : ''}</div>`; }

  // ---------------------------------------------------------------- jobs, school, trials share one layout
  _pick(kind) {
    const g = this.game, list = kind === 'jobs' ? g.jobs : kind === 'school' ? g.lessons : g.trials, act = { jobs: 'job', school: 'lesson', trial: 'trial' }[kind], P = g.profile, cur = this.sel[kind] ?? list.find(l => (kind !== 'jobs' || g.career.open(l)) && !P[kind === 'school' ? 'lessons' : kind === 'trial' ? 'trials' : 'jobs'][l.id])?.id ?? list[0]?.id;
    const side = l => kind === 'jobs' ? (!g.career.open(l) ? '<i class="lock"></i>' : P.jobs[l.id] ? stars(P.jobs[l.id].stars) : `<em class="st">${euro(l.pay)}</em>`) : kind === 'school' ? `<i class="tick ${P.lessons[l.id] ? 'on' : ''}"></i>` : P.trials[l.id] ? disc(P.trials[l.id].medal) : '';
    return this._sheet(t(`mode.${kind}`), `<div class="rows" role="listbox">${list.map((l, i) => `<button type="button" data-f data-sel="${l.id}" data-a="${act}:${l.id}" ${l.id === cur ? 'data-first' : ''} class="a-pick ${kind === 'jobs' && !g.career.open(l) ? 'shut' : ''}"><small class="st">${String(i + 1).padStart(2, '0')}</small><b>${esc(t(`${l.ns}.${l.id}.t`))}</b>${side(l)}</button>`).join('')}</div><div class="detail"></div>`, '', 'two') + '<p class="attrib">© OpenStreetMap contributors</p>';
  }
  _jobs() { return this._pick('jobs'); } _school() { return this._pick('school'); } _trial() { return this._pick('trial'); }
  _select(id) {
    if (this.name === 'races' || this.name === 'drifts') return this._track(id);
    const kind = this.name, g = this.game, box = this.el?.querySelector('.detail'); if (!box || !g) return; const list = kind === 'jobs' ? g.jobs : kind === 'school' ? g.lessons : g.trials, l = list.find(q => q.id === id); if (!l || this._shown === `${id}${this.el.dataset.k}`) return; this.sel[kind] = id; const P = g.profile, cell = (k, v) => `<div><dt>${esc(t(k))}</dt><dd class="${k === 'mis.len' ? 'u' : 'st'}">${esc(v)}</dd></div>`;
    for (const e of this.el.querySelectorAll('.a-pick')) e.classList.toggle('sel', e.dataset.sel === id); let dl = '', li = []; const best = kind === 'jobs' ? P.jobs[id] : P.trials[id];
    if (kind === 'jobs') { dl = cell('mis.pay', euro(l.pay)) + cell('mis.len', dist(l.length)) + cell('mis.target', clock(l.target)) + cell('mis.limit', clock(l.limit)); if (l.cap) li.push(t('mis.cap', { n: l.cap })); if (l.fresh) li.push(t('mis.fresh')); if (l.cargo) li.push(t(l.pax ? 'mis.pax' : 'mis.cargo')); if (l.noImpact) li.push(t('mis.noimpact')); if (l.lights) li.push(t('mis.lights')); if (l.clean) li.push(t('mis.clean')); li.unshift(t(`dis.${l.d}`)); }
    else if (kind === 'trial') dl = cell('mis.len', dist(l.length)) + cell('mis.medal.g', clock(l.gold)) + cell('mis.medal.s', clock(l.silver)) + cell('mis.medal.b', clock(l.bronze)); else li.push(t(`les.${id}.c`));
    box.innerHTML = `<div class="sketch"><canvas></canvas></div><h3 class="st">${esc(t(`${l.ns}.${id}.t`))}</h3><p>${esc(t(`${l.ns}.${id}.b`))}</p>${li.length ? `<ul class="tags">${li.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}${dl ? `<dl>${dl}</dl>` : ''}<p class="a-load" data-load></p><div class="a-foot">${kind !== 'school' ? `<span>${esc(t('mis.best'))}: <b>${best ? (kind === 'jobs' ? `${euro(best.pay)}, ${clock(best.time)}` : lap(best.time)) : t('mis.never')}</b></span>` : '<span></span>'}${kind === 'jobs' && !g.career.open(l) ? `<b class="shutnote"><i class="lock"></i>${esc(t('rank.locked', { r: t(`rank.${l.lvl}`) }))}</b>` : btn(`${{ jobs: 'job', school: 'lesson', trial: 'trial' }[kind]}:${id}`, t('start'), 'go st')}</div>${kind === 'jobs' && best ? `<ul class="goals mini">${['goal.time', 'goal.clean', 'gust'].map((k, i) => `<li class="${(P.goals[id] ?? 0) & (1 << i) ? 'on' : ''}"><i></i><span>${esc(t(k))}${i === 2 ? ` ${l.gust}` : ''}</span></li>`).join('')}</ul>` : ''}`; this._sketch(box.querySelector('canvas'), l);
  }
  _sketch(cv, l) {
    const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, devicePixelRatio || 1); if (!w || !h) return; cv.width = w * dpr; cv.height = h * dpr; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const add = (x, z) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }; l.stages.forEach(s => add(s.x, s.z)); for (const r of l.routes) for (let i = 0; i < r.n; i += 4) add(r.p[i * 3], r.p[i * 3 + 2]);
    const px = Math.min(1.6, (w - 70) / Math.max(60, x1 - x0), (h - 56) / Math.max(60, z1 - z0)), v = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, px }, g = cv.getContext('2d'), M = this.ui.map; M.draw(g, w, h, v, { fast: true, labels: false, dpr }); const X = x => (x - v.x) * px + w / 2, Z = z => (z - v.z) * px + h / 2; for (const r of l.routes) M.line(g, { ...r, i: 0 }, X, Z, 4.5);
    l.stages.forEach((s, i) => M.pin(g, X(s.x), Z(s.z), { kind: i === l.stages.length - 1 && i ? 'target' : i ? 'next' : 'from' }, 0.95, false));
  }

  _credits() { return this._sheet(t('menu.credits'), `<dl class="cred">${['map', 'dem', 'tex', 'ppl', 'lib', 'old', 'net'].map(k => `<div><dt>${esc(t(`cr.${k}`))}</dt><dd>${esc(t(`cr.${k}.d`))}</dd></div>`).join('')}</dl><p class="lead">${esc(t('cr.note'))}</p><p class="hint">${esc(t('cr.release', { n: this.ui.release ?? 'dev' }))}</p>`, '', 'narrow'); }
  _controls() {
    if (byThumb()) return this._sheet(t('menu.controls'), `<table><tbody>${['steer', 'gas', 'brake', 'hand', 'again', 'more', 'look', 'map'].map(k => `<tr><td>${esc(t(`tc.${k}`))}</td><td>${esc(t(`tc.${k}.d`))}</td></tr>`).join('')}<tr class="sect"><th colspan="2" class="st">${esc(t('ctl.h.t'))}</th></tr>${['air', 'airup'].map(k => `<tr><td>${esc(t(`tc.${k}`))}</td><td>${esc(t(`tc.${k}.d`))}</td></tr>`).join('')}</tbody></table>`);
    const free = this.ctx.settings.handling !== 'classic', R = [['drive', 'key.arrows', 'key.sticks'], ['rev', 'key.hold', 'LT'], ['hand', 'key.space', 'A'], ...(free && CAR !== 'real' ? [['a.boost', 'key.shift', 'X']] : []), ['gears', 'key.dotcomma', 'RB, LB'], ['gears2', 'Page Up, Page Down', ''], ['cam', 'C', 'Y'], ['back', 'B', 'R3'], ['lights', 'L', 'key.dpadu'], ['ind', 'Q, E', 'key.dpadlr'], ['haz', 'X', ''], ['wip', 'T', 'key.dpadd'], ['horn', 'H', free && CAR !== 'real' ? '' : 'X'], ['radio', 'N', ''], ['crowd', 'J', ''], ['use', 'F', 'B'], ['answer', '1, 2', 'LB, RB'], ['reset', 'R', 'key.l3'], ['map', 'M', 'View'], ['report', 'P', ''], ['photo', 'O', ''], ['sv', 'V', ''], ...(this.ctx.mods.google?.available ? [['google', 'G', '']] : []), ['pause', 'Esc', 'Menu']], k = s => s.startsWith('key.') ? t(s) : s;
    const part = (h, L) => `${h ? `<tr class="sect"><th colspan="3" class="st">${esc(t(h))}</th></tr>` : ''}${L.map(([a, b, c]) => `<tr><td>${esc(t(`ctl.${a}`))}</td><td>${b ? k(b).split(', ').map(x => `<kbd>${esc(x)}</kbd>`).join(' ') : ''}</td><td>${c ? k(c).split(', ').map(x => `<kbd>${esc(x)}</kbd>`).join(' ') : ''}</td></tr>`).join('')}`;
    return this._sheet(t('menu.controls'), `${CAR !== 'real' && free || !(GRIP && CAR === 'real') && this.ui.arcadeOn ? `<p class="hint">${esc(t('ctl.sticky'))}</p>` : ''}<table><thead><tr><th></th><th>${esc(t('ctl.key'))}</th><th>${esc(t('ctl.pad'))}</th></tr></thead><tbody>${this.ui.arcadeOn ? part('ctl.a.t', [['drive', 'key.arrows', 'key.sticks'], ['a.hand', 'key.space', 'A'], ...(CAR !== 'real' ? [['a.boost', 'key.shift', 'X']] : GRIP ? [] : [['a.boostd', 'key.shift', 'X']]), ['a.back', 'key.rtap', 'key.viewtap'], ['a.again', 'key.rhold', 'key.viewhold'], ['cam', 'C', 'Y'], ['back', 'B', 'R3'], ['report', 'P', ''], ['pause', 'Esc', 'Menu']]) : ''}${this.ui.arcadeOn && has('ctl.s.t') ? part('ctl.s.t', GRIP && CAR === 'real' ? [['g.start', 'key.space', 'A'], ['g.hold', 'W', 'RT'], ['g.steer', 'A, D', 'LS']] : [['s.hold', 'W, S', 'RT, LT'], ['s.tap', 'A, D', 'LS'], ['s.swing', 'A, D', 'LS'], ['s.let', '', '']]) : ''}${part(this.ui.arcadeOn ? 'ctl.b.t' : '', R)}${part('ctl.h.t', [['h.ahead', 'W, S', 'LS'], ['h.turn', 'A, D', 'LS'], ['h.up', 'key.space', 'RT'], ['h.down', 'key.shift', 'LT'], ['h.side', 'Q, E', 'LB, RB'], ['cam', 'C', 'Y'], ['lights', 'L', 'key.dpadu']])}</tbody></table>`);
  }

  // ---------------------------------------------------------------- settings
  _defs() {
    const real = this._drive() === 'real';
    const env = this.ctx.mods.environment, W = this.ui.wish, wish = (k, f, v) => { if (this.ui.early) W[k] = v; env?.[f]?.(v); }, pct = v => `${Math.round(v * 100)} %`; return {
      quality: { o: PHONE ? ['low', 'phone', 'medium', 'high', 'ultra'] /* 'phone' is no level of its own: core/device.js takes it for 'automatic' */ : ['low', 'medium', 'high', 'ultra'], l: v => (!PHONE && RUN.auto && v === RUN.name && !this.ctx.settings.quality ? `${t('q.auto')}: ` : '') + t(`q.${v}`), d: this._level() }, dynamicRes: { o: [true, false], d: true }, msaa: { o: [0, 2], l: v => v ? `${v}x` : t('off'), d: this.ctx.quality.msaa ?? 0, no: this.ctx.quality.post === false }, fov: { r: [50, 95, 1], l: v => `${v}°`, d: 62 }, gearbox: { o: ['auto', 'manual'], l: v => t(`gb.${v}`), d: 'auto' }, assists: { o: [true, false], d: true, ...(real && !this._on('assists') ? { h: 'assists.rd' } : {}) }, lineHelp: { o: [0, 0.3, 1], l: v => t(`lh.${v <= 0 ? 0 : v < 0.65 ? 1 : 3}`), d: 0 }, driftHelp: { o: [0, 0.5, 1], l: v => t(`dh.${v <= 0 ? 0 : v < 0.75 ? 1 : 2}`), d: 1 }, rules: { o: ['full', 'soft', 'off'], l: v => t(`ru.${v}`), d: 'off' }, rumble: { o: [true, false], d: true },
      'volume.master': { r: [0, 1, 0.05], l: pct, d: 0.85, k: 'master' }, 'volume.engine': { r: [0, 1, 0.05], l: pct, d: 0.85, k: 'engine' }, 'volume.world': { r: [0, 1, 0.05], l: pct, d: 0.85, k: 'worldvol' }, 'volume.ui': { r: [0, 1, 0.05], l: pct, d: 0.7, k: 'uivol' }, 'volume.music': { r: [0, 1, 0.05], l: pct, d: 0.6, k: 'music' }, radio: { o: [0, 1, 2, 3], l: v => this.ui.station(v), d: 0 },
      time: { r: [0, 23.75, 0.25], l: hour, live: true, get: () => W.time ?? env?.time ?? 17, set: v => wish('time', 'setTime', v) }, freezeTime: { o: [true, false], d: false, k: 'freeze' }, weather: { o: ['vedro', 'oblačno', 'kiša', 'lokve', 'bura', 'magla', 'oluja'], l: v => t(`w.${v}`), live: true, get: () => W.weather ?? env?.weather ?? 'vedro', set: v => wish('weather', 'setWeather', v) },
      units: { o: ['kmh', 'mph'], l: v => t(`un.${v}`), d: 'kmh' }, minimap: { o: [true, false], d: true }, life: { o: ['off', 'few', 'normal', 'many'], l: v => t(`life.${v}`), d: 'normal', h: 'life.d' }, others: { o: [true, false], d: true, h: 'others.d' }, routeline: { o: [true, false], d: true }, hudscale: { r: [0.8, 1.4, 0.05], l: pct, d: 1 }, uiscale: { r: [0.85, 1.35, 0.05], l: pct, d: 1 }, colors: { o: ['std', 'rg', 'by'], l: v => t(`cb.${v}`), d: 'std' }, contrast: { o: [true, false], d: false }, ghost: { o: [true, false], d: true }, gentleBrake: { o: [true, false], d: true }, steerHelp: { r: [0, 1, 0.1], l: v => v ? pct(v) : t('off'), d: 0.4, ...(real ? { k: 'steerHelp.r', h: 'steerHelp.rd' } : {}) }, drive: { o: ['real', 'city', 'old'], l: v => t(`dr.${v}`), h: `drive.${this._car()}${GRIP ? '' : '.v'}`, live: true, get: () => this._car(), set: v => { const s = this.ctx.settings; s.drive = this.drove = v === 'old' ? 'old' : 'real'; s.handling = v === 'city' ? 'classic' : 'arcade'; this.ui.saveSettings('handling'); } }, reducedMotion: { o: [true, false], d: false }, lookSens: { r: [0.3, 2, 0.1], l: pct, d: 1 }, invertLook: { o: [true, false], d: false }, lookIntoTurn: { o: [true, false], d: true }, motionBlur: { r: [0, 1, 0.1], l: v => v ? pct(v) : t('off'), d: 1 }, handling: { o: ['arcade', 'classic'], l: v => t(real && v === 'arcade' ? 'hd.real' : `hd.${v}`), d: 'arcade', ...(real ? { h: 'handling.rd' } : {}) }, arcadeGhosts: { o: ['both', 'mine', 'nevia', 'none'], l: v => t(`gh.${v}`), d: 'both' }, neviaFull: { o: [true, false], d: false }, unlockAll: { o: [true, false], d: false }, lang: { o: ['hr', 'en'], l: v => ({ hr: 'Hrvatski', en: 'English' }[v]), d: 'hr' },
    };
  }
  /** the car chosen for the city and the races: 'real', or 'old' for the arcade car, which saves nothing. An address with ?drive= wins until it is changed here; it is used from the next loading on */
  _drive() { const link = /[?&]drive=(real|old)\b/.exec(location.search)?.[1]; return this.drove ?? link ?? (this.ctx.settings.drive === 'old' ? 'old' : 'real'); }
  /** one choice for both settings: 'real', 'city' = realistic in races and drift, classic in the city, or 'old' */
  _car() { return this._drive() === 'old' ? 'old' : this.ctx.settings.handling === 'classic' ? 'city' : 'real'; }
  /** the level that runs now, as the settings name it */
  _level() { return this.ctx.quality.finish ? 'phone' : this.ctx.quality.name ?? 'high'; }
  /** what waits for the next loading, in words, or '' */
  _wait() { const s = this.ctx.settings, o = []; if (s.quality && s.quality !== this._level()) o.push(t('set.reload.d')); if (this._drive() !== (CAR === 'real' ? 'real' : 'old')) o.push(t('set.reload.drive')); return o.join(' '); }
  _on(k) { return get(this.ctx.settings, k) !== false; }
  _val(k) { const d = this._defs()[k]; return d.get ? d.get() : get(this.ctx.settings, k) ?? d.d; }
  _row(k) { const d = this._defs()[k], lab = t(`set.${d.k ?? k}`); return `<div class="set ${d.no ? 'shut' : ''}" ${d.no ? 'aria-disabled="true"' : ''} data-f data-set="${k}" tabindex="-1"><span>${esc(lab)}</span>${d.r ? '<div class="slide"><i></i></div><b class="val"></b>' : '<div class="cyc"><button type="button" tabindex="-1" class="prev" aria-label="-"></button><b class="val"></b><button type="button" tabindex="-1" class="next" aria-label="+"></button></div>'}</div>${d.h || /^(drive|handling|steerHelp|lineHelp|driftHelp|neviaFull)$/.test(k) ? `<p class="hint">${esc(t(`set.${d.h ?? `${k}.d`}`))}</p>` : ''}${d.no ? `<p class="hint">${esc(t(`set.${k}.no`))}</p>` : ''}`; }
  _paintRow(r) { const k = r.dataset.set, d = this._defs()[k], v = this._val(k); r.querySelector('.val').innerHTML = `${d.chip ? `<i class="chip" style="background:${v}"></i>` : ''}${esc(d.no ? t('off') : d.l ? d.l(v) : t(v ? 'on' : 'off'))}`; if (d.r) r.querySelector('.slide i').style.width = `${(v - d.r[0]) / (d.r[1] - d.r[0]) * 100}%`; }
  _adjust(r, dir, wrap) { const k = r.dataset.set, d = this._defs()[k], v = this._val(k); let n; if (d.r) { n = Math.min(d.r[1], Math.max(d.r[0], v + dir * d.r[2] * (k === 'time' ? 2 : 1))); if (wrap && dir > 0 && v >= d.r[1]) n = d.r[0]; } else { const i = Math.max(0, d.o.indexOf(v)) + dir; n = d.o[(i + d.o.length) % d.o.length]; } this._apply(r, k, n); }
  _setFrac(r, f) { const k = r.dataset.set, d = this._defs()[k]; if (!d.r) return; this._apply(r, k, d.r[0] + Math.round(f * (d.r[1] - d.r[0]) / d.r[2]) * d.r[2]); }
  _apply(r, k, v) {
    const d = this._defs()[k]; if (d.no) { r.classList.remove('nope'); void r.offsetWidth; r.classList.add('nope'); return; } if (typeof v === 'number') v = +v.toFixed(3); if (d.set) d.set(v); if (!d.live) put(this.ctx.settings, k, v); if (k === 'lang') setLang(v); this.ui.saveSettings(k); this._paintRow(r); this.ctx.events.emit('ui', { name: 'move' }); if (k === 'lang') this.refresh(); if (k === 'drive' || k === 'assists' && this._drive() === 'real') { const y = this.el.querySelector('.body')?.scrollTop ?? 0; this.refresh(); const b = this.el.querySelector('.body'); if (b) b.scrollTop = y; if (this.cur) this.edges.show(this.cur); } /* the texts of its neighbours change; the page stays where it is */ if (k === 'quality') { const w = this._wait(), b = this.el.querySelector('.reload'); b.hidden = !w; b.firstElementChild.textContent = w; }
  }
  _settings_on() { this._netName(); }
  _settings() {
    const D = this._defs(), real = this._drive() === 'real', back = `<button type="button" data-f data-a="back" class="p-btn">${this._key('Esc', 'B')} ${esc(t('back'))}</button>`;
    const skip = k => k === 'lineHelp' && !real || k === 'driftHelp' && !(real && GRIP) || /^(neviaFull|unlockAll)$/.test(k) && !this.ui.arcadeOn, hint = k => [D[k].h || /^(drive|handling|steerHelp|lineHelp|driftHelp|neviaFull)$/.test(k) ? t(`set.${D[k].h ?? `${k}.d`}`) : '', D[k].no ? t(`set.${k}.no`) : ''].filter(Boolean).join(' ');
    return settings({ tab: this.setTab ??= SET_TABS[0], more: !!this.setMore, defs: D, skip, hint, wait: this._wait(), extra: this._netSection(), keys: [this._key('Q', 'LB'), this._key('E', 'RB')], back });
  }
  /** another tab, or the technical rows. The keys stay where they were: on the tab, or in the rows */
  _setTab(k, d = 0) { const tab = /^settab:/.test(this.cur?.dataset.a ?? ''); this.setTab = k ?? SET_TABS[(SET_TABS.indexOf(this.setTab) + d + SET_TABS.length) % SET_TABS.length]; this.setMore = false; this.ctx.events.emit('ui', { name: 'move' }); this._mount('settings', this.arg); if (tab || k) this.focus(this.el.querySelector(`[data-a="settab:${this.setTab}"]`), true); }
  _setMoreRows() { this.setMore = !this.setMore; const n = this.el.querySelectorAll('[data-set]').length; this._mount('settings', this.arg); this.focus(this.setMore ? this.el.querySelectorAll('[data-set]')[n] : this.el.querySelector('[data-a=setmore]'), true);
  }

  // ---------------------------------------------------------------- result, game over
  _over(r) { const b = r?.reason === 'bank'; return `<div class="a-sheet a-tk"><i class="a-stripes"></i><header class="red"><b class="st">${esc(t(b ? 'over.bank.t' : 'over.t'))}</b></header><div class="in">${b ? '' : `<div class="pips big">${'<i class="on"></i>'.repeat(12)}</div>`}<p class="why ok">${esc(t(b ? 'over.bank.d' : 'over.d'))}</p><p>${esc(t('over.keep'))}</p></div><footer>${btn('again', t('over.again'), 'go st', 'data-first')}${btn('main', t('pause.menu'))}</footer></div>`; }

  // ---------------------------------------------------------------- full map
  _map() {
    const m = this.game?.mission, move = this.game?.canMoveCar;
    return `<canvas class="big"></canvas>
      <div class="mapbar"><i class="a-stripes"></i><h2 class="st">${esc(t('map.t'))}</h2>
      <span>${esc(t(m ? 'map.busy' : 'map.help'))}</span>
      <div>${btn('me', t('map.me'))}${m ? '' : btn('cleardest', t('map.clear'))}
      ${move ? btn('movecar', t('map.move'), 'go', 'aria-pressed="false" aria-keyshortcuts="T"') : ''}
      ${btn('back', t('close'), '', 'data-first')}</div></div>
      <ul class="legend">${['fuel', 'shop', 'lm', 'dest'].map(k => `<li><i class="k-${k}"></i>${esc(t(`map.k.${k}`))}</li>`).join('')}</ul>
      <div class="cross"></div><p class="attrib">© OpenStreetMap contributors</p>
      ${move ? `<div class="spawn-pin" hidden><i></i></div>
      <div class="map-move" hidden>
        <div aria-live="polite"><small></small><strong></strong></div>
        ${btn('wide', t('map.wide'), '', 'aria-keyshortcuts="Home"')}
        ${btn('flipcar', t('map.flip'), '', 'aria-keyshortcuts="F"')}
        ${btn('placecar', t('map.place'), 'go')}
      </div>` : ''}`;
  }
  _moveMode() {
    if (!this.game?.canMoveCar) return;
    this.moving = !this.moving;
    this.spawn = null;
    this.mapPad = this.moving;
    const b = this.el.querySelector('[data-a="movecar"]');
    b.textContent = t(this.moving ? 'map.cancel' : 'map.move');
    b.setAttribute('aria-pressed', String(this.moving));
    this.el.querySelector('.mapbar span').textContent = t(this.moving ? 'map.pick' : 'map.help');
    this.el.querySelector('.map-move').hidden = !this.moving;
    this.el.querySelector('.legend').hidden = this.moving;
    this.el.querySelector('.cross').classList.toggle('on', this.mapPad);
    this.focus(b, true);
    this._spawnPreview();
  }
  _mapWide() {
    const m = this.ctx.mods.expansion?.map.bounds ?? this.ui.map.m;
    this.view.x = (m.x0 + m.x1) / 2;
    this.view.z = (m.z0 + m.z1) / 2;
    const h = innerHeight - this.el.querySelector('.mapbar').offsetHeight - (this.el.querySelector('.map-move')?.offsetHeight || 0);
    this.view.px = Math.max(.001, .91 * Math.min(innerWidth / (m.x1 - m.x0), h / (m.z1 - m.z0)));
    this._mapDraw();
  }
  _pickRoad(p) {
    if (!this.moving) { this.game?.setGPS?.(p); this._mapDraw(); return; }
    this.spawn = findMapPose(this.ctx, p.x, p.z, this.game.v.heading, Math.min(60, Math.max(9, 15 / this.view.px)));
    this.mapPad = !this.spawn;
    this.el.querySelector('.cross').classList.toggle('on', this.mapPad);
    this._spawnPreview(!this.spawn);
    if (this.spawn) this.focus(this.el.querySelector('[data-a="placecar"]'), true);
  }
  _flipSpawn() {
    if (!this.spawn?.reverse) return;
    const s = this.spawn;
    [s.pose, s.reverse] = [s.reverse, s.pose];
    this._spawnPreview();
    this.focus(this.el.querySelector('[data-a="placecar"]'), true);
  }
  _spawnPreview(miss = false) {
    const bar = this.el.querySelector('.map-move'), s = this.spawn;
    bar.querySelector('[data-a="placecar"]').hidden = !s;
    bar.querySelector('[data-a="flipcar"]').hidden = !s?.reverse;
    bar.querySelector('small').textContent = s ? Math.round(s.pose.heading) % 360 + '° · ' + (s.reverse ? t('map.both') : t('map.fixed')) : t('map.move');
    bar.querySelector('strong').textContent = s ? (s.name || t('hud.unnamed')) : t(miss ? 'map.unsafe' : 'map.choose');
    this._spawnPin();
  }
  _spawnPin() {
    const pin = this.el.querySelector('.spawn-pin');
    if (!pin) return;
    const p = this.spawn?.pose, v = this.view;
    pin.hidden = !p;
    if (p) {
      pin.style.left = innerWidth / 2 + (p.x - v.x) * v.px + 'px';
      pin.style.top = innerHeight / 2 + (p.z - v.z) * v.px + 'px';
      pin.style.transform = 'translate(-50%, -50%) rotate(' + p.heading + 'deg)';
    }
  }
  _map_off() { this.spawn = null; this.moving = false; this.cv = null; }
  _map_on() {
    const cv = this.cv = this.el.querySelector('canvas'), v = this.ctx.mods.vehicle?.state; this.view = { x: v?.pos.x ?? 0, z: v?.pos.z ?? 0, px: Math.max(0.9, innerWidth / 1500) }; this.mapPad = false; let d = null; this.full = 0;
    /* one finger or the mouse moves the map, two fingers zoom and move it; a short touch without moving sets the destination */ const F = new Map(), hold = tap => { const L = [...F.values()], n = L.length; d = n ? { x: L.reduce((a, q) => a + q.x, 0) / n, y: L.reduce((a, q) => a + q.y, 0) / n, w: n > 1 ? Math.hypot(L[0].x - L[1].x, L[0].y - L[1].y) : 0, m: tap ? 0 : 99, sx: L[0].x, sy: L[0].y } : null; };
    cv.addEventListener('pointerdown', e => { try { cv.setPointerCapture(e.pointerId); } catch { /* already gone */ } if (F.size > 1) return; F.set(e.pointerId, { x: e.clientX, y: e.clientY, far: e.pointerType === 'touch' ? 10 : 4 }); hold(F.size === 1); this.mapPad = false; });
    cv.addEventListener('pointermove', e => { const q = F.get(e.pointerId); if (!q || !d) return; q.x = e.clientX; q.y = e.clientY; const was = d; if (F.size === 1) { was.m = Math.max(was.m, Math.hypot(q.x - was.sx, q.y - was.sy)); if (was.m <= q.far) return; } hold(false); d.m = Math.max(was.m, 11); d.sx = was.sx; d.sy = was.sy; this.view.x -= (d.x - was.x) / this.view.px; this.view.z -= (d.y - was.y) / this.view.px; if (d.w > 8 && was.w > 8) this._zoom(d.w / was.w, d.x, d.y); else this._mapDraw(true); });
    const up = e => { const q = F.get(e.pointerId); if (!q) return; F.delete(e.pointerId); if (F.size) return hold(false); if (e.type === 'pointerup' && d && d.m <= q.far) { this._pickRoad(this.ui.map.toWorld(e.clientX, e.clientY, innerWidth, innerHeight, this.view)); } d = null; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('wheel', e => { e.preventDefault(); this._zoom(Math.exp(-e.deltaY * 0.0014), e.clientX, e.clientY); }, { passive: false }); this._mapDraw();
  }
  _zoom(k, cx = innerWidth / 2, cy = innerHeight / 2) { const M = this.ui.map, a = M.toWorld(cx, cy, innerWidth, innerHeight, this.view); this.view.px = Math.min(6, Math.max((this.ctx.mods.expansion ? Math.min(innerWidth / 24700, innerHeight / 18000) : Math.min(innerWidth / M.W, innerHeight / M.H)) * 0.95, this.view.px * k)); const b = M.toWorld(cx, cy, innerWidth, innerHeight, this.view); this.view.x += a.x - b.x; this.view.z += a.z - b.z; this._mapDraw(true); }
  _mapMe() { const v = this.ctx.mods.vehicle?.state; if (v) { this.view.x = v.pos.x; this.view.z = v.pos.z; this._mapDraw(); } }
  _mapKey(k) {
    if (k === 'back') {
      if (!this.moving) return false;
      this._moveMode(); return true;
    }
    if (k === 'ok') {
      if (!this.mapPad && this.cur?.classList.contains('a-btn')) return false;
      this._pickRoad(this.view); return true;
    }
    const o = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[k];
    this.mapPad = true;
    this.el.querySelector('.cross').classList.add('on');
    if (o) { this.view.x += o[0] * 60 / this.view.px; this.view.z += o[1] * 60 / this.view.px; this._mapDraw(true); }
    return true;
  }
  _mapDraw(fast) { const cv = this.cv; if (!cv) return; const w = innerWidth, h = innerHeight, dpr = Math.min(2, devicePixelRatio || 1), M = this.ui.map; if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); } if (cv.height !== Math.round(h * dpr)) cv.height = Math.round(h * dpr); const V = this.view, bounds = this.ctx.mods.expansion?.map.bounds ?? M.m; V.x = Math.min(bounds.x1, Math.max(bounds.x0, V.x)); V.z = Math.min(bounds.z1, Math.max(bounds.z0, V.z)); const v = this.ctx.mods.vehicle?.state; M.draw(cv.getContext('2d'), w, h, V, { fast, route: this.game?.route, pins: this.game?.pins?.() ?? [], players: this.ui.others?.dots() ?? [], me: v && { x: v.pos.x, z: v.pos.z, heading: v.heading }, ui: Math.max(1, h / 900), dpr }); this._spawnPin(); this.full = fast ? 0.14 : 0; }
  _map_tick(dt) { if (this.ui.others?.link.dots.length && (this.livT = (this.livT ?? 0) + dt) > 0.5) { this.livT = 0; if (!(this.full > 0)) this._mapDraw(false); } /* the other players move on */ if (this.full > 0 && (this.full -= dt) <= 0) this._mapDraw(false); const K = this.keys, dx = (K.has('KeyD') ? 1 : 0) - (K.has('KeyA') ? 1 : 0), dz = (K.has('KeyS') ? 1 : 0) - (K.has('KeyW') ? 1 : 0), z = (K.has('Equal') || K.has('NumpadAdd') ? 1 : 0) - (K.has('Minus') || K.has('NumpadSubtract') ? 1 : 0) + (this.pad[7] ? 1 : 0) - (this.pad[6] ? 1 : 0); if (dx || dz) { this.mapPad = true; this.el.querySelector('.cross').classList.add('on'); this.view.x += dx * 700 * dt / this.view.px; this.view.z += dz * 700 * dt / this.view.px; this._mapDraw(true); } if (z) this._zoom(Math.exp(z * dt * 1.6)); }

  // ---------------------------------------------------------------- photo mode
  _photo() { return `<div class="task"></div><div class="flash"></div><div class="photobar"><i class="a-stripes"></i><h2 class="st">${esc(t('photo.t'))}</h2>${this._row('time')}<div class="set" data-f data-lens tabindex="-1"><span>${esc(t('photo.fov'))}</span><div class="slide"><i></i></div><b class="val"></b></div>${btn('shoot', t('photo.shoot'), 'go st', 'data-first')}${btn('save', t('photo.save'))}${btn('hide', t('photo.hide'))}${btn('back', t('close'))}<p>${esc(t('photo.help'))}</p></div>`; }
  _photo_on() {
    const C = this.ctx.mods.cameras; this.was = { mode: C?.mode, time: this.ctx.mods.environment?.time, freeze: this.ctx.settings.freezeTime }; if (this.game?.photos) this.game.photos.clock = this.was.time; C?.set?.('photo'); this.lens = 50; // tasks go by the real hour, not by the slider
    const o = C?.orbit; if (o) { this.was.target = o.target?.clone?.(); o.dist = Math.max(o.dist, 6.5); o.fov = this.lens; } const m = this.game?.markers?.group; if (m) m.visible = false;
    const r = this.el.querySelector('[data-lens]'), sl = r.querySelector('.slide'), show = () => { r.querySelector('.val').textContent = `${Math.round(this.lens)}°`; r.querySelector('i').style.width = `${(this.lens - 15) / 75 * 100}%`; if (o) o.fov = this.lens; }; this._lens = d => { this.lens = Math.min(90, Math.max(15, this.lens + d)); show(); }; show();
    r.addEventListener('pointerdown', e => { if (!e.target.closest('.slide')) return; const mv = q => { const b = sl.getBoundingClientRect(); this.lens = 15 + 75 * Math.min(1, Math.max(0, (q.clientX - b.left) / b.width)); show(); }; mv(e); const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); });
  }
  _photo_tick(dt) { if ((this.phT = (this.phT ?? 0) - dt) <= 0) { this.phT = 0.25; this._task(); } const o = this.ctx.mods.cameras?.orbit, K = this.keys; if (!o?.target) return; const f = (K.has('KeyW') ? 1 : 0) - (K.has('KeyS') ? 1 : 0), s = (K.has('KeyD') ? 1 : 0) - (K.has('KeyA') ? 1 : 0), u = (K.has('KeyE') ? 1 : 0) - (K.has('KeyQ') ? 1 : 0), v = dt * Math.max(2, o.dist * 0.5), a = o.yaw; o.target.x += (-Math.sin(a) * f + Math.cos(a) * s) * v; o.target.z += (-Math.cos(a) * f - Math.sin(a) * s) * v; o.target.y = Math.min(12, Math.max(0.2, o.target.y + u * v * 0.6)); const L = Math.hypot(o.target.x, o.target.z); if (L > 40) { o.target.x *= 40 / L; o.target.z *= 40 / L; } }
  /** the task the camera is pointing at, with a tick for each condition */
  _task(got) {
    const box = this.el?.querySelector('.task'), P = this.game?.photos, o = got ?? P?.look(); if (!box || !P) return; if (this.phHold && !got) return; if (!o) { const left = PHOTOS.filter(p => !this.game.profile.photos[p.id]); box.innerHTML = left.length ? `<b>${esc(t('ph.t'))}</b><p>${esc(t('ph.next', { p: t(`ph.${left[0].id}`), c: this._phCond(left[0]) }))}</p>` : `<b>${esc(t('ph.all'))}</b>`; box.className = 'task'; return; }
    const T = o.task, li = [['ph.c.frame', o.frame], ['ph.c.dist', o.dist], ['ph.c.clear', o.clear]]; if (T.hours) li.push([null, o.hour, this._phCond({ hours: T.hours })]); if (T.w) li.push([null, o.weather, t(`w.${T.w}`)]); if (T.car) li.push(['ph.car', o.car]);
    const key = o.id + li.map(l => +!!l[1]).join('') + !!got; if (this.phK === key) return; this.phK = key; box.className = `task ${o.ok ? 'ok' : ''} ${got?.taken ? 'got' : ''}`; box.innerHTML = `<b>${esc(t(`ph.${o.id}`))}</b>${got?.taken ? `<p>${esc(t(got.first ? 'ph.got' : 'ph.again'))}</p>` : `<ul>${li.map(([k, v, s]) => `<li class="${v ? 'y' : 'n'}">${esc(s ?? t(k))}</li>`).join('')}</ul>`}`;
  }
  _shoot() { const f = this.el.querySelector('.flash'); f.style.animation = 'none'; void f.offsetWidth; f.style.animation = 'flash .5s'; this.ctx.events.emit('ui', { name: 'shutter' }); const r = this.game?.photos.take(this.ui.thumb()); if (r?.taken) { this.phHold = true; this._task(r); setTimeout(() => { this.phHold = false; this.phK = null; }, 2600); } else this.ctx.events.emit('toast', { text: t(r ? 'ph.miss' : 'ph.none'), kind: 'info' }); }
  _garageKeep() { const i = [...this.el.querySelectorAll('[data-f]')].indexOf(this.cur), s = this.ui.spin; this._mount('garage', this.arg); this.ui.spin = { ...this.ui.spin, ...s }; const f = this.el.querySelectorAll('[data-f]')[i]; if (f) this.focus(f, true); }
  _photo_off() { const w = this.was, C = this.ctx.mods.cameras; if (C?.orbit) { C.orbit.fov = 0; if (w.target) C.orbit.target.copy(w.target); } if (w.mode && C?.set) C.set(w.mode); if (this.game?.photos) this.game.photos.clock = null; if (w.time !== undefined) this.ctx.mods.environment?.setTime?.(w.time); const m = this.game?.markers?.group; if (m) m.visible = true; this.keys.clear(); }
}
Object.defineProperties(Screens.prototype, Object.getOwnPropertyDescriptors(ONLINE)); Object.assign(Screens.prototype, CROWD, BOARDS, ARCADE, MENU, DUEL, CHALLENGE);
