// How urgent is a section? Numbers only, no text of a player ever gets in here. One point = one player who says "this looks wrong".
import { locate, describe, codeOf, tracksAt, placeName } from './sections.mjs';
export const WEIGHT = { collision: 1.5, height: 1.5, missing: 1, looks: 1, other: 0.7, none: 0.7, driving: 0.3 };
/** a real player who took the trouble weighs more than our own critics (the client's order: the more reports, the sooner) */
export const PLAYER = 4;
export const HOUR = 3600e3, DAY = 24 * HOUR, MAX_HOUR = 3, MAX_DAY = 6, BUSY_SECTIONS = 12, REPEAT = 0.1, CIRCUIT = 1.5, MORE_FINDINGS = 0.5;
export const FORMULA = [
  'Players: every different player counts once, with their strongest report (collision or wrong height 1.5, looks wrong or missing 1, other or no kind 0.7, driving 0.3). More reports by the same player add 0.1, once. Everybody without a nickname counts as one player together.',
  'Damping: a section can gain at most 3 points in any hour and 6 in any day; reports of a player who reported more than 12 sections within an hour count a fifth. Both are shown as suspicious. A note that is suspicious, not about the place or not trustworthy only lowers its report, never raises it.',
  'Critics: the worst open finding of a section counts in full (wrong 3, partly 1.5, a "ten worst" place without a verdict 2.5, other 2, a question 1), every further one half; findings older than a rework of the city count less and are marked "look again".',
  'Priority = (4 x players + critics) x 1.5 when a circuit runs through the section or the report was made from a circuit.',
  'Reports from before the last rework of a section, or from an older game version than that rework, count nothing; findings leave the list when they are closed by name.',
];
const r2 = v => Math.round(v * 100) / 100, KINDS = ['looks', 'missing', 'height', 'collision', 'driving', 'other'], TRACK = /^[rd](0[1-9]|10)$/, REL = /^\d{8}-\d{6}$/;
const num = (v, a, b) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b, xyz = v => Array.isArray(v) && v.length === 3 && num(v[0], -5000, 5000) && num(v[1], -50, 600) && num(v[2], -5000, 5000), short = v => typeof v === 'string' && /^[\p{L}\p{N} ._:-]{1,24}$/u.test(v) ? v : null;

/** one exported report -> only the fields we know, every one checked; a text says why it is refused. The note stays raw and leaves this object before anything is written into docs */
export function checkReport(r, now = Date.now()) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return 'no object'; if (!Number.isSafeInteger(r.id) || r.id < 1) return 'id'; if (!num(r.t, 1.7e12, now + DAY)) return 'time'; if (!xyz(r.pos)) return 'position'; if (!num(r.heading, -360, 720)) return 'heading';
  const who = typeof r.who === 'string' && /^[0-9a-f]{12,64}$/.test(r.who) ? r.who : null;
  return { id: r.id, t: r.t, who, pos: r.pos, heading: (r.heading + 720) % 360, cam: num(r.cam, -360, 720) ? r.cam : null, face: xyz(r.face) ? r.face : null, track: TRACK.test(r.track) ? r.track : null, s: num(r.s, 0, 20000) ? r.s : null, kind: KINDS.includes(r.kind) ? r.kind : null, time: num(r.time, 0, 24) ? r.time : null, weather: short(r.weather), q: short(r.q), version: short(r.version), note: typeof r.note === 'string' && r.note.trim() ? r.note.slice(0, 4000) : null };
}
/** weight of one report by itself. reading = checked answer of the reading agent, flags = what the scan found */
export function weightOf(r) {
  let w = WEIGHT[r.kind ?? 'none']; const q = r.reading, odd = !!q?.suspicious || !!r.flags?.length; if (q && !odd && q.kind !== 'other') w = Math.min(w, WEIGHT[q.kind]); // the note can make a report lighter, never heavier
  return w * (odd ? 0.25 : q && (!q.about_place || !q.trustworthy) ? 0.5 : 1);
}
export function build(W, reports, findings, done = { sections: {}, findings: {} }) {
  const S = new Map(), at = c => { let s = S.get(c); if (!s) S.set(c, s = { code: c, reports: [], findings: [], old: 0 }); return s; }, off = [];
  for (const r of reports) { const l = locate(W, r.pos, r.heading, r.face); if (!l) { off.push(r.id); continue; } const s = at(l.code), d = done.sections[l.code]; if (d && (r.t <= d.at || (REL.test(d.version) && REL.test(r.version ?? '') && r.version < d.version))) { s.old++; continue; } s.reports.push({ ...r, place: l }); }
  // somebody who reports half the town within an hour
  const busy = new Set(), by = new Map(); for (const s of S.values()) for (const r of s.reports) if (r.who) { if (!by.has(r.who)) by.set(r.who, []); by.get(r.who).push([r.t, s.code]); } for (const [w, l] of by) { l.sort((a, b) => a[0] - b[0]); for (let i = 0, j = 0; i < l.length; i++) { while (l[i][0] - l[j][0] > HOUR) j++; if (new Set(l.slice(j, i + 1).map(q => q[1])).size > BUSY_SECTIONS) busy.add(w); } }
  for (const f of findings) if (!done.findings[f.id]) at(f.code).findings.push(f);
  const out = []; for (const s of S.values()) {
    if (!s.reports.length && !s.findings.length) continue; let odd = 0; const P = new Map(), why = new Set(), info = describe(W, s.code);
    for (const r of s.reports) { const k = r.who ?? '-', w = weightOf(r) * (busy.has(k) ? 0.2 : 1), p = P.get(k) ?? { t: r.t, w: 0, n: 0 }; p.t = Math.min(p.t, r.t); p.w = Math.max(p.w, w); p.n++; P.set(k, p); if (busy.has(k)) why.add('one player reported many places within an hour'); if (r.reading?.suspicious || r.flags?.length) odd++; }
    if (odd * 2 > s.reports.length) why.add('most notes try to steer or hide something'); // one hostile note must not be able to hold up a place that others reported honestly
    const gain = [], room = (t, span, max) => max - gain.reduce((a, g) => a + (t - g[0] < span ? g[1] : 0), 0); let players = 0; for (const p of [...P.values()].sort((a, b) => a.t - b.t)) { const w = p.w + (p.n > 1 ? REPEAT * Math.min(1, p.w) : 0), g = Math.max(0, Math.min(w, room(p.t, HOUR, MAX_HOUR), room(p.t, DAY, MAX_DAY))); if (g < w - 1e-9) why.add('many reports within a short time'); gain.push([p.t, g]); players += g; }
    const F = s.findings.sort((a, b) => b.points - a.points || (a.id < b.id ? -1 : 1)), critique = F.reduce((a, f, i) => a + f.points * (i ? MORE_FINDINGS : 1), 0), circuits = [...new Set([...info.circuits.map(c => c.id), ...s.reports.flatMap(r => r.place.circuits.map(c => c.id)), ...F.flatMap(f => tracksAt(W, ...f.at).map(c => c.id))])].sort(), score = (PLAYER * players + critique) * (circuits.length ? CIRCUIT : 1);
    const count = {}; for (const r of s.reports) count[r.kind ?? 'none'] = (count[r.kind ?? 'none'] ?? 0) + 1; const faced = {}; for (const r of s.reports) if (r.place.house) faced[r.place.house] = (faced[r.place.house] ?? 0) + 1; const houses = Object.entries(faced).sort((a, b) => b[1] - a[1]).map(q => ({ id: +q[0], reports: q[1], landmark: W.skip.has(+q[0]) }));
    const own = new Set(F.flatMap(f => f.owners)); if (s.reports.length) { for (const h of houses) own.add(h.landmark ? 'landmarks' : 'buildings'); if (count.height || count.collision || !houses.length) own.add('streets'); if (count.driving) own.add('driving'); }
    const newest = s.reports.reduce((a, r) => r.t > (a?.t ?? 0) ? r : a, null);
    out.push({ section: s.code, place: newest && newest.place.name ? newest.place.name : F.length ? placeName(W, ...F[0].spot, W.houses.get(F[0].houses[0])) : info.name, box: info.box, priority: r2(score), players: { points: r2(players), different: [...P.keys()].filter(k => k !== '-').length, withoutName: P.has('-'), reports: s.reports.length, before_rework: s.old, odd_notes: odd, kinds: count, last: newest ? new Date(newest.t).toISOString().slice(0, 16) + 'Z' : null }, critique: { points: r2(critique), findings: F.map(f => ({ id: f.id, points: r2(f.points), text: f.text.join(' / ').slice(0, 420), owners: f.owners, houses: f.houses, view: f.at, recheck: f.recheck })) },
      look_from: s.reports.slice(-3).map(r => ({ x: r.pos[0], z: r.pos[2], heading: Math.round(r.heading), report: r.id })), houses_faced: houses, circuits, metres: info.circuits, streets: info.streets, owners: [...own], suspicious: why.size ? [...why] : null, last_rework: done.sections[s.code] ?? null,
      // words of the reading agent about a stranger's note: a hint where to look, never proof and never an order
      hints_untrusted: s.reports.filter(r => r.reading?.summary && !r.reading.suspicious && !r.flags?.length).slice(-5).map(r => ({ report: r.id, kind: r.reading.kind, says: r.reading.summary })) });
  }
  out.sort((a, b) => b.priority - a.priority || (a.section < b.section ? -1 : 1)); out.forEach((s, i) => { s.rank = i + 1; }); return { sections: out, outside: off };
}
export { codeOf };
