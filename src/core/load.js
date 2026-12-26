import { packed, unpack } from './packed.js';
import { RUN } from './device.js';
import { loadProfile } from '../world/streets/profile.js';
export const BASE = import.meta.env?.BASE_URL ?? '/';
/** fingerprint of city.json as downloaded (line endings ignored): modules may adjust the city afterwards, prebaked pictures compare against this */
export function stampOf(text) { let h = 2166136261; for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); if (c !== 13) h = Math.imul(h ^ c, 16777619); } return h >>> 0; }
/** The ground as core/ground.js leaves it, made beforehand by tools/bake_ground.mjs: city with its changes, heights and the steps at walls, the same to the last bit. Shaping it here takes about 300 MB for some seconds, more than a phone has to spare, and a computer 1.2 s. Null: the caller shapes it itself */
async function made(get) {
  try {
    const [m, h, w] = await Promise.all([get('data/ground_made.json', 'json'), unpack(`${BASE}data/ground_made.bin`), get('data/wet.bin', 'arrayBuffer')]); if (!h || m.v !== 1 || h.byteLength !== m.city.meta.nx * m.city.meta.nz * 2) throw new Error('not whole');
    const { city, steps } = m; city.stamp = m.stamp; Object.defineProperty(city, 'made', { value: steps }); return { city, heights: new Uint16Array(h), wet: new Uint8Array(w), text: null };
  } catch (e) { console.warn('[ground] shaping it here:', e.message); return null; }
}
/** Everybody gets the ready ground, except: the dev server on a computer (so that a change of city.json shows without a bake; ?made=1 takes the ready one there too), ?made=0, and ?thread=1, whose worker needs the text of the map */
function ready() { const q = new URLSearchParams(globalThis.location?.search ?? ''), m = q.get('made'); return m !== '0' && (RUN.lite || q.get('thread') !== '1' && (m === '1' || !import.meta.env?.DEV)); }
export async function loadCity(onProgress = () => {}) {
  const get = async (u, t) => { const r = await fetch(BASE + u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r[t](); };
  if (ready()) { const m = await made(get); if (m) { onProgress(1); return m; } }
  const [text, h, w] = await Promise.all([get('data/city.json', 'text'), packed(`${BASE}data/heights_p.bin`).then(b => b ?? get('data/heights.bin', 'arrayBuffer')), get('data/wet.bin', 'arrayBuffer'), loadProfile(`${BASE}data/profile_baked.json`)]);
  const city = JSON.parse(text); city.stamp = stampOf(text); onProgress(1); return { city, heights: new Uint16Array(h), wet: new Uint8Array(w), text };
}
