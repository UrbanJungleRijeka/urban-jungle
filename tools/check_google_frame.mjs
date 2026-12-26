// Checks that the Google tile frame lands on our map frame: a point 1 km north / east / 100 m up must map to (0,0,-1000) / (1000,0,0) / (0,100,0).
import * as THREE from 'three'; import { TilesRenderer } from '3d-tiles-renderer'; import { ReorientationPlugin } from '3d-tiles-renderer/plugins'; import fs from 'node:fs';
const m = JSON.parse(fs.readFileSync('public/data/city.json')).meta, R = Math.PI / 180, t = new TilesRenderer(), p = new ReorientationPlugin({ lat: m.lat0 * R, lon: m.lon0 * R, height: 0, azimuth: Math.PI });
p.tiles = t; p.transformLatLonHeightToOrigin(m.lat0 * R, m.lon0 * R, 0, Math.PI, 0, 0); t.group.updateMatrixWorld(true);
const f = (la, lo, h) => { const v = new THREE.Vector3(); t.ellipsoid.getCartographicToPosition(la * R, lo * R, h, v); return v.applyMatrix4(t.group.matrixWorld).toArray().map(n => +n.toFixed(2)); };
console.log('north 1 km', f(m.lat0 + 1000 / m.kz, m.lon0, 0), 'east 1 km', f(m.lat0, m.lon0 + 1000 / m.kx, 0), 'up 100', f(m.lat0, m.lon0, 100));
