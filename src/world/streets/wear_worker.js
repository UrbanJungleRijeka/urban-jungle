// Unpacks public/data/wear.bin away from the main thread.
import { unpackWear } from './wear.js';
onmessage = async ({ data }) => { try { const u = new Uint8Array(data, 0, 2), b = u[0] === 0x1f && u[1] === 0x8b ? await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : data; // some hosts unpack .gz themselves
  const w = unpackWear(new Uint8Array(b)); postMessage(w, [w.lane.buffer, w.frame.buffer, w.bend.buffer, w.rows.buffer]); } catch (e) { postMessage({ error: e.message }); } };
