// "Beat my time" links (docs/ONLINE.md): the address of one stored run, .../urban-jungle/#r04-K7QM2XWP. No DOM, no texts; the same file runs in node for the tests.
// The part after # is never sent to a server: the page stays one cached file, and the circuit can be read even when the service is away.
/** no letters that look alike and no vowels, so no chance words. server/db.mjs has the same */
export const LETTERS = '23456789BCDFGHJKMNPQRSTVWXZ', SIZE = 8;
const TRACK = /^([rd]\d\d)(?:-(.*))?$/i, CODE = new RegExp(`^[${LETTERS}]{${SIZE}}`);

/** what the address of the page asks for: null = no link | {track, code} | {track, code: null} = the link was cut off or mistyped. ?d= is the second form, for messengers that lose the # */
export function read(loc = globalThis.location) {
  const q = new URLSearchParams(loc?.search ?? '').get('d'); let s = String(loc?.hash ?? '').slice(1); try { s = decodeURIComponent(s); } catch { /* a lone % */ } const m = TRACK.exec(s.trim()) ?? TRACK.exec(String(q ?? '').trim()); if (!m) return null;
  const t = (m[2] ?? '').toUpperCase(), c = CODE.exec(t)?.[0]; return { track: m[1].toLowerCase(), code: c && !/^[A-Z0-9]/.test(t.slice(SIZE)) ? c : null }; // a full stop or a bracket behind the code came from the sentence around it; one more letter means a mistyped code
}
/** the link to pass on. Nothing else of the own address goes with it */
export const url = (track, code, base = globalThis.location?.href) => { const u = new URL('.', base); u.search = u.hash = ''; return `${u.href}#${track}-${code}`; };
/** takes the link out of the address: when another circuit is chosen. Until then a reload comes back to the challenge */
export function clear(loc = globalThis.location, hist = globalThis.history) { try { if (!read(loc)) return; const u = new URL(loc.href); u.hash = ''; u.searchParams.delete('d'); hist.replaceState(hist.state, '', u.href); } catch { /* then it stays */ } }

/** asks the service about a link -> {state, track, kind, nick, value, ghost}. net = online.js. Never throws, waits at most as long as one call.
 *   'ready' race it: arcade.duel(track, {ghost, nick, value}) | 'mine' the same, but the own run | 'gone' not stored any more | 'rules' driven with another car: nick and value are there, the ghost is no rival | 'offline' not known now, "try again" makes sense | 'cut' the link is not complete
 *  nick was typed by a stranger: textContent only. In every state but 'ready' and 'mine' the race starts against Nevia. has = does this circuit exist */
export async function open(link, net, has = () => true) {
  const none = state => ({ state, track: link?.track ?? null, kind: null, nick: null, value: null, ghost: null }); if (!link?.code || !has(link.track)) return none('cut'); if (!net) return none('offline');
  try { const r = await net.linked(link.code); if (!r.ok && r.why !== 'rules') return none(r.why === 'gone' ? 'gone' : 'offline'); if (r.track !== link.track) return none('gone'); /* somebody changed the circuit in the address */ return { state: r.ok ? r.me ? 'mine' : 'ready' : 'rules', track: r.track, kind: r.kind, nick: r.nick, value: r.value, ghost: r.ok ? r.ghost : null }; } catch { return none('offline'); }
}
/** a link for an own run -> {ok, url, replaced} or {ok: false, why}: 'nick' no nickname yet | 'gone' that run is not stored any more | 'rules' the page is older than the lists | 'busy' | 'full' | 'offline' | 'key'. ghost = number of the recording: from the answer of online.submit(), from 'sent', or from the own row of a list. replaced: the oldest link of this player ended */
export async function make(track, ghost, net, base) { if (!net) return { ok: false, why: 'offline' }; try { const r = await net.share(ghost); return r.ok ? { ok: true, url: url(track, r.code, base), replaced: !!r.replaced } : { ok: false, why: r.why }; } catch { return { ok: false, why: 'offline' }; } }

// ------------------------------------------------------------------ passing it on. Phones allow both only right after a tap: make the link first, then call these from the next tap, before anything is awaited
/** true = this device has a share sheet and is used with a finger */
export const sheet = () => { try { return !!navigator.share && !!globalThis.matchMedia?.('(pointer: coarse)').matches; } catch { return false; } };
/** 'sent' | 'closed' the player changed their mind | 'failed': offer copying */
export async function pass(text, link) { try { await navigator.share({ text, url: link }); return 'sent'; } catch (e) { return e?.name === 'AbortError' ? 'closed' : 'failed'; } }
/** false: select the link, so that the player copies it by hand */
export async function copy(link) { try { await navigator.clipboard.writeText(link); return true; } catch { return false; } }

/** the friend's run against the sent one -> {won: true | false | null (the same), by}: whole milliseconds, or points */
export function compare(kind, mine, theirs) { const a = Math.round(mine), b = Math.round(theirs), d = kind === 'race' ? b - a : a - b; return { won: d ? d > 0 : null, by: Math.abs(d) }; }
