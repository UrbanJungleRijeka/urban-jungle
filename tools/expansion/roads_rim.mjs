// Evaluate the actual centre city's shaped ground, including bridge and tunnel
// levels. Invoked by roads.py with the seam crossings as a JSON list on stdin.
import fs from 'node:fs';
import { Ground } from '../../src/core/ground.js';

function bytes(name) {
  const b = fs.readFileSync('public/data/' + name);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
}
globalThis.fetch = async url => ({ ok: true, arrayBuffer: async () => bytes(String(url).split('/').pop()) });

const city = JSON.parse(fs.readFileSync('public/data/city.json', 'utf8'));
const ground = new Ground(city, new Uint16Array(bytes('heights.bin')), new Uint8Array(bytes('wet.bin')));
if (!await ground.loadSurface('surface.bin')) throw Error('Ground surface is missing');

const exits = JSON.parse(fs.readFileSync(0, 'utf8'));
const elevations = exits.map(([, x, z, y, , dx, dz]) => {
  const sample = ground.sample(x, z, y);
  // Match the incoming slope, not just the centre point. The game's
  // grade differs substantially from the survey along the old perimeter.
  const inside = ground.sample(x-5*dx, z-5*dz, y);
  const height = sample.water ? y : sample.y;
  return [height, inside.water ? 0 : (height-inside.y)/5];
});
process.stdout.write(JSON.stringify(elevations));