// Unpacks a share of public/data/streets.bin away from the main thread (see decodeParallel in pack.js).
import { decode } from './pack.js';
import { unpackField } from './field.js';
import { Steps } from './podzid.js';
onmessage = async ({ data: { soups, data, meta, h, steps, field, W, H } }) => {
  if (field) { const f = unpackField(field, W, H); postMessage(f, [f.lane.buffer, f.state.buffer]); return; }
  const nx = meta.nx, S = Steps.from(steps), G = { meta, heightAt(x, z) { let u = (x - meta.x0) / meta.cell, v = (z - meta.z0) / meta.cell; u = Math.min(nx - 1.001, Math.max(0, u)); v = Math.min(meta.nz - 1.001, Math.max(0, v)); const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * nx + i; if (S !== null && S.flag[k]) return S.height(h, k, a, b, x, z) / 200 - 10; return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + nx] * (1 - a) + h[k + nx + 1] * a) * b) / 200 - 10; } }; // as Ground.heightAt
  const out = [], move = []; await decode({ soups, data }, meta, G, (name, a) => { out.push([name, a]); move.push(a.P.buffer, a.N.buffer, a.U.buffer, a.C.buffer, a.I.buffer); }, () => {}); postMessage(out, move);
};
