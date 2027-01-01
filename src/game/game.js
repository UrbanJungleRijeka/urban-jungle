// Career, missions, driving school, time trial, traffic rules. ui.js reads `hud` and calls the start*/abort/... methods.
import { Nav, headingOf } from './nav.js';
import { Rules } from './rules.js';
import { Markers } from './markers.js';
import { JOBS, TRIALS, LESSONS, LANDMARKS, FUEL, WORKSHOP, START, FINES, PRICE } from './data.js';
import { t, has, euro, dist } from '../ui/i18n.js';
import { Style } from './style.js';
import { Story } from './story.js';
import { Career, fields } from './career.js';
import { Ghost } from './ghost.js';
import { PhotoTasks } from './photo.js';
import { Looks } from './looks.js';
import { Tasks } from './tasks.js';

const JOLT = 6, JOLT2 = 8, KEY = 'uj3.profile', wrap = a => ((a + 540) % 360) - 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fresh = () => ({ money: 250, points: 0, clean: 0, jobs: {}, lessons: {}, trials: {}, found: [], warned: {}, revHint: 0, damage: 0, fuel: 1, earned: 0, fines: 0, violations: 0, km: 0, played: false, ...fields() });
const GUST = 300; // only for a job without its own goal
// gušt per kilometre that earns the third star; the careful bot makes 230 to 900

export async function create(ctx) { const g = new Game(ctx); await g.init(); return g; }

class Game {
  constructor(ctx) { this.ctx = ctx; this.ev = ctx.events; this.nav = new Nav(ctx.city, ctx.roads); this.markers = new Markers(ctx); this.rules = new Rules(ctx, this.nav, (type, p) => this._violation(type, p)); this.load(); this.career = new Career(this); this.style = new Style(ctx, this); this.story = new Story(ctx, this); this.ghost = new Ghost(ctx); this.photos = new PhotoTasks(ctx, this); this.looks = new Looks(ctx); this.tasks = new Tasks(ctx, this); ctx.events.on('style', () => { const m = this.mission; if (m?.co && !m.co.gust) m.co.gust = this.time; if (!this.profile.seen.gust && m?.id !== 'proba') { this.profile.seen.gust = 1; ctx.events.emit('toast', { text: t('gust.d'), kind: 'good', sec: 7, silent: true }); } }); }
  load() { let p = null; try { p = JSON.parse(localStorage.getItem(KEY)); } catch { /* storage may be blocked */ } this.profile = { ...fresh(), ...(p && typeof p === 'object' ? p : {}) }; }
  save() { const v = this.v, P = this.profile; if (v && this.mode) { P.damage = +(this._own?.damage ?? v.damage ?? 0).toFixed(3); P.fuel = +(this._own?.fuel ?? v.fuel ?? 1).toFixed(3); } this._saved = this.time; try { localStorage.setItem(KEY, JSON.stringify(this.profile)); } catch { /* same */ } }

  async init() {
    const { nav } = this; this.mode = null; this.mission = null; this.route = null; this.dest = null; this.offT = 0; this.prompt = null; this.skid = 0; this.lon = 0; this.lat = 0; this.prev = null; this.time = 0;
    // resolve every anchor once: right-hand lane, legal direction taken from the real route
    this.jobs = JOBS.map(j => this._plan(j, [j.from, ...j.to], 'job')).filter(Boolean); this.trials = TRIALS.map(j => this._plan(j, j.pts, 'tri')).filter(Boolean); this.lessons = LESSONS.map(j => this._plan(j, j.pts, 'les')).filter(Boolean);
    this.career.migrate(); this.career.apply(true); this.landmarks = this._landmarks(); this.start = this._pose(nav.snap(START.x, START.z), true);
    this.fuel = FUEL.map(f => { const s = nav.snap(f.x, f.z, { service: true }); return s && { ...f, ...s, x: s.x, z: s.z, y: s.y }; }).filter(Boolean); const w = nav.snap(WORKSHOP.x, WORKSHOP.z, { service: true }); this.shop = w && { x: w.x, y: w.y, z: w.z, heading: nav.point(w.id, w.s).heading };
    this.hud = { mode: null, money: this.profile.money, points: this.profile.points, limit: 50, level: 0, street: '', unnamed: false, wrongWay: false, next: null, left: 0, mission: null, damage: 0, fuel: 1, prompt: null, speed: 0, gear: 0, night: false, route: null, targets: [] };
    this.ev.on('impact', e => this._impact(e)); this.ev.on('made', e => { if (e?.name === 'landmarks') this.landmarks = this._landmarks(); }); /* the menu comes before the city: their list is there later */ this.ev.on('action', a => { if (a?.name === 'interact') this.interact(); if (a?.name === 'reset') this._reset(); });
    if (this.ctx.auto) this.mode = 'free'; this.ev.on('ready', () => { this.nav.colliders = this.ctx.colliders; const v = this.v; if (v) { v.damage = this.profile.damage ?? 0; v.fuel = this.profile.fuel ?? 1; } this.start = this.nav.clearPose(this.start); if (this.ctx.auto) this._freeMarkers(); });
  }
  /** the driving school and the trials lend you a car: your own damage and fuel wait outside */
  _lend() { const v = this.v; if (v && !this._own) this._own = { damage: v.damage ?? 0, fuel: v.fuel ?? 1 }; }
  _giveBack() { const v = this.v, o = this._own; this._own = null; if (v && o) { v.damage = o.damage; v.fuel = o.fuel; } }
  _pose(s, fwd) { return this.nav.clearPose({ id: s.id, s: s.s, fwd, ...this.nav.point(s.id, s.s, fwd, this.nav.laneOffset(s.id, fwd)) }); }

  /** turn anchors into poses + routes; drops anything that is not reachable (never happens with the shipped data, see tools output in report) */
  _plan(def, pts, ns) {
    const { nav } = this, stages = [], routes = []; let prev = null, heading, total = 0;
    for (const [i, p] of pts.entries()) {
      const snap = nav.snap(p[0], p[1], { service: ns === 'les' && p[2] === 'bay' ? true : null }); if (!snap) { console.warn('[game] no road near', def.id, p); return null; }
      let pose;
      if (i === 0) { let fwd = true; if (!snap.edge.one && pts[1]) { const nx = nav.snap(pts[1][0], pts[1][1]), r = nx && nav.route(snap, nx); if (r) fwd = r.hops[0].fwd; } if (p[2] === 'hill') { const e = snap.edge, up = e.pts[e.pts.length - 1][1] > e.pts[0][1]; fwd = e.one ? true : up; } pose = this._pose(snap, fwd); }
      else { const r = nav.route({ ...prev, heading }, snap, { turn: 150 }); if (!r) { console.warn('[game] no route', def.id, i); return null; } routes.push(r); total += r.length; pose = this._pose(snap, r.hops[r.hops.length - 1].fwd); }
      heading = pose.heading; prev = snap; const type = p[3] ?? (ns === 'les' ? p[2] : ns === 'tri' ? 'pass' : 'stop');
      if (type === 'pass' && i) { const H = routes[routes.length - 1].hops; let k = H.length - 1, d = 8.5; while (k > 0 && Math.abs(H[k].s1 - H[k].s0) < d) d -= Math.abs(H[k].s1 - H[k--].s0); const h = H[k], s = h.fwd ? Math.max(h.s0, h.s1 - d) : Math.min(h.s0, h.s1 + d); prev = { id: h.id, s, edge: nav.edges[h.id] }; heading = nav.point(h.id, s, h.fwd).heading; } // a checkpoint counts 9 m before it, and the next leg starts from there
      stages.push({ ...pose, type: p[3] ?? (ns === 'les' ? p[2] : ns === 'tri' ? 'pass' : 'stop'), label: ns === 'job' ? p[2] : null });
    }
    if (def.task === 'hill') { const h = this._steep(routes[routes.length - 1]); if (h) { const end = stages.pop(); stages.push({ ...h, type: 'hill', label: 'uzbrdica' }, end); } }
    if (def.id === 'parking') { const b = this._findBay(stages[0]); if (b) stages[0] = { ...stages[0], ...b, type: 'bay' }; }
    const signals = routes.reduce((n, r) => n + this._signalsOn(r), 0), law = routes.reduce((n, r) => n + r.hops.reduce((q, h) => q + Math.abs(h.s1 - h.s0) / (Math.max(15, nav.edges[h.id].speed) / 3.6), 0), 0); // law = time at exactly the speed limit
    const target = Math.round(law * 1.3 + signals * 6 + stages.length * 4 + 8 + ({ dock: 24, yard: 10, lane: 6, kerb: 4, hill: 8 }[def.task] ?? 0)); // tuned with src/game/bot.js: a lawful drive needs 75 to 105 % of it, depending on the lights
    const goal = def.goal?.[0] ?? Math.round(total / 1000 * GUST / 10) * 10, G = def.gold; if (def.task === 'hill') def = { ...def };
    if (G) return { ...def, ns, stages, routes, length: total, target: G, limit: 1e9, gold: G, silver: Math.round(G * 1.13), bronze: Math.round(G * 1.35), gust: goal };
    return { ...def, ns, stages, routes, length: total, target: Math.round(target * (def.tight ?? 1)), limit: Math.round(target * 1.3 * (def.tight ?? 1)), gold: Math.round(law * 1.2 + signals * 4 + 4), silver: Math.round(law * 1.42 + signals * 7 + 6), bronze: Math.round(law * 1.8 + signals * 10 + 10), gust: goal };
  }
  /** steepest climb in the middle of a route, away from junctions: a pose to stop and pull away again */
  _steep(r) { let best = null, bg = 0.07; for (let i = Math.round(r.n * 0.25); i < r.n * 0.8; i++) { const d = i * r.step, h = r.hops.find(q => d >= q.start && d <= q.end); if (!h || d - h.start < 14 || h.end - d < 16 || this.nav.edges[h.id].layer) continue; const g = (r.p[(i + 2) * 3 + 1] - r.p[(i - 2) * 3 + 1]) / (4 * r.step); if (g > bg && g < 0.19) { bg = g; best = { h, s: h.s0 + (h.fwd ? 1 : -1) * (d - h.start) }; } } if (!best) return null; const s = { id: best.h.id, s: best.s }; return { ...this._pose(s, best.h.fwd), grade: bg }; }
  _signalsOn(r) { const ids = new Set(r.hops.map(h => h.id)); let n = 0, last = null; for (const p of this.ctx.city.points) if (p.type === 'traffic_signals' && ids.has(p.edge)) { if (last && Math.hypot(last.x - p.x, last.z - p.z) < 40) continue; n++; last = p; } return n; }
  /** free parking bay next to an aisle: all of it on parking surface, no wall or pole in it */
  _findBay(at) {
    // same comb as the painted bays (world/streets/markings.js), so the target sits between real lines
    const G = this.ctx.ground, on = (x, z) => G.surfaceAt(x, z) === 'parking', all = [];
    for (const poly of this.ctx.city.surfaces.parking) {
      if (Math.hypot(poly.ring[0][0] - at.x, poly.ring[0][1] - at.z) > 260) continue; const sides = []; for (const r of [poly.ring, ...poly.holes]) r.forEach((a, i) => { const b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 5) return; const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, nx = -dz, nz = dx, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; if (G.surfaceAt(mx - nx * 0.8, mz - nz * 0.8) === 'road') sides.push({ a, l, dx, dz, nx, nz }); });
      const s = sides.sort((a, b) => b.l - a.l)[0]; if (!s || s.l < 14) continue; const depth = t => { let d = 0.3; while (d < 5.05 && on(s.a[0] + s.dx * t + s.nx * d, s.a[1] + s.dz * t + s.nz * d)) d += 0.25; return Math.min(5, d); }, D = Math.max(depth(s.l * 0.5), depth(s.l * 0.3)); if (D < 4.4) continue; const n = Math.floor((s.l - 0.4) / 2.5), t0 = (s.l - n * 2.5) / 2;
      for (let i = 2; i < n - 2; i++) { const t = t0 + (i + 0.5) * 2.5, x = s.a[0] + s.dx * t + s.nx * D / 2, z = s.a[1] + s.dz * t + s.nz * D / 2; if (![-1.1, 1.1].every(u => [0.4, D - 0.4].every(d => on(s.a[0] + s.dx * (t + u) + s.nx * d, s.a[1] + s.dz * (t + u) + s.nz * d)))) continue; const e = this.nav.snap(x - s.nx * 5, z - s.nz * 5, { service: true, maxD: 7 }); if (!e || e.edge.layer) continue; { all.push({ d: Math.hypot(x - at.x, z - at.z),  x, z, y: G.heightAt(x, z), heading: headingOf(s.nx, s.nz), id: e.id, s: e.s, fwd: true, w: 2.5, l: D }); }  }
    } if (all.length) { all.sort((a, b) => a.d - b.d); return { ...all[0], alts: all }; }
    const g = this.ctx.ground, E = this.nav.edges, W = 2.5, L = 5; let best = null, bs = 1e9;
    E.forEach((e, id) => {
      if (e.service !== 'parking_aisle' || e.layer || !this.nav.reachable(e) || e.len < 16) return; const mid = e.pts[e.pts.length >> 1]; if (Math.hypot(mid[0] - at.x, mid[2] - at.z) > 130) return;
      for (let s = 6; s < e.len - 6; s += 2.5) for (const side of [1, -1]) {
        const c = this.nav.point(id, s, true, side * (e.w / 2 + 0.4 + L / 2)), h = (c.heading + 90 + 360) % 360, a = h * Math.PI / 180, fx = Math.sin(a), fz = -Math.cos(a); let ok = true;
        for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) if (g.surfaceAt(c.x + fx * i * L / 2 - fz * j * W / 2, c.z + fz * i * L / 2 + fx * j * W / 2) !== 'parking') ok = false; if (!ok) continue;
        const near = this.ctx.roads.nearest(c.x, c.z, null, 20, q => q !== e); if (near && near.dist < L / 2 + 1.5) continue; const d = Math.hypot(c.x - at.x, c.z - at.z); if (d < bs) { bs = d; best = { x: c.x, z: c.z, y: g.heightAt(c.x, c.z), heading: h, id, s, fwd: true, w: W, l: L }; }
      }
    }); return best;
  }
  _bayClear(b) { const c = this.ctx.colliders.query(b.x, b.z, 2.4, b.y + 0.2, b.y + 1.6); return !c.length; }
  _landmarks() {
    const list = LANDMARKS.map(l => ({ ...l, name: () => t(`lm.${l.id}`), fact: () => t(`lmf.${l.id}`), r: Math.max(70, (this.nav.snap(l.x, l.z, { service: true, maxD: 60 }) ?? this.nav.far(l.x, l.z)).dist + 12) })), extra = this.ctx.mods.landmarks?.list; if (!Array.isArray(extra)) return list;
    for (const q of extra) { const x = q.x ?? q.pos?.x ?? q.pos?.[0], z = q.z ?? q.pos?.z ?? q.pos?.[2]; if (!Number.isFinite(x) || !Number.isFinite(z)) continue; const near = list.find(l => l.id === q.id || Math.hypot(l.x - x, l.z - z) < 45); if (near) continue; const s = this.nav.snap(x, z, { maxD: 78 }); if (!s || !q.fact || !q.name) continue; const lx = v => typeof v === 'string' ? v : v?.[document.documentElement.lang] ?? v?.hr ?? String(v); list.push({ id: q.id ?? q.name, x, z, name: () => lx(q.name), fact: () => lx(q.fact), r: 70 }); }
    return list;
  }

  // ------------------------------------------------------------------ starting and ending
  _place(p) { this.ctx.mods.vehicle?.reset?.({ x: p.x, z: p.z, y: p.y, heading: p.heading }); this.rules.reset(); this.prev = null; this.lon = this.lat = 0; }
  _begin(mode) { this.ctx.mods.input?.override?.(null); this.tasks.clear(); this.markers.clear(); this.story.clear(); this.ghost.stop(); this.style.reset(true); this.style.off = mode === 'school' || mode === 'trial'; this.career.apply(mode === 'free' || mode === 'jobs'); this.coach = null; this.mission = null; this.dest = null; this._route(null); this.prompt = null; this.mode = mode; this.profile.played = true; this.ctx.state.paused = false; this.ctx.state.started = true; this.rules.reset(); this.rules.free = null; this.save(); }
  _heal(own = false) { const v = this.v; if (!v) return; if (own || v.damage > 0.7) { this.ctx.mods.car?.repair?.(); if (v.damage > 0) v.damage = own ? 0 : 0.5; } if (v.fuel < 0.35) v.fuel = 0.35; }
  /** a new player learns by doing the first job; everybody else goes on where the car stands */
  get isNew() { return !Object.keys(this.profile.jobs).length && !this.profile.coach; }
  startIntro() { const ok = this._mission(this.jobs.find(j => j.id === 'proba'), 'jobs', true); if (ok) { this._place(this.start); this._reroute(150); this.mission.leg = this.route?.length ?? 1; } return ok; }
  startFree(keep = false) {
    this._begin('free'); this._giveBack(); if (!keep) this._place(this.start); this._freeMarkers(); if (!keep) this._say('toast.free');
  }
  /** quiet GPS to a prepared pose (the first job of a new player) */
  _gps(p) { this._dm = null; this.dest = { ...p, quiet: true }; this._reroute(); }
  _freeMarkers() {
    this.markers.clear(); this.pois = []; /* jobs start only from Classic in the menu */ for (const f of this.fuel) this.pois.push({ kind: 'fuel', id: f.id, x: f.x, y: f.y, z: f.z, heading: this.nav.point(f.id, f.s).heading, r: 4.5 }); if (this.shop) this.pois.push({ kind: 'shop', id: 'shop', x: this.shop.x, y: this.shop.y, z: this.shop.z, heading: this.shop.heading, r: 4.5 });
    for (const p of this.pois) this.markers.add({ x: p.x, y: p.y, z: p.z, heading: p.heading, r: p.r, kind: p.kind, dim: 0.75 });
  }
  /** near = false: the car is moved to a spot before the pickup */
  startJob(id, here = false) { return this._mission(this.jobs.find(j => j.id === id), 'jobs', here); }
  startLesson(id) { return this._mission(this.lessons.find(j => j.id === id), 'school'); }
  startTrial(id) { return this._mission(this.trials.find(j => j.id === id), 'trial'); }
  retry() { const m = this.last; if (!m) return this.startFree(); return m.def.id === 'proba' ? this.startIntro() : this._mission(m.def, m.mode, false, m.terms); }
  /** after a failure: go on from the last stop, with the time and the load as they were there */
  get canResume() { return !!this.last?.cp; }
  resume() {
    const L = this.last, c = L?.cp; if (!c) return this.retry(); this._begin(L.mode); if (L.mode !== 'jobs') this._lend(); this._place(this.nav.clearPose(c.pose, 3)); this._heal(L.mode !== 'jobs');
    this.mission = { ...c.m, stages: [...c.m.stages], hold: 0, done: false, hill: null, over: 0, shake: false, track: [...c.m.track], marks: [...c.m.marks] }; this.style.total = c.gust; this._weather(this.mission.terms); if (L.mode === 'jobs') { this.story.begin(this.mission.id); for (const b of this.story.beats) if (b.on === 'start' || (c.m.i > 1 && (b.on === 'pickup' || b.on < 0.3))) b.done = true; this.story.queue.length = 0; } this._stage(); if (L.mode === 'jobs') this.story.fire('pickup'); this.ev.emit('mission', { phase: 'start', kind: L.mode, id: this.mission.id, title: t(`${L.def.ns}.${L.def.id}.t`), text: '' }); return true;
  }
  _weather(terms) { const S = this.ctx.settings, env = this.ctx.mods.environment; if (!S.freezeTime && terms?.weather && env && env.weather !== terms.weather) env.setWeather?.(terms.weather); }
  /** what to drive next: an open job with stars left, nearest district first; null when everything has three */
  nextJob(id) { const P = this.profile, me = this.jobs.find(j => j.id === id), L = this.jobs.filter(j => j.id !== id && j.id !== 'proba' && this.career.open(j) && (P.jobs[j.id]?.stars ?? 0) < 3); L.sort((a, b) => (P.jobs[a.id] ? 1 : 0) - (P.jobs[b.id] ? 1 : 0) || (a.lvl - b.lvl) || (a.d === me?.d ? 1 : 0) - (b.d === me?.d ? 1 : 0)); return L[0] ?? null; }
  /** order of a shift: pay, weather, hour and strictness come from the board */
  startOffer(i) { const s = this.profile.shift, o = s?.offers?.[i]; if (!o) return false; return this._mission(this.jobs.find(j => j.id === o.id), 'jobs', false, this.career.terms(o)); }
  _mission(def, mode, here = false, terms = null) {
    if (!def) return false; if (terms) def = { ...def, pay: terms.pay, time: terms.time, target: Math.round(def.target * terms.tight), limit: Math.round(def.limit * Math.min(1, terms.tight + 0.05)), gust: Math.round(def.gust * terms.gust / 10) * 10 }; this._begin(mode); mode === 'jobs' ? this._giveBack() : this._lend(); const trial = mode === 'trial'; let stages = def.stages.map(s => s.type === 'bay' ? { ...s } : { ...s, ...this.nav.clearPose(s) }); const a = stages[0];
    if (def.id === 'parking' && !this._bayClear(a)) { const b = (a.alts ?? []).find(q => this._bayClear(q) && this.nav.reachable(this.nav.edges[q.id])); if (b) Object.assign(a, b); else console.warn('[game] every parking bay is taken'); } // somebody parked there
    this._weather(terms); const at = trial ? a : this._spawn(a, a.type === 'bay' ? 22 : a.type === 'hill' ? 30 : mode === 'school' ? 45 : 60);
    if (!here) this._place(at ?? a); if (trial) stages = stages.slice(1); this._heal(mode !== 'jobs');
    const S = this.ctx.settings; if (!S.freezeTime && def.time !== undefined) this.ctx.mods.environment?.setTime?.(def.time); else if (mode !== 'jobs' && !S.freezeTime) { const h = this.ctx.mods.environment?.time; if (h !== undefined && (h < 6.5 || h > 19)) this.ctx.mods.environment.setTime(10); }
    this.mission = { def, mode, id: def.id, stages, i: 0, t: 0, running: mode !== 'jobs', hold: 0, viol: 0, minor: 0, major: 0, fines: 0, pen: 0, fresh: 100, cargo: 100, dist: 0, moving: 0, stop0: this.rules.stopPassed, count: trial ? 3.2 : 0, done: false, terms, track: [], marks: [], tips: 0, splits: [], lim: def.cargo ? def.cargo + this.career.cargoBonus : 0 };
    this.last = { def: terms ? this.jobs.find(j => j.id === def.id) : def, mode, terms, cp: null }; if (trial) this.ghost.start(def.id); this._stage(); if (trial && def.free) this.story.say('nevia', t('call.trial')); if (mode === 'jobs') this.story.begin(def.id); this.ev.emit('mission', { phase: 'start', kind: mode, id: def.id, title: t(`${def.ns}.${def.id}.t`), text: t(`${def.ns}.${def.id}.b`) }); return true;
  }
  /** start pose d metres before a target: if a wall stands right ahead there, a few metres further on or back */
  _spawn(a, d) { let best = null, bs = -1; for (const o of [0, -5, 5, -10, 10, -14]) { if (d + o < 12) continue; const u = this.nav.upstream(a.id, a.s, a.type === 'bay' ? true : a.fwd, d + o); if (!u) continue; const p = this.nav.clearPose(u, 3), s = Math.min(18, this.nav.straight(p)); if (s > bs) { bs = s; best = p; } if (s >= 18) break; } return best; }
  _stage() {
    const m = this.mission, s = m.stages[m.i], last = m.i === m.stages.length - 1; this.markers.clear(); m.hold = 0; m.hill = null; this.tasks.clear(); this._reroute(150); if (m.mode === 'jobs' && last && m.i > 0 && m.def.task && m.def.task !== 'hill') { if (s.base) Object.assign(s, s.base); s.base = { x: s.x, y: s.y, z: s.z, heading: s.heading, id: s.id, s: s.s, fwd: s.fwd, type: 'stop' }; s.task = this.tasks.build(m.def.task, m, s, this.route) ? m.def.task : null; } if (s.type === 'bay') this.markers.bay({ ...s, w: s.w ?? 2.5, l: s.l ?? 5 }); else this.markers.add({ x: s.x, y: s.y, z: s.z, heading: s.heading, r: s.type === 'pass' ? 5.5 : 4, h: 16, icon: s.via ? 'none' : s.type === 'pass' ? 'gate' : m.mode === 'jobs' ? s.type === 'hill' || s.type === 'dock' ? 'stop' : m.i === m.stages.length - 1 ? 'flag' : 'box' : 'stop' });
    const n = m.stages[m.i + 1]; if (n && m.mode === 'trial') this.markers.add({ x: n.x, y: n.y, z: n.z, heading: n.heading, r: 5, kind: 'next', dim: 0.35 }); if (s.task === 'dock') { this._reroute(150); } this._bend(); m.leg = this.route?.length ?? 1; this.rules.free = m.def.free ?? null; this.rules.freeTurn = this.rules.odo + 40; // the GPS may only now announce a turn that is a few metres ahead
  }
  /** keeps the task's driving line after every new route */
  _bend() { const s = this.mission?.stages[this.mission.i], k = this.tasks.knots; if (s?.task && s.task !== 'dock' && k && this.route && !this.route.bent && this.route.length > 8) { if (!this.route._h) this.tasks.warp(this.route, k); this.route.bent = true; this.markers.setRoute(this.route); } }
  onCone() { const m = this.mission; if (!m) return; m.cones = (m.cones ?? 0) + 1; this.style.lose('impact'); this._say('task.cone', 'warn', { c: euro(3) }); }
  abort() { this._giveBack(); const m = this.mission; if (m) this.ev.emit('mission', { phase: 'abort', kind: m.mode, id: m.id }); this._begin('free'); this._freeMarkers(); }
  quit() { this.ctx.mods.input?.override?.(null); this.tasks.clear(); this.story.clear(); this.ghost.stop(); this.style.reset(true); this.coach = null; this._giveBack(); this.save(); this.mission = null; this.markers.clear(); this._route(null); this.dest = null; this.mode = null; }
  newCareer() { this.startFree(); this._heal(true); if (this.v) this.v.fuel = 1; }

  // ------------------------------------------------------------------ choices and twists (story.js)
  _legCost(r) { const law = r.hops.reduce((q, h) => q + Math.abs(h.s1 - h.s0) / (Math.max(15, this.nav.edges[h.id].speed) / 3.6), 0); return law * 1.3 + this._signalsOn(r) * 6; }
  effect(e, picked) {
    const m = this.mission, v = this.v; if (!m || m.done || !v) return; const d = m.def = { ...m.def };
    if (e.pay) d.pay += e.pay; if (e.cargo) m.lim = e.cargo + this.career.cargoBonus; if (e.fresh) d.fresh *= e.fresh; if (e.cost) { this._pay(-e.cost); m.fines += e.cost; } if (e.bet) m.bet = e.bet; if (e.weather && !this.ctx.settings.freezeTime && !m.terms?.weather) this.ctx.mods.environment?.setWeather?.(e.weather);
    if (e.rush) { d.target = Math.round(m.t + (d.target - m.t) * e.rush.k); d.limit = Math.round(m.t + (d.limit - m.t) * (e.rush.k + 0.05)); d.pay += e.rush.pay; m.rush = true; }
    if (e.extra || e.via) {
      const p = e.extra ?? e.via, s = this.nav.snap(p[0], p[1]), from = { x: v.pos.x, y: v.pos.y, z: v.pos.z, heading: v.heading }, end = m.stages[m.i], old = this.nav.route(from, { id: end.id, s: end.s }, { turn: 150 }); if (!s || !old) return; const a = this.nav.route(from, { id: s.id, s: s.s }, { turn: 150 }); if (!a) return; const h = a.hops[a.hops.length - 1], pose = this.nav.clearPose(this._pose(s, h.fwd)), b = this.nav.route({ id: s.id, s: s.s, heading: pose.heading }, { id: end.id, s: end.s }, { turn: 150 }); if (!b) return;
      const add = this._legCost(a) + this._legCost(b) - this._legCost(old) + (e.extra ? 10 : 0) + (e.pad ?? 0); d.target += Math.round(add); d.limit += Math.round(add * 1.3); m.stages.splice(m.i, 0, { ...pose, type: e.extra ? 'stop' : 'pass', via: !!e.via, label: e.extra ? p[2] : end.label }); if (e.extra) { m.stages[m.i].small = true; } this._stage();
    }
    if (picked === 1 && d.goal) d.gust = Math.round(d.goal[1] * (m.terms?.gust ?? 1) / 10) * 10; m.picked = picked;
  }
  onGust(n) { const P = this.profile; P.gust += n; P.bestChain = Math.max(P.bestChain, n); if (this.mode === 'free') P.xp += Math.round(n / 120); }
  onJolt(kind) { this.story.remark(kind, 1); if (this.mission) this.mission.jolted = this.time; }
  _mark(kind, key) { const m = this.mission, v = this.v; if (m && v && m.marks.length < 60) m.marks.push({ x: v.pos.x, z: v.pos.z, kind, key }); }

  // ------------------------------------------------------------------ route + GPS
  /** the crowd race (arcade/crowd.js) runs on top of free roam */
  get racing() { return !!this.ctx.crowd?.racing; }
  get canMoveCar() { return this.mode === 'free' && !this.racing && !this.mission && !this.ctx.arcade?.active && !this.ctx.mods.arcade?.session; }
  moveCar(pose) {
    if (!this.canMoveCar || !pose || !this.v) return false;
    this._place(pose);
    this.stuck = this.wet = 0;
    this.style.reset();
    this._reroute();
    this.ctx.mods.expansion?.stream.refresh(pose.x, pose.z, false, pose);
    return true;
  }
  get target() { const m = this.mission; return m ? m.stages[m.i] : this.dest; }
  _route(r) { this.route = r; this.markers.setRoute(r); this.offT = 0; }
  _reroute(turn = 30) { if (this.racing) return; const g = this.target, v = this.v; if (!g) return this._route(null); if (!v) return this._route(null); this._route(this.nav.route({ x: v.pos.x, y: v.pos.y, z: v.pos.z, heading: v.heading }, { id: g.id, s: g.s }, { turn })); this._bend(); if (this.route) this.route.track(v.pos.x, v.pos.z, v.heading); }
  /** GPS destination from the map. null clears. Returns street name, '' or false */
  setGPS(p) {
    if (this.mission || this.racing) { this._say('nav.busy', 'warn'); return false; } if (!p) { this.dest = null; this._route(null); this._dm && this.markers.remove(this._dm); this._dm = null; this.ev.emit('toast', { text: t('nav.cleared'), kind: 'info' }); return ''; }
    const f = this.nav.snap(p.x, p.z, { service: true, maxD: 60 }) ?? this.nav.far(p.x, p.z), s = f?.dist < 160 ? { ...f, ...this.nav.point(f.id, f.s) } : null; if (!s) { this.ev.emit('toast', { text: t('nav.noroute'), kind: 'warn' }); return false; }
    this.dest = this._pose(s, true); this._reroute(); if (this.route) { const h = this.route.hops[this.route.hops.length - 1]; this.dest = this._pose(s, h.fwd); } this._dm && this.markers.remove(this._dm); this._dm = this.markers.add({ ...this.dest, r: 4, kind: 'dest' });
    const name = s.edge.name || this.ctx.roads.nearest(p.x, p.z, null, 40, e => !!e.name)?.edge.name || t('hud.unnamed'); this.ev.emit('toast', { text: this.route ? t('nav.set', { s: name }) : t('nav.noroute'), kind: this.route ? 'info' : 'warn' }); return name;
  }

  // ------------------------------------------------------------------ money
  get v() { return this.ctx.mods.vehicle?.state ?? null; }
  fuelCost() { return Math.ceil((1 - (this.v?.fuel ?? 1)) * PRICE.tank * PRICE.fuel); }
  repairCost() { return Math.ceil((this.v?.damage ?? 0) * PRICE.repairFull); }
  _pay(n) { this.profile.money += n; this.save(); this.ev.emit('money', { delta: n, money: this.profile.money }); if (this.profile.money < -1500) this._over('bank'); }
  refuel() { const v = this.v, c = this.fuelCost(); if (!v || c <= 0) return false; if (this.profile.money < c) { this._say('toast.nomoney', 'warn'); return false; } v.fuel = 1; this._pay(-c); this._say('toast.fuel', 'good', { c: euro(c) }); return true; }
  repair() { const v = this.v, c = this.repairCost(); if (!v || c <= 0) return false; if (this.profile.money < c) { this._say('toast.nomoney', 'warn'); return false; } this.ctx.mods.car?.repair?.(); v.damage = 0; this._pay(-c); this._say('toast.repair', 'good', { c: euro(c) }); return true; }
  /** back to the nearest road; key + fee only when the sea was involved */
  _rescue(key = null) {
    const v = this.v; if (!v) return; const s = this.nav.snap(v.pos.x, v.pos.z, { maxD: 80 }), m = this.mission; let fwd = true; if (s && !s.edge.one) fwd = Math.abs(wrap(this.nav.point(s.id, s.s, true).heading - v.heading)) < 90; this._place(s ? this.nav.clearPose(this._pose(s, fwd)) : this.start);
    if (key) { this._pay(-PRICE.tow); this._say(key, 'warn', { c: euro(PRICE.tow) }); } if (m?.mode === 'trial') m.pen += 15; this._reroute();
  }
  /** R: the vehicle module moves the car right after this. Free for a car that is stuck or on its roof, a fee when it is used to save time in a job */
  _reset() {
    const v = this.v, m = this.mission; if (!v || !m || m.done) return; const up = v.quat ? 1 - 2 * (v.quat.x * v.quat.x + v.quat.z * v.quat.z) : 1, helpless = up < 0.6 || this.stuck > 1.2 || (v.wheels ?? []).filter(w => w.contact === false).length >= 2 || (Math.abs(v.speed) < 1.5 && this.time - (this._hitT ?? -99) < 8); this.stuck = 0; if (helpless) return;
    if (m.mode === 'jobs') { this._pay(-PRICE.tow); m.fines += PRICE.tow; this._say('toast.reset', 'warn', { c: euro(PRICE.tow) }); } else if (m.mode === 'trial') { m.pen += 15; this._say('toast.resetpen', 'warn'); }
  }
  _say(k, kind = 'info', p) { this.ev.emit('toast', { text: t(k, p), kind }); }
  interact() { const p = this.prompt; if (!p || !p.ready || this.ctx.state.paused) return; if (p.kind === 'fuel') this.refuel(); else if (p.kind === 'shop') this.ev.emit('action', { name: 'garage' }); else if (p.kind === 'job') this.startJob(p.id, true); }

  // ------------------------------------------------------------------ violations
  _violation(type, p) {
    if (!this.mode) return; // the career ended earlier in this same frame; do not charge the new one
    if (this.ctx.mods.ui?.touch?.on && /^(lights|lightswarn|indicator)/.test(type)) return; /* no button for lamps and indicators on the glass: nobody is fined for them there */
    const set = this._ruleset(); if (set === 'off') return; if (type === 'lightswarn') return this._say('toast.lightswarn', 'warn', { k: this._key('L', 'key.dpadu') });
    const base = type.replace(/\d$/, ''), f = FINES[type], text = t(`v.${base}`, { ...p, k: this._key('Q / E', 'key.dpadlr') }), m = this.mission, P = this.profile;
    const v = this.v, street = this.rules.info?.edge.name || (v && this.ctx.roads.nearest(v.pos.x, v.pos.z, v.pos.y, 40, e => !!e.name)?.edge.name) || t('hud.unnamed'), out = { type: base, tier: +type.slice(-1) || 0, fine: f.fine, real: f.real, points: f.points, text, why: has(`vx.${base}`) ? t(`vx.${base}`) : '', street, soft: false, first: false, penalty: 0 }, free = { fine: 0, points: 0, soft: true };
    this._mark('fine', base);
    if (m?.mode === 'trial') { m.viol++; m.pen += f.pen; this.ev.emit('violation', Object.assign(out, { fine: 0, points: 0, penalty: f.pen })); return; }
    if (m?.mode === 'school') {
      const crash = base === 'bump' || base === 'impact', grave = f.points >= 2 || crash, only = m.def.only; m.viol++; grave ? m.major++ : m.minor++; this.ev.emit('violation', Object.assign(out, free));
      if (base === 'indicator' && only && m.minor < 2) return; // one reminder per lesson; the exam counts it
      if (only ? only.includes(crash ? 'impact' : base) : grave || m.minor > 2) this._fail(only ? crash ? 'impact' : base : crash ? 'examhit' : 'exam'); return;
    }
    if (set === 'soft') { this.ev.emit('violation', Object.assign(out, free)); return; }
    if (!P.warned[base]) { P.warned[base] = 1; this.save(); this.ev.emit('violation', Object.assign(out, free, { first: true })); return; } // the first of each kind in a career is a warning and does not spoil a clean run
    P.violations++; P.clean = 0; if (m) { m.viol++; f.points >= 2 ? m.major++ : m.minor++; m.fines += f.fine; } P.fines += f.fine; P.points = Math.min(12, P.points + f.points); this.ev.emit('violation', out); this._pay(-f.fine);
    if (P.points >= 12) this._over('licence');
  }
  /** name of a control on the device in use */
  _key(k, pad) { return this.ctx.mods.input?.state?.device === 'gamepad' ? t(pad) : k; }
  /** traffic rules: always in jobs, school and trials; in free roam only if the player wants them (the streets are closed for racing) */
  /** no mode: after a circuit, before the next drive. Counts as free roam */ _ruleset() { return this.racing ? 'off' : !this.mode || this.mode === 'free' ? this.ctx.settings.rules ?? 'off' : 'full'; }
  _impact(e) {
    if (!this.mode || this.ctx.state.paused || e?.kind === 'ground' || e?.kind === 'edge') return; // the end of the map is our fault, not the driver's
    const s = Math.abs(e?.speed ?? 0), m = this.mission; if (s < 1.2 || this.time - (this._hitT ?? -9) < 0.6) return; this._hitT = this.time;
    if (m && !m.done) { m.cargo -= m.def.cargo ? Math.min(35, s * 5) : 0; m.fresh -= m.def.fresh ? s * 1.5 : 0; if (m.def.noImpact && s > 2) { m.horns = (m.horns ?? 0) + 1; if (m.horns > 2 || s > 9) return this._fail('impact'); } }
    if (s > 7) this.rules._hit('impact'); else if (s > 2.5) this.rules._hit('bump', {}, 'impact');
  }
  _over(reason) { if (this.mission) { this.mission.done = true; this.mission = null; } this.markers.clear(); this._route(null); this.mode = null; this.ctx.state.paused = true;
    const p = this.profile; this.profile = { ...fresh(), jobs: p.jobs, lessons: p.lessons, trials: p.trials, found: p.found, xp: p.xp, rep: p.rep, up: p.up, own: p.own, look: p.look, gust: p.gust, bestChain: p.bestChain, shifts: p.shifts, photos: p.photos, coach: p.coach, goals: p.goals, seen: p.seen, km: p.km, revHint: p.revHint }; this._own = null; if (this.v) { this.ctx.mods.car?.repair?.(); this.v.damage = 0; this.v.fuel = 1; } this.save(); this.ev.emit('gameover', { reason }); } // the career restarts at once, so closing the tab does not keep the debt

  // ------------------------------------------------------------------ mission flow
  /** one line of cause and advice for the failure screen, from what was measured on the way */
  _why(why) {
    const m = this.mission, d = m.def, n = m.marks.filter(q => q.kind === 'fine').length, left = Math.round((this.route?.left ?? 0) / 10) * 10, wait = Math.round(m.still ?? 0); if (why === 'time') { const slow = m.dist / Math.max(1, m.moving) * 3.6, far = m.dist > (d.length ?? 1e9) * 1.25; return t(m.i === 0 ? 'tip.nopickup' : far ? 'tip.detour' : wait > m.t * 0.3 ? 'tip.wait' : 'tip.slow', { d: dist(left), s: wait, v: Math.round(slow) }); }
    const k = `tip.${why}`; return has(k) ? t(k, { d: dist(left), n, g: (m.worst ?? 0).toFixed(1).replace('.', ',') }) : '';
  }
  _fail(why) { const m = this.mission; if (!m || m.done) return; const tip = this._why(why); m.done = true; this.style.lose('fail'); this._end({ ok: false, why: t(`fail.${why}`, { n: m.def.cap }), reason: why, tip }); }
  _end(r) {
    this._giveBack(); const m = this.mission, res = { kind: m.mode, id: m.id, title: t(`${m.def.ns}.${m.id}.t`), time: m.t, viol: m.viol, fines: m.fines, rows: [], track: m.track, marks: m.marks, stages: m.stages, gust: Math.round(this.style.total), chain: this.style.best, counts: { ...this.style.counts }, km: m.dist / 1000, shift: !!m.terms?.shift, resume: !r.ok && this.canResume, ...r }; if (m.terms?.shift && r.ok) res.shiftState = this.career.shiftDone(res, m); this.ghost.stop(); this.story.clear(); this.tasks.clear(); this.coach = null; this.ctx.mods.input?.override?.(null); this.style.reset(true); this.style.off = false; this.career.apply(true); this.markers.clear(); this._route(null); this.mission = null; this.mode = 'free'; this.result = res; this.ctx.state.paused = true; this._freeMarkers(); this.save(); this.ev.emit('mission', { phase: r.ok ? 'success' : 'fail', ...res });
  }
  _complete() {
    const m = this.mission, d = m.def, P = this.profile; if (m.mode === 'jobs') this.style.bank(); m.done = true;
    if (m.mode === 'jobs') {
      const rows = [['res.base', d.pay]], ontime = m.t <= d.target, clean = !m.viol; if (ontime) rows.push(['res.time', Math.round(d.pay * 0.3)]); if (clean) rows.push(['res.clean', Math.round(d.pay * 0.25)]); const q = d.cargo ? m.cargo : d.fresh ? m.fresh : 100; const par = d.fresh ? 55 : 85; if (q < par && (d.cargo || d.fresh)) rows.push([d.fresh ? 'res.fresh' : d.pax ? 'res.pax' : 'res.cargo', -Math.round(d.pay * 0.5 * (1 - q / par))]);
      if (m.cones) rows.push(['res.cones', -3 * m.cones]); if (m.stages.some(q => q.task || q.type === 'hill')) rows.push(['res.task', 15]);
      if (m.bet) { const won = ontime; rows.push([won ? 'res.betwin' : 'res.betlose', won ? m.bet.win : -m.bet.lose]); }
      const G = Math.round(this.style.total), tip = Math.round(d.pay * 0.4 * Math.min(1.6, G / Math.max(60, d.gust)) * (1 + this.career.tipBonus(d.d))); if (tip > 0) rows.push(['res.tip', tip]);
      const goals = [ontime, clean && q >= (d.fresh ? 45 : 70), G >= d.gust], mask = goals.reduce((a, g, i) => a | (g ? 1 << i : 0), 0), bits = n => (n & 1) + (n >> 1 & 1) + (n >> 2 & 1), old = P.jobs[d.id], was = old?.stars ?? 0, all = (P.goals[d.id] ?? 0) | mask, stars = Math.max(was, bits(all)); P.goals[d.id] = all; // stars collect over several runs
      const pay = Math.max(0, rows.reduce((a, b) => a + b[1], 0)), best = !old || pay > old.pay || (pay === old.pay && m.t < old.time); P.jobs[d.id] = { n: (old?.n ?? 0) + 1, pay: Math.max(pay, old?.pay ?? 0), time: Math.min(m.t, old?.time ?? 1e9), stars, gust: Math.max(G, old?.gust ?? 0) }; P.earned += pay; if (d.id === 'proba') P.coach = 9; const news = this.career.award(this.jobs.find(j => j.id === d.id), pay, bits(mask), stars - was, G); this._pay(pay); this._end({ ok: true, rows, pay, tip, stars, got: goals, mask: all, goal: d.gust, target: d.target, best: best && !!old, news });
    } else if (m.mode === 'school') {
      if (d.minAvg && m.dist / Math.max(1, m.moving) < 6.2) return (m.done = false, this._fail('slow')); if (d.id === 'stop' && this.rules.stopPassed - m.stop0 < 3) return (m.done = false, this._fail('stopsmissed'));
      const first = !P.lessons[d.id]; P.lessons[d.id] = true; const all = this.lessons.every(l => P.lessons[l.id]); if (first) this._pay(d.exam ? 200 : 20); this._end({ ok: true, next: this.lessons[this.lessons.findIndex(l => l.id === d.id) + 1]?.id ?? null, rows: first ? [['res.reward', d.exam ? 200 : 20]] : [], pay: first ? (d.exam ? 200 : 20) : 0, note: d.exam && all ? t('les.done') : '' });
    } else { this.ghost.split(m.t + m.pen); m.splits.push(m.t + m.pen); const total = m.t + m.pen, prev = this.ghost.run?.s ?? null, medal = total <= d.gold ? 'g' : total <= d.silver ? 's' : total <= d.bronze ? 'b' : '', old = P.trials[d.id], best = !old || total < old.time; if (best) P.trials[d.id] = { time: total, medal }; const pay = { g: 60, s: 30, b: 15, '': 0 }[medal]; const gain = best ? Math.max(0, pay - (old?.paid ?? 0)) : 0; P.trials[d.id].paid = Math.max(pay, old?.paid ?? 0); if (gain) this._pay(gain); this.ghost.finish(best); this._end({ ok: true, medal, total, pen: m.pen, best, was: old?.time ?? null, splits: m.splits, prev, medals: [d.gold, d.silver, d.bronze], pay: gain, rows: gain ? [['res.reward', gain]] : [] }); }
  }
  _updateMission(dt, v) {
    const m = this.mission, d = m.def, s = m.stages[m.i], sp = Math.abs(v.speed);
    if (m.count > 0) { const c = Math.ceil(m.count); m.count -= dt; if (m.count <= 0) { this.ctx.mods.input?.override?.(null); this.ev.emit('mission', { phase: 'go', kind: m.mode }); } else { if (c !== m.shown) { m.shown = c; this.ev.emit('mission', { phase: 'count', n: Math.min(3, c) }); } if (!m.held) { m.held = true; this.ctx.mods.input?.override?.({ throttle: 0, brake: 1, handbrake: 1, steer: 0 }); } return; } }
    if (m.running) { m.t += dt; if (sp < 0.5) m.still = (m.still ?? 0) + dt; if (sp > 1) { m.moving += dt; m.dist += sp * dt; } if (m.dist - (m.trackAt ?? -99) > 9) { m.trackAt = m.dist; m.track.push(Math.round(v.pos.x), Math.round(v.pos.z), Math.round(sp * 3.6)); } if (m.mode === 'trial') this.ghost.update(m.t + m.pen, v); if (m.mode === 'jobs' && m.t > d.target && !m.lateSaid) { m.lateSaid = true; this.story.remark('late', 5); } }
    if (m.running && m.i > 0 || m.mode !== 'jobs') {
      const G = Math.hypot(this.lon, this.lat * 0.85), lim = m.lim || 0.5, rough = Math.max(0, G - lim); m.g = G; if (m.mode === 'jobs' && G > lim * 0.62 && this.time - (m.rattle ?? -9) > 0.55 - 0.3 * Math.min(1, G)) { m.rattle = this.time; this.ev.emit('cargo', { id: m.id, k: Math.min(1, G / lim) }); }
      if (rough > 0) { if (!m.shake) { m.shake = true; m.jolt = 0; m.most = m.t - (m.shookAt ?? -99) < 8 ? JOLT2 : JOLT; } m.calm = 0; m.shookAt = m.t; m.worst = Math.max(m.worst ?? 0, G); } else if ((m.calm = (m.calm ?? 0) + dt) > 0.6) m.shake = false; // one hard stop or bend = one event with a ceiling; a second one within 8 s has a higher ceiling
      if (d.cargo && m.shake) { const c = Math.min(rough * 40 * dt, m.most - m.jolt); m.jolt += c; m.cargo -= c; if (m.cargo <= 0) return this._fail(d.pax ? 'pax' : 'cargo'); } if (d.fresh) { m.fresh -= dt * 100 / (d.limit * 1.12) * d.fresh + rough * 14 * dt; if (m.fresh <= 0) return this._fail('fresh'); }
      if (d.cap && v.speed * 3.6 > d.cap + 3) { m.over = (m.over ?? 0) + dt; if (m.over > 3.5) { m.over = 0; m.viol++; this.ev.emit('toast', { text: t('mis.cap', { n: d.cap }), kind: 'warn' }); if (m.capN = (m.capN ?? 0) + 1, m.capN > 3) return this._fail('cap'); } } else m.over = 0;
      if (m.mode === 'jobs' && m.t > d.limit) return this._fail('time');
      if (d.vmax && v.speed * 3.6 > d.vmax) return this._fail('speed');
    }
    if (v.inWater) return m.mode === 'trial' ? null : this._fail('water'); if ((v.damage ?? 0) >= 0.98) return this._fail('damage');
    // ---- stage test
    const dx = v.pos.x - s.x, dz = v.pos.z - s.z, D = Math.hypot(dx, dz), flat = Math.abs(v.pos.y - s.y) < 4; let ok = false;
    if (s.type === 'pass') ok = D < 9 && flat;
    else if (s.type === 'stop') { if (s.kerb) { const a = s.heading * Math.PI / 180; m.side = dx * Math.cos(a) + dz * Math.sin(a); if (D < 3.2 && Math.abs(m.side) < 0.42 && Math.abs(wrap(v.heading - s.heading)) < 7 && sp < 0.35) m.hold += dt; else m.hold = Math.max(0, m.hold - dt * 2); } else if (D < 4.4 && flat && sp < 0.35) m.hold += dt; else m.hold = Math.max(0, m.hold - dt * 2); ok = m.hold > (m.mode === 'jobs' ? 1.3 : 1); if (ok && s.kerb) this.style.hit('kerb', 90, 0); m.need = m.mode === 'jobs' ? 1.3 : 1; }
    else if (s.type === 'hill') {
      const h = s.heading * Math.PI / 180, a = dx * Math.sin(h) - dz * Math.cos(h); m.need = 3;
      if (!m.hill) { if (D < 4.4 && sp < 0.25) m.hold += dt; else m.hold = 0; if (m.hold > 3) m.hill = { a, max: a }; } else { m.hold = 3; m.hill.max = Math.max(m.hill.max, a); if (a < m.hill.max - 0.5) { if (m.mode === 'school') return this._fail('roll'); if (!m.rolled) { m.rolled = true; m.fresh -= 12; this.style.lose('impact'); this._say('task.roll', 'warn'); } } if (a > m.hill.a + 12) { ok = true; if (m.mode === 'jobs' && !m.rolled) this.style.hit('hill', 90, 0); } }
    } else if (s.type === 'dock') { const h = s.heading * Math.PI / 180, lz = Math.abs(dx * Math.sin(h) - dz * Math.cos(h)), lx = Math.abs(dx * Math.cos(h) + dz * Math.sin(h)), ang = Math.abs(wrap(v.heading - s.heading)); m.need = 1.3; m.wrongEnd = lx < 0.8 && lz < 1.2 && ang > 140; if (lx < 0.62 && lz < 0.9 && ang < 14 && sp < 0.25) m.hold += dt; else m.hold = 0; ok = m.hold > 1.3; if (ok) this.style.hit('dock', 120, 0); }
    else if (s.type === 'bay') { const h = s.heading * Math.PI / 180, lz = Math.abs(dx * Math.sin(h) - dz * Math.cos(h)), lx = Math.abs(dx * Math.cos(h) + dz * Math.sin(h)), da = Math.abs(wrap(v.heading - s.heading)), ang = Math.min(da, 180 - da); m.need = 1.5; if (lx < 0.55 && lz < 0.75 && ang < 12 && sp < 0.2) m.hold += dt; else m.hold = 0; ok = m.hold > 1.5; }
    if (!ok && s.via && (m.viaT = (m.viaT ?? 0) - dt) <= 0) { m.viaT = 1.5; const g = m.stages[m.i + 1], r = this.nav.route({ x: v.pos.x, y: v.pos.y, z: v.pos.z, heading: v.heading }, { id: g.id, s: g.s }, { turn: 150 }); if (r && this.route && r.length < this.route.left - 60 && D > 90 && r.length < Math.hypot(g.x - s.x, g.z - s.z) * 1.05) ok = true; } // took another way: the detour is not forced on anybody
    if (!ok) return; m.running = true; const n = m.stages.length; if (m.mode === 'trial') { const T = m.t + m.pen; if (m.i < n - 1) { this.ghost.split(T); m.splits.push(T); } this.ev.emit('split', { i: m.i, n, t: T, d: this.ghost.delta(m.i, T) }); }
    if (m.i === n - 1) return this._complete(); const via = s.via; m.i++; this._stage(); if (m.mode === 'jobs' && m.i === 1) this.story.fire('pickup'); if (m.mode !== 'trial' && !via) this.last.cp = { pose: { ...s }, gust: this.style.total, m: { ...m, stages: [...m.stages], track: [...m.track], marks: [...m.marks] } }; if (!via) this.ev.emit('mission', { phase: m.mode === 'jobs' && m.i === 1 ? 'pickup' : 'stage', kind: m.mode, i: m.i, n, id: m.id });
  }

  // ------------------------------------------------------------------ frame
  update(step) {
    const v = this.v, H = this.hud, P = this.profile; this.markers.update(step || 1 / 120, v, this.ctx.settings.routeline !== false && !!this.mode);
    H.mode = this.mode; H.law = this._ruleset() !== 'off'; H.money = P.money; H.points = P.points; if (!v || !v.pos) return; H.speed = v.speed; H.gear = v.gear; H.damage = v.damage ?? 0; H.fuel = v.fuel ?? 1; H.route = this.route; if (!step || !this.mode) { this._hudMission(); return; }
    this.time += step; if (v.flying) return this._fly(step, v);
    // own acceleration in g, so cargo meters do not depend on physics internals; teleports are ignored
    if (this.prev) { const a = clamp((v.speed - this.prev.s) / step / 9.81, -3, 3), y = clamp(wrap(v.heading - this.prev.h) / step * Math.PI / 180 * v.speed / 9.81, -3, 3), k = Math.min(1, step / 0.16), jump = Math.hypot(v.pos.x - this.prev.x, v.pos.z - this.prev.z) > 5; if (!jump) { this.lon += (a - this.lon) * k; this.lat += (y - this.lat) * k; } } else this.prev = {}; this.prev.s = v.speed; this.prev.h = v.heading; this.prev.x = v.pos.x; this.prev.z = v.pos.z;
    if (Math.abs(v.speed) < 0.4 && Math.max(v.throttle ?? 0, v.gear < 0 ? v.brake ?? 0 : 0) > 0.3 && !(v.handbrake > 0.5)) this.stuck = (this.stuck ?? 0) + step; else if (Math.abs(v.speed) > 1.5) this.stuck = 0;
    if (this.time - (this._saved ?? 0) > 20) this.save();
    if (!P.revHint) { const g = this.target, held = !this.racing && !(this.mission?.count > 0) && !this.story.choice && v.speed === 0 && v.gear > 0 && v.brake > 0.2 && !(g && Math.hypot(g.x - v.pos.x, g.z - v.pos.z) < 15) && !(this.rules.nearSig?.length); this._revT = held ? (this._revT ?? 0) + step : 0; if (this._revT > 2 && this.ctx.settings.gearbox !== 'manual') { P.revHint = 1; this._say('toast.reverse'); this.save(); } }
    this.rules.update(step, v, this.ctx.mods.props?.signals); const R = this.rules, r = R.info; H.limit = R.limit; H.level = R.level; H.wrongWay = R.wrongWay; H.night = R.night; H.street = r?.edge.name || ''; H.unnamed = !!r && !r.edge.name; H.offroad = !r;
    if (H.law && R.onExit && !this._exitT) { this._exitT = true; this._say('toast.exit'); }
    if (!this.style.off) this.style.update(step, v, this.lon, this.lat, R); this.story.update(step); if (this.mission && !this.profile.coach && this.mission.id === 'proba') this._coach(step, v);
    const km = Math.abs(v.speed) * step; P.km += km / 1000; if (P.points > 0 && this._ruleset() === 'full') { P.clean += km; if (P.clean > 3000) { P.clean = 0; P.points--; this._say('toast.pointback', 'good'); this.save(); } }
    if (this.route) {
      const off = this.route.track(v.pos.x, v.pos.z, v.heading); if (off > 22) { this.offT += step; if (this.offT > 1.6) { this._reroute(); this.offT = -2; } } else this.offT = Math.min(0, this.offT + step); H.next = this.route ? this.route.next() : null; H.left = this.route ? this.route.left : 0;
      if (this.dest && !this.mission && Math.hypot(v.pos.x - this.dest.x, v.pos.z - this.dest.z) < (this.dest.quiet ? 5 : 12)) { const q = this.dest.quiet; this.dest = null; this._route(null); this.markers.remove(this._dm); this._dm = null; if (!q) this._say('nav.arrived', 'good'); }
    } else { H.next = null; H.left = 0; if (this.target && (this.offT += step) > 3) this._reroute(); }
    if (v.inWater) { this.wet = (this.wet ?? 0) + step; if (this.wet > 1.2) { this.wet = 0; if (this.mission && this.mission.mode !== 'trial') return this._fail('water'); this._rescue(this.racing ? null : 'toast.water'); } } else this.wet = 0;
    if (H.fuel < 0.1 && !this._low) { this._low = true; this._say('toast.lowfuel', 'warn'); } if (H.fuel > 0.2) this._low = false; if (H.fuel <= 0.001 && Math.abs(v.speed) < 0.5) { v.fuel = 0.12; this._pay(-25); this._say('toast.nofuel', 'warn', { c: euro(25) }); }
    if (!this.ctx.ground.inBounds(v.pos.x, v.pos.z, 14)) { if (this.time - (this._edgeT ?? -99) > 15) { this._edgeT = this.time; this._say('toast.edge', 'warn'); } if (!this.ctx.ground.inBounds(v.pos.x, v.pos.z, 3)) this._rescue(); }
    if ((this._scan = (this._scan ?? 0) - step) <= 0) { this._scan = 0.25; this._scanNear(v); }
    if (this.mission) this._updateMission(step, v); this._hudMission();
  }
  /** in the helicopter: the way on the map, the street below and the edge of the map. No rules, no stamps, no jobs */
  _fly(step, v) {
    const H = this.hud; this.prev = null; this.lon = this.lat = 0; this.stuck = this.wet = 0; this.prompt = H.prompt = null; H.law = H.wrongWay = false; if (this.time - (this._saved ?? 0) > 20) this.save();
    if ((this._airT = (this._airT ?? 0) - step) <= 0) { this._airT = 0.4; let e = null; try { e = this.ctx.roads.nearest(v.pos.x, v.pos.z, null, 45, q => !!q.name)?.edge; } catch { /* no road near */ } H.street = e?.name || ''; H.unnamed = false; H.offroad = 'air'; }
    if (this.route) { if (this.route.track(v.pos.x, v.pos.z, v.heading) > 60) { this.offT += step; if (this.offT > 2) { this._reroute(); this.offT = -3; } } else this.offT = Math.min(0, this.offT + step); H.next = null; H.left = this.route?.left ?? 0; } else { H.next = null; H.left = 0; }
    if (this.dest && Math.hypot(v.pos.x - this.dest.x, v.pos.z - this.dest.z) < 25) { const q = this.dest.quiet; this.dest = null; this._route(null); this.markers.remove(this._dm); this._dm = null; if (!q) this._say('nav.arrived', 'good'); }
    if (v.edge) { v.edge = false; this._say('toast.edge', 'warn'); } this._hudMission();
  }
  get canFly() { return this.canMoveCar; }
  goTo(j) { const p = this.pois?.find(q => q.id === j.id), s = this.jobs.find(q => q.id === j.id)?.stages[0]; if (p && s && !this.mission) this._gps(this.nav.clearPose(s)); }
  /** one short line at a time, chosen by what the car is doing right now; each goes away when it is done */
  _coach(dt, v) {
    const m = this.mission, c = m.co ??= { t: 0, cam: 0 }, sp = Math.abs(v.speed), pad = this.ctx.mods.input?.state?.device === 'gamepad', s = m.stages[m.i], D = Math.hypot(s.x - v.pos.x, s.z - v.pos.z), n = this.hud.next, K = (k, a, b) => ({ key: k, k: pad ? b : a }); c.t += dt; let r = null; if (sp > 4) c.went = true; if (v.indicators) c.ind = true;
    const red = (this.rules.nearSig ?? []).some(q => { const a = this.rules.sigPrev.get(q); return a < -1 && a > -45 && q.state?.() !== 'green'; });
    if (c.gust && this.time - c.gust < 7 && !(red && sp > 1)) { r = K('coach.gust', '', ''); this.profile.seen.gust = 1; } else if (!c.went) r = K('coach.go', 'W', 'RT'); else if (red && sp > 1) r = K('coach.light', 'S', 'LT'); else if (D < 42 && m.i === 0) r = K('coach.stop', 'S', 'LT'); else if (m.i === 0) r = K('coach.steer', 'A, D', 'LS'); else if (m.jolted && this.time - m.jolted < 5) r = K('coach.smooth', '', ''); else if (D < 40) r = K('coach.stop', 'S', 'LT'); else if (n && !v.indicators && n.dist < 75 && (n.dir === 'L' || n.dir === 'R')) r = K('coach.ind', n.dir === 'L' ? 'Q' : 'E', n.dir === 'L' ? 'D-pad ←' : 'D-pad →'); else if (sp > 6 && c.cam < 6 && !v.indicators && m.dist > 260) { c.cam += dt; r = K('coach.cam', 'C', 'Y'); }
    this.coach = r;
  }
  _scanNear(v) {
    if (this.racing) { this.prompt = this.hud.prompt = null; return; }
    for (const l of this.landmarks) if (!this.profile.found.includes(l.id) && Math.hypot(l.x - v.pos.x, l.z - v.pos.z) < l.r) { this.profile.found.push(l.id); this._pay(10); this.ev.emit('landmark', { id: l.id, name: l.name(), fact: l.fact(), n: this.profile.found.length, of: this.landmarks.length }); break; }
    this.prompt = null; if (this.mode === 'free' && !this.mission) {
      const h = v.heading * Math.PI / 180; let best = null, bd = 48; // on the marker: what F does; coming up to it: that it is there and that you have to stop
      for (const p of this.pois ?? []) { const dx = p.x - v.pos.x, dz = p.z - v.pos.z, d = Math.hypot(dx, dz), on = d < p.r + 1.5; if (d > bd || (!on && (dx * Math.sin(h) - dz * Math.cos(h)) * Math.sign(v.speed || 1) < d * 0.7)) continue; const c = p.kind === 'fuel' ? this.fuelCost() : p.kind === 'shop' ? this.repairCost() : 0; if (p.kind === 'fuel' && c < 1) continue; bd = d; best = { p, c, on }; }
      if (best) { const { p, c, on } = best, ready = on && Math.abs(v.speed) < 3, what = p.kind === 'job' ? t(`job.${p.id}.t`) : ''; this.prompt = { ...p, ready, text: ready ? p.kind === 'job' ? t('prompt.job', { j: what }) : t(`prompt.${p.kind}`, { c: euro(c) }) : p.kind === 'job' ? t('prompt.stop.job', { j: what }) : t(`prompt.stop.${p.kind}`) }; }
    }
    this.hud.prompt = this.prompt;
  }
  _hudMission() {
    const m = this.mission, H = this.hud; H.prompt = this.prompt; H.coach = this.coach; H.style = this.style.off || !this.mode ? null : this.style.view; H.lon = this.lon; H.lat = this.lat; this.looks.update(); if (this.mission && this.v) this.tasks.update(this.v); if (!m) { H.mission = null; return; } const d = m.def, s = m.stages[m.i], o = H.mission ??= {}; o.kind = m.mode; o.id = m.id; o.title = `${d.ns}.${d.id}.t`; o.i = m.i; o.n = m.stages.length; o.time = m.t; o.pen = m.pen; o.target = d.target; o.limit = d.limit; o.running = m.running; o.viol = m.viol; o.minor = m.minor; o.hold = m.need ? clamp(m.hold / m.need, 0, 1) : 0; o.label = s.label; o.type = s.type; o.leaving = !!m.hill; o.fresh = d.fresh ? m.fresh : null; o.cargo = d.cargo ? m.cargo : null; o.g = m.g ?? 0; o.gmax = m.lim || 0; o.goal = d.gust; o.bet = m.bet ?? null; o.task = s.task ?? (s.type === 'hill' && m.mode === 'jobs' ? 'hill' : null); o.side = m.side; o.wrongEnd = !!m.wrongEnd; o.cones = m.cones ?? 0; o.last = m.i === m.stages.length - 1; o.cond = m.terms?.cond ?? null; o.via = !!s.via; o.splits = m.splits; o.ghost = !!this.ghost.run; o.horns = m.horns ?? 0; o.done = m.done; o.cap = d.cap; o.lights = d.lights; o.noImpact = d.noImpact; o.horns = m.horns ?? 0; o.clean = d.clean; o.exam = d.exam; o.crit = m.mode === 'school' ? `les.${d.id}.c` : null; o.gold = d.gold; o.best = this.profile.trials[d.id]?.time;
  }
  /** map markers for the ui */
  pins() { const o = []; if (this.mission) { const m = this.mission; m.stages.forEach((s, i) => { if (i >= m.i) o.push({ x: s.x, z: s.z, kind: s.via ? 'via' : i === m.i ? 'target' : 'next', label: s.label ? t(`pl.${s.label}`) : '' }); }); } else { for (const p of this.pois ?? []) o.push({ ...p, label: p.kind === 'job' ? t(`job.${p.id}.t`) : t(`pl.${p.kind === 'fuel' ? 'ina' : 'shop'}`) }); if (this.dest) o.push({ x: this.dest.x, z: this.dest.z, kind: 'dest', label: '' }); } for (const l of this.landmarks) o.push({ x: l.x, z: l.z, kind: 'lm', found: this.profile.found.includes(l.id), label: l.name() }); return o; }
}
void headingOf; void has; void dist;
