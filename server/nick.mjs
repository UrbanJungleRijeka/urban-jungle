// Nicknames: what is allowed, and when two of them are the same to the eye.
export const MIN = 3, MAX = 16;
// Croatian and general Latin letters, digits, space - _ . ; no full width, small capital or raised letters: they look like others and are missing in most fonts
const ALLOWED = /^[A-Za-zÀ-ÖØ-öø-žȘ-țẞ0-9 ._-]+$/, LETTER = /[A-Za-zÀ-ÖØ-öø-žȘ-țẞ]/;
const PLAIN = { đ: 'd', ð: 'd', ø: 'o', ł: 'l', ħ: 'h', ŧ: 't', ı: 'i', ĸ: 'k', ŋ: 'n', ß: 'ss', æ: 'ae', œ: 'oe', þ: 'p', ĳ: 'ij', ŉ: 'n', ŀ: 'l' }, DIGIT = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g' };
/** lower case, without marks and separators, digits as the letters they stand for, l = i (l, I and 1 look alike) */
const fold = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/./gu, c => PLAIN[c] ?? c).replace(/[ ._-]/g, '').replace(/\d/g, c => DIGIT[c] ?? c).replace(/l/g, 'i');
/** two nicknames with the same key are the same nickname. rn looks like m, vv like w */
export const keyOf = s => fold(s).replace(/rn/g, 'm').replace(/vv/g, 'w');

// short lists on purpose: what they miss is renamed by hand (admin.mjs). ANY = also inside a word, WORD = only as a whole word, because of innocent names around it (naziv, grape, Kurt)
const ANY = 'jebe jebi jebo jeba picka picko pizd kurac kurcin kurcev kurv drolj peder debil kreten govno govna supak supci drkadz drkat smrad siptar cigan ustas cetnik hitler siegheil fuck shit bitch cunt nigger nigga faggot whore asshole retard pussy penis vagina wanker'.split(' ').map(fold);
const WORD = 'kurc sranje serem pusi nazi rape rapist slut dick cock cum fag porn porno kkk ss sex seks'.split(' ').map(fold);
const STAFF_ANY = 'admin moderator nevia urbanjungle sluzben official podrska anthropic'.split(' ').map(fold), STAFF_WORD = 'mod mods server system sustav support staff root owner vlasnik developer dev claude null undefined anonymous'.split(' ').map(fold);
const single = s => s.replace(/(.)\1+/g, '$1'), hit = (s, any, word) => { const f = fold(s), once = single(f), W = new Set([f, once, ...s.split(/[ ._-]+/).map(fold)]); return any.some(w => f.includes(w) || once.includes(single(w))) || word.some(w => W.has(w)); };

/** {nick, key} or {why}: 'short' | 'long' | 'letters' | 'insult' | 'staff' */
export function readNick(raw) {
  if (typeof raw !== 'string' || raw.length > 200) return { why: 'letters' }; const nick = raw.normalize('NFC').trim().replace(/ +/g, ' '), n = [...nick].length;
  if (n < MIN) return { why: 'short' }; if (n > MAX) return { why: 'long' }; if (!ALLOWED.test(nick) || !LETTER.test(nick)) return { why: 'letters' }; if (hit(nick, ANY, WORD)) return { why: 'insult' }; if (hit(nick, STAFF_ANY, STAFF_WORD)) return { why: 'staff' }; return { nick, key: keyOf(nick) };
}
