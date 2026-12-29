// Street lamps outside the handmade centre, and the lit air under every tall lamp. Not on phones.
//  * The light on the ground: two more layers of the map in ambient.js, a window that follows the camera. Layer 4 is colour and height of the lamps (as layer 1 of the centre),
//    layer 5 the way to them (xz / height) and the ground they stand on, which keeps a lamp from lighting the road below its bridge or the tunnel below its hill.
//    Every lamp is a splat, houses throw their shadow. It is drawn again in small steps when the camera has moved on; by day never.
//  * The heads: one sprite per lamp, as 'props:lampglow' in the centre, and a glowing pane below the lamps that were noted from photos (fixtures.js has its own).
//  * The air: one upright card per lamp that shows how much of the cone of light the eye looks through.
// All cards and sprites lie on the card from the start, the vertex shader drops those far away: nothing is sorted or uploaded while driving.
import * as THREE from 'three';
import { lampTint } from './lightmap.js';

const TILE = 384, MOVE = 110, JUMP = 420, TALL = 5.4, { clamp } = THREE.MathUtils;
const lum = c => c[0] * 0.25 + c[1] * 0.6 + c[2] * 0.15, kindOf = up => up < 4.15 ? 'park' : up < TALL ? 'ornate' : 'street'; // the same steps as in lightmap.js
/** the air takes its share of a light, as in fog.js */
const HAZE = 'float haze( float d ) { return exp( -3.9 * d * d / ( d + 14.0 ) / uVis ); }';
const CARD = [-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], TWO = [0, 1, 2, 0, 2, 3];

export function createLamps(ctx, amb) {
  const { renderer, scene, shared, quality } = ctx, { pass, mk, can, nx, nz } = amb.kit, STEP = quality.name === 'low' ? 3 : 2.5, W = nx * STEP, H = nz * STEP, HF = THREE.HalfFloatType, reg = amb.u.ujReg.value, post = quality.post;
  const m = ctx.city.meta, group = new THREE.Group(); group.name = 'lamps'; group.visible = false;
  const u = { uNight: shared.uNight, uVis: { value: 20000 }, uAir: { value: 1 } }, E = `vec2( ${W.toFixed(1)}, ${H.toFixed(1)} )`;
  let L = null, bins = new Map(), centre = null, region = null, making = null, job = null;
  const at = new THREE.Vector2(1e9, 0), info = { lamps: 0, centre: 0, drawn: 0, redraws: 0, ms: 0 };

  // ---- what stands where. One lamp: x, y, z of its light, height over the ground, direction of its arm, colour, 1 = needs a pane
  function* collect() {
    const X = ctx.mods.expansion?.stream?.layers, S = 11, out = [];
    let n = 0; for (const list of [X?.fixtures?.lamps?.(), X?.observed?.lamps?.()]) for (const l of list ?? []) { if (!(n++ & 15)) yield; const up = l.y - l.ground; out.push(l.x, l.y, l.z, up, l.dx, l.dz, ...lampTint(l.x, l.z, kindOf(up)), l.pane ? 1 : 0, 0); }
    region = new Float32Array(out); yield;
    const near = []; for (let i = 0; i < region.length; i += S) near.push(region[i], region[i + 1], region[i + 2], region[i + 3], region[i + 6], region[i + 7], region[i + 8], 1);
    const heads = scene.getObjectByName('props:lampglow')?.geometry.attributes, p = heads?.position.array ?? [], own = [];
    for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2], up = y - Math.max(0, ctx.ground.heightAt(x, z)), c = lampTint(x, z, kindOf(up)); own.push(x, y, z, up, 0, 0, ...c, 0, 0);
      if (Math.min(x - m.x0, m.x1 - x, z - m.z0, m.z1 - z) < 60) near.push(x, y, z, up, ...c, 0); } // the lamps of the centre at its edge light the road beyond it too
    L = near; for (let i = 0; i < L.length; i += 8) { const k = Math.floor(L[i] / TILE) + ',' + Math.floor(L[i + 2] / TILE); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(i); }
    centre = { own: new Float32Array(own), on: heads?.aOn ?? null }; info.lamps = region.length / S; info.centre = own.length / S; yield;
    show(region, null); yield; show(centre.own, centre.on); yield; map(); scene.add(group); group.updateMatrixWorld(true);
  }

  // ---- heads and lit air
  const cards = (a, on, pick, vs, fs, name, order) => {
    const S = 11, rows = []; for (let i = 0; i < a.length; i += S) if (pick(a, i)) rows.push(i); if (!rows.length) return;
    const d = new Float32Array(rows.length * S), lit = new Float32Array(rows.length).fill(1); rows.forEach((r, k) => d.set(a.subarray(r, r + S), k * S));
    const g = new THREE.InstancedBufferGeometry(), b = new THREE.InstancedInterleavedBuffer(d, S), lamp = new THREE.InstancedBufferAttribute(lit, 1); g.setAttribute('position', new THREE.Float32BufferAttribute(CARD, 3)); g.setIndex(TWO);
    g.setAttribute('aP', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('aD', new THREE.InterleavedBufferAttribute(b, 2, 4)); g.setAttribute('aC', new THREE.InterleavedBufferAttribute(b, 3, 6)); g.setAttribute('aOn', lamp); g.instanceCount = rows.length;
    const o = new THREE.Mesh(g, new THREE.ShaderMaterial({ name, uniforms: u, vertexShader: 'attribute vec4 aP; attribute vec2 aD; attribute vec3 aC; attribute float aOn; uniform float uNight, uVis, uAir; ' + HAZE + vs, fragmentShader: fs, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })); o.name = name; o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = order; group.add(o);
    if (on) { let seen = -1; o.onBeforeRender = () => { if (on.version === seen) return; seen = on.version; rows.forEach((r, k) => { lit[k] = on.getX(r / S); }); lamp.needsUpdate = true; }; } // a lamp that was knocked over is dark
  };
  const GONE = 'gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );';
  function show(a, on) {
    // The cone, seen from the side: an upright card through the pole that turns to the eye. How long the ray runs inside the cone, over the square of the way from the lamp, is all that matters.
    // It has faded before it meets the ground or the eye, so there is no edge where it cuts through things.
    cards(a, on, (q, i) => q[i + 3] >= TALL, `varying vec3 vC; varying vec3 vQ; void main(){ vec2 d = aP.xz - cameraPosition.xz; float h = min( aP.w, 11.0 ), D = max( length( d ), 0.01 ), far = distance( aP.xyz, cameraPosition );
        float k = uNight * aOn * uAir * smoothstep( 330.0, 150.0, far ) * smoothstep( 2.5, 11.0, D ) * smoothstep( 0.2, 0.62, D / far ) * haze( far ); if ( k < 0.003 ) { ${GONE} return; }
        vQ = vec3( position.x * ( 0.45 + 0.74 * h ), position.y * h, h ); vC = aC * k; vec2 s = vec2( -d.y, d.x ) / D * vQ.x; gl_Position = projectionMatrix * viewMatrix * vec4( aP.x + s.x, aP.y + 0.05 - vQ.y, aP.z + s.y, 1.0 ); }`,
      `varying vec3 vC; varying vec3 vQ; void main(){ float v = vQ.y, r = 0.16 + 0.70 * v, s = vQ.x / r, c = max( 1.0 - s * s, 0.0 ); // the rim is soft, and softer further down
        float a = c * c * sqrt( c ) * ( 0.35 + r ) / ( ( v + 0.55 ) * ( v + 0.55 ) + 0.5 * vQ.x * vQ.x ) * smoothstep( 0.0, 0.25, v ) * smoothstep( vQ.z * 0.92, vQ.z * 0.25, v ); gl_FragColor = vec4( vC * a * ${post ? 0.095 : 0.19}, 1.0 ); }` /* without post.js nothing opens the eye afterwards */, 'svjetlo u zraku', 4);
    if (on) return; // the centre has sprites of its own (props.js), and no panes to add
    cards(a, null, (q, i) => q[i + 9] > 0, `varying vec3 vC; void main(){ float far = distance( aP.xyz, cameraPosition ); if ( far > 520.0 ) { ${GONE} return; } vC = aC * ( uNight * 7.0 * haze( far ) ); vec2 q = vec2( position.x * 0.27, ( position.y - 0.5 ) * 0.19 ); gl_Position = projectionMatrix * viewMatrix * vec4( aP.x + aD.x * q.x - aD.y * q.y, aP.y, aP.z + aD.y * q.x + aD.x * q.y, 1.0 ); }`,
      'varying vec3 vC; void main(){ gl_FragColor = vec4( vC, 1.0 ); }', 'stakla lampi', 3);
    // the sprite of the centre (props.js, environment.js), and it goes out softly before the last hills that are drawn
    const n = a.length / 11, g = new THREE.BufferGeometry(), b = new THREE.InterleavedBuffer(a, 11); g.setAttribute('position', new THREE.InterleavedBufferAttribute(b, 3, 0)); g.setAttribute('aC', new THREE.InterleavedBufferAttribute(b, 3, 6)); g.setDrawRange(0, n);
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({ name: 'sjaj lampi', uniforms: { ...u, uWet: shared.uWet }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: `attribute vec3 aC; uniform float uNight, uVis; varying vec3 vC; ${HAZE} void main(){ vec4 p = modelViewMatrix * vec4( position, 1.0 ); p.z += 0.4; gl_Position = projectionMatrix * p; float d = max( 1.0, -p.z );
        gl_PointSize = clamp( projectionMatrix[ 1 ][ 1 ] * ${post ? '870.0 / d, 3.5, 96.0' : '420.0 / d, 2.4, 46.0'} ); vC = aC * ( uNight * ( 0.35 + 0.65 * smoothstep( 25.0, 160.0, d ) ) * smoothstep( 3.0, 14.0, d ) * mix( 1.0, 0.45, smoothstep( 500.0, 1500.0, d ) ) * smoothstep( ${(quality.far * 0.94).toFixed(1)}, ${(quality.far * 0.55).toFixed(1)}, d ) * haze( d ) ); }`,
      fragmentShader: post ? `uniform float uWet; varying vec3 vC; void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float d = length( p ), flare = exp( -abs( p.y ) * 42.0 - abs( p.x ) * 4.0 ), glow = ( 0.18 + uWet * 0.26 ) * exp( -d * 4.8 ), core = 3.1 * exp( -d * d * 110.0 );
        gl_FragColor = vec4( vC * ( core + glow + flare * 0.57 ) * ( 1.0 - smoothstep( 0.72, 1.0, d ) ), 1.0 ); }` : 'varying vec3 vC; void main(){ float d = length( gl_PointCoord * 2.0 - 1.0 ), a = max( 0.0, 1.0 - d ); gl_FragColor = vec4( vC * ( a * a * 0.5 + smoothstep( 0.35, 0.0, d ) * 0.8 ), 1.0 ); }' }));
    pts.name = 'sjaj lampi'; pts.frustumCulled = false; pts.matrixAutoUpdate = false; pts.renderOrder = 4; group.add(pts);
  }

  // ---- the light on the ground
  const cam = new THREE.Camera(), win = { value: new THREE.Vector2() }, roofs = new THREE.Scene(), rings = new Map(); let M = null;
  function map() {
    const rt = (format, count) => new THREE.WebGLRenderTarget(nx, nz, { type: HF, format, count, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), high = rt(THREE.RedFormat, 1), sum = rt(THREE.RGBAFormat, 2);
    const flat = `gl_Position = vec4( ( P - uWin ) / ${E} * 2.0 - 1.0, 0.0, 1.0 );`, add = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };
    const roof = new THREE.ShaderMaterial({ name: 'krovovi oko auta', side: THREE.DoubleSide, uniforms: { uWin: win }, ...add, blendEquation: THREE.MaxEquation, vertexShader: `uniform vec2 uWin; varying float vH; void main(){ vH = position.y; vec2 P = position.xz; ${flat} }`, fragmentShader: 'varying float vH; void main(){ gl_FragColor = vec4( vH, 0.0, 0.0, 1.0 ); }' });
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex(TWO); g.instanceCount = 0;
    // heights are counted from the ground below lamp and house: between the two the slope hardly matters. The shape of a pool is that of lightmap.js;
    // out here the lamps stand further apart, mostly on one side of the road, so theirs is wider
    const splat = new THREE.ShaderMaterial({ name: 'svjetlo lampi oko auta', glslVersion: THREE.GLSL3, uniforms: { uWin: win, uH: { value: high.texture } }, ...add, blendEquation: THREE.AddEquation,
      vertexShader: `in vec4 aP; in vec4 aC; in float aG; uniform vec2 uWin; out vec2 vQ; flat out vec4 vP, vC; flat out float vG; void main(){ vP = aP; vC = aC; vG = aG; vQ = aP.xz + position.xy * aP.w; vec2 P = vQ; ${flat} }`,
      fragmentShader: `precision highp float; in vec2 vQ; flat in vec4 vP, vC; flat in float vG; uniform vec2 uWin; uniform sampler2D uH; layout( location = 0 ) out vec4 oA; layout( location = 1 ) out vec4 oB;
        void main(){ vec2 o = vP.xz - vQ; float r = length( o ), h = max( vP.y, 0.8 ), open = 1.0; if ( r > vP.w ) discard;
          for ( int i = 1; i < 12; i ++ ) { float t = float( i ) / 12.0; if ( r * t > 2.4 && r * ( 1.0 - t ) > 1.7 ) { float q = textureLod( uH, ( mix( vQ, vP.xz, t ) - uWin ) / ${E}, 0.0 ).r; if ( q > 0.5 ) open = min( open, smoothstep( 1.0, -0.6, q - mix( 1.0, h, t ) ) ); } }
          float w = open * smoothstep( vP.w, vP.w * 0.55, r ) * 1.35 * h * h / ( ( r * r + h * h ) * ( r * r + h * h ) );
          w *= vC.w > 0.5 ? mix( 0.26, 1.9, smoothstep( 2.2 * h, 0.3 * h, r ) ) : vC.w > 0.1 ? mix( 0.12, 2.3, smoothstep( 5.0, 0.8, r ) ) : h > ${TALL} ? mix( 0.15, 2.10, smoothstep( 1.45 * h, 0.25 * h, r ) ) : 1.0;
          float l = w * dot( vC.rgb, vec3( 0.25, 0.6, 0.15 ) ); oA = vec4( vC.rgb * w, l * h ); oB = vec4( clamp( o / h, -6.0, 6.0 ) * l, vG * l, l ); }` });
    const lamp = new THREE.Mesh(g, splat), lamps = new THREE.Scene(); lamp.frustumCulled = false; lamps.add(lamp);
    // spots inside a house take the light of the street in front, so nothing darkens at the foot of a wall. The ground height is stored times its weight: between a lit and a dark spot it then keeps its value
    const near = `uniform sampler2D uA, uB, uH; void sums( out vec4 a, out vec4 b ) { a = b = vec4( 0.0 ); float w = 0.0; for ( int j = -1; j <= 1; j ++ ) for ( int i = -1; i <= 1; i ++ ) { vec2 q = vUv + vec2( i, j ) / vec2( ${nx}.0, ${nz}.0 ); float k = ( texture2D( uH, q ).r < 0.5 ? 1.0 : 0.02 ) * ( i == 0 ? 2.0 : 1.0 ) * ( j == 0 ? 2.0 : 1.0 ); a += k * texture2D( uA, q ); b += k * texture2D( uB, q ); w += k; } a /= w; b /= w; }`, U = { uA: { value: sum.textures[0] }, uB: { value: sum.textures[1] }, uH: { value: high.texture } };
    M = { high, sum, roof, g, lamps, one: mk(`${near} void main(){ vec4 a, b; sums( a, b ); gl_FragColor = vec4( a.rgb, a.a / max( dot( a.rgb, vec3( 0.25, 0.6, 0.15 ) ), 1e-5 ) ); }`, U), two: mk(`${near} void main(){ vec4 a, b; sums( a, b ); float p = b.w / ( b.w + 0.004 ); gl_FragColor = vec4( b.xy / max( b.w, 1e-6 ), b.z / max( b.w, 1e-6 ) * p, p ); }`, U) };
  }
  const draw = (target, what) => { const r = renderer, t = r.getRenderTarget(), a = r.autoClear, s = r.shadowMap.autoUpdate, k = r.getClearColor(new THREE.Color()), c = r.getClearAlpha(); r.shadowMap.autoUpdate = false; r.autoClear = false; r.setRenderTarget(target); r.setClearColor(0x000000, 0); r.clear(true, false, false); r.setClearColor(k, c); if (what.children.length) r.render(what, cam); r.setRenderTarget(t); r.autoClear = a; r.shadowMap.autoUpdate = s; };
  /** the outlines of the houses of one tile, flat, with their height */
  function* outlines(key) {
    const pos = [], idx = []; let n = 0;
    for (const row of ctx.mods.expansion?.stream?.layers.observed?.footprints?.(key) ?? []) {
      if (row.look?.gone) continue; if (!(++n & 7)) yield;
      const rs = row.slice(10).map(r => { const q = []; for (let i = 0; i < r.length; i += 2) q.push(new THREE.Vector2(r[i] / 10, r[i + 1] / 10)); return q; }); let f; try { f = THREE.ShapeUtils.triangulateShape(rs[0], rs.slice(1)); } catch { continue; }
      const o = pos.length / 3, h = row[2] / 10 + (row[4] ? row[7] / 25 : 0); for (const p of rs.flat()) pos.push(p.x, h, p.y); for (const t of f) idx.push(o + t[0], o + t[1], o + t[2]); // row[7]: height of a pitched roof, of which the ridge counts for a part
    }
    if (!idx.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const o = new THREE.Mesh(g, M.roof); o.frustumCulled = false; o.matrixAutoUpdate = false; return o;
  }
  /** the window around a new place. 'gpu' marks a step that should have its frame to itself */
  function* around(x, z) {
    const S = STEP * 4, x0 = Math.round((x - W / 2) / S) * S, z0 = Math.round((z - H / 2) / S) * S, want = new Set(), src = []; // whole steps of the grid, so that no pool shivers when the window moves
    for (let i = Math.floor(x0 / TILE) - 1; i <= Math.floor((x0 + W) / TILE) + 1; i++) for (let j = Math.floor(z0 / TILE) - 1; j <= Math.floor((z0 + H) / TILE) + 1; j++) {
      const k = i + ',' + j; want.add(k); if (!rings.has(k)) { rings.set(k, null); const o = yield* outlines(k); if (o) { rings.set(k, o); roofs.add(o); } yield; }
      for (const n of bins.get(k) ?? []) { const lx = L[n], y = L[n + 1], lz = L[n + 2], up = L[n + 3], c = [L[n + 4], L[n + 5], L[n + 6]], kind = kindOf(up), R = kind === 'street' ? 46 : 26; if (lx < x0 - R || lx > x0 + W + R || lz < z0 - R || lz > z0 + H + R) continue;
        const q = (kind === 'park' ? 34 : kind === 'ornate' ? 38 : 240 * clamp((up / 9) ** 2, 0.5, 2.2)) / lum(c); src.push(lx, up, lz, R, c[0] * q, c[1] * q, c[2] * q, kind === 'ornate' ? 0.25 : kind === 'street' ? L[n + 7] : 0, y - up); } // a mast needs the stronger lamp, a low one along a lane the weaker
    }
    for (const [k, o] of rings) if (!want.has(k)) { rings.delete(k); if (o) { roofs.remove(o); o.geometry.dispose(); } }
    yield; const { g } = M; g.attributes.aP?.data.dispose?.(); g.dispose(); const b = new THREE.InstancedInterleavedBuffer(new Float32Array(src.length ? src : 9), 9); g.setAttribute('aP', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('aC', new THREE.InterleavedBufferAttribute(b, 4, 4)); g.setAttribute('aG', new THREE.InterleavedBufferAttribute(b, 1, 8)); g.instanceCount = src.length / 9;
    while (!(can(M.lamps) && can(M.one) && can(M.two) && (!roofs.children.length || can(roofs)))) yield 'wait'; // never waits for the compiler
    win.value.set(x0, z0); draw(M.high, roofs); yield 'gpu'; draw(M.sum, M.lamps); yield 'gpu';
    pass(amb.map, M.one, false, 4); pass(amb.map, M.two, false, 5); reg.set(x0, z0, 1 / W, 1 / H); info.drawn = src.length / 9; info.redraws++; // both layers and their place in one frame
  }
  /** goes on with a job for about a millisecond, or to its end */
  const run = (gen, all) => { const end = performance.now() + 1; for (;;) { const r = gen.next(); if (r.done) return true; if (r.value === 'wait' || (!all && (r.value === 'gpu' || performance.now() > end))) return false; } };

  return {
    group, info, /** ahead of the first picture; a generator */ *prepare() { if (!L && !making && ctx.mods.props) yield* collect(); },
    /** force: everything now (start, teleport, new hour) */
    update(force) {
      const night = shared.uNight.value, on = night > 0.002; group.visible = on; if (!on) return;
      const t = performance.now(), all = ctx.auto && !ctx.params.has('run');
      if (!M) { if (!ctx.mods.props || !amb.light.ready) return; making ??= collect(); if (!run(making, all)) return; making = null; }
      const far = scene.fog?.far ?? 20000, mist = Math.min(1, 260 / far), c = ctx.camera.position; u.uVis.value = far; u.uAir.value = 1 + 0.9 * Math.max(shared.uWet.value * 0.6, shared.uRain.value) + 2.2 * mist;
      const g = Math.max(m.x0 - c.x, c.x - m.x1, m.z0 - c.z, c.z - m.z1); if (g < -600 || !region.length) return; // deep in the centre the lamps outside are only sprites
      const d = Math.hypot(c.x - at.x, c.z - at.y), jump = d > JUMP; if (jump && job) job = null;
      if (!job && (d > MOVE || (force && all && d > 1))) { job = around(c.x, c.z); at.set(c.x, c.z); }
      if (job && run(job, all || jump)) job = null; info.ms = performance.now() - t;
    },
  };
}
