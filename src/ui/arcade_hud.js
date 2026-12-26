// Overlay of a race or drift session (docs/ARCADE.md 9.3). Reads only the `hud` object of the arcade module and its three event families.
// Static DOM; a node is written only when its value changes, and nothing is measured per frame.
import { t, has, stamp, delta, num, byThumb } from './i18n.js';
import { esc, glyph, hand, noBoost, revs, write } from './hud.js';
import * as SPEC from '../vehicle/phys/spec.js';
/** the realistic car drives the drift circuits too, on drift tyres. False with a spec.js from before them: then drift circuits keep the arcade car, its boost and its rules */
export const GRIP = SPEC.DRIFT_HELP !== undefined;
import { D as RULE, gradeOf } from '../arcade/drift.js';
const el = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; }, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const MED = ['b', 's', 'g', 'best'];
/** target of a medal (1 bronze .. 4 morčić) as {t, score} */
export const goal = (def, m) => { const v = def?.medals?.[MED[m - 1]]; return Array.isArray(v) ? { score: v[0], t: v[1] } : { t: v, score: 0 }; };
/** why a zone grade is below what its points are worth, or '' */
export const lowered = (g, pts, par) => 'SABC'.indexOf(gradeOf(pts, par || 1)) < 'SABC'.indexOf(g) ? t(g === 'C' ? 'a.hits' : 'a.hit') : '';
export const name = v => Array.isArray(v) ? v[document.documentElement.lang === 'en' ? 1 : 0] ?? v[0] : v ?? '';
export const medal = (m, cls = '') => `<i class="md m${m || 0} ${cls}"></i>`;
/** how fast Nevia drives, in words: races only, and only when her ghost is on the road. p = 2 silver, 3 gold, 4 full */
export const paceWord = (ctx, kind, p) => kind === 'race' && p >= 2 && p <= 4 && /both|nevia/.test(ctx.settings.arcadeGhosts ?? 'both') ? t(`pc.${p}`) : '';
/** medal from a time (and a score): for drift the lower of the two */
/** seconds at every gate for each medal of a race: [, bronze, silver, gold, Nevia]. Silver and gold are Nevia's run at that pace, bronze is far slower and only stretched */
export const parOf = (def, T) => { if (def?.kind !== 'race' || !T?.s?.length) return null; const at = m => { const g = goal(def, m).t, s = (T.paced && g > T.t && m > 1 ? T.paced(g).s : T.s.map(q => q * g / T.t)).slice(); s[s.length - 1] = g; return s; }; return [null, at(1), at(2), at(3), at(4)]; };
/** the medal a pace is good for. par as above, k = gate, was = the medal shown so far. Better at once when ahead of its time, but only where the medals are already apart; worse only when more is missing than the rest of the way can give back */
export const aimOf = (par, k, tm, was) => { let up = 0; for (let m = 4; m > 0 && !up; m--) if (tm <= par[m][k] && (m === 1 || par[m - 1][k] - par[m][k] >= 0.4)) up = m; const left = m => tm - par[m][k] <= 0.3 + 0.03 * (par[m].at(-1) - par[m][k]); if (up >= was) return up; for (let m = was; m > Math.max(up, 1); m--) if (left(m)) return m; return Math.max(up, 1); };
export const medalOf = (def, tm, score) => { let m = 0; for (let i = 1; i < 5; i++) { const g = goal(def, i); if (tm <= g.t && (def.kind !== 'drift' || score >= g.score)) m = i; } return m; };
// coach lines: which key they talk about, keyboard and gamepad
const KEYS = { go: ['W', 'RT'], boost: ['key.shift', 'X'], push: ['key.shift', 'X'], brake: ['S', 'LT'], slide: ['key.space', 'A'], slide2: ['key.space', 'A'], dslide: ['key.space', 'A'], hold: ['W', 'RT'], switch: ['A, D', 'LS'] };
/** the three or four lines that explain a kind of circuit, with the keys of the device in use */
export const how = (kind, pad) => { glyph.pad = pad; if (kind === 'drift' && GRIP && SPEC.DRIVE === 'real') kind = 'grip'; /* drift tyres: other rules than the arcade slide */ const g = k => glyph(k.startsWith('key.') ? t(k) : k), h = pad ? 'A' : 'key.space', b = pad ? 'X' : 'key.shift', B = pad ? 'LT' : hand('S'); return `<ul class="a-how">${[1, 2, 3, 4].filter(i => has(`how.${kind}.${i}`) && !(byThumb() && t(`how.${kind}.${i}`).includes('{b}')) /* no boost button on the glass */).map(i => `<li>${esc(t(`how.${kind}.${i}`, { h: '§h', b: '§b', s: '§s', n: num(RULE.push, 1) })).replace('§s', () => g(B)).replace('§h', () => g(h)).replace('§b', () => g(b))}</li>`).join('')}</ul>`; };
const ARC = 'M41 166A90 90 0 1 1 159 166', N = 100;

export class ArcadeHud {
  constructor(ui) {
    this.ui = ui; this.ctx = ui.ctx; this.c = new Map(); this.tick = 0; this.id = null; this.log = null; this.fin = null;
    const r = this.root = el('div', 'ahud off', `
      <section class="a-lap"><b class="st"></b><div class="a-bar"><u></u><i></i><div></div></div></section>
      <section class="a-clock"><b class="st"></b><span class="st" hidden></span><div class="a-wrong" hidden><b class="st"></b><span></span></div><div class="a-turn" hidden><svg viewBox="0 0 96 40"><path d="M8 4 26 20 8 36"/><path d="M38 4 56 20 38 36"/><path d="M68 4 86 20 68 36"/></svg><i class="nx" hidden><svg viewBox="0 0 36 40"><path d="M8 4 26 20 8 36"/></svg></i></div><div class="a-split st" hidden><i></i><b></b></div><div class="a-coach" hidden></div></section>
      <section class="a-goal"><div class="g" hidden><i class="md"></i><small></small><b class="st"></b></div><div class="pu" hidden><i class="pure"></i><small></small></div><div class="a-zone" hidden><b></b><span class="st"></span><u><i></i></u></div></section>
      <div class="a-banner st" hidden></div><div class="a-fin" hidden></div>
      <div class="a-low"><div class="a-run" hidden><b class="st"></b><div class="ring"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34"/><circle class="v" cx="40" cy="40" r="34" pathLength="${N}"/></svg><b class="st"></b></div><em class="a-push st" hidden></em></div><div class="a-say"></div></div>
      <div class="a-map"><canvas></canvas></div>
      <div class="a-speed"><svg viewBox="0 0 200 200"><path class="tr" d="${ARC}" pathLength="${N}"/><path class="bk" d="${ARC}" pathLength="${N}"/><path class="v" d="${ARC}" pathLength="${N}"/><path class="cut" d="${ARC}" pathLength="${N}"/></svg><b class="st"></b><small></small><em class="st"></em><span></span><i class="lm ab" hidden>ABS</i><i class="lm tc" hidden>TC</i></div>
      <div class="a-tape" hidden></div><div class="a-count st" hidden></div><div class="a-card" hidden></div>`);
    ui.root.append(r); const q = s => r.querySelector(s);
    this.e = { lap: q('.a-lap b'), bar: q('.a-bar i'), tk: q('.a-bar u'), dots: q('.a-bar div'), clock: q('.a-clock'), big: q('.a-clock>b'), sub: q('.a-clock>span'), split: q('.a-split'), sd: q('.a-split b'), g: q('.a-goal .g'), gi: q('.a-goal .md'), gn: q('.a-goal small'), gt: q('.a-goal .g b'), pu: q('.a-goal .pu'), pn: q('.a-goal .pu small'), zone: q('.a-zone'), zn: q('.a-zone b'), zp: q('.a-zone span'), zi: q('.a-zone u i'), turn: q('.a-turn'), nx: q('.a-turn .nx'), wrong: q('.a-wrong'), banner: q('.a-banner'), fin: q('.a-fin'), run: q('.a-run'), rp: q('.a-run>b'), ring: q('.ring .v'), rm: q('.ring b'), push: q('.a-push'), say: q('.a-say'), coach: q('.a-coach'), map: q('.a-map'), cv: q('.a-map canvas'), sp: q('.a-speed'), arc: q('.a-speed .v'), num: q('.a-speed>b'), unit: q('.a-speed small'), gear: q('.a-speed em'), blab: q('.a-speed span'), tape: q('.a-tape'), count: q('.a-count'), card: q('.a-card') };
    const E = this.ctx.events; E.on('race', e => this._race(e)); E.on('drift', e => this._drift(e)); E.on('boost', e => this._boost(e)); E.on('toast', e => { if (this.on) this._tape(e?.text); });
    addEventListener('resize', () => { this.box = 0; });
  }
  get arc() { return this.ui.arc; }
  /** no boost here (races): nothing is said that is only good for it (slides, near passes) */
  /** a race with the realistic car: no words of praise, no zones. A drift circuit keeps them, only the boost is gone there (real) */
  get plain() { return this.real && this.kind !== 'drift'; }
  get real() { return (this.arc?.hud?.bar ?? !(this.kind === 'race' && noBoost(this.ctx))) === false; }
  set(k, node, v, fn) { if (this.c.get(k) === v) return; this.c.set(k, v); fn ? fn(v) : write(node, v); }
  show(on) { if (this.on === on) return; this.on = on; this.box = 0; this.root.classList.toggle('off', !on); }
  lang() { this.c.clear(); }
  get pad() { return this.ctx.mods.input?.state?.device === 'gamepad'; }

  // ---------------------------------------------------------------- short messages
  _later(k, node, ms) { clearTimeout(this[k]); node.hidden = false; this[k] = setTimeout(() => { node.hidden = true; }, ms); }
  _again(node) { node.style.animation = 'none'; void node.offsetWidth; node.style.animation = ''; }
  /** one trick line at a time; an important one is not pushed away within its first 0.7 s */
  say(text, pts = '', cls = '', rank = 1) { const now = performance.now(); if (this.sayR > rank && now - this.sayT < 700) return; this.sayR = rank; this.sayT = now; const n = el('div', `a-trick ${cls}`, `<b class="st"></b>${pts ? '<span class="st"></span>' : ''}`); n.firstChild.textContent = text; /* may hold the nickname of a stranger */ if (pts) n.lastChild.textContent = pts; this.e.say.replaceChildren(n); clearTimeout(this._say); this._say = setTimeout(() => n.remove(), 1500); }
  banner(text, small = '', cls = '', ms = 1700) { const b = this.e.banner; b.className = `a-banner st ${cls}`; b.innerHTML = `${esc(text)}${small ? `<small>${esc(small)}</small>` : ''}`; this._later('_ban', b, ms); this._again(b); }
  _tape(text) { if (!text) return; const b = this.e.tape; b.textContent = text; this._later('_tp', b, 3600); this._again(b); }
  count(text, go) { const c = this.e.count; c.textContent = text; c.className = `a-count st ${go ? 'go' : ''}`; this._later('_ct', c, go ? 650 : 700); this._again(c); }
  _clear() { const e = this.e; for (const k of ['_ban', '_tp', '_ct', '_say', '_cd']) clearTimeout(this[k]); for (const n of [e.banner, e.tape, e.count, e.card, e.fin]) n.hidden = true; e.say.replaceChildren(); this.sayR = 0; }

  // ---------------------------------------------------------------- events
  _begin(id) { this._help(id); this.aim = 0; this.gap = this.more = null; this.tip = this.pushT = 0; this.fin = null; this.finT = 0; this._clear(); const run = this.arc?.save?.runs?.[id]; this.log = { id, prev: run ? { ...run } : null, gates: [], pen: 0, chain: 0, grades: {} }; }
  _race(e) {
    if (!e) return; const L = this.log;
    switch (e.phase) {
      case 'grid': this._begin(e.id); this._card(e.id); break;
      case 'restart': this._begin(e.id ?? this.id); break;
      case 'count': if (!this.log) this._begin(this.arc?.hud?.id); this._offCard(); this.count(String(e.n)); break;
      case 'go': this.count(t('a.kreni'), true); if (e.perfect) this.say(t('tr.perfect'), this.real ? '' : '+30', 'good', 3); break;
      case 'gate': this._aim(e); L?.gates.push({ t: e.t, d: Number.isFinite(e.d) ? e.d : null }); if (e.row >= 5) this.say(t('tr.row', { n: e.row }), '', '', 0); break;
      case 'miss': if (L) L.pen += e.pen ?? 3; this.banner(t('a.miss'), `+${e.pen ?? 3} s`, 'bad'); break;
      case 'lap': if (e.last) this.banner(t('a.lastlap'), stamp(e.t, 1), 'last'); else this.banner(t('a.laptime', { i: e.lap }), stamp(e.t, 1)); break;
      case 'putback': if (L) L.pen += e.pen ?? 0; if (e.pen) this.say(t('a.back'), `+${e.pen} s`, 'bad', 2); break;
      case 'crash': if (L) { L.pen += e.pen ?? 0; L.hits = (L.hits ?? 0) + 1; } if (e.pen) this.say(t('a.crash'), `+${e.pen} s`, 'bad', 3); if (e.first) this._tape(t('a.crash.d')); break; // straight into a wall costs time; why, once per player
      case 'finish': if (L && e.splits?.length) L.gates = e.splits.map((s, k) => ({ t: s, d: Number.isFinite(e.ref?.[k]) ? s - e.ref[k] : null })); if (L && Number.isFinite(e.pen)) L.pen = e.pen; if (L && e.chain) L.chain = e.chain; this.fin = { ...e, log: L }; this.finT = 0; this._clear(); break;
      case 'pass': if (/^(nevia|self|top)$/.test(e.who) && !this.fin && this.e.banner.hidden && !(this.sayR > 0 && performance.now() - this.sayT < 1500)) this.say(t(`tr.${e.who}.${e.ahead ? 'behind' : 'ahead'}`, { n: String(e.nick ?? this.arc?.hud?.ghosts?.find(g => g.who === 'top')?.nick ?? '') }), e.who === 'nevia' && e.pace < 4 ? t(`pc.s.${e.pace}`) : '', e.ahead ? 'good' : '', 0); break; // the duel: only where no other word stands
      case 'quit': this.fin = null; this.log = null; this._clear(); break;
    }
  }
  /** after the line: half a second for the picture alone, then the time, then the medal lands beside it. Real seconds, slow motion does not stretch them */
  finish(dt) {
    const f = this.fin, e = this.e.fin, was = this.finT; this.finT += dt; if (was <= 0.5 && this.finT > 0.5) { e.innerHTML = `<b class="st">${this.kind === 'drift' ? `${num(f.score)}<span>${stamp(f.t, 2)}</span>` : stamp(f.t, 2)}</b>`; e.hidden = false; }
    if (this.finT > 0.9 && f.medal && !f.told) { f.told = true; e.insertAdjacentHTML('afterbegin', medal(f.medal)); this.ctx.events.emit('ui', { name: 'medal', m: f.medal }); }
  }
  /** at a gate: which medal the pace is good for, and the gap to it */
  _aim(e) {
    const H = this.arc?.hud; if (this.kind === 'drift') { const T = H?.target, n = T ? T.score - (H.score || 0) : 0; this.more = n > 0 ? { m: T.m, n, t0: e.t } : null; return; } // drift goes by points: how many are missing, and for which medal
    const d = this.ui.def(H?.id), T = this.arc?.nevia?.get?.(H?.id); if (this.parT !== T || this.parD !== d) { this.parT = T; this.parD = d; this.par = parOf(d, T); } const P = this.par, v = P?.[4][e.k]; if (!Number.isFinite(v) || !Number.isFinite(e.t)) return;
    this.aim = aimOf(P, e.k, e.t, this.aim || H.pace || 2); this.gap = { m: this.aim, d: e.t - P[this.aim][e.k], t0: e.t, n: e.k };
  }
  _drift(e) {
    if (!e || this.plain) return; const L = this.log;
    if (e.phase === 'start' && /^slide/.test(this.arc?.hud?.coach?.key ?? '')) this.say(t('tr.first'), '', 'good', 3);
    else if (e.phase === 'link' && e.kind === 'flow') this.say(e.n > 2 ? t('tr.flow.n', { n: e.n }) : t('tr.flow'), e.pts ? `+${num(e.pts)}` : '', 'good', 2); // one bend linked to the next
    else if (e.phase === 'link' && e.kind !== 'hold') this.say(t(`tr.${e.kind}`), e.pts ? `+${num(e.pts)}` : '', '', 1);
    else if (e.phase === 'bank') { if (L) L.chain = Math.max(L.chain, e.pts * e.mult); if (e.pts * e.mult >= 200) this.say(t('tr.bank'), `+${num(e.pts * e.mult)}`, 'good', 2); }
    else if (e.phase === 'lost') { const kept = Math.round(e.pts ?? 0); if (kept + (e.gone ?? 0) > 60) this.say(t(`tr.lost.${e.why}`), kept > 0 ? t('tr.kept', { n: num(kept) }) : '', 'bad', 3); }
    else if (e.phase === 'grade') { if (L && (L.grades[e.id]?.pts ?? -1) < e.pts) L.grades[e.id] = { g: e.grade, pts: e.pts, par: e.par }; const z = this.def?.zones?.find(q => q.id === e.id); if (e.pts > 0 && (e.grade !== 'C' || this.kind === 'drift')) { const low = lowered(e.grade, e.pts, e.par); this.banner(e.grade, `${name(z?.name)}  ${num(e.pts)}${low ? ` (${low})` : ''}`, `gr g${e.grade}`, low ? 2200 : 1500); } if (e.clean) this.say(t('tr.zone'), '', 'good', 3); }
  }
  _boost(e) {
    if (this.real) return;
    if (e?.phase === 'gain') { const k = { near: 'near', hair: 'near', needle: 'needle', wall: 'wallride', wallride: 'wallride', clip: 'clip' }[e.why]; if (k && this.kind !== 'drift') this.say(t(`tr.${k}`), `+${Math.round(e.n)}`, 'teal', 1); }
    else if (e?.phase === 'cut' || e?.phase === 'empty') { const s = this.e.sp; s.classList.remove('cut'); void s.offsetWidth; s.classList.add('cut'); }
  }
  /** title card on the grid: number, name, character line, targets */
  _card(id) {
    const d = this.ui.def(id), c = this.e.card; if (!d) return; const go = i => { const g = goal(d, i); return `<li>${medal(i)}<b class="st">${d.kind === 'drift' ? `${num(g.score)} <small>${stamp(g.t, 0)}</small>` : stamp(g.t, 1)}</b></li>`; };
    c.innerHTML = `<i class="a-stripes"></i><small class="st">${esc(t(d.kind === 'drift' ? 'a.drifts' : 'a.race1'))} ${d.id.slice(1)}</small><h2 class="st">${esc(name(d.name))}</h2><p>${esc(name(d.sub))}</p><ul>${[1, 2, 3, 4].map(go).join('')}</ul>${has(`a.gold.${id}`) ? `<p class="au">${esc(t(`a.gold.${id}`))}</p>` : ''}<p class="pc"></p>${this.help || this.ui.veiled ? how(d.kind, this.pad) : ''}`; this.c.delete('pace'); clearTimeout(this._cd); c.classList.remove('bye'); c.hidden = false; // stays until the count starts: a first start can wait longer than any timer
  }

  /** who has never finished a circuit of this kind gets three lines: on the title card, then beside the road for the first seconds. Shown once, after that they are in the pause menu */
  _help(id) { const k = this.ui.def(id)?.kind, R = this.arc?.save?.runs ?? {}, first = k && !this.ui.circuits.some(c => c.kind === k && R[c.id]); this.help = first ? k : null; } // the rules stand on the card of the grid until one circuit of the kind is done; on the road there is one short hint at a time
  /** the card goes with the first number of the count */
  _offCard() { const c = this.e.card; if (c.hidden || c.classList.contains('bye')) return; c.classList.add('bye'); clearTimeout(this._cd); this._cd = setTimeout(() => { c.hidden = true; c.classList.remove('bye'); }, 260); }

  // ---------------------------------------------------------------- frame
  _circuit(id) {
    this.id = id; this.c.clear(); const d = this.def = this.ui.def(id), B = this.B = this.ui.circuit(id); this.kind = d?.kind ?? 'race'; this.root.dataset.kind = this.kind; this.path = null; const laps = d?.loop ? d.laps : 1;
    if (B) { const p = this.path = new Path2D(); for (let i = 0; i < B.n; i += 2) p[i ? 'lineTo' : 'moveTo'](B.c[i * 3], B.c[i * 3 + 2]); if (d.loop) p.closePath(); else p.lineTo(B.c[(B.n - 1) * 3], B.c[(B.n - 1) * 3 + 2]); }
    const tk = []; if (B) for (let l = 0; l < laps; l++) for (const g of B.gates) tk.push(`<s class="${g.finish ? 'l' : ''}" style="left:${((l + g.s / B.length) / laps * 100).toFixed(1)}%"></s>`); this.e.tk.innerHTML = tk.join(''); this.laps = laps;
    this.e.wrong.firstChild.textContent = t('a.wrong'); this.e.blab.textContent = t('a.boost'); this.mh = undefined;
  }
  update(dt) {
    const H = this.arc?.hud, e = this.e, S = this.ctx.settings; if (!H) return; this.tick++; if (H.id !== this.id || !this.c.size) this._circuit(H.id); const drift = this.kind === 'drift', v = this.ctx.mods.vehicle?.state, pad = this.pad;
    this.set('phase', null, H.phase, x => { this.root.dataset.phase = x; if (x !== 'grid') this._offCard(); }); this.set('early', null, /grid|count/.test(H.phase) || (H.phase === 'run' && (H.prog || 0) < 0.02 && H.t < 2.2), x => e.clock.classList.toggle('early', x)); // the word on the start gate hangs where the clock is
    if (H.phase === 'grid') this.set('pace', null, paceWord(this.ctx, this.kind, H.pace), x => { const p = e.card.querySelector('.pc'); if (p) p.textContent = x; }); // known as soon as her ghost is loaded
    // place in the run
    this.set('lap', e.lap, H.laps > 1 ? t('a.lap', { i: clamp(H.lap || 1, 1, H.laps), n: H.laps }) : t('a.gate', { i: H.gate ?? 0, n: H.gates ?? 0 })); this.set('prog', null, Math.round((H.prog || 0) * 250), x => { e.bar.style.transform = `scaleX(${x / 250})`; });
    const G = H.ghosts ?? []; this.set('gn', null, G.map(g => g.who).join(), () => { e.dots.innerHTML = G.map(g => `<s class="${g.who}"></s>`).join(''); }); for (let i = 0; i < G.length; i++) this.set(`g${i}`, null, Math.round((G[i].prog || 0) * 250), x => { if (e.dots.children[i]) e.dots.children[i].style.left = `${x / 2.5}%`; });
    // clock, score, split
    const clock = stamp(Math.max(0, H.t || 0), 1); if (drift) { this.set('big', e.big, num(H.score || 0)); this.set('sub', e.sub, clock); } else this.set('big', e.big, clock); this.set('subh', null, !drift, x => { e.sub.hidden = x; });
    const race = !drift && !!this.arc.nevia?.get?.(H.id), gap = race ? this.gap : null, gon = !!gap && H.t - gap.t0 < 1.6 && H.t >= gap.t0; if (race) this.set('gap', null, gon ? `${gap.m}|${gap.n}` : '', x => { e.split.hidden = !x; if (!x) return; const q = Math.round(gap.d * 10) / 10; e.split.className = `a-split st ${q <= 0 ? 'up' : 'down'}`; e.sd.textContent = `${t(`a.to.${gap.m}`)} ${q ? (q > 0 ? '+' : '\u2212') : ''}${num(Math.abs(q), 1)}`; this._again(e.split); }); // named: to the medal in the corner
    if (drift) { const M = this.more, on = !!M && H.t >= M.t0 && H.t - M.t0 < 1.6; this.set('more', null, on ? `${M.m}|${M.n}|${M.t0}` : '', x => { e.split.hidden = !x; if (!x) return; e.split.className = 'a-split st more'; e.sd.textContent = t('a.more', { m: t(M.m > 3 ? 'a.to.m' : `a.to.${M.m}`), n: num(M.n) }); this._again(e.split); }); }
    const sp = race || drift ? null : H.split, son = !!sp && Number.isFinite(sp.d) && (sp.t0 === undefined || H.t - sp.t0 < 1.6); if (!race && !drift) this.set('sp', null, son ? sp.d.toFixed(2) : '', x => { e.split.hidden = !x; if (x) { e.split.className = `a-split st ${+x <= 0 ? 'up' : 'down'}`; e.sd.textContent = `${t('a.to.own')} ${delta(+x)}`; this._again(e.split); } });
    // the target that can still be reached
    let T = H.target; if (race && T) { let m = this.aim || H.pace || T.m; while (m > 1 && H.t > goal(this.def, m).t) m--; T = { m, ...goal(this.def, m) }; } this.set('tg', null, T?.m ? `${T.m}|${T.t}|${T.score || 0}` : '', x => { e.g.hidden = !x; if (!x) return; e.gi.className = `md m${T.m}`; e.gn.textContent = t(`a.m${T.m}`); e.gt.innerHTML = drift ? `${num(T.score)}<small>${stamp(T.t, 0)}</small>` : stamp(T.t, 1); });
    this.set('pure', null, !!H.pure?.can && H.phase === 'run', x => { e.pu.hidden = !x; if (x) e.pn.textContent = t('a.pure'); }); // a clean run is still possible: goes out without a word
    const Z = this.plain ? null : H.zone; this.set('zn', null, Z?.id ?? '', x => { e.zone.hidden = !x; if (x) e.zn.textContent = name(Z.name); }); if (Z) { this.set('zp', e.zp, num(Z.pts || 0)); this.set('zi', null, Math.round(clamp((Z.pts || 0) / (Z.par || 1), 0, 1) * 60), x => { e.zi.style.transform = `scaleX(${x / 60})`; }); }
    // chain
    const run = drift && (H.run || 0) > 0; this.set('run', null, run, x => { e.run.hidden = !x; }); if (run) { this.set('rp', e.rp, num(H.run)); this.set('rm', e.rm, `×${num(H.mult || 1, H.mult % 1 ? 2 : 0)}`); this.set('rh', null, Math.round(clamp(H.hold ?? 1, 0, 1) * 50), x => { e.ring.style.strokeDashoffset = N - x * 2; e.run.classList.toggle('late', x < 18); }); }
    // boost makes a slide worth more: said beside the multiplier while it counts
    const A = this.arc, pushed = drift && !this.real && !!H.boostOn && (A.drift ? A.drift.sliding : H.run > 0); this.pushT = pushed ? 0.6 : Math.max(0, (this.pushT ?? 0) - dt); this.set('push', null, run && this.pushT > 0, x => { e.push.hidden = !x; if (x) e.push.textContent = t('tr.push', { n: num(RULE.push, 1) }); });
    // corner, wrong way
    const go = this.arc.session, C = H.wrong || go?.abs - go?.s0 < 15 ? null : H.corner; /* the first 15 m belong to the start gate: its word and lamps hang where this sign stands */ const C2 = C?.next; this.set('cn', null, C ? `${C.dir}${C.level}${C2 ? C2.dir + C2.level : ''}` : '', x => { e.turn.hidden = !x; if (!x) return; e.turn.className = `a-turn ${C.dir} l${C.level}`; e.nx.hidden = !C2; if (C2) e.nx.className = `nx ${C2.dir} l${C2.level}`; }); // the small arrow below: a second bend follows at once
    this.set('ww', null, H.wrong ? pad ? 2 : 1 : 0, x => { e.wrong.hidden = !x; if (x) { glyph.pad = pad; e.wrong.lastChild.innerHTML = `${glyph(pad ? 'View' : 'R')} ${esc(t(byThumb() ? 'a.tapback' : 'a.back'))}`; } });
    // speed and boost
    const real = this.real; this.set('real', null, real, x => { e.sp.classList.toggle('revs', x); for (const l of e.sp.querySelectorAll('.lm')) l.hidden = !x; });
    const mph = S.units === 'mph', ms = Math.abs(v?.speed ?? H.speed ?? 0), fake = this.arc.fake ? Math.abs(H.speed) : ms; this.set('num', e.num, Math.round(fake * (mph ? 2.2369 : 3.6))); this.set('un', e.unit, mph ? 'mph' : 'km/h'); const g = (this.arc.fake ? H.gear : v?.gear) ?? 0; this.set('gear', e.gear, g < 0 ? 'R' : g === 0 ? 'N' : String(g));
    if (real) revs(this, e, v, dt); else { const m = clamp(this.ctx.arcade?.meter ?? 0, 0, 1); this.set('arc', null, Math.round(m * 100), x => { e.arc.parentNode.style.strokeDashoffset = N - x; e.sp.dataset.b = x >= 99 ? 'full' : x < 8 ? 'low' : ''; }); this.set('bon', null, !!H.boostOn, x => e.sp.classList.toggle('on', x)); }
    // coach
    let K = H.coach ?? this._tip(H, pushed, dt); if (K && H.phase === 'run' && /^(ac\.)?go$/.test(K.key)) K = null; /* "when GO lights up" is over with GO */ if (K && real && (this.plain ? /^(boost|push|slide|slide2|slid|near)$/ : /^(boost|push|slide2|slid|near)$/).test(K.key)) K = null; if (K && /^(hold|switch)$/.test(K.key)) { this.slideT = Math.abs(H.beta || 0) > 8 ? 0.8 : (this.slideT ?? 0) - dt; if (this.slideT <= 0) K = null; } /* what to do in a slide is said in a slide */ if (K && byThumb() && /^(ac\.)?(boost|push|slide2)$/.test(K.key)) K = null; const cid = K ? String(K.key).replace(/^ac\./, '') : ''; this.set('co', null, K && has(`ac.${cid}`) ? `${cid}|${pad}|${hand('W')}` : '', x => { e.coach.hidden = !x; e.coach.classList.toggle('low', cid === 'go'); /* the lights of the start stand where the other lines are */ if (!x) return; const k = hand(KEYS[cid]?.[pad ? 1 : 0] ?? K.k ?? ''); glyph.pad = pad; const s = esc(t(`ac.${cid}`, { k: '§', n: num(RULE.push, 1) })).split('§'); e.coach.innerHTML = s.length > 1 ? `${s[0]}${glyph(k.startsWith('key.') ? t(k) : k)}${s[1]}` : s[0]; this._again(e.coach); });
    const mm = S.minimap !== false; this.set('mm', null, mm, x => { e.map.hidden = !x; }); if (mm && v) this._map(v, H, dt);
  }
  /** first drift run: after the lines of the circuit one about the boost bonus, until it was used or 8 s have gone */
  _tip(H, pushed, dt) {
    const Q = this.arc.session; if (this.tip === 2 || this.id !== 'd01' || !Q?.first || H.phase !== 'run' || Q.todo?.length) return null; if (!this.tip) { if (H.boost < 0.2) return null; this.tip = 1; this.tipT = this.tipOn = 0; }
    this.tipT += dt; if (pushed) this.tipOn += dt; if (this.tipT > 8 || (this.tipOn > 0.8 && this.tipT > 2)) this.tip = 2; return this.tip === 1 && !this.real ? { key: 'push' } : null;
  }
  /** the city turned with the car, darkened; only the circuit is drawn strong */
  _map(v, H, dt) {
    const c = this.e.cv; if (!this.box) { this.box = c.clientWidth; if (!this.box) return; } const dpr = Math.min(2, devicePixelRatio || 1), n = Math.round(this.box * dpr); if (c.width !== n) c.width = c.height = n; const g = this.g ??= c.getContext('2d'), M = this.ui.map, B = this.B, span = 210 + clamp(fakeSpeed(H, v, this.arc) / 40, 0, 1) * 130; this.span = this.span ? this.span + (span - this.span) * Math.min(1, dt * 1.6) : span;
    const pose = this.arc.fake && H.pose ? H.pose : { x: v.pos.x, z: v.pos.z, h: v.heading }; let dh = pose.h - (this.mh ?? pose.h); dh = ((dh + 540) % 360) - 180; this.mh = (this.mh ?? pose.h) + (Math.abs(dh) > 100 ? dh : dh * Math.min(1, dt * 5)); const px = n / this.span, a = -this.mh * Math.PI / 180, cy = n * 0.68, R = this.span * 0.9;
    M.turned(g, n, pose.x, pose.z, a, px, cy, R);
    const u = dpr / px; if (this.path) { g.lineJoin = g.lineCap = 'round'; g.strokeStyle = '#0b1416'; g.lineWidth = 9 * u; g.stroke(this.path); g.strokeStyle = '#f3ead4'; g.lineWidth = 5 * u; g.stroke(this.path); }
    if (B) { const N2 = B.gates.length; g.lineCap = 'butt'; for (let i = 0; i < N2; i++) { const q = B.gates[i], h = q.heading * Math.PI / 180, cx = Math.cos(h) * 7 * u, sz = Math.sin(h) * 7 * u, nx = i === (H.gate ?? 0) % N2; if (Math.abs(q.x - pose.x) > R || Math.abs(q.z - pose.z) > R) continue; g.strokeStyle = nx ? '#e3ae45' : '#0b1416'; g.lineWidth = (nx ? 4.5 : 2) * u; const k = nx ? 1.35 : 0.42; g.beginPath(); g.moveTo(q.x - cx * k, q.z - sz * k); g.lineTo(q.x + cx * k, q.z + sz * k); g.stroke(); }
      for (const q of H.ghosts ?? []) { const i = Math.floor(((q.prog || 0) * this.laps % 1) * (B.n - 1)) * 3; g.fillStyle = q.who === 'nevia' ? '#49b9bb' : q.who === 'top' ? '#f3ead4' : '#e3ae45'; g.strokeStyle = '#0b1416'; g.lineWidth = 1.6 * u; g.beginPath(); g.arc(B.c[i], B.c[i + 2], 4.6 * u, 0, 7); g.fill(); g.stroke(); } }
    g.setTransform(1, 0, 0, 1, 0, 0); M.arrow(g, n / 2, cy, (pose.h - this.mh) * Math.PI / 180, 8.5 * dpr);
  }
}
const fakeSpeed = (H, v, A) => A.fake ? H.speed : Math.abs(v.speed);
