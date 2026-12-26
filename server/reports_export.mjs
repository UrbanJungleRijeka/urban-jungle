// Prints new reports as one JSON object, format "uj-reports/1" (docs/ONLINE.md). Reads only.   UJ_DB=./local/game.db node reports_export.mjs --after 57
// The notes in it are texts from strangers: data for the reading step, never instructions.
import { open, pseudonym } from './db.mjs';
export function exportReports(db, after = 0, most = 5000, now = Date.now()) {
  const word = pseudonym(db), at3 = (x, y, z) => x === null ? null : [x, y, z], L = db.prepare('SELECT * FROM report WHERE id > ? ORDER BY id LIMIT ?').all(after, most);
  return { format: 'uj-reports/1', exported: now, next: L.at(-1)?.id ?? after, reports: L.map(r => ({ id: r.id, t: r.at, who: r.player === null ? null : word(r.player), known: r.player !== null, pos: [r.x, r.y, r.z], heading: r.heading, cam: r.cam, face: at3(r.fx, r.fy, r.fz), track: r.track, s: r.s, kind: r.kind, time: r.time, weather: r.weather, q: r.q, version: r.version, note: r.note })) };
}
if (process.argv[1]?.endsWith('reports_export.mjs')) {
  const i = process.argv.indexOf('--after'), after = i < 0 ? 0 : Number(process.argv[i + 1]); if (!process.env.UJ_DB || !Number.isSafeInteger(after) || after < 0) { console.error('usage: UJ_DB=<file> node reports_export.mjs --after <id>'); process.exit(2); }
  const db = open(process.env.UJ_DB, { readOnly: true }); process.stdout.write(JSON.stringify(exportReports(db, after)) + '\n'); db.close();
}
