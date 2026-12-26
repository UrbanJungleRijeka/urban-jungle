// Light that has already touched something: a 4-layer map of the whole city, read once or twice by every lit material (see ambient.js for how).
// layer 1: street lamps and shop windows: colour of the light arriving here, and how high its source hangs   (drawn once)
// layer 2: which way that source lies (xz / height), and which way the sky is open (xz)                       (drawn once)
// layer 3: sunlit facades around this spot: colour and strength of what they throw back; a: share of sunlit ground around it                       (again whenever the sun has moved)
// Layer 0 (sky visibility, wall height, ground, sunlit share) belongs to ambient.js. Everything is drawn on the GPU at load; nothing to bake.
import * as THREE from 'three';
import { whole } from './pieces.js';

const NIGHT = Object.values(import.meta.glob('../buildings/night.js', { eager: true }))[0]; // which shop is lit and which door has a globe: the same rule as the wall shader; also runs without it
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const LED = [1.0, 0.95, 0.87], WARM = [1.08, 0.84, 0.56], SODIUM = [1.07, 0.85, 0.60], TUBE = [1.18, 0.66, 0.24], NEUTRAL = [1, 0.92, 0.78];
/** colour of a street lamp (linear, luminance about 1): new LED on the main roads by the harbour, warm lanterns on Korzo and in parks, whole streets on the hill a little warmer */
export function lampTint(x, z, kind) {
  if (kind === 'ornate' || kind === 'park' || Math.hypot(x - 90, z + 10) < 170) return WARM; // the old town is warm throughout
  const h = hash(Math.floor((x + 40) / 170), Math.floor((z + 25) / 130)), hill = z < -190 || x > 420 || x < -760;
  return h < (hill ? 0.52 : 0.16) ? SODIUM : h < (hill ? 0.72 : 0.42) ? NEUTRAL : LED;
}
const SHOP = [[1, 0.8, 0.55], [1, 0.88, 0.7], [0.86, 0.96, 1.05], [1, 0.72, 0.42]];

export function createLightmap(ctx, A) {
  const { renderer, scene } = ctx, { X0, Z0, W, H, nx, nz, rH, map, pass, drawn, mk, can, STEP } = A, HF = THREE.HalfFloatType, E = `vec2( ${W}.0, ${H}.0 )`;
  const rt = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: HF, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const hw = nx >> 1, hh = nz >> 1; let rA = null, rB = null, bounce = null, soften = null, queue = 0; const cam = new THREE.Camera();
  const raw = (target, sc, clear) => { const t = renderer.getRenderTarget(), a = renderer.autoClear, s = renderer.shadowMap.autoUpdate, c = renderer.getClearAlpha(), k = renderer.getClearColor(new THREE.Color()); renderer.shadowMap.autoUpdate = false; renderer.autoClear = false; renderer.setRenderTarget(target); if (clear) { renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.setClearColor(k, c); } renderer.render(sc, cam); renderer.setRenderTarget(t); renderer.autoClear = a; renderer.shadowMap.autoUpdate = s; };

  // ---- night: every lamp and every lit shop window drawn as a splat; houses in between cast their shadow
  function lamps() {
    const src = [], heads = ctx.scene.getObjectByName('props:lampglow')?.geometry.attributes.position.array, h = ctx.ground, lum = c => c[0] * 0.25 + c[1] * 0.6 + c[2] * 0.15;
    for (let i = 0; i < (heads?.length ?? 0); i += 3) { const x = heads[i], y = heads[i + 1], z = heads[i + 2], up = y - Math.max(0, h.heightAt(x, z)), kind = up < 4.15 ? 'park' : up < 5.4 ? 'ornate' : 'street', c = lampTint(x, z, kind), k = (kind === 'park' ? 34 : kind === 'ornate' ? 38 : 240) / lum(c); src.push(x, up, z, kind === 'street' ? 46 : 26, c[0] * k, c[1] * k, c[2] * k, kind === 'ornate' ? 0.25 : 0, 0, 0); }
    for (const l of ctx.mods.buildings?.wallLamps ?? []) { const c = WARM, k = 15 / lum(c); src.push(l.x, Math.max(1.5, l.y - Math.max(0, h.heightAt(l.x, l.z))), l.z, 17, c[0] * k, c[1] * k, c[2] * k, 0, 0, 0); } // globes on the walls of the old town
    for (const l of A.gallery?.lamps ?? []) { const k = 30 / lum(TUBE); src.push(l[0], 4.66, l[2], 24, TUBE[0] * k, TUBE[1] * k, TUBE[2] * k, 0, 0, 0); } // the row under the roof of the gallery
    const nl = src.length / 10; let n = 0, mouths = 0, doors = 0;
    for (const B of ctx.mods.buildings?.list ?? []) for (const w of B.walls ?? []) for (const q of w.bays) { if (!Number.isFinite(q.x)) continue;
      const door = NIGHT?.doorLamp?.(w, q); if (door) { const k = 13 / lum(WARM); src.push(door[0], Math.max(1.8, door[1] - Math.max(0, h.heightAt(door[0], door[2]))), door[2], 9, WARM[0] * k, WARM[1] * k, WARM[2] * k, 0.25, 0, 0); doors++; } // a small warm pool before the step
      if ((q.draw ?? q.use) !== 'shop') continue; let c, k; if (NIGHT) { c = NIGHT.shopLight(w, q); if (!c) continue; k = 17 * Math.min(1.4, w.bw / 3); } else { if (hash(Math.round(q.x), Math.round(q.z)) > 0.86) continue; c = SHOP[Math.floor(hash(w.seed, 3) * 3.999)]; k = 17 * Math.min(1.4, w.bw / 3) / lum(c); }
      src.push(q.x + w.nx * 0.5, 2.0, q.z + w.nz * 0.5, 13, c[0] * k, c[1] * k, c[2] * k, 1, w.nx, w.nz); n++; }
    for (const k of ctx.mods.streets?.decks?.list ?? []) { if (!k.tunnel || !(k.maxOver > 3.6)) continue; const c = [1, 0.83, 0.6], q = 34 / lum(c), P = k.P, N = P.length, shut = i => i >= 0 && i < N - 1 && !k.segs[i].open; // light of the tunnel lamps falls out through the mouth, or the road would change from lit to dark along a ruled line
      for (let i = 0; i < N; i++) { if (shut(i - 1) === shut(i)) continue; const s = shut(i) ? -1 : 1, A = P[Math.max(0, i - 1)], B = P[Math.min(N - 1, i + 1)], d = Math.hypot(B[0] - A[0], B[2] - A[2]) || 1, X = s * (B[0] - A[0]) / d, Z = s * (B[2] - A[2]) / d; src.push(P[i][0] - X * 0.5, 3, P[i][2] - Z * 0.5, 17, c[0] * q, c[1] * q, c[2] * q, 1, X, Z); mouths++; } }
    if (!src.length) return false;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const ib = new THREE.InstancedInterleavedBuffer(new Float32Array(src), 10); g.setAttribute('aP', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('aC', new THREE.InterleavedBufferAttribute(ib, 4, 4)); g.setAttribute('aN', new THREE.InterleavedBufferAttribute(ib, 2, 8)); g.instanceCount = src.length / 10;
    const mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uH: { value: rH.texture }, uPart: { value: 0 } },
      vertexShader: `attribute vec4 aP, aC; attribute vec2 aN; varying vec2 vQ; varying vec4 vP, vC; varying vec2 vN; void main(){ vP = aP; vC = aC; vN = aN; vQ = aP.xz + position.xy * aP.w; gl_Position = vec4( ( vQ - vec2( ${X0}.0, ${Z0}.0 ) ) / ${E} * 2.0 - 1.0, 0.0, 1.0 ); }`,
      fragmentShader: `precision highp float; varying vec2 vQ; varying vec4 vP, vC; varying vec2 vN; uniform sampler2D uH; uniform float uPart; vec4 at( vec2 p ) { return texture2D( uH, ( p - vec2( ${X0}.0, ${Z0}.0 ) ) / ${E} ); }
        void main(){ vec2 o = vP.xz - vQ; float r = length( o ); if ( r > vP.w ) discard; float g0 = at( vP.xz ).g, y1 = g0 + vP.y, y0 = at( vQ ).g + 1.0, h = max( y1 - y0 + 1.0, 0.8 );
          float open = 1.0; for ( int i = 1; i < 12; i ++ ) { float t = float( i ) / 12.0; vec4 q = at( mix( vQ, vP.xz, t ) ); if ( length( o ) * t > 2.4 && length( o ) * ( 1.0 - t ) > 1.7 && q.b > 0.5 ) open = min( open, smoothstep( 1.0, -0.6, q.r - mix( y0, y1, t ) ) ); } // walls near the receiving spot are the ones that receive
          float w = open * smoothstep( vP.w, vP.w * 0.55, r ) * ( vC.w > 0.5 ? 1.0 : 1.35 * h * h / ( r * r + h * h ) ) / ( r * r + h * h ); if ( vC.w > 0.5 ) w *= smoothstep( -0.15, 0.75, dot( -o / max( r, 0.4 ), vN ) + 0.35 * smoothstep( 2.0, 0.0, r ) ); // a window lights only what lies before it
          if ( vC.w > 0.1 && vC.w < 0.5 ) w *= mix( 0.12, 2.3, smoothstep( 5.0, 0.8, r ) ); // lanterns stand close together: each keeps a pool of its own
          if ( vC.w < 0.1 && vP.y > 5.4 ) w *= mix( 0.15, 2.10, smoothstep( 1.45 * h, 0.25 * h, r ) ); // street lamps: a bright core below with a wide soft rim, dark between two of them
          float l = w * dot( vC.rgb, vec3( 0.25, 0.6, 0.15 ) ); gl_FragColor = uPart < 0.5 ? vec4( vC.rgb * w, l * h ) : vec4( clamp( o / h, -6.0, 6.0 ) * l, 0.0, l ); }` });
    const m = new THREE.Mesh(g, mat), sc = new THREE.Scene(); m.frustumCulled = false; sc.add(m); const a = rt(nx, nz), b = rt(nx, nz);
    // settle: spots inside a house take the light of the street in front, so nothing darkens at the foot of a wall
    const sum = `uniform sampler2D uA, uB, uH, uV; const vec2 E = ${E}; void sums( out vec4 a, out vec4 b, out vec4 v ) { a = b = v = vec4( 0.0 ); float w = 0.0; for ( int j = -1; j <= 1; j ++ ) for ( int i = -1; i <= 1; i ++ ) { vec2 q = vUv + vec2( i, j ) * ${STEP}.0 / E; float k = ( texture2D( uH, q ).b < 0.5 ? 1.0 : 0.02 ) * ( i == 0 ? 2.0 : 1.0 ) * ( j == 0 ? 2.0 : 1.0 ); a += k * texture2D( uA, q ); b += k * texture2D( uB, q ); v += k * texture2D( uV, q ); w += k; } a /= w; b /= w; v /= w; }`, U = { uA: { value: a.texture }, uB: { value: b.texture }, uH: { value: rH.texture }, uV: { value: A.bent.texture } };
    const one = mk(`${sum} void main(){ vec4 a, b, v; sums( a, b, v ); gl_FragColor = vec4( a.rgb, a.a / max( dot( a.rgb, vec3( 0.25, 0.6, 0.15 ) ), 1e-5 ) ); }`, U),
      two = mk(`${sum} void main(){ vec4 a, b, v; sums( a, b, v ); gl_FragColor = vec4( b.xy / max( b.w, 1e-6 ), v.xy ); }`, U);
    return { info: { lamps: nl, shops: n, doors, mouths }, needs: [sc, one, two], draw: () => { mat.uniforms.uPart.value = 0; raw(a, sc, true); mat.uniforms.uPart.value = 1; raw(b, sc, true); pass(map, one, false, 1); pass(map, two, false, 2); }, done: () => { a.dispose(); b.dispose(); A.bent.dispose(); g.dispose(); mat.dispose(); one.dispose(); two.dispose(); } };
  }
  // ---- day: what colour are the walls, and which of them stand in the sun?
  function* colours() {
    rA = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: true }); rB = rt(hw, hh); const seen = new Map((ctx.mods.buildings?.list ?? []).map(B => [B.b?.id ?? B.b, B])), D = new THREE.Color(), pos = [], col = [], idx = [];
    let n = 0; for (const b of ctx.city.buildings) { if (!(n++ & 15)) yield; if (!b.ring || (b.minH ?? 0) > 4) continue; const B = seen.get(b.id); let c = B?.col ?? B?.pc; if (!c || !Number.isFinite(c[0])) { if (b.color && /^#/.test(b.color)) { D.set(b.color); c = [D.r, D.g, D.b]; } else c = [0.56, 0.49, 0.37]; }
      const r = b.ring.map(p => new THREE.Vector2(p[0], p[1])); let f; try { f = THREE.ShapeUtils.triangulateShape(r, []); } catch { continue; } const o = pos.length / 3; for (const p of r) { pos.push(p.x, b.y1 + b.h, p.y); col.push(...c); } for (const t of f) idx.push(o + t[0], o + t[1], o + t[2]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: `attribute vec3 color; varying vec3 vC; void main(){ vC = color; gl_Position = vec4( ( position.xz - vec2( ${X0}.0, ${Z0}.0 ) ) / ${E} * 2.0 - 1.0, 1.0 - ( position.y + 20.0 ) / 200.0, 1.0 ); }`, fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4( sqrt( vC ), 1.0 ); }' })), sc = new THREE.Scene(); m.frustumCulled = false; sc.add(m);
    bounce = mk(`uniform sampler2D uH, uA, uV; uniform vec3 uL; const vec2 E = ${E};
      float ground( vec2 p, vec2 sd, float tn ){ vec4 o = texture2D( uH, p ); if ( o.b > 0.5 ) return 0.0; float l = 1.0, t = 1.5; for ( int k = 0; k < 7; k ++ ) { l = min( l, 1.0 - smoothstep( -0.5, 1.5, texture2D( uH, p + sd * t / E ).r - o.g - 0.4 - t * tn ) ); t = t * 1.6 + 0.8; } return l * smoothstep( 0.1, 0.5, texture2D( uV, p ).r ); } // roofs throw shade; below closed crowns little sun arrives
      void main(){ vec4 o = texture2D( uH, vUv ); float g = o.g + 1.5, r = fract( 52.98 * fract( dot( gl_FragCoord.xy, vec2( 0.0671, 0.00584 ) ) ) ), tn = uL.y / max( length( uL.xz ), 1e-3 ); vec2 sd = normalize( uL.xz + 1e-5 ); vec3 sum = vec3( 0.0 ); float gr = 0.0;
        for ( int i = 0; i < 10; i ++ ) { float a = ( float( i ) + r ) * 0.6283185, s = 1.5, was = 0.0; vec2 d = vec2( cos( a ), sin( a ) ); bool open = o.b < 0.5, hit = false;
          for ( int k = 0; k < 9; k ++ ) { vec4 q = texture2D( uH, vUv + d * s / E ); if ( q.b < 0.5 ) open = true; else if ( open && q.r > g + 1.0 ) { hit = true; break; } was = s; s = s * 1.42 + 0.4; }
          float g1 = mod( float( i ), 2.0 ) < 0.5 ? 3.0 : 6.0, g2 = g1 * 2.7; if ( g1 < was ) gr += ground( vUv + d * g1 / E, sd, tn ); if ( g2 < was ) gr += ground( vUv + d * g2 / E, sd, tn ); // the street around this spot
          if ( ! hit ) continue; float m = 0.5 * ( was + s ); if ( texture2D( uH, vUv + d * m / E ).b > 0.5 ) s = m; else was = m; m = 0.5 * ( was + s ); if ( texture2D( uH, vUv + d * m / E ).b > 0.5 ) s = m;
          vec2 p = vUv + d * ( s + 0.8 ) / E; vec4 q = texture2D( uH, p ); vec2 e = vec2( 3.0, 0.0 ); vec2 n = vec2( texture2D( uH, p - e.xy / E ).b - texture2D( uH, p + e.xy / E ).b, texture2D( uH, p - e.yx / E ).b - texture2D( uH, p + e.yx / E ).b ); n = normalize( n - d * 0.35 );
          float f = max( dot( n, sd ), 0.0 ) * length( uL.xz ); if ( f < 0.03 ) continue; vec2 c = p + n * 3.5 / E; float y0 = o.g, t = 2.0; for ( int k = 0; k < 8; k ++ ) { vec4 h = texture2D( uH, c + sd * t / E ); if ( h.b > 0.5 ) y0 = max( y0, h.r - ( t + 3.5 ) * tn ); t = t * 1.5 + 1.0; } // the shadow line on that wall
          float top = q.r - g, lo = clamp( y0 - g, -1.5, top ), b = ( atan( top, s ) - atan( lo, s ) ) * 0.6366; vec3 al = texture2D( uA, p ).rgb; al *= al; sum += al * f * max( b, 0.0 ); }
        gl_FragColor = vec4( sum / 10.0, gr / 20.0 ); }`, { uV: { value: A.vis }, uH: { value: rH.texture }, uA: { value: rA.texture }, uL: { value: new THREE.Vector3(0, 1, 0) } });
    soften = mk(`uniform sampler2D uB, uH; const vec2 E = ${E}; void main(){ vec4 s = vec4( 0.0 ); float w = 0.0; for ( int j = -2; j <= 2; j ++ ) for ( int i = -2; i <= 2; i ++ ) { vec2 q = vUv + vec2( i, j ) * ${(STEP * 1.5).toFixed(1)} / E; float k = ( texture2D( uH, q ).b < 0.5 ? 1.0 : 0.03 ) * exp( -float( i * i + j * j ) * 0.22 ); s += k * texture2D( uB, q ); w += k; } gl_FragColor = s / w; }`, { uB: { value: rB.texture }, uH: { value: rH.texture } });
    return { needs: [sc], draw: () => raw(rA, sc, true), done: () => { g.dispose(); m.material.dispose(); } };
  }
  let jobs = null;
  return {
    ready: false, info: null, /** the lists that build() draws; a generator */ *gather() { if (jobs) return; const l = lamps(); this.info = l ? l.info : false; yield; const c = yield* colours(); jobs = [l, c].filter(Boolean); },
    /** draws the maps that stay as they are; false: not all programs are there yet, ask again in the next frame */
    build() { if (!jobs) whole(this.gather()); if (!drawn(jobs.flatMap(j => j.needs), () => { for (const j of jobs) j.draw(); })) return false; for (const j of jobs) j.done(); jobs = []; this.ready = true; queue = 3; return true; },
    /** the sun has moved: walls and ground first, in two halves, then the smoothing, each in a frame of its own, so the work never lands in one frame */
    sun(dir) { if (!bounce) return; bounce.uniforms.uL.value.copy(dir); queue = 3; },
    /** never waits for the compiler, not even when it is to happen at once: then it follows some frames later */
    step(now) { if (!queue) return; if (queue > 1) { if (!can(bounce)) return; const h = Math.ceil(hh / 2); do { rB.scissorTest = true; rB.scissor.set(0, (3 - queue) * h, hw, h); pass(rB, bounce); rB.scissorTest = false; queue--; } while (now && queue > 1); if (!now) return; } if (!can(soften)) return; pass(map, soften, false, 3); queue = 0; }, get queue() { return queue; },
    get albedo() { return rA?.texture ?? null; },
  };
}
