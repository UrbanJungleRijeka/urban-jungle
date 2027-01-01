# Urban Jungle: Rijeka. Module contract

Modern three.js (0.187, WebGL2) remake of the 2005 Croatian driving game "Urban Jungle". v1 = Rijeka city centre, true 1:1 scale, one car with one interior. Since then: the region around it, a helicopter, other players, and traffic and people in free roam (`LIFE.md`).

## World frame
1 unit = 1 m. **x = east, y = up, z = SOUTH** (north is -z). Origin 45.3275 N 14.4425 E (just NW of Korzo). Extents x -1370..1370, z -832..776. Sea level y = 0.
Heading: compass degrees (0 = north = -z, 90 = east = +x). A car model faces **-z** at rotation 0; `rotation.y = -heading`.
lat/lon -> x = (lon-lon0)*kx, z = -(lat-lat0)*kz (`city.meta`).

## Data: `ctx.city` (baked by tools/bake_city.py from OpenStreetMap; do not edit by hand)
- `edges[]` road graph: `{a,b,cls,w,lanes,one,layer,bridge,tunnel,name,speed,surface,access,service,turn,lanesF,lanesB,len,pts:[[x,y,z]..]}`; pts are 4 m or less apart, y solved & smooth. `layer!=0` = deck (bridge/tunnel), NOT part of the terrain.
- `nodes[]` [x,y,z] junctions. `restrictions[]`.
- `buildings[]` `{id,name,type,style:historic|house|apartment|tower|industrial|utility|church,levels,h,minH,roof,roofH,color,roofColor,mat,part,street,no,y0,y1,area,ring:[[x,z]..],holes}`; y0/y1 = lowest/highest ground at the outline. `h` counts from y1 (extend walls down to y0-0.5).
- `surfaces` disjoint ground polygons `{ring,holes}` by kind: road, sidewalk, pedestrian, steps, parking, pitch, rail, grass, paved, wild. `land`, `sea`, `river` (strips with z0,y0,z1,y1 water heights).
- `points[]` `{kind,type,x,y,z,name?}` trees (465), crossings, traffic_signals, stop, give_way, bus_stop, benches, shops, cafes... highway points also have edge, s, dir (atan2(dz,dx) of the road), layer.
- `lines[]` `{kind: barrier|railway|steps|tree_row|cliff|footbridge, type, h, w, layer, tunnel, bridge, pts}`.
docs/map_overview.png is the map (north up, 1 px = 1 m, px = x+1370, z+832). docs/height_overview.png: red = height, green = slope.

## Shared services (import, never duplicate)
- `ctx.ground` (src/core/ground.js): `heightAt(x,z)`; `surfaceAt(x,z)`; `sample(x,z,yHint,out)` for physics; `isWater`. **Every mesh on the ground must sit at heightAt + OFFSET[kind]**, subdivided so no edge spans more than ~6 m on slopes. Otherwise the car sinks or floats.
  - **Where the heights of the slopes come from: nothing was measured on site.** Since release, `src/world/streets/climb.js` gives eleven groups of streets (Račkoga, Ružićeva, Vidikovac, Rakovca, Bulevar and others) an even line between fixed points, and the hill beside them moves along, down to nothing 110 m away. The fixed points are heights of our own coarse terrain model, except two: 87.4 m at the junction Vidikovac/Bošket and 135 m on Valkovića. Those two rest on step counts in OpenStreetMap times an ASSUMED height of one step: 20 cm at Stube Petra Kružića, 18 cm at the stairs of Put Vinka Valkovića. If the real steps are higher or lower, these two heights are wrong in the same proportion. `heights.bin` itself is unchanged.
- `ctx.roads` (roads.js): `nearest(x,z,y,maxD)`, `route(from,to)`.
- `ctx.colliders` (collide.js): `addSegment/addRing/addCircle`. Whoever draws a solid thing registers its collider.
- `ctx.textures`: `pbr(name)` / `tex(file,srgb)`; library in public/textures: asphalt asphalt_worn concrete concrete_floor pavers stone_paving cobble plaster plaster_worn stone_wall stone_blocks brick roof_tiles roof_metal grass rock gravel bark planks rust leather fabric (each _diff _nor _rough .jpg, 1k, tiles). UVs in metres/tile size. Extra textures: draw on canvas, or add to the library; share materials.
- `ctx.shared` uniform objects `{uTime,uWet,uNight,uRain}` (0..1, driven by environment). Put the same object in your shader uniforms (onBeforeCompile) for wet roads, lit windows, lamps.
- `ctx.events`: `on/emit`. `ctx.state` `{paused,started,time}`. `ctx.quality` (quality.js). `ctx.settings` persisted by ui as localStorage `uj3.settings`.

## Modules: each exports `async create(ctx)` and returns an object, optionally with `update(step, dt)` (step = 0 when paused)
| file | returns besides update |
|---|---|
| world/environment.js | `setTime(h)`, `setWeather(name, instant)`, `time`, `weather`, `sun`, `flash()`; sky, sun/moon + follow shadow, fog, sea + river water, clouds, rain, env map; drives ctx.shared |
| world/post.js | `render(dt)`, `resize(w,h)` |
| world/streets.js | ground surfaces, kerbs, markings, quay walls, bridges, tunnels, rails, steps |
| world/landmarks.js | `skip:Set<building id>`; runs BEFORE buildings, which must not draw ids in `ctx.mods.landmarks.skip` |
| world/buildings.js | generic buildings, roofs, shopfronts |
| world/props.js | trees, lamps, signals, signs, bus stops, boats, cranes; `signals`: array `{x,y,z,edge,s,stopDir:{x,z},state()->'red'|'yellow'|'green'|'redyellow'}` |
| vehicle/physics.js | `state` (below), `reset({x,z,heading}?)`, `spec` |
| vehicle/car.js | `group`, `interior`, `setLights`, exterior + interior meshes |
| vehicle/heli.js, heli_model.js, heli_view.js | the helicopter of free roam, loaded when somebody chooses it (Esc, Vehicle). `vehicle.fly()` answers ok, roof or no; `vehicle.land()` puts the car on the nearest road; `vehicle.flight` is null in the car. While it flies it writes `vehicle.state` itself (`flying`, `alt`, `climb`, `landed`), the car's two lamps are the landing light. `vehicle.reset()` always ends the flight. Sound: audio/rotor.js |
| vehicle/cameras.js | `set(name)`, `next()`, `mode`: cockpit, hood, chase, far, orbit/photo |
| vehicle/input.js | `state {throttle,brake,steer,handbrake,clutch,shiftUp,shiftDown,lookX,lookY}`, `override(obj|null)`, `onAction(name,fn)`; keyboard, gamepad; emits `action` events |
| audio/audio.js | WebAudio synthesis: engine, tyres, wind, rain, horn, impact, UI, city ambience |
| game/game.js | missions, driving school, traffic rules, money, damage; `hud` data for ui |
| ui/ui.js | menu, HUD, minimap, GPS, settings, pause, photo mode |

### Houses in a thread of their own
`buildings.create` takes the finished houses from `ctx.houses` (`world/buildings/thread.js`) or calls `plan(ctx)` itself. Both ways run the same `plan()` on the same map, so the result is equal bit by bit and there is no baked file that could be out of date.
- Off for now, because its gain is not proven: only `?thread=1` uses it. `main.js` then calls `begin()` as soon as the ground is there. `house_worker.js` makes its own map, ground and roads from the same bytes, builds, and hands over finished buffers, solids in order, houses, relief cells and the board of signs.
- `take()` enters nothing before all of it has arrived. An error, 5 s without a sign of life (the thread sends one every second), a missing part or another list of landmark houses end in one line `[houses] ... building here` and in the normal building.
- Even then only when the browser reports more than 4 GB of memory (Firefox and Safari report nothing) and has `Worker` and `OffscreenCanvas`.
- `plan()` may use only the map, `ctx.ground`, `ctx.roads.nearest`, `ctx.colliders.add...`, `ctx.quality` and `ctx.mods.landmarks.skip`. What it leaves on a house, wall or bay must be plain: numbers, texts, lists, Maps. No functions (exceptions handled in `house_worker.js`: `B.r`, `w.pick`), no three.js objects.
- New code before the houses that changes `ctx.city` or `ctx.ground` after `begin()` does not reach the thread. Check after every change of houses, map or ground: both ways must give the same city.

### vehicle.state
`{pos:Vector3 (centre of mass ground projection: body origin at ground level, midpoint of the wheelbase), quat, vel:Vector3, speed (m/s, signed forward), heading (deg), rpm, gear (-1,0,1..5), throttle, brake, steer (-1..1), steerAngle (rad), handbrake, clutch, ignition, wheels:[FL,FR,RL,RR]{x,y,z local, comp, steer, spin (rad), slip 0..1, load, surface, contact}, gLat, gLon, damage 0..1, odo, fuel 0..1, indicators: -1|0|1|2, headlights 0|1|2, wipers 0|1|2, horn, inWater, onDeck, surface}`

### Events
`impact {speed,x,y,z,nx,nz,kind,obj}` · `action {name}` (camera, horn, lights, indicatorL, indicatorR, hazards, wipers, reset, map, pause, photo, streetview, gearUp, gearDown, interact) · `violation {type,fine,points,text}` · `mission {phase,...}` · `toast {text,kind}` · `camera {mode}` · `weather {name}` · `settings {…}` · `ready`

## Testing
Run `npm run dev` at http://localhost:5173 before using the browser test tools. `node tools/shot.mjs name "query" "js"` -> .shots/name.png + stats. Query: `x,z,h` car pose, `cam`, `time` (hour), `weather`, `q` (low default), `only=a,b` load only those modules, `skip=a,b`. In js, `uj.look([x,y,z],[tx,ty,tz],fov)` places a free camera, `uj.run(sec,{throttle,steer,brake})` simulates deterministically. Prefer `--batch` with one page load. Always use `only=` / `skip=` to isolate from modules others are still writing. The machine has no GPU: rendering is on the CPU, so never judge FPS from it; watch `calls` and `tris` instead.

Menu stills: `UJ_GPU=1 node tools/bake_menu.mjs` renders `public/menu_day.webp` and `menu_night.webp` (behind the menu until the city is drawn), checks both and replaces both only when both are good; `--dry` writes to .shots/. Run it after changes to streets, houses or light at the harbour.

Finished planting: `node tools/bake_flora/bake.mjs` (takes a test slot itself, about 3 minutes) writes `public/data/flora_plants_*.bin`, compares the baked with the live planting at high and saves only when they are the same; `node tools/bake_flora/bake.mjs check` only tells whether the files still fit at low, medium and high. Run it as the last step after every change to ground, streets, buildings, landmarks, props or plants. Without it nothing breaks, but the game plants live and starts 5 to 10 s slower. After a change to the plants themselves first set `STAMP` in `src/world/props/flora/planted.js` to `'none'`: the game does not notice that kind of change. After new leaf or bark pictures run `node tools/in_slot.mjs node tools/bake_flora/small.mjs`: it writes the small ones for phones (`flora_*_s.webp`).

Shapes of the plants: `flora.bin` is the full set (low on computers and tablets), `flora_s.bin` the small set for phones (trees only with their two coarse levels, the only ones drawn there). After every change of `flora.bin` run `node tools/bake_flora/shapes_s.mjs`. With `--check` it writes nothing and ends with 1 when the small file does not come from the present `flora.bin`: that check belongs before every release. It looks at the folder only, not at the server. A phone that gets no good small file loads the whole one. Medium and high load `flora_h.bin` instead of `flora.bin`: the same plants with the same number of triangles, but the crowns of the broadleaved trees gather in boughs with air between them (`tools/bake_flora/boughs.mjs`, strength by kind in `KINDS`). After every change of `flora.bin` or of `boughs.mjs` run `node tools/bake_flora/shapes_h.mjs`, right after `shapes_s.mjs` and before props are recorded; its `--check` belongs before every release too. Low, tablets and phones never load it. Without a good file medium and high show the crowns of `flora.bin`.

Tree list: `flora_trunks.bin` (made with `tools/bake_flora/trunks.mjs`) fixes place, kind and trunk radius of every tree and hedge. The game asks for it only when it plants the city live (`flora.needList()`): no finished planting, or one that does not fit. The finished planting already has the list in it, so normally nobody loads it (0.3 MB, 8 MB in memory). In that rare case `plantCity` returns a promise, so `props.js` has to wait for it.

Tree shadows on the small settings: `props/flora/shade.js` makes, when the game starts, one coarse shape per tree model that only the shadow map sees: a closed body in the crown, loose sprays around it and a plain trunk. It changes no visible leaf and needs no file.

Order of the bakes: ground and `city.json` first, then `node tools/bake_ground.mjs` (`ground_made.json` and `ground_made.bin`: the finished ground, the game loads it instead of shaping it, about 300 MB less at the start and 1.2 s on a computer; only the dev server on a computer still shapes it itself, `?made=1` and `?made=0` choose; it must run again after every change of `city.json`, `heights.bin`, `wet.bin`, `core/ground.js` or `streets/{climb,yards,levels,podzid,profile}.js` or `public/data/profile_baked.json`; with `--check` it fails when the files are old, and that check belongs before every release, else everybody drives on an old ground), then `streets.bin`, then `node tools/bake_surface.mjs` (`surface_t.bin`: the labels of `surface.bin` for phones, 2 MB in memory instead of 17; it also has `--check`), then `node tools/bake_wear.mjs` (lanes, wheel paths and repair strips in `public/data/wear.bin`; it reads `streets.bin`, `city.json` and `tools/wear_poles.json`, so run it after every change of streets or posts), then `landmarks.bin`, then the shapes of the plants if they changed (`shapes_s.mjs`, `shapes_h.mjs`), then the finished planting as the very last (it checks all solids), then race's dump and the recorded runs. In the rows of `wear.bin` T[14] is the difference between lanes (minus: odd lanes darker), T[22] the middle of the repair strip, T[23] its half width in cm plus tone / 2. 3,911 of at most 4,095 stretches are used.

Known fault, open (streets, noted 2026-12-23): small white scraps in lawns are the sky seen through open seams, not paint. Neighbouring cells of the lawn mesh cut their common border at different points; where one side has an extra corner the edge of the other passes above or below it (seen: 8 cm at (725.98, 57.83), 14 cm at (732.27, 54.52)). Cure for the next round, in `tools/bake_streets.mjs`: give both sides of a border the same corners, over the whole city, and check that no border corner lies on an edge without being part of it. Raising kerbs or changing colours does not help.

## Budgets at quality high, typical street view
Measure with `&run=1`: only then are the shadow boxes redrawn as for a player (near box + one other per frame); without it a test page shows up to 1 M triangles more. Total <= 1200 draw calls, <= 3.5 M triangles, load <= 8 s on a desktop. Merge static geometry in ~200 m chunks (frustum culling), instance repeats, share materials/textures. No per-frame allocation in update().

## Rules
Edit only the files you own. No new npm packages. No Google/Street View imagery, textures or traced data anywhere. No real car or brand logos. Croatian for in-world text and UI copy (correct diacritics).

Interface (`src/ui`): `hud.js` + `drive.css` are the display outside races, `arcade_hud.js` + `arcade.css` the display in races and drift, `stage.js` + `stage.css` the menus of the race modes with their wipe, `slide_text.js` the texts of the drift slide. Baked pictures: `tools/bake_map.mjs` writes `public/data/map.webp` (big map), `map_dusk.webp` (small map while driving) and `map.json`, run it after every change of `city.json`; `tools/bake_tracks.mjs` the pictures of the circuits in `public/data/tracks`; `tools/bake_stamps.mjs` the landmark stamps in `public/data/stamps`.

### Large files from a second address
Off unless the build gets `UJ_FILES_HOST=https://<address>/`; without it the build is byte for byte the same. `tools/deploy/second-host.mjs` says how it works: the page, `version.json`, `api/` and `assets/` stay at our own address, everything of `public/` comes from `<address>f/<hash>/<path>`, and from our own address as soon as the second one fails.

Modules need to know only this:
- Ask for files with `fetch(BASE + path)` or `<img>.src = BASE + path`. No XMLHttpRequest, no fixed host.
- A worker that fetches by itself gets the finished address from the page: `globalThis.ujAsset?.(url) ?? url`. It has no way back to our own address of its own, so the module must cope with a failure.

For a self-contained build leave `UJ_FILES_HOST` unset. If using a separate asset host, publish versioned files there before updating the game page.
