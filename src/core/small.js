// Phones: every bigger picture goes to the graphics card at half its width and height, a quarter of the memory. One place for all of them, nobody who makes or loads a picture has to know.
// three.js 0.187 (pinned) first orders the room (texStorage) and then fills it (texSubImage). When a whole picture with mip maps follows its order, it is put into a picture of its own first, the card itself makes the half of it,
// and only that half is kept. So it does not matter how the picture came (canvas, bitmap, bytes), which way up it is or what stands in its alpha.
// Left alone: pictures that come at half size already (ujWhole on their bytes: props/flora/data.js), pictures without mip maps (tables, read texel by texel), render targets, changes of a part, everything that is not 8 bits per channel. Shaders ask with 0..1 or textureSize(), so they do not notice.
const PLAIN = new Set([0x8058, 0x8C43]); // RGBA8, SRGB8_ALPHA8
export function smallPictures(gl, from = 512 * 512) {
  const P = Object.getPrototypeOf(gl), own = (n, ...a) => P[n].apply(gl, a), stats = { halved: 0, saved: 0, whole: 0 }, half = new WeakMap(); let H = null, fb = null; // H: an order that waits for its picture. half: pictures that are smaller than three thinks
  const give = () => { const h = H; H = null; if (!h) return; stats.whole++; if (h.d) own('texStorage3D', h.t, h.n, h.f, h.w, h.h, h.d); else own('texStorage2D', h.t, h.n, h.f, h.w, h.h); };
  // Which picture lies in which slot is written down here: to ask the card waits for the graphics process, and that happened up to forty times in every frame.
  let slot = gl.getParameter(gl.ACTIVE_TEXTURE) - gl.TEXTURE0, reads = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); const flats = [], piles = [];
  const now = t => t === gl.TEXTURE_2D ? flats[slot] === undefined ? flats[slot] = gl.getParameter(gl.TEXTURE_BINDING_2D) : flats[slot] : piles[slot] === undefined ? piles[slot] = gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY) : piles[slot], size = i => [i.naturalWidth || i.videoWidth || i.displayWidth || i.width, i.naturalHeight || i.videoHeight || i.displayHeight || i.height];
  /** fill() puts a whole picture into the bound TEXTURE_2D; its half lands in T (layer z) */
  const shrink = (t, T, w, h, z, fill) => {
    const flat = t === gl.TEXTURE_2D ? T : now(gl.TEXTURE_2D), x = own('createTexture'), was = reads; own('bindTexture', gl.TEXTURE_2D, x); fill(); own('generateMipmap', gl.TEXTURE_2D);
    fb ??= own('createFramebuffer'); own('bindFramebuffer', gl.READ_FRAMEBUFFER, fb); own('framebufferTexture2D', gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x, 1); own('bindTexture', gl.TEXTURE_2D, flat);
    if (t === gl.TEXTURE_2D) own('copyTexSubImage2D', t, 0, 0, 0, 0, 0, w >> 1, h >> 1); else own('copyTexSubImage3D', t, 0, 0, 0, z, 0, 0, w >> 1, h >> 1);
    own('framebufferTexture2D', gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0); own('bindFramebuffer', gl.READ_FRAMEBUFFER, was); own('deleteTexture', x);
  };
  /** gives the waiting order half the room it asked for */
  const order = () => { const h = H; H = null; if (h.d) own('texStorage3D', h.t, h.n - 1, h.f, h.w >> 1, h.h >> 1, h.d); else own('texStorage2D', h.t, h.n - 1, h.f, h.w >> 1, h.h >> 1); half.set(now(h.t), h); stats.halved++; stats.saved += h.w * h.h * (h.d || 1) * 4; };
  const fits = (n, f, w, h, d) => n > 1 && PLAIN.has(f) && w * h * d >= from && !(w % 2) && !(h % 2), part = (w, h, q) => console.warn('[small] a part of a halved picture was left out', w, h, q);
  gl.texStorage2D = function (t, n, f, w, h) { give(); if (t === gl.TEXTURE_2D && fits(n, f, w, h, 1)) H = { t, n, f, w, h, d: 0 }; else own('texStorage2D', t, n, f, w, h); };
  gl.texStorage3D = function (t, n, f, w, h, d) { give(); if (t === gl.TEXTURE_2D_ARRAY && fits(n, f, w, h, d)) H = { t, n, f, w, h, d }; else own('texStorage3D', t, n, f, w, h, d); };
  gl.texSubImage2D = function (...a) {
    const [t, l, x, y] = a, img = a.length === 7 ? a[6] : null; if (t !== gl.TEXTURE_2D) { give(); return own('texSubImage2D', ...a); } const [w, h] = img ? size(img) : [a[4], a[5]];
    if (H && !H.d && !l && !x && !y && w === H.w && h === H.h && (img || a[8]) && !(img ?? a[8]).ujWhole) order(); else give();
    const q = half.get(now(t)); if (!q) return own('texSubImage2D', ...a); if (l) return own('texSubImage2D', t, l - 1, ...a.slice(2)); /* a picture that brings its own mip maps: its second one is the first here */ if (x || y || w !== q.w || h !== q.h) return part(w, h, q);
    shrink(t, now(t), w, h, 0, () => { if (img) own('texImage2D', t, 0, q.f, a[4], a[5], img); else own('texImage2D', t, 0, q.f, w, h, 0, a[6], a[7], a[8]); });
  };
  gl.texSubImage3D = function (...a) {
    const [t, l, x, y, z, w, h, d, f, ty, data] = a; if (t !== gl.TEXTURE_2D_ARRAY) { give(); return own('texSubImage3D', ...a); }
    if (H && H.d && !l && !x && !y && !z && w === H.w && h === H.h && d === H.d && data && !data.ujWhole) order(); else give();
    const q = half.get(now(t)); if (!q) return own('texSubImage3D', ...a); if (l) return own('texSubImage3D', t, l - 1, ...a.slice(2)); if (x || y || w !== q.w || h !== q.h || !data) return part(w, h, q);
    const T = now(t), S = w * h * 4, B = ArrayBuffer.isView(data) ? data : null; // layer by layer; a bitmap holds them one below the other
    for (let i = 0; i < d; i++) shrink(t, T, w, h, z + i, () => { if (B) own('texImage2D', gl.TEXTURE_2D, 0, q.f, w, h, 0, f, ty, B.subarray(i * S, (i + 1) * S)); else { own('pixelStorei', gl.UNPACK_SKIP_ROWS, i * h); own('texImage2D', gl.TEXTURE_2D, 0, q.f, w, h, 0, f, ty, data); own('pixelStorei', gl.UNPACK_SKIP_ROWS, 0); } });
  };
  gl.activeTexture = u => { if (H) give(); slot = u - gl.TEXTURE0; P.activeTexture.call(gl, u); };
  gl.bindTexture = (t, T) => { if (H) give(); if (t === gl.TEXTURE_2D) flats[slot] = T ?? null; else if (t === gl.TEXTURE_2D_ARRAY) piles[slot] = T ?? null; P.bindTexture.call(gl, t, T); };
  gl.deleteTexture = T => { if (H) give(); if (T) for (const L of [flats, piles]) for (let i = 0; i < L.length; i++) if (L[i] === T) L[i] = null; P.deleteTexture.call(gl, T); };
  gl.bindFramebuffer = (t, F) => { if (t !== gl.DRAW_FRAMEBUFFER) reads = F ?? null; P.bindFramebuffer.call(gl, t, F); };
  gl.deleteFramebuffer = F => { if (F && reads === F) reads = null; P.deleteFramebuffer.call(gl, F); };
  for (const n of ['framebufferTexture2D', 'framebufferTextureLayer', 'compressedTexSubImage2D', 'compressedTexSubImage3D', 'copyTexSubImage2D', 'copyTexSubImage3D', 'generateMipmap']) gl[n] = function (...a) { if (H) give(); return own(n, ...a); };
  return stats;
}
