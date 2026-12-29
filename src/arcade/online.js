// The client of the online service (docs/ONLINE.md): nickname, best times, top ghosts, reports. No DOM, no texts, no three.js; the same file runs in node for the tests.
// Nothing here throws and nothing waits longer than TIMEOUT: every call answers with {ok: true, ...} or {ok: false, why}. The game goes on without the server.
//   why: 'offline' no server | 'nick' no nickname yet | 'taken' 'short' 'long' 'letters' 'insult' 'staff' the nickname was refused | 'key' this browser's player is not known any more
//        'busy' too many calls, try later | 'rules' the game is older than the lists: load the page again | 'refused' the result was not believed | 'full' | 'bad' anything else
// Names that come back from the server were typed by strangers: show them with textContent only.
import { Emitter } from '../core/events.js';
import { rulesOf } from './ghost_pack.js';

const ME = 'uj3.online', QUEUE = 'uj3.online.queue', TIMEOUT = 4000, KEEP = 20, REST = 30000, FRESH = 20000;
export const WINS = ['day', 'week', 'all'], NICK = { min: 3, max: 16 }, NOTE = 400;
export const KINDS = ['looks', 'missing', 'height', 'collision', 'driving', 'other']; // of a report: looks wrong, missing, wrong height, collision, driving, other
/** online: null = not asked yet, true, false. Read it, or listen: on('online', {online}) */
export const state = { online: null };
const ev = new Emitter(), cfg = { base: 'api/', version: '', fetch: (...a) => globalThis.fetch(...a), now: () => Date.now() };
/** events: 'online' {online}, 'nick' {nick, was}, 'sent' {track, rules, value, places, ghost: number of the recording for a link} (also for results that waited, so compare track and value before the ghost is used). Returns the function that ends it */
export const on = (name, f) => ev.on(name, f);
/** once at the start of the game: {version: import.meta.env.VITE_RELEASE ?? 'dev'}. The rest is for tests */
export function setup(o) { Object.assign(cfg, o); }

// ------------------------------------------------------------------ storage: may be blocked or full, then the game simply forgets
const read = k => { try { return JSON.parse(globalThis.localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { if (v === null) globalThis.localStorage.removeItem(k); else globalThis.localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const me = () => { const m = read(ME); return m && typeof m === 'object' && m.id && typeof m.key === 'string' ? m : null; };
const waiting = () => { const q = read(QUEUE); return Array.isArray(q) ? q.filter(e => e && typeof e === 'object' && e.track) : []; };

// ------------------------------------------------------------------ one call
let quietUntil = 0;
/** the player asks for it (a button "try again"): the next reading call goes to the server, also within REST ms after a failure */
export function again() { quietUntil = 0; }
function mark(online) { if (state.online === online) return; state.online = online; ev.emit('online', { online }); }
/** patient = false: a reading call that is skipped for REST ms after a failure, so that a missing server is asked once and not at every menu. bytes: the answer is binary */
async function call(path, { method = 'GET', body, auth = false, patient = false, bytes = false } = {}) {
  if (!patient && cfg.now() < quietUntil) return { ok: false, why: 'offline' };
  const who = auth ? me() : null, headers = {}; if (body) headers['content-type'] = 'application/json'; if (who) headers.authorization = `Bearer ${who.id}.${who.key}`;
  try {
    const r = await cfg.fetch(cfg.base + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(TIMEOUT), credentials: 'omit' });
    if (bytes && r.ok && /octet-stream/.test(r.headers.get('content-type') ?? '')) { const b = new Uint8Array(await r.arrayBuffer()); mark(true); return { ok: true, bytes: b }; }
    const j = await r.json(); if (!j || typeof j !== 'object' || typeof j.ok !== 'boolean' || j.why === 'offline') throw new Error('not our server'); // a page of the web server in its place
    quietUntil = 0; mark(true); if (r.status === 401 && who) forget(who); return j.ok ? j : { ...j, why: j.why ?? 'bad' };
  } catch { quietUntil = cfg.now() + REST; mark(false); return { ok: false, why: 'offline' }; }
}
/** the server does not know this player any more: the nickname has to be chosen again */
function forget(who) { const m = me(); if (!m || m.key !== who.key) return; write(ME, null); ev.emit('nick', { nick: null, was: m.nick }); }

/** who drives now -> {ok, players, city}: city = those in free roam, where the players meet (live.js) */
export const live = () => call('live');

// ------------------------------------------------------------------ nickname
/** the nickname of this browser, or null */
export const nick = () => me()?.nick ?? null;
/** quick check while typing, null = fine so far. Insults, staff names and names that are taken are known to the server only */
export function badNick(s) { s = String(s ?? '').normalize('NFC').trim().replace(/ +/g, ' '); const n = [...s].length; return n < NICK.min ? 'short' : n > NICK.max ? 'long' : !/^[A-Za-zÀ-ÖØ-öø-žȘ-țẞ0-9 ._-]+$/.test(s) || !/\p{L}/u.test(s) ? 'letters' : null; }
/** creates the player, or renames the one of this browser -> {ok, nick}. Results that waited for a nickname are sent afterwards */
export async function setNick(name) {
  const why = badNick(name); if (why) return { ok: false, why }; const m = me(), was = m?.nick ?? null, r = await call('player', { method: m ? 'PATCH' : 'POST', body: { nick: String(name) }, auth: !!m, patient: true });
  if (!r.ok) return r.why === 'key' && m && !me() ? setNick(name) : r; // unknown here: forget() has cleared it, so the second call creates a new player
  write(ME, m ? { ...m, nick: r.nick } : { id: r.id, key: r.key, nick: r.nick }); stale(); ev.emit('nick', { nick: r.nick, was }); flush(); return { ok: true, nick: r.nick };
}
/** deletes this player on the server: nickname, times with their recorded runs, reports sent under the nickname; then the nickname and the waiting results in this browser -> {ok} or {ok: false, why: 'offline' | 'busy' | 'bad'}. Cannot be undone. After 'offline' nobody knows whether it was done: call it again, a player who is gone already counts as done */
export async function removeMe() {
  const m = me(); if (m) { const r = await call('player', { method: 'DELETE', auth: true, patient: true }); if (!r.ok && r.why !== 'key') return { ok: false, why: ['offline', 'busy'].includes(r.why) ? r.why : 'bad' }; } write(QUEUE, null); stale(); if (m) forget(m); return { ok: true };
}

// ------------------------------------------------------------------ results
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 4096) s += String.fromCharCode(...u.subarray(i, i + 4096)); return btoa(s); };
const better = (a, b) => a.kind === 'race' ? a.value < b.value : a.value > b.value, same = (a, b) => a.track === b.track && a.rules === b.rules;
/** one waiting result per circuit, the best one: 20 circuits, 20 entries. Storage full: the oldest goes first, or with soft = true nothing goes and the answer is false */
function keep(e, soft = false) { const q = waiting(), o = q.find(x => same(x, e)); if (o && !better(e, o)) return true; const L = [...q.filter(x => x !== o), e].slice(-KEEP); while (L.length) { if (write(QUEUE, L)) return true; if (soft) return false; L.shift(); } return false; }
const drop = e => { const q = waiting(), L = q.filter(x => !(same(x, e) && x.value === e.value)); if (L.length !== q.length) write(QUEUE, L.length ? L : null); };
async function send(body) { const r = await call('result', { method: 'POST', body, auth: true, patient: true }); if (r.ok) { stale(); ev.emit('sent', { track: body.track, rules: body.rules, value: body.value, places: r.places, ghost: r.ghost ?? null }); } return r; }
/** a finished run {track, kind: 'race' | 'drift', value: whole milliseconds or points, splits: [ms], ghost: Uint8Array of ghost_pack.pack()} ->
 *  {ok, places: {day, week, all}, best}: the place in each list, null where the player already had a better one; best = the player's best of all time. Otherwise {ok: false, why, queued}: queued = it is kept and sent later */
export async function submit({ track, kind, value, splits, ghost, version = cfg.version, rules = rulesOf(track) }) {
  let e; try { e = { track, rules, kind, value, splits: [...splits], ghost: b64(ghost), version: String(version) }; } catch { return { ok: false, why: 'bad', queued: false }; } if (!nick()) return { ok: false, why: 'nick', queued: keep(e) };
  /* on the waiting list first: a page that is left, or that the phone stops, while the call is under way would lose the run. If it had arrived all the same, the next start sends it again and the server gives the same row */
  const o = waiting().find(q => same(q, e)), kept = keep(e, true), r = await send(e); if (['offline', 'busy', 'key'].includes(r.why)) return { ...r, queued: kept || keep(e) };
  drop(e); if (r.ok) { flush(); return r; } if (o) keep(o); /* e was refused: what had waited before it waits again */ return { ...r, queued: false };
}
let sending = null;
/** sends what waited, one after the other. An entry the server has answered is gone, whatever the answer; no answer or 'busy': it stays, with the rest, for the next time. Runs by itself after a nickname and after a result; call it once after the start of the game */
export function flush() {
  return sending ??= (async () => { try { await null; /* with an empty queue the end would come before `sending` is set, and nothing would ever be sent again */ for (const e of waiting()) { if (!nick()) return; if (e.rules !== rulesOf(e.track)) { drop(e); continue; } /* driven by other rules, no list takes it any more */ const r = await send(e); if (['offline', 'key', 'busy'].includes(r.why)) return; drop(e); } } finally { sending = null; } })();
}
/** how many results wait */
export const queued = () => waiting().length;

// ------------------------------------------------------------------ lists
const seen = new Map(), stale = () => seen.clear();
async function fresh(path) { const h = seen.get(path); if (h && cfg.now() - h.t < FRESH) return h.p; const p = call(path, { auth: true }); seen.set(path, { t: cfg.now(), p }); const r = await p; if (!r.ok && seen.get(path)?.p === p) seen.delete(path); return r; }
/** best ten of one circuit, win = 'day' | 'week' | 'all' -> {ok, rows: [{place, nick, value, age, ghost, me}], me}. age in seconds since it arrived at the server (a result that waited looks newer than the run), ghost = id or null, me (row) = true for the player's own; me = that row, also from below the tenth place, or null. Nobody yet: ok with rows = [] */
export async function board(track, win = 'all') { const r = await fresh(`board?track=${encodeURIComponent(track)}&rules=${encodeURIComponent(rulesOf(track))}&win=${encodeURIComponent(win)}`); return r.ok ? r : { rows: [], me: null, ...r }; }
/** first place of every circuit -> {ok, day: {r01: {nick, value, age, ghost}}, week: {...}, all: {...}}; a circuit without a row is missing */
export async function boards() { const r = await fresh('boards'); return r.ok ? r : { day: {}, week: {}, all: {}, ...r }; }
const runs = new Map();
/** the recorded run as bytes for ghost_pack.unpack(), or null. The last eight stay in memory */
export async function ghost(id) {
  if (!Number.isSafeInteger(id) || id < 1) return null; if (runs.has(id)) return runs.get(id); const r = await call(`ghost/${id}`, { bytes: true }); if (!r.bytes) return null; if (runs.size > 7) runs.delete(runs.keys().next().value); runs.set(id, r.bytes); return r.bytes;
}
/** whom to race: the first of a list with the run -> {nick, value, id, bytes}, or null when the list is empty or the server is away */
export async function top(track, win) { const r = await board(track, win), q = r.rows.find(o => o.ghost); if (!q) return null; const bytes = await ghost(q.ghost); return bytes && { nick: q.nick, value: q.value, id: q.ghost, bytes }; }

// ------------------------------------------------------------------ links (link.js makes addresses of them)
/** a code for one own run, by the number of its recording -> {ok, code, replaced} or {ok: false, why}; 'gone' = not stored any more. The same run always gets the same code */
export async function share(id) { if (!nick()) return { ok: false, why: 'nick' }; if (!Number.isSafeInteger(id) || id < 1) return { ok: false, why: 'gone' }; return call('share', { method: 'POST', body: { ghost: id }, auth: true, patient: true }); }
/** what a code leads to -> {ok, track, rules, kind, value, nick, age, ghost, me} or {ok: false, why}: 'gone' | 'busy' | 'offline' | 'rules' = driven with another car, then with the same facts */
export async function linked(code) { const r = await call(`share?c=${encodeURIComponent(code)}`, { auth: true, patient: true }); if (!r.ok) return r; if (typeof r.track !== 'string' || !Number.isFinite(r.value) || !Number.isSafeInteger(r.ghost)) return { ok: false, why: 'offline' }; return r.rules === rulesOf(r.track) ? r : { ...r, ok: false, why: 'rules' }; }

// ------------------------------------------------------------------ reports
/** {pos: [x, y, z] of the car, heading: degrees (0 = north = -z, 90 = east = +x), cam: degrees | null, face: [x, y, z] | null first solid in front of the car (at most 80 m), track, s: metres along it | null, kind: one of KINDS | null, time: hour, weather, q: quality, note} -> {ok}.
 *  Works without a nickname. Never kept for later: a note stays in the panel, not on the disk */
export async function report({ pos, heading, cam = null, face = null, track = null, s = null, kind = null, time = null, weather = null, q = null, note = '', version = cfg.version }) {
  return call('report', { method: 'POST', body: { pos, heading, cam, face, track, s, kind, time, weather, q, note: [...String(note ?? '').trim()].slice(0, NOTE).join(''), version: String(version) }, auth: true, patient: true });
}
