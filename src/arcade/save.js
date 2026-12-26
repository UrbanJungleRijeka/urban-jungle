// Progress of the arcade modes: own key, so uj3.profile of the old career is never written from here (docs/ARCADE.md 6).
export const KEY = 'uj3.arcade', MED = ['b', 's', 'g', 'best'];
/** only what really changes the car; the texts are `rw.<at>` in arcade_text.js */
export const REWARDS = [[20, 'roof']].map(([at, id]) => ({ at, id }));
const RULE = 3; /* version of the drift scoring. 3: the slide that stays with a pedal held, and the way to the next bend counts for longer */
export const DRIVEN = 4; /* the driving of the races. 2: the realistic car (version 27); its times say nothing about those before. 3: firmer dampers (version 31, real3) */
const DRIFTED = 2; /* the drift courses got new lines and the driving of version 28; raise it with the next such change, it only names the copies */
const WALLS = 1; /* walls cost time (real2, drift3); raise it when all 20 courses start their times again but keep the medals */
const HELD = 4; /* the drift help of version 42 steers the front wheels (drift4): only the drift courses start their times and points again. Raise it with the next such change of the drift car */
const fresh = () => ({ v: 1, runs: {}, seen: {}, last: null, look: {}, order: [] }), obj = o => o && typeof o === 'object' && !Array.isArray(o);
const worth = r => Math.max(Math.min(5, r.kept ?? 0), (r.m ?? 0) + (r.c ? 1 : 0));
/** target of a medal (1 bronze .. 4 morčić) as {t, score}; race circuits have score 0 */
export const goal = (def, m) => { const v = def.medals?.[MED[m - 1]]; return Array.isArray(v) ? { score: v[0], t: v[1] } : { t: v ?? 0, score: 0 }; };
/** for drift the lower of the score medal and the time medal */
/** the medal that this run missed by a hair (2 % of the time, 4 % of the points), or 0 */
export function nearly(def, t, score = 0) { const m = medalOf(def, t, score) + 1; if (m > 4) return 0; const g = goal(def, m); return t <= g.t * 1.02 && score >= g.score * 0.96 ? m : 0; }
export function medalOf(def, t, score = 0) { let m = 0; for (let i = 1; i < 5; i++) { const g = goal(def, i); if (t <= g.t && score >= g.score) m = i; else break; } return m; }

/** drift: the next small goal on the way to a medal that is more than 2.5 times the one before, {score, i, of}: a quarter and a half of that medal's points. m = medal so far, score = best points so far. null = the medal itself is next */
export function stepTo(def, m, score = 0) { if (def?.kind !== 'drift' || !(m >= 1 && m < 4)) return null; const a = goal(def, m).score, b = goal(def, m + 1).score; if (!(b > a * 2.5)) return null; for (const i of [1, 2]) { const p = Math.round(b * i / 400) * 100; if (p > a && score < p) return { score: p, i, of: 3 }; } return null; }

export class Save {
  constructor() { this.load(); }
  load() { let p = null; try { p = JSON.parse(localStorage.getItem(KEY)); } catch { /* storage may be blocked */ } const d = this.data = { ...fresh(), ...(obj(p) ? p : {}) }; for (const k of ['runs', 'seen', 'look']) if (!obj(d[k])) d[k] = {}; if (!Array.isArray(d.order)) d.order = []; for (const [k, r] of Object.entries(d.runs)) if (!obj(r)) delete d.runs[k]; }
  /** The scoring of drift circuits changed (RULE): medals stay, the points become those of the medal, old own ghosts step aside. The state before is copied once per change to KEY.rule<RULE> and the ghosts to uj3.old.rule<RULE>.aghost.<id> (the first change, RULE 2, used KEY.old and uj3.old.aghost.<id>), so nothing is lost. data.note = 1 until the player was told (noted) */
  renew(defs) {
    const L = defs.filter(d => d.kind === 'drift' && this.runs[d.id] && this.runs[d.id].rules !== RULE), copy = `${KEY}.rule${RULE}`; if (!L.length) return; try { const raw = localStorage.getItem(KEY); if (raw && localStorage.getItem(copy) === null) localStorage.setItem(copy, raw); if (raw && localStorage.getItem(copy) === null) return; } catch { return; } // no copy, no change
    for (const d of L) { const r = this.runs[d.id], k = `uj3.aghost.${d.id}`, old = `uj3.old.rule${RULE}.aghost.${d.id}`; try { const g = localStorage.getItem(k); if (g !== null) { localStorage.removeItem(k); if (localStorage.getItem(old) === null) try { localStorage.setItem(old, g); } catch { localStorage.setItem(k, g); } } } catch { /* storage may be blocked */ } r.rules = RULE; r.score = r.best = r.m ? goal(d, r.m).score : 0; r.zones = {}; } this.data.note = 1; this.write();
  }
  /** The races got another car (DRIVEN). Medals stay, and with them everything they opened; the old best moves to run.old {t}, the own ghost steps aside and the times start again. The state before is copied once to KEY.drive<DRIVEN>, the ghosts to uj3.old.drive<DRIVEN>.aghost.<id>. data.drive = ids until the player was told (driveNoted). Call it before roads, renew and steps */
  drives(defs) {
    const L = defs.filter(d => d.kind === 'race' && this.runs[d.id] && (this.runs[d.id].drive ?? 1) < DRIVEN), copy = `${KEY}.drive${DRIVEN}`; if (!L.length) return; try { const raw = localStorage.getItem(KEY); if (raw && localStorage.getItem(copy) === null) localStorage.setItem(copy, raw); if (raw && localStorage.getItem(copy) === null) return; } catch { return; } // no copy, no change
    for (const d of L) {
      const r = this.runs[d.id], k = `uj3.aghost.${d.id}`, old = `uj3.old.drive${DRIVEN}.aghost.${d.id}`; try { const g = localStorage.getItem(k); if (g !== null) { localStorage.removeItem(k); if (localStorage.getItem(old) === null) try { localStorage.setItem(old, g); } catch { /* full: a ghost of the other car would be no rival, the time is kept */ } } } catch { /* storage may be blocked */ }
      if (r.t !== undefined) r.old = { t: r.t }; for (const q of ['t', 's']) delete r[q]; r.zones = {}; r.mr = 0; r.drive = DRIVEN; if ((d.road ?? 1) > 1) r.road = d.road;
    }
    this.data.drive = [...new Set([...(Array.isArray(this.data.drive) ? this.data.drive : []), ...L.map(d => d.id)])]; this.write();
  }
  /** the player has seen the line about the other car */
  driveNoted() { if (this.data.drive?.length) { this.data.drive = []; this.write(); } }
  /** A drift course with a higher `road` has another line or another driving: everything of it starts again, the medal and "Čisto" too. They move to run.old {t, score, m, c}, the own ghost steps aside. The points it gave stay as run.kept (see points), so nothing that is open closes. The state before is copied once to KEY.drift<DRIFTED>, the ghosts to uj3.old.drift<DRIFTED>.aghost.<id>. data.drifts = ids until the player was told (driftsNoted). roads calls it first */
  drifts(defs) {
    const L = defs.filter(d => d.kind === 'drift' && this.runs[d.id] && (d.road ?? 1) > (this.runs[d.id].road ?? 1)), copy = `${KEY}.drift${DRIFTED}`; if (!L.length) return; try { const raw = localStorage.getItem(KEY); if (raw && localStorage.getItem(copy) === null) localStorage.setItem(copy, raw); if (raw && localStorage.getItem(copy) === null) return; } catch { return; } // no copy, no change
    for (const d of L) {
      const r = this.runs[d.id], k = `uj3.aghost.${d.id}`, old = `uj3.old.drift${DRIFTED}.aghost.${d.id}`; try { const g = localStorage.getItem(k); if (g !== null) { localStorage.removeItem(k); if (localStorage.getItem(old) === null) try { localStorage.setItem(old, g); } catch { /* full: a ghost of the old line would be no rival, the result is kept */ } } } catch { /* storage may be blocked */ }
      r.old = { ...r.old, ...(r.t !== undefined && r.rules === RULE ? { t: r.t, score: r.best ?? r.score ?? 0 } : {}), m: r.m ?? 0, c: r.c ? 1 : 0 }; r.kept = worth(r); for (const q of ['t', 's', 'score', 'best', 'bestT', 'c', 'mr']) delete r[q]; r.zones = {}; r.m = 0; r.road = d.road; r.rules = RULE;
    }
    this.data.drifts = [...new Set([...(Array.isArray(this.data.drifts) ? this.data.drifts : []), ...L.map(d => d.id)])]; this.write();
  }
  /** the player has seen the line about the new drift courses */
  driftsNoted() { if (this.data.drifts?.length) { this.data.drifts = []; this.write(); } }
  /** A race whose road got new heights has a higher `road` in circuits.js. Its medal and points stay; the old best moves to run.old {t, score}, the own ghost steps aside and the times start again. The state before is copied once to KEY.road<n>, the ghosts to uj3.old.road<n>.aghost.<id>. data.roads = ids until the player was told (roadsNoted). Call it before renew */
  roads(defs) {
    this.drifts(defs); const L = defs.filter(d => d.kind !== 'drift' && this.runs[d.id] && (d.road ?? 1) > (this.runs[d.id].road ?? 1)); if (!L.length) return; const n = Math.max(...L.map(d => d.road)), copy = `${KEY}.road${n}`; try { const raw = localStorage.getItem(KEY); if (raw && localStorage.getItem(copy) === null) localStorage.setItem(copy, raw); if (raw && localStorage.getItem(copy) === null) return; } catch { return; } // no copy, no change
    for (const d of L) {
      const r = this.runs[d.id], k = `uj3.aghost.${d.id}`, old = `uj3.old.road${n}.aghost.${d.id}`, drift = d.kind === 'drift'; try { const g = localStorage.getItem(k); if (g !== null) { localStorage.removeItem(k); if (localStorage.getItem(old) === null) try { localStorage.setItem(old, g); } catch { /* full: the ghost would drive in the air, the time is kept */ } } } catch { /* storage may be blocked */ }
      if (r.t !== undefined) r.old = { t: r.t }; for (const q of ['t', 's']) delete r[q]; r.zones = {}; r.mr = 0; r.road = d.road;
    }
    this.data.roads = [...new Set([...(Array.isArray(this.data.roads) ? this.data.roads : []), ...L.map(d => d.id)])]; this.write();
  }
  /** The limits of the races moved: a stored time that is good enough for a better medal now gets it, nobody loses one. The state before is copied once to KEY.steps. data.steps = ids until the player was told (stepsNoted). Call it after roads */
  steps(defs) {
    const L = defs.filter(d => { const r = this.runs[d.id]; return d.kind === 'race' && r && r.t !== undefined && (d.road ?? 1) === (r.road ?? 1) && medalOf(d, r.t) > (r.m ?? 0); }); if (!L.length) return; const copy = `${KEY}.steps`; try { const raw = localStorage.getItem(KEY); if (raw && localStorage.getItem(copy) === null) localStorage.setItem(copy, raw); if (raw && localStorage.getItem(copy) === null) return; } catch { return; } // no copy, no change
    for (const d of L) { const r = this.runs[d.id], m = medalOf(d, r.t); r.m = m; if (r.mr !== undefined) r.mr = Math.max(r.mr, m); } this.data.steps = [...new Set([...(Array.isArray(this.data.steps) ? this.data.steps : []), ...L.map(d => d.id)])]; this.write();
  }
  /** Touching a wall costs time now (WALLS), on all circuits. Medals and "Čisto" stay, and with them everything they opened; the old best moves to run.old {t, score}, the own ghost steps aside, times and points start again. The state before is copied once to KEY.wall<WALLS>, the ghosts to uj3.old.wall<WALLS>.aghost.<id>. data.walls = ids until the player was told (wallsNoted); that one line also stands for the older ones about the car and the scoring. Call it after renew and before steps: an old time earns no new medal */
  walls(defs) {
    const told = this._again(defs.filter(d => this.runs[d.id] && (this.runs[d.id].wall ?? 0) < WALLS), `wall${WALLS}`, 'wall', WALLS); if (!told) return;
    if (told.length) { this.data.walls = [...new Set([...(Array.isArray(this.data.walls) ? this.data.walls : []), ...told])]; this.data.note = 0; this.data.drive = []; } this.write();
  }
  /** The drift help steers differently (HELD): the same rule as walls, for the drift courses only. The state before is copied once to KEY.help<HELD>, the ghosts to uj3.old.help<HELD>.aghost.<id>. data.help = ids until the player was told (helpNoted). Call it after walls and before steps */
  helps(defs) {
    const told = this._again(defs.filter(d => d.kind === 'drift' && this.runs[d.id] && (this.runs[d.id].held ?? 0) < HELD), `help${HELD}`, 'held', HELD); if (!told) return;
    if (told.length) { this.data.help = [...new Set([...(Array.isArray(this.data.help) ? this.data.help : []), ...told])]; this.data.note = 0; } this.write();
  }
  /** times and points of the circuits L start again, medals and "Čisto" stay. Returns the ids that had a result, or null when nothing was changed */
  _again(L, name, mark, n) {
    const copy = `${KEY}.${name}`, told = []; if (!L.length) return null; try { const raw = localStorage.getItem(KEY); if (raw && localStorage.getItem(copy) === null) localStorage.setItem(copy, raw); if (raw && localStorage.getItem(copy) === null) return null; } catch { return null; } // no copy, no change
    for (const d of L) {
      const r = this.runs[d.id], k = `uj3.aghost.${d.id}`, old = `uj3.old.${name}.aghost.${d.id}`; try { const g = localStorage.getItem(k); if (g !== null) { localStorage.removeItem(k); if (localStorage.getItem(old) === null) try { localStorage.setItem(old, g); } catch { /* full: a ghost of the old rules would be no rival, the result is kept */ } } } catch { /* storage may be blocked */ }
      const pts = r.best ?? r.score; if (r.t !== undefined || pts !== undefined) { r.old = { ...r.old, ...(r.t !== undefined ? { t: r.t } : {}), ...(d.kind === 'drift' && pts !== undefined ? { score: pts } : {}) }; told.push(d.id); } for (const q of ['t', 's', 'score', 'best', 'bestT']) delete r[q]; r.zones = {}; r.mr = 0; r[mark] = n;
    }
    return told;
  }
  /** the player has seen the line about the drift help */
  helpNoted() { if (this.data.help?.length) { this.data.help = []; this.write(); } }
  /** the player has seen the line about the walls */
  wallsNoted() { if (this.data.walls?.length) { this.data.walls = []; this.write(); } }
  /** the player has seen the line about the better medals */
  stepsNoted() { if (this.data.steps?.length) { this.data.steps = []; this.write(); } }
  /** the player has seen the line about the new roads */
  roadsNoted() { if (this.data.roads?.length) { this.data.roads = []; this.write(); } }
  /** the player has seen the line about the new scoring */
  noted() { if (this.data.note) { this.data.note = 0; this.write(); } }
  get runs() { return this.data.runs; } get seen() { return this.data.seen; } get look() { return this.data.look; } get last() { return this.data.last; }
  write() { const s = JSON.stringify(this.data); for (;;) { try { localStorage.setItem(KEY, s); return true; } catch { if (!this.dropGhost()) return false; } } } // the progress is worth more than a ghost
  medal(id) { return this.runs[id]?.m ?? 0; }
  /** medals 1 to 4, "Čisto" one more; a course that started anew counts the larger of its old points (kept) and the new ones, never both */
  points() { let n = 0; for (const r of Object.values(this.runs)) n += worth(r); return n; }
  rewards() { const n = this.points(); return REWARDS.map(r => ({ ...r, got: n >= r.at })); }
  has(id) { return this.rewards().some(r => r.id === id && r.got); }
  /** for the effects: {smoke?, flame?} as colours */
  colours() { return {}; /* tyre smoke stays white: the client saw the ochre smoke in version 27 and found it awful. No coloured smoke or flames as rewards */ }
  drove(id) { const d = this.data; d.last = id; d.order = [...d.order.filter(q => q !== id), id]; }
  /** the ghost of the circuit that was not driven for longest makes room; keep = never this one */
  dropGhost(keep = null) { const pre = 'uj3.aghost.', have = []; try { for (const id of [...this.data.order, ...Object.keys(this.runs)]) if (id !== keep && !have.includes(id) && localStorage.getItem(pre + id) !== null) have.push(id); if (!have.length) return false; localStorage.removeItem(pre + have[0]); return true; } catch { return false; } }
  ghost(id, run) { const s = JSON.stringify(run); for (;;) { try { localStorage.setItem(`uj3.aghost.${id}`, s); return true; } catch { if (!this.dropGhost(id)) return false; } } }
  /** books a finished run {t, score, s, zones, pure}; returns {medal, was, wasMedal, wasPure, best, points before and after} */
  book(def, R) {
    const id = def.id, o = this.runs[id], m = medalOf(def, R.t, R.score), before = this.points(), r = this.runs[id] = { n: 0, m: 0, zones: {}, ...o }, drift = def.kind === 'drift'; r.n++; r.zones = { ...r.zones }; for (const [z, p] of Object.entries(R.zones ?? {})) r.zones[z] = Math.max(r.zones[z] ?? 0, p);
    const om = o?.mr ?? o?.m ?? 0 /* mr = best medal on the new road */, best = !o || o.t === undefined || (drift ? m > om || (m === om && R.score > (o.score ?? 0)) : R.t < o.t), was = o ? drift ? o.score ?? null : o.t ?? null : null;
    if (best) { r.t = +R.t.toFixed(3); r.s = R.s.map(q => +q.toFixed(2)); if (drift) r.score = R.score; } if (drift) r.rules = RULE; r.m = Math.max(r.m ?? 0, m); if (r.mr !== undefined) r.mr = Math.max(r.mr, m); if ((def.road ?? 1) > 1) r.road = def.road; if (!drift) r.drive = DRIVEN; r.wall = WALLS; if (drift) { r.held = HELD; r.best = Math.max(r.best ?? 0, R.score); r.bestT = +Math.min(r.bestT ?? 1e9, R.t).toFixed(3); }
    if (R.pure) r.c = 1; this.drove(id); return { medal: m, wasPure: !!o?.c, was, wasT: o?.t ?? null, wasMedal: o?.m ?? 0, first: !o, best, before, after: this.points() };
  }
}
