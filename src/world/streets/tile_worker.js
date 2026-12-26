// Unpacks street tiles beside the game (tile_pack.js). It keeps the packed bytes of the blocks around the car, about 0.1 MB each, and nothing else.
import { Steps } from './podzid.js';
import { readBlock, unpack } from './tile_pack.js';
import { buffersOf, unpackHouses } from '../buildings/tile_pack.js';
import * as LM from '../landmarks/tile_pack.js';
let G = null, stamp = 0, row = Promise.resolve(); const blocks = new Map();
const ground = (meta, h, steps) => { const nx = meta.nx, S = Steps.from(steps); return { meta, heightAt(x, z) { let u = (x - meta.x0) / meta.cell, v = (z - meta.z0) / meta.cell; u = Math.min(nx - 1.001, Math.max(0, u)); v = Math.min(meta.nz - 1.001, Math.max(0, v)); const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * nx + i; if (S !== null && S.flag[k]) return S.height(h, k, a, b, x, z) / 200 - 10; return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + nx] * (1 - a) + h[k + nx + 1] * a) * b) / 200 - 10; } }; }; // as Ground.heightAt
async function tile({ id, block, i, j, shadow, houses, landmarks, name }) {
  const B = blocks.get(block); if (!B) throw new Error('block is gone'); if (landmarks) { const q = await LM.unpack(B, name, G); postMessage({ id, out: q }, LM.arrays(q).filter(Boolean).map(a => a.buffer)); return; } if (houses) { const d = await unpackHouses(B, i, j); postMessage({ id, out: d }, buffersOf(d)); return; } const out = await unpack(B, i, j, shadow, G.meta, G), move = []; for (const q of out) for (const k of ['P', 'N', 'U', 'C', 'I']) if (q[k]) move.push(q[k].buffer); postMessage({ id, out }, move);
}
onmessage = ({ data: m }) => { // one after another, so at most one tile lies here unpacked
  if (m.meta) { G = ground(m.meta, m.h, m.steps); stamp = m.stamp; return; } if (m.forget) { for (const b of m.forget) blocks.delete(b); return; }
  if (m.buf) { try { blocks.set(m.block, (m.landmarks ? LM.readBlock : readBlock)(m.buf, m.stamp ?? stamp)); postMessage({ id: m.id, out: true }); } catch (e) { postMessage({ id: m.id, error: e.message }); } return; }
  row = row.then(() => tile(m)).catch(e => postMessage({ id: m.id, error: e.message }));
};
