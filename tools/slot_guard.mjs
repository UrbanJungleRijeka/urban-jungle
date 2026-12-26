// Watches the browser queue's lock files. Older copies of the queue delete "their" lock once more when they exit, by then it may
// belong to the next job, and a further browser starts beside it. The guard puts such a lock back. node tools/slot_guard.mjs [dir]
import fs from 'node:fs'; import path from 'node:path';
const dir = path.resolve(process.argv[2] ?? '.shots'), alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const S = [0, 1].map(i => ({ f: path.join(dir, `lock${i}`), pid: 0, past: new Set() })); let died = 0;
setInterval(() => {
  const now = Date.now();
  for (const s of S) for (const p of s.past) if (!alive(p)) { s.past.delete(p); died = now; }
  for (const s of S) {
    let pid = 0; try { pid = +fs.readFileSync(s.f, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') continue; }
    if (pid) { if (pid !== s.pid) { if (s.pid && alive(s.pid)) s.past.add(s.pid); s.pid = pid; s.since = now; } continue; }
    if (!s.pid) continue;
    if (alive(s.pid) && (now - died < 1500 || (s.past.size && now - s.since < 8000))) { try { fs.writeFileSync(s.f, String(s.pid), { flag: 'wx' }); console.log(new Date().toLocaleTimeString('en-GB'), 'put back', path.basename(s.f), s.pid); } catch {} continue; }
    if (alive(s.pid)) s.past.add(s.pid); s.pid = 0; // freed properly
  }
}, 60);
