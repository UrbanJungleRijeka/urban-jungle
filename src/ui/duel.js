// Racing against one recorded run of the lists (docs/ONLINE.md): from a row of the lists, or from the result with one key. Mixed into Screens (same focus, keyboard, gamepad and mouse).
// Without a server, and for a run that cannot be loaded, nothing starts by surprise: one quiet line says so. Nicknames were typed by strangers: textContent only.
import { t, num, stamp } from './i18n.js';
import { goal } from './arcade_hud.js';
const WINS = ['day', 'week', 'all'], WAIT = 6000;
/** the run just ahead of v (ms or points): the nearest better one of somebody else that has a recorded run. No v yet: the slowest of the list */
export function ahead(rows, kind, v, extra = null) {
  const drift = kind === 'drift', L = [...rows ?? [], ...extra ? [extra] : []].filter(r => r?.ghost && !r.me && Number.isFinite(r.value) && (!Number.isFinite(v) || (drift ? r.value > v : r.value < v)));
  return L.reduce((a, r) => !a || (drift ? r.value < a.value : r.value > a.value) ? r : a, null);
}
const text = (kind, v) => !Number.isFinite(v) ? '' : kind === 'drift' ? num(Math.round(v)) : stamp(v / 1000, 2), pick = (a, b, f) => Number.isFinite(a) && Number.isFinite(b) ? f(a, b) : Number.isFinite(a) ? a : b;

export const DUEL = {
  /** can the run of this row be raced? Every row with a recorded run, on an open circuit. An arcade side without duel() knows only the first of each list */
  _canRun(d, r, rows) { return !!(r?.ghost && d && this.arc?.rivals && this.ui.open1(d) && (this.arc.duel || r === rows.find(q => q.ghost))); },
  /** makes the run of this row the rival, then starts. mark(true | false) shows that it is being fetched, say(text) the one line when it did not work */
  async _raceRow(d, win, r, mark, say) {
    if (this.dueling || this.due) return; const el = this.el, A = this.arc, me = this.dueling = { id: d.id }; let q = null; say(''); mark(true);
    try { q = A.duel ? await Promise.race([A.duel(d.id, { ghost: r.ghost, nick: String(r.nick ?? ''), value: r.value }), new Promise(f => setTimeout(f, WAIT, { ok: false, why: 'offline', cut: true }))]) : await this._firstOf(d.id, win, () => this.dueling === me); } catch (e) { console.warn('[ui] duel', e); }
    if (this.dueling !== me || this.el !== el) return; /* called off in the meantime: nobody starts */ if (q?.cut) this._duelStop(); /* what arrives now is too late and must not change the rival behind the player's back */ this.dueling = null;
    if (!q?.ok) { mark(false); if (q?.why !== 'late') say(t(q?.why === 'offline' ? 'why.offline' : 'du.gone')); return; } this.press(this.name === 'arcres' && A.session?.id === d.id ? 'rerun' : `drive:${d.id}`);
  },
  /** another page, another list, or too slow: the run that is being fetched is not wanted any more, the kept choice counts again */
  _duelStop() { const q = this.dueling; if (!q) return; this.dueling = null; try { this.arc?.duel?.(q.id, null); } catch (e) { console.warn('[ui] duel', e); } },
  /** the way before duel(): the first of a list as a kept choice, as soon as its run is there */
  async _firstOf(id, win, live) { const A = this.arc, end = performance.now() + WAIT, state = () => A.rivals(id).find(o => o.key === win)?.state; while (state() === 'loading' && live() && performance.now() < end) await new Promise(f => setTimeout(f, 80)); const s = state(); if (s !== 'ready') return { ok: false, why: s === 'offline' || s === 'loading' ? 'offline' : 'gone' }; if (live()) A.setRival(id, win); return { ok: true }; },

  // ---------------------------------------------------------------- lists: a press on a row
  _boardRace(place) { const d = this.ui.def(this.boardId), q = this.boardRows?.get(place), li = this.el.querySelector(`[data-a="race:${place}"]`), line = this.el.querySelector('[data-say]'); if (!d || !q || !li) return; this._raceRow(d, this.win, q, on => li.classList.toggle('wait', on), s => { line.textContent = s; line.classList.toggle('bad', !!s); }); },

  // ---------------------------------------------------------------- result: the ghost just ahead, one per list; the signs choose the list
  _duelOpen(r) {
    const d = this.ui.def(r.id), o = this.arc.save?.runs?.[r.id], D = this.duel = { d, r, sets: {}, m: Math.max(r.medal ?? 0, o?.m ?? 0) }; if (!d || !this.arc.rivals) return;
    D.v = d.kind === 'drift' ? pick(r.score, o?.best ?? o?.score, Math.max) : pick(r.t, o?.t, Math.min) * 1000; this._duelFill(); this._duelPaint();
  },
  /** has the server answered about this run, or will it never be asked? Before that a list still speaks of the time before the run */
  _duelKnown() { const { d, r } = this.duel, U = this.ui; return U.sent?.track === d.id || U.ranked?.track === d.id || r.pen > 0 || r.backs > 0 || !this.net?.nick?.(); },
  /** asks the three lists; again after the own result has arrived there */
  _duelFill() {
    const D = this.duel, N = this.net; if (!D?.d || !N?.board) return;
    for (const w of WINS) N.board(D.d.id, w).then(r => { if (this.duel !== D) return; const rows = r?.ok ? r.rows ?? [] : [], first = rows.find(q => q.ghost), near = ahead(rows, D.d.kind, D.v, r?.ahead ?? null); /* without duel() only the first of a list can be raced */ D.sets[w] = { ok: !!r?.ok, row: this.arc.duel || !near ? near : first?.me ? null : first, place: r?.me?.place ?? null }; this._duelPaint(); }).catch(() => {});
  },
  /** what the button speaks of: the list the player chose, else the one whose ghost is nearest; without a ghost ahead Nevia, and once she is beaten the own best run */
  _duelNow() {
    const D = this.duel, S = D.sets, gap = w => Math.abs(S[w].row.value - D.v), win = this.duelWin ?? WINS.filter(w => S[w]?.row).reduce((a, w) => !a || gap(w) < gap(a) ? w : a, null) ?? 'day'; if (S[win]?.row) return { win, row: S[win].row };
    const L = this.arc.rivals(D.d.id) ?? [], me = D.m >= 4 && L.find(o => o.key === 'me' && o.state === 'ready'), g = goal(D.d, this.arc.pace?.(D.d.id) ?? 4) /* she drives for the next medal */, drift = D.d.kind === 'drift'; return me ? { win, key: 'me', nick: t('ri.me'), value: drift ? me.score : me.t * 1000 } : { win, key: 'nevia', nick: t('a.nevia'), value: drift ? g.score : g.t * 1000 };
  },
  _duelPaint() {
    const D = this.duel, el = this.name === 'arcres' && this.el; if (!el || !D?.d || !this.arc.rivals) return; const b = el.querySelector('[data-a=ghost]'), signs = el.querySelector('.p-signs'), q = this._duelNow(), P = this.ui.sent?.track === D.d.id ? this.ui.sent.places : null, known = this._duelKnown();
    if (b) { b.querySelector('.nm').textContent = String(q.row?.nick ?? q.nick ?? ''); b.querySelector('.v').textContent = text(D.d.kind, q.row?.value ?? q.value); }
    if (signs) { signs.hidden = !WINS.some(w => D.sets[w]?.ok); for (const s of signs.querySelectorAll('[data-win]')) { const w = s.dataset.win, n = P?.[w] ?? (known ? D.sets[w]?.place : null), on = w === q.win; s.classList.toggle('on', on); s.setAttribute('aria-pressed', on); s.querySelector('.n').textContent = Number.isFinite(n) ? `${n}.` : '–'; s.querySelector('.nm').textContent = String(D.sets[w]?.row?.nick ?? ''); } }
  },
  /** key G, or the button. As with "next": not in the first moment, when a key may still belong to the drive */
  _duelGo() {
    const D = this.duel, b = this.el.querySelector('[data-a=ghost]'); if (!D?.d || !b || this.due || this.dueling || performance.now() - this.openT < 450) return true; const q = this._duelNow(), line = this.el.querySelector('[data-duelsay]');
    if (q.row) this._raceRow(D.d, q.win, q.row, on => b.classList.toggle('wait', on), s => { line.textContent = s; }); else { this.arc.setRival(D.d.id, q.key); this.press(this.arc.session?.id === D.d.id ? 'rerun' : `drive:${D.d.id}`); } return true;
  },
  _duelWin(w, d = 0) { if (!this.duel?.d) return; this.duelWin = w ?? WINS[(WINS.indexOf(this._duelNow().win) + d + 3) % 3]; const l = this.el.querySelector('[data-duelsay]'); if (l) l.textContent = ''; this.ctx.events.emit('ui', { name: 'move' }); this._duelPaint(); },

  // ---------------------------------------------------------------- selection: whom to race, a list in the panel of the circuit
  _opps() { return [...this.el.querySelectorAll('[data-opp]')]; },
  /** the list is painted anew: from here on the row is found by its key only */
  _oppSet(e) { const id = this._shownA; if (!e || !id || e.classList.contains('on')) return; this.arc.setRival(id, e.dataset.opp); this._rivalPaint(); },
  /** up from a card: the chosen opponent of the same circuit; up and down inside choose; down from the last one goes back to the card. True = dealt with */
  _oppMove(dy) {
    const L = this._opps(), c = this.cur, i = L.indexOf(c), go = this.el.querySelector('.p-side .p-go'), card = this.el.querySelector('.p-pick.on'), on = L.find(e => e.classList.contains('on')), to = e => { if (!e) return false; this.focus(e); if (e.dataset.opp) this._oppSet(e); return true; };
    if (c?.dataset.sel) return dy < 0 && to(on ?? L[0] ?? go); if (i >= 0) return dy > 0 ? to(L[i + 1] ?? go ?? card) : i > 0 && to(L[i - 1]); if (c && c === go) return dy > 0 ? to(card) : to(on ?? L.at(-1)); return false;
  },
};
