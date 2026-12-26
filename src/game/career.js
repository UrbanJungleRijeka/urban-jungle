// Rank, districts, unlocks, workshop, shifts. Pure bookkeeping on the saved profile; game.js decides when.
import { tune, TORQUE } from '../vehicle/phys/spec.js';
export const RANKS = [0, 110, 380, 900, 1900];
export const DISTRICTS = ['centar', 'susak', 'trsat', 'zapad', 'luka', 'kozala'];
export const REP = [0, 2, 5, 9];                 // stars earned in a district for level 1, 2, 3
export const SHIFT = { n: 4, hours: [8.5, 12.25, 17, 20.5] };
export const UPGRADES = {
  tyres: { cost: [160, 380, 780] }, brakes: { cost: [120, 300, 640] }, susp: { cost: [140, 340, 700] }, engine: { cost: [200, 460, 950] },
};
export const PAINTS = { yellow: ['#d99a22', 0], red: ['#a3170f', 0], blue: ['#1b4f8f', 0], green: ['#2f5b44', 0], white: ['#e9e6dc', 0], black: ['#17191b', 0], grey: ['#7f8a8f', 0], turquoise: ['#2b8f92', 90], salmon: ['#c9775a', 90], cream: ['#e2cf9f', 90], plum: ['#4b2440', 90] };
export const RIMS = { silver: ['#ffffff', 0], graphite: ['#3a3d40', 70], black: ['#141516', 70], bronze: ['#8a6234', 120], white: ['#e4e2dc', 120] };
/** roof signs: the first is given, the others come with a district's reputation, the last with rank */
export const ROOFS = { none: {}, dostava: { rank: 1 }, centar: { rep: 'centar' }, susak: { rep: 'susak' }, trsat: { rep: 'trsat' }, zapad: { rep: 'zapad' }, luka: { rep: 'luka' }, kozala: { rep: 'kozala' }, morcic: { rank: 3 } };
export const STICKERS = { none: 0, krepat: 60, bura: 60, dostava: 40, morcic: 90 };
/** words for the code page of the garage: euros for each time one is entered. Races and drifts drive the same car for everybody (apply(false)), so best times stay fair */
export const CODES = { TATAMIJESABORSKIZASTUPNIK: 5200 };
/** conditions an order in a shift can carry: extra pay and what changes */
export const CONDS = {
  rain: { pay: 0.25, weather: 'kiša' }, bora: { pay: 0.2, weather: 'bura' }, fog: { pay: 0.2, weather: 'magla' }, rush: { pay: 0.3, tight: 0.88 }, picky: { pay: 0.25, gust: 1.35 }, calm: { pay: 0, weather: 'vedro' },
};
const stock = { tune: structuredClone(tune), torque: TORQUE.map(t => t[1]) };

export const fields = () => ({ xp: null, rep: {}, up: {}, own: { paint: [], rims: [], sticker: [] }, look: { rims: 'silver', roof: 'none', sticker: 'none' }, gust: 0, bestChain: 0, shift: null, shifts: { n: 0, best: 0, gust: 0 }, photos: {}, coach: 0, goals: {}, seen: {} });

export class Career {
  constructor(game) { this.game = game; }
  get P() { return this.game.profile; }
  /** older saves have no rank: what they already drove counts in full, and nothing they had is taken away */
  migrate() {
    const P = this.P; for (const [k, v] of Object.entries(fields())) { if (P[k] === undefined || P[k] === null && k !== 'shift') P[k] = v; else if (v && typeof v === 'object' && !Array.isArray(v)) P[k] = { ...v, ...P[k] }; }
    if (!Number.isFinite(P.xp)) { P.xp = 0; for (const [id, r] of Object.entries(P.jobs ?? {})) { const j = this.game.jobs.find(q => q.id === id); if (!j) continue; P.xp += (r.n ?? 1) * (r.pay ?? 0) * 0.8 + (r.stars ?? 0) * 15; P.rep[j.d] = (P.rep[j.d] ?? 0) + (r.stars ?? 0); } P.xp = Math.round(P.xp + Object.keys(P.lessons ?? {}).length * 12); }
    if (Object.keys(P.jobs ?? {}).length && !P.coach) P.coach = 9;
  }
  get rank() { let r = 0; while (r < RANKS.length - 1 && this.P.xp >= RANKS[r + 1]) r++; return r; }
  get rankFrac() { const r = this.rank; return r >= RANKS.length - 1 ? 1 : (this.P.xp - RANKS[r]) / (RANKS[r + 1] - RANKS[r]); }
  open(j) { return !!this.P.jobs[j.id] || (j.lvl ?? 0) <= this.rank; }
  repLevel(d) { const n = this.P.rep[d] ?? 0; let l = 0; while (l < 3 && n >= REP[l + 1]) l++; return l; }
  /** after a job; returns what is new, for the result screen */
  award(j, pay, stars, gained, gust) {
    const P = this.P, r0 = this.rank, d0 = this.repLevel(j.d), xp = Math.round(pay * 0.8 + stars * 15 + Math.min(60, gust / 25)); P.xp += xp; P.rep[j.d] = (P.rep[j.d] ?? 0) + gained; const r1 = this.rank, d1 = this.repLevel(j.d);
    return { xp, rank: r1 > r0 ? r1 : null, jobs: r1 > r0 ? this.game.jobs.filter(q => q.lvl > r0 && q.lvl <= r1 && !P.jobs[q.id]).map(q => q.id) : [], district: d1 > d0 ? j.d : null };
  }
  tipBonus(d) { return this.repLevel(d) * 0.05; }

  // ---- workshop
  level(k) { return this.P.up[k] ?? 0; }
  cost(k) { return UPGRADES[k].cost[this.level(k)] ?? null; }
  buyUpgrade(k) { const c = this.cost(k); if (c === null || this.P.money < c) return false; this.P.up[k] = this.level(k) + 1; this.game._pay(-c); this.apply(true); return true; }
  /** capitals, spaces and dashes do not matter; returns the euros, 0 for a word that is none */
  enterCode(s) { const k = String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''), n = Object.hasOwn(CODES, k) ? CODES[k] : 0; if (n) this.game._pay(n); return n; }
  price(kind, id) { if (kind === 'paint') return this.P.own.paint.includes(id) ? 0 : PAINTS[id][1]; if (kind === 'rims') return this.P.own.rims.includes(id) ? 0 : RIMS[id][1]; if (kind === 'sticker') return this.P.own.sticker.includes(id) ? 0 : STICKERS[id]; return 0; }
  roofOpen(id) { const r = ROOFS[id]; return !r || (r.rank === undefined || this.rank >= r.rank) && (r.rep === undefined || this.repLevel(r.rep) >= 1); }
  buyLook(kind, id) { const c = this.price(kind, id); if (c > 0) { if (this.P.money < c) return false; this.P.own[kind].push(id); this.game._pay(-c); } return true; }
  /** scales the car's real tuning; own = false gives the standard car (trials and school: the same for everybody) */
  apply(own) {
    const L = k => own ? this.level(k) : 0, s = stock.tune, ty = L('tyres'), br = L('brakes'), su = L('susp'), en = L('engine'), arr = (k, f) => { if (Array.isArray(s[k])) s[k].forEach((v, i) => { tune[k][i] = v * f; }); };
    if (s.mux) tune.mux = s.mux * (1 + 0.03 * ty + 0.05 * br); if (s.muy) tune.muy = s.muy * (1 + 0.045 * ty); if (s.wetLoss) tune.wetLoss = s.wetLoss * (1 - 0.18 * ty); if (s.brakeF) tune.brakeF = s.brakeF * (1 + 0.08 * br); if (s.brakeR) tune.brakeR = s.brakeR * (1 + 0.08 * br);
    arr('k', 1 + 0.09 * su); arr('arb', 1 + 0.16 * su); arr('bump', 1 + 0.12 * su); arr('rebound', 1 + 0.12 * su); TORQUE.forEach((t, i) => { t[1] = stock.torque[i] * (1 + 0.075 * en); });
  }
  /** softer springs of the workshop spare the cargo as well */
  get cargoBonus() { return this.level('susp') * 0.02; }

  // ---- the shift: four orders in a working day
  startShift() { this.P.shift = { i: 0, used: [], pay: 0, tips: 0, fines: 0, gust: 0, stars: 0, km: this.P.km, chain: 0, log: [], seed: (Math.random() * 1e6) | 0, offers: null }; this._offers(); this.game.save(); return this.P.shift; }
  _offers() {
    const s = this.P.shift; if (!s || s.i >= SHIFT.n) return; const h = SHIFT.hours[s.i], fits = j => !j.hours || (h >= j.hours[0] && h <= j.hours[1]); let seed = s.seed + s.i * 977 + 13; const R = () => { seed = (seed * 16807 + 11) % 2147483647; return seed / 2147483647; }; for (let k = 0; k < 4; k++) R(); const pool = this.game.jobs.filter(j => this.open(j) && j.id !== 'proba' && fits(j) && !s.used.includes(j.id)), all = pool.length >= 2 ? pool : this.game.jobs.filter(j => this.open(j) && j.id !== 'proba' && (fits(j) || !s.used.includes(j.id))), o = [];
    const conds = Object.keys(CONDS), want = Math.min(3, all.length); while (o.length < want) { const j = all.splice(R() * all.length | 0, 1)[0]; let c = conds[R() * conds.length | 0]; if (o.some(q => q.cond === c)) c = 'calm'; if (j.id === 'cvijece' && c === 'rush') c = 'calm'; o.push({ id: j.id, cond: c, pay: Math.round(j.pay * (1 + CONDS[c].pay) / 5) * 5 }); }
    s.offers = o;
  }
  /** options for game._mission from an offer */
  terms(o) { const s = this.P.shift, c = CONDS[o.cond]; return { shift: true, cond: o.cond, pay: o.pay, weather: c.weather ?? 'vedro', tight: c.tight ?? 1, gust: c.gust ?? 1, time: SHIFT.hours[s.i] }; }
  shiftDone(res, m) { const s = this.P.shift; if (!s) return null; s.used.push(m.id); s.log.push({ id: m.id, ok: !!res.ok, pay: res.pay ?? 0, stars: res.stars ?? 0, cond: m.terms?.cond ?? 'calm' }); s.pay += res.pay ?? 0; s.tips += res.tip ?? 0; s.fines += m.fines; s.gust += res.gust ?? 0; s.stars += res.stars ?? 0; s.chain = Math.max(s.chain, res.chain ?? 0); s.i++; if (s.i < SHIFT.n) this._offers(); this.game.save(); return s; }
  endShift() { const P = this.P, s = P.shift; if (!s) return null; const net = s.pay - s.fines, best = net > (P.shifts.best ?? 0); P.shifts = { n: P.shifts.n + 1, best: Math.max(P.shifts.best ?? 0, net), gust: Math.max(P.shifts.gust ?? 0, s.gust) }; P.shift = null; this.game.save(); return { ...s, km: P.km - s.km, net, best }; }
}
