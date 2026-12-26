// Phones: asks for data/props_phone.bin (props/ready.js reads it). Small and without the rest of the props, so that main.js can call it at the very start: the file comes in while the map and the city are being made.
// It waits as a Blob, packed: the browser may keep that outside the memory of the page, and each part is taken out only when its turn comes.
const BASE = import.meta.env?.BASE_URL ?? '/'; let p = null;
/** -> Promise of a Blob, the same one every time; let go of it with drop() */
export const ask = () => p ??= fetch(`${BASE}data/props_phone.bin`, { priority: 'low' }).then(r => { if (!r.ok) throw new Error(`status ${r.status}`); return r.blob(); }).catch(e => { p = null; throw e; }); // low: map and menu first; after a fault the next one who asks tries again
export const drop = () => { p = null; };
