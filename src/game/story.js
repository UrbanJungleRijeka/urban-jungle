// Messages, choices and twists inside a job. Emits `radio` {who, text, choice?}; the HUD shows it, keys 1 / 2 (LB / RB) answer.
import { BEATS, REMARKS } from './beats.js';
import { t, dist } from '../ui/i18n.js';
export const ANSWER = 14, GAP = 5.5;              // seconds to answer; quiet time between two messages

export class Story {
  constructor(ctx, game) {
    this.ctx = ctx; this.game = game; this.clear();
    const S = ctx.events; S.on('violation', v => { if (!v.soft) this.remark('fine', 4); }); S.on('chain', c => { if (c.state === 'bank' && c.pts >= 450) this.remark('praise', 3); });
    S.on('impact', e => { if (e?.kind !== 'ground' && Math.abs(e?.speed ?? 0) > 2.5) this.remark('impact', 2); });
    addEventListener('keydown', e => { if (!this.choice || e.repeat || ctx.state.paused) return; const i = { Digit1: 0, Numpad1: 0, Digit2: 1, Numpad2: 1 }[e.code]; if (i !== undefined) { e.preventDefault(); this.answer(i); } });
    S.on('action', a => { if (!this.choice || ctx.state.paused || ctx.mods.input?.state?.device !== 'gamepad') return; if (a.name === 'gearDown') this.answer(0); if (a.name === 'gearUp') this.answer(1); });
  }
  clear() { this.beats = null; this.choice = null; this.queue = []; this.quiet = 0; this.saidAt = -99; this.t = 0; this.bag = {}; this.ctx.events.emit('radio', null); }
  begin(id) { this.clear(); this.beats = (BEATS[id] ?? []).map(b => ({ ...b, done: false })); this.id = id; this.fire('start'); }
  fire(on) { for (const b of this.beats ?? []) if (b.on === on && !b.done) { b.done = true; this.queue.push(b); } }
  /** dispatcher comment; prio only matters against the pause since the last one */
  remark(kind, wait = 0) { const m = this.game.mission; if (!m || m.mode !== 'jobs' || m.i === 0 || this.choice || this.queue.length) return; if (this.t - this.saidAt < 24 - wait * 2) return; const bag = this.bag[kind]?.length ? this.bag[kind] : (this.bag[kind] = Array.from({ length: REMARKS[kind] }, (_, i) => i + 1)), i = bag.splice(Math.random() * bag.length | 0, 1)[0]; this.say('nevia', t(`r.${kind}.${i}`)); }
  say(who, text, choice = null) { this.saidAt = this.t; this.quiet = GAP; this.ctx.events.emit('radio', { who, name: t(`who.${who}`), text, choice, sec: choice ? ANSWER : Math.max(4.5, 1.8 + text.length * 0.052) }); }
  _show(b) {
    const k = `m.${this.id}.${b.n}`; if (b.a) { this.choice = { b, left: ANSWER }; this.say(b.who, t(k), [t(`${k}a`), t(`${k}b`)]); } else { this.say(b.who, t(k)); if (b.do) this.game.effect(b.do); }
  }
  /** free roam: Nevia rings with the nearest job you have not mastered; yes puts it on the GPS */
  call(j, d) { const n = this.calls = (this.calls ?? 0) % 3 + 1; this.choice = { call: j, left: ANSWER }; this.say('nevia', t(`call.${n}`, { j: t(`job.${j.id}.t`), d: dist(d) }), [t('call.yes'), t('call.no')]); }
  answer(i) { const c = this.choice; if (!c) return; this.choice = null; if (c.call) { this.ctx.events.emit('radio', { answered: i }); if (i === 0) this.game.goTo(c.call); return; } this.quiet = 1.5; const e = i ? c.b.b : c.b.a; this.picked = i; this.ctx.events.emit('radio', { answered: i }); this.game.effect(e ?? {}, i); }
  update(dt) {
    this.t += dt; this.quiet -= dt; const m = this.game.mission; if (this.choice && (this.choice.left -= dt) <= 0) this.answer(this.choice.call ? 1 : 0); if (!m || !this.beats) return;
    const last = m.i === m.stages.length - 1, total = this.game.route?.length || 1, here = this.game.route?.left ?? 0;
    if (m.i > 0 && !m.done) { const span = m.stages.length - 1, f = (m.i - 1 + Math.max(0, Math.min(1, 1 - here / Math.max(total, m.leg ?? total)))) / span; for (const b of this.beats) if (typeof b.on === 'number' && !b.done && f >= b.on) { b.done = true; if (!(last && here < 45)) this.queue.push(b); else if (b.do) this.game.effect(b.do); } }
    if (this.queue.length && this.quiet <= 0 && !this.choice) this._show(this.queue.shift());
  }
}
