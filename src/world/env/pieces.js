// The sky, the sea and the maps of light are built behind the open menu, on the same thread: in small pieces (core/slice.js), and without waiting for the shader compiler (core/warm.js).
// Without a slice, or with it switched off (test pages), nothing here waits: everything is done in one go, with the same result.
const nap = () => new Promise(r => setTimeout(r, 6)), on = ctx => !!ctx.slice?.on;
/** a generator from start to end, at once */
export const whole = gen => { for (;;) { const r = gen.next(); if (r.done) return r.value; } };
/** runs a generator that yields between its pieces */
export async function steps(ctx, gen) { if (ctx.slice) return ctx.slice.run(gen); return whole(gen); }
/** a place between two pieces */
export async function rest(ctx) { const S = ctx.slice; if (S?.due) await S.rest(); }
/** ask(): ctx.warm.can(...) for something that is about to be drawn. Comes back when its programs are there */
export async function ready(ctx, ask) {
  if (!on(ctx) || !ctx.warm?.can) return; const end = performance.now() + 20000;
  while (!ask()) { if (performance.now() > end) { console.warn('[env] a program is late: drawn without waiting any longer'); return; } await nap(); ctx.warm.poll(); }
}
/** comes back when the card has done everything sent so far: big pictures go there in strips, so that the menu can draw in between, and reading back does not hold up the thread */
export async function settled(ctx) {
  if (!on(ctx)) return; const gl = ctx.renderer.getContext(), f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!f) return; gl.flush(); const end = performance.now() + 5000;
  do await nap(); while (gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED && !gl.isContextLost() && performance.now() < end); gl.deleteSync(f);
}
