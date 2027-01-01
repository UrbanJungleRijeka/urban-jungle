// The words of the live connection (docs/ONLINE.md, "Live"). One file for the game and for the service, so both always read the same bytes. No DOM, no node.
// Text messages are JSON (who is there), binary ones are places on the road, little endian.
/** raise it when the bytes change: the service answers an older game with 'old', the game then plays alone */
export const LIVE = 1;
/** poses per second while the car moves, and seconds between two signs of life */
export const RATE = 10, BEAT = 10;
/** kinds of binary messages: game -> service one pose, "I am not in the city"; service -> game many poses, where everybody is */
export const POSE = 1, OUT = 2, CARS = 3, ALL = 4;
export const F = { brake: 1, lights: 2, boost: 4, still: 8, left: 16, right: 32, /** in the helicopter. The service hands the flags on unread; an older game shows a car up there */ fly: 64 };
/** bytes of one pose: clock u16 (ms, runs over after 65 s), flags u8, spare u8, x y z f32, quaternion 4 x i16 */
export const POSE_BYTES = 24, ONE = 1 + POSE_BYTES, CAR = 2 + POSE_BYTES, DOT = 6;
/** the city with the region round it, in metres; whoever says he is elsewhere is not believed */
export const EDGE = { x: 20000, z: 20000, low: -200, high: 1500 };

export function writePose(d, o, p) {
  d.setUint16(o, p.t & 65535, true); d.setUint8(o + 2, p.f); d.setUint8(o + 3, 0); d.setFloat32(o + 4, p.x, true); d.setFloat32(o + 8, p.y, true); d.setFloat32(o + 12, p.z, true);
  for (let i = 0; i < 4; i++) d.setInt16(o + 16 + i * 2, Math.max(-32767, Math.min(32767, Math.round(p.q[i] * 32767))), true);
}
export function readPose(d, o, p = {}) {
  p.t = d.getUint16(o, true); p.f = d.getUint8(o + 2); p.x = d.getFloat32(o + 4, true); p.y = d.getFloat32(o + 8, true); p.z = d.getFloat32(o + 12, true);
  const q = p.q ??= [0, 0, 0, 1]; for (let i = 0; i < 4; i++) q[i] = d.getInt16(o + 16 + i * 2, true) / 32767; return p;
}
/** is this a place where a car can be? NaN fails every comparison */
export const fits = p => Math.abs(p.x) <= EDGE.x && Math.abs(p.z) <= EDGE.z && p.y >= EDGE.low && p.y <= EDGE.high && Math.abs(Math.hypot(...p.q) - 1) < 0.02;
