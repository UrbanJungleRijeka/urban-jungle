import { setPriority as _low } from 'node:os'; _low(10); // below-normal priority, one simulation at a time
// ONE COMMAND after the car of the races has changed: Nevia's ten runs, all medal limits, rule word, ghost_pack.js, tracks.json, checks, and a folder ready to hand in.
//   node tools/race_pack.mjs pkg=<folder of the new car> tree=<tree it is built on> out=<work folder> rule=real4 [world=<dump file>] [only=r01,r02] [step=build,runs,shares,limits,check,stage]
// pkg: only the changed files with their paths (src/vehicle/phys/spec.js ...), package.txt with `path=new hash=base hash` per line, and tries.json {"k":[],"far":[],"firm":[],"swing":[]} if the car wants other ranges.
// It can be started again: races that are done (out/runs, out/shares) are not driven again. Takes about 40 minutes. The tree itself is never changed.
// Limits: GOLD, SILVER = share of 40 practised keyboard drivers, BRONZE = share of 32 beginners; never above CAP x Nevia, steps at least GAP apart. bronze never gets harder than before with keepb=1.
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { createHash } from 'node:crypto'; import { pathToFileURL } from 'node:url';
const opt = Object.fromEntries(process.argv.slice(2).filter(a => a.includes('=')).map(a => [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]));
const GOLD = 0.225, SILVER = 0.7, BRONZE = 0.78, CAP = 1.8, NEAR = 1.03, GAP = 0.03, IDS = Array.from({ length: 10 }, (_, i) => 'r' + String(i + 1).padStart(2, '0'));
const KEYS = [[0.76, 0.8, 0.84, 0.88], [7, 8, 9, 10, 11]], SLOW = [[0.42, 0.47, 0.52, 0.57], [10, 12, 14, 16]];

// ---- the child: 40 practised drivers and 32 beginners on one race, keys, the same hands every time
if (opt.child) {
  globalThis.__address = '?drive=real'; const { drive } = await import(pathToFileURL(path.resolve('tools/arcade_bot.mjs'))), id = opt.child;
  const group = ([K, L]) => [0, 1].flatMap(i => K.flatMap(k => L.map(lag => { const r = drive(id, { style: 'real', k: k + i * 0.013, hands: { lag, keys: true, ...(i ? { far: 0.15, firm: 2.7 } : {}) }, max: 420 }); return r ? { ok: r.ok, t: r.t, backs: r.backs, knocks: r.knocks } : { ok: false }; })));
  fs.writeFileSync(opt.file, JSON.stringify({ keys: group(KEYS), slow: group(SLOW) })); process.exit(0);
}

for (const k of ['pkg', 'tree', 'out', 'rule']) if (!opt[k]) { console.error('missing ' + k + '='); process.exit(1); }
const pkg = path.resolve(opt.pkg), tree = path.resolve(opt.tree), out = path.resolve(opt.out), T = path.join(out, 'tree'), steps = (opt.step ?? 'build,runs,shares,limits,check,stage').split(','), ids = opt.only ? opt.only.split(',') : IDS, WORLD = 'pack';
const sha = f => createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 12).toUpperCase(), rd = f => fs.readFileSync(f, 'utf8'), wr = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }, now = () => new Date().toLocaleTimeString('hr-HR'), die = m => { console.error('STOP: ' + m); process.exit(1); };
const node = (args, quiet) => { const r = spawnSync(process.execPath, args, { cwd: T, encoding: 'utf8', maxBuffer: 1e9, env: { ...process.env, UJ_PAD: '0' } }); if (!quiet) process.stdout.write(r.stdout); if (r.status && !quiet) process.stderr.write(r.stderr); return r; };
/** exactly one place may match, otherwise the file is not what this tool knows */
const swap = (f, re, to) => { const t = rd(f), n = [...t.matchAll(new RegExp(re.source, re.flags.replace('g', '') + 'g'))].length; if (n !== 1) die(`${path.relative(T, f)}: ${n} places for ${re}`); wr(f, t.replace(re, to)); };
const walk = (d, base = d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name), base) : [path.relative(base, path.join(d, e.name))]);
/** the folders that can change, and a list of their files with hashes: what the tree was when it was copied */
const PARTS = ['src', 'server', 'public/data/ghosts', 'docs', 'tools'], files = () => PARTS.flatMap(d => walk(path.join(T, d)).map(f => path.join(d, f))).filter(p => !/node_modules/.test(p)), BUILT = path.join(out, 'built.json');
const word = +/^real(\d+)$/.exec(opt.rule)?.[1] || die('rule=real<number>');

if (steps.includes('build')) {
  if (fs.existsSync(T)) die(`${T} is there already: another out= or leave step=build out`); fs.mkdirSync(T, { recursive: true });
  for (const d of ['src', 'public', 'tools', 'server', 'docs']) fs.cpSync(path.join(tree, d), path.join(T, d), { recursive: true, filter: s => !/node_modules/.test(s) }); for (const f of ['package.json', 'index.html', 'vite.config.js']) if (fs.existsSync(path.join(tree, f))) fs.copyFileSync(path.join(tree, f), path.join(T, f));
  fs.symlinkSync(fs.realpathSync(path.join(tree, 'node_modules')), path.join(T, 'node_modules'), 'junction'); const w = path.resolve(opt.world ?? path.join(tree, '.shots/world.json')); fs.mkdirSync(path.join(T, '.shots')); for (const n of [`world_${WORLD}.json`, 'world.json']) fs.copyFileSync(w, path.join(T, '.shots', n));
  wr(BUILT, JSON.stringify(Object.fromEntries(files().map(p => [p, sha(path.join(T, p))]))));
  const L = rd(path.join(pkg, 'package.txt')).split(/\r?\n/).map(l => l.trim()).filter(l => /=/.test(l) && l[0] !== '#').map(l => l.split('=').map(q => q.trim()));
  for (const [f, neu, base] of L) { const s = path.join(pkg, f), t = path.join(T, f); if (sha(s) !== neu) die(`${f} in the package is ${sha(s)}, said ${neu}`); if (base && fs.existsSync(t) && sha(t) !== base) die(`${f} was changed by somebody else: ${sha(t)}, the package is made for ${base}`); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.copyFileSync(s, t); }
  swap(path.join(T, 'src/arcade/ghost_pack.js'), /RULESET = 'real\d+'/, `RULESET = '${opt.rule}'`); swap(path.join(T, 'src/arcade/save.js'), /DRIVEN = \d+/, `DRIVEN = ${word}`);
  wr(path.join(out, 'pkg.json'), JSON.stringify(L.map(l => l[0]))); console.log(now(), 'tree built,', L.length, 'files of the car,', opt.rule);
}
if (steps.includes('runs')) for (const id of ids) {
  const f = path.join(out, 'runs', id + '.json'); if (fs.existsSync(f)) continue; fs.mkdirSync(path.dirname(f), { recursive: true }); const tries = path.join(pkg, 'tries.json');
  const r = node(['tools/arcade_bot.mjs', 'record', id, 'fine=1', 'shares=0', `world=${WORLD}`, `out=${f}`, ...(fs.existsSync(tries) ? [`tries=${tries}`] : [])], true); if (!fs.existsSync(f)) die(`${id}: no run\n${r.stdout}\n${r.stderr}`); const q = JSON.parse(rd(f)); if (/NOT CLEAN/.test(r.stdout)) console.log(`${id} NOT CLEAN, needs a look: ${/NOT CLEAN.*/.exec(r.stdout)[0]}`); console.log(now(), id, 'Nevia', q.run.t.toFixed(2), 's', JSON.stringify(q.index.by), /\(\d+\/\d+ clean\)/.exec(r.stdout)?.[0] ?? '');
}
if (steps.includes('shares')) for (const id of ids) {
  const f = path.join(out, 'shares', id + '.json'); if (fs.existsSync(f)) continue; fs.mkdirSync(path.dirname(f), { recursive: true }); const r = node([process.argv[1], `child=${id}`, `file=${f}`, `world=${WORLD}`], true); if (!fs.existsSync(f)) die(`${id}: no shares\n${r.stderr}`); console.log(now(), id, 'drivers done');
}
if (steps.includes('limits')) {
  const data = path.join(T, 'src/game/circuits_data.js'), idx = path.join(T, 'public/data/ghosts/index.json'), J = JSON.parse(rd(idx)); let text = rd(data), over = 0; const up = x => Math.ceil(x * 10 - 1e-6) / 10, near = x => Math.round(x * 10) / 10;
  console.log('race  Nevia old > new    bronze old > new  silver old > new  gold old > new   keys gold/silver, beginners bronze');
  for (const id of ids) {
    const q = JSON.parse(rd(path.join(out, 'runs', id + '.json'))), S = JSON.parse(rd(path.join(out, 'shares', id + '.json'))), N = q.run.t, re = new RegExp(`(  ${id}: \\{ length: )([\\d.]+)(, b: )([\\d.]+)(, s: )([\\d.]+)(, g: )([\\d.]+)(, best: )([\\d.]+)`), m = re.exec(text); if (!m) die(id + ' has no line in TARGETS');
    const at = (L, share) => { const t = L.map(r => r.ok ? r.t : 999).sort((a, b) => a - b); return t[Math.max(0, Math.round(t.length * share) - 1)]; }, part = (L, x) => Math.round(L.filter(r => r.ok && r.t <= x).length / L.length * 100);
    const g = Math.max(near(at(S.keys, GOLD)), up(N * NEAR)), s = Math.max(near(at(S.keys, SILVER)), up(g + N * GAP)), most = Math.floor(N * CAP * 10) / 10, want = up(Math.max(at(S.slow, BRONZE), s + N * 0.1, opt.keepb === '1' ? +m[4] : 0)), b = Math.min(want, most); if (want > most) over++;
    text = text.replace(re, `$1$2$3${b}$5${s}$7${g}$9${Math.round(N * 100) / 100}`); J[id] = q.index; wr(path.join(T, `public/data/ghosts/${id}.json`), JSON.stringify(q.run));
    console.log(`${id}  ${m[10].padStart(6)} > ${N.toFixed(2).padStart(6)}   ${m[4].padStart(5)} > ${String(b).padEnd(5)}${want > most ? '*' : ' '}   ${m[6].padStart(5)} > ${String(s).padEnd(5)}   ${m[8].padStart(5)} > ${String(g).padEnd(5)}   ${part(S.keys, g)} % / ${part(S.keys, s)} %, ${part(S.slow, b)} %`);
  }
  wr(data, text); wr(idx, JSON.stringify(Object.fromEntries(Object.entries(J).sort((a, b) => a[0] < b[0] ? -1 : 1))) + '\n'); if (over) console.log(`* ${over} bronze limits cut at ${CAP} x Nevia`);
}
if (steps.includes('check')) {
  console.log(now(), 'verify: all 20 recorded runs'); node(['tools/arcade_bot.mjs', 'verify', `world=${WORLD}`]); const u = node(['tools/arcade_bot.mjs', 'unit', `world=${WORLD}`], true), L = u.stdout.split(/\r?\n/).filter(Boolean); console.log('unit', L.filter(l => l.startsWith('pass')).length, 'pass,', L.filter(l => !l.startsWith('pass')).join(' | ') || 'none failed', u.status ? u.stderr.slice(0, 500) : '');
  if (node(['server/make_tracks.mjs', `world=.shots/world_${WORLD}.json`]).status) die('tracks.json was not written');
}
if (steps.includes('stage')) {
  // against the tree as it was at "build": others may go on working in it meanwhile, and their files must not come back in an old version
  if (!fs.existsSync(BUILT)) die('no built.json: this work folder was built with an older race_pack.mjs'); const S = path.join(out, 'stage'), L = [], moved = [], was = JSON.parse(rd(BUILT)); fs.rmSync(S, { recursive: true, force: true });
  for (const p of files()) {
    const a = path.join(T, p), b = path.join(tree, p), neu = sha(a), base = was[p], there = fs.existsSync(b) ? sha(b) : undefined; if (neu === base) continue; if (there !== base) moved.push(`${p}: ${base ?? 'none'} at build, now ${there ?? 'none'}`);
    for (const [k, s] of [['new', a], ...(there && there === base ? [['base', b]] : [])]) { fs.mkdirSync(path.dirname(path.join(S, k, p)), { recursive: true }); fs.copyFileSync(s, path.join(S, k, p)); }
    L.push(`${p.replaceAll('/', '\\')}=${neu}=${base ?? 'new'}`);
  }
  if (moved.length) console.log(`ATTENTION, ${moved.length} of these files were changed in the tree by somebody else since "build", merge before entering:\n  ${moved.join('\n  ')}`);
  wr(path.join(S, 'files.txt'), L.join('\r\n') + '\r\n'); console.log(now(), `${L.length} files staged in ${S}\n${L.join('\n')}`);
}
