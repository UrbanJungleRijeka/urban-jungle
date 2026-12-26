// Stores the solid things of the other modules (walls, fences, quays, monuments) for the placer of the furniture and trees: public/data/solids.bin, read by loadSolids() in src/world/props/kit.js.
//   node tools/in_slot.mjs node tools/bake_solids.mjs            one browser, about 40 s; needs the dev server
//   node tools/in_slot.mjs node tools/bake_solids.mjs check      writes nothing; says how many solids are newer than the list
// DO NOT RUN IT WITHOUT "check" for a new wall: the list is frozen on purpose (23 December 2026, 04:26). A new list moves poles and trees in the whole city, so the ghosts and best times of all circuits
// would have to be recorded again. Limit: furniture also follows streets.bin (surface), surface.bin, heights.bin and city.json; after a change there compare dumps and run node tools/arcade_bot.mjs verify.
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import { CHROME, DRAW } from './browser.mjs';
const check = process.argv.includes('check'), base = process.env.UJ_URL ?? 'http://localhost:5173', out = new URL('../public/data/solids.bin', import.meta.url);
/** file: magic 'SLD1', number of segments, number of circles, number of walls beside houses, then float64 ax, az, bx, bz per segment and x, z, r per circle,
 *  then float32 ax, az, bx, bz per wall beside a house: the placer does not use these, they only tell old walls from newer ones (P.late) */
export const pack = (seg, cir, near = []) => { const b = Buffer.alloc(16 + (seg.length * 4 + cir.length * 3) * 8 + near.length * 16); b.writeUInt32LE(0x31444c53, 0); b.writeUInt32LE(seg.length, 4); b.writeUInt32LE(cir.length, 8); b.writeUInt32LE(near.length, 12); let p = 16; for (const v of [...seg.flat(), ...cir.flat()]) p = b.writeDoubleLE(v, p); for (const v of near.flat()) p = b.writeFloatLE(v, p); return b; };
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: [...DRAW, '--mute-audio'] }), stop = setTimeout(() => { console.log('time limit'); b.close().finally(() => process.exit(3)); }, 150000);
try {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } }); await p.goto(`${base}/?auto=1&q=low&only=environment,streets,landmarks,buildings,props,vehicle`); await p.waitForFunction(() => window.__uj?.ready, null, { timeout: 130000, polling: 300 });
  const r = await p.evaluate(() => { const { ctx, errors } = window.__uj, P = ctx.mods.props.placer, g = ctx.ground, seg = [], cir = [], near = [], wall = (x, z) => g.surfaceAt(x, z) === null && !g.isWater(x, z);
    for (const o of P.foreign) { if (o.t) { cir.push([o.x, o.z, o.r]); continue; } const x = (o.ax + o.bx) / 2, z = (o.az + o.bz) / 2; if (!(wall(x, z) || wall(x + 0.8, z) || wall(x - 0.8, z) || wall(x, z + 0.8) || wall(x, z - 0.8))) seg.push([o.ax, o.az, o.bx, o.bz]); else if (o.kind === 'wall' || o.kind === 'barrier') near.push([o.ax, o.az, o.bx, o.bz]); }
    return { seg, cir, near, errors, late: [...(P.late ?? [])].map(o => o.t ? [o.kind, o.x, o.z] : [o.kind, o.ax, o.az, o.bx, o.bz]) }; });
  console.log(`${r.seg.length} segments, ${r.cir.length} circles, ${r.near.length} walls beside houses now; newer than the list: ${r.late.length}; page errors ${r.errors.length}`); if (check) for (const l of r.late.slice(0, 40)) console.log(' ', l[0], l.slice(1).map(v => v.toFixed(1)).join(' ')); else { const f = pack(r.seg, r.cir, r.near); fs.writeFileSync(out, f); console.log(`written: ${f.length} bytes`); }
} finally { clearTimeout(stop); await b.close(); }
