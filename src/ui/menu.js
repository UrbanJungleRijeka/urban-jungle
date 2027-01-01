// The main menu: painted on the street, seen from above. Mixed into Screens after ARCADE, so focus, keyboard, gamepad and mouse are the same as everywhere.
import { t, getLang, stamp, num, dist, plural } from './i18n.js';
import { esc } from './hud.js';
import { name, medal, goal, how } from './arcade_hud.js';
import { outline, lines } from './stage.js';
import { m, BESIDE } from './menu_text.js';
import { challengeLine } from './challenge.js';
import { read, open as ask } from '../arcade/link.js';
import './menu.css';
const size = s => s.length > 16 ? 'xs' : s.length > 9 ? 'sm' : '', no = d => String(+d.id.slice(1)).padStart(2, '0');
/** the ground: hole = with the puddle in which the city stands */
export const road = hole => `<div class="m-road ${hole ? '' : 'dry'}" aria-hidden="true"><i class="water"><b></b></i><i class="tar"></i><i class="wet"></i><i class="kerb"></i></div>`;
export const online = ctx => ctx.mods.online ?? null;

/** length and laps of a circuit */
const facts = d => { const n = d.loop ? d.laps ?? 1 : 1; return `${dist((d.length || 0) * n)}, ${d.loop ? `${n} ${m(`lap${plural(n)}`)}` : m('stage')}`; };

/** what stands beside the painted circuit while a drive waits: name, length, the four medals, the time to beat, one hint, the place. Used by load.js */
export function card(S, id, title) {
  const d = id && S.ui.def(id), pad = S.ctx.mods.input?.state?.device === 'gamepad'; if (!d) return { html: `<small class="st">${title ? 'Rijeka' : ''}</small><h2 class="st sm">${esc(title || 'Rijeka')}</h2><p>${esc(m('roamd'))}</p>` };
  const nm = name(d.name), r = S.arc?.save?.runs?.[id], drift = d.kind === 'drift', ch = S.ch?.l.track === id, at = Math.min(4, (r?.m ?? 0) + 1), g = goal(d, at), val = q => drift ? `${num(q.score)}` : stamp(q.t, 1), H = [...how(d.kind, pad).matchAll(/<li>.*?<\/li>/g)].map(q => q[0]), lm = BESIDE[id];
  return { path: lines[id], loop: d.loop, fill: ch ? () => S._chFill(true) : null, html: `<small class="st">${esc(t(drift ? 'a.drifts' : 'a.race1'))} ${no(d)}</small><h2 class="st ${size(nm)}">${esc(nm)}</h2><p class="fx">${esc(facts(d))}</p>${ch ? '<div class="beat ch"><p data-ch></p><p data-nev hidden></p></div>' : `<div class="beat"><small>${esc(m(`tobeat${drift ? 'd' : ''}${at}`))}</small><b class="st">${val(g)}</b>${r && Number.isFinite(drift ? r.best ?? r.score : r.t) ? `<span>${esc(m('yours'))} ${val(drift ? { score: r.best ?? r.score } : r)}</span>` : ''}</div>`}<ol>${[1, 2, 3, 4].map(i => `<li class="${(r?.m ?? 0) >= i ? 'got' : ''} ${i === at ? 'now' : ''}">${medal(i)}<b class="st">${val(goal(d, i))}</b></li>`).join('')}</ol>${H.length ? `<ul class="a-how">${H[(r?.n ?? 0) % H.length]}</ul>` : ''}${lm ? `<p class="lm"><b>${esc(m('along'))}: ${esc(t(`lm.${lm}`))}.</b> ${esc(t(`lmf.${lm}`))}</p>` : ''}` };
}

/** the first sentence, the others can go when the page is low */
const text = s => { const q = /^(.{12,}?[.!?])\s+(\p{Lu}.*)$/u.exec(s ?? ''); return q ? `${esc(q[1])}<i class="more"> ${esc(q[2])}</i>` : esc(s); };

/** what the puddle mirrors, seen from the street: eye, aim (heights above the ground of the eye), angle, metres of slow walk to the side. The first one is also the still public/menu/mirror.webp */
export const MIRROR = [{ e: [42, 1.7, 150], a: [42, 14, 104], fov: 62, w: 3 }];

export const MENU = {
  /** the camera behind the main page (ui.js calls it): the city as a puddle in the street sees it */
  _cam(dt) {
    if (!this.ui.veiled) this.camT = (this.camT ?? 0) + dt; const M = MIRROR[0], c = this.ctx.camera, g = this.ctx.ground, y = g.heightAt(M.e[0], M.e[2]), dx = M.a[0] - M.e[0], dz = M.a[2] - M.e[2], q = Math.hypot(dx, dz) || 1, s = Math.sin((this.camT ?? 0) * 0.05) * M.w * (this.ctx.settings.reducedMotion ? 0 : 1);
    c.clearViewOffset(); c.fov = M.fov; c.near = 0.3; c.position.set(M.e[0] - dz / q * s, y + M.e[1], M.e[2] + dx / q * s); c.lookAt(M.a[0], y + M.a[1], M.a[2]); c.updateProjectionMatrix(); this.ui.off = true; const D = this.ui.root.dataset; if (D.cut !== 'false') D.cut = 'false';
  },
  // a drive was chosen, the city is not there yet: the page itself is only the way back, load.js paints under it
  _brief() { return `<button type="button" data-f data-a="back" class="m-back">${this.ui.touchOnly ? '' : `${this._key('Esc', 'B')} `}${esc(t('back'))}</button><p class="attrib">© OpenStreetMap contributors</p>`; },
  _brief_on(id) { this.ctx.load?.choose(id ?? null, id ? '' : m('roam')); }, _brief_tick() {}, _brief_off() { this.ctx.load?.dismiss(); },
  _main() {
    if (!this.ui.arcadeOn) return this._classic();
    const c = this._chNow(), cd = c && this.ui.def(c.l.track), note = c && !c.told && /^(gone|cut)$/.test(c.a?.state); if (cd && !c.menu) return this._arrival(cd);
    const A = this.arc, runs = A.save?.runs ?? {}, first = !cd && !Object.keys(runs).length, nx = first || cd ? null : A.next?.(), d = cd ?? (nx && this.ui.def(nx.id)), nm = d ? name(d.name) : '', day = first ? null : this._day();
    const row = (a, label, right = '', cls = '', x = '') => `<button type="button" data-f data-a="${a}" class="m-row ${cls}" ${x}><b class="st">${esc(label)}</b>${right}</button>`, n = k => `<em class="st">${this._sum(k)}<small>/${this._of(k)}</small></em>`, btn = (a, s, cls = '', x = '') => `<button type="button" data-f data-a="${a}" class="${cls}" ${x}>${esc(s)}</button>`;
    // free roam is the first card and what Enter starts; the circuit that is next stands below it. Only who came for a challenge finds that one first
    const city = '<em class="st" data-city hidden></em>', roam = t('a.roam'), kind = d ? t(d.kind === 'drift' ? 'a.drifts' : 'a.race1') : t('a.race1');
    const top = cd ? `<button type="button" data-f data-first data-a="drive:${d.id}" class="m-row top ${size(nm)}"><small>${esc(t('a.go'))}: ${esc(kind)} ${no(d)}</small><b class="st">${esc(nm)}</b><span ${note ? 'hidden' : 'data-ch'}></span><span data-nev hidden></span>${outline(d.id)}</button>${row('roam', roam, city)}` : `<button type="button" data-f data-first data-a="roam" class="m-row top ${size(roam)}"><b class="st">${esc(roam)}</b><span>${esc(m('roamd'))}</span>${city}</button>`;
    const next = cd ? '' : row(d ? `drive:${d.id}` : 'first', t(d ? 'a.go' : 'a.first'), `<em class="st">${d ? `${no(d)} ${esc(nm)}` : '01 Riva'}</em><span>${d ? `${esc(kind)}: ${text(this._why(nx.why))}` : text(t('a.first.d'))}</span>`, 'next');
    this.bestId = d?.id ?? 'r01'; const bd = this.ui.def(this.bestId);
    return `${road(true)}<div class="m-edge" aria-hidden="true"><i></i></div><div class="m-car" aria-hidden="true"></div><i class="m-wash" aria-hidden="true"></i><div class="m-main"><h1 class="st"><span>Urban</span><span>Jungle</span></h1><p class="sub">${esc(m('sub'))}</p>${note ? '<p class="m-note" role="status" data-note></p>' : ''}<nav>${top}${next}${day ? `<button type="button" data-f data-a="drive:${day.id}" class="m-row day"><b class="st">${esc(t('a.day'))}</b><span>${esc(day.text)}</span></button>` : ''}${row('go:races', t('a.races'), n('race'))}${row('go:drifts', t('a.drifts'), n('drift'))}${this.ctx.quality.phone ? '' : row('crowd', t('crowd.t'), '<em class="st" data-crowd></em>', '', 'hidden')}${row('go:classic', t('a.classic'))}${this.game ? row('go:garage', m('garage')) : ''}${row('go:settings', m('settings'))}</nav></div>
<button type="button" data-f data-a="go:boards" class="m-best"><small><span>${esc(m(bd?.kind === 'drift' ? 'bestd' : 'best'))}: ${esc(name(bd?.name))}</span><span>${esc(m('lists'))}</span></small><div>${['day', 'week', 'all'].map(k => `<p data-win="${k}"><small>${esc(m(k))}</small><b class="st">–</b><span></span></p>`).join('')}</div></button>
<button type="button" data-f data-a="go:nick" class="m-plate"><i></i><b></b></button>
<p class="m-live" role="status" data-live hidden><i></i><span></span></p>
<div class="m-kerb">${btn('go:controls', t('menu.controls'))}${btn('go:credits', t('menu.credits'))}<span>${['hr', 'en'].map(l => btn(`lang:${l}`, l.toUpperCase(), getLang() === l ? 'on' : '', `lang="${l}"`)).join('')}</span><p class="m-load" data-load></p></div><p class="attrib">© OpenStreetMap contributors</p>`;
  },
  /** who plays now, asked while the main menu is open. n = {players, city} or null when the service does not answer: then nothing is shown */
  _live(n) { const p = this.el?.querySelector('[data-live]'), e = this.el?.querySelector('[data-city]'); if (p) { p.hidden = !n; if (n) p.querySelector('span').textContent = m('now', { n: n.players }); p.classList.toggle('none', !n?.players); } if (e) { e.hidden = !(n?.city > 0); e.innerHTML = n?.city > 0 ? `${+n.city}<small> ${m('incity')}</small>` : ''; } },
  _main_tick(dt) { this._crowdTick(); if ((this.liveT = (this.liveT ?? 0) - dt) > 0 || document.hidden || this.ctx.settings.others === false) return; this.liveT = 15; online(this.ctx)?.live?.().then(r => { this.ui.live = r.ok && Number.isInteger(r.players) ? { players: r.players, city: r.city } : null; this._live(this.ui.live); this._crowdRow(r.ok ? r.crowd : null); }).catch(() => {}); },
  _main_on() { this.liveT = Math.min(this.liveT ?? 0, 1); this._live(this.ui.live ?? null); this._crowdTick(); const G = this.ctx.load; if (G) G.card ??= (id, x) => card(this, id, x); if (!this.ui.arcadeOn) return; const el = this.el; this._chOn(); if (el.querySelector('.m-ch')) return; this._lay(); if (!this.layOn) { this.layOn = true; const again = () => requestAnimationFrame(() => this._lay()); addEventListener('resize', again); document.fonts?.addEventListener?.('loadingdone', again); } this._plate(); this._best(null); const O = online(this.ctx); if (!O?.boards) return; O.boards().then(r => { if (this.el === el) this._best(r); }).catch(() => {}); },
  // ------------------------------------------------ "beat my time" links (docs/ONLINE.md): who opens one sees the challenge, one button and nothing else. The normal menu comes after the first drive, with "Menu", or at once when the link leads nowhere
  /** the link in the address: null, or {l: {track, code}, a: answer of link.open() or null while it is on its way, menu: the normal menu is wanted, told: the sentence was read}. Asked once per link */
  _chNow() {
    if (this.ch !== undefined) return this.ch; const l = this.ctx.auto ? null : read(); if (!l) return this.ch = null;
    if (!l.code || !this.ui.def(l.track)) return this.ch = { l: { track: null, code: null }, a: { state: 'cut' }, menu: true, told: false };
    const c = this.ch = { l, a: null, menu: false, told: false }; this._chAsk(c); return c;
  },
  async _chAsk(c) {
    c.a = null; const say = a => { if (this.ch === c) { c.a = a; this._chNew(c); } }, a = await ask(c.l, online(this.ctx), id => !!this.ui.def(id)); say(a); if (this.ch !== c || !/^(ready|mine)$/.test(a.state)) return;
    let r = null; try { r = await this.arc.duel(a.track, { ghost: a.ghost, nick: a.nick, value: a.value, link: true }); } catch (e) { console.warn('[menu] link', e); } if (!r?.ok && r?.why !== 'late') say({ ...a, state: /^(gone|bad)$/.test(r?.why) ? 'gone' : 'offline', ghost: null });
  },
  /** an answer: a run that is not stored any more leads into the normal menu, but not under a drive that is already waiting */
  _chNew(c) { if (c.a.state === 'gone') { c.menu = true; if (this.name === 'main') return this._mount('main'); } this._chFill(); },
  _chAct(x) { const c = this.ch; if (!c) return; if (x === 'menu') { c.menu = true; this._mount('main'); } else if (x === 'again' && c.a) { this._chAsk(c); this._chFill(); this.focus(this.el.querySelector('[data-first]'), true); } },
  /** without the sent run Nevia's counts */
  _chNev(d) { const g = goal(d, 4), drift = d.kind === 'drift'; return [m(`tobeat${drift ? 'd' : ''}4`), drift ? num(g.score) : stamp(g.t, 2)]; },
  /** the nickname comes from a stranger: challengeLine writes it as text, nothing here goes through innerHTML. still = the loading screen measures itself afterwards */
  _chFill(still) {
    const c = this.ch, d = c && this.ui.def(c.l.track); if (!c) return; const st = c.a?.state ?? 'wait', run = /^(ready|mine)$/.test(st), B = this.ctx.load?.el?.querySelector('.beat.ch'), P = this.el?.querySelector('.m-ch');
    for (const R of [this.el, B]) if (R) {
      for (const e of R.querySelectorAll('[data-ch],[data-note]')) { e.classList.toggle('run', run); if (st === 'wait') e.textContent = m('chwait'); else challengeLine(e, { ...c.a, kind: c.a.kind ?? d?.kind }); }
      for (const e of R.querySelectorAll('[data-nev]')) { e.hidden = run || st === 'wait' || !d; if (d) { const [s, v] = this._chNev(d), b = document.createElement('b'); b.className = 'ch-v'; b.textContent = v; e.replaceChildren(`${s}: `, b); } }
    }
    if (P) { P.dataset.state = st; P.querySelector('.m-ch-re').hidden = st !== 'offline'; } else if (this.name === 'main') this._lay(); if (B && !still && this.ctx.load.drive) this.ctx.load._fit();
  },
  _chOn() {
    if (!this.chOn) {
      this.chOn = true; this.ctx.events.on('race', e => { if (e?.phase !== 'grid' || !this.ch) return; if (e.id === this.ch.l.track) this.ch.menu = this.ch.told = true; else this.ch = null; });
      addEventListener('hashchange', () => { if (!read()) return; this.ch = undefined; if (this.name === 'brief') this.back(); this.act('main'); }); // a second link in the same tab
    }
    this._chFill(); const P = this.el.querySelector('.m-ch-l'), id = this.ch?.l.track; if (P && !P.firstChild) { const el = this.el, wait = n => { if (this.el !== el || !n) return; if (lines[id]) P.innerHTML = outline(id); else setTimeout(wait, 150, n - 1); }; wait(60); } // the outlines may come a moment after the page
  },
  _main_off() { if (this.stack.length && this.ch?.menu) this.ch.told = true; /* went on to another page: the sentence was read */ },
  _arrival(d) {
    const nm = name(d.name), drift = d.kind === 'drift';
    return `${road(false)}<div class="m-ch"><p class="m-ch-t st"><span>Urban</span> <span>Jungle</span></p><div class="m-ch-who"><p data-ch role="status"></p><p data-nev hidden></p><button type="button" data-f data-a="ch:again" class="m-ch-re" hidden>${esc(t('ln.again'))}</button></div><div class="m-ch-c"><h2 class="st ${size(nm)}">${esc(nm)}</h2><p>${esc(t(drift ? 'a.drifts' : 'a.race1'))} ${no(d)}, ${esc(facts(d))}</p></div><div class="m-ch-l">${outline(d.id)}</div><button type="button" data-f data-first data-a="drive:${d.id}" class="m-ch-go"><b hidden>${esc(nm)}</b><span class="st">${esc(m('chgo'))}</span></button><div class="m-ch-b"><p class="m-load" data-load></p><button type="button" data-f data-a="ch:menu">${esc(m('chmenu'))}</button></div></div><p class="attrib">© OpenStreetMap contributors</p>`;
  },
  /** every entry stands on the street, none on the kerb: a low page gets a flat yellow card, then smaller words. An upright phone scrolls instead */
  _lay() {
    const M = this.el?.querySelector?.('.m-main'), K = this.el?.querySelector?.('.m-kerb'); if (!M || !K) return; const R = e => e.getBoundingClientRect(), nav = M.querySelector('nav'), b = nav.querySelector('.top b'), ld = K.querySelector('.m-load');
    M.className = 'm-main'; M.style.removeProperty('--q'); b.style.fontSize = ''; K.classList.remove('up'); if (getComputedStyle(M).position !== 'absolute') return;
    K.classList.toggle('up', R(K.querySelector('span')).right + 37 * parseFloat(getComputedStyle(ld).fontSize) > R(K).right);
    const fits = () => R(nav).bottom <= R(M).bottom + 1 && (innerHeight > 620 || R(b).height < 1.6 * parseFloat(getComputedStyle(b).lineHeight)); if (fits() && b.scrollWidth <= b.clientWidth + 1) return;
    for (const [cls, ...Q] of [['short', 1], ['flat', 1, 0.92, 0.84], ['flat lean', 1, 0.92, 0.84, 0.76, 0.7], ['flat lean noday', 0.84, 0.76, 0.7, 0.64, 0.58, 0.52]]) for (const q of Q) {
      M.className = `m-main ${cls}`; M.style.setProperty('--q', q); b.style.fontSize = ''; if (b.scrollWidth > b.clientWidth) b.style.fontSize = `${parseFloat(getComputedStyle(b).fontSize) * b.clientWidth / b.scrollWidth * 0.98}px`; if (fits()) return;
    }
  },
  /** what a player typed goes in as text only */
  _plate() { const b = this.el?.querySelector('.m-plate b'); if (!b) return; const k = online(this.ctx)?.nick?.(); b.textContent = k || m('nick'); b.className = k?.length > 11 ? 'long' : ''; b.parentElement.title = m(k ? 'change' : 'nick'); },
  _best(r) {
    const d = this.ui.def(this.bestId); for (const p of this.el?.querySelectorAll('.m-best [data-win]') ?? []) { const q = r?.ok ? r[p.dataset.win]?.[this.bestId] : null, b = p.querySelector('b'), s = p.querySelector('span'); b.textContent = q ? d?.kind === 'drift' ? num(q.value) : stamp(q.value / 1000, 2) : '–'; s.textContent = q ? q.nick : r?.ok ? m('first') : ''; }
  },
};