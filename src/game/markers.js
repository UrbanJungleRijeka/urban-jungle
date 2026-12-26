// In-world guidance: a delivery bay painted on the asphalt in ochre, an enamel sign on a stem beside it, a soft column of light at night, parking bay outline, and the route ribbon.
// Two materials in all: the paint is lit and shaded like the road; everything else shares one shader with colour, kind and strength as vertex attributes, so a new mission never compiles anything.
import * as THREE from 'three';
import { sendNow } from '../core/free.js';
const PALACE = new THREE.Color('#f2b53c'), SEA = new THREE.Color('#3fb6c9'), RED = new THREE.Color('#e4573a'), WHITE = new THREE.Color('#f6eedd');
const ICONS = ['box', 'flag', 'stop', 'gate', 'euro', 'fuel', 'shop', 'pin'], OF = { job: 'euro', fuel: 'fuel', shop: 'shop', dest: 'pin', next: 'none' };
export const COLORS = { shop: RED, target: PALACE, next: WHITE, job: SEA, fuel: RED, dest: SEA };
const WORDS = ['DOSTAVA', 'GORIVO', 'GARAŽA', '#', ''], WORD = { job: 0, target: 0, fuel: 1, shop: 2, next: 3, dest: 4 }, BW = 2.7, BL = 5.6;
const BEAM = 1, BAY = 2, RIBBON = 3, ICON = 4, STEM = 5, H = 15;   // aM.x; aM.yzw = strength, and width + length of a bay (or the picture number of a sign)
const VERT = `attribute vec3 aC; attribute vec4 aM; varying vec2 vUv; varying vec3 vC; varying vec4 vM; varying float vD;
void main(){
  vUv = uv; vC = aC; vM = aM; vec4 w = modelMatrix * vec4( position, 1. ); vec3 o = modelMatrix[ 3 ].xyz; vec2 to = cameraPosition.xz - o.xz; vD = length( to );
  if ( aM.x > .5 && aM.x < 1.5 ) { // beam: a strip that always faces the camera and keeps a readable width from afar
    float k = clamp( vD / 70., 1., 5. ); vec2 n = to / max( vD, .01 ); w.xyz = o + vec3( -n.y, 0., n.x ) * position.x * k + vec3( 0., position.y * ( .6 + .4 * k ), 0. );
  }
  if ( aM.x > 3.5 ) { // sign and stem: face the camera, grow a little with distance, so that the pictogram stays readable
    float k = clamp( vD / 26., 1., 3.4 ); vec2 n = to / max( vD, .01 ); float top = 2.15 + .75 * k; w.xyz = o + ( aM.x < 4.5 ? vec3( n.y, 0., -n.x ) * position.x * k + vec3( 0., top + position.y * k, 0. ) : vec3( -n.y, 0., n.x ) * position.x * min( k, 2. ) + vec3( 0., position.y * ( top - .5 * k ), 0. ) );
  }
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = `uniform float t, s, e1, night; uniform sampler2D at; varying vec2 vUv; varying vec3 vC; varying vec4 vM; varying float vD;
void main(){
  float a = 0., add = 0., g = 1.2; vec3 col = vC; vec4 sg = texture2D( at, vec2( ( vUv.x + vM.z ) / 8., vUv.y ) );
  if ( vM.x > 3.5 ) { if ( vM.x < 4.5 ) { col = sg.rgb; g = 1.; a = sg.a; } else { col = vec3( .75, .77, .76 ); g = 1.; a = .9 * smoothstep( .5, .36, abs( vUv.x - .5 ) ); } a *= smoothstep( 3.5, 7.5, vD ); col *= mix( 1., .5, night ); }
  else
  if ( vM.x < 1.5 ) { float x = vUv.x * 2. - 1., k = 1. - vUv.y; a = ( exp( -x * x * 4.5 ) - .011 ) * k * k * smoothstep( 0., .08, vUv.y ) * mix( .3 * smoothstep( 50., 100., vD ), .26 * smoothstep( 4., 14., vD ), night ); add = .55; }
  else if ( vM.x < 2.5 ) { vec2 d = min( vUv, 1. - vUv ) * vM.zw; float e = 1. - smoothstep( .12, .16, min( d.x, d.y ) ), c = step( .5, fract( ( vUv.y * vM.w + abs( vUv.x - .5 ) * vM.z ) * .8 + t * .6 ) ); a = max( e * .95, .16 + c * .26 ); }
  else { float e = smoothstep( 0., .14, vUv.x ) * smoothstep( 1., .86, vUv.x ), k = fract( ( vUv.y + abs( vUv.x - .5 ) * 1.1 ) / 4.5 - t * .35 ), c = smoothstep( 0., .05, k ) * smoothstep( .42, .36, k ), d = vUv.y - s; g = 1.15; a = e * ( .22 + .6 * c ) * smoothstep( 5., 16., d ) * ( 1. - smoothstep( 130., 230., d ) ) * ( 1. - smoothstep( e1 - 2., e1, vUv.y ) ); }
  a *= vM.y; if ( a < .003 ) discard; gl_FragColor = vec4( col * g, a );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4( gl_FragColor.rgb * a, a * ( 1. - add ) );
}`;

/** eight enamel signs in the language of Croatian information signs: blue plate, white rim, white pictogram */
function atlas() {
  const S = 128, c = document.createElement('canvas'); c.width = S * 8; c.height = S; const g = c.getContext('2d'); g.lineJoin = g.lineCap = 'round';
  const plate = (i, bg, f) => { g.save(); g.translate(i * S, 0); const r = (k, q) => { g.beginPath(); g.roundRect(k, k, S - 2 * k, S - 2 * k, q); }; r(5, 17); g.fillStyle = '#0d2558'; g.fill(); r(8, 15); g.fillStyle = '#fff'; g.fill(); r(14, 11); const q = g.createLinearGradient(0, 0, S * 0.6, S); q.addColorStop(0, bg[0]); q.addColorStop(1, bg[1]); g.fillStyle = q; g.fill(); g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 8; f(); g.restore(); };
  const B = ['#2a62c4', '#123a8c'], R = ['#cf3f27', '#8f2413'], line = (...p) => { g.beginPath(); p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](q[0], q[1])); g.stroke(); };
  plate(0, B, () => { g.beginPath(); g.roundRect(34, 42, 60, 50, 4); g.fill(); g.fillStyle = B[1]; g.fillRect(58, 42, 12, 22); g.fillStyle = '#fff'; line([40, 42], [48, 30], [80, 30], [88, 42]); });
  plate(1, B, () => { line([42, 28], [42, 102]); g.fillRect(46, 30, 46, 36); g.fillStyle = B[1]; for (const [x, y] of [[0, 0], [2, 0], [1, 1], [3, 1], [0, 2], [2, 2]]) g.fillRect(46 + x * 11.5, 30 + y * 12, 11.5, 12); });
  plate(2, B, () => { g.beginPath(); g.arc(64, 64, 31, 0, 7); g.lineWidth = 9; g.stroke(); g.beginPath(); g.arc(64, 64, 11, 0, 7); g.fill(); });
  plate(3, B, () => { g.lineWidth = 12; line([34, 78], [64, 48], [94, 78]); line([34, 100], [64, 70], [94, 100]); });
  plate(4, B, () => { g.lineWidth = 11; g.beginPath(); g.arc(70, 64, 27, 0.75, Math.PI * 2 - 0.75); g.stroke(); line([32, 56], [68, 56]); line([32, 73], [66, 73]); });
  plate(5, R, () => { g.fillRect(38, 32, 34, 66); g.fillStyle = R[1]; g.fillRect(45, 40, 20, 17); g.fillStyle = '#fff'; g.lineWidth = 7; line([76, 44], [88, 56], [88, 84]); line([88, 84], [78, 88], [76, 66]); });
  plate(6, R, () => { g.lineWidth = 15; line([44, 88], [76, 54]); g.lineWidth = 11; g.beginPath(); g.arc(82, 46, 16, -0.3, Math.PI * 1.35); g.stroke(); });
  plate(7, B, () => { g.beginPath(); g.arc(64, 54, 23, 0, 7); g.fill(); g.beginPath(); g.moveTo(44, 65); g.lineTo(64, 100); g.lineTo(84, 65); g.fill(); g.fillStyle = B[1]; g.beginPath(); g.arc(64, 54, 9, 0, 7); g.fill(); });
  const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 4; x.generateMipmaps = true; return x;
}

/** road paint, one bay per word: ochre outline, elongated letters as on real loading bays, worn by tyres */
function bays() {
  const S = 256, H = 530, n = WORDS.length, c = document.createElement('canvas'); c.width = S * n; c.height = H; const g = c.getContext('2d'), INK = '#e2a32c'; let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  WORDS.forEach((w, i) => {
    g.save(); g.beginPath(); g.rect(i * S, 0, S, H); g.clip(); g.translate(i * S, 0); g.fillStyle = g.strokeStyle = INK;
    if (w === '#') { g.fillStyle = '#eba92b'; for (let a = 0; a < 12; a++) for (let b = 0; b < 3; b++) if ((a + b) % 2) g.fillRect(a * S / 12, b * H / 3, S / 12, H / 3); } else { g.lineWidth = 12; g.strokeRect(12, 12, S - 24, H - 24); if (w) { g.translate(S / 2, H * 0.72); g.font = '700 46px Bahnschrift, "DIN Alternate", "Roboto Condensed", "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.scale(Math.min(1, 196 / Math.max(1, g.measureText(w).width)), 2.5); g.fillText(w, 0, 0); } }
    g.restore();
  });
  g.globalCompositeOperation = 'destination-out'; for (let k = 0; k < 2600; k++) { const x = R() * c.width, y = R() * H, r = 0.4 + R() * R() * 3.2; g.globalAlpha = 0.25 + 0.6 * R(); g.beginPath(); g.ellipse(x, y, r, r * (1 + 2 * R()), 0, 0, 7); g.fill(); } g.globalAlpha = 0.16; for (let i = 0; i < n; i++) for (const q of [0.24, 0.76]) g.fillRect(i * S + S * q - 20, 0, 40, H); // two wheel tracks
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export class Markers {
  constructor(ctx) {
    this.ctx = ctx; this.group = new THREE.Group(); this.group.name = 'markers'; ctx.scene.add(this.group); this.list = [];
    this.u = { t: { value: 0 }, s: { value: 0 }, e1: { value: 1e6 }, at: { value: sendNow(ctx.renderer, atlas()) }, night: ctx.shared?.uNight ?? { value: 0 } };
    const paint = sendNow(ctx.renderer, bays()); this.paint = new THREE.MeshStandardMaterial({ map: paint, transparent: true, roughness: 0.78, metalness: 0, emissive: 0xffffff, emissiveMap: paint, emissiveIntensity: 0.05, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this._ribbon(); const g = new THREE.PlaneGeometry(0.01, 0.01), m = this.warm = new THREE.Mesh(g, this.paint); m.receiveShadow = true; m.visible = false; m.position.y = -50; this.group.add(m); // hidden, so that the loading screen compiles the paint
  }
  y(x, z, hint) { const o = this._o ??= {}; this.ctx.ground.sample(x, z, hint ?? 1e4, o); return o.water ? (hint ?? 0) : o.y; }
  _geo(p, u, ix, c, kind, dim = 1, w = 0, l = 0) {
    const n = p.length / 3, C = new Float32Array(n * 3), M = new Float32Array(n * 4); for (let i = 0; i < n; i++) { C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; M[i * 4] = kind; M[i * 4 + 1] = dim; M[i * 4 + 2] = w; M[i * 4 + 3] = l; }
    const g = new THREE.BufferGeometry(), F = (k, a, s) => g.setAttribute(k, new THREE.BufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), s)); F('position', p, 3); F('uv', u, 2); F('aC', C, 3); F('aM', M, 4); g.setIndex(ix); return g;
  }
  _mesh(geo, order) { const m = new THREE.Mesh(geo, this.mat); m.renderOrder = order; m.castShadow = m.receiveShadow = false; return m; }
  _beam(c, dim) { const g = this._geo([-1.3, 0, 0, 1.3, 0, 0, -1.3, H, 0, 1.3, H, 0], [0, 0, 1, 0, 0, 1, 1, 1], [0, 1, 2, 2, 1, 3], c, BEAM, dim); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H, 0), H * 2.6); return g; }
  _sign(i, dim) { const w = 0.74, g = this._geo([-w, -w, 0, w, -w, 0, -w, w, 0, w, w, 0], [0, 0, 1, 0, 0, 1, 1, 1], [0, 1, 2, 2, 1, 3], WHITE, ICON, Math.max(dim, 0.96), i); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), 7); return g; }
  _stem(dim) { const w = 0.05, g = this._geo([-w, 0, 0, w, 0, 0, -w, 1, 0, w, 1, 0], [0, 0, 1, 0, 0, 1, 1, 1], [0, 1, 2, 2, 1, 3], WHITE, STEM, Math.max(dim, 0.9)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 6); return g; }
  _put(g, x, y, z, r, ...own) { g.position.set(x, y, z); if (own.length) g.add(...own); this.group.add(g); const m = { g, x, y, z, r, own }; this.list.push(m); return m; }
  /** opts {x,y,z,r,kind,dim}; r is the trigger radius, the drawn ring stays inside one lane or so */
  add({ x, y, z, heading = 0, r = 4, kind = 'target', dim = 1, icon = OF[kind] ?? 'flag' }) {
    const ico = ICONS.indexOf(icon), c = kind === 'job' || kind === 'dest' ? PALACE : COLORS[kind] ?? PALACE, gate = icon === 'gate' || kind === 'next', g = new THREE.Group(), own = icon === 'none' && !gate ? [] : [this._bay(x, y, z, heading, gate ? 3 : WORD[kind] ?? 0), this._mesh(this._beam(c, dim), 6)];
    // the sign stands at the front right corner, beside the lane, not where the car has to stop
    const post = []; if (ico >= 0) { const a = heading * Math.PI / 180, rt = BW / 2 + 0.55, fw = gate ? 0 : BL / 2 - 0.3, px = Math.cos(a) * rt + Math.sin(a) * fw, pz = Math.sin(a) * rt - Math.cos(a) * fw, py = this.y(x + px, z + pz, y + 1) - y; for (const [q, o] of [[this._sign(ico, 1), 8], [this._stem(1), 7]]) { const m = this._mesh(q, o); m.position.set(px, py, pz); post.push(m); } }
    return this._put(g, x, y, z, r, ...own, ...post);
  }
  /** painted bay (or the chequered strip of a checkpoint), draped over the road; w = word number */
  _bay(x, y, z, heading, w) {
    const gate = w === 3, W = gate ? 3.4 : BW, L = gate ? 1.5 : BL, a = -heading * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), M = 4, N = gate ? 2 : 10, p = [], u = [], ix = []; for (let j = 0; j <= N; j++) for (let i = 0; i <= M; i++) { const lx = (i / M - 0.5) * W, lz = (0.5 - j / N) * L, wx = lx * ca + lz * sa, wz = -lx * sa + lz * ca; p.push(wx, this.y(x + wx, z + wz, y + 1) - y + 0.035, wz); u.push((w + 0.004 + i / M * 0.992) / WORDS.length, j / N); }
    for (let j = 0; j < N; j++) for (let i = 0; i < M; i++) { const q = j * (M + 1) + i; ix.push(q, q + 1, q + M + 1, q + 1, q + M + 2, q + M + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals(); const m = new THREE.Mesh(g, this.paint); m.receiveShadow = true; m.renderOrder = 3; return m;
  }
  /** rectangle on the ground, e.g. parking bay: heading in degrees, w x l metres */
  bay({ x, y, z, heading, w, l, kind = 'target' }) {
    const a = -heading * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), p = [], u = [], ix = [], N = 8, M = 4; for (let j = 0; j <= N; j++) for (let i = 0; i <= M; i++) { const lx = (i / M - .5) * w, lz = (j / N - .5) * l, wx = lx * ca + lz * sa, wz = -lx * sa + lz * ca; p.push(wx, this.y(x + wx, z + wz, y + 1) - y + 0.05, wz); u.push(i / M, j / N); }
    for (let j = 0; j < N; j++) for (let i = 0; i < M; i++) { const q = j * (M + 1) + i; ix.push(q, q + M + 1, q + 1, q + 1, q + M + 1, q + M + 2); } const fr = heading * Math.PI / 180, post = [[this._sign(2, 1), 8], [this._stem(1), 7]].map(([q, o]) => { const m = this._mesh(q, o); m.position.set(Math.sin(fr) * (l / 2 + 0.4), 0, -Math.cos(fr) * (l / 2 + 0.4)); return m; }); return this._put(new THREE.Group(), x, y, z, 3, this._mesh(this._geo(p, u, ix, COLORS[kind], BAY, 1, w, l), 4), ...post); // the sign at the head of the bay shows from afar which one it is
  }
  remove(m) { if (!m) return; const i = this.list.indexOf(m); if (i < 0) return; this.list.splice(i, 1); this.group.remove(m.g); m.own.forEach(o => o.geometry.dispose()); }
  clear() { [...this.list].forEach(m => this.remove(m)); }

  // ---- route ribbon: fixed buffers, refilled as the car advances. Always in the scene, so the shared shader compiles during loading.
  _ribbon() {
    const N = this.N = 110; this.pos = new Float32Array(N * 9); this.uv = new Float32Array(N * 6); const ix = []; for (let i = 0; i < N - 1; i++) for (let k = 0; k < 2; k++) { const q = i * 3 + k; ix.push(q, q + 1, q + 3, q + 3, q + 1, q + 4); }
    const g = this.rg = this._geo(this.pos, this.uv, ix, PALACE, RIBBON); g.attributes.position.setUsage(THREE.DynamicDrawUsage); g.attributes.uv.setUsage(THREE.DynamicDrawUsage);
    this.rib = this._mesh(g, 2); this.rib.frustumCulled = false; this.rib.visible = false; this.group.add(this.rib); this.route = null; this.at = -99;
  }
  setRoute(r) { this.route = r; this.at = -99; this.rib.visible = !!r; }
  _fill(i0) {
    const r = this.route, N = this.N, W = 0.55, ground = this.ctx.ground; this.at = i0; let j = 0; const ox = r.p[i0 * 3], oy = r.p[i0 * 3 + 1], oz = r.p[i0 * 3 + 2]; this.rib.position.set(ox, oy, oz);
    for (let k = 0; k < N; k++) {
      const i = Math.min(r.n - 1, i0 + k), a = Math.max(0, i - 1), b = Math.min(r.n - 1, i + 1), dx = r.p[b * 3] - r.p[a * 3], dz = r.p[b * 3 + 2] - r.p[a * 3 + 2], l = Math.hypot(dx, dz) || 1, x = r.p[i * 3], z = r.p[i * 3 + 2], y = r.p[i * 3 + 1];
      for (const o of [-1, 0, 1]) { const px = x - dz / l * o * W, pz = z + dx / l * o * W, h = r.deck[i] ? y : ground.heightAt(px, pz); this.pos[j * 3] = px - ox; this.pos[j * 3 + 1] = (Math.abs(h - y) > 1.5 ? y : h) - oy + 0.06; this.pos[j * 3 + 2] = pz - oz; this.uv[j * 2] = (o + 1) / 2; this.uv[j * 2 + 1] = i * r.step; j++; }
    }
    this.rg.attributes.position.needsUpdate = this.rg.attributes.uv.needsUpdate = true; this.u.e1.value = r.length - 3;
  }
  update(dt, v, show) {
    this.u.t.value = (this.u.t.value + dt) % 1000; if (this.route && show) { this.rib.visible = true; const i = Math.max(0, this.route.i - 3); if (Math.abs(i - this.at) >= 4) this._fill(i); this.u.s.value = this.route.i * this.route.step; } else this.rib.visible = false;
  }
}
