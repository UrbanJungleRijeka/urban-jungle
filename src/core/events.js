export class Emitter {
  _l = new Map();
  on(t, f) { if (!this._l.has(t)) this._l.set(t, new Set()); this._l.get(t).add(f); return () => this._l.get(t).delete(f); }
  emit(t, d) { this._l.get(t)?.forEach(f => { try { f(d); } catch (e) { console.error(`[event ${t}]`, e); } }); }
}
