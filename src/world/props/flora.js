// Vegetation entry point used by props.js. The work is in ./flora/: data (loading), material (shaders), pool (instancing and detail levels), system (species), plant (where things grow).
// Meshes and leaf pictures are baked by tools/bake_flora.mjs.
import { createFlora as make } from './flora/system.js';
import { plantCity, restorePlants } from './flora/plant.js';
export { plantCity };
/** opt.restored: the plants come with the finished props. Then call flora.restore(data) in the place of plantCity(); data is what flora.dump() gave after finalize() */
export async function createFlora(ctx, P, opt) { const f = await make(ctx, P, opt); f.restore = data => restorePlants(ctx, P, f, data); return f; }
