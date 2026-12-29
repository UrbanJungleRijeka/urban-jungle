// Texts of the main menu and the loading screen, [hr, en].
import { getLang } from './i18n.js';
const S = {
  sub: ['Rijeka 1:1, utrke i drift', 'Rijeka 1:1, racing and drifting'],
  garage: ['Garaža', 'Garage'], settings: ['Postavke', 'Settings'],
  best: ['Najbrži', 'Fastest'], bestd: ['Najviše bodova', 'Most points'], day: ['24 sata', '24 hours'], week: ['Tjedan', 'Week'], all: ['Svih vremena', 'All time'],
  free: ['slobodno', 'free'], first: ['Budi prvi', 'Be the first'], away: ['Liste sada nisu dostupne', 'The lists are not available now'], lists: ['Sve liste', 'All lists'],
  nick: ['Upiši nadimak', 'Enter nickname'], change: ['Promijeni nadimak', 'Change nickname'],
  goal: ['Sljedeći cilj', 'Next goal'], tobeat1: ['Vrijeme za broncu', 'Time for bronze'], tobeat2: ['Vrijeme za srebro', 'Time for silver'], tobeat3: ['Vrijeme za zlato', 'Time for gold'], tobeat4: ['Nevijino vrijeme', 'Nevia’s time'], tobeatd1: ['Bodovi za broncu', 'Points for bronze'], tobeatd2: ['Bodovi za srebro', 'Points for silver'], tobeatd3: ['Bodovi za zlato', 'Points for gold'], tobeatd4: ['Nevijini bodovi', 'Nevia’s points'], yours: ['tvoje', 'yours'], medals: ['Medalje', 'Medals'],
  lap1: ['krug', 'lap'], lap2: ['kruga', 'laps'], lap5: ['krugova', 'laps'], stage: ['od točke do točke', 'point to point'], along: ['Usput', 'On the way'],
  chwait: ['Učitavam izazov', 'Loading the challenge'], chgo: ['Vozi', 'Drive'], chmenu: ['Izbornik', 'Menu'],
  now: ['Sada igra: {n}', 'Playing now: {n}'], incity: ['u gradu', 'in the city'], crwait: ['čeka {n}', '{n} waiting'],
  roam: ['Slobodna vožnja', 'Free roam'], roamd: ['Cijeli grad, bez sata i bez cilja.', 'The whole city, no clock and no finish.'],
};
export const m = (k, p) => { const v = S[k]; if (!v) return k; let s = v[getLang() === 'en' ? 1 : 0]; if (p) s = s.replace(/\{(\w+)\}/g, (a, n) => p[n] ?? a); return s; };
/** a landmark beside each circuit; its short text is already in i18n.js (lmf.*) */
export const BESIDE = { r01: 'jadran', r02: 'kolodvor', r03: 'kontinental', r04: 'neboder', r05: 'hartera', r06: 'susak', r07: 'gradina', r08: 'guvernerova', r09: 'gospa', r10: 'secerana', d04: 'secerana', d09: 'vid', d10: 'molo' };