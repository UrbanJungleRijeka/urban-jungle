// Shaders without the keyword `flat`, for Apple's browsers.
// WebKit is known to lose the WebGL picture while it compiles shaders with `flat` values (bugs.webkit.org 286648 and 286297, iOS), and its Metal layer has to rewrite the index list of every such draw,
// because WebGL takes a flat value from the last corner of a triangle and Metal from the first. All our flat values are the same at the three corners, so an ordinary varying gives the same picture.
// A whole number cannot be an ordinary varying: the style number of the walls (world/buildings/facade.js) travels as a float and is rounded where it is read.
const UA = globalThis.navigator?.userAgent ?? '';
/** iPhone, iPad and Safari on a Mac; every browser on an iPhone is WebKit */
export const WEBKIT = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && /AppleWebKit/.test(UA) && !/Chrome|Chromium|Edg/.test(UA));

export function withoutFlat(src) {
  if (!/\bflat\s+varying\b/.test(src)) return src;
  return src.replace(/\bflat\s+varying\s+highp\s+int\s+vSt\s*;/g, '\nvarying highp float vStF;\n#define vSt int( vStF + .5 )\n').replace(/\bvSt\s*=\s*int\(\s*aSt\s*\+\s*\.5\s*\)\s*;/g, 'vStF = aSt;').replace(/\bflat\s+varying\b/g, 'varying');
}
/** gl: the context of the game; on: normally WEBKIT, ?noflat=1 for tests elsewhere */
export function noFlat(gl, on = WEBKIT) { if (!on) return; const put = gl.shaderSource.bind(gl); gl.shaderSource = (shader, src) => put(shader, withoutFlat(src)); }
