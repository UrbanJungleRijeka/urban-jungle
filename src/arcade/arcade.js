// Arcade racing and drifting: session, clock, gates, medals (docs/ARCADE.md). Runs after input and before vehicle in every frame:
// it reads the car as the last frame left it, and may still change the pedals of this one. All times are simulation time.
// UI, sound, cameras and effects read `hud`, `ctx.arcade` and the events `race`, `drift`, `boost`; nobody needs the session object.
import { BASE } from '../core/load.js';
import { SOFT } from '../game/gaps.js';
import * as SPEC from '../vehicle/phys/spec.js';
import { Boost, B as BOOST } from './boost.js';
import { Drift, Zones } from './drift.js';
import { Near } from './near.js';
import { Save, goal, nearly } from './save.js';
import { pick, reached, today } from './day.js';
import { Rivals, NameTag } from './rivals.js';
import { read as linkIn, clear as unlink } from './link.js';
import { Recorder, Track, GhostCar, BESIDE, FLAG, JUMP, loadOwn, paceRun, valid } from './ghost2.js';

export const RULES = {
  grid: 2.5, beat: 0.7, beatAgain: 0.45, early: 0.3, late: 0.1, firstEarly: 0.55, firstLate: 0.25, after: 2.1, air: 3.5, ease: 16, look: 0.35, lead: 3, split: 1.6,
  miss: 3, back: 2, backV: 0, backD: 8, backM: 40, trapM: 60, trapT: 40, trapMore: 40, trapPast: 2, trapOn: 15, /* put back again within 60 m and 40 s, in races only: 40 m further back; the third time, or instead of a second return to the start line, 15 m behind the place. backV, backD: speed after it in a race and in drift, where a slide has to begin at once */ corridor: 4, cut: 60, off: 40, offT: 3, wrongT: 1, wrongBack: 5, wet: 0.8, roof: 0.8, stuck: 3, kick: 0.25, damage: 0.6, crash: 12, /* m/s across the wall; 15 until version 26: with the realistic car, leaning on the wall with 14.9 was quicker than braking */ crashPen: 2, crashT: 3, crashBack: 5, final: 300, pass: 6, passT: 4, passFar: 25, passFrom: 3, bend: 40, payFrom: 30, payTo: 20, small: 10,
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = a => ((a + 540) % 360) - 180, DEG = 180 / Math.PI, NEXT = ['next.bronze', 'next.silver', 'next.gold', 'next.best'];
/** what a crash can be charged for: only what stands fast; no kerb, no cone, no landing */
const FIRM = /wall|building|quay|barrier|pole|tree|parked/;
const IDLE = { active: false, kind: null, phase: null, speed: 0, accel: 0, boost: 0, meter: 0, drift: 0, beta: 0, kick: 0, dark: 0, rival: null };
/** a sibling that may be missing or broken: Vite resolves the glob to nothing instead of failing; node takes the plain import */
async function optional(name) {
  try { let g; try { g = { ...import.meta.glob('./dressing.js'), ...import.meta.glob('./online.js'), ...import.meta.glob('../game/circuits.js') }; } catch { return await import(/* @vite-ignore */ name); } return g[name] ? await g[name]() : null; } catch (e) { console.warn(`[arcade] ${name}`, e); return null; }
}

export async function create(ctx) {
  ctx.arcade = { ...IDLE, look: {} }; const C = await optional('../game/circuits.js'), a = new Arcade(ctx, C), d = ctx.bare ? null : await optional('./dressing.js'); a.rivalry = new Rivals(a, ctx.bare ? null : await optional('./online.js')); if (!ctx.bare) a.tag = new NameTag(ctx.THREE, ctx.scene); // bare: the test driver in node has nothing to draw
  if (d?.create) try { a.dress = d.create(ctx); } catch (e) { console.warn('[arcade] dressing', e); } return a;
}

const { ARCADE, DRIVE } = SPEC, DRY = !!DRIVE && 'DRIFT_HELP' in SPEC; // DRY: the realistic car drives the drift circuits too, so there is no boost anywhere
class Arcade {
  constructor(ctx, C) {
    this.ctx = ctx; this.C = C; this.save = new Save(); if (ARCADE.show && !ARCADE.trial) { this.save.drives(C?.CIRCUITS ?? []); this.save.roads(C?.CIRCUITS ?? []); this.save.renew(C?.CIRCUITS ?? []); this.save.walls(C?.CIRCUITS ?? []); this.save.helps(C?.CIRCUITS ?? []); this.save.steps(C?.CIRCUITS ?? []); } else { this.save.trial = true; this.save.write = this.save.ghost = () => false; } /* ?slide=old and the old driving (ARCADE.trial, set by spec.js) are for comparing: no time, medal or ghost of it is kept */ this.session = this.lastRun = null; this.before = null; this.dress = null; this.nevia = new Map(); this.index = null; ctx.arcade.look = this.save.colours();
    const E = this.ev = ctx.events, emit = (f, d) => { if (f !== 'drift' || !this.session?.road) E.emit(f, d); }; /* a race with the realistic car says nothing about slides, zones and chains */ this.boost = new Boost(emit); this.drift = new Drift(d => emit('drift', d)); this.near = new Near(ctx.colliders, (k, side, g) => { if (!this.session?.road) this._near(k, side, g); }); this.rec = new Recorder();
    this.hud = { id: null, kind: null, phase: null, count: 0, t: 0, lap: 0, laps: 0, prog: 0, gate: 0, gates: 0, split: null, target: null, speed: 0, gear: 0, boost: 0, boostOn: false, bar: true, /* false: this run has no boost, show nothing of it */ score: 0, run: 0, mult: 1, links: 0, hold: 0, beta: 0, zone: null, wrong: false, corner: null, ghosts: [], coach: null, pen: 0, pure: null, day: null, result: null };
    this._zone = { id: null, name: null, pts: 0, par: 0 }; this._corner = { dir: 'L', level: 1, dist: 0, next: null }; this._target = { m: 0, t: 0, score: 0 }; this._live = { can: true, left: [] }; this._liveN = -1;
    const cars = () => { this.cars = { me: new GhostCar(ctx, 'me', '#f2b53c'), nevia: new GhostCar(ctx, 'nevia', '#2fb3ad') }; }; cars(); E.on('made', e => { if (e?.name === 'car') cars(); }); /* the menu comes before the city: their body is that of the car, which is built later */
    E.on('ready', () => this.prepare(this.linked() ?? this.next()?.id)); E.on('impact', e => this._impact(e)); E.on('respawn', e => { const S = this.session; if (S?.phase === 'run') S.moved = e?.reason ?? 'fell'; });
    E.on('action', a => { const S = this.session; if (!S) { if (a.name === 'lights') this.sensor.byHand = true; return; } if (S.phase === 'grid' && a.name !== 'pause' && S.t > 0.25) S.skip = true; if (a.name === 'lights') S.lampsByHand = true; if (a.name === 'restart') this.restart(); else if (a.name === 'putback' || a.name === 'reset') this.putBack('key'); });
    globalThis.addEventListener?.('keydown', e => { const S = this.session; if (S?.phase === 'grid' && S.t > 0.25 && !e.repeat && e.code !== 'Escape') S.skip = true; else if (!e.repeat && /^(Numpad)?Enter$/.test(e.code)) this._hurry(); });
    fetch(`${BASE}data/ghosts/index.json`).then(r => r.ok ? r.json() : null).then(j => { this.index = j; }).catch(() => {}); // {id: {t, score}}: which files exist
  }
  get v() { return this.ctx.mods.vehicle?.state ?? null; }
  /** Enter in the moment after the flag, from 0.8 s of real time on: the result now. Only Enter: every other key drives or has a job of its own (R again, C camera, P photo) */
  _hurry() { const S = this.session; if (S?.phase === 'finish' && S.real > 0.8) S.real = Math.max(S.real, RULES.after); }
  _emit(phase, d) { this.ev.emit('race', { phase, ...d }); }

  // ------------------------------------------------------------------ progress
  points() { return this.save.points(); }
  /** the most points there are, of one kind or of all: four for the medals and one for "Čisto" per circuit */
  maxPoints(kind = null) { return (this.C?.CIRCUITS ?? []).filter(d => !kind || d.kind === kind).length * 5; }
  rewards() { return this.save.rewards(); }
  need(def) { return Math.max(0, (this.C?.TIERS?.[(def?.tier ?? 1) - 1] ?? 0) - this.points()); }
  /** may it be driven? Also the circuit of a complete link in the address (link.js), for as long as the link stands there; its neighbours stay closed */
  open(def) { return this._earned(def) || (!!def && this.linked() === def.id); }
  _earned(def) { return !!def && (!!this.ctx.settings.unlockAll || this.need(def) === 0 || !!this.save.runs[def.id]); }
  /** the circuit of the link in the address, or null. Read every time: a reload, a second link and a cleared address need no other care */
  linked() { const l = linkIn(); return l?.code && this.C?.byId(l.track) ? l.track : null; }
  /** the circuit of the day: {date, id, kind: 'medal' (m), 'clean' or 'zone' (zone, grade), played, done, days = on how many days one was driven}, null when nothing is open. Picked once a day and kept */
  day() {
    const V = this.save, D = V.data, date = today(); let q = D.day; const def = q && this.C?.byId(q.id); if (!q || q.date !== date || !def || (!q.played && !this._earned(def)) || (q.z && !(def.zones ?? []).some(u => u.id === q.z))) { q = pick(date, (this.C?.CIRCUITS ?? []).filter(d => this._earned(d)), V.runs, q?.date === date ? null : q?.id ?? null); if (!q) return null; D.day = q; V.write(); }
    const z = q.z ? (this.C.byId(q.id).zones ?? []).find(u => u.id === q.z) : null; return { date: q.date, id: q.id, kind: q.kind, m: q.m, zone: z ? { id: z.id, name: z.name } : null, grade: q.grade, played: q.played, done: q.done, days: D.days ?? 0 };
  }
  /** "Čisto": a race in the silver time without a knock and without being put back; a drift run with silver and at least an A in every zone. {ok, why: 'hit' | 'back' | 'time' | 'score' | 'zones' | null, left: zones that miss their A} */
  _pure(S, t, score) {
    const g = goal(S.def, 2), left = S.kind === 'drift' ? this._left(S) : []; const why = S.kind === 'race' ? S.knocks ? 'hit' : S.backs ? 'back' : t > g.t ? 'time' : null : left.length ? 'zones' : score < g.score ? 'score' : t > g.t ? 'time' : null; return { ok: !why, why, left };
  }
  _left(S) { const have = new Set(S.grades.filter(q => q.grade === 'A' || q.grade === 'S').map(q => q.id)); return (S.B.zones ?? []).filter(z => z.at && !have.has(z.id)).map(z => z.id); }
  /** what to drive now: a new open circuit, or the medal that is closest. {id, why: [text key, {s} seconds or {n} points]}, or null. only = 'race' | 'drift': nothing of the other kind */
  next(not = null, only = null) {
    const L = (this.C?.CIRCUITS ?? []).filter(d => this._earned(d) && d.id !== not && (!only || d.kind === only)), R = this.save.runs, kind = this.C?.byId(this.save.last)?.kind ?? 'race'; let best = null, bs = 1e9;
    for (const d of L) {
      const r = R[d.id]; let q, why; if (!r) { q = 0.03 + d.tier * 0.004 + (d.id === 'r01' ? -1 : 0) + (d.kind !== kind ? 0.002 : 0); why = ['next.new', {}]; }
      else if (r.t === undefined) { q = 0.03 + d.tier * 0.004; why = ['next.again', {}]; } /* new road, no time yet */
      else if ((r.m ?? 0) >= 4) { q = r.c ? 9 : 0.2; why = [r.c ? 'next.again' : 'next.clean', {}]; }
      else { const g = goal(d, (r.m ?? 0) + 1), dt = Math.max(0, (r.t ?? 1e3) - g.t), dp = Math.max(0, g.score - (r.score ?? 0)), a = dt / (g.t || 1), b = g.score ? dp / g.score * 0.4 : 0; q = Math.max(a, b); why = [NEXT[r.m ?? 0], b > a ? { n: Math.ceil(dp) } : { s: Math.max(0.1, Math.ceil(dt * 10) / 10) }]; if (r.m === 3 && !r.c && q > 0.02) { q = 0.02; why = ['next.clean', {}]; } /* after gold a clean run is nearer than Nevia */ }
      if (q < bs) { bs = q; best = { id: d.id, why }; }
    } return best;
  }

  // ------------------------------------------------------------------ starting and ending
  build(def) { return this._city(() => this.C.buildCircuit(def, this.ctx)); }
  /** runs f with every parked car in its place: those that the circuit on the ground has taken away belong to the next one */
  _city(f) { const off = [...(this.dress?.live?.gone ?? [])].flatMap(c => c.o).filter(o => o.off); for (const o of off) o.off = false; try { return f(); } finally { for (const o of off) o.off = true; } }
  /** builds a circuit ahead of time (10 to 300 ms, then cached): the list calls it for the highlighted row. Waits a moment, so scrolling through the list costs nothing; never while driving */
  prepare(id, wait = 120) { const def = this.C?.byId(id); clearTimeout(this._pre); if (def) this._pre = setTimeout(() => { const p = this.session?.phase; if (p === 'run' || p === 'count' || p === 'finish') return; if (!this.ctx.state.shown && !this.ctx.auto) { this.prepare(id); return; } /* not while the first picture of the city is due: a circuit takes up to 1 s */ try { const B = this._city(() => this.C.buildAhead(def, this.ctx)); if (!B) { this.prepare(id, 8); return; } /* in portions of 8 ms: the menu has to answer meanwhile */ this.dress?.prepare?.(B, def); this.ctx.mods.landmarks?.ahead?.(B.start.x, B.start.z); /* landmarks near the start line load before the car stands there */ } catch (e) { console.warn('[arcade] prepare', id, e); } }, wait); }
  start(id) {
    const def = this.C?.byId(id), v = this.v, G = this.ctx.mods.game; if (!def || !v || !this.open(def)) return false; let built; try { built = this.build(def); } catch (e) { console.error('[arcade]', id, e); return false; }
    this.rivalry?.starts(id); if (linkIn()?.track !== id) unlink(); /* another circuit: the challenge is over */ if (this.session) this._leave(false); if (G?.mode) G.quit(); this.ctx.mods.input?.override?.(null); const env = this.ctx.mods.environment, sh = this.ctx.shared;
    this.ctx.mods.vehicle.land?.(); this.before ??= { time: env?.time, weather: env?.weather, wet: sh?.uWet?.value ?? 0, pose: { x: v.pos.x, y: v.pos.y, z: v.pos.z, heading: v.heading }, lights: v.headlights, wipers: v.wipers };
    G?._lend?.(); G?.career?.apply(false); this.ctx.arcade.active = true; this.ctx.arcade.kind = def.kind; this.ctx.mods.vehicle.arcade?.(true);
    if (env) { if (def.weather) env.setWeather?.(def.weather, true); /* also when it is set already: free roam may still be blending */ if (def.time !== undefined) env.setTime?.(def.time); env.setWet?.(def.wet ?? 0); this.hour = env.time; }
    const L = built.length, laps = def.loop ? def.laps ?? 1 : 1, gates = []; for (let k = 0; k < laps; k++) for (const g of built.gates) { const a = built.at(g.s); gates.push({ ...g, k, abs: k * L + g.s, mid: (a.r - a.l) / 2, end: !!g.finish && k === laps - 1 }); } gates.sort((a, b) => a.abs - b.abs);
    const Y = this.day(), S = this.session = { day: Y?.id === id ? Y.date : null, id, def, B: built, kind: def.kind, laps, gates, s0: built.start.s ?? (def.loop ? -12 : 0), end: gates[gates.length - 1].abs, phase: 'grid', first: false, zones: null, hits: [] };
    this.drift.loud = def.kind === 'drift'; this.drift.soft = def.kind === 'drift' && !!ARCADE.show; S.road = def.kind === 'race' && !!DRIVE; /* the realistic car: a race has no boost */ S.zones = new Zones(built, this.drift, { zone: z => this.ev.emit('drift', { phase: 'zone', on: z.on, id: z.id }), clip: c => { if (this.drift.loud) this.boost.flow(BOOST.clip, 'clip'); else this.boost.gain(BOOST.clip, 'clip', { side: c.side }); }, grade: g => this._grade(g) });
    const seen = this.save.seen, k = def.kind === 'drift' ? 'drift' : 'coach'; S.first = !seen[k] && !!built.coach?.length && !this.save.runs[id]; S.newbie = S.first && k === 'coach';
    const s = this.ctx.state; s.paused = false; s.started = true; this._ghosts(S); try { this.dress?.show?.(built, def); } catch (e) { console.warn('[arcade] dressing', e); this.dress = null; }
    this._dressCar(true); this._line(S); this._emit('grid', { id, kind: def.kind }); if (S.newbie) { if (s.hold) S.skip = true; /* the picture is not ready yet: the count comes with the first step */ else this._count(S, 3, RULES.beat); } this._publish(S, v, 0); return true;
  }
  /** the clock of the city stands still: every circuit keeps its own light. Lamps follow the light there is: night, a tunnel, a dark street at dusk, rain and fog */
  _light(S, v, step) {
    const env = this.ctx.mods.environment; if (!env) return; if (this.hour !== undefined) env.time = this.hour; if (S.lampsByHand || (S.lampT -= step) > 0) return; S.lampT = 0.25; const need = this._dark(env, v).need; if (need !== !!v.headlights) v.headlights = need ? 1 : 0;
  }
  /** free driving: a light sensor as in a real car. The key wins until day and night or the weather change the next time; a tunnel alone does not take it back */
  sensor = { t: 0, dark: null, byHand: false, off: 0 };
  _freeLight(v, step) {
    const F = this.sensor, env = this.ctx.mods.environment; if (!env || (F.t -= step) > 0) return; F.t = 0.25; const { need, dark } = this._dark(env, v, F.dark);
    if (dark !== F.dark) { if (F.dark !== null) F.byHand = false; F.dark = dark; } F.off = need ? 0 : F.off + 0.25;
    if (!F.byHand && need !== !!v.headlights && (need || F.off >= 4)) v.headlights = need ? 1 : 0;   // on at once, off after four seconds: no clicking from lane to square at dusk
  }
  /** need: lights on here and now. dark: night or bad weather, wherever the car stands (was: what it said the last time, so that it does not flicker at the edge) */
  _dark(env, v, was = v.headlights) {
    const G = this.ctx.ground, g = G.sample(v.pos.x, v.pos.z, v.pos.y + 0.5, this._g ??= {}), roof = !!(g.deck && this.ctx.city.edges[g.edge]?.tunnel && v.pos.y < G.heightAt(v.pos.x, v.pos.z) + 0.5);
    const night = env.night ?? (env.time < 6.5 || env.time > 18.5 ? 1 : 0), open = env.ambient?.openAt?.(v.pos.x, v.pos.z) ?? 1, dark = /kiš|oluj|magl/i.test(env.weather ?? '') || night > (was ? 0.04 : 0.07); return { dark, need: roof || dark || (night > 0.02 && open < 0.5) };
  }
  /** what the player has earned, on the car during a session: only the roof sign needs building, smoke and flame are colours for the effects */
  _dressCar(on) { const G = this.ctx.mods.game, L = G?.looks; if (!L?.apply) return; try { L.apply({ ...G.profile?.look, ...(on && this.save.has('roof') ? { roof: 'morcic' } : {}) }); } catch (e) { console.warn('[arcade] looks', e); } }
  /** car and all counters back to the grid: the same work for a start and a restart */
  _line(S) {
    this.lastRun = null;       // the recording of the run that has just ended, for the replay: gone with the next start
    const v = this.v, p = S.B.start, I = this.ctx.mods.input?.state, sky = S.def.weather ?? '', dark = S.def.time < 6.5 || S.def.time > 18.5; v.damage = 0; this.ctx.mods.car?.repair?.(); v.fuel = 1; v.indicators = 0; this.ctx.mods.vehicle.reset({ x: p.x, y: p.y, z: p.z, heading: p.heading, speed: 0 }); S.lampsByHand = false; S.lampT = 0; v.headlights = dark || /kiš|oluj|magl/i.test(sky) ? 1 : 0; v.wipers = /kiš|oluj/i.test(sky) ? 1 : 0;
    Object.assign(S, { t: 0, clock: 0, time: 0, pen: 0, last: 0, lapAt: 0, skip: false, perfect: false, abs: S.s0, s: null, hint: this._startIndex(S), off: 0, gi: 0, passed: -1, clean: true, row: 0, missed: [], splits: [], split: null, wrong: false, wrongT: 0, offT: 0, wetT: 0, roofT: 0, stuckT: 0, outAt: null, outD: 0, px: null, pz: null, moved: null, jx: null, jz: null, shown: 0, tp: null, thr: 0, beta: 0, kick: 0, white: 0, backs: 0, knocks: 0, crashes: 0, crashAt: -9, zonePts: {}, grades: [], coach: null, backAt: -9, trap: null, redo: -1e9, slid: false, hb: false, final: false, jump: 0, duel: { nevia: { ord: 0, told: 0, at: -9 }, self: { ord: 0, told: 0, at: -9 } } });
    this._liveN = -1; S.hits.length = 0; S.todo = S.first ? [...S.B.coach].sort((a, b) => a[0] - b[0]) : []; const dry = S.road || DRY; this.hud.bar = !dry; this.boost.reset(S.newbie ? BOOST.full : BOOST.start, dry); this.drift.reset(); S.zones.reset(); this.near.reset(); this.rec.reset(); this.hud.result = null; this.hud.split = null; this.cars.me.hide(); this.cars.nevia.hide(); if (I) I.boost = 0;
  }
  _count(S, n, beat) { S.phase = 'count'; S.t = 0; S.beats = n; S.beat = beat; S.shown = n; S.tp = null; this._emit('count', { n }); }
  restart() {
    const S = this.session; if (!S) return false; const s = this.ctx.state, env = this.ctx.mods.environment; s.paused = false; s.started = true; if (this.boost.on) this.boost.stop(); if (S.phase === 'finish' || S.phase === 'result' || S.pace !== this.pace(S.id) || S.pick !== this._pick(S.id)) this._ghosts(S); /* a new medal or the setting changes whose time Nevia drives; the run of a link may have come while the car was on its way */
    if (env && S.def.time !== undefined && Math.abs(env.time - S.def.time) > 0.3) env.setTime?.(this.hour = S.def.time); this._line(S); this._emit('restart', { id: S.id }); this._count(S, 2, RULES.beatAgain); this._publish(S, this.v, 0); return true;
  }
  quit() { if (!this.session) return; const id = this.session.id; this._leave(true); this._emit('quit', { id }); }
  _leave(all) {
    const G = this.ctx.mods.game, v = this.v, I = this.ctx.mods.input, b = this.before; this.session = this.lastRun = null; if (this.boost.on) this.boost.stop(); if (I?.state) I.state.boost = 0; this.cars.me.set(null); this.cars.nevia.set(null); this.tag?.set(null); Object.assign(this.ctx.arcade, IDLE); this._clearHud(); if (!all) return;
    try { this.dress?.hide?.(); } catch (e) { console.warn('[arcade] dressing', e); } I?.override?.(null); this.ctx.mods.vehicle?.arcade?.(false); this.ctx.mods.car?.repair?.(); this._dressCar(false); G?._giveBack?.(); G?.career?.apply(true);
    if (!b) return; this.before = null; const env = this.ctx.mods.environment; if (env) { env.setWet?.(null); if (b.weather && env.weather !== b.weather) env.setWeather?.(b.weather, true); if (b.time !== undefined) env.setTime?.(b.time); if (this.ctx.shared?.uWet) this.ctx.shared.uWet.value = b.wet; }
    if (v) { const d = v.damage, f = v.fuel; this.ctx.mods.vehicle.reset({ ...b.pose, speed: 0 }); v.damage = d; v.fuel = f; v.headlights = b.lights; v.wipers = b.wipers; }
  }
  _clearHud() { const H = this.hud; Object.assign(H, { id: null, kind: null, phase: null, count: 0, t: 0, lap: 0, laps: 0, prog: 0, gate: 0, gates: 0, split: null, target: null, boost: 0, boostOn: false, score: 0, run: 0, mult: 1, links: 0, hold: 0, beta: 0, zone: null, wrong: false, corner: null, coach: null, pen: 0, pure: null, day: null, result: null }); H.ghosts.length = 0; }

  // ------------------------------------------------------------------ ghosts
  /** the rivals of a circuit: [{key: 'nevia' | 'me' | 'day' | 'week' | 'all' | 'pick' (only while one is chosen), nick, t, score, state: 'ready' | 'loading' | 'empty' | 'offline'}] */
  rivals(id) { return this.rivalry?.list(id) ?? []; }
  /** whom the player will race there now, 'none' = nobody; without the wanted ghost it is Nevia */
  rival(id) { return this.rivalry?.now(id) ?? 'nevia'; }
  setRival(id, key) { const ok = !!this.rivalry?.set(id, key); if (ok) this._again(id); return ok; }
  /** races a row of a list on this circuit, row = {ghost, nick, value} or null = no longer. Promise {ok, why}; the caller starts the circuit */
  duel(id, row) { return this.rivalry ? this.rivalry.duel(id, row).then(r => { if (r.ok) this._again(id); return r; }) : Promise.resolve({ ok: false, why: 'offline' }); }
  _pick(id) { const p = this.rivalry?.pick; return p?.id === id ? p.o.run : null; }
  /** another rival while the car stands at the line */
  _again(id) { const S = this.session; if (S?.id === id && (S.phase === 'grid' || S.phase === 'count')) this._ghosts(S); }
  _ghosts(S) {
    S.pick = this._pick(S.id);
    const top = this.rivalry?.track(S) ?? null, wish = this.rivalry?.wish(S.id) ?? null, key = this.rivalry?.now(S.id) ?? 'nevia', set = this.ctx.settings.arcadeGhosts ?? 'both', own = loadOwn(S.id, S.B); /* who is chosen on the circuit's page drives, whatever the setting says; the setting counts where nothing is chosen, and for the own ghost beside somebody else */ const mine = wish !== 'none' && (wish === 'me' || set === 'both' || set === 'mine'), hers = wish === null ? set === 'both' || set === 'nevia' : wish !== 'none'; S.me = own ? new Track(own, 'me').level(this.ctx.ground, S.B, this.C.locate)?.settle(this.ctx.ground).measure(S.B, this.C.locate) ?? null : null; S.nev = this._nevia(S); /* a chosen rival is the one the splits speak of; without a choice, or against nobody, it is the own best, then Nevia; a list without a ghost offers Nevia */ S.ref = top ?? (wish === null || wish === 'me' || wish === 'none' ? S.me ?? S.nev : S.nev); this.hud.splitWho = top ? key : S.ref === S.me ? 'me' : 'nevia'; this.hud.rival = top || key === 'none' ? key : wish === 'me' && S.me ? 'me' : 'nevia';
    this.cars.me.set(mine ? S.me : null); const other = top ?? (wish === 'me' && S.me ? null : hers ? S.nev : null); this.cars.nevia.set(other, BESIDE[S.id]); this.tag?.set(top?.nick ?? null); const G = this.hud.ghosts; G.length = 0; this.hud.pace = S.pace; if (mine && S.me) G.push({ who: 'me', prog: 0, est: false, track: S.me }); if (other) G.push({ who: top ? 'top' : 'nevia', nick: top?.nick ?? null, prog: 0, est: !!other.run.pace, track: other });
  }
  /** whose time Nevia drives in a race: silver (2) for a player without a better medal, gold (3) for one with silver, otherwise her own (4). Drift circuits: always her own */
  pace(id) { const d = this.C.byId(id), m = this.save.medal(id); return !d || d.kind !== 'race' || this.ctx.settings.neviaFull ? 4 : Math.min(4, Math.max(2, m + 1)); }
  /** her run for this session. Medals, best times and tyre marks keep to the recorded one */
  _nevia(S) { const T = this._run(S); S.pace = this.pace(S.id); if (!T || S.pace > 3) return T; const g = goal(S.def, S.pace).t; if (!(g > T.run.t)) { S.pace = 4; return T; } return T.paced(g); }
  /** Nevia's run: the recorded file, or until it is there the pace line */
  _run(S) {
    const { id, B, def } = S, have = this.nevia.get(id); if (have) return have; let t = null; try { t = new Track(paceRun(B, def, S.gates), 'nevia').measure(B, this.C.locate); this.nevia.set(id, t); } catch (e) { console.warn('[arcade] pace', e); }
    if (this.index?.[id]) fetch(`${BASE}data/ghosts/${id}.json`).then(r => r.ok ? r.json() : null).then(j => { if (!valid(j, B)) return; this.nevia.set(id, new Track(j, 'nevia').settle(this.ctx.ground).measure(B, this.C.locate)); const Q = this.session; if (Q?.id === id && (Q.phase === 'grid' || Q.phase === 'count')) this._ghosts(Q); }).catch(() => {});
    return t;
  }

  // ------------------------------------------------------------------ what happens to the car
  _impact(e) {
    const S = this.session, v = this.v; if (!S || S.phase !== 'run' || !e || e.kind === 'ground' || e.kind === 'edge' || e.kind === 'cone') return; const h = v.heading / DEG, a = (e.x - v.pos.x) * Math.sin(h) - (e.z - v.pos.z) * Math.cos(h);
    if (S.hits.length < 8) S.hits.push({ v: Math.abs(e.speed ?? 0), rear: a < -0.8, soft: SOFT.test(e.kind ?? ''), firm: !e.broke && !e.obj?.breakable && FIRM.test(e.kind ?? '') });
  }
  _near(kind, side, g) {
    if (kind === 'wall') { this.boost.gain(BOOST.wall, 'wallride', { side, gap: g }); return; } this.boost.gain(BOOST.near, kind === 'hair' ? 'near' : kind, { side, gap: g }); this.drift.near(g);
  }
  _grade(g) {
    const S = this.session; if (!S) return; S.zonePts[g.id] = Math.max(S.zonePts[g.id] ?? 0, g.pts); S.grades.push(g); if (g.pts <= 0 || (S.first && g.grade === 'C')) return; /* no banner for nothing, and none that scolds on the first run */ this.ev.emit('drift', { phase: 'grade', id: g.id, pts: g.pts, par: g.par, grade: g.grade, clean: g.clean }); if (S.kind === 'race') this.boost.gain(BOOST.grade[g.grade], 'zone', { grade: g.grade });
  }
  /** the first search starts at the line, not everywhere: some circuits use the start street twice */
  _startIndex(S) { const B = S.B, i = Math.floor(S.s0 / B.step); return B.loop ? ((i % B.n) + B.n) % B.n : Math.max(0, Math.min(B.n - 1, i)); }
  /** back on the line, standing in a race, rolling in drift. why: key, wrong, water, roof, stuck, edge, fell cost 2 s; cut and lost (off the line) put you at the last gate and cost nothing.
   *  Races: who gets stuck again at the same place needs a longer run-up: 40 m further back, also behind the last gate (its time stays). The third time, or when that would be the start line for the second time, the car stands 15 m behind the place, so that everybody gets on. Up to S.redo, where the ordinary rule would have put the car, nothing puts it forward. Not in drift: there it cost medals and saved nobody a put back */
  putBack(why = 'key') {
    const S = this.session; if (!S || S.phase !== 'run' || S.clock - S.backAt < 0.4) return; const free = why === 'cut' || why === 'lost'; let pen = free || S.clock - S.crashAt < RULES.crashBack ? 0 : RULES.back /* the crash is paid already */; const B = S.B; this.drift.breakUp('back'); this.drift._end();
    if (free) for (const m of S.missed) S.pen -= m.pen; S.missed.length = 0; const R = RULES, behind = S.abs < S.redo, gate = S.passed >= 0 ? S.gates[S.passed].abs : S.s0, last = behind ? Math.min(gate, S.abs) : gate, back = S.abs - R.backM, now = clamp(free ? last : behind ? back : Math.max(last, back), S.s0, S.end - 5); let to = now;
    if (!free && S.kind === 'race') {
      const T = S.trap && Math.abs(S.abs - S.trap.abs) < R.trapM && S.clock - S.trap.at < R.trapT ? S.trap : null, n = T ? T.n + 1 : 0; let far = Math.max(S.abs, T?.far ?? S.abs), home = !!T?.home; if (n) to = Math.max(S.s0, Math.min(now, back - R.trapMore * n));
      if (n >= R.trapPast || (home && to <= S.s0)) { to = far = clamp(Math.min(far + R.trapOn, (S.gates[S.gi]?.abs ?? S.end) - 1), S.s0, S.end - 5); /* never over a gate, and one crash pays for one step only */ if (S.crashAt <= S.backAt) pen = R.back; } else home ||= to <= S.s0; S.trap = { abs: S.abs, at: S.clock, n, far, home };
    } S.redo = Math.max(to < now ? now : -1e9, behind ? S.redo : -1e9);
    while (S.gi - 1 > S.passed && S.gates[S.gi - 1].abs > to) { S.gi--; S.splits.length = S.gi; } const a = B.at(B.loop ? to : Math.max(0, to)); S.pen += pen; S.backs++; S.backAt = S.clock;
    const hurt = Math.min(this.v.damage, RULES.damage); this.ctx.mods.vehicle.reset({ x: a.x, y: a.y, z: a.z, heading: a.heading, speed: S.kind === 'drift' ? RULES.backD : RULES.backV }); this.v.damage = hurt;
    Object.assign(S, { abs: to, s: null, hint: a.i, off: 0, px: null, moved: null, jx: null, wrongT: 0, offT: 0, wetT: 0, roofT: 0, stuckT: 0, outAt: null, outD: 0, clean: false, row: 0, white: 1 }); S.hits.length = 0; if (S.wrong) { S.wrong = false; this._emit('wrong', { on: false }); } S.zones.jump(true); this.near.contact(); this._emit('putback', { pen, why }); return true;
  }

  // ------------------------------------------------------------------ frame
  update(step, dt) {
    if (this.dress?.update) try { this.dress.update(dt); } catch (e) { console.warn('[arcade] dressing', e); this.dress = null; } const S = this.session, v = this.v; if (!v) return; if (!S) { if (step > 0) this._freeLight(v, step); return; }
    if (S.phase === 'finish' && step > 0) S.real += dt; if (step > 0) this._step(S, v, step); if (this.session) this._publish(this.session, v, dt);
  }
  _hold(I) { I.throttle = 0; I.brake = 1; I.handbrake = 1; I.boost = 0; }
  _step(S, v, step) {
    const I = this.ctx.mods.input.state, thr = +(I.gas ?? I.throttle) || 0; v.fuel = 1; this._light(S, v, step); if (v.damage > RULES.damage) v.damage = RULES.damage;
    if (S.phase === 'grid') { S.t += step; if (S.t > 0.25 && (thr > 0.3 || I.brake > 0.3 || I.handbrake > 0.5 || I.boost > 0.5)) S.skip = true; this._hold(I); if (S.t >= RULES.grid || S.skip) this._count(S, 3, RULES.beat); }
    else if (S.phase === 'count') {
      S.t += step; const end = S.beats * S.beat, n = S.beats - Math.floor(S.t / S.beat + 1e-6); if (thr > 0.1 && S.thr <= 0.1) S.tp = S.t; else if (thr <= 0.1) S.tp = null;
      if (S.t >= end - 1e-6) this._go(S, v, I, step, end); else { if (n !== S.shown && n > 0) { S.shown = n; this._emit('count', { n }); } this._hold(I); }
    } else if (S.phase === 'run') {
      this._sense(S, v, S.last, thr); if (S.phase !== 'run') this._after(S, v, I, step);
      else { if (!S.perfect && S.tp === null && thr > 0.1 && S.thr <= 0.1) { S.tp = S.clock; if (S.clock <= (S.newbie ? RULES.firstLate : RULES.late) + 1e-6) { S.perfect = true; this.boost.gain(BOOST.perfect, 'start'); } } this._drive(I, step); } // a press just after KRENI still counts
    } else this._after(S, v, I, step);
    S.thr = thr; S.last = step;
  }
  _go(S, v, I, step, end) {
    this.ctx.mods.vehicle.align?.(); S.hb = +I.handbrake > 0.5; const perfect = S.tp !== null && S.tp >= end - (S.newbie ? RULES.firstEarly : RULES.early) - 1e-6; S.phase = 'run'; S.clock = 0; S.perfect = perfect; this._emit('go', { perfect }); if (perfect) this.boost.gain(BOOST.perfect, 'start'); this.rec.add(0, v.pos.x, v.pos.y, v.pos.z, v.heading, 0); this._drive(I, step);
  }
  /** a handbrake still held from the spin before the restart does nothing until it is let go once */
  _drive(I, step) { const S = this.session; if (S.hb) { if (+I.handbrake > 0.1) I.handbrake = 0; else S.hb = false; } I.boost = this.boost.update(step, +I.boost > 0.5); }

  /** reads the car: d seconds have been simulated since the last call */
  _sense(S, v, d, thr) {
    const { B } = S, R = RULES, x = v.pos.x, y = v.pos.y, z = v.pos.z; S.clock += d; if (S.moved) { const w = S.moved; S.moved = null; if (this.putBack(w)) return; }
    const vx = v.vel.x, vz = v.vel.z, sp = Math.hypot(vx, vz), q = v.quat, up = 1 - 2 * (q.x * q.x + q.z * q.z); let wheels = 0; for (const w of v.wheels) if (w.contact) wheels++;
    for (const h of S.hits) this._hit(S, h); S.hits.length = 0; const beta = S.beta = sp > 1.5 ? wrap(Math.atan2(vx, -vz) * DEG - v.heading) : 0;
    // ---- place on the line
    const L = this.C.locate(B, x, z, y, S.hint), was = S.abs, offWas = S.off, moved = S.px === null ? 0 : Math.hypot(x - S.px, z - S.pz); let ds = S.s === null ? 0 : L.s - S.s; if (B.loop) ds = ((ds % B.length) + B.length * 1.5) % B.length - B.length / 2;
    S.hint = L.i; S.px = x; S.pz = z; S.s = L.s; S.off = L.off; if (ds > R.cut && ds > moved + 30) return void this.putBack('cut'); S.abs += ds;
    if (L.off < -(B.l[L.i] + R.corridor) || L.off > B.r[L.i] + R.corridor || L.dist > 30) { S.outAt ??= was; S.outD += moved; if (S.abs - S.outAt - S.outD > R.cut) return void this.putBack('cut'); } else { S.outAt = null; S.outD = 0; }
    // ---- things that put the car back
    if (v.inWater) { if ((S.wetT += d) >= R.wet) return void this.putBack('water'); } else S.wetT = 0; if (up < 0.35) { if ((S.roofT += d) >= R.roof) return void this.putBack('roof'); } else S.roofT = 0;
    if (!this.ctx.ground.inBounds(x, z, 6)) return void this.putBack('edge'); if (S.jx === null || Math.hypot(x - S.jx, z - S.jz) > 1.5) { S.jx = x; S.jz = z; S.stuckT = 0; } else if ((thr > 0.3 || v.gear < 0) && (S.stuckT += d) >= R.stuck) return void this.putBack('stuck'); if (L.dist > R.off) { if ((S.offT += d) >= R.offT) return void this.putBack('lost'); } else S.offT = 0;
    const al = sp > 3 ? this.C.along(L, vx, vz) / sp : 1; if (al < -0.3) { S.wrongT += d; if (!S.wrong && S.wrongT >= R.wrongT) { S.wrong = true; this._emit('wrong', { on: true }); } if (S.wrongT >= R.wrongBack) return void this.putBack('wrong'); } else if (sp > 3 || !S.wrong) { S.wrongT = 0; if (S.wrong) { S.wrong = false; this._emit('wrong', { on: false }); } }
    // ---- style: zones first, they decide what a slide is worth
    const D = this.drift, had = D.sliding; if (S.abs >= 0) S.zones.update(L.s, B.loop ? Math.floor(S.abs / B.length) : 0, v, beta, sp); D.bend = this._bend(B, L.s); this._pay(B, L.s, D.pay); D.update(d, beta, sp, wheels, !S.wrong, this.boost.on); if (D.sliding && !had) S.slid = true;
    if (D.a > 0 && sp > 8) this.boost.flow(BOOST.slide * D.a * (D.inZone ? 2 : 1) * d, 'slide'); this.near.update(d, v, sp); if (this.near.ride) this.boost.flow(BOOST.wall * d, 'wallride');
    this.rec.add(S.clock + S.pen, x, y, z, v.heading, (v.brake > 0.1 && v.gear > 0 ? FLAG.brake : 0) | (this.boost.on ? FLAG.boost : 0) | (D.sliding ? FLAG.slide : 0));
    // ---- gates
    while (S.gi < S.gates.length && S.abs >= S.gates[S.gi].abs) { const g = S.gates[S.gi], f = S.abs > was ? clamp((g.abs - was) / (S.abs - was), 0, 1) : 1; if (this._gate(S, g, S.clock + S.pen - d * (1 - f), offWas + (S.off - offWas) * f)) return; }
    if (S.todo.length || S.coach) this._coach(S, v, d); this._marks(S, v);
  }
  /** two events that change nothing: the last stretch before the flag, and in races the moment the player changes places with Nevia's recorded run ('nevia') or with the own best run ('self'); 'top' with nick = the run from the lists that drives in her place */
  _marks(S, v) {
    const R = RULES, left = S.end - S.abs; if (!S.final && left <= Math.min(R.final, (S.end - S.s0) / 4)) { S.final = true; this._emit('final', { left }); } if (S.kind !== 'race') return;
    const jump = S.pen + S.backs * 1000, quiet = S.clock < R.passFrom || jump !== S.jump; S.jump = jump; const N9 = this.cars.nevia.track; this._pass(S, v, N9?.who === 'top' ? 'top' : 'nevia', N9, quiet); this._pass(S, v, 'self', this.cars.me.track, quiet);
  }
  /** quiet: the clock or the car jumped, so nobody overtook anybody. Nevia comes first: her pass does not wait for one of the own ghost, and that one is dropped within 4 s of hers */
  _pass(S, v, who, N, quiet) {
    if (!N?.along || N.run.pace) return; const R = RULES, D = S.duel[who === 'self' ? who : 'nevia'], now = S.clock + S.pen, gap = S.abs - N.prog(now), ord = gap > R.pass ? 1 : gap < -R.pass ? -1 : 0; if (quiet) { D.ord = D.told = ord; return; }
    if (ord) D.ord = ord; if (!D.told) D.told = D.ord; if (D.ord === D.told) return; if (who === 'self' && S.clock - S.duel.nevia.at < R.passT) { D.told = D.ord; return; } if (S.clock - D.at < R.passT) return;
    D.told = D.ord; if (Math.abs(gap) > R.passFar) return; /* waited too long, that is no pass any more */ D.at = S.clock; const o = N.at(now), h = v.heading / DEG, w = (o.x - v.pos.x) * Math.cos(h) + (o.z - v.pos.z) * Math.sin(h); this._emit('pass', { who, ...(who === 'nevia' ? { pace: S.pace } : who === 'top' ? { nick: N.nick } : null), ahead: D.ord > 0, side: Math.abs(w) < 0.8 ? 0 : Math.sign(w) });
  }
  _hit(S, h) {
    this.near.contact(); if (h.v < 3) { if (h.rear && !h.soft && this.drift.loud && this.drift.sliding) this.drift.kiss(S.beta); return; } S.clean = false; S.row = 0; S.knocks++; this.boost.hit(h.v); this.drift.breakUp('hit'); S.zones.hit(); if (h.v > 7) S.kick = 1; if (h.firm && h.v > RULES.crash && S.kind === 'race') this._crash(S);
  }
  /** straight into something fixed at 43 km/h or more, races only: without this the walls are the best brakes. One accident is charged once: not again within 3 s, not after a put back */
  _crash(S) {
    if (S.clock - S.crashAt < RULES.crashT || S.clock - S.backAt < RULES.crashT) return; const seen = this.save.seen, first = !seen.crash; if (first) { seen.crash = 1; this.save.write(); }
    S.crashAt = S.clock; S.crashes++; S.pen += RULES.crashPen; this._emit('crash', { pen: RULES.crashPen, n: S.crashes, first });
  }
  /** the bend the car is in or within 40 m of, -1 on a straight (drift.js: only bends pay for a change of side) */
  _bend(B, s) {
    if (!B.bendAt) { const M = B.bendAt = new Int16Array(B.n).fill(-1), far = B.bendFar = new Float32Array(B.n).fill(RULES.bend + 0.01), L = B.length; [...B.corners ?? [], ...B.sweeps ?? []].forEach((c, q) => { let w = c.s1 - c.s0; if (w < 0) w += L; for (let i = 0; i < B.n; i++) { let a = i * B.step - c.s0; if (B.loop) { a = ((a % L) + L) % L; if (a > w + (L - w) / 2) a -= L; } const d = a < 0 ? -a : Math.max(0, a - w); if (d < far[i]) { far[i] = d; M[i] = q; } } }); }
    return B.bendAt[clamp(Math.round(s / B.step), 0, B.n - 1)];
  }
  /** how much a slide to the left (0) and to the right (1) is worth here: 1 in a bend of that side, falling to 0 over RULES.payFrom metres in front of it and RULES.payTo metres behind it. Small bends count less */
  _pay(B, s, out) {
    if (!B.pay) { const L = B.length, P = B.pay = [new Float32Array(B.n), new Float32Array(B.n)], ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }; for (const c of [...B.corners ?? [], ...B.sweeps ?? []]) { const F = P[c.dir === 'R' ? 1 : 0], big = ease((c.angle - RULES.small) / 15); let w = c.s1 - c.s0; if (w < 0) w += L; for (let i = 0; i < B.n; i++) { let a = i * B.step - c.s0; if (B.loop) { a = ((a % L) + L) % L; if (a > w + (L - w) / 2) a -= L; } const q = a < 0 ? 1 + a / RULES.payFrom : a > w ? 1 - (a - w) / RULES.payTo : 1, y = big * ease(q * 1.5); if (y > F[i]) F[i] = y; } } }
    const u = clamp(s / B.step, 0, B.n - 1), i = Math.floor(u), k = Math.min(B.n - 1, i + 1), f = u - i; for (let q = 0; q < 2; q++) out[q] = B.pay[q][i] + (B.pay[q][k] - B.pay[q][i]) * f;
  }
  /** returns true when this frame's reading is over (finish, put back) */
  _gate(S, g, t, off) {
    const k = S.gi, ok = Math.abs(off - g.mid) <= g.w / 2 + RULES.corridor; S.gi++; if (!ok && S.missed.length && !g.end) { S.splits.push(t); return this.putBack('cut'); }
    if (!ok) { S.pen += RULES.miss; t += RULES.miss; S.missed.push({ pen: RULES.miss }); S.row = 0; this._emit('miss', { i: g.i, k, pen: RULES.miss }); }
    else { S.passed = k; S.missed.length = 0; S.row = S.clean ? S.row + 1 : 0; if (S.clean) this.boost.gain((S.row >= BOOST.rowAt ? BOOST.row : BOOST.gate) * (S.def.gate ?? 1), 'gate', { row: S.row }); }
    S.splits.push(t); const r = S.ref?.s?.[k], d = r === undefined ? null : t - r; if (d !== null) S.split = { d, t0: S.clock + S.pen }; if (ok) this._emit('gate', { i: g.i, k, n: S.gates.length, lap: g.k + 1, t, d, clean: S.clean, row: S.row }); S.clean = true;
    if (g.end) { this._finish(S, t); return true; } if (g.finish) { this._emit('lap', { lap: g.k + 1, laps: S.laps, t: t - S.lapAt, total: t, last: g.k + 2 === S.laps }); S.lapAt = t; } return false;
  }
  _finish(S, t) {
    const kept = this.save.trial ? JSON.stringify(this.save.data) : null;
    const { def, B } = S, D = this.drift, V = this.save, rows = this.C.CIRCUITS; if (S.zones.cur) S.zones._leave(true); D.bank(); D._end(); if (this.boost.on) this.boost.stop(); const score = S.kind === 'drift' ? Math.round(D.total) : 0, open = rows.filter(q => this.open(q)).map(q => q.id), ref = S.ref?.s ?? null, pure = this._pure(S, t, score);
    const b = V.book(def, { t, score, s: S.splits, zones: S.zonePts, pure: pure.ok }), run = this.lastRun = this.rec.finish({ id: S.id, len: Math.round(B.length * 10) / 10, t: +t.toFixed(3), score, s: S.splits.map(q => +q.toFixed(2)) });
    if (S.first) V.seen[S.kind === 'drift' ? 'drift' : 'coach'] = 1; S.first = S.newbie = false; S.todo = []; S.coach = null; const Y = V.data.day, isDay = !!S.day && Y?.date === S.day && Y.id === S.id, fresh = isDay && !Y.done && reached(Y, { medal: b.medal, pure, zones: S.grades }); if (isDay) { if (!Y.played) { Y.played = true; V.data.days = (V.data.days ?? 0) + 1; } if (fresh) Y.done = true; this.hud.day = null; } const reward = V.rewards().filter(r => r.at > b.before && r.at <= b.after).pop() ?? null; this.ctx.arcade.look = V.colours(); V.write(); if (b.best) V.ghost(S.id, run); const sent = this.rivalry?.send(S, t, score, run, !!ARCADE.trial) ?? false;
    const up = b.medal < 4 ? goal(def, b.medal + 1) : null, unlock = rows.filter(q => this.open(q) && !open.includes(q.id)).map(q => q.id);
    this.hud.result = { id: S.id, kind: S.kind, pace: S.pace, t, score, value: S.kind === 'race' ? Math.round(run.t * 1000) : score, /* as the service gets it: whole ms with the penalties, or points */ sent, /* handed to the service; false = no list takes it, so there is no link to it */ versus: this.rivalry?.sent(S.id) ?? null, /* {nick, value, link: true}: the run of the link; link.js compare() says who won. nick was typed by a stranger */ medal: b.medal, near: nearly(def, t, score), was: b.was, wasT: b.wasT, wasMedal: b.wasMedal, first: b.first, best: b.best, pen: S.pen, unlock, reward, splits: [...S.splits], ref, zones: S.grades.slice(), chain: Math.round(D.best), flows: D.count.flow ?? 0, /* what is missing for gold: 'flow' = join two bends */ need: S.kind === 'drift' && def.flow && b.medal === 2 && !D.count.flow && up && up.score > score ? 'flow' : null, clean: S.knocks === 0, pure: { ok: pure.ok, had: b.wasPure, why: pure.why, left: pure.left }, day: isDay ? { ok: Y.done, first: fresh, days: V.data.days } : null, backs: S.backs, crashes: S.crashes, crashPen: S.crashes * RULES.crashPen, points: b.after, gained: b.after - b.before, next: up ? { m: b.medal + 1, dt: Math.max(0, t - up.t), dp: Math.max(0, up.score - score) } : null };
    S.time = t; S.phase = 'finish'; S.t = 0; S.real = 0; S.halt = null; this.hud.result.after = RULES.after; if (kept) { V.data = JSON.parse(kept); this.ctx.arcade.look = V.colours(); Object.assign(this.hud.result, { unlock: [], reward: null, best: false, points: b.before, gained: 0 }); } /* a run that is not kept opens nothing, not even until the next loading */ this._emit('finish', this.hud.result);
  }
  /** past the line the car drives itself: along the road, evenly slower, and it stands RULES.air m before the soft rows (dress.stopAt, dress.ahead). The clock has stopped, so nothing here touches time, ghost or medals. The result comes in while it still brakes */
  _after(S, v, I, step) {
    S.t += step; S.clock += step; const B = S.B, D = this.dress, P = B.loop ? null : D?.ahead, road = P?.length > 8 ? P : null, sp = Math.hypot(v.vel.x, v.vel.z), slow = sp < 0.3, H = S.halt ??= { v: sp, d: 0, x: v.pos.x, z: v.pos.z, i: 0, way: clamp(sp * sp / RULES.ease, 8, B.loop ? 1e9 : (D?.stopAt ?? 45) - RULES.air) }; let x, z; const far = 5 + sp * RULES.look;
    H.d += Math.hypot(v.pos.x - H.x, v.pos.z - H.z); H.x = v.pos.x; H.z = v.pos.z;
    const L = this.C.locate(B, v.pos.x, v.pos.z, v.pos.y, S.hint); S.hint = L.i; let k = L.s + far - B.length;
    if (road) { // the circuit ends some metres behind the line; from there on the list of the dressing. The metres beside the middle at the line are taken back on the way
      const dist = n => (road[n][0] - H.x) ** 2 + (road[n][2] - H.z) ** 2; while (H.i < road.length - 1 && dist(H.i + 1) <= dist(H.i)) H.i++; const r = road[H.i], b = B.at(B.length - 0.01), u = H.i || (H.x - b.x) * r[3] + (H.z - b.z) * r[4] > 0; if (u) { H.d = Math.max(H.d, r[6]); k = H.i + far; }
      if (k >= 0) { const q = road[Math.min(road.length - 1, Math.round(k))], more = Math.max(0, k - road.length + 1); x = q[0] + q[3] * more; z = q[2] + q[4] * more; }
    }
    if (x === undefined) { const a = B.at(B.loop ? L.s + far : Math.min(L.s + far, B.length)); x = a.x; z = a.z; if (!B.loop && L.s > B.length - 6) { x = H.x + v.vel.x; z = H.z + v.vel.z; } }
    const to = Math.atan2(x - H.x, H.z - z) * DEG, e = slow ? 0 : wrap(to - v.heading); I.steer = clamp(e / 26, -1, 1); I.boost = I.throttle = 0; I.brake = slow ? 1 : 0.3; I.handbrake = slow ? 1 : 0;
    const O = this.ctx.mods.vehicle.body; if (!slow && step > 0 && O) { const w = Math.max(H.v * Math.sqrt(Math.max(0, H.way - H.d) / H.way), sp - 40 * step), q = sp > w ? w / sp : 1, a = clamp(wrap(to - Math.atan2(v.vel.x, -v.vel.z) * DEG) / DEG, -1, 1) * (1 - Math.exp(-step * RULES.lead)), c = Math.cos(a) * q, n = Math.sin(a) * q, vx = O.v[0]; O.v[0] = vx * c - O.v[2] * n; O.v[2] = vx * n + O.v[2] * c; for (const k of O.wheels) k.w *= q; O.w[1] *= Math.exp(-step * 1.5); /* held to the road, and at rest it no longer turns */ }
    if (S.phase === 'finish' && (S.t >= RULES.after || S.real >= RULES.after)) { S.phase = 'result'; this.ctx.state.slow = 1; /* the sheet stops the game; a replay from it starts at normal speed */ this._emit('result', { id: S.id }); this.prepare(this.next(S.id, S.kind)?.id); }
  }

  // ------------------------------------------------------------------ first drive: one line at a time, gone as soon as it is done
  _say(S, key) { S.slid = false; S.coach = { key, k: '', t: 0, used: this.boost.used, links: { ...this.drift.count }, near: this.boost.got.near ?? 0, abs: S.abs }; }
  _coach(S, v, d) {
    if (S.todo.length && S.todo[0][0] <= S.abs && (!S.coach || S.coach.t > 1.2)) this._say(S, S.todo.shift()[1]); const c = S.coach; if (!c) return; c.t += d; const n = k => (this.drift.count[k] ?? 0) > (c.links[k] ?? 0); let done;
    switch (c.key) { case 'go': done = S.phase === 'run'; break; case 'boost': done = this.boost.used - c.used > 0.8; break; case 'brake': done = v.brake > 0.3 && c.t > 0.8; break; case 'slide': case 'slide2': case 'dslide': done = S.slid; if (done && c.key === 'slide') return void this._say(S, 'slid'); break; case 'near': done = (this.boost.got.near ?? 0) > c.near; break; case 'hold': case 'switch': case 'clip': done = n(c.key); break; default: done = c.t > 2.5; }
    if (done || c.t > 9 || S.abs - c.abs > 220) S.coach = null;
  }

  // ------------------------------------------------------------------ what the others read
  /** ctx.arcade.rival for the spray on a wet road (vehicle/fx.js): the painted car as it is drawn now, or null; the see-through shell and the own ghost never count. One object, used again: {x, y, z, h, vx, vz m/s, slip 0..1, cut: the pose jumped, take nothing over from the frame before} */
  _rival(car, t) {
    const A = this.ctx.arcade, o = car.track ? car.at : null, W = this._rv ??= { on: false, t: 0, o: { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, slip: 0, cut: true } }, R = W.o; if (!o || !car.mesh?.visible || !(car.solid?.uniforms.uS.value > 0.5)) { W.on = false; A.rival = null; return; }
    const dt = t - W.t, q = car.track?.o ?? o, dx = q.x - (W.x ?? q.x), dz = q.z - (W.z ?? q.z); /* place: as she is drawn; speed and slip: from the line she drove, or the slide beside the grid would count as a drift */ R.cut = !W.on || dt < 0 || dt > 0.4 || Math.hypot(dx, dz) > JUMP; const go = !R.cut && dt > 1e-6; R.vx = go ? dx / dt : 0; R.vz = go ? dz / dt : 0; R.x = o.x; R.y = o.y; R.z = o.z; R.h = o.h; W.t = t; W.x = q.x; W.z = q.z; W.on = true; A.rival = R;
    const sp = Math.hypot(R.vx, R.vz); /* the poses hold no wheels: 5 to 20 degrees between nose and way */ R.slip = sp < 3 ? 0 : Math.max(clamp((Math.abs(wrap(Math.atan2(R.vx, -R.vz) * DEG - q.h)) - 5) / 15, 0, 1), o.f & FLAG.slide ? 0.6 : 0);
  }
  _publish(S, v, dt) {
    const H = this.hud, A = this.ctx.arcade, D = this.drift, B = S.B, run = S.phase === 'run', done = S.phase === 'finish' || S.phase === 'result', now = S.clock + S.pen, T = done ? S.time : now, sp = Math.hypot(v.vel.x, v.vel.z), span = S.end - S.s0; if (!run && !done && !S.coach && S.todo[0]?.[0] <= 0) this._say(S, S.todo.shift()[1]);
    H.id = S.id; H.kind = S.kind; H.phase = S.phase; H.count = S.phase === 'count' ? S.shown : 0; H.t = T; H.laps = S.laps; H.lap = clamp(Math.floor(S.abs / B.length) + 1, 1, S.laps); H.prog = done ? 1 : clamp((S.abs - S.s0) / span, 0, 1); H.gate = S.gi; H.gates = S.gates.length; H.split = S.split && !done && T - S.split.t0 < RULES.split ? S.split : null;
    H.speed = v.speed; H.gear = v.gear; H.boost = this.boost.n / BOOST.full; H.boostOn = this.boost.on; H.score = Math.round(D.total); H.run = D.pts; H.mult = Math.round(D.mult * 20) / 20; H.links = D.links; H.hold = D.left; H.beta = S.beta; H.wrong = S.wrong; H.pen = S.pen; H.coach = done ? null : S.coach; H.target = done ? null : this._goal(S, T);
    H.day = S.day ? H.day ?? this.day() : null; const P = this._live; if (this._liveN !== S.grades.length) { this._liveN = S.grades.length; P.left = S.kind === 'drift' ? this._left(S) : []; } P.can = T <= (S.silver ??= goal(S.def, 2).t) && !(S.kind === 'race' && (S.knocks || S.backs)); H.pure = done ? null : P;
    const z = S.zones.cur, Z = this._zone; if (z && run) { Z.id = z.z.id; Z.name = z.z.name; Z.par = z.z.par; Z.pts = Math.round(D.zonePts); H.zone = Z; } else H.zone = null;
    let c = null; if (run && S.s !== null) { const see = S.road ? clamp(sp * 4.5, 70, 210) : clamp(sp * 4, 60, 120); /* the realistic car brakes for up to 170 m */ for (const q of B.warn) { let u = q.s0 - S.s; if (B.loop) { u = ((u % B.length) + B.length) % B.length; if (S.abs + u > S.end) continue; } if (u > 0 && u < see && (!c || u < c.dist)) { c = this._corner; c.dir = q.dir; c.level = q.level; c.next = q.next; c.dist = u; } } } H.corner = c;
    const gt = S.phase === 'result' ? 1e9 : run || done ? now : 0; for (const g of H.ghosts) g.prog = run || done ? clamp((g.track.prog(gt) - S.s0) / span, 0, 1) : 0; this.cars.me.update(gt, v); this.cars.nevia.update(gt, v); this._rival(this.cars.nevia, gt); const T9 = this.cars.nevia.track; this.tag?.update(T9 && T9 === S.ref && (run || done) ? this.cars.nevia.at : null, v);
    S.kick = Math.max(0, S.kick - dt / RULES.kick); S.white = Math.max(0, S.white - dt / 0.25);
    A.active = true; A.kind = S.kind; A.phase = S.phase; A.speed = clamp(sp * 3.6 / 160, 0, 1); A.accel = run ? clamp((v.gLon ?? 0) / 0.6, 0, 1) : 0; A.boost = run ? clamp(v.boost ?? (this.boost.on ? 1 : 0), 0, 1) : 0; A.meter = this.boost.n / BOOST.full; A.drift = run && sp > 7 && Math.abs(S.beta) < 100 ? clamp((Math.abs(S.beta) - 10) / 25, 0, 1) : 0; A.beta = sp > 3 ? S.beta : 0; A.kick = S.kick; A.dark = S.white;
  }
  /** the best medal that is still possible: gold at first, Nevia for those who have gold */
  /** the medal to chase: the next one the player does not have. When the points of a drift run have passed it, the one after; when its time is over, a lower one */
  _goal(S, T) { const pts = S.def.kind === 'drift' ? this.drift.total : -1; let m = Math.min(this.save.medal(S.id) + 1, 4); while (m < 4 && pts >= goal(S.def, m).score) m++; for (; m > 0; m--) { const g = goal(S.def, m); if (T <= g.t) { const o = this._target; o.m = m; o.t = g.t; o.score = g.score; return o; } } return null; }
}
