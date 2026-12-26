// Daily copy of the database, made while the service runs; the newest 7 stay. With less than 5 GB free there is no new copy and the service unit shows as failed.   UJ_DB=... UJ_BACKUPS=./local/backups node backup.mjs
import fs from 'node:fs'; import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
export const COPIES = 7, ROOM = 5e9;
export function backup(file, dir, now = new Date(), room = ROOM) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); const d = fs.statfsSync(dir), free = d.bavail * d.bsize; if (free < room) throw new Error(`only ${(free / 1e9).toFixed(1)} GB free, no new copy, the old ones stay`); const name = `uj-${now.toISOString().slice(0, 10)}.db`, to = path.join(dir, name), tmp = `${to}.part`; fs.rmSync(tmp, { force: true });
  const db = new DatabaseSync(file); try { db.exec('PRAGMA busy_timeout = 10000'); db.prepare('VACUUM INTO ?').run(tmp); } finally { db.close(); } // one consistent file, whatever is written meanwhile
  const c = new DatabaseSync(tmp, { readOnly: true }); let ok; try { ok = c.prepare('PRAGMA quick_check').get().quick_check === 'ok'; } finally { c.close(); } if (!ok) { fs.rmSync(tmp, { force: true }); throw new Error('the copy is damaged, the old copies stay'); }
  fs.renameSync(tmp, to); const L = fs.readdirSync(dir).filter(f => /^uj-\d{4}-\d\d-\d\d\.db$/.test(f)).sort(); for (const f of L.slice(0, -COPIES)) fs.rmSync(path.join(dir, f)); return { name, copies: Math.min(L.length, COPIES), size: fs.statSync(to).size };
}
if (process.argv[1]?.endsWith('backup.mjs')) {
  const { UJ_DB: file, UJ_BACKUPS: dir } = process.env; if (!file || !dir || !fs.existsSync(file)) { console.error('UJ_DB (an existing database) and UJ_BACKUPS are needed'); process.exit(2); }
  process.umask(0o077); try { const r = backup(file, dir); console.log(`${r.name}, ${r.size} bytes, ${r.copies} copies`); } catch (e) { console.error('[backup]', e.message); process.exitCode = 1; }
}
