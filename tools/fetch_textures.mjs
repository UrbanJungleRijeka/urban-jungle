// Downloads the shared CC0 texture set from Poly Haven (1k jpg) into public/textures. Skips files already present.
import fs from 'node:fs';
const SET = { asphalt: 'asphalt_02', asphalt_worn: 'worn_asphalt', concrete: 'brushed_concrete', concrete_floor: 'concrete_floor_worn_001', pavers: 'concrete_pavers', stone_paving: 'patterned_paving', cobble: 'cobblestone_floor_08', plaster: 'plastered_wall_04', plaster_worn: 'damaged_plaster', stone_wall: 'old_stone_wall', stone_blocks: 'castle_brick_02_white', brick: 'brick_wall_001', roof_tiles: 'clay_roof_tiles_02', roof_metal: 'box_profile_metal_sheet', grass: 'leafy_grass', rock: 'cliff_side', gravel: 'gravel_floor', bark: 'bark_platanus', planks: 'weathered_planks', rust: 'rusty_painted_metal', leather: 'fabric_leather_02', fabric: 'denim_fabric_03' };
const M = { diff: 'Diffuse', nor: 'nor_gl', rough: 'Rough' }; let n = 0, bytes = 0;
await Promise.all(Object.entries(SET).map(async ([k, slug]) => {
  if (Object.keys(M).every(m => fs.existsSync(`public/textures/${k}_${m}.jpg`))) return;
  const r = await fetch(`https://api.polyhaven.com/files/${slug}`, { headers: { 'User-Agent': 'texture-fetch/1.0' } }); if (!r.ok) return console.log('FAIL', k, slug, r.status);
  const f = await r.json();
  for (const [m, src] of Object.entries(M)) { const u = f[src]?.['1k']?.jpg?.url; if (!u) { console.log('no', k, m); continue; } const d = Buffer.from(await (await fetch(u, { headers: { 'User-Agent': 'texture-fetch/1.0' } })).arrayBuffer()); fs.writeFileSync(`public/textures/${k}_${m}.jpg`, d); n++; bytes += d.length; }
}));
console.log('downloaded', n, 'files', (bytes / 1e6).toFixed(1), 'MB; total', fs.readdirSync('public/textures').length);
