import { setPriority as _low } from 'node:os'; _low(10); // below-normal priority (children inherit it): the user's own programs go first
import { CHROME, DRAW } from './browser.mjs'; import { queueDir, enough } from './slot.mjs';
// Triangle and call numbers count only with &run=1 in the query: without it a test page redraws all shadow boxes at once, up to 1 M triangles more than a player ever gets in a frame.
// Screenshots + numbers from the real game, software-rendered. At most 3 browsers at once across all agents.
// node tools/shot.mjs out-name "<query>" ['<js run in page before the shot; may use uj = window.__uj>'] [WxH]
// e.g. node tools/shot.mjs riva "x=-60&z=190&h=300&cam=chase&time=17" "uj.run(2,{throttle:1})"
// Several shots in one browser (fast): pass a JSON file: node tools/shot.mjs --batch shots.json   [{name,query?,js?}]; entries without query reuse the loaded page.
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const dir = path.resolve('.shots'), queue = queueDir(); for (const d of [dir, queue]) fs.mkdirSync(d, { recursive: true }); // pictures here, the queue in the project's own folder
const a = process.argv.slice(2), list = a[0] === '--batch' ? JSON.parse(fs.readFileSync(a[1], 'utf8')) : [{ name: a[0], query: a[1] ?? '', js: a[2] }];
const [W, H] = (a.find(s => /^\d+x\d+$/.test(s)) ?? '960x540').split('x').map(Number);
// fair queue: a ticket per waiting run, oldest first (SHOT_FIRST=1 goes to the front, only when the lead says so)
const drop = f => { try { fs.rmSync(f, { force: true }); } catch {} return false; }, beats = f => { try { return fs.readFileSync(f, 'utf8') !== 'b' || Date.now() - fs.statSync(f).mtimeMs < 60000; } catch { return true; } }; let lock; const until = Date.now() + 7200000, ticket = path.join(queue, `q_${process.env.SHOT_FIRST ? '0' + String(Date.now()).slice(1) : Date.now()}_${process.pid}`); fs.writeFileSync(ticket, 'b'); process.on('exit', () => { try { fs.unlinkSync(ticket); } catch {} });
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
while (!lock) {
  try { fs.utimesSync(ticket, new Date(), new Date()); } catch { fs.writeFileSync(ticket, 'b'); } const first = fs.readdirSync(queue).filter(f => /^q_\d+_\d+$/.test(f)).sort().find(f => (alive(+f.split('_')[2]) && beats(path.join(queue, f))) || drop(path.join(queue, f)));
  if (first === path.basename(ticket)) for (let i = 0, age = n => Date.now() - (fs.statSync(path.join(queue, n), { throwIfNoEntry: false })?.mtimeMs ?? 0), room = (age('lock0') > 180000 && age('lock1') > 180000) || (os.freemem() > 13e9 && age('last_start') >= 100000); i < (room && enough(JSON.stringify(list)) ? 2 : 0) && !lock; i++) { const f = path.join(queue, `lock${i}`); try { if (Date.now() - fs.statSync(f).mtimeMs > 180000) fs.unlinkSync(f); } catch {} try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); lock = f; fs.writeFileSync(path.join(queue, 'last_start'), ''); } catch {} }
  if (!lock) { if (Date.now() > until) { console.log('no free browser slot'); process.exit(2); } await new Promise(r => setTimeout(r, first === path.basename(ticket) ? 120 : 500)); }
}
fs.rmSync(ticket, { force: true });
// hard limit so a hung page can never hold a slot or the CPU; the lock is refreshed while we are alive
const beat = setInterval(() => { try { fs.utimesSync(lock, new Date(), new Date()); } catch {} }, 20000); let b;
const die = why => { console.log(why); try { if (+fs.readFileSync(lock, 'utf8') === process.pid) fs.unlinkSync(lock); } catch {} const k = b?.close().catch(() => {}); Promise.race([k, new Promise(r => setTimeout(r, 4000))]).then(() => process.exit(3)); };
const limit = setTimeout(() => die('time limit reached, browser closed'), +(process.env.SHOT_LIMIT ?? 170) * 1000);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => die(sig));
b = await chromium.launch({ executablePath: CHROME, headless: true, args: [...DRAW, '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
try {
  const p = await b.newPage({ viewport: { width: W, height: H } }); const log = []; p.setDefaultNavigationTimeout(90000);
  p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|GL Driver/i.test(m.text())) log.push(m.text().slice(0, 400)); });
  for (const s of list) {
    const t = Date.now();
    if (s.query !== undefined) { await p.goto(`http://localhost:5173/?auto=1&${/(^|&)q=/.test(s.query) ? '' : 'q=low&'}${s.query}`); await p.waitForFunction(() => window.__uj?.ready, null, { timeout: 110000, polling: 200 }); }
    let r; if (s.js) r = await p.evaluate(async c => { const uj = window.__uj; const v = await (/\b(return|await)\b/.test(c) ? new Function('uj', `return (async()=>{ ${c} })()`) : new Function('uj', 'c', 'return eval(c)'))(uj, c); try { return JSON.parse(JSON.stringify(v ?? null)); } catch { return String(v); } }, s.js);
    if (s.name && s.name !== '-') { const url = await p.evaluate(async () => { window.__uj.frame(1 / 60); return document.getElementById('view').toDataURL('image/png').length; }).catch(() => 0); void url; await p.screenshot({ path: path.join(dir, `${s.name}.png`) }); }
    const st = await p.evaluate(() => window.__uj.stats());
    console.log(JSON.stringify({ shot: s.name, sec: ((Date.now() - t) / 1000).toFixed(1), result: r && JSON.stringify(r).length > 3000 ? JSON.stringify(r).slice(0, 3000) : r, ...st, log: [...new Set(log)].slice(0, 8) })); log.length = 0;
  }
} finally { clearTimeout(limit); clearInterval(beat); await b.close(); try { if (+fs.readFileSync(lock, 'utf8') === process.pid) fs.unlinkSync(lock); } catch {} }
