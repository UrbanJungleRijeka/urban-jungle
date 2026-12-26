// node tools/in_slot.mjs node src/world/props/vehicles/set.mjs   -> public/data/parking_set.json: every parked vehicle as quality low places it (saved type, x, z, direction, colour, plate), used at all qualities. The dev server must run.
// Only after heights, streets, parking.json or rows.js changed: the times and ghosts of the circuits belong to this set and have to be recorded again.
import fs from 'node:fs'; import { chromium } from 'playwright-core'; import { CHROME, DRAW } from '../../../../tools/browser.mjs';
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: [...DRAW, '--mute-audio'] });
try {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } }); await p.goto('http://localhost:5173/?auto=1&q=low&searchparking=1&only=environment,streets,landmarks,buildings,props,vehicle'); await p.waitForFunction(() => window.__uj?.ready, null, { timeout: 240000, polling: 300 });
  const { raw, placed, errors } = await p.evaluate(() => { const m = window.__uj.ctx.mods.props; return { raw: m.parkedRaw, placed: m.parked, errors: window.__uj.errors }; }); if (errors.length || raw.length !== placed.length) throw new Error(`not saved: ${errors.join('; ')} raw ${raw.length} placed ${placed.length}`);
  const WRONG = [[571.5, -38.5], [39.6, -279.8]]; // seen in pictures: across a retaining wall, nose in a wall
  const set = raw.map((r, i) => { const q = placed[i]; if (Math.hypot(r[1] - q[1], r[2] - q[2]) > 0.02) throw new Error(`lists differ at ${i}`); return [r[0], q[1], q[2], q[3], q[4], r[5], r[6]]; }).filter(v => !WRONG.some(w => Math.hypot(v[1] - w[0], v[2] - w[1]) < 0.3));
  fs.writeFileSync(new URL('../../../../public/data/parking_set.json', import.meta.url), JSON.stringify(set)); console.log('saved', set.length);
} finally { await b.close(); }
process.exit(0);
