import { setPriority as _low } from 'node:os'; _low(10); // below-normal priority (children inherit it): the user's own programs go first
// Distance to the shore and enclosure of the water for src/world/env/water.js. node tools/bake_shore.mjs -> public/data/shore.bin (run again after bake_city.py)
import fs from 'node:fs'; import zlib from 'node:zlib'; import { shoreData } from '../src/world/env/precompute.js'; import { Ground } from '../src/core/ground.js';
const rd = f => { const b = fs.readFileSync(`public/data/${f}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, city = JSON.parse(fs.readFileSync('public/data/city.json', 'utf8')), g = new Ground(city, new Uint16Array(rd('heights.bin')), new Uint8Array(rd('wet.bin')));
const D = shoreData(city, (x, z) => g.isWater(x, z)); fs.writeFileSync('public/data/shore.bin', D); console.log('shore.bin', D.length, 'gz', zlib.gzipSync(D).length);
