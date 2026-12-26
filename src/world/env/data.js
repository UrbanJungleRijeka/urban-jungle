// Everything the sea and the hills need, fetched and computed off the main thread as soon as this module is imported.
import { precompute, RN } from './precompute.js';
import { RUN } from '../../core/device.js';
const BASE = new URL(import.meta.env?.BASE_URL ?? '/', globalThis.document?.baseURI ?? 'http://localhost/').href, get = f => fetch(`${BASE}data/${f}`).then(r => { if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.arrayBuffer(); });
// the level the game uses; a wrong one would only cost a recount on the main thread
const level = Math.max(0, ['low', 'medium', 'high', 'ultra'].indexOf(RUN.name));
const crunch = job => new Promise(done => {
  const here = () => done(precompute(job)); if (typeof Worker === 'undefined') return here();
  try { const w = new Worker(new URL('./precompute.worker.js', import.meta.url), { type: 'module' }); w.onmessage = e => { done(e.data); w.terminate(); }; w.onerror = e => { console.warn('[sea] worker failed, computing here', e.message); w.terminate(); here(); }; w.postMessage(job); } catch { here(); }
});
export const DATA = await Promise.all([get('relief.bin'), get('vista.bin'), get('shore.bin')]).then(async ([r, v, s]) => ({ ...await crunch({ relief: new Int16Array(r), vista: new Int16Array(v), level }), shore: new Uint8Array(s) }))
  .catch(e => { console.error('[sea data]', e); return { level: -1, waves: null, slopes: new Uint8Array(RN * RN * 4), relief: null, vista: null, shore: new Uint8Array(1371 * 805 * 2) }; });
