// Urban Jungle: Rijeka, online service. Start: UJ_DB=/path/uj.db UJ_PORT=5290 node server.mjs   (docs/ONLINE.md)
// Listens on 127.0.0.1 only; nginx stands in front. No npm packages.
import fs from 'node:fs';
import { Store } from './db.mjs';
import { Limits } from './limits.mjs';
import { createApp } from './app.mjs';
import { check, unpack, rulesOf, RULESET } from './ghost_pack.js';
import { readPast } from './nevia_past.mjs';

const port = Number(process.env.UJ_PORT ?? 5290), file = process.env.UJ_DB; if (!file || !Number.isInteger(port) || port < 1 || port > 65535) { console.error('UJ_DB (path of the database) and UJ_PORT are needed'); process.exit(2); }
const tracks = JSON.parse(fs.readFileSync(new URL('./tracks.json', import.meta.url), 'utf8')); if (tracks.rules !== RULESET || !Object.keys(tracks.tracks ?? {}).length || Object.entries(tracks.tracks).some(([id, t]) => t.rules !== rulesOf(id) || !unpack(new Uint8Array(Buffer.from(t.nevia ?? '', 'base64'))))) { console.error('tracks.json and ghost_pack.js do not belong together: run make_tracks.mjs'); process.exit(2); }
let past; try { past = readPast(); } catch (e) { console.error(`nevia_past.json is missing or broken: ${e.message}`); process.exit(2); }
process.umask(0o077); const store = new Store(file, { tracks: tracks.tracks, past }), limits = new Limits(), app = createApp({ store, tracks, check, limits });
// small pieces with pauses, so that players are served in between
const piece = () => { try { if (!store.tidy()) setTimeout(piece, 40).unref(); } catch (e) { console.error('[tidy]', e?.code ?? e?.name); } }, tidy = setInterval(() => { limits.sweep(); if (!store.work) piece(); }, 15 * 60e3); tidy.unref(); setTimeout(piece, 1000).unref();
app.on('error', e => { console.error('[server]', e.code ?? e.name); process.exit(1); }); app.listen(port, '127.0.0.1', () => console.log(`listening on 127.0.0.1:${port}, rules ${[...new Set(Object.values(tracks.tracks).map(t => t.rules))].join(', ')}, ${Object.keys(tracks.tracks).length} circuits`));
let ending = false; const end = () => { if (ending) return; ending = true; clearInterval(tidy); app.live.close(); app.close(() => { store.close(); process.exit(0); }); app.closeIdleConnections(); setTimeout(() => { app.closeAllConnections(); }, 3000).unref(); }; process.on('SIGTERM', end); process.on('SIGINT', end);
