// Nevia's recorded runs of earlier versions. They were public files too, and by older rules a car could be faster: nobody may send one as their own. server/nevia_past.json keeps them, the service compares every upload with them.
//   node server/nevia_past.mjs <folder or tracks.json> ...      adds the runs of other places: a folder with r01.json ... (public/data/ghosts of an old version) or an old tracks.json
// make_tracks.mjs does it by itself with the runs it replaces, so nobody has to think of it.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), FILE = path.join(here, 'nevia_past.json');
/** {r01: [base64, ...], ...}, the oldest first */
export const readPast = (file = FILE) => { const j = JSON.parse(fs.readFileSync(file, 'utf8')); if (j.v !== 1 || !j.runs) throw new Error('nevia_past.json is not readable'); return j.runs; };
/** adds the runs of `old` {r01: base64} that differ from those of `now` and are not there yet -> how many */
export function addPast(old, now, file = FILE) {
  const runs = fs.existsSync(file) ? readPast(file) : {}; let n = 0; for (const [id, run] of Object.entries(old)) if (run && run !== now[id] && !runs[id]?.includes(run)) { (runs[id] ??= []).push(run); n++; }
  if (n || !fs.existsSync(file)) fs.writeFileSync(file, `{"v":1,"runs":{\n${Object.keys(runs).sort().map(k => `${JSON.stringify(k)}:${JSON.stringify(runs[k])}`).join(',\n')}\n}}\n`); return n;
}
export const neviaOf = file => Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')).tracks).map(([id, t]) => [id, t.nevia]));

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { pack, unpack } = await import('./ghost_pack.js'), now = neviaOf(path.join(here, 'tracks.json')); if (process.argv.length < 3) { console.error('usage: node nevia_past.mjs <folder with r01.json ... | tracks.json> ...'); process.exit(2); }
  for (const p of process.argv.slice(2)) { // another version of the page packed the same run in the same way, so equal runs have equal bytes
    let old = {}, bad = 0; if (fs.statSync(p).isDirectory()) { for (const f of fs.readdirSync(p).filter(f => /^[rd]\d\d\.json$/.test(f))) { const id = f.slice(0, 3); try { const b = pack(JSON.parse(fs.readFileSync(path.join(p, f), 'utf8')), id[0] === 'd' ? 'drift' : 'race'); if (unpack(b)?.id !== id) throw new Error('unreadable'); old[id] = Buffer.from(b).toString('base64'); } catch { bad++; } } } else old = neviaOf(p); console.log(`${p}: ${addPast(old, now)} new of ${Object.keys(old).length}${bad ? `, ${bad} unreadable` : ''}`); }
  const R = readPast(); console.log(`${Object.values(R).reduce((n, L) => n + L.length, 0)} earlier runs on ${Object.keys(R).length} circuits, at most ${Math.max(...Object.values(R).map(L => L.length))} on one, ${(fs.statSync(FILE).size / 1024).toFixed(0)} KB`);
}
