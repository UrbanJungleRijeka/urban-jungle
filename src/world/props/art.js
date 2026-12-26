// Our own printed matter: posters, billboards, tags and stickers (public/textures/props_art.webp, packed by tools/bake_props_art.mjs) plus lettering drawn here. Top left corner = plain painted patch, as in the other atlases.
import { sent } from './kit.js'; import * as THREE from 'three';
import { BASE } from '../../core/load.js';
const W = 2048, H = 1024, U = (x, y, w, h) => [(x + 1.5) / W, (y + 1.5) / H, (w - 3) / W, (h - 3) / H], F = '"Arial Narrow", Arial, sans-serif', SERIF = 'Georgia, "Times New Roman", serif';
export const POSTER = k => U(128 + k * 320, 0, 320, 480), POSTEROFF = k => [k * 320 / W, 0], NPOST = 6, WIDE = k => U(k * 420, 480, 420, 280), STICKER = U(1262, 482, 98, 98), STICKOFF = k => [(k % 8) * 98 / W, (k >> 3) * 98 / H], TAG = k => U(k * 256 + 56, 786, 148, 150), TAGOFF = k => [k * 256 / W, 0];
export const PSIGN = U(0, 100, 124, 124), TARIFF = U(0, 228, 124, 180), KTISAK = U(1262, 682, 512, 74), PMENU = U(1780, 682, 60, 74), HV = U(1846, 682, 74, 74), GAS = U(1926, 682, 74, 74), BIKES = U(0, 412, 124, 64);
/** the picture file, or null: the game then shows plain coloured posters */
export const loadArt = async () => { try { const i = new Image(); i.src = `${BASE}textures/props_art.webp`; await i.decode(); return i; } catch (e) { console.warn('[props] props_art.webp is missing', e); return null; } };
const LINES = [ // [text, x, y, size, colour, max width, font] inside a 320 x 480 poster
  [['RIJEČKI', 160, 384, 50, '#ffb13d', 290], ['KARNEVAL', 160, 426, 50, '#fff', 290], ['siječanj – ožujak 2027.', 160, 459, 20, '#f3a6d0', 290]],
  [['OPERNA', 160, 36, 46, '#f3d99a', 280, SERIF], ['SEZONA', 160, 78, 46, '#f3d99a', 280, SERIF], ['2026./2027. · HNK Rijeka', 160, 456, 20, '#f7e7c0', 290, SERIF]],
  [['LJETO NA', 160, 374, 40, '#f4d75a', 290], ['GRADINI', 160, 416, 50, '#f4d75a', 290], ['jazz pod zvijezdama · Trsat', 160, 456, 20, '#cfe5da', 290]],
  [['KVARNERSKA', 160, 34, 40, '#1c4f86', 290], ['REGATA', 160, 74, 44, '#c8372d', 290], ['3. i 4. listopada', 160, 456, 24, '#fff', 290]],
  [['DANI TRŽNICE', 160, 384, 46, '#17635f', 296], ['riba · smokve · kruh', 160, 424, 26, '#8a3a2a', 290], ['svake subote od 7 sati', 160, 456, 20, '#444', 290]],
  [['LUKA', 92, 44, 66, '#1a1a1a', 160], ['I TVORNICA', 102, 88, 30, '#b9241c', 180], ['izložba · Muzej grada', 160, 458, 20, '#fff', 290]],
];
const WLINES = [[['JUTRO POČINJE', 118, 40, 30, '#3a2412', 220], ['KAVOM', 118, 82, 48, '#8a2f16', 220]], [['OTOCI SU BLIZU', 210, 34, 40, '#fff', 390], ['karte na pristaništu i u aplikaciji', 210, 68, 19, '#eaf4ff', 380]], [['JESENSKO', 300, 74, 38, '#f3e6c4', 200], ['SNIŽENJE', 300, 114, 38, '#f3c53d', 200], ['do 40 %', 300, 164, 44, '#fff', 200]]];
export function artTexture(ctx, img) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  const text = ([t, x, y, s, col, max = 280, f = F], X = 0, Y = 0) => { g.font = `bold ${s}px ${f}`; g.fillStyle = col; g.fillText(t, X + x, Y + y, max); }, box = (x, y, w, h, col, r = 0) => { g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  if (img) g.drawImage(img, 0, 0); else { ['#7a2468', '#7a1f1f', '#123f44', '#2a6fae', '#36a39a', '#d8d2c4'].forEach((q, k) => box(128 + k * 320, 0, 320, 480, q)); ['#c79a62', '#3d7fae', '#1f5f4c'].forEach((q, k) => box(k * 420, 480, 420, 280, q)); }
  LINES.forEach((l, k) => l.forEach(q => text(q, 128 + k * 320, 0))); WLINES.forEach((l, k) => l.forEach(q => text(q, k * 420, 480)));
  box(0, 0, 99, 99, '#fff');
  box(0, 100, 124, 124, '#f4f4f0', 8); box(5, 105, 114, 114, '#0b4ea2', 6); text(['P', 62, 168, 104, '#fff']);
  box(0, 228, 124, 180, '#f1f1ec'); box(0, 228, 124, 30, '#0b4ea2'); text(['PARKIRALIŠTE', 62, 244, 18, '#fff', 116]); text(['Zona 1', 62, 280, 24, '#14202c', 110]); ['7 – 21 h', '1 sat  1,60 €', 'dan  12,00 €', 'SMS 708511'].forEach((t, i) => text([t, 62, 308 + i * 25, 18, i === 3 ? '#b9241c' : '#26323c', 112]));
  box(0, 412, 124, 64, '#0b4ea2', 5); text(['BICIKLI', 62, 445, 27, '#fff', 110]);
  box(1262, 682, 512, 74, '#1f3a4a'); text(['TISAK', 1360, 721, 46, '#fff', 150]); text(['KAVA · VODA · SLADOLED', 1604, 721, 25, '#ffd98a', 310]);
  box(1780, 682, 60, 74, '#20262a'); ['kava 1,60', 'čaj 1,80', 'sok 3,00', 'gelato 2'].forEach((t, i) => text([t, 1810, 694 + i * 16, 12, i ? '#eee' : '#ffd98a', 54]));
  g.fillStyle = '#f2c21a'; g.beginPath(); g.moveTo(1883, 684); g.lineTo(1919, 752); g.lineTo(1847, 752); g.fill(); g.fillStyle = '#141414'; g.beginPath(); g.moveTo(1887, 700); g.lineTo(1872, 728); g.lineTo(1882, 728); g.lineTo(1878, 747); g.lineTo(1895, 720); g.lineTo(1885, 720); g.fill();
  box(1926, 682, 74, 74, '#e9c21c'); text(['PLIN', 1963, 712, 30, '#16181a', 66]); text(['112', 1963, 740, 18, '#16181a', 60]);
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ctx.quality.aniso; sent(ctx, t); return t;
}
