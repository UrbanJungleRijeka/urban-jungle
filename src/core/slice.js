// Long work in small pieces, so that the menu stays usable while the city is built behind it.
//   const S = ctx.slice;
//   for (const row of rows) { place(row); if (S.due) await S.rest(); }          a loop: ask after every piece, a piece should take 5 ms at the most
//   await S.run(steps());                                                         a generator that yields between its pieces
// `due` costs one look at the clock. rest() gives the thread back for one round of input and painting and returns when it is free again. Without a menu (test pages) nothing is ever due.
export class Slice {
  /** ms: how long the thread may be kept before others get it */
  constructor(ms = 10) { this.ms = ms; this.on = false; this.t = 0; this.rests = 0; this.longest = 0; const c = new MessageChannel(), wait = []; c.port1.onmessage = () => { this.t = performance.now(); wait.shift()?.(); }; c.port1.unref?.(); this._next = () => new Promise(r => { wait.push(r); c.port2.postMessage(0); }); }
  get due() { return this.on && performance.now() - this.t > this.ms; }
  /** a message comes after whatever the browser holds ready: keys, clicks, the next picture */
  rest() { const d = performance.now() - this.t; if (d > this.longest) this.longest = d; this.rests++; return this._next(); }
  async run(gen) { for (;;) { const r = gen.next(); if (r.done) return r.value; if (this.due) await this.rest(); } }
}
