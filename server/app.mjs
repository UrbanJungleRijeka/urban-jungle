// The calls of docs/ONLINE.md over HTTP. Everything that arrives is untrusted: size, type and range are checked here before anything else sees it.
import http from 'node:http';
import { readNick } from './nick.mjs';
import { Limits } from './limits.mjs';
import { WINDOWS } from './db.mjs';
import { exact } from './same.mjs';
import { Live } from './live.mjs';

export const VERSION = '1', KINDS = ['looks', 'missing', 'height', 'collision', 'driving', 'other'], NOTE = 400;
/** largest bodies in bytes. A ghost has at most 32 kB, written as base64 a third more */
export const SIZE = { player: 1024, result: 60 * 1024, report: 6 * 1024, share: 256, ghost: 32 * 1024 };
class Refuse extends Error { constructor(code, why) { super(why); this.code = code; this.why = why; } }
const no = (code, why) => { throw new Refuse(code, why); }, isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);

// ------------------------------------------------------------------ reading
function body(req, most) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) no(415, 'bad'); if (+req.headers['content-length'] > most) no(413, 'bad'); // also keeps forms of other sites out: they cannot send this type
  return new Promise((ok, fail) => { const L = []; let n = 0; req.on('data', b => { n += b.length; if (n > most) { req.pause(); fail(new Refuse(413, 'bad')); } else L.push(b); }); req.on('error', () => fail(new Refuse(400, 'bad'))); req.on('aborted', () => fail(new Refuse(400, 'bad'))); req.on('end', () => { try { const j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(L))); isObj(j) ? ok(j) : fail(new Refuse(400, 'bad')); } catch { fail(new Refuse(400, 'bad')); } }); });
}
const RULE = /^[A-Za-z0-9]{1,16}$/, num = (v, a, b) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b ? v : no(400, 'bad'), maybe = (v, f) => v === null || v === undefined || v === '' ? null : f(v);
/** fields for our own information take only the words the game knows; anything else is left out, the rest of the report still counts. No sentence of a stranger gets in here */
const WEATHER = ['vedro', 'oblačno', 'kiša', 'bura', 'magla', 'oluja'], QUALITY = ['low', 'medium', 'high', 'ultra'], one = (v, L) => L.includes(v) ? v : null, release = v => typeof v === 'string' && v.length <= 20 && /^(dev|\d+-\d+)$/.test(v) ? v : null;
/** the city with some room round it; tools/reports/priority.mjs checks the same */
const r2 = v => Math.round(v * 100) / 100, point = v => Array.isArray(v) && v.length === 3 ? [r2(num(v[0], -5000, 5000)), r2(num(v[1], -50, 600)), r2(num(v[2], -5000, 5000))] : no(400, 'bad');

/** the facts of a result -> what Store.book takes. check = the shared reader of ghost_pack.js */
function readResult(b, T, check) {
  const t = Object.hasOwn(T.tracks, b.track) ? T.tracks[b.track] : no(400, 'bad'); if (b.rules !== t.rules) no(409, 'rules'); if (b.kind !== t.kind) no(400, 'bad'); const value = Number.isSafeInteger(b.value) ? num(b.value, 1, 1e8) : no(400, 'bad'), S = b.splits;
  if (!Array.isArray(S) || S.length !== t.gates.length * t.laps || !S.every(Number.isSafeInteger)) no(400, 'bad'); const version = release(b.version) ?? '';
  if (typeof b.ghost !== 'string' || b.ghost.length > Math.ceil(SIZE.ghost / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b.ghost)) no(400, 'bad'); const bytes = new Uint8Array(Buffer.from(b.ghost, 'base64')); if (bytes.length > SIZE.ghost) no(413, 'bad'); if (Buffer.from(bytes.subarray(20, 23)).toString('latin1') !== b.track) no(422, 'refused');
  let last = 0; for (let i = 0; i < S.length; i++) { if (S[i] - last < (t.sect?.[i] ?? 1)) no(422, 'refused'); last = S[i]; } if (last < t.floor || last > 36e5) no(422, 'refused'); if (t.kind === 'race' ? value !== last : t.cap && value > t.cap) no(422, 'refused');
  let why = 'unread'; try { why = exact(bytes, t.kind) ? check(bytes, t, value, S) : 'form'; } catch { /* a reader that stumbles has not accepted it */ } if (why !== null) no(422, 'refused'); return { track: b.track, rules: b.rules, kind: b.kind, value, splits: S, version, bytes };
}
function readReport(b, T) {
  const kind = maybe(b.kind, k => KINDS.includes(k) ? k : no(400, 'bad')), note = maybe(b.note, v => typeof v === 'string' && [...v].length <= NOTE ? v.toWellFormed().replaceAll('\0', '').trim() || null : no(400, 'bad')), track = maybe(b.track, v => typeof v === 'string' && Object.hasOwn(T.tracks, v) ? v : no(400, 'bad'));
  const deg = v => ((num(v, -1e6, 1e6) % 360) + 360) % 360; return { pos: point(b.pos), heading: deg(b.heading), cam: maybe(b.cam, deg), face: maybe(b.face, point), track, s: maybe(b.s, v => Math.max(0, num(v, -1000, 20000))), kind, time: maybe(b.time, v => num(v, 0, 24)), weather: one(b.weather, WEATHER), q: one(b.q, QUALITY), version: release(b.version), note };
}

// ------------------------------------------------------------------ the server
/** {store, tracks, check, limits, log, live: other RULES of live.mjs} -> http.Server, not listening yet; .live is the live connection, to be closed with it */
export function createApp({ store, tracks: T, check, limits = new Limits(), log = console.error, live: rules = {} }) {
  const live = new Live({ store, limits, rules, now: () => Date.now(), log });
  const age = at => Math.max(0, Math.round((store.now() - at) / 1000)), row = (r, place, me) => ({ place, nick: r.nick, value: r.value, age: age(r.at), ghost: r.ghost ?? null, me });
  // a right key is never held up by the failures of others behind the same address
  const who = (req, v) => store.auth(req.headers.authorization) ?? (limits.take('denied', v) ? no(401, 'key') : no(429, 'busy')), once = (name, v, p) => { if (!limits.take(name, v, p)) no(429, 'busy'); };
  /** a player can be deleted while the body of another call is still arriving */
  const still = p => { if (!store.sql.player.get(p.id)) no(401, 'key'); };
  const calls = {
    'GET health': () => ({ version: VERSION, rules: [...new Set(Object.values(T.tracks).map(t => t.rules))].join(',') }),
    // who drives now: asked by the main menu and by the home page of the site
    'GET live': () => live.view(),
    // counted after the body was read: another site cannot send JSON, so it cannot use up the limits of its visitors
    'POST player': async (req, v) => { const b = await body(req, SIZE.player); once('name', v); const n = readNick(b.nick); if (n.why) no(400, n.why); if (store.sql.fold.get(n.key)) no(409, 'taken'); once('player', v); const p = store.newPlayer(n); if (p.why) no(p.why === 'taken' ? 409 : 507, p.why); return { id: p.id, key: p.key, nick: n.nick }; },
    'PATCH player': async (req, v) => { const p = who(req, v), b = await body(req, SIZE.player); still(p); once('name', v, p.id); const n = readNick(b.nick); if (n.why) no(400, n.why); if (n.nick === p.nick) return { id: p.id, nick: n.nick }; const o = store.sql.fold.get(n.key); if (o && o.id !== p.id) no(409, 'taken'); once('rename', v, p.id); if (!store.rename(p.id, n)) no(409, 'taken'); return { id: p.id, nick: n.nick }; },
    'DELETE player': (req, v) => { store.remove(who(req, v).id); return {}; },
    'POST result': async (req, v) => { const p = who(req, v), b = await body(req, SIZE.result); still(p); once('result', v, p.id); const r = await store.take(p.id, readResult(b, T, check)); if (r.why) no({ full: 507, busy: 429, key: 401 }[r.why] ?? 422, r.why); return r; },
    'POST share': async (req, v) => { const p = who(req, v), b = await body(req, SIZE.share); still(p); if (!Number.isSafeInteger(b.ghost) || b.ghost < 1) no(400, 'bad'); once('share', v, p.id); const r = store.share(p.id, b.ghost, id => T.tracks[id]?.rules); if (r.why) no({ gone: 404, rules: 409, full: 507 }[r.why], r.why); return r; },
    // whoever tries out codes is stopped before the next one is looked up; a right code alone never counts
    'GET share': (req, v, q) => { if (limits.spent('guess', v)) no(429, 'busy'); const r = store.link((q.get('c') ?? '').toUpperCase()); if (!r) { limits.take('guess', v); no(404, 'gone'); } return { track: r.track, rules: r.rules, kind: T.tracks[r.track]?.kind ?? null, value: r.value, nick: r.nick, age: age(r.at), ghost: r.ghost, me: store.auth(req.headers.authorization)?.id === r.player }; },
    'POST report': async (req, v) => { const r = readReport(await body(req, SIZE.report), T), p = req.headers.authorization ? store.auth(req.headers.authorization) : null; once('report', v, p?.id ?? null); store.report(p?.id ?? null, r); return {}; }, // a wrong key does not stop a report, it only counts as one without a name
    'GET board': (req, v, q) => {
      const track = q.get('track') ?? '', rules = q.get('rules') ?? '', win = q.get('win') ?? 'all'; if (!Object.hasOwn(T.tracks, track) || !RULE.test(rules) || !Object.hasOwn(WINDOWS, win)) no(400, 'bad'); const p = store.auth(req.headers.authorization), rows = store.top(track, rules, win).map((r, i) => row(r, i + 1, r.player === p?.id)), m = p && !rows.some(r => r.me) ? store.mine(p.id, track, rules, win) : null;
      const me = rows.find(r => r.me) ?? (m ? row({ ...m, nick: p.nick }, m.place, true) : null), a = me && store.ahead(p.id, track, rules, win); return { track, rules, win, rows, me, ahead: a && row(a, a.place, false) };
    },
    'GET boards': (req, v, q) => { const rules = q.get('rules'); /* without it every circuit answers for its own rules of today; an old page names its rules and gets its old lists */ if (rules !== null && !RULE.test(rules)) no(400, 'bad'); const out = {}; for (const w of Object.keys(WINDOWS)) { out[w] = {}; for (const [id, t] of Object.entries(T.tracks)) { const r = store.top(id, rules ?? t.rules, w)[0]; if (r) out[w][id] = { nick: r.nick, value: r.value, age: age(r.at), ghost: r.ghost ?? null }; } } return out; },
  };
  const HEAD = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  const answer = (res, code, j, more) => { if (res.headersSent || res.destroyed) return; const b = Buffer.from(JSON.stringify(j)); res.writeHead(code, { ...HEAD, 'content-length': b.length, ...more }); res.end(b); };
  const app = http.createServer({ headersTimeout: 5000, requestTimeout: 10000, keepAliveTimeout: 5000, connectionsCheckingInterval: 1000, maxHeaderSize: 8192 }, async (req, res) => {
    try {
      if (req.headers['sec-fetch-site'] === 'cross-site') no(403, 'bad'); // a page of another site makes its visitors call us; not counted against them
      const v = limits.visitor(req.headers['x-real-ip']); once('any', v); let u; try { u = new URL(req.url, 'http://x'); } catch { no(400, 'bad'); } const path = u.pathname.replace(/^\/(urban-jungle\/)?(api\/)?/, ''), g = /^ghost\/(\d{1,12})$/.exec(path); // only the proxy reaches this port, so its header can be trusted
      if (g && req.method === 'GET') { const b = store.ghost(+g[1]); if (!b) no(404, 'gone'); res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': b.length, 'cache-control': 'public, max-age=31536000, s-maxage=604800, immutable' /* a browser may keep it for a year, a CDN for 7 days: the run of a deleted player has to go from there too */, 'x-content-type-options': 'nosniff' }); res.end(b); return; }
      const f = calls[`${req.method} ${path}`]; if (!f) no(g || ['health', 'live', 'player', 'result', 'report', 'board', 'boards', 'share'].includes(path) ? 405 : 404, 'bad'); answer(res, 200, { ok: true, ...await f(req, v, u.searchParams) });
    } catch (e) {
      if (!(e instanceof Refuse)) log('[api]', req.method, e?.code ?? e?.name ?? 'error', String(e?.stack ?? '').split('\n')[1]?.trim() ?? ''); // where, not what: the message could hold typed text
      answer(res, e instanceof Refuse ? e.code : 500, { ok: false, why: e instanceof Refuse ? e.why : 'bad' }, req.complete ? null : { connection: 'close' }); if (!req.complete) { req.removeAllListeners('data'); req.resume(); setTimeout(() => req.destroy(), 500).unref(); } // the rest of a refused body is thrown away for a moment, so that the answer still arrives, then the line is cut
    }
  });
  app.live = live; app.on('upgrade', (req, sock) => live.open(req, sock)); app.maxConnections = 1024; app.maxRequestsPerSocket = 1000; app.setTimeout(15000); app.on('clientError', (e, s) => { if (s.writable) s.end('HTTP/1.1 400 Bad Request\r\nconnection: close\r\ncache-control: no-store\r\ncontent-length: 0\r\n\r\n'); else s.destroy(); }); return app;
}
