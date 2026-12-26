# The city in tiles: contract for streets, houses, landmarks, props

State 24 Dec 2026. Fixed: container, grid, naming, index, who does what. Proven: the streets cut this way unpack to exactly the same numbers (6,675 pieces compared).
Not proven yet: the part in the browser (core/tiles.js). Names of functions below can only change if a test forces it; then I say so.
Phones only for now (`RUN.small`). The PC levels load as before and follow later on the same path.

Files to read: `tools/bake_tiles.mjs` (writes), `src/world/streets/tile_pack.js` (format), `src/world/streets/tile_worker.js` (unpacks), `src/core/tiles.js` (manager), `src/world/streets/stream.js` (the set of the streets, your model).

## 1. Grid and ownership
- Origin `city.meta.x0, z0` (-1370, -832). Tile = 96 m. `i = floor((x - x0) / 96)`, `j = floor((z - z0) / 96)`.
- Block = 2 x 2 tiles = 192 m = one file. `I = floor(i / 2)`, `J = floor(j / 2)`.
- A house or landmark is never cut. It belongs to the tile of its middle. The index carries the real rectangle of everything the tile holds. The manager measures the distance to that rectangle, so a landmark larger than a tile needs no centre and radius.
- A landmark may be an item of its own instead of a tile: then its rectangle is its own bounds. For landmarks I prefer that.

## 2. Files
- `public/data/tiles/<letter>_<I>_<J>.bin`; letters: `s` streets, `h` houses, `l` landmarks, `p` props. No hash in the name: the build adds the content hash to everything in `public/` by itself, on both hosts.
- Little endian: u32 magic `0x31544a55`, u32 stamp, u32 length of the list, the list as JSON (UTF-8), then the parts, each its own gzip member.
- One entry of the list: `{ i, j, at, n, ... }`; `at`, `n` = place and length of the part, counted from the end of the list. The rest is yours.
- stamp = hash of all your input. The same number stands in your index. A file with another stamp counts as missing.
- Aim: 50 to 250 KB per file, 25 MiB is the hard limit. Streets: 132 files, 12.3 MB, largest 0.42 MB.
- Index: one small file of your own, always loaded (streets: `data/streets_base.bin`). It holds the stamp, the items with their rectangles, the room that is needed on the card, and all that must always be there.

## 3. Always there, never in a tile
Solids, lamps, the list of houses drawn by landmarks, and the far version. Driving never depends on loading.

## 4. On the card
- One `Room` per vertex layout: a fixed place for vertices and indices, made once, never growing. Several materials with the same attributes share one Room. Each material is one `RoomMesh` (a BatchedMesh): one draw call for all tiles.
- Attributes are separate buffers, not interleaved. Index: Uint32, counted from 0 inside your run; the manager adds the start.
- Position: Float32 x 3 in world metres. Allowed instead: Int16 x 3 in steps of 1/128 m around the middle of the item, with the matrix of the instance. I have not tried that.
- Normal Int8 x 4 normalised, colour Uint8 x 4 normalised, uv as you need it. Own attributes are fine: a Room takes the list of attributes.
- BatchedMesh makes three compile another variant of the program. So near and far should use the same kind of mesh, or the phone compiles both.
- Style table of the houses: one shared table with a free list, not one per tile (a texture per tile would mean a draw call per tile). The tile brings its own rows, numbered from 0. On arrival your `put` takes a run of rows (`Space`), sends them, and adds the start to `aSt`. So `aSt` needs at least 16 bits.
- Welded meshes of the landmarks: replaced by one RoomMesh per material, each landmark a part of it. So joining per tile, and its extra draw calls, are not needed.

## 5. Far version
- One set of meshes for the whole city, always loaded, divided into the same items so that each can be hidden.
- Change-over is hard, in the same picture: `ready(t)` shows the near version and hides the far one, `drop(t)` the other way round. No fade.
- No windows, average colours, one material with vertex colours: yes for houses and landmarks. Buildings should make that material, landmarks should use the same one.

## 6. Who does what
Your set is an object: `{ name, items, fetch, bytes, put, ready, drop }`, given to `ctx.tiles.add(set)`.
- `items`: `[{ x0, z0, x1, z1, ... }]` in world metres. The manager adds `state`, `d`, `gone`, `tries`, `after`, `set`: do not use these names.
- `fetch(t)` -> Promise of the arrays. You fetch your file with `fetch(BASE + name)` and unpack it. An error is thrown, not caught: the manager asks again after 0.5 s, 1 s, 2 s, up to 30 s.
- `bytes(data)` -> number of bytes in JavaScript.
- `put(t, data)` -> generator. It sends at most 128 KB per step and yields the number of bytes sent. `yield* room.write(run, q)` does that.
- `ready(t)`: everything is on the card. `drop(t)`: free all you hold for t: room, parts, textures, arrays. It is also called for items that came only in part or not at all.
- The manager alone decides when something loads and when it goes. Keep nothing in closures.
- Unpacking runs in the one worker that exists (`tile_worker.js`), not in one worker per set. Write your unpacking as a pure module without three.js and without the page; I connect it. `DecompressionStream` does the gzip.

## 7. Numbers for the phone
- Loaded within 310 m, dropped beyond 370 m, both from a point 40 m in front of the camera. Three pieces at once while driving, eight when somebody waits.
- Streets: at most 69 tiles and 34.5 MB in use at the worst place.
- Targets, not measurements. Room on the card: houses 20 MB, landmarks 12 MB, far version 6 MB for houses and 2 MB for landmarks. Draw calls: houses 4, landmarks 8. Unpacking: at most 30 ms per item on this PC.
- Distances for the PC levels are not fixed.

## After a jump
When the camera moves more than 80 m in one picture, or the car is put somewhere (events `respawn` and `race`: count, restart, putback), `Tiles.gap()` is true until no piece is missing around the camera (120 m) and along the next 300 m, at most 6 s. Meanwhile main.js draws nothing (`blind()`): the last whole picture stays, during a drive the loading screen lies over it and the time of the game stands still. Tests with `?auto` are not held: a script that moves the camera has to wait until `__uj.ctx.tiles?.missing()` is 0 before it takes a picture.
