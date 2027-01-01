// Driving with the thumbs: left the steering wheel, right the pedals, small buttons above them. Shown from the first touch until a key or a gamepad is used.
// Values go through mods.input like those of the gamepad (input.touch), buttons through input.press. Places: touch.css.
import { Fingers, REACH } from './fingers.js';
import { t, setThumbs } from './i18n.js';
import './touch.css';
const DRIVE = /^(Arrow|Key[WASD]$|Space$)/, svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = { camera: 'M3 7h4l2-3h6l2 3h4v12H3zM12 9.5a3.5 3.5 0 1 0 .01 0', again: 'M5 12a7 7 0 1 0 2.3-5.2M4 4v5h5', report: 'M5 21V4h12l-2.5 4.5L17 13H5', pause: 'M8 5v14M16 5v14' };

export class Touch {
  constructor(ui) {
    this.ui = ui; this.ctx = ui.ctx; this.on = false; this.f = new Fingers(); this.seen = null; this.turned = false; this.btn = null;
    const e = this.el = document.createElement('div'); e.className = 'touch'; e.hidden = true; e.dataset.ui = '';
    e.innerHTML = `<div class="t-wheel"></div><i class="t-rail" hidden><i></i><b></b></i><div class="t-pads"><div class="t-row">${['camera', 'again', 'report', 'pause'].map(k => `<button type="button" tabindex="-1" data-t="${k}">${svg(ICON[k])}</button>`).join('')}</div><div class="t-pad" data-p="hand"><b></b></div><div class="t-two"><div class="t-pad" data-p="brake"><i></i><b></b></div><div class="t-pad" data-p="gas"><i></i><b></b></div></div></div>`;
    const p = this.plate = document.createElement('div'); p.className = 't-turn'; p.hidden = true; p.dataset.ui = ''; ui.root.append(e, p);
    this.rail = e.querySelector('.t-rail'); this.knob = this.rail.firstChild; this.pad = Object.fromEntries([...e.querySelectorAll('.t-pad')].map(n => [n.dataset.p, n])); this.lang();
    addEventListener('pointerdown', q => { if (q.pointerType === 'touch') this.set(true); }, true);
    addEventListener('keydown', q => { if (DRIVE.test(q.code) && !q.target?.closest?.('input,textarea,[contenteditable]')) this.set(false); }, true);   // not the keyboard on the glass, that one writes a nickname
    // what is pressed is rebuilt on every touch event from the list of the fingers that are still on the glass, so one lost up event cannot leave a control stuck
    for (const n of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) addEventListener(n, q => this._touches(q), { capture: true, passive: true });
    // and everything is let go when the system takes a finger away (Safari: swipe from the edge, third finger) or the page loses the player. A finger still down comes back with its next move
    let up = null; const drop = () => this._clear(), side = () => innerHeight > innerWidth; let was = side(); addEventListener('pointerup', q => { up = q.pointerId; }, true); addEventListener('pointercancel', q => { if (q.pointerType === 'touch') drop(); }, true);
    addEventListener('lostpointercapture', q => { if (q.pointerType === 'touch' && q.pointerId !== up) drop(); }, true); for (const n of ['blur', 'pagehide', 'orientationchange']) addEventListener(n, drop); document.addEventListener('visibilitychange', drop); addEventListener('resize', () => { this.seen = null; if (side() !== was) { was = side(); drop(); } });
    e.addEventListener('click', q => { const k = q.target.closest('[data-t]')?.dataset.t; if (k) { this.input?.press?.(k, true); if (k === 'again') this.input?.press?.(k, false); } });   // a mouse on a laptop with a touch screen; fingers make no click here
    // Safari: no magnifier, no zoom, no page swipe. Only on the controls and the picture: the lists of the menus must scroll, their clicks stay
    for (const n of ['touchstart', 'touchmove']) e.addEventListener(n, q => q.cancelable && q.preventDefault(), { passive: false });
    this.ctx.canvas.addEventListener('touchmove', q => q.cancelable && q.preventDefault(), { passive: false }); document.addEventListener('gesturestart', q => { if (this.on) q.preventDefault(); }, { passive: false });
    e.addEventListener('contextmenu', q => q.preventDefault()); p.addEventListener('click', q => { if (q.target.closest('button')) p.hidden = true; });
    // what a key would do on the driving display is done by a tap on it
    ui.root.addEventListener('click', q => { if (!this.on || ui.screen) return; if (q.target.closest('.prompt')) this.input?.press?.('interact'); else if (q.target.closest('.hud .a-map')) this.input?.press?.('map'); else if (q.target.closest('.a-wrong')) { this.input?.press?.('again', true); this.input?.press?.('again', false); } });
    if (ui.touchOnly) this.set(true);   // a phone: the menus speak of thumbs from the first page on
  }
  get input() { return this.ctx.mods.input; }
  set(on) { if (this.on === on) return; this.on = on; this.ui.root.dataset.touch = on ? 1 : 0; setThumbs(on); this.ui.hud.lang(); this.ui.ahud.lang(); this.seen = null; if (!on) { this._clear(); this.input?.touch?.(null); this.plate.hidden = true; } }
  lang() {
    const n = { camera: 't.cam', again: 't.again', report: 't.report', pause: 't.pause' }; for (const b of this.el.querySelectorAll('[data-t]')) b.setAttribute('aria-label', t(n[b.dataset.t]));
    for (const k in this.pad) this.pad[k].querySelector('b').textContent = t(this.air && k !== 'hand' ? `t.air.${k}` : `t.${k}`); this.rail.querySelector('b').textContent = t(this.air ? 't.air.steer' : 't.steer'); this.plate.innerHTML = `${svg('M7 2h10v20H7zM11 19h2')}<b class="st">${t('t.turn')}</b><p>${t('t.lock')}</p><button type="button" class="a-btn go">${t('t.menu')}</button>`;
  }
  _clear() { this._off(); this.f.clear(); this.rail.hidden = true; for (const n of this.el.querySelectorAll('.on')) n.classList.remove('on'); if (this.on && !this.el.hidden) this.input?.touch?.(this.f.out); }
  /** the small button is let go without doing anything (but the held "again" has to end) */
  _off() { const b = this.btn; if (!b) return; this.btn = null; b.b.classList.remove('on'); if (b.k === 'again') this.input?.press?.('again', false); }
  _touches(q) {
    if (q.type === 'touchcancel') return this._clear();
    if (q.type === 'touchend') for (const c of q.changedTouches) if (c.identifier === this.btn?.id) { const { k, b } = this.btn; this._off(); if (k !== 'again' && document.elementFromPoint(c.clientX, c.clientY)?.closest?.('[data-t]') === b) this.input?.press?.(k); }
    const left = new Set(); for (const c of q.touches) left.add(c.identifier); this.f.keep(left); if (this.btn && !left.has(this.btn.id)) this._off();
    if (this.on && !this.el.hidden) { const fresh = new Set(); if (q.type === 'touchstart') for (const c of q.changedTouches) fresh.add(c.identifier); for (const c of q.touches) if (this.el.contains(c.target) && c.identifier !== this.btn?.id) if (this.f.ids.has(c.identifier)) this.f.move(c.identifier, c.clientX, c.clientY); else this._down(c, fresh.has(c.identifier)); }
    if (!this.f.wheel) this.rail.hidden = true;
  }
  _down(c, fresh) {
    const n = c.target.closest ? c.target : c.target.parentElement, b = n.closest('[data-t]'), id = c.identifier;
    if (b) { if (!fresh || this.btn) return; this.btn = { id, k: b.dataset.t, b }; b.classList.add('on'); if (b.dataset.t === 'again') this.input?.press?.('again', true); return; }
    if (n.closest('.t-pads')) return this.f.pedalDown(id, c.clientX, c.clientY);
    if (n.closest('.t-wheel') && this.f.steerDown(id, c.clientX, c.clientY)) { this.rail.classList.remove('hint'); this.rail.style.top = `${Math.min(c.clientY, innerHeight - 56)}px`; this.rail.hidden = false; }   // the knob never covers the credit of the map
  }
  /** the empty glass on the left says nothing of a wheel: the rail stands there faintly until the first steering touch, in the first three drives, and later whenever gas is held for ten seconds without any steering */
  _ask(dt, gas) {
    const S = this.ctx.settings, d = this.ctx.mods.arcade?.session ?? 'free', n = +S.thumbDrives || 0; if (d !== this.drive) { this.drive = d; this.steered = false; this.idle = 0; }
    if (this.f.wheel) { this.idle = 0; if (!this.steered) { this.steered = true; if (n < 3) { S.thumbDrives = n + 1; this.ui.saveSettings('thumbDrives'); } } return false; }
    if (gas > 0) this.idle += dt; return this.idle >= 10 || (!this.steered && n < 3);
  }
  update(dt) {
    if (this.on && this.input?.state?.device === 'gamepad') this.set(false);
    const { ui } = this, show = this.on && !ui.screen && !ui.wait && !!this.ctx.state.started; if (this.el.hidden === show) { this.el.hidden = !show; this._clear(); this.seen = null; if (!show) this.input?.touch?.(null); }
    // upright there is no room for two thumbs: the race waits in the pause menu, under a plate that says why
    const up = innerHeight > innerWidth; if (show && up) { this.input?.press?.('pause'); if (ui.screen) { this.turned = true; this.plate.hidden = false; } return; } if (!up && this.turned) { this.turned = false; this.plate.hidden = true; } if (!show) return;
    if (!this.seen) { this.seen = true; for (const k in this.pad) { const r = this.pad[k].getBoundingClientRect(); this.f.pads[k] = { x: r.left, y: r.top, w: r.width, h: r.height }; } }
    const air = this.ctx.mods.vehicle?.state?.flying === true; if (air !== !!this.air) { this.air = this.f.air = air; this.el.classList.toggle('air', air); this._clear(); this.seen = null; this.lang(); }
    this.f.pow = this.input?.bend?.() ?? 1.5; const o = this.f.read(dt); this.input?.touch?.(o); for (const [k, v] of [['gas', o.thr], ['brake', o.brk], ['hand', o.hand]]) { const n = this.pad[k], s = v.toFixed(2); if (n.dataset.v !== s) { n.dataset.v = s; n.style.setProperty('--v', s); n.classList.toggle('on', v > 0); } }
    const w = this.f.wheel, hint = this._ask(dt, o.thr); if (hint !== this.hint || (hint && this.rail.hidden)) { this.hint = hint; this.rail.classList.toggle('hint', hint); this.rail.hidden = !w && !hint; if (hint) this.knob.style.transform = ''; } if (w) { this.rail.style.left = `${w.x0}px`; this.knob.style.transform = `translateX(${Math.max(-REACH, Math.min(REACH, w.x - w.x0))}px) translateY(${air ? Math.max(-REACH, Math.min(REACH, w.y - w.y0)) : 0}px)`; if (air) this.rail.style.top = `${Math.min(w.y0, innerHeight - 56)}px`; }
  }
}