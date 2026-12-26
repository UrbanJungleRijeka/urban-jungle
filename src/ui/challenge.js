// "Beat my time" links on the pages (docs/ONLINE.md): the button on the result and in the lists, the page with the link, the run against the friend's, and the sentence for somebody who comes with a link.
// Mixed into Screens (same focus, keyboard, gamepad and mouse). Nicknames were typed by strangers: textContent only. Without the service there is no button, nothing waits.
import { t, has, num, stamp, plural } from './i18n.js';
import { esc } from './hud.js';
import { name } from './arcade_hud.js';
import { make, sheet, pass, copy, compare } from '../arcade/link.js';
import * as SPEC from '../vehicle/phys/spec.js';
const btn = (a, label, cls, extra = '') => `<button type="button" data-f data-a="${a}" class="${cls}" ${extra}>${label}</button>`;
/** time or points with the unit apart, so that a page can print the number large: ['1:23,45', ''] or ['4.032', 'boda'] */
const value = (kind, v) => !Number.isFinite(v) ? ['–', ''] : kind === 'drift' ? [num(Math.round(v)), t(`ln.p.${plural(Math.round(v))}`)] : [stamp(v / 1000, 2), ''];
const said = (kind, v) => value(kind, v).filter(Boolean).join(' ');
/** the difference: three decimals, or points */
const by = (kind, n) => kind === 'drift' ? said(kind, n) : `${num(n / 1000, 3)} s`;

/** puts the sentence for an answer of link.open() into an element: 'ready' and 'mine' with <b class="ch-n"> for the nickname and <b class="ch-v"> for the time or the points; 'gone' 'rules' 'offline' 'cut' are plain sentences */
export function challengeLine(e, a) {
  if (!e) return; const s = a?.state, full = /^(ready|mine)$/.test(s) && Number.isFinite(a.value), k = full || /^(gone|rules|offline|cut)$/.test(s) ? s : 'offline', [v, unit] = value(a?.kind, a?.value), b = (cls, q) => Object.assign(document.createElement('b'), { className: cls, textContent: q });
  e.replaceChildren(...t(`ln.${k}`).split(/(\{[nv]\})/).filter(Boolean).flatMap(q => q === '{n}' ? [b('ch-n', String(a.nick ?? ''))] : q === '{v}' ? unit ? [b('ch-v', v), ` ${unit}`] : [b('ch-v', v)] : [q]));
}

export const CHALLENGE = {
  // ---------------------------------------------------------------- result: against the run of the link
  /** {won, by} when this run was driven against a link, else null */
  _chCompare(r) { const V = r?.versus, d = this.ui.def(r?.id); return d && V?.link && Number.isFinite(V.value) && Number.isFinite(r.value) ? compare(d.kind, r.value, V.value) : null; },
  /** the line under the result; the name is put in afterwards by _chNames */
  _chGap(r, small = esc) { const c = this._chCompare(r); if (!c) return ''; const d = this.ui.def(r.id); return `<p class="p-gap vs ${c.won ? 'good' : c.won === null ? '' : 'bad'}"><span><b class="nm"></b> <i>${esc(value(d.kind, r.versus.value)[0])}</i></span><b class="st">${small(t(c.won ? 'ch.won' : c.won === null ? 'ch.same' : 'ch.lost', { d: by(d.kind, c.by) }))}</b></p>`; },
  _chNames(r) { const e = this.el.querySelector('.p-gap.vs .nm'); if (e) e.textContent = String(r.versus?.nick ?? ''); },
  /** may this run be passed on? 'ok' + the recording and its value | 'wait' the service has not answered yet | 'nick' a nickname first | null no button: the line in the bottom row says why */
  _chState(r) {
    const N = this.net, U = this.ui; if (!r || !N?.share || SPEC.DRIVE !== 'real' || r.sent !== true || !Number.isFinite(r.value)) return { s: null }; const hit = (U.sents ?? []).find(e => e.track === r.id && e.value === r.value); /* an older run of the same circuit that had waited has another value */
    if (hit) return hit.ghost ? { s: 'ok', ghost: hit.ghost, value: hit.value } : { s: null };
    /* online.js keeps only the best waiting run of a circuit. If this one had to wait and a better one went instead, that one is offered, with its own value */ const held = r.chLate || U.held?.track === r.id && (U.held.value ?? r.value) === r.value, drift = this.ui.def(r.id)?.kind === 'drift', best = held && (U.sents ?? []).filter(e => e.track === r.id && e.ghost && (drift ? e.value > r.value : e.value < r.value)).at(-1); if (best) return { s: 'ok', ghost: best.ghost, value: best.value };
    if (!N.nick()) return { s: this._chCompare(r)?.won ? 'nick' : null }; const no = U.ranked; return { s: r.chLate || N.state?.online === false || no?.track === r.id && !no.ok && no.why !== 'nick' ? null : 'wait' };
  },
  _chPaint() {
    const b = this.name === 'arcres' && this.el?.querySelector('[data-a=challenge]'); if (!b) return; const r = this.arg, { s } = this._chState(r); if (s === 'wait') r.chTimer ??= setTimeout(() => { r.chLate = true; this._placeLine(); }, this.chWait ?? 15000); /* a refused run is dropped without a word: nobody waits for ever. An answer that comes later still brings the button */ b.hidden = !s; b.classList.toggle('busy', s === 'wait'); b.toggleAttribute('aria-disabled', s === 'wait'); this.el.querySelector('.p-acts').classList.toggle('hc', !!s); this.el.querySelector('.p-end').classList.toggle('hc', !!s);
    if (!s && this.cur === b) this.focus(this.el.querySelector('[data-a=rerun]'), true); this._chHead(); this.edges.dirty = true;
  },
  /** where the details stand up beside the name of the circuit: they keep to the right edge of the column, and the name stays on one line, smaller if it must be. A second line would push the bottom row out of a low window */
  _chHead() {
    const el = this.name === 'arcres' && this.el, h = el && el.querySelector('.p-head h2'), m = el && el.querySelector('.p-more'); if (!h || !m) return; h.style.fontSize = m.style.right = ''; if (!el.querySelector('.p-acts.hc') || getComputedStyle(m).position !== 'absolute') return; const px = e => parseFloat(getComputedStyle(e).fontSize);
    m.style.right = `${(el.querySelector('.p-panel').getBoundingClientRect().right - el.querySelector('.p-body').getBoundingClientRect().right) / px(m)}em`; const r = document.createRange(); r.selectNodeContents(h); const w = r.getBoundingClientRect(), room = m.getBoundingClientRect().left - w.left - px(m) * 0.6; if (w.width > room && room > 0) h.style.fontSize = `${Math.floor(px(h) * room / w.width * 10) / 10 / px(h.parentElement)}em`;
  },
  _chButton(r) { const won = this._chCompare(r)?.won; return btn('challenge', `<b>${esc(t(won ? 'ch.back' : 'ch.b'))}</b>`, `p-btn ch ${won ? 'hot' : ''}`, 'hidden'); },

  // ---------------------------------------------------------------- lists: the own row of the list on show
  _chList(d, row) { const b = this.el.querySelector('[data-a=chlist]'); if (!b) return; this.chRow = row?.ghost && this.net?.share ? { track: d.id, ghost: row.ghost, value: row.value } : null; if (!this.chRow && this.cur === b) this.focus(this.el.querySelector('.step'), true); b.hidden = !this.chRow; },

  // ---------------------------------------------------------------- the page with the link. Two presses: the first makes the link, the second passes it on; phones allow that only straight from a tap
  _challenge(q) {
    const d = this.ui.def(q.track), nm = name(d?.name), S = this.chSheet = sheet(), two = S ? btn('chcopy', esc(t('ch.copy')), 'p-btn', 'hidden') : '';
    return `<div class="p-panel p-ch"><header class="p-head"><h2 class="st">${esc(t('ch.t'))}</h2></header><div class="p-body"><p class="p-ch-run"><span>${esc(nm)}</span><b class="st">${esc(said(d?.kind, q.value))}</b></p><p class="why">${esc(t(d?.kind === 'drift' ? 'ch.d.drift' : 'ch.d'))}</p><input class="p-field" type="text" readonly aria-label="${esc(t('ch.link'))}" hidden><p class="p-say say" role="status"></p><p class="why" data-old hidden>${esc(t('ch.old'))}</p><div class="p-two">${btn(S ? 'chpass' : 'chcopy', `<b class="st">${esc(t(S ? 'ch.share' : 'ch.copy'))}</b>`, 'p-go', 'data-first')}${two}</div></div><footer class="p-foot">${btn('back', `${this._key('Esc', 'B')} ${esc(t('back'))}`, 'p-btn')}<p class="attrib">© OpenStreetMap contributors</p></footer></div>`;
  },
  _challenge_on(q) { const f = this.el.querySelector('input'); f.addEventListener('pointerup', () => this._chSelect(f)); this._chMake(q); },
  _chSelect(f) { try { f.focus({ preventScroll: true }); f.select(); f.setSelectionRange(0, f.value.length); } catch { /* then by hand */ } },
  _chSay(s, cls = '') { const e = this.el.querySelector('.p-say'); e.textContent = s; e.className = `p-say say ${cls}`; },
  async _chMake(q) {
    const el = this.el, go = el.querySelector('.p-go'), kept = this.chLinks ??= new Map(), key = `${q.track}|${q.ghost}`; let r = kept.get(key); if (this.chBusy === el) return; go.dataset.a = this.chSheet ? 'chpass' : 'chcopy'; go.querySelector('b').textContent = t(this.chSheet ? 'ch.share' : 'ch.copy');
    if (!r) { this.chBusy = el; go.classList.add('wait'); go.setAttribute('aria-disabled', 'true'); this._chSay(t('ch.make')); r = await make(q.track, q.ghost, this.net); if (this.chBusy === el) this.chBusy = null; if (r.ok) kept.set(key, { ...r, replaced: false }); if (this.el !== el) return; go.classList.remove('wait'); go.removeAttribute('aria-disabled'); }
    if (r.ok) { const f = el.querySelector('input'); f.value = r.url; f.hidden = false; this._chSay(''); el.querySelector('[data-old]').hidden = !r.replaced; for (const b of el.querySelectorAll('[data-a=chcopy]')) b.hidden = false; this.chNow = { q, url: r.url }; return; }
    /* a refusal: the main button becomes the way on */ const k = r.why, [a, l] = /^(nick|key)$/.test(k) ? ['go:nick', 'bo.nick0'] : /^(gone|rules)$/.test(k) ? ['back', 'back'] : ['chagain', 'bo.retry']; this._chSay(t(has(`ch.${k}`) ? `ch.${k}` : has(`why.${k}`) ? `why.${k}` : 'why.offline'), 'bad'); go.dataset.a = a; go.querySelector('b').textContent = t(l);
  },
  /** true when the action belonged to the links. Share sheet and clipboard are asked here before anything is awaited */
  _actChallenge(n) {
    const el = this.el, ready = this.name === 'challenge' && this.chBusy !== el && this.chNow?.q === this.arg ? this.chNow : null;
    switch (n) {
      case 'challenge': { if (this.name !== 'arcres' || performance.now() - this.openT < 450) return true; const r = this.arg, c = this._chState(r), line = el.querySelector('[data-duelsay]'); if (c.s === 'nick') this.open('nick', 'back', true); else if (c.s === 'ok') this.open('challenge', { track: r.id, ghost: c.ghost, value: c.value }, true); else if (c.s && line) line.textContent = t('ch.wait'); return true; }
      case 'chlist': if (this.chRow) this.open('challenge', this.chRow, true); return true;
      case 'chagain': this._chMake(this.arg); return true;
      case 'chpass': { if (!ready) return true; const d = this.ui.def(ready.q.track), text = t(d.kind === 'drift' ? 'ch.msg.drift' : 'ch.msg', { c: name(d.name), v: said(d.kind, ready.q.value) }); pass(text, ready.url).then(s => { if (this.el !== el) return; this._chSay(s === 'sent' ? t('ch.shared') : s === 'failed' ? t('ch.noshare') : '', s === 'sent' ? 'good' : s === 'failed' ? 'bad' : ''); if (s === 'failed') this.focus(el.querySelector('.p-btn[data-a=chcopy]'), true); }); return true; }
      case 'chcopy': { if (!ready) return true; copy(ready.url).then(ok => { if (this.el !== el) return; this._chSay(t(ok ? 'ch.copied' : 'ch.hand'), ok ? 'good' : 'bad'); if (!ok) this._chSelect(el.querySelector('input')); }); return true; }
    } return false;
  },
};
