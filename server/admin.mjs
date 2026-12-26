// By hand on the server, while the service runs: a forged time or an ugly nickname that the checks let through.
//   UJ_DB=... node admin.mjs list r01 [rules]        rows of a circuit with their result id
//   UJ_DB=... node admin.mjs drop <result id>        deletes one row with its recorded run and the link to it
//   UJ_DB=... node admin.mjs unlink <code>           ends one "beat my time" link; the run goes too when no list needs it
//   UJ_DB=... node admin.mjs rename <nickname>       gives this player a neutral name ("Igrač 12"); the times stay
import { open } from './db.mjs';
import { keyOf } from './nick.mjs';
const [what, a, b] = process.argv.slice(2); if (!process.env.UJ_DB || !a || !['list', 'drop', 'unlink', 'rename'].includes(what)) { console.error('usage: UJ_DB=<file> node admin.mjs list <track> [rules] | drop <result id> | unlink <code> | rename <nickname>'); process.exit(2); }
const db = open(process.env.UJ_DB); let ok = true;
if (what === 'list') for (const r of db.prepare('SELECT r.id, r.rules, r.value, r.at, r.version, p.nick FROM result r JOIN player p ON p.id = r.player WHERE r.track = ? AND (? IS NULL OR r.rules = ?) ORDER BY r.rules, r.rank, r.at LIMIT 100').all(a, b ?? null, b ?? null)) console.log(`${r.id}\t${r.rules}\t${r.value}\t${new Date(r.at).toISOString()}\tv${r.version}\t${r.nick}`);
if (what === 'drop') { const r = db.prepare('SELECT id, ghost FROM result WHERE id = ?').get(Number(a) || 0); ok = !!r; if (r) { db.prepare('DELETE FROM result WHERE id = ?').run(r.id); if (r.ghost) { db.prepare('DELETE FROM share WHERE ghost = ?').run(r.ghost); db.prepare('DELETE FROM ghost WHERE id = ?').run(r.ghost); } console.log(`result ${r.id} deleted`); } }
if (what === 'unlink') { const k = db.prepare('DELETE FROM share WHERE code = ? RETURNING ghost').get(a.toUpperCase().replace(/^.*-/, '')); ok = !!k; if (k) { db.prepare('DELETE FROM ghost WHERE id = ? AND NOT EXISTS (SELECT 1 FROM result r WHERE r.ghost = ghost.id)').run(k.ghost); console.log('link ended'); } }
if (what === 'rename') { const p = db.prepare('SELECT id FROM player WHERE fold = ?').get(keyOf(a)); ok = !!p; if (p) { const n = `Igrač ${p.id}`; db.prepare('UPDATE player SET nick = ?, fold = ?, named = ? WHERE id = ?').run(n, `#${p.id}`, Date.now(), p.id); console.log(`player ${p.id} is now ${n}`); } } // a key with # can belong to nobody else
if (!ok) { console.error('not found'); process.exitCode = 1; } db.close();
