/** metres per texture tile, by look and by merged material */
/** run a generator to its end in one go; core/slice.js runs the same generators in small pieces while the menu is open */
export const drain = g => { for (;;) { const r = g.next(); if (r.done) return r.value; } };
export const TILE = { solid: 3, masonry: 4, plaster: 3, band: 3, stone: 4, paint: 3, orn: 1, shop: 1, grime: 1, ashlar: 4, stripe: 3, stripeR: 3, stripeB: 1.28, lead: 1, brick: 1.28, opeka: 1.28, dress: 4, rustic: 4, slab: 3, rubble: 3, tiles: 2.6, copper: 2.4, glass: 1, sign: 1, water: 4, jet: 1 };
