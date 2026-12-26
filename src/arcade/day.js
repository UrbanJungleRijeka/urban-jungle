// "Staza dana": one open circuit and one goal per day, made from the date alone, no server (docs/ARCADE.md 6).
// What was picked is stored, so a new medal during the day does not change it. No points, nothing is lost on a day off: only the days that were driven are counted.
import { MED } from './save.js';

/** the day on the player's clock as 2026-12-23 */
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** a number from a text, always the same one */
const seed = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0; };
const RANK = { C: 1, B: 2, A: 3, S: 4 };

/** what to drive on a date: {date, id, kind, m, z, grade, played, done}. open = definitions the player may drive, runs = their results, not = the circuit of the last time */
export function pick(date, open, runs, not = null) {
  let L = open.filter(d => d.medals?.[MED[0]] && d.id !== not); if (!L.length) L = open.filter(d => d.medals?.[MED[0]]); if (!L.length) return null;
  const d = L[seed(`${date} circuit`) % L.length], r = runs[d.id], m = r?.m ?? 0, n = seed(`${date} goal`), K = ['medal']; if (d.zones?.length) K.push('zone'); if (m >= 2) K.push('clean');
  const kind = K[n % K.length], up = (n >>> 8) % 2, z = kind === 'zone' ? d.zones[(n >>> 12) % d.zones.length].id : null;
  // never more than one step over what the player has shown, never Nevia
  return { date, id: d.id, kind, m: kind === 'medal' ? Math.min(3, Math.max(1, m + up)) : 0, z, grade: z ? d.kind === 'drift' && m >= 2 ? 'A' : 'B' : null, played: false, done: false };
}

/** has this result reached the goal of the day? R = hud.result */
export function reached(day, R) {
  if (day.kind === 'medal') return R.medal >= day.m; if (day.kind === 'clean') return !!R.pure?.ok;
  return R.zones.some(g => g.id === day.z && RANK[g.grade] >= RANK[day.grade] && g.pts > 0);
}
