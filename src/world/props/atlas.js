// One 2048 px canvas atlas for every sign, plate, board, poster, flag and for the plain "painted metal" patch.
import * as THREE from 'three';
import { each, rng, sliced, sent } from './kit.js';
/** specks and confetti: a fixed row, so every start draws the same picture and two recordings for phones can be compared to the byte */
const rnd = rng(2611);
const S = 2048, C = 192, R = (x, y, w, h) => [x / S, y / S, w / S, h / S];
const NAMES = ['plain', 'stop', 'giveway', 'priority', 'oneway', 'noentry', 'crossing', 'noparking', 'pedzone', 'roundabout', 'v30', 'v40', 'v50', 'v60', 'v20', 'v10', 'deadend', 'bus', 'parking', 'timetable', 'flagHR', 'flagEU', 'flagRI', 'bothways', 'nostopping', 'shutter', 'corrugated', 'novine', 'recycle', 'v70'];
const cell = i => [(i % 10) * C, Math.floor(i / 10) * C];
/** uv rectangle of a sign cell (inset by a pixel) */
export const signUV = n => { const [x, y] = cell(NAMES.indexOf(n)); return R(x + 2, y + 2, C - 4, C - 4); };
/** offset to add to the uv of the first cell */
export const signOff = n => { const [x, y] = cell(NAMES.indexOf(n)); return [x / S, y / S]; };
const PW = 256, PH = 48, PY = 576, BW = 340, BH = 240, BY = 1488, OW = 408, OH = 300, OY = 1728;
export const plateUV = R(3, PY + 2, PW - 6, PH - 4), plateOff = i => [(i % 8) * PW / S, Math.floor(i / 8) * PH / S], PLATES = 152;
export const boardUV = R(2, BY + 2, BW - 4, BH - 4), boardOff = i => [i * BW / S, 0];
export const posterUV = R(2, OY + 2, OW - 4, OH - 4), posterOff = i => [i * OW / S, 0], POSTERS = 5;

const RED = '#c4161c', BLUE = '#0b4ea2', WHITE = '#f4f4f0', BLACK = '#141414', F = '"Arial Narrow", Arial, sans-serif';
export const makeAtlas = (ctx, streetNames, boards) => sliced(ctx, steps(ctx, streetNames, boards));
function* steps(ctx, streetNames, boards) {
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  const poly = (p, col) => { g.fillStyle = col; g.beginPath(); p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](q[0], q[1])); g.closePath(); g.fill(); };
  const disc = (r, col, x = 96, y = 96) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const sq = (m, col, r = 12) => { g.fillStyle = col; g.beginPath(); g.roundRect(m, m, C - 2 * m, C - 2 * m, r); g.fill(); };
  const text = (t, x, y, size, col, max = 180, w = 'bold') => { g.font = `${w} ${size}px ${F}`; g.fillStyle = col; g.fillText(t, x, y, max); };
  const tri = (k, up) => up ? [[96, 96 - 84 * k], [96 + 88 * k, 96 + 70 * k], [96 - 88 * k, 96 + 70 * k]] : [[96, 96 + 84 * k], [96 - 88 * k, 96 - 70 * k], [96 + 88 * k, 96 - 70 * k]];
  const arrow = (x0, y0, x1, y1, w, h, col) => { const a = Math.atan2(y1 - y0, x1 - x0); g.save(); g.translate(x1, y1); g.rotate(a); const L = Math.hypot(x1 - x0, y1 - y0); g.fillStyle = col; g.fillRect(-L, -w / 2, L - h * 0.8, w); g.beginPath(); g.moveTo(0, 0); g.lineTo(-h, -h * 0.75); g.lineTo(-h, h * 0.75); g.fill(); g.restore(); };
  const man = (x, y, k, col) => { g.save(); g.translate(x, y); g.scale(k, k); g.fillStyle = g.strokeStyle = col; g.beginPath(); g.arc(0, -34, 9, 0, 7); g.fill(); g.lineCap = 'round'; g.lineWidth = 13; g.beginPath(); g.moveTo(0, -18); g.lineTo(-1, 6); g.stroke(); g.lineWidth = 9; g.beginPath(); g.moveTo(-1, 6); g.lineTo(13, 24); g.lineTo(16, 42); g.moveTo(-1, 6); g.lineTo(-9, 24); g.lineTo(-20, 38); g.stroke(); g.lineWidth = 7; g.beginPath(); g.moveTo(0, -17); g.lineTo(17, -3); g.moveTo(0, -17); g.lineTo(-15, 0); g.stroke(); g.restore(); };
  const ringArrows = (r, col, w) => { for (let k = 0; k < 3; k++) { g.save(); g.translate(96, 96); g.rotate(k * 2.094); g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, -0.2, -1.75, true); g.stroke(); const a = -1.75; g.translate(Math.cos(a) * r, Math.sin(a) * r); g.rotate(a - Math.PI / 2); g.fillStyle = col; g.beginPath(); g.moveTo(w * 1.1, 0); g.lineTo(-w * 0.4, -w); g.lineTo(-w * 0.4, w); g.fill(); g.restore(); } };
  const speed = v => { disc(90, WHITE); disc(88, RED); disc(65, WHITE); text(v, 96, 101, 82, BLACK, 110); };
  const D = {
    plain() { g.fillStyle = '#fff'; g.fillRect(0, 0, C, C); for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${i % 2 ? '70,60,50' : '255,255,255'},${rnd() * 0.05})`; g.fillRect(rnd() * C, rnd() * C, 2 + rnd() * 30, 1 + rnd() * 5); } const l = g.createLinearGradient(0, 0, 0, C); l.addColorStop(0, 'rgba(60,50,40,.10)'); l.addColorStop(0.12, 'rgba(60,50,40,0)'); l.addColorStop(0.75, 'rgba(60,50,40,0)'); l.addColorStop(1, 'rgba(50,42,34,.28)'); g.fillStyle = l; g.fillRect(0, 0, C, C); },
    stop() { const o = (r, col) => poly([...Array(8)].map((_, i) => [96 + r * Math.cos((i + 0.5) * Math.PI / 4), 96 + r * Math.sin((i + 0.5) * Math.PI / 4)]), col); o(95, WHITE); o(89, RED); text('STOP', 96, 101, 70, WHITE, 150); },
    giveway() { poly(tri(1.06, false), WHITE); poly(tri(1.02, false), RED); g.translate(0, -5); poly(tri(0.66, false), WHITE); },
    priority() { const d = (r, col) => poly([[96, 96 - r], [96 + r, 96], [96, 96 + r], [96 - r, 96]], col); d(94, BLACK); d(91, WHITE); d(64, '#f2b705'); },
    oneway() { sq(3, WHITE); sq(8, BLUE); arrow(96, 170, 96, 24, 34, 58, WHITE); },
    noentry() { disc(91, WHITE); disc(88, RED); g.fillStyle = WHITE; g.fillRect(30, 80, 132, 32); },
    crossing() { sq(3, WHITE); sq(8, BLUE); poly([[96, 20], [172, 158], [20, 158]], WHITE); man(97, 104, 0.95, BLACK); g.fillStyle = BLACK; for (let i = 0; i < 5; i++) g.fillRect(42 + i * 23, 148, 13, 7); },
    noparking() { disc(91, WHITE); disc(89, RED); disc(68, BLUE); g.strokeStyle = RED; g.lineWidth = 19; g.beginPath(); g.moveTo(48, 48); g.lineTo(144, 144); g.stroke(); },
    pedzone() { sq(3, WHITE); sq(8, BLUE); man(76, 84, 1.25, WHITE); man(128, 104, 0.8, WHITE); g.fillStyle = WHITE; g.fillRect(14, 146, 164, 32); text('PJEŠAČKA ZONA', 96, 163, 23, BLACK, 156); },
    roundabout() { disc(91, WHITE); disc(88, BLUE); ringArrows(47, WHITE, 17); },
    v10() { speed('10'); }, v20() { speed('20'); }, v30() { speed('30'); }, v40() { speed('40'); }, v50() { speed('50'); }, v60() { speed('60'); }, v70() { speed('70'); },
    deadend() { sq(3, WHITE); sq(8, BLUE); g.fillStyle = WHITE; g.fillRect(80, 64, 32, 108); g.fillStyle = RED; g.fillRect(46, 32, 100, 34); g.strokeStyle = WHITE; g.lineWidth = 5; g.strokeRect(46, 32, 100, 34); },
    bus() { sq(3, WHITE); sq(8, BLUE); g.fillStyle = WHITE; g.fillRect(26, 26, 140, 140); g.fillStyle = BLACK; g.beginPath(); g.roundRect(42, 56, 108, 72, 9); g.fill(); g.fillStyle = WHITE; for (let i = 0; i < 4; i++) g.fillRect(50 + i * 24, 64, 19, 25); disc(12, BLACK, 66, 130); disc(12, BLACK, 126, 130); disc(5, WHITE, 66, 130); disc(5, WHITE, 126, 130); },
    parking() { sq(3, WHITE); sq(8, BLUE); text('P', 96, 104, 150, WHITE); },
    timetable() { g.fillStyle = '#f6f6f2'; g.fillRect(0, 0, C, C); g.fillStyle = '#e3a812'; g.fillRect(0, 0, C, 30); text('VOZNI RED', 96, 17, 22, BLACK); g.fillStyle = '#333'; for (let y = 40; y < 184; y += 9) for (let x = 12; x < 178; x += 17) if ((x * 7 + y * 13) % 11 > 2) g.fillRect(x, y, 11, 4); g.fillStyle = 'rgba(11,78,162,.8)'; for (let x = 10; x < 180; x += 51) g.fillRect(x, 34, 2, 150); },
    flagHR() { g.fillStyle = '#d8131f'; g.fillRect(0, 0, C, 64); g.fillStyle = '#f7f7f7'; g.fillRect(0, 64, C, 64); g.fillStyle = '#17339b'; g.fillRect(0, 128, C, 64); for (let i = 0; i < 25; i++) { g.fillStyle = i % 2 ? '#f7f7f7' : '#d8131f'; g.fillRect(71 + (i % 5) * 10, 58 + Math.floor(i / 5) * 15, 10, 15); } g.strokeStyle = '#d8131f'; g.lineWidth = 2; g.strokeRect(70, 57, 52, 77); g.fillStyle = '#4aa3df'; for (let i = 0; i < 5; i++) g.fillRect(71 + i * 10, 44, 9, 12); },
    flagEU() { g.fillStyle = '#0a3a9a'; g.fillRect(0, 0, C, C); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; text('★', 96 + Math.cos(a) * 44, 96 + Math.sin(a) * 64, 26, '#ffd617'); } },
    flagRI() { g.fillStyle = '#a3122f'; g.fillRect(0, 0, C, 64); g.fillStyle = '#f2c21a'; g.fillRect(0, 64, C, 64); g.fillStyle = '#1d3f98'; g.fillRect(0, 128, C, 64); g.fillStyle = '#8e1027'; g.beginPath(); g.ellipse(96, 96, 21, 29, 0, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); },
    bothways() { disc(91, WHITE); disc(88, BLUE); for (const s of [-1, 1]) arrow(96 + s * 8, 52, 96 + s * 52, 138, 20, 40, WHITE); },
    nostopping() { disc(91, WHITE); disc(89, RED); disc(68, BLUE); g.strokeStyle = RED; g.lineWidth = 19; g.beginPath(); g.moveTo(48, 48); g.lineTo(144, 144); g.moveTo(144, 48); g.lineTo(48, 144); g.stroke(); },
    shutter() { for (let y = 0; y < C; y += 12) { const l = g.createLinearGradient(0, y, 0, y + 12); l.addColorStop(0, '#fff'); l.addColorStop(0.7, '#c9c9c9'); l.addColorStop(1, '#777'); g.fillStyle = l; g.fillRect(0, y, C, 12); } },
    corrugated() { for (let x = 0; x < C; x += 12) { const l = g.createLinearGradient(x, 0, x + 12, 0); l.addColorStop(0, '#fff'); l.addColorStop(0.4, '#f0f0f0'); l.addColorStop(0.55, '#8a8a8a'); l.addColorStop(0.9, '#b0b0b0'); l.addColorStop(1, '#fff'); g.fillStyle = l; g.fillRect(x, 0, 12.5, C); } for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(96,48,22,${rnd() * 0.35})`; const h = rnd() * 30; g.fillRect(rnd() * C, rnd() < 0.6 ? C - h : rnd() * C, 1 + rnd() * 5, h); } },
    novine() { g.fillStyle = '#1f4f63'; g.fillRect(0, 0, C, C); g.fillStyle = '#e9e2cf'; g.fillRect(0, 60, C, 4); g.fillRect(0, 128, C, 4); text('KIOSK', 96, 98, 58, '#f3ead2'); text('NOVINE · TISKOVINE', 96, 32, 20, '#f3ead2'); text('SLADOLED · PIĆE', 96, 160, 20, '#f3ead2'); },
    recycle() { g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, C, C); ringArrows(50, '#1c7c3a', 18); },
  };
  yield 1; yield* each(NAMES, (n, i) => { const [x, y] = cell(i); g.save(); g.beginPath(); g.rect(x, y, C, C); g.clip(); g.translate(x, y); D[n](); g.restore(); });
  // street name plates: blue enamel, white frame
  yield 2; yield* each(streetNames.slice(0, PLATES), (n, i) => {
    const x = (i % 8) * PW, y = PY + Math.floor(i / 8) * PH; g.fillStyle = WHITE; g.fillRect(x, y, PW, PH); g.fillStyle = '#123f8c'; g.fillRect(x + 5, y + 5, PW - 10, PH - 10); text(n.toLocaleUpperCase('hr'), x + PW / 2, y + PH / 2 + 2, n.length > 22 ? 21 : 26, WHITE, PW - 24);
  });
  // direction boards: rows of [arrow, text, background]
  const ARR = { '^': -Math.PI / 2, '<': Math.PI, '>': 0, '7': -Math.PI * 0.75, '9': -Math.PI / 4 }, BG = { b: ['#0b4ea2', WHITE], g: ['#0a7a3c', WHITE], y: ['#f2b705', BLACK], w: [WHITE, BLACK] };
  yield 3; yield* each(boards.slice(0, 6), (b, i) => {
    const h = BH / b.length; b.forEach(([a, t, bg], k) => {
      const y = BY + k * h, [B, T] = BG[bg]; g.fillStyle = T; g.fillRect(i * BW, y, BW, h); g.fillStyle = B; g.beginPath(); g.roundRect(i * BW + 4, y + 4, BW - 8, h - 8, 10); g.fill();
      const right = a === '>' || a === '9', ax = i * BW + (right ? BW - 42 : 42), ay = y + h / 2, L = 23, an = ARR[a]; arrow(ax - Math.cos(an) * L, ay - Math.sin(an) * L, ax + Math.cos(an) * L, ay + Math.sin(an) * L, 11, 25, T);
      g.textAlign = right ? 'right' : 'left'; text(t, i * BW + (right ? BW - 80 : 80), y + h / 2 + 3, Math.min(46, h * 0.62), T, BW - 96); g.textAlign = 'center';
    });
  });
  const post = [
    p => { const l = g.createLinearGradient(0, 0, p.w, p.h); l.addColorStop(0, '#5b1a8b'); l.addColorStop(1, '#e8345a'); g.fillStyle = l; g.fillRect(0, 0, p.w, p.h); for (let i = 0; i < 90; i++) { g.fillStyle = ['#ffd23f', '#3bceac', '#fff', '#ff8c42'][i % 4]; g.save(); g.translate(rnd() * p.w, rnd() * p.h); g.rotate(i); g.fillRect(0, 0, 9, 5); g.restore(); } g.fillStyle = '#ffd23f'; g.beginPath(); g.ellipse(204, 108, 92, 46, 0, 0, 7); g.fill(); g.fillStyle = '#2b0b45'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(204 + s * 40, 108, 24, 14, s * 0.25, 0, 7); g.fill(); } g.strokeStyle = '#3bceac'; g.lineWidth = 9; for (let k = -3; k < 4; k++) { g.beginPath(); g.moveTo(204 + k * 12, 68); g.quadraticCurveTo(204 + k * 26, 30, 204 + k * 38, 14); g.stroke(); } text('RIJEČKI KARNEVAL', 204, 206, 46, '#fff', 380); text('Budi što želiš · siječanj – veljača', 204, 254, 25, '#ffe9a8', 370, 'normal'); },
    p => { g.fillStyle = '#efe3cc'; g.fillRect(0, 0, p.w, p.h); g.strokeStyle = '#b98a2d'; g.lineWidth = 7; g.strokeRect(12, 12, p.w - 24, p.h - 24); g.fillStyle = '#c9982f'; g.beginPath(); g.ellipse(100, 150, 58, 88, 0, 0, 7); g.fill(); g.fillStyle = '#18181c'; g.beginPath(); g.ellipse(100, 166, 37, 46, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(100, 112, 46, 29, 0, 0, 7); g.fill(); g.fillStyle = '#c4161c'; for (let k = -2; k < 3; k++) disc(4, k % 2 ? '#c9982f' : '#c4161c', 100 + k * 16, 112 + Math.abs(k) * 3); g.fillStyle = '#c9982f'; g.beginPath(); g.arc(100, 52, 11, 0, 7); g.fill(); text('MORČIĆ', 280, 118, 60, '#1d2a44', 220); text('nakit s pričom', 280, 172, 30, '#1d2a44', 210, 'italic'); text('Muzejska izložba · Rijeka', 280, 222, 20, '#6b5a35', 210, 'normal'); },
    p => { const l = g.createLinearGradient(0, 0, 0, p.h); l.addColorStop(0, '#ffcf6b'); l.addColorStop(0.45, '#ff8a5c'); l.addColorStop(0.46, '#1a7fa8'); l.addColorStop(1, '#0b3f63'); g.fillStyle = l; g.fillRect(0, 0, p.w, p.h); disc(42, '#fff3c4', 300, 104); poly([[0, 138], [70, 98], [130, 122], [200, 84], [270, 138]], '#54618f'); poly([[90, 190], [178, 190], [160, 214], [104, 214]], '#fff'); poly([[134, 184], [134, 66], [184, 178]], '#fff'); poly([[128, 184], [128, 90], [96, 178]], '#f1e3cf'); text('KVARNER', 282, 218, 58, '#fff', 220); text('more koje te zove', 282, 262, 28, '#dff4ff', 220, 'italic'); },
    p => { g.fillStyle = '#15324a'; g.fillRect(0, 0, p.w, p.h); for (let i = 0; i < 60; i++) disc(rnd() * 1.6 + 0.4, '#fff', rnd() * p.w, rnd() * 160); g.fillStyle = '#e8b04b'; g.fillRect(70, 104, 50, 96); g.fillRect(120, 140, 130, 60); g.fillRect(250, 86, 64, 114); for (let k = 0; k < 9; k++) g.fillRect(70 + k * 29, k > 1 && k < 6 ? 130 : 92, 15, 14); g.fillStyle = '#15324a'; g.beginPath(); g.arc(185, 200, 20, Math.PI, 0); g.fill(); text('LJETO NA GRADINI', 204, 232, 42, '#fff', 370); text('glazba pod zvijezdama · Trsat', 204, 270, 25, '#ffd98a', 370, 'normal'); },
    p => { g.fillStyle = '#e9f3ee'; g.fillRect(0, 0, p.w, p.h); g.fillStyle = '#1f6e5a'; g.fillRect(0, 214, p.w, p.h); for (let k = 0; k < 3; k++) { const y = 54 + k * 54, x = 120 + k * 60; g.fillStyle = ['#5c87a8', '#7d9fb5', '#46718f'][k]; g.beginPath(); g.ellipse(x, y, 62, 17, 0, 0, 7); g.fill(); poly([[x + 52, y], [x + 90, y - 19], [x + 90, y + 19]], g.fillStyle); disc(4, '#111', x - 42, y - 3); } text('RIJEČKA TRŽNICA', 204, 246, 42, '#fff', 370); text('svježe svako jutro', 204, 280, 24, '#d3f0e4', 370, 'italic'); },
  ];
  yield 4; yield* each(post, (f, i) => { g.save(); g.beginPath(); g.rect(i * OW, OY, OW, OH); g.clip(); g.translate(i * OW, OY); f({ w: OW, h: OH }); g.restore(); });
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ctx.quality.aniso; t.generateMipmaps = true; sent(ctx, t); return t;
}
