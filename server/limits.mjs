// How often a visitor or a player may call. The address of a visitor is hashed with a salt that lives in memory only and changes every day; neither is stored or logged.
import { createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
/** [calls, in ms]. v = per visitor, p = per player. A school, an event or a whole mobile network may share one address: 100 players behind one, all within a quarter of an hour, must get through */
export const LIMITS = {
  any: { v: [[1000, MIN]] }, denied: { v: [[30, 10 * MIN]] }, name: { v: [[240, 10 * MIN]] }, player: { v: [[150, HOUR], [400, DAY]] }, rename: { p: [[5, HOUR], [15, DAY]] },
  result: { v: [[500, 10 * MIN]], p: [[40, 10 * MIN], [600, DAY]] }, report: { v: [[40, 10 * MIN], [160, DAY]], p: [[20, 10 * MIN], [80, DAY]] },
  share: { v: [[200, HOUR]], p: [[20, HOUR]] }, guess: { v: [[60, 10 * MIN]] }, // new links; codes that lead nowhere
  live: { v: [[240, 10 * MIN]] }, // live connections that are opened; how many may be open at once: live.mjs
};
/** one IPv6 customer can own a /48, that is 65,536 homes. Where something is stored, all of them together may do WIDE times as much as one */
const WIDE = 4, STORED = new Set(['player', 'result', 'report', 'share']);
export class Limits {
  constructor({ now = Date.now, rules = LIMITS, most = 50000 } = {}) { this.now = now; this.rules = rules; this.most = most; this.map = new Map(); this.day = -1; }
  /** the visitor as words that mean nothing tomorrow: {v, w}. An IPv6 home has 2^64 addresses, so its first half counts as v; w = the /48 around it, null for IPv4 */
  visitor(ip) {
    const d = Math.floor(this.now() / DAY); if (d !== this.day) { this.day = d; this.salt = randomBytes(16); for (const k of this.map.keys()) if (!k.startsWith('p')) this.map.delete(k); }
    const word = s => createHash('sha256').update(this.salt).update(s).digest('base64url').slice(0, 22); let a = String(ip ?? '').trim(); const k = isIP(a); if (!k) return { v: word('unknown'), w: null }; if (k === 6 && /^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(a)) a = a.slice(7); else if (k === 6) {
      const [l, r] = new URL(`http://[${a.split('%')[0]}]`).hostname.slice(1, -1).split('::'), L = l ? l.split(':') : [], R = r ? r.split(':') : [], G = r === undefined ? L : [...L, ...Array(Math.max(0, 8 - L.length - R.length)).fill('0'), ...R]; return { v: word(G.slice(0, 4).join(':')), w: word(`/48 ${G.slice(0, 3).join(':')}`) };
    } return { v: word(a), w: null };
  }
  /** counts one call of this name; false = too many. Every window counts, also when another one is full already */
  take(name, { v, w }, player = null) {
    let ok = true; const r = this.rules[name]; for (const [t, who, L, k] of [['v', v, r?.v, 1], ['w', STORED.has(name) ? w : null, r?.v, WIDE], ['p', player, r?.p, 1]]) if (who !== null) L?.forEach(([n, ms], i) => { if (!this._hit(`${t}${name}${i}:${who}`, n * k, ms)) ok = false; }); return ok;
  }
  /** has this visitor used up a limit already? For calls of which only the failures count */
  spent(name, { v }) { const t = this.now(); return (this.rules[name]?.v ?? []).some(([n], i) => { const h = this.map.get(`v${name}${i}:${v}`); return h && h.end > t && h.n >= n; }); }
  _hit(k, n, ms) { const t = this.now(); let h = this.map.get(k); if (!h || h.end <= t) { if (this.map.size >= this.most) this.sweep(true); this.map.set(k, h = { n: 0, end: t + ms }); } return ++h.n <= n; }
  /** forgets what is over; hard = also the oldest entries, when a flood of addresses fills the memory */
  sweep(hard = false) { const t = this.now(); for (const [k, h] of this.map) if (h.end <= t) this.map.delete(k); if (hard && this.map.size >= this.most) { let i = this.most >> 2; for (const k of this.map.keys()) { this.map.delete(k); if (!--i) break; } } }
}
