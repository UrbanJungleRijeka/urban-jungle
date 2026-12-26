// Same fair browser queue as tools/shot.mjs: a ticket per waiting run, two slots. Returns release().
import fs from 'node:fs'; import path from 'node:path';
export async function slot() {
  const dir = path.resolve('.shots'), ticket = path.join(dir, `q_${Date.now()}_${process.pid}`), alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } }; fs.writeFileSync(ticket, ''); process.on('exit', () => { try { fs.unlinkSync(ticket); } catch {} }); let lock;
  while (!lock) { const first = fs.readdirSync(dir).filter(f => f.startsWith('q_')).sort().find(f => alive(+f.split('_')[2])); if (first === path.basename(ticket)) for (let i = 0; i < 2 && !lock; i++) { const f = path.join(dir, `lock${i}`); try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); lock = f; } catch {} } if (!lock) await new Promise(r => setTimeout(r, first === path.basename(ticket) ? 120 : 500)); }
  fs.rmSync(ticket, { force: true }); const beat = setInterval(() => { try { fs.utimesSync(lock, new Date(), new Date()); } catch {} }, 20000); return () => { clearInterval(beat); try { if (+fs.readFileSync(lock, 'utf8') === process.pid) fs.unlinkSync(lock); } catch {} };
}
