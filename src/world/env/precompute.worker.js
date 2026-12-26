import { precompute } from './precompute.js';
onmessage = e => { const r = precompute(e.data); postMessage(r, [r.waves.buffer, r.slopes.buffer, r.rings.pos.buffer, r.rings.idx.buffer, r.relief.buffer, r.vista.buffer]); };
