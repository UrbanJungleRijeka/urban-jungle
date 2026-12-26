// Reads the open findings of critics and comparisons out of the tables in docs/review and gives each a section. These files are written by our own agents.
import fs from 'node:fs'; import path from 'node:path';
import { codeOf, aheadOf, toRing, AHEAD } from './sections.mjs';
/** newest first. factor: how much a finding still counts. "recheck": the city was changed after the pictures were taken, so look before building.
 *  Older rounds (compare_a to compare_i, critic1 to critic6) are not read: their open rows were carried on into compare_j.md or were handed out. New files with these names are found by themselves */
export const SOURCES = [
  { file: /^critic([89]|\d\d)\.md$/, factor: 1, points: 2 },
  { file: /^compare_([n-z])\.md$/, factor: 1, points: 2 },
  { file: 'compare_m.md', factor: 1, points: 2, skip: /^(Props|Plants|Parked cars|All 45 stops|Next)/, check: /^(Elevation)/ }, // skipped parts only describe the real street, no fault is claimed
  { file: 'compare_l.md', factor: 1, points: 2, skip: /^(Real side done|Storeys)/ },
  { file: 'compare_k.md', factor: 0.5, points: 2, recheck: 'pictures of version 22; fronts, crowns, markings and the island were reworked in versions 24 and 25', skip: /^(Notes|Second look)/ },
  { file: 'compare_j.md', factor: 0.75, points: 2, recheck: 'pictures of versions 20 and 21, before the heights changed; rows about the heights themselves are left out, they went live with version 23', skip: /^[34]\. /, drop: /height version/ },
  { file: 'critic7.md', factor: 1, points: 2 },
  { file: 'streets_next.md', factor: 1, points: 1, bullets: true, skip: /^Beside a circuit/ },
];
const XZ = /\((-?\d{1,4}(?:\.\d+)?), ?(-?\d{1,4}(?:\.\d+)?)\)/, STOP = /^(?:t|u|[a-z])\d{2}\b|^N\d+\b/, OWN = { buildings: 'buildings', streets: 'streets', props: 'props', plants: 'flora', flora: 'flora', 'parked cars': 'cars', cars: 'cars', landmarks: 'landmarks', landscape: 'landmarks', asphalt: 'asphalt', markings: 'streets', walls: 'streets', elevation: 'streets' };
const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(s => s.trim()), bare = s => s.replace(/\*\*|`/g, '').trim();
const owners = s => [...new Set((s.toLowerCase().match(/[a-z ]+/g) ?? []).map(w => OWN[w.trim()]).filter(Boolean))];

const guess = t => { const o = []; if (/hous|hall|palace|block|office|store/i.test(t)) o.push('buildings'); if (/wall|pavement|lane|kerb|footpath|strip|way |slope/i.test(t)) o.push('streets'); if (/\btree|plant|hedge|laurel/i.test(t)) o.push('flora'); return o.length ? o : ['streets']; };

export function readFindings(W, dir) {
  const files = fs.readdirSync(dir).sort(), known = new Map(), out = new Map(), used = [];
  for (const f of ['next20.json', 'top40.json']) if (files.includes(f)) for (const v of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) if (!v.throwaway) known.set(v.name, { x: v.x, z: v.z, h: v.h });
  for (const src of SOURCES) for (const file of files.filter(f => typeof src.file === 'string' ? f === src.file : src.file.test(f))) {
    const base = file.replace('.md', ''), lines = fs.readFileSync(path.join(dir, file), 'utf8').split(/\r?\n/), local = new Map(known), rows = []; let head = '', cols = null, before = 0;
    lines.forEach((l, k) => { // first pass: every row with its heading and columns, and the position of every stop
      const h = /^#+ (.*)/.exec(l); if (h) { head = h[1]; cols = null; return; }
      if (src.bullets && /^- /.test(l)) { rows.push({ head, k, line: l.slice(2), get: () => '', all: [l.slice(2)] }); return; } if (!/^\|/.test(l)) { cols = null; return; }
      const c = cells(l); if (/^\|[\s:|-]+\|$/.test(l.trim())) return; if (!cols) { cols = c.map(s => bare(s).toLowerCase()); return; }
      const C = cols, get = (...n) => { for (const q of n) { const i = C.findIndex(s => s === q || s.startsWith(q + ',')); if (i >= 0) return c[i] ?? ''; } return ''; }, first = c.slice(0, 2).map(bare), id = first.map(s => STOP.exec(s)?.[0]).find(Boolean) ?? null, p = XZ.exec(l), v = parseFloat(get('view'));
      if (id && p && !local.has(id)) local.set(id, { x: +p[1], z: +p[2] }); if (id && local.has(id) && Number.isFinite(v)) local.get(id).h = v; if (id && /wrong|partly|right/.test(bare(get('state')).toLowerCase())) (local.get(id) ?? {}).state ??= bare(get('state')).toLowerCase(); rows.push({ head, k, line: l, get, all: c, id });
    });
    // tables that only sum up ("by rank", "ten worst") come last and are used where no other row names the stop; a stop in a "ten worst" list of a round without marks counts 2.5
    const SUM = /^(Stops|Ten worst|The ten worst)/, top = new Set(rows.filter(r => /^(Ten|The ten) worst/.test(r.head) && r.id && !local.get(r.id)?.state).map(r => r.id)), told = new Set(); rows.sort((a, b) => SUM.test(a.head) - SUM.test(b.head) || a.k - b.k);
    for (const r of rows) {
      if (src.skip?.test(r.head) || src.drop?.test(r.line)) continue; const text = r.all.join(' '), ids = r.id ? [...text.matchAll(/\b([a-z]\d{2}|N\d+)\b/g)].map(m => m[0]).filter(i => local.has(i)) : [], p = XZ.exec(text), at = p ? [{ id: r.id, x: +p[1], z: +p[2], h: local.get(r.id)?.h }] : (ids.length ? [...new Set(ids)].slice(0, 4) : []).map(id => ({ id, ...local.get(id) })); if (!at.length) continue;
      for (const s of at) {
        if (SUM.test(r.head)) { if (told.has(s.id)) continue; } else told.add(s.id);
        const state = bare(r.get('state') || '').toLowerCase() || (s.state ?? ''); if (/^(right|not judged)/.test(state)) continue;
        const sev = (/wrong/.test(state) ? 3 : /partly/.test(state) ? 1.5 : /^N\d/.test(s.id ?? '') ? 3 : top.has(s.id) ? 2.5 : src.points) * (src.check?.test(r.head) ? 0.5 : 1) * src.factor; const houses = [...text.matchAll(/(?<![\d-])-?\d{7,10}\b/g)].map(m => [+m[0], -m[0]].find(i => W.houses.has(i))).filter(Boolean);
        let { x, z } = s, house = null; for (const id of houses) { const q = toRing(W.houses.get(id).ring, s.x, s.z); if (q[0] < 150) { house = id; x = q[1] + (q[1] - s.x) / (q[0] || 1) * 0.5; z = q[2] + (q[2] - s.z) / (q[0] || 1) * 0.5; break; } } // the wall of the house in OpenStreetMap, on the side of the viewpoint
        if (!house && Number.isFinite(s.h)) [x, z] = aheadOf(x, z, s.h, AHEAD); if (x < W.meta.x0 || x >= W.meta.x1 || z < W.meta.z0 || z >= W.meta.z1) continue;
        const code = codeOf(x, z), id = `${base}:${s.id ?? `at${Math.round(s.x)}_${Math.round(s.z)}`}@${code}`, by = owners(r.get('owner')), own = by.length ? by : house && W.skip.has(house) ? ['landmarks'] : owners(r.head.replace(/ and |, /g, ' , ')).length ? owners(r.head.replace(/ and |, /g, ' , ')) : guess(text), what = bare(r.get('what is different', 'in short', 'what to change first') || [r.get('fault'), r.get('real', "house, as it really looks"), r.get('what'), r.get('remark')].filter(Boolean).join(': ') || r.line.replace(/^\([^)]*\)(?: to \([^)]*\))?[,:]? ?/, '').replace(XZ, '').replace(/^\|[^|]*\|/, '')).replace(/\s*\|\s*/g, '; ').replace(/^[;\s]+|[;\s]+$/g, '');
        let f = out.get(id); if (!f) out.set(id, f = { id, code, file, stop: s.id ?? null, points: 0, owners: [], text: [], houses: [], at: [s.x, s.z], spot: [x, z], recheck: src.recheck ?? null }); f.points = Math.max(f.points, sev); for (const o of own) if (!f.owners.includes(o)) f.owners.push(o); for (const h of house ? [house] : []) if (!f.houses.includes(h)) f.houses.push(h); if (what && !f.text.some(t => t.startsWith(what.slice(0, 40)))) f.text.push(what);
        before++;
      }
    }
    used.push({ file, rows: before, recheck: src.recheck ?? null });
  }
  return { findings: [...out.values()], used };
}
