// The database of the online service: schema, migrations, every SQL text. Values reach SQL only as bound parameters.
import { setTimeout as sleep } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { wayOf, isCopy } from './same.mjs';

export const DAY = 86400e3, WINDOWS = { day: DAY, week: 7 * DAY, all: Infinity }, TOP = 10;
/** one entry per version; never edit an entry that is on the server, add the next one. rank = value for races, -value for drift: the smaller one is always ahead. seen = the day on which the key was last used */
const MIGRATIONS = [`
  CREATE TABLE meta (k TEXT PRIMARY KEY, v BLOB NOT NULL) STRICT;
  CREATE TABLE player (id INTEGER PRIMARY KEY AUTOINCREMENT, nick TEXT NOT NULL, fold TEXT NOT NULL UNIQUE, key BLOB NOT NULL, made INTEGER NOT NULL, named INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0) STRICT;
  CREATE TABLE ghost (id INTEGER PRIMARY KEY AUTOINCREMENT, hash BLOB NOT NULL UNIQUE, bytes BLOB NOT NULL) STRICT;
  CREATE TABLE result (id INTEGER PRIMARY KEY AUTOINCREMENT, player INTEGER NOT NULL REFERENCES player(id), track TEXT NOT NULL, rules TEXT NOT NULL, rank INTEGER NOT NULL, value INTEGER NOT NULL, splits TEXT NOT NULL, version TEXT NOT NULL, at INTEGER NOT NULL, ghost INTEGER REFERENCES ghost(id)) STRICT;
  CREATE INDEX result_list ON result (track, rules, rank, at, id, player);
  CREATE INDEX result_player ON result (player, track, rules, rank, id);
  CREATE INDEX result_ghost ON result (ghost);
  CREATE TABLE report (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, player INTEGER, x REAL NOT NULL, y REAL NOT NULL, z REAL NOT NULL, heading REAL NOT NULL, cam REAL, fx REAL, fy REAL, fz REAL, track TEXT, s REAL, kind TEXT, time REAL, weather TEXT, q TEXT, version TEXT, note TEXT) STRICT;
  CREATE INDEX report_player ON report (player);
`];
/** "Beat my time" links: the address of one stored run. On purpose no entry of MIGRATIONS and no REFERENCES: the program from before the links then still starts on this database and may delete what it wants. Links whose run or player it took away are cleared at the next start here */
const LINKS = `
  CREATE TABLE IF NOT EXISTS share (code TEXT PRIMARY KEY, player INTEGER NOT NULL, track TEXT NOT NULL, rules TEXT NOT NULL, rank INTEGER NOT NULL, value INTEGER NOT NULL, ghost INTEGER NOT NULL UNIQUE, at INTEGER NOT NULL) STRICT;
  CREATE INDEX IF NOT EXISTS share_list ON share (track, rules, rank);
  CREATE INDEX IF NOT EXISTS share_player ON share (player, at);
`;
/** no letters that look alike and no vowels, so no chance words. src/arcade/link.js has the same */
export const LETTERS = '23456789BCDFGHJKMNPQRSTVWXZ'; const CODE = new RegExp(`^[${LETTERS}]{8}$`);
/** PAST = recorded runs of older rules that one upload is compared with; REACH = rows of today's list that are searched for recorded runs, to each side */
const PAST = 100, REACH = 1000;
/** The copy check of one upload can take longer than others should wait. It works WORK ms, then rests REST ms, in which everybody else is served; a third of the time also stays below the processor limit of the unit, or the system would stop the whole service for a moment. LINE = uploads that may wait for their turn: more would wait longer than the game does */
const WORK = 5, REST = 10, LINE = 20;
const sha = b => createHash('sha256').update(b).digest();
/** how much there may be at all. runs = rows one player keeps per circuit; ghosts = rows per circuit and window that keep their recorded run; noteDays = then the text of a report is deleted, the place stays; idleDays = then a nickname without any result or link is free again; links = "beat my time" links altogether, linksEach = of one player (then the oldest ends), linkDays = so long they last; ways = bytes in memory for comparing runs */
export const CAPS = { players: 200000, results: 500000, ghostBytes: 256 * 2 ** 20, reports: 50000, runs: 12, ghosts: 60, noteDays: 30, idleDays: 30, links: 20000, linksEach: 40, linkDays: 90, ways: 24 * 2 ** 20 };

export function open(file, { readOnly = false } = {}) {
  const db = new DatabaseSync(file, { readOnly }); db.exec('PRAGMA busy_timeout = 3000'); const v = () => db.prepare('PRAGMA user_version').get().user_version;
  if (v() > MIGRATIONS.length) { db.close(); throw new Error(`database version is newer than this program (${MIGRATIONS.length})`); } if (readOnly) return db;
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA trusted_schema = OFF; PRAGMA secure_delete = ON; PRAGMA wal_autocheckpoint = 100'); /* small steps into the main file, so that no single answer waits for a large one */ for (let i = v(); i < MIGRATIONS.length; i++) { db.exec('BEGIN IMMEDIATE'); try { db.exec(MIGRATIONS[i]); db.exec(`PRAGMA user_version = ${i + 1}`); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } }
  db.exec(LINKS); db.prepare('INSERT OR IGNORE INTO meta VALUES (?, ?)').run('secret', randomBytes(32)); return db;
}
/** the word that stands for a player in exported reports: the same every time, leads back to nobody without the secret in this database */
export function pseudonym(db) { const s = db.prepare('SELECT v FROM meta WHERE k = ?').get('secret').v; return id => createHmac('sha256', s).update(`player ${id}`).digest('hex').slice(0, 32); }

export class Store {
  /** tracks = the circuits of tracks.json with Nevia's runs; past = her earlier ones, {r01: [base64, ...]} */
  constructor(file, { now = Date.now, caps = {}, tracks = {}, past = {} } = {}) {
    const way = s => wayOf(new Uint8Array(Buffer.from(s, 'base64'))); this.nevia = new Map(Object.entries(tracks).filter(([, t]) => t.nevia).map(([id, t]) => [id, [t.nevia, ...(past[id] ?? [])].map(way).filter(Boolean)]));
    const db = this.db = open(file); this.now = now; this.caps = { ...CAPS, ...caps }; const S = this.sql = {}, add = (k, t) => { S[k] = db.prepare(t); };
    add('player', 'SELECT id, nick, key, seen FROM player WHERE id = ?'); add('fold', 'SELECT id FROM player WHERE fold = ?'); add('newPlayer', 'INSERT INTO player (nick, fold, key, made, named) VALUES (?, ?, ?, ?, ?)'); add('rename', 'UPDATE player SET nick = ?, fold = ?, named = ? WHERE id = ?'); add('seen', 'UPDATE player SET seen = ? WHERE id = ?');
    add('list', 'SELECT r.id, r.player, r.value, r.at, r.ghost, p.nick FROM result r JOIN player p ON p.id = r.player WHERE r.track = ? AND r.rules = ? AND r.at > ? ORDER BY r.rank, r.at, r.id');
    add('best', 'SELECT id, rank, value, at, ghost FROM result WHERE player = ? AND track = ? AND rules = ? AND at > ? ORDER BY rank, at, id LIMIT 1');
    add('ahead', 'SELECT COUNT(DISTINCT player) n FROM result WHERE track = ? AND rules = ? AND at > ? AND player <> ? AND (rank < ? OR (rank = ? AND (at < ? OR (at = ? AND id < ?))))');
    add('own', 'SELECT id, rank, at, ghost FROM result WHERE player = ? AND track = ? AND rules = ? ORDER BY at DESC, id DESC'); add('newResult', 'INSERT INTO result (player, track, rules, rank, value, splits, version, at, ghost) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'); add('dropResult', 'DELETE FROM result WHERE id = ?');
    add('hash', 'SELECT g.id, r.id result, r.player, r.track, r.rules, r.value FROM ghost g LEFT JOIN result r ON r.ghost = g.id WHERE g.hash = ?'); add('newGhost', 'INSERT INTO ghost (hash, bytes) VALUES (?, ?)'); add('dropGhost', 'DELETE FROM ghost WHERE id = ? RETURNING LENGTH(bytes) AS n'); add('ghost', 'SELECT bytes FROM ghost WHERE id = ?'); add('noGhost', 'UPDATE result SET ghost = NULL WHERE id = ?'); add('ghostOf', 'SELECT ghost FROM result WHERE id = ?');
    const near = (part, n) => `SELECT ghost FROM (SELECT ghost, player FROM result WHERE track = ? AND rules = ? ${part} LIMIT ${REACH}) WHERE ghost IS NOT NULL AND player <> ? LIMIT ${n}`; /* the inner limit: far down a long list hardly a row has a recorded run, and the search would go on to its end */ add('first', near('ORDER BY rank', 40)); add('before', near('AND rank < ? ORDER BY rank DESC', 10)); add('after', near('AND rank >= ? ORDER BY rank', 10));
    for (const [k, p] of [['linkBefore', '< ? AND player <> ? ORDER BY rank DESC'], ['linkAfter', '>= ? AND player <> ? ORDER BY rank']]) add(k, `SELECT ghost FROM share WHERE track = ? AND rules = ? AND rank ${p} LIMIT 20`);
    add('runOf', 'SELECT track, rules, rank, value FROM result WHERE ghost = ? AND player = ?'); add('inList', 'SELECT 1 n FROM result WHERE ghost = ?'); add('linkOf', 'SELECT code, player FROM share WHERE ghost = ?'); add('newLink', 'INSERT OR IGNORE INTO share VALUES (?, ?, ?, ?, ?, ?, ?, ?)'); add('dropLink', 'DELETE FROM share WHERE code = ?'); add('linksOf', 'SELECT code, ghost FROM share WHERE player = ? ORDER BY at, rowid');
    add('link', 'SELECT s.player, s.track, s.rules, s.value, s.ghost, s.at, p.nick FROM share s JOIN player p ON p.id = s.player WHERE s.code = ? AND s.at > ?'); add('oldLinks', 'SELECT code, ghost FROM share WHERE at <= ? LIMIT 300');
    // the tidy-up, always a few hundred rows at a time
    for (const t of ['player', 'result', 'report']) add(`${t}Until`, `SELECT MAX(id) n FROM (SELECT id FROM ${t} WHERE id > ? ORDER BY id LIMIT 500)`);
    add('old', 'SELECT id, ghost FROM result r WHERE id > ? AND id <= ? AND at <= ? AND EXISTS (SELECT 1 FROM result b INDEXED BY result_player WHERE b.player = r.player AND b.track = r.track AND b.rules = r.rules AND (b.rank < r.rank OR (b.rank = r.rank AND b.id < r.id)))');
    add('nextList', 'SELECT track, rules FROM result WHERE (track, rules) > (?, ?) ORDER BY track, rules LIMIT 1'); add('page', 'SELECT id, rank, at, ghost FROM result WHERE track = ? AND rules = ? AND (rank, at, id) > (?, ?, ?) ORDER BY rank, at, id LIMIT 300');
    add('oldNotes', 'UPDATE report SET note = NULL WHERE id > ? AND id <= ? AND note IS NOT NULL AND at <= ?'); add('idle', 'DELETE FROM player WHERE id > ? AND id <= ? AND made <= ? AND seen <= ? AND NOT EXISTS (SELECT 1 FROM result r WHERE r.player = player.id) AND NOT EXISTS (SELECT 1 FROM share s WHERE s.player = player.id)');
    add('newReport', 'INSERT INTO report (at, player, x, y, z, heading, cam, fx, fy, fz, track, s, kind, time, weather, q, version, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'); add('oldestReport', 'DELETE FROM report WHERE id = (SELECT MIN(id) FROM report)');
    add('allOf', 'SELECT id, ghost FROM result WHERE player = ?'); add('reportsOf', 'DELETE FROM report WHERE player = ?'); add('dropPlayer', 'DELETE FROM player WHERE id = ?');
    db.exec('DELETE FROM share WHERE NOT EXISTS (SELECT 1 FROM ghost g WHERE g.id = share.ghost) OR NOT EXISTS (SELECT 1 FROM player p WHERE p.id = share.player)');
    this.count = {}; for (const t of ['player', 'result', 'report', 'share']) this.count[t] = db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n; this.bytes = db.prepare('SELECT COALESCE(SUM(LENGTH(bytes)), 0) n FROM ghost').get().n; this.cache = new Map(); this.ways = new Map(); this.wayBytes = 0; this.work = null; this.turn = Promise.resolve(); this.waiting = 0;
    /* Runs driven by older rules are public too, and by older rules a car could be faster. Those lists take nothing new, so they are read once, at the start: circuit -> [{rank, ghost}], the best first */
    this.past = new Map(); for (const r of db.prepare('SELECT track, rules, rank, ghost FROM result WHERE ghost > 0 UNION SELECT track, rules, rank, ghost FROM share').iterate()) { const d = tracks[r.track]?.rules; if (!d || d === r.rules) continue; if (!this.past.has(r.track)) this.past.set(r.track, []); this.past.get(r.track).push({ rank: r.rank, ghost: r.ghost }); } for (const L of this.past.values()) L.sort((a, b) => a.rank - b.rank || a.ghost - b.ghost);
  }
  close() { this.db.close(); }
  _tx(f) { this.db.exec('BEGIN IMMEDIATE'); try { const r = f(); this.db.exec('COMMIT'); return r; } catch (e) { this.db.exec('ROLLBACK'); throw e; } }

  // ---------------------------------------------------------------- players
  /** {id, key} or {why: 'taken' | 'full'}. The key leaves this program once; only its hash is stored (it is random, so a fast hash is enough) */
  newPlayer({ nick, key: fold }) { if (this.sql.fold.get(fold)) return { why: 'taken' }; if (this.count.player >= this.caps.players) return { why: 'full' }; const key = randomBytes(32).toString('base64url'), t = this.now(), r = this.sql.newPlayer.run(nick, fold, sha(key), t, t); this.count.player++; return { id: Number(r.lastInsertRowid), key }; }
  rename(id, { nick, key: fold }) { const o = this.sql.fold.get(fold); if (o && o.id !== id) return false; this.sql.rename.run(nick, fold, this.now(), id); this.cache.clear(); return true; }
  /** the player of "Bearer id.key", or null. An unknown id takes the same steps as a wrong key */
  auth(header) { const m = /^Bearer (\d{1,12})\.([\w-]{43})$/.exec(header ?? ''); if (!m) return null; const p = this.sql.player.get(+m[1]), ok = timingSafeEqual(p ? Buffer.from(p.key) : Buffer.alloc(32), sha(m[2])); if (!p || !ok) return null; const t = this.now(); if (t - p.seen > DAY) this.sql.seen.run(Math.floor(t / DAY) * DAY, p.id); return { id: p.id, nick: p.nick }; }
  /** everything of one player: nickname, times, links, recorded runs, reports sent under the nickname */
  remove(id) { const L = this.sql.allOf.all(id), K = this.sql.linksOf.all(id); let n = 0; this._tx(() => { for (const k of K) this.sql.dropLink.run(k.code); for (const r of L) this._drop(r); for (const k of K) if (!this.sql.inList.get(k.ghost)) this._dropGhost(k.ghost); n = Number(this.sql.reportsOf.run(id).changes); this.sql.dropPlayer.run(id); }); this.count.result -= L.length; this.count.report -= n; this.count.share -= K.length; this.count.player--; this.cache.clear(); }

  // ---------------------------------------------------------------- lists
  _from(win) { const w = WINDOWS[win]; return w === Infinity ? -1 : this.now() - w; }
  /** answers of one circuit are kept for 3 s, as long as nothing new arrives there */
  _kept(track, rules, k, make) { const l = `${track} ${rules}`; let M = this.cache.get(l); if (!M || M.size > 2000) { if (this.cache.size > 200) this.cache.clear(); this.cache.set(l, M = new Map()); } const h = M.get(k), t = this.now(); if (h && t >= h.t && t - h.t < 3000) return h.v; const v = make(); M.set(k, { t, v }); return v; }
  /** the first ten players of one list. The best row of a player comes first, the others are skipped */
  top(track, rules, win) { return this._kept(track, rules, win, () => { const rows = [], who = new Set(); for (const r of this.sql.list.iterate(track, rules, this._from(win))) { if (who.has(r.player)) continue; who.add(r.player); rows.push(r); if (rows.length === TOP) break; } return rows; }); }
  /** the player's best row in a list with its place, or null. Equal values: who was first is ahead */
  mine(player, track, rules, win) { return this._kept(track, rules, `${player} ${win}`, () => { const from = this._from(win), r = this.sql.best.get(player, track, rules, from); return r ? { ...r, place: 1 + this.sql.ahead.get(track, rules, from, player, r.rank, r.rank, r.at, r.at, r.id).n } : null; }); }

  /** for a player who has a row in this list: the nearest better player whose best row has a recorded run, with the place, or null. Only the best REACH rows are searched: the tidy-up leaves recorded runs to the first ones anyway */
  ahead(player, track, rules, win) { return this._kept(track, rules, `${player} ${win} ahead`, () => { const who = new Set(); let near = null, n = 0; for (const r of this.sql.list.iterate(track, rules, this._from(win))) { if (r.player === player || ++n > REACH) break; if (who.has(r.player)) continue; who.add(r.player); if (r.ghost) near = { ...r, place: who.size }; } return near; }); }

  // ---------------------------------------------------------------- links
  /** a link to one own run -> {code, replaced} or {why: 'gone' | 'rules' | 'full'}. The same run always gets the same code. rules = those of today for a circuit: a run by older ones cannot be raced any more */
  share(player, ghost, rules) {
    const S = this.sql, k = S.linkOf.get(ghost), r = S.runOf.get(ghost, player); if (k?.player === player) return { code: k.code, replaced: false }; if (k || !r) return { why: 'gone' }; if (rules(r.track) !== r.rules) return { why: 'rules' }; const own = S.linksOf.all(player), old = own.length >= this.caps.linksEach ? own[0] : null; if (!old && this.count.share >= this.caps.links) return { why: 'full' };
    return this._tx(() => { if (old) this._dropLink(old); for (;;) { const code = Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); if (S.newLink.run(code, player, r.track, r.rules, r.rank, r.value, ghost, this.now()).changes) { this.count.share++; return { code, replaced: !!old }; } } });
  }
  /** what a link leads to, or null: never there, over, or its player is gone. Nobody learns which */
  link(code) { return CODE.test(code) ? this.sql.link.get(code, this.now() - this.caps.linkDays * DAY) ?? null : null; }
  _dropLink(k) { const n = Number(this.sql.dropLink.run(k.code).changes); this.count.share -= n; if (n && !this.sql.inList.get(k.ghost)) this._dropGhost(k.ghost); }

  // ---------------------------------------------------------------- results
  /** books a checked result -> {id, places, best} or {why}. Of one player and circuit only rows stay that can still lead a list: a row goes when a later one is better */
  book(player, { track, rules, kind, value, splits, version, bytes }, compared = false) {
    const S = this.sql, t = this.now(), rank = kind === 'race' ? value : -value, hash = sha(bytes), known = S.hash.get(hash); if (known) return known.player === player && known.track === track && known.rules === rules && known.value === value ? this._places(player, track, rules, known.result) : { why: 'refused' }; // sent twice by a client that got no answer; anybody else has copied it
    if (this.count.result >= this.caps.results) return { why: 'full' }; if (!compared && this._copied(player, track, rules, rank, bytes)) return { why: 'refused' }; if (this.bytes + bytes.length > this.caps.ghostBytes) this.tidy(20);
    const own = S.own.all(player, track, rules), first = own.reduce((a, r) => !a || r.rank < a.rank || (r.rank === a.rank && r.at < a.at) ? r : a, null), out = own.filter(r => r.rank > rank), left = own.filter(r => r.rank <= rank); while (left.length >= this.caps.runs) { const i = left.findLastIndex(r => r !== first); if (i < 0) break; out.push(...left.splice(i, 1)); }
    const id = this._tx(() => { for (const r of out) this._drop(r); let g = null; if (this.bytes + bytes.length <= this.caps.ghostBytes) { g = Number(S.newGhost.run(hash, bytes).lastInsertRowid); this.bytes += bytes.length; } return Number(S.newResult.run(player, track, rules, rank, value, JSON.stringify(splits), version, t, g).lastInsertRowid); });
    this.count.result += 1 - out.length; this.cache.delete(`${track} ${rules}`); return this._places(player, track, rules, id);
  }
  /** book() for the running service: the copy check in slices. One upload after the other: of two copies sent at the same moment the second one has to meet the first. Also {why: 'busy'}, or 'key' when the player was deleted meanwhile */
  take(player, r) {
    if (this.waiting >= LINE) return Promise.resolve({ why: 'busy' }); this.waiting++;
    const job = this.turn.then(async () => { const S = this.sql, copy = !S.hash.get(sha(r.bytes)) && this.count.result < this.caps.results && await this._slices(player, r.track, r.rules, r.kind === 'race' ? r.value : -r.value, r.bytes); return !S.player.get(player) ? { why: 'key' } : copy ? { why: 'refused' } : this.book(player, r, true); }).finally(() => { this.waiting--; });
    this.turn = job.catch(() => {}); return job;
  }
  async _slices(...run) { let t = performance.now(); const work = this._search(...run); for (;;) { const q = work.next(); if (q.done) return q.value; if (performance.now() - t >= WORK) { await sleep(REST); t = performance.now(); } } }
  _copied(...run) { const work = this._search(...run); for (;;) { const q = work.next(); if (q.done) return q.value; } }
  /** is this the run of somebody else? Compared with Nevia's of today and of earlier versions, the best 40 of the circuit, the 20 around its own value and the 40 nearest that somebody has a link to (those may be in no list any more), where the player's own runs do not count; then with those of older rules: all, or of more than PAST the best half and the ones around its value. There the player's own do count: nobody may bring a time from the old lists into the new one. Stops after every comparison, so that the caller can rest */
  * _search(player, track, rules, rank, bytes) {
    const S = this.sql, A = wayOf(bytes), ids = new Set([...S.first.all(track, rules, player), ...S.before.all(track, rules, rank, player), ...S.after.all(track, rules, rank, player), ...S.linkBefore.all(track, rules, rank, player), ...S.linkAfter.all(track, rules, rank, player)].map(r => r.ghost)), N = this.nevia.get(track) ?? []; if (!A) return true; yield; for (const B of N) { if (isCopy(A, B)) return true; yield; }
    const L = this.past.get(track) ?? [], h = PAST / 2; if (L.length > PAST) { const i = L.findIndex(r => r.rank >= rank), a = Math.min(L.length - h, Math.max(h, (i < 0 ? L.length : i) - h / 2)); for (const r of [...L.slice(0, h), ...L.slice(a, a + h)]) ids.add(r.ghost); } else for (const r of L) ids.add(r.ghost);
    for (const id of ids) { let B = this.ways.get(id); if (!B) { const g = S.ghost.get(id); if (!g) { const k = L.findIndex(r => r.ghost === id); if (k >= 0) L.splice(k, 1); continue; } /* an old one whose player is gone */ B = wayOf(new Uint8Array(g.bytes)); if (!B) continue; if (this.wayBytes > this.caps.ways) { this.ways.clear(); this.wayBytes = 0; } this.ways.set(id, B); this.wayBytes += B.n * 8 + 200; } if (isCopy(A, B)) return true; yield; } return false;
  }
  /** false = the row was gone already, because its player drove better between two pieces of the tidy-up */
  _drop(r) { const n = this.sql.dropResult.run(r.id).changes; if (r.ghost) this._dropGhost(r.ghost); return n > 0; }
  /** a run that a link leads to stays, also when no list needs it */
  _dropGhost(id) { if (this.sql.linkOf.get(id)) return; this.bytes -= this.sql.dropGhost.get(id)?.n ?? 0; this.ways.delete(id); }
  _places(player, track, rules, id) { const places = {}; let best = null; for (const w of Object.keys(WINDOWS)) { const m = this.mine(player, track, rules, w); places[w] = m?.id === id ? m.place : null; if (w === 'all') best = m?.value ?? null; } return { id, ghost: this.sql.ghostOf.get(id)?.ghost ?? null, places, best }; }
  ghost(id) { return this.sql.ghost.get(id)?.bytes ?? null; }

  // ---------------------------------------------------------------- tidying up
  /** takes away what is not needed any more: rows older than a week that are not the player's best, recorded runs far behind the first places, old links and notes, idle nicknames. Works for about ms milliseconds and goes on at the next call, because nobody is served meanwhile; true = done */
  tidy(ms = 15) { this.work ??= this._tidy(); const end = performance.now() + ms; try { do if (this.work.next().done) { this.work = null; return true; } while (performance.now() < end); return false; } catch (e) { this.work = null; throw e; } }
  /** all of it at once, for tests and tools */
  prune() { this.work = null; while (!this.tidy(1000)); }
  /** a yield never stands inside a transaction or an open query */
  * _tidy() {
    const S = this.sql, t = this.now(), C = this.caps, pieces = function* (name, f) { for (let a = 0, b; (b = S[`${name}Until`].get(a).n) !== null; a = b) { yield* f(a, b) ?? []; yield; } }, some = function* (L, f) { for (let i = 0; i < L.length; i += 60) { yield; this._tx(() => { for (const r of L.slice(i, i + 60)) f(r); }); } }.bind(this); // every deleted row touches pages all over the file, so few at a time
    yield* pieces('result', (a, b) => { return some(S.old.all(a, b, t - WINDOWS.week), r => { if (this._drop(r)) this.count.result--; }); });
    for (let L; (L = S.oldLinks.all(t - C.linkDays * DAY)).length;) { yield* some(L, k => { this._dropLink(k); }); yield; }
    yield* pieces('report', (a, b) => { S.oldNotes.run(a, b, t - C.noteDays * DAY); }); yield* pieces('player', (a, b) => { this.count.player -= Number(S.idle.run(a, b, t - C.idleDays * DAY, t - C.idleDays * DAY).changes); });
    for (let l = { track: '', rules: '' }; (l = S.nextList.get(l.track, l.rules));) {
      const young = this.bytes < C.ghostBytes / 2 ? t - 3600e3 : Infinity, n = { day: 0, week: 0, all: 0 }; /* a recording stays for its first hour, also far down the list: the player may still want to send it to a friend. Not when storage runs short */ for (let q = [-1e15, 0, 0]; ;) { const L = S.page.all(l.track, l.rules, ...q), out = []; for (const r of L) { if (!r.ghost) continue; let stay = r.at > young; for (const w of Object.keys(n)) if (r.at > t - WINDOWS[w] && n[w]++ < C.ghosts) stay = true; if (!stay) out.push(r); } yield* some(out, r => { S.noGhost.run(r.id); this._dropGhost(r.ghost); }); yield; if (L.length < 300) break; const e = L.at(-1); q = [e.rank, e.at, e.id]; }
    } this.cache.clear();
  }

  // ---------------------------------------------------------------- reports
  /** full: the oldest one makes room, it was fetched long ago */
  report(player, r) { const f = r.face ?? [null, null, null], full = this.count.report >= this.caps.reports; this._tx(() => { if (full) this.sql.oldestReport.run(); this.sql.newReport.run(this.now(), player, ...r.pos, r.heading, r.cam, ...f, r.track, r.s, r.kind, r.time, r.weather, r.q, r.version, r.note); }); if (!full) this.count.report++; }
}
