// Gives memory back once everything is on the graphics card (core/warm.js is done).
//  * copies(): static geometry and pictures also stay in JavaScript memory after the upload, about 600 MB. Nobody reads them again, so they are let go.
//    A lost graphics context reloads the page (main.js), so they are not needed for that either.
//  * pack(): big RGBA pictures with mip maps are turned into BC7 on the card itself: a quarter of the size. A little per call, only while no one is driving.
//    The loss is measured on the card before a picture is taken over: what BC7 cannot hold (most normal maps, whose channels have nothing to do with each other) stays as it was.
// Only the groups in ROOTS: the car (damage), the sky, circuit dressing and particles change their data while the game runs.
// READ: uniforms whose picture is also read in JavaScript while driving (tState: road wetness, env/puddles.js at()).
// Reaches into three 0.187 (pinned): renderer.properties holds the GL texture of every THREE.Texture.
import { free } from './free.js';
const ROOTS = new Set(['streets', 'buildings', 'landmarks', 'props']), KEEP = new Set(['props:lampglow']), READ = new Set(['tState']), STATIC = 35044, SMALL = 1 << 16;

const VS = '#version 300 es\nvoid main(){ gl_Position = vec4( vec2( gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1. ), 0., 1. ); }';
// BC7 mode 6: per 4 x 4 block two RGBA colours of 8 bits (7 + one shared bit) and 16 steps between them
const FS = array => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray;
uniform ${array ? 'sampler2DArray' : 'sampler2D'} uT; uniform int uL, uZ; uniform ivec2 uS; uniform bool uG; out uvec4 o;
vec4 T( ivec2 c ){ c = min( c, uS - 1 ); vec4 v = texelFetch( uT, ${array ? 'ivec3( c, uZ )' : 'c'}, uL ); if ( uG ) v.rgb = mix( v.rgb * 12.92, 1.055 * pow( max( v.rgb, 1e-6 ), vec3( 1. / 2.4 ) ) - .055, step( .0031308, v.rgb ) ); return round( v * 255. ); }
const float W[ 16 ] = float[ 16 ]( 0., 4., 9., 13., 17., 21., 26., 30., 34., 38., 43., 47., 51., 55., 60., 64. );
void qn( vec4 e, out uvec4 q, out uint p, out vec4 v ){ vec4 a = clamp( round( e * .5 ), 0., 127. ), b = clamp( round( ( e - 1. ) * .5 ), 0., 127. ), x = a * 2., y = b * 2. + 1.; bool k = dot( y - e, y - e ) < dot( x - e, x - e ); q = uvec4( k ? b : a ); p = k ? 1u : 0u; v = k ? y : x; }
void main(){
  ivec2 b = ivec2( gl_FragCoord.xy ) * 4; vec4 c[ 16 ], m = vec4( 0. ); for ( int i = 0; i < 16; i ++ ) { c[ i ] = T( b + ivec2( i & 3, i >> 2 ) ); m += c[ i ]; } m /= 16.;
  mat4 C = mat4( 0. ); for ( int i = 0; i < 16; i ++ ) { vec4 d = c[ i ] - m; C += outerProduct( d, d ); }
  vec4 ax = C[ 0 ]; if ( C[ 1 ][ 1 ] > ax[ 0 ] ) ax = C[ 1 ]; if ( C[ 2 ][ 2 ] > max( C[ 0 ][ 0 ], C[ 1 ][ 1 ] ) ) ax = C[ 2 ]; if ( C[ 3 ][ 3 ] > max( C[ 0 ][ 0 ], max( C[ 1 ][ 1 ], C[ 2 ][ 2 ] ) ) ) ax = C[ 3 ];
  for ( int i = 0; i < 8; i ++ ) { ax = C * ax; vec4 s = abs( ax ); ax /= max( max( max( s.x, s.y ), max( s.z, s.w ) ), 1e-6 ); } float l = length( ax ); ax = l < 1e-3 ? vec4( .5 ) : ax / l;
  float lo = 1e9, hi = -1e9; for ( int i = 0; i < 16; i ++ ) { float t = dot( c[ i ] - m, ax ); lo = min( lo, t ); hi = max( hi, t ); } vec4 e0 = clamp( m + ax * lo, 0., 255. ), e1 = clamp( m + ax * hi, 0., 255. );
  for ( int k = 0; k < 2; k ++ ) { vec4 d = e1 - e0, x = vec4( 0. ), y = vec4( 0. ); float n = dot( d, d ), A = 0., B = 0., D = 0.; if ( n < .5 ) break; // best ends for these steps
    for ( int i = 0; i < 16; i ++ ) { float w = W[ int( clamp( round( dot( c[ i ] - e0, d ) / n * 15. ), 0., 15. ) ) ] / 64., v = 1. - w; A += v * v; B += v * w; D += w * w; x += v * c[ i ]; y += w * c[ i ]; }
    float q = A * D - B * B; if ( abs( q ) > 1e-3 ) { e0 = clamp( ( D * x - B * y ) / q, 0., 255. ); e1 = clamp( ( A * y - B * x ) / q, 0., 255. ); } }
  uvec4 q0, q1; uint p0, p1; vec4 v0, v1; qn( e0, q0, p0, v0 ); qn( e1, q1, p1, v1 ); vec4 d = v1 - v0; float n = max( dot( d, d ), 1e-6 ); uint ix[ 16 ]; for ( int i = 0; i < 16; i ++ ) ix[ i ] = uint( clamp( round( dot( c[ i ] - v0, d ) / n * 15. ), 0., 15. ) );
  if ( ix[ 0 ] > 7u ) { uvec4 t = q0; q0 = q1; q1 = t; uint u = p0; p0 = p1; p1 = u; for ( int i = 0; i < 16; i ++ ) ix[ i ] = 15u - ix[ i ]; }
  o = uvec4( 64u | q0.r << 7 | q1.r << 14 | q0.g << 21 | q1.g << 28, q1.g >> 4 | q0.b << 3 | q1.b << 10 | q0.a << 17 | q1.a << 24 | p0 << 31, p1 | ix[ 0 ] << 1, 0u );
  for ( int i = 1; i < 8; i ++ ) o.z |= ix[ i ] << ( 4 * i ); for ( int i = 8; i < 16; i ++ ) o.w |= ix[ i ] << ( 4 * i - 32 );
}`;

// mean squared error of 64 x 64 samples, each over 8 x 8 texels spread through its part of the picture; 1.0 = 64 (8 of 255 steps)
const ES = array => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; uniform ${array ? 'sampler2DArray' : 'sampler2D'} uT, uN; uniform int uZ; uniform ivec2 uS; uniform bool uG; out vec4 o;
vec4 g( vec4 v ){ if ( uG ) v.rgb = mix( v.rgb * 12.92, 1.055 * pow( max( v.rgb, 1e-6 ), vec3( 1. / 2.4 ) ) - .055, step( .0031308, v.rgb ) ); return v * 255.; }
void main(){ vec2 c = floor( gl_FragCoord.xy ), z = vec2( uS ) / 64.; vec4 m = vec4( 0. ); for ( int i = 0; i < 64; i ++ ) { ivec2 p = min( ivec2( ( c + ( vec2( i & 7, i >> 3 ) + .5 ) / 8. ) * z ), uS - 1 ); vec4 d = g( texelFetch( uT, ${array ? 'ivec3( p, uZ )' : 'p'}, 0 ) ) - g( texelFetch( uN, ${array ? 'ivec3( p, uZ )' : 'p'}, 0 ) ); m += d * d; } o = m / 4096.; }`;

/** phones: the copy in JavaScript goes as soon as the card has the data, not only when everything is there. For finished geometry that no code reads again */
export function letGo(root) {
  // a buffer goes only when all its attributes in this group are on the card: how many are still waiting for it
  const wait = new Map(), of = a => (a?.isInterleavedBufferAttribute ? a.data : a)?.array?.buffer; { const seen = new Set(); root?.traverse(o => { for (const a of [o.geometry?.index, ...Object.values(o.geometry?.attributes ?? {}), o.instanceMatrix, o.instanceColor]) if (a && !seen.has(a) && of(a)) { seen.add(a); wait.set(of(a), (wait.get(of(a)) ?? 0) + 1); } }); } const done = new Set();
  root?.traverse(o => { const g = o.geometry; if (!o.isMesh || o.isInstancedMesh || !g?.attributes?.position || g.userData.keep || KEEP.has(o.name)) return; if (!g.boundingSphere) g.computeBoundingSphere(); /* later there is nothing to measure */
    for (const a of [g.index, ...Object.values(g.attributes)]) if (a && !a.isInterleavedBufferAttribute && !a.isInstancedBufferAttribute && a.usage === STATIC && a.array?.byteLength > SMALL) a.onUpload(function () { const v = this.array; this.array = new v.constructor(0); if (done.has(this)) return; done.add(this); const n = wait.get(v.buffer) - 1; wait.set(v.buffer, n); if (n === 0) free(v); }); });
}

export class Lean {
  constructor({ renderer, scene, params, quality }) { Object.assign(this, { renderer, scene, limit: /low|medium/.test(quality?.name) ? 5 : 3, phone: !!quality?.phone, kept: [], freed: 0, packed: 0, left: null, job: null, off: params?.get('lean') === '0' }); const gl = renderer.getContext(); this.ext = quality?.phone ? null /* its pictures are smaller than they say, core/small.js */ : gl.getExtension('EXT_texture_compression_bptc'); }
  _walk(f) { for (const g of this.scene.children) if (ROOTS.has(g.name)) g.traverse(f); }
  /** lets go of what was uploaded; everything has been drawn once by now (warm.upload) */
  copies() {
    if (this.off) return 0; let n = 0; const seen = new Set(), P = this.renderer.properties;
    const cut = a => { if (!a || seen.has(a) || a.isInterleavedBufferAttribute || a.isInstancedBufferAttribute || a.usage !== STATIC) return; seen.add(a); const v = a.array; if (!(v?.byteLength > SMALL)) return; n += v.byteLength; a.array = new v.constructor(0); };
    this._walk(o => { if (KEEP.has(o.name)) return; const g = o.geometry; if (g?.ujDrawn && !g.userData.keep) { for (const k in g.attributes) cut(g.attributes[k]); cut(g.index); } });
    const keep = this._textures(READ), drawn = new Set(), hold = new Set(); for (const t of this._textures()) { if (keep.has(t)) continue; const i = t.source?.data, p = P.get(t);
      if (this.phone && (i instanceof HTMLCanvasElement || i instanceof HTMLImageElement)) { if (p.__version !== t.version) { hold.add(i); continue; } drawn.add(i); n += i.width * i.height * 4; t.source.data = { width: i.width, height: i.height, data: null }; continue; } /* nobody draws on them again */ if (!ArrayBuffer.isView(i?.data) || i.data.byteLength < SMALL || p.__version !== t.version) continue; n += i.data.byteLength; t.source.data = { width: i.width, height: i.height, depth: i.depth, data: null }; if (t.mipmaps?.length) t.mipmaps = t.mipmaps.map(m => { if (!ArrayBuffer.isView(m.data)) return m; if (m.data !== i.data) n += m.data.byteLength; return { width: m.width, height: m.height, data: null }; }); } // new objects: whoever holds the old ones keeps them whole
    for (const c of drawn) if (c.getContext && !hold.has(c)) c.width = c.height = 1; this.freed += n; return n;
  }
  _textures(only) { const S = new Set(), P = this.renderer.properties, M = new Set(); this._walk(o => { for (const m of [o.material].flat()) if (m && !M.has(m)) { M.add(m); for (const [k, u] of Object.entries(P.get(m).uniforms ?? {})) if (!only || only.has(k)) for (const t of [u?.value].flat()) if (t?.isTexture && P.get(t).__webglTexture) S.add(t); } }); return S; }
  /** pictures worth packing, biggest first */
  _list() {
    const P = this.renderer.properties, by = new Map(); if (!this.ext || this.off) return [];
    for (const t of this._textures()) { const i = t.image, w = i?.width, h = i?.height, d = t.isDataArrayTexture || i?.depth > 1 ? i.depth : 0, mips = t.generateMipmaps || t.mipmaps?.length > 1;
      if (t.format !== 1023 || t.type !== 1009 || !mips || t.magFilter !== 1006 || w % 4 || h % 4 || w * h * Math.max(1, d) < 4e5 || t.isCubeTexture || t.isData3DTexture || t.isCompressedTexture || t.isVideoTexture) continue;
      const g = P.get(t).__webglTexture, e = by.get(g); if (e) e.t.push(t); else by.set(g, { g, t: [t], w, h, d, n: w * h * Math.max(1, d) }); }
    return [...by.values()].sort((a, b) => b.n - a.n);
  }
  _program(array, err = false) { const k = (err ? 'e' : 'p') + (array ? 'a' : '2'); if (this[k]) return this[k]; const gl = this.renderer.getContext(), p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, (err ? ES : FS)(array)]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); gl.deleteShader(x); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('[lean]', gl.getProgramInfoLog(p)); this.ext = null; return null; } return this[k] = { p, u: Object.fromEntries(['uT', 'uN', 'uL', 'uZ', 'uS', 'uG'].map(n => [n, gl.getUniformLocation(p, n)])) }; }
  /** packs about `texels` texels; returns what is left */
  pack(texels = 1.2e6) { let n = 0, l = 0; do { const J = this.job; if (J) n += Math.max(4096, (J.w >> J.l) * (J.h >> J.l)); l = this._step(); } while (l && n < texels); return l; }
  /** root of the mean squared error of the worst channel, in steps of 255 */
  _error(J) {
    const gl = this.renderer.getContext(), G = this._program(!!J.d, true); if (!G) return 1e9; const t = gl.createTexture(), px = new Uint8Array(64 * 64 * 4), s = [0, 0, 0, 0], D = Math.max(1, J.d); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 64, 64); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, 64, 64);
    gl.useProgram(G.p); gl.bindTexture(J.T, J.g); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(J.T, J.neu); gl.uniform1i(G.u.uT, 0); gl.uniform1i(G.u.uN, 1); gl.uniform2i(G.u.uS, J.w, J.h); gl.uniform1i(G.u.uG, J.srgb ? 1 : 0); for (let z = 0; z < D; z++) { gl.uniform1i(G.u.uZ, z); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, px); for (let i = 0; i < px.length; i++) s[i & 3] += px[i]; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteTexture(t); return Math.sqrt(Math.max(...s) / (4096 * D) / 255 * 64);
  }
  _step() {
    const r = this.renderer, gl = r.getContext(); this.left ??= this._list(); let J = this.job; if (!J) { const e = this.left.shift(); if (!e) return this._end(); const G = this._program(!!e.d); if (!G) { this.left = []; return 0; }
      const T = e.d ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, L = Math.floor(Math.log2(Math.max(e.w, e.h))) + 1, srgb = e.t[0].colorSpace === 'srgb', F = srgb ? this.ext.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT : this.ext.COMPRESSED_RGBA_BPTC_UNORM_EXT, neu = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(T, e.g); const par = [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER, gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].map(k => [k, gl.getTexParameter(T, k)]), an = gl.getExtension('EXT_texture_filter_anisotropic'), av = an && gl.getTexParameter(T, an.TEXTURE_MAX_ANISOTROPY_EXT);
      gl.bindTexture(T, neu); if (e.d) gl.texStorage3D(T, L, F, e.w, e.h, e.d); else gl.texStorage2D(T, L, F, e.w, e.h); for (const [k, v] of par) gl.texParameteri(T, k, v); if (an) gl.texParameterf(T, an.TEXTURE_MAX_ANISOTROPY_EXT, av); J = this.job = { ...e, G, T, L, F, neu, srgb, l: 0, z: 0 }; r.resetState(); return this.left.length + 1; }
    const { G, T } = J, w = Math.max(1, J.w >> J.l), h = Math.max(1, J.h >> J.l), bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), size = bw * bh * 16;
    if (!this.fb) { this.fb = gl.createFramebuffer(); this.pbo = gl.createBuffer(); } const rt = this.rt?.w === bw && this.rt.h === bh ? this.rt : null; if (!rt) { if (this.rt) gl.deleteTexture(this.rt.t); this.rt = { w: bw, h: bh, t: gl.createTexture() }; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.rt.t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, bw, bh); }
    gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.rt.t, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); gl.viewport(0, 0, bw, bh); for (const c of [gl.SCISSOR_TEST, gl.BLEND, gl.DEPTH_TEST, gl.STENCIL_TEST, gl.CULL_FACE]) gl.disable(c); gl.colorMask(true, true, true, true);
    gl.useProgram(G.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(T, J.g); gl.uniform1i(G.u.uT, 0); gl.uniform1i(G.u.uL, J.l); gl.uniform1i(G.u.uZ, J.z); gl.uniform2i(G.u.uS, w, h); gl.uniform1i(G.u.uG, J.srgb ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_COPY); for (const k of [gl.PACK_ROW_LENGTH, gl.PACK_SKIP_ROWS, gl.PACK_SKIP_PIXELS, gl.UNPACK_ROW_LENGTH, gl.UNPACK_IMAGE_HEIGHT, gl.UNPACK_SKIP_ROWS, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_SKIP_IMAGES]) gl.pixelStorei(k, 0); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.readPixels(0, 0, bw, bh, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindTexture(T, J.neu); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, this.pbo); if (J.d) gl.compressedTexSubImage3D(T, J.l, 0, 0, J.z, w, h, 1, J.F, size, 0); else gl.compressedTexSubImage2D(T, J.l, 0, 0, w, h, J.F, size, 0); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (++J.z >= Math.max(1, J.d)) { J.z = 0; if (!J.l++) { J.err = this._error(J); if (J.err > this.limit) { this.kept.push([J.t[0].name || '-', J.w, J.h, J.d, +J.err.toFixed(2)]); gl.deleteTexture(J.neu); this.job = null; } } } if (this.job && J.l >= J.L) this._swap(J); r.resetState(); return this.left.length + 1;
  }
  _swap(J) { // the new picture takes the place of the old one in every THREE.Texture that used it
    const r = this.renderer, gl = r.getContext(), P = r.properties; this.job = null; if (this.probe?.(J) === false) { gl.deleteTexture(J.neu); return; }
    for (const t of J.t) { P.get(t).__webglTexture = J.neu; const R = t.renderTarget && P.get(t.renderTarget); if (R?.__webglFramebuffer) for (const f of [R.__webglFramebuffer].flat(2)) if (f) gl.deleteFramebuffer(f); } // a frame buffer would keep the old one alive
    gl.deleteTexture(J.g); this.packed += J.n * 4;
  }
  _end() { const gl = this.renderer.getContext(); if (this.rt) { gl.deleteTexture(this.rt.t); gl.deleteFramebuffer(this.fb); gl.deleteBuffer(this.pbo); this.rt = this.fb = this.pbo = null; } for (const k of ['pa', 'p2', 'ea', 'e2']) if (this[k]) { gl.deleteProgram(this[k].p); this[k] = null; } this.done = true; return 0; }
}
