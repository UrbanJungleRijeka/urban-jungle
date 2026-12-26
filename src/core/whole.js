// Pictures go to the graphics card in one piece. three.js 0.187 (pinned) first orders the room (texStorage) and then fills it (texSubImage). Chrome on Windows (ANGLE, Direct3D 11) keeps a second copy
// of everything that arrives through texSubImage: 192 MB of pictures took 421 MB for good, and 208 MB when the same data came through texImage. So the two calls are joined into one here.
// Only when a whole picture follows its order at once, which is what three.js does at the first upload. Changes of a picture later, render targets, depth and compressed pictures stay as they are.
const PLAIN = new Set([0x8058, 0x8C43, 0x8229, 0x822B, 0x822D, 0x822F, 0x881A, 0x8C3D, 0x8C3A, 0x8814, 0x822E, 0x8230]); // RGBA8 SRGB8_ALPHA8 R8 RG8 R16F RG16F RGBA16F RGB9_E5 R11F_G11F_B10F RGBA32F R32F RG32F
export function wholePictures(gl) {
  const stats = { joined: 0, plain: 0, slow: 0 }, P = Object.getPrototypeOf(gl), own = n => P[n]; let H = null; // H: an order that waits for its picture
  /** what waits for nothing gets the room it ordered */
  const give = () => { const h = H; H = null; if (!h || h.got) return; stats.plain++; if (h.d) own('texStorage3D').call(gl, h.t, h.n, h.f, h.w, h.h, h.d); else own('texStorage2D').call(gl, h.t, h.n, h.f, h.w, h.h); };
  const size = (h, l) => [Math.max(1, h.w >> l), Math.max(1, h.h >> l)], first = h => { if (!h.got) { h.got = true; gl.texParameteri(h.t, gl.TEXTURE_MAX_LEVEL, h.n - 1); } stats.joined++; };
  gl.texStorage2D = function (t, n, f, w, h) { give(); if (t === gl.TEXTURE_2D && PLAIN.has(f)) H = { t, n, f, w, h, d: 0, got: false }; else own('texStorage2D').call(gl, t, n, f, w, h); };
  gl.texStorage3D = function (t, n, f, w, h, d) { give(); if (t === gl.TEXTURE_2D_ARRAY && PLAIN.has(f)) H = { t, n, f, w, h, d, got: false }; else own('texStorage3D').call(gl, t, n, f, w, h, d); };
  gl.texSubImage2D = function (...a) { const h = H, [t, l, x, y] = a; if (h && !h.d && h.t === t) { const [w, hh] = size(h, l), img = a.length === 7 ? a[6] : null, W = img ? img.naturalWidth || img.videoWidth || img.displayWidth || img.width : a[4], S = img ? img.naturalHeight || img.videoHeight || img.displayHeight || img.height : a[5];
      if (!x && !y && W === w && S === hh && (img || (a[8] && a.length === 9))) { first(h); const s = performance.now(); if (img) own('texImage2D').call(gl, t, l, h.f, a[4], a[5], img); else own('texImage2D').call(gl, t, l, h.f, w, hh, 0, a[6], a[7], a[8]); stats.slow = Math.max(stats.slow, performance.now() - s); return; } if (!h.got) give(); }
    own('texSubImage2D').apply(gl, a); };
  gl.texSubImage3D = function (...a) { const h = H, [t, l, x, y, z, w, hh, d, f, ty, data] = a; if (h && h.d && h.t === t) { const [W, S] = size(h, l); if (!x && !y && !z && w === W && hh === S && d === h.d && data && a.length === 11) { first(h); const s = performance.now(); own('texImage3D').call(gl, t, l, h.f, w, hh, d, 0, f, ty, data); stats.slow = Math.max(stats.slow, performance.now() - s); return; } if (!h.got) give(); }
    own('texSubImage3D').apply(gl, a); };
  for (const n of ['bindTexture', 'activeTexture', 'framebufferTexture2D', 'framebufferTextureLayer', 'compressedTexSubImage2D', 'compressedTexSubImage3D', 'copyTexSubImage2D', 'generateMipmap']) gl[n] = function (...a) { if (H) give(); return own(n).apply(gl, a); };
  return stats;
}
