// Rooms behind glass, shared by the generic facades and the landmarks: every room is a box behind the pane. The ray through the pane is cut with floor, ceiling, walls and
// one block of furniture, and the hit is looked up in a straight-on one-point-perspective picture of the room (tools/facades/rooms_jobs.mjs, bake_rooms.mjs), so shelves, counter and lamps
// shift against each other as you drive past. In front of it stands a cut-out layer with the goods on the window board. One texture read per layer.
// Needs fh, r8 in the shader before it (landmarks also uNight) and the uniforms of shopUniforms(ctx).
import { atlasTex, roomTex } from './atlas.js';
export const shopUniforms = ctx => ({ tRoom: roomTex(ctx), tDisp: { value: atlasTex(ctx, 'facade_display') }, uRoomT: { value: ROOM_T } });
// per cent of the picture from its top left corner: back wall x0 y0 x1 y1, then the piece of furniture that stands free in the room (its front face, down to the floor)
const PIC = [
  [26.5, 22, 73.5, 64], [20, 21, 81, 64, 20, 46, 90, 69], [28, 21, 72.5, 61, 39, 57, 62, 80], [30, 17, 73, 63], [23.3, 23.5, 77, 66], [21.5, 24.5, 75.8, 65, 27, 48, 72, 68], [31, 23, 68, 68, 39, 57, 61, 83.5], [30.5, 24.5, 70.5, 62, 41.5, 46, 56.5, 83],
  [28, 21, 73.5, 65], [21, 21.5, 79.5, 66], [31, 28, 68, 59, 37.5, 54, 61.5, 84], [28, 20, 72.5, 65, 27, 46, 65.5, 72], [24, 19.5, 76, 63, 27.5, 52, 73.5, 77], [19, 17, 87, 66, 14, 48, 86, 71], [25, 18, 74, 60, 36, 54, 64.5, 76], [24, 22, 77, 67, 38.5, 53, 61, 85],
  [23, 18.5, 76.5, 64, 33, 61, 67, 78], [21, 26, 76, 64], [21.5, 20, 78.5, 64], [26, 22, 74, 66, 43.5, 56, 56.5, 81.5], [28, 26, 70, 62, 38.5, 53, 62, 77], [26, 16, 74, 61, 61, 45, 77, 72], [24, 16.5, 76, 67], [24, 20, 77, 69, 29, 50, 71.5, 85],
  [23, 22.5, 79.5, 65, 30, 46.5, 77, 71.5], [30, 26.5, 70, 63, 39, 50, 60, 79.5], [21.5, 25, 78, 64.5], [30, 22.5, 71, 65, 37.5, 50, 63.5, 79.5],
  [22.5, 17.5, 80.5, 65, 40, 60, 60, 73.5], [23.5, 17, 76, 69.5, 26.5, 56, 52, 89], [20, 12, 81, 70.5, 26.5, 48.5, 71.5, 84], [20.5, 17, 79.5, 65, 34.5, 51, 65.5, 83], [28, 24.5, 72, 64], [26, 22.5, 73.5, 67.5]];
export const ROOMS = PIC.length, FLAT = 28;
const n4 = v => v.toFixed(4), table = f => PIC.map(q => { const v = f(q); return `vec4(${v.map(n4).join()})`; }).join(',\n');
const back = q => [q[0] / 100, 1 - q[3] / 100, q[2] / 100, 1 - q[1] / 100], block = q => { if (q.length < 8) return [0, 0, 0, 0]; const b = back(q), s = b[3] - b[1], vp = b[1] / (1 - s), yb = 1 - q[7] / 100; return [q[4] / 100, q[6] / 100, 1 - q[5] / 100, Math.max(0.05, Math.min(0.97, (1 / (1 - yb / vp) - 1) / (1 / s - 1)))]; };
const CELL = [-1, 0, 1, 2, 11, 3, 4, 5, 11, 6, -1, 4, 6, -1, 7, 10, 8, 2, 11, 9, 10, 5, 9, 11, -1, 3, 2, 1]; // window display per trade: cell of tDisp, -1 = none
// All tables in one uniform array: back walls, blocks of furniture, then the cells four by four. As constant arrays Direct3D wrote them into working memory again for every pixel of a facade, a bare wall too
const ROOM_T = new Float32Array([...PIC.flatMap(back), ...PIC.flatMap(block), ...CELL].map(v => +n4(v)));
const room = u => /* glsl */`
uniform sampler2DArray tRoom; uniform sampler2D tDisp; float gT = 0.;
${u ? `uniform vec4 uRoomT[${ROOM_T.length / 4}];` : `const vec4 RB[${ROOMS}] = vec4[${ROOMS}](${table(back)});
const vec4 RC[${ROOMS}] = vec4[${ROOMS}](${table(block)});
const int RD[${FLAT}] = int[${FLAT}](${CELL.join()});`}
/* p = metres from the room's end with the smaller u and from its floor (u runs to the viewer's left), par = lateral shift per metre of depth, S = width, height, depth, w = metres per pixel, gd = distance of the eye from the pane.
   rgb = lit room, a = 1 or more where a lamp or a bright surface glows; gT = depth of the hit */
vec4 picRoom(int L, vec2 p, vec2 par, vec3 S, vec2 w, float gd, bool mir) {
  if (!mir) { p.x = S.x - p.x; par.x = -par.x; }
  vec2 inv = 1. / (abs(par) + 1e-4), lim = vec2(par.x > 0. ? S.x - p.x : p.x, par.y > 0. ? S.y - p.y : p.y); float t = min(S.z, min(max(lim.x, 0.) * inv.x, max(lim.y, 0.) * inv.y));
  vec4 B = ${u ? 'uRoomT[L]' : 'RB[L]'}, C = ${u ? `uRoomT[L + ${ROOMS}]` : 'RC[L]'}; vec2 s = B.zw - B.xy, vp = B.xy / (1. - s), k = 1. / s - 1., sc = 1. / (1. + t / S.z * k), uv = vp + ((p + par * t) / S.xy - vp) * sc;
  if (C.w > .01 && t > C.w * S.z) { float tc = C.w * S.z; vec2 s2 = 1. / (1. + C.w * k), u2 = vp + ((p + par * tc) / S.xy - vp) * s2; if (u2.x > C.x && u2.x < C.y && u2.y < C.z) { uv = u2; t = tc; sc = s2; } }
  gT = t; vec2 wt = w * (1. + t / gd), g = wt * sc / S.xy; float side = t < S.z && lim.x * inv.x <= t + 1e-4 ? smoothstep(.8, 1.5, abs(par.x)) : 0., dt = wt.x * inv.x; if (side > 0.) g.x = max(abs(step(0., par.x) - vp.x) * k.x / S.z * sc.x * sc.x * dt, g.y * .5);
  g = min(g, vec2(.08)); vec3 c = textureGrad(tRoom, vec3(clamp(uv.x, .012, .988), 1. - clamp(uv.y, .014, .986), float(L)), vec2(g.x, 0.), vec2(0., g.y)).rgb;
  if (side > 0.) { // seen along the street only the first metre of the side wall shows, and the picture has few pixels there: that wall borrows the back wall's shelves
    vec2 v = B.xy + s * vec2(par.x > 0. ? 1. - t / S.z : t / S.z, clamp((p.y + par.y * t) / S.y, .01, .99)), h = min(vec2(dt / S.z, wt.y / S.y) * s, vec2(.05)); c = mix(c, textureGrad(tRoom, vec3(v.x, 1. - v.y, float(L)), vec2(h.x, 0.), vec2(0., h.y)).rgb * .85, side); }
  c *= c;
  return vec4(c, 1. + 2.2 * smoothstep(.55, .95, max(c.r, c.g)));
}
/* goods on the window board: q.x from the middle of the pane (viewer's left), q.y from the shop floor. rgb + coverage */
vec4 goods(int kind, vec2 q, vec2 par, uint sd, vec2 w, float gd) {
  int dk = clamp(kind, 0, ${FLAT - 1}); ${u ? `vec4 dv = uRoomT[${ROOMS * 2} + (dk >> 2)]; int dl = dk & 3, d = int(floor((dl == 0 ? dv.x : dl == 1 ? dv.y : dl == 2 ? dv.z : dv.w) + .5));` : 'int d = RD[dk];'} if (d < 0) return vec4(0.); vec4 k = vec4(0.); float flip = (sd & 1u) == 1u ? -1. : 1., off = (r8(sd, 4) - .5) * .5;
  vec2 e = q + par * .34, sz = d == 1 || d == 2 || d == 11 ? vec2(3., 2.) : vec2(2.1, 1.4), uv = vec2(.5 - flip * (e.x + off) / sz.x, (e.y - .43) / sz.y), cell = vec2(float(d % 3), 3. - float(d / 3)), g = min(w * (1. + .34 / gd) / sz, vec2(.06)) * vec2(1. / 3., .25);
  uv.x = 1. - abs(mod(uv.x, 2.) - 1.);      // the row of goods goes on mirrored
  if (uv.y > 0. && uv.y < 1.) { k = textureGrad(tDisp, (cell + clamp(uv, .008, .992)) * vec2(1. / 3., .25), vec2(g.x, 0.), vec2(0., g.y)); k.rgb /= max(k.a, .004); k.rgb *= k.rgb; }
  float tp = par.y < -1e-3 ? (.43 - q.y) / par.y : 9.;
  if (tp > 0. && tp < .72) { vec3 b = mix(vec3(.5, .47, .42), vec3(.2, .13, .08), step(.5, r8(sd, 12))) * (.55 + .45 * smoothstep(.0, .3, abs(tp - .36))); k = vec4(mix(b, k.rgb, k.a), 1.); }
  return k;
}
`;
export const ROOM_GLSL = room(true);
/* for the landmarks. q.x to the viewer's right from the bay centre, q.y from the shop floor; kinds 1..10. rgb albedo, a = how strongly it is lit */
export const SHOP_GLSL = /* glsl */`${room(false)}
vec4 shopRoom(vec2 q, vec2 par, vec2 size, int kind, uint sd, vec2 w) {
  kind = clamp(kind, 1, 10); int K = kind; if ((sd & 3u) == 1u) K = kind == 3 ? 26 : kind == 2 ? 27 : kind == 5 ? 25 : kind == 7 ? 19 : kind == 4 ? 18 : kind; else if ((sd & 3u) == 2u) K = kind == 3 ? 22 : kind == 2 ? 16 : kind == 9 ? 12 : kind == 6 ? 15 : kind;
  vec2 a = vec2(-q.x, q.y), b = vec2(-par.x, par.y); vec3 S = vec3(max(size.x, size.y * 1.45), size.y, 5.);
  vec4 r = picRoom(K, a + vec2(S.x * .5, 0.), b, S, w, 7., (sd & 16u) == 16u); float gT0 = gT; vec4 g = goods(K, a, b, sd >> 5, w, 7.);
  float k = .06 + .28 * exp(-.5 * gT0);
  return vec4(mix(r.rgb * k, g.rgb * .85, g.a), mix(r.a * mix(.8, 1.9, uNight) * .34 / k, mix(.12, .6, uNight), g.a));
}
`;