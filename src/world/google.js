// Optional: Google Photorealistic 3D Tiles, streamed live with the player's own API key (VITE_GOOGLE_MAPS_KEY in .env.local).
// Google's terms: display only, no storing, extracting or tracing, and the attribution line must stay visible. Nothing here writes tiles anywhere.
// Physics, roads and collisions stay on the OpenStreetMap city; this only swaps what is drawn. Toggle with action 'google' (key G).
import * as THREE from 'three';
export const ORIENT = { azimuth: Math.PI }; // makes +x east and +z south, like the rest of the game (checked in tools/check_google_frame.mjs)
export async function create(ctx) {
  const key = import.meta.env?.VITE_GOOGLE_MAPS_KEY; if (!key || ctx.auto) return { available: false };
  const [{ TilesRenderer }, { GoogleCloudAuthPlugin, ReorientationPlugin, GLTFExtensionsPlugin, TilesFadePlugin }, { DRACOLoader }] = await Promise.all([
    import('3d-tiles-renderer'), import('3d-tiles-renderer/plugins'), import('three/examples/jsm/loaders/DRACOLoader.js')]);
  const m = ctx.city.meta, geoid = +(import.meta.env.VITE_GOOGLE_HEIGHT_OFFSET ?? 45); // ellipsoid height of sea level around Rijeka, about 45 m
  const credit = Object.assign(document.createElement('div'), { className: 'google-credit' });
  credit.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:4px;z-index:50;font:12px system-ui;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000;display:none;pointer-events:none;white-space:nowrap';
  document.body.append(credit);
  let tiles = null, on = false, next = 0; const size = new THREE.Vector2(), list = [];
  const swap = () => { for (const n of ['buildings', 'landmarks', 'streets', 'props']) { const g = ctx.mods[n]?.group; if (g) g.visible = !on; } if (tiles) tiles.group.visible = on; credit.style.display = on ? '' : 'none'; };
  const toggle = () => {
    on = !on;
    if (on && !tiles) {
      tiles = new TilesRenderer();
      tiles.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: key, autoRefreshToken: true }));
      tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}draco/`) }));
      if (TilesFadePlugin) tiles.registerPlugin(new TilesFadePlugin());
      tiles.registerPlugin(new ReorientationPlugin({ lat: m.lat0 * THREE.MathUtils.DEG2RAD, lon: m.lon0 * THREE.MathUtils.DEG2RAD, height: geoid, ...ORIENT }));
      tiles.addEventListener('load-error', e => { console.error('Google 3D Tiles', e.error); ctx.events.emit('toast', { text: 'Google 3D prikaz nije dostupan za ovaj ključ.', kind: 'warn' }); if (on) toggle(); });
      tiles.setCamera(ctx.camera); ctx.scene.add(tiles.group);
    }
    swap(); ctx.events.emit('toast', { text: on ? 'Google 3D prikaz: uključen' : 'Google 3D prikaz: isključen', kind: 'info' });
  };
  ctx.events.on('action', a => { if (a.name === 'google') toggle(); });
  addEventListener('keydown', e => { if (e.code === 'KeyG' && !e.repeat && !ctx.state.paused && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '')) toggle(); });
  return {
    available: true, toggle, get on() { return on; },
    update() {
      if (!on || !tiles) return; ctx.renderer.getSize(size); tiles.setResolutionFromRenderer(ctx.camera, ctx.renderer); ctx.camera.updateMatrixWorld(); tiles.update();
      const t = performance.now(); if (t > next) { next = t + 500; list.length = 0; tiles.getAttributions(list); credit.textContent = `Google Maps · ${list.filter(a => a.type === 'string').map(a => a.value).join('; ')}`; }
    },
  };
}
