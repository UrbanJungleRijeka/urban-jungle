// Long work of this module is written as generators that yield between short pieces (core/slice.js).
/** all pieces at once */
export const now = g => { for (;;) { const r = g.next(); if (r.done) return r.value; } };
/** pieces with pauses in between when ctx.slice asks for them (city built behind the menu) */
export const run = (ctx, g) => ctx.slice ? ctx.slice.run(g) : now(g);
/** a pause between two pieces of an async function, if one is due */
export const rest = async ctx => { if (ctx.slice?.due) await ctx.slice.rest(); };
