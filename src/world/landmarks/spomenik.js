// Two monuments. Forms, counts and colours from the comparison agent (bridge Sep 2026, garden Jul 2026).
import { Builder, frame, arc } from './kit.js';
const PI = Math.PI, ring = (F, u0, u1, w0, w1) => [[u0, w1], [u1, w1], [u1, w0], [u0, w0]].map(([u, w]) => { const p = F(u, 0, w); return [p[0], p[2]]; });

/** the upright part of the white bridge over Mrtvi kanal: two plain slabs with an open gap at the car park end. Place: across the end of the bridge, from the two quay fences of OpenStreetMap that leave it open.
 *  9 m high, 0.65 m thick and 5.4 m wide in all: published numbers of the bridge (divisare.com, 3lhd.com). Seen from the square the left one is the broader: comparison agent. CHECK: width of the two and of the gap, and that the path goes through it */
export function mostBranitelja(K) {
  const b = K.b('most_branitelja'), A = [336.12, 213.97], B = [333.41, 218.93], l = Math.hypot(A[0] - B[0], A[1] - B[1]), d = [(A[0] - B[0]) / l, (A[1] - B[1]) / l], n = [-d[1], d[0]], c = [(A[0] + B[0]) / 2 + n[0] * 1.8, (A[1] + B[1]) / 2 + n[1] * 1.8];
  const Y = K.G.heightAt(c[0], c[1]), at = s => [c[0] - n[0] * 0.325 + d[0] * s, c[1] - n[1] * 0.325 + d[1] * s], F = frame(at(-2.7), at(2.7), Y), TH = 0.65, H = 9; b.flood = (x, y) => 0.08 + 0.14 * Math.max(0, 1 - (y - Y) / 7); // F: u along the slabs, from the right end to the left end as seen from the square
  for (const [u0, u1] of [[0, 1.2], [2.4, 5.4]]) {
    b.set('paint', '#c9cac5', false); b.box(F, u0, u1, -0.6, H, -TH, 0, false, true);
    if (!Builder.level) { b.set('paint', '#a3a5a1', true); for (let v = 0.3; v < H - 0.1; v += 0.3) { b.rect(F, u0, u1, v, v + 0.018, 0.006); const R = frame([F(u1, 0, -TH)[0], F(u1, 0, -TH)[2]], [F(u0, 0, -TH)[0], F(u0, 0, -TH)[2]], Y); b.rect(R, 0, u1 - u0, v, v + 0.018, 0.006); for (const [p, q] of [[F(u1, 0, 0), F(u1, 0, -TH)], [F(u0, 0, -TH), F(u0, 0, 0)]]) b.rect(frame([p[0], p[2]], [q[0], q[2]], Y), 0, TH, v, v + 0.018, 0.006); } }
    K.C.addRing(ring(F, u0, u1, -TH, 0), Y - 1, Y + H, 'building');
  }
  K.point('Most hrvatskih branitelja', c[0], c[1], 24); K.done(b);
}

/** pale stone block with a round top and one tall recess, in the garden of the villa on Ulica Ivana Pavla II. CHECK, own choice: place behind the long wall east of the gate and behind the mapped drive, all sizes */
export function spomenVrt(K) {
  const b = K.b('spomen_vrt'), x = -371.5, z = -197.0, Y = K.G.heightAt(x, z), n = [0.301, 0.954], W = 1.5, TH = 0.7, S = 3.5, L = Builder.level, F = frame([x + n[0] * TH / 2 - n[1] * W / 2, z + n[1] * TH / 2 + n[0] * W / 2], [x + n[0] * TH / 2 + n[1] * W / 2, z + n[1] * TH / 2 - n[0] * W / 2], Y), c = W / 2; b.flood = () => 0.05;
  const top = arc(c, S, c, c, L ? 6 : 18, PI, 0), body = [[0, -0.5], [W, -0.5], ...top.slice().reverse()], h = 3.1, r0 = c - 0.27, r1 = c + 0.27, v0 = 0.35, v1 = v0 + h;
  b.set('dress', '#8f8d85', false); b.poly(F, body, -TH, -0.24); // back part, front left open by the pieces below
  const rim = [[0, -0.5], [r0, -0.5], [r0, v1], [0, v1]], rim2 = [[r1, -0.5], [W, -0.5], [W, v1], [r1, v1]], head = [[0, v1], [W, v1], ...top.slice().reverse()]; b.poly(F, rim, -0.24, 0); b.poly(F, rim2, -0.24, 0); b.poly(F, head, -0.24, 0); b.box(F, r0, r1, -0.5, v0, -0.24, 0);
  const R = frame([F(W, 0, -TH)[0], F(W, 0, -TH)[2]], [F(0, 0, -TH)[0], F(0, 0, -TH)[2]], Y); b.poly(R, body, -0.02, 0, false);
  if (!L) { b.set('dress', '#6a6861', true); b.rect(F, r0, r1, v0, v1, -0.235); b.drip(F, 0.1, 0.5, S + 0.1, 1.5, 0.5); b.drip(F, W - 0.42, W - 0.1, S, 1.1, 0.45, 0.018); b.splash(F, 0, r0, 0, 0.6, 0.5); b.splash(F, r1, W, 0, 0.6, 0.5); }
  K.C.addRing(ring(F, 0, W, -TH, 0), Y - 1, Y + S + c, 'building'); K.done(b);
}
