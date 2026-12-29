// For vite.config.js:   import { onlineProxy } from './server/dev_proxy.mjs';   server: { ..., proxy: onlineProxy }
// The game on localhost then reaches a local service:   $env:UJ_DB = "$env:TEMP\uj-dev.db"; node server/server.mjs
// No service: the game gets the same answer as from nginx, so the console of the browser stays clean (vite writes its own line in the terminal).
export const AWAY = '{"ok":false,"why":"offline"}';
export const onlineProxy = { '/api/': { target: `http://127.0.0.1:${process.env.UJ_PORT ?? 5290}`, ws: true, configure: p => p.on('error', (e, req, res) => { if (res.writeHead && !res.headersSent) res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(AWAY); }) } };
