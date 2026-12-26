// Sound of the racing and drifting modes (docs/ARCADE.md 11), all of it synthesised like the rest. Lives inside a running Soundscape: audio.js creates it
// after init() and calls update() behind the soundscape's own. It listens to `race`, `drift` and `boost` and reads ctx.arcade; it works with the radio off.
//   sc.music ── musG ┐            sc.eng ── engG ── sc.game        own gains, so the soundscape can keep moving its own knobs
//   music.js ─────────┤ sc.master
//   sc.ambFade ─ ambG┘
import { BANK } from './synth.js';
import { TAU, sin, exp, max, min, S, T, clamp, semi, N, R, W, buf, modes, burst, thump, finish, fold, pluck } from './kit.js';
import { RaceMusic } from './music.js';

Object.assign(BANK, {
  arcBeat: [S, () => finish(burst(modes(buf(0.4), [[523.25, 1, 0.075], [1046.5, 0.3, 0.05], [1569.75, 0.12, 0.03]]), 0, 0.3, 2500, 1, T, 0.004))],
  arcGo: [S, () => finish(burst(modes(buf(1.1), [[1046.5, 1, 0.2], [1318.5, 0.55, 0.2], [1568, 0.5, 0.2], [2093, 0.3, 0.12], [523.25, 0.5, 0.16]]), 0, 0.5, 3000, 0.8, T, 0.01))],
  arcGate: [S, () => finish(modes(buf(0.7), [[784, 1, 0.09], [1568, 0.4, 0.07], [2352, 0.15, 0.04], [1176, 0.6, 0.12, 0.055], [2352, 0.18, 0.06, 0.055]]))],
  arcMiss: [S, () => finish(burst(thump(modes(buf(0.6), [[164, 1, 0.09], [174, 0.8, 0.09], [330, 0.25, 0.05]]), 0, 0.8, 120, 70, 0.07), 0, 0.5, 420, 0.8, T, 0.03))],
  arcTone: [S, () => finish(modes(buf(0.35), [[880, 1, 0.06], [1760, 0.25, 0.04], [2640, 0.1, 0.02]]))],
  arcWhoosh: [S, () => finish(burst(burst(thump(buf(1.1), 0.02, 0.7, 70, 42, 0.12), 0, 1.5, 500, 0.8, 0.07, 0.16, 3200), 0.03, 0.8, 5200, 0.7, 0.05, 0.09, 1800))],
  arcOff: [S, () => finish(burst(burst(buf(1), 0, 1, 3000, 0.8, 0.012, 0.12, 300), 0.01, 0.4, 6200, 1.2, 0.01, 0.05, 2400))],
  arcEmpty: [S, () => { const d = buf(0.16); for (const [t, g] of [[0, 1], [0.05, 0.6]]) { modes(d, [[620, 0.8, 0.007], [1480, 0.4, 0.004]], t, g); burst(d, t, 0.6 * g, 2400, 1, T, 0.004); } return finish(d); }],
  arcFull: [S, () => finish(modes(buf(1.3), [[1396.9, 0.6, 0.16], [2093, 1, 0.24, 0.07], [4186, 0.22, 0.12, 0.07], [6279, 0.07, 0.05, 0.07]]))],
  arcTick: [S, () => finish(burst(modes(buf(0.22), [[659.3, 1, 0.035], [1318.5, 0.45, 0.025], [2637, 0.2, 0.012]]), 0, 0.35, 3400, 1, T, 0.003))],
  arcClip: [S, () => finish(modes(buf(1), [[1864.7, 1, 0.16], [1871, 0.6, 0.15], [4680, 0.4, 0.06], [7900, 0.14, 0.03], [932, 0.2, 0.1]]))],
  arcSlap: [S, () => finish(thump(burst(burst(buf(0.45), 0, 1.6, 900, 0.7, 0.035, 0.035, 2600), 0.035, 0.7, 3400, 0.8, 0.002, 0.02), 0.03, 0.5, 130, 60, 0.03))],
  arcMetal: [S, () => finish(burst(modes(buf(0.9), [[311, 0.5, 0.12], [743, 0.6, 0.14], [1291, 0.5, 0.1], [2143, 0.4, 0.08], [3527, 0.25, 0.05]]), 0, 1, 3200, 0.8, T, 0.03))],
  arcPaper: [S, () => { const d = buf(0.75); for (let k = 0; k < 9; k++) { const t = 0.028 * k + 0.02 * R() + (k > 5 ? 0.05 : 0); burst(d, t, 0.5 + 0.5 * R(), 1500 + 260 * k, 0.8, 0.002, 0.008 + 0.006 * R(), 3800); modes(d, [[540 + 70 * k, 0.28, 0.012]], t); } burst(d, 0.36, 0.9, 900, 0.7, 0.004, 0.03); return finish(thump(d, 0.36, 0.5, 170, 90, 0.03)); }],
  arcTear: [S, () => { const d = buf(0.6); let f = 0.006; for (let t = 0; t < 0.36; t += f) { f = 0.0035 + 0.006 * R(); burst(d, t, 0.35 + 0.65 * R(), 2200 + 5200 * t + 900 * R(), 0.8, T, 0.003); } burst(d, 0.36, 1.1, 2600, 0.7, T, 0.02, 700); return finish(d); }],
  arcStamp: [S, () => { const d = buf(0.9); thump(d, 0, 1.5, 110, 40, 0.11); burst(d, 0, 1.1, 480, 0.7, T, 0.035); modes(d, [[137, 0.6, 0.05], [233, 0.4, 0.04], [410, 0.2, 0.02]]); burst(d, 0.17, 0.22, 1700, 0.8, 0.004, 0.02); modes(d, [[690, 0.12, 0.01], [1130, 0.08, 0.008]], 0.18); return finish(d); }],
  arcTambura: [S, () => { const d = buf(2.6); [[50, 0, 0], [57, 0.02, 0], [62, 0.05, 15], [66, 0.075, 15], [69, 0.1, 15], [74, 0.125, 15]].forEach(([m, t, r], k) => pluck(d, N(m), t, 2.45 - t, k < 2 ? 1 : 0.7, r)); return finish(d); }],
  // a car goes by: air that swells and drops, over a low push
  arcPass: [S, () => finish(burst(burst(thump(buf(0.7), 0.07, 0.6, 150, 62, 0.08), 0, 1.3, 620, 0.9, 0.09, 0.10, 2300), 0.02, 0.5, 3600, 0.8, 0.07, 0.06, 1500))],
  // the player's own best run: two glassy ticks, the second one like an echo
  arcSelf: [S, () => finish(modes(buf(0.4), [[1174.7, 1, 0.035], [2349.3, 0.35, 0.02], [3520, 0.12, 0.012], [1174.7, 0.42, 0.045, 0.085], [2349.3, 0.12, 0.02, 0.085]]))],
  // two seconds lost: two dull notes downwards
  arcPen: [S, () => finish(modes(modes(buf(0.62), [[233.1, 1, 0.07], [466.2, 0.45, 0.05], [699.3, 0.3, 0.035], [1165, 0.12, 0.02]]), [[174.6, 1, 0.1], [349.2, 0.45, 0.07], [523.8, 0.3, 0.05], [873, 0.12, 0.03]], 0.15))],
  // into a drift zone: a breath upwards and one open fifth
  arcZone: [S, () => finish(burst(modes(buf(0.8), [[587.3, 0.7, 0.1], [880, 1, 0.16, 0.08], [1760, 0.22, 0.08, 0.08]]), 0, 0.35, 900, 0.9, 0.07, 0.05, 4200))],
  // smoke jets: a valve opens, air under pressure, a tail
  arcJet: [S, () => { const d = burst(burst(burst(buf(1.5), 0, 1.2, 2600, 0.6, 0.012, 0.22, 5200), 0, 0.7, 7200, 0.7, 0.006, 0.10), 0.05, 0.5, 900, 0.7, 0.05, 0.3, 500); return finish(thump(d, 0, 0.5, 120, 55, 0.05)); }],
  // a mortar in a street: a deep push and what comes back from the houses
  arcBoom: [S, () => finish(burst(burst(burst(thump(thump(buf(1.7), 0, 1.6, 95, 34, 0.17), 0.13, 0.35, 80, 38, 0.12), 0, 0.9, 420, 0.7, 0.002, 0.05), 0.12, 0.35, 700, 0.7, 0.02, 0.12), 0.27, 0.2, 520, 0.7, 0.03, 0.2))],
  // sparks: many tiny cracks, thinning out
  arcCrackle: [S, () => { const d = buf(1.5); for (let t = 0.02; t < 1.3; t += 0.006 + 0.05 * R() * (0.3 + t)) burst(d, t, (0.25 + 0.75 * R()) * (1.2 - 0.7 * t), 3200 + 5200 * R(), 1.4, T, 0.003 + 0.004 * R()); return finish(d); }],
  // a beat of the count: a heart, not a bell
  arcHeart: [S, () => finish(burst(thump(thump(buf(0.6), 0, 1.4, 82, 41, 0.09), 0.17, 0.6, 72, 40, 0.07), 0, 0.12, 300, 0.7, T, 0.02))],
  arcRoar: [S, () => { const d = buf(2.6); let a = 0, b = 0, c = 0; for (let i = 0; i < d.length; i++) { const t = i / S, n = W(); a += (n - a) * 0.05; b += (a - b) * 0.05; c += (n - c) * 0.3; const f = 0.75 + 0.25 * sin(TAU * 31 * t); d[i] = b * 7 * f + (c - a) * 0.34 + 0.16 * sin(TAU * 92 * t) * f + 0.05 * sin(TAU * 1480 * t + 0.6 * sin(TAU * 7 * t)); } return fold(d, 0.6); }],
});

const LOUD = 1.5; // cues have to get through a car at full throttle
const STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19], NEAR = { near: 1, needle: 1 };
/** the run of notes at the flag: no medal, bronze, silver, gold, Nevia beaten */
const FLAG = [[-5, 0], [0, 4, 7], [0, 4, 7, 12], [0, 4, 7, 12, 16], [0, 4, 7, 12, 16, 19, 24]];

export class ArcadeSound {
  constructor(sc) {
    this.sc = sc; this.ctx = sc.ctx; this.off = []; this.loops = null; this.duck = 0; this.last = false; this.medal = 0; this.pend = [];
    const { G, K } = sc, cut = (node, to) => { const g = G(1); node.disconnect(); node.connect(g); g.connect(to); return { node, g, to, k: K(g.gain, 1, 0.12) }; };
    this.musG = cut(sc.music, sc.master); this.ambG = cut(sc.ambFade, sc.master); this.engG = cut(sc.eng, sc.game); this.music = new RaceMusic(sc, sc.master); this.counting = false;
    const on = (t, f) => { const u = sc.ctx.events?.on?.(t, e => { if (e) f(e); }); if (u) this.off.push(u); };
    on('race', e => this._race(e)); on('drift', e => this._drift(e)); on('boost', e => this._boost(e)); on('ui', e => { if (e.name === 'medal') { this.landed = true; this.ui('arcStamp', 0.9, { rate: 1.1 }); if ((e.m ?? 0) > 2) this.sc.play('arcCrackle', this.sc.hit, { gain: 0.35, rate: 1.2 }); } });
  }
  /** interface sound; o.key: a later stop of the session cancels it while it waits */
  ui(name, gain, o = {}) { const s = this.sc.play(name, this.sc.ui, { gain: gain * LOUD, ...o }); if (s && o.delay) { this.pend.push(s); if (this.pend.length > 12) this.pend.shift(); } return s; }
  hush() { for (const s of this.pend) try { s.stop(); } catch { /* already over */ } this.pend.length = 0; }
  dip(v) { this.duck = max(this.duck, v); }

  _race(e) {
    switch (e.phase) {
      case 'grid': this.hush(); this.counting = false; this.dWas = 0; this.music.stop(); this.last = false; this.medal = 0; this._start(); break;
      case 'count': if (!this.counting) { this.counting = true; const n = e.n ?? 3; this.music.riser(n * (n > 2 ? 0.7 : 0.45), this._mood()); } this.dip(0.5); this.ui('arcBeat', 0.8); this.beats = this.beats || (e.n ?? 3); { const k = this.beats - (e.n ?? 1); this.sc.play('arcHeart', this.sc.hit, { gain: 0.9 + 0.2 * k, rate: 1 + 0.06 * k }); this.blip = 0.17; this.step = k; } break;
      case 'go': this.counting = false; this.beats = 0; this.dWas = 0; this.music.go(this._mood()); this.dip(0.5); this.ui('arcGo', 0.85); break;
      case 'gate': { const r = clamp((e.row ?? 0) - 1, 0, STEPS.length - 1); this.ui('arcGate', e.clean ? 0.62 : 0.45, { rate: semi(STEPS[r]) * (e.clean ? 1 : 0.75) }); if (Number.isFinite(e.d)) { this._split(e.d); if (e.d < 0 && e.d < (this.dWas ?? 0) - 0.03) { this.ui('arcTone', 0.5, { delay: 0.4, rate: semi(9) }); this.ui('arcClip', 0.32, { delay: 0.42, rate: 1.12 }); } this.dWas = e.d; } break; }
      case 'miss': this.dip(0.5); this.ui('arcMiss', 0.95); break;
      case 'lap': if (e.last) { this.last = true; this.music.hot = 1; this.dip(0.6); this.ui('arcFull', 0.5, { delay: 0.3 }); } break;
      case 'wrong': if (e.on) this.ui('arcMiss', 0.6, { rate: 1.3 }); break;
      case 'putback': this.ui('arcOff', 0.6, { rate: 0.6 }); break;
      case 'finish': { this.last = false; const m = this.medal = clamp(e.medal ?? 0, 0, 4), best = !!e.best && !e.first; this.landed = false; this._show(m, best); this.music.finish(m, best); this.dip(1); FLAG[m].forEach((s, i) => this.ui('arcTone', 0.62, { rate: semi(s), delay: i * 0.085 }));
        if (best) for (const [s, d] of [[0, 0.62], [5, 0.8]]) this.ui('arcFull', 0.5, { rate: semi(s), delay: d }); if (m > 2 || best) for (const p of [-0.7, 0.7]) this.sc.play('arcPaper', this.sc.hit, { gain: 0.75, pan: p, rate: 1.15 + 0.1 * p, delay: 0.08 + 0.05 * p }); break; } // the paper of dressing.js
      case 'final': this.music.final(); this.ui('arcBeat', 0.5, { rate: semi(7) }); break;
      case 'pass': this._pass(e); break;
      case 'crash': if (e.pen) this.ui('arcPen', 0.7, { delay: 0.25 }); break; // after the bang
      case 'result': this.dip(1); if (!this.landed) this.ui('arcStamp', this.medal ? 1.25 : 0.7, { rate: this.medal ? 1.06 - 0.05 * this.medal : 1.2 }); if (this.medal >= 4) this.ui('arcTambura', 0.95, { delay: 0.22 }); else if (this.medal === 3) this.ui('arcFull', 0.6, { delay: 0.25 }); break;
      case 'restart': this.hush(); this.counting = false; this.beats = this.dWas = 0; this.music.stop(0.05); this.last = false; this.medal = 0; this._start(); break;
      case 'quit': this.hush(); this.counting = false; this.music.stop(0.15); this.last = false; this._stop(); break;
    }
  }
  /** the show of party.js at the flag, by the same grades: jets, a deep push, crackle; a second salvo for Nevia beaten and a new best time */
  _show(m, best) {
    const g = m >= 4 ? 3 : m === 3 || best ? 2 : m > 0 ? 1 : 0, hit = (n, o) => this.sc.play(n, this.sc.hit, o); for (const p of [-0.75, 0.75]) hit('arcJet', { gain: [0.35, 0.6, 0.85, 0.9][g], pan: p, rate: 0.96 + 0.05 * p, delay: 0.02 + 0.02 * p }); if (g < 1) return;
    hit('arcBoom', { gain: [0, 0.6, 1, 1.05][g] }); if (g < 2) return; hit('arcCrackle', { gain: 0.55, pan: -0.35, delay: 0.1 }); hit('arcCrackle', { gain: 0.5, pan: 0.4, rate: 1.13, delay: 0.32 }); if (g > 2 || best) { hit('arcBoom', { gain: 0.7, rate: 1.16, delay: 0.5 }); for (const p of [-0.5, 0.5]) hit('arcJet', { gain: 0.5, pan: p, rate: 1.15, delay: 0.5 }); }
  }
  _mood() { return this.music.mood(this.ctx.arcade?.kind, this.ctx.mods.environment?.time ?? 12); }
  /** a ghost and the player change places. Nevia: a car goes by on her side and two notes of her tambura, up when she is passed, down when she passes. The own best run: a short, quieter glassy tick; Nevia cuts it off */
  _pass(e) {
    if (e.who === 'self') { this.own = this.ui('arcSelf', e.ahead ? 0.7 : 0.42, { rate: e.ahead ? semi(5) : semi(-2), pan: 0.5 * Math.sign(e.side ?? 0) }); return; }
    try { this.own?.stop(); } catch { /* already over */ } this.own = null;
    this.sc.play('arcPass', this.sc.hit, { gain: 0.95, pan: this._side(e), rate: e.ahead ? 1.05 : 0.88 }); (e.ahead ? [0, 5] : [3, -2]).forEach((s, i) => this.ui('mTamb', 0.6, { rate: semi(s), delay: 0.14 + 0.13 * i }));
  }
  /** faster than the reference: two notes up; slower: two notes down */
  _split(d) { const up = d <= 0; this.ui('arcTone', 0.42, { delay: 0.2, rate: up ? 1 : semi(-5) }); this.ui('arcTone', 0.5, { delay: 0.3, rate: up ? semi(5) : semi(-10) }); }
  _drift(e) {
    switch (e.phase) {
      case 'zone': if (e.on) this.ui('arcZone', 0.42); break;
      case 'link': { const n = clamp(Math.round(((e.mult ?? 1) - 1) * 3), 0, 24); if (e.kind === 'clip') this.ui('arcClip', 0.5, { pan: 0.4 * Math.sign(e.side ?? 0) }); if (e.kind === 'wall') this.sc.play('arcMetal', this.sc.hit, { gain: 0.6, pan: this._side(e) }); this.ui('arcTick', e.kind === 'hold' ? 0.4 : 0.55, { rate: semi(n) }); break; }
      case 'bank': this.dip(0.25); this.ui('arcPaper', clamp(0.45 + (e.pts ?? 0) * (e.mult ?? 1) / 9000, 0.45, 0.9)); break;
      case 'lost': this.dip(0.35); this.ui('arcTear', 0.75); break;
      case 'grade': { const n = { S: 4, A: 3, B: 2, C: 1 }[e.grade] ?? 1; this.dip(0.4); for (let i = 0; i < n; i++) this.ui('arcTone', 0.5, { rate: semi([0, 4, 7, 12][i]), delay: 0.12 + i * 0.075 }); if (e.clean) { this.ui('arcClip', 0.45, { delay: 0.12 + n * 0.075 }); this.sc.play('arcCrackle', this.sc.hit, { gain: 0.3, rate: 1.3, delay: 0.1 }); } break; }
    }
  }
  /** side of the thing that was near: -1 left, 1 right of the car, as heard from the camera behind it */
  _side(e) { return 0.85 * Math.sign(e.side ?? 0); }
  /** the racing car has no boost: nothing of it is heard */
  get real() { return this.ctx.mods.vehicle?.state?.profile === 'real'; }
  _boost(e) {
    if (this.real) return;
    switch (e.phase) {
      case 'on': this.dip(0.3); this.sc.play('arcWhoosh', this.sc.hit, { gain: 1.1 }); break;
      case 'off': this.sc.play('arcOff', this.sc.hit, { gain: 0.7 }); break;
      case 'cut': this.sc.play('arcOff', this.sc.hit, { gain: 0.8, rate: 0.75 }); break;
      case 'empty': this.ui('arcEmpty', 0.7); break;
      case 'full': this.ui('arcFull', 0.5); break;
      case 'gain': if (NEAR[e.why]) this.sc.play('arcSlap', this.sc.hit, { gain: 0.8 - 0.5 * clamp(e.gap ?? 0.3), pan: this._side(e), rate: 0.94 + 0.12 * Math.random() }); else if (e.why === 'wallride') this.sc.play('arcMetal', this.sc.hit, { gain: 0.5, pan: this._side(e) }); else if (e.why === 'clip') this.ui('arcClip', 0.5, { pan: 0.4 * Math.sign(e.side ?? 0) }); else if (e.why === 'start') this.ui('arcFull', 0.45, { rate: semi(-5), delay: 0.1 }); break;
    }
  }

  // ---- loops: they exist only while a circuit is driven
  _start() {
    if (this.loops || this.sc.dead) return; const { sc } = this, L = (name, rate) => { const l = sc.loop(name, sc.eng, 0); return { ...l, k: sc.K(l.g.gain, 0, 0.07), r: sc.K(l.s.playbackRate, rate, 0.08) }; };
    this.loops = { roar: L('arcRoar', 1) };
  }
  _end(l, tau = 0.08) { const t = this.sc.ac.currentTime; l.g.gain.cancelScheduledValues(t); l.g.gain.setTargetAtTime(0, t, tau); l.s.onended = () => { l.s.disconnect(); l.g.disconnect(); }; l.s.stop(t + tau * 6); }
  _stop() { if (this.loops) { this._end(this.loops.roar); this.loops = null; } }
  /** On the grid the car stands on the brake, but the player hears the engine: the throttle as it is held (input.gas), a short rev of its own with every beat, higher each time. Only a sound; the simulated engine takes over at the green light */
  _revs(step, A) {
    const sc = this.sc; if (A?.phase !== 'count' && A?.phase !== 'grid') { if (sc.rev) { sc.rev.k -= step * 6; if (sc.rev.k <= 0) sc.rev = null; } this.blip = 0; return; }
    const top = (this.ctx.mods.vehicle?.spec?.limiter ?? 6500) / 6500, r = sc.rev ??= { rpm: 900, load: 0, k: 1 }; r.k = 1; this.blip = max(0, (this.blip ?? 0) - step); const gas = clamp(this.ctx.mods.input?.state?.gas ?? 0), own = this.blip > 0 ? 0.42 + 0.14 * (this.step ?? 0) : 0, thr = max(gas, own), aim = 900 + 5000 * top * thr, up = aim > r.rpm;
    r.rpm += clamp(aim - r.rpm, -4200 * step, 13000 * step); if (gas > 0.8 && r.rpm > 5750 * top) r.rpm -= 420 * Math.random(); r.load = up || gas > 0.1 ? 0.25 + 0.6 * thr : 0;
  }
  update(step, dt) {
    const { sc } = this, A = this.ctx.arcade, H = this.ctx.mods.arcade?.hud, play = step > 0 && !this.ctx.state.paused, on = !!A?.active; if (play) this._revs(step, A); if (on && !this.loops) this._start(); else if (!on && this.loops) this._stop();
    this.duck = max(0, this.duck - dt * 1.6); const d = min(1, this.duck * 1.3); this.musG.k.set(1 - 0.6 * d); this.ambG.k.set((1 - 0.5 * d) * (on ? 0.7 : 1)); this.engG.k.set((1 - 0.35 * d) * (on && !this.real ? 1 + 0.12 * (A.boost ?? 0) : 1));
    const L = this.loops, s = this.ctx.mods.vehicle?.state, rpm = clamp((s?.rpm ?? 1500) / 6000), b = this.real ? 0 : clamp(A?.boost ?? 0), v = clamp(A?.speed ?? 0);
    // the music follows how loud the car is, so that it never covers engine and tyres
    this.music.update(dt, { paused: !play, speed: v, boost: b, drift: clamp(A?.drift ?? 0), chain: on ? clamp(((H?.mult ?? 1) - 1) / 3 * 0.6 + (H?.run ?? 0) / 4000 * 0.4) : 0, loud: max((s?.throttle ?? 0) * (0.45 + 0.55 * rpm), 0.85 * (sc.limit ?? 0)), view: sc.view, duck: d, slip: clamp(sc.limit ?? 0) }); if (!L) return;
    L.roar.k.set(b * (0.3 + 0.25 * rpm), b > 0.05 ? 0.06 : 0.12); L.roar.r.set(0.75 + 0.55 * rpm + 0.15 * v);
  }
  dispose() { for (const f of this.off) f(); this.off.length = 0; this.hush(); if (this.sc.ac.state !== 'closed') { this._stop(); this.music.dispose(); } for (const c of [this.musG, this.ambG, this.engG]) { try { c.node.disconnect(); c.node.connect(c.to); c.g.disconnect(); } catch { /* the context is gone */ } } }
}
