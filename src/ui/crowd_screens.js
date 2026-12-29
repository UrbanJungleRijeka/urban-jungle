// The crowd race in the menus: the row in the main menu, the results at Preluk (docs/ONLINE.md). Names were typed by strangers: textContent only.
import { t, getLang, stamp, dist } from './i18n.js';
import { esc } from './hud.js';
import { m } from './menu_text.js';
const mmss = s => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, WAY = 9849;
const btn = (a, html, cls, x = '') => `<button type="button" data-f data-a="${a}" class="${cls}" ${x}>${html}</button>`;

export const CROWD = {
  /** main menu: when the next one starts. c = {in, n, on} from GET api/live, null = nobody knows: no row */
  _crowdRow(c) { this.ui.crowdNext = c && typeof c.in === 'number' ? { at: performance.now() + c.in, n: c.n | 0 } : null; this._crowdTick(); },
  _crowdTick() {
    const b = this.el?.querySelector('[data-a="crowd"]'), e = b?.querySelector('[data-crowd]'); if (!e) return; const c = this.ui.crowdNext, off = !c || this.ctx.settings.others === false; if (b.hidden !== off) { b.hidden = off; this._lay?.(); } if (off) return; if (c.at < performance.now()) this.liveT = Math.min(this.liveT ?? 0, 1); // the next one: ask
    const s = `${mmss((c.at - performance.now()) / 1000)}|${c.n}`; if (s === this.crS && e.firstChild) return; this.crS = s; e.innerHTML = `${s.split('|')[0]}${c.n ? `<small> ${esc(m('crwait', { n: c.n }))}</small>` : ''}`;
  },
  _actCrowd(n) {
    const C = this.ui.crowd, G = this.game; if (n === 'uncrowd') { C?.quit(); this.close(); return true; } if (n !== 'crowd') return false; const free = C?.free;
    if (this.name === 'pause' && free) { C.toggle(); this.close(); return true; } if (!free) G?.startFree(); this.close(); if (C) C.join(); else this.ui.crowdWish = true; /* its file is still on the way: it joins by itself */ return true;
  },
  _crowd() {
    return `<div class="p-panel p-crowd"><header class="p-head"><small class="st">${esc(t('crowd.t'))}: ${esc(t('crowd.way'))}</small><h2 class="st" data-h></h2></header><div class="p-body"><dl class="cr-mine"><div><dt>${esc(t('crowd.time'))}</dt><dd class="st" data-t></dd></div><div><dt data-bl></dt><dd class="st" data-b></dd></div></dl><ol class="cr-list"></ol><p data-e></p></div><nav class="p-rows">${btn('resume', `<b class="st">${esc(t('crowd.go'))}</b>`, 'p-row', 'data-first')}${btn('crowd', `<b class="st">${esc(t('crowd.again'))}</b><em data-n></em>`, 'p-row')}${btn('main', `<b class="st">${esc(t('pause.menu'))}</b>`, 'p-row')}</nav><footer class="p-foot"><p class="attrib">© OpenStreetMap contributors</p></footer></div>`;
  },
  _crowd_on(L) { this._crowdPaint(L); },
  _crowd_tick() { this._crowdFoot(); },
  _crowdPaint(L) {
    if (!L || this.name !== 'crowd') return; this.arg = L; const q = s => this.el.querySelector(s), num = n => getLang() === 'en' ? n : `${n}.`; q('[data-h]').textContent = L.ms === null ? t('crowd.dnf') : L.of < 2 ? stamp(L.ms / 1000, 2) : L.p === 1 ? t('crowd.done1') : t('crowd.done', { p: L.p }); q('[data-t]').textContent = L.ms === null ? '–' : stamp(L.ms / 1000, 2); q('[data-bl]').textContent = t(L.fresh && L.best ? 'crowd.newbest' : 'crowd.best'); q('[data-b]').textContent = L.fresh && L.best ? `−${stamp((L.best - L.ms) / 1000, 2)}` : L.fresh ? stamp(L.ms / 1000, 2) : L.best ? stamp(L.best / 1000, 2) : '–';
    q('.cr-list').replaceChildren(...L.list.map((o, i) => { const li = document.createElement('li'), a = document.createElement('small'), u = document.createElement('u'), s = document.createElement('span'), b = document.createElement('b'); a.textContent = num(i + 1); if (/^#[0-9a-f]{6}$/i.test(o.c)) u.style.background = o.c; const who = typeof o.nick === 'string' ? o.nick.slice(0, 16) : `${t('live.guest')} ${o.i | 0}`; s.textContent = o.i === L.me ? `${who} (${t('crowd.you')})` : who; b.className = 'st'; b.textContent = typeof o.ms === 'number' ? stamp(o.ms / 1000, 2) : o.out ? t('crowd.dnf') : dist(Math.max(0, WAY - (o.s | 0))); li.className = o.i === L.me ? 'me' : ''; li.append(a, u, s, b); return li; })); this._crowdFoot();
  },
  _crowdFoot() { const L = this.arg, e = this.el?.querySelector('[data-e]'), n = this.el?.querySelector('[data-n]'); if (!e || !L) return; const s = L.ends ? t('crowd.wait', { t: mmss((L.ends - performance.now()) / 1000) }) : t('crowd.final'); if (e.textContent !== s) e.textContent = s; const l = this.ui.crowd?.left, w = l === null || l === undefined ? '' : mmss(l); if (n && n.textContent !== w) n.textContent = w; },
};
