# Greater Rijeka

The original 2,740 × 1,608 m city stays in its own coordinate system with its existing façades, landmarks, street geometry, planting and race circuits. The expansion draws new terrain and scenery beyond the old boundary. Land and sea cover the complete Aleph capture polygon. The game reads the seven ready-to-use files in `public/data/expansion`. The original TIFF, OSM XML and DGU survey cache are only needed to regenerate them.

## Drive and inspect

In free drive press **M** and select **Move car** (Croatian **Premjesti auto**). Click a road, check the arrow and street name, then select **Drive here**. **Turn around** appears when the other direction has a legal, unobstructed starting lane. Selecting water or an unsafe spot leaves the car in place. The normal map click still sets GPS. Moving the car keeps the current destination and recalculates the route.

On the map, **T** or gamepad **X** toggles the picker. **Home** or **LB** fits the region. Use the arrows or stick to pan, **+ / −** or triggers to zoom, **Enter / A** to preview a road at the crosshair, **F / Y** to turn around and **Enter / A** again to drive. The picker is disabled during races, drift events and missions.

Start the existing development server with `npm run dev`. Choose free driving and zoom out on the map. A GPS destination in the region uses the combined road network. The development server also accepts `?showcase=day&x=-5008.11&z=-1398.86&h=271&time=14.9&q=high`. Press W to leave the opening shot. Use `?region=0` for the older playable bounds.

| Location | X east (m) | Z south (m) | Heading (degrees) |
| --- | ---: | ---: | ---: |
| Riva in the original city | -254 | 81.55 | 299 |
| Krešimirova, westbound across the old city limit | -1354.75 | -481.7 | 311.5 |
| Zvonimirova, westbound at D403 | -2066 | -974 | 299 |
| Zvonimirova, westbound past ZTC and Toretta | -2587 | -1183.75 | 272.5 |
| Zvonimirova, Krnjevo approach | -2780 | -1192 | 272.6 |
| Oil terminal on Ulica Milutina Barača | -2489 | -859 | 276 |
| Istarska ulica | -5008.11 | -1398.86 | 271 |
| Opatijska ulica | -8056.28 | -2574.33 | 85 |
| Sveučilišna avenija | 1847.69 | -192.89 | 215 |
| Grohovski put | -6.71 | -3995.78 | 308 |
| Pristanište Podbok | 9251.26 | 3268.68 | 304 |
| Zorzići | -3222.38 | -7299.97 | 321 |

## Data and method

* The capture polygon and OpenStreetMap data come from Aleph. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Elevations come from cached [DGU](https://geoportal.dgu.hr/) terrain and surface queries. Colour classifications use the local satellite mosaic © Google and its providers. The game contains no satellite textures, Street View photos or Google meshes from this capture. This work was prepared for local use. Check redistribution rights before publishing the derived data.
* The DEM interpolates the 32 m land grid into 16 m positions, with a separate 4 m coastal distance field. The model uses targeted road and roof heights and a 75 m transition from the original terrain. Interpolation does not increase survey precision. Near the player, cells of the 3 m ground grid between two roads at different heights are divided into 0.75 m, and the lower lane stays open under an embankment.
* Roads follow mapped centrelines. The baker pins junctions, limits slopes and aligns city exits to the actual game's finished surface. Road widths, signage, bridges, retaining cuts and tunnel grades are partly inferred. The same segment lookup feeds the visual road and the tyre samples. The navigation graph splits at junctions and cell edges. Isolated roads and some service lanes are outside the connected GPS network.
* Building footprints, tags, roof samples and roof colour classes select storeys, cap heights, roof shapes and generic architecture. The classifier checks industrial land use, `man_made` features and shape before selecting a residential façade. Where survey returns are weak, vessel dimensions are estimates. Ladders, pipe connections, inspection strips, windows and balconies are procedural. The named buildings of the centre are untouched.
* OSM lacks many houses, notably around Viškovo, Saršoni and Čavle. `footprints.py` adds them from [Microsoft's Global ML Building Footprints](https://github.com/microsoft/globalmlbuildingfootprints) (ODbL, quadkey 120230322, release 2026-02-03). It aligns the outlines with nearby OSM houses and skips anything under 30 m², already mapped, on a road, in the sea, in a cemetery or in the original city. `heights.py` samples DGU heights on these outlines (30 requests, cached in the DGU working directory as `added-roofs.npz`), and `buildings.py` drops outlines where every sample is level with the ground. Without the `--footprints` option the bake leaves these houses out. `flora.py` reads `buildings.bin`, so run it after the buildings. If the Microsoft file, OSM snapshot or filters change, run `buildings.py`, `heights.py --fetch` and `buildings.py` again. An unmeasured house takes its height from nearby houses of similar size.
* Road exits match the original surface across the lane and blend the measured incoming grade into the adjoining network. The grade check uses real wheel contacts and both directions, including offset lanes on Krešimirova.
* Bends are rounded by default ([bends.py](bends.py)). OSM's straight chords become arcs, normally cutting at most 1.3 m inside the mapped corner and up to 4 m where the road would otherwise be tighter than it is wide. Junction nodes, dead ends and city exits stay fixed, and heights are read from the solved profile of the original chain. Pass `--sharp` to `roads.py` for the raw corners, or `--out FILE` for a trial bake. Buildings, flora, controls and parking must be baked again after a roads change.
* Ground-level junctions use shared cross sections and clipped approach polygons. Side roads ease onto the same grade plane as the main carriageway. Mapped crossings interrupt lane paint. Tagged turns and directional lane counts place arrows and the solid separator. Signal phases are simulated and decorative. The expansion adds no new traffic offences.
* Post-war housing uses height, building proportions and location to select recessed loggias, façades, lift rooms and roof profiles. The tall residential towers and long blocks around Turnić and Krnjevo use different layouts from shopping centres and tiled-roof homes. These are procedural interpretations.
* Parking uses mapped lots and inferred kerbside spaces, with space reserved at bus stops. Cars share the original vehicle meshes. Terrain drops, lane clearance and driveways determine where railings can stand. The objects in this layer include static parked cars, barriers and decorative stop furniture. No moving traffic is simulated.
* Land use, colour classes and the difference between DGU surface and terrain heights inform planting in 16 m zones. A local colour correction helps detect greenery in satellite strips with a magenta cast. Paved ground, exposed stone, scrub, grass and industrial ground use 8 m coverage fields. Nearby trees reuse the game's foliage assets. Most individual tree locations are estimates. Roadside trunks, barriers and building walls have collision geometry. Small yard details are decorative.
* The renderer creates scenery in 384 m tiles. The in-memory road graph, survey and static colliders stay available through detail changes. Vehicle physics and reset use the polygon instead of the original rectangular barrier. The original missions and courses remain in the centre.

## Rebuild locally

Use the existing project Node dependencies and Python with NumPy, Shapely 2, pyproj, rasterio, lxml, OpenCV and Pillow. Use the same trusted local DGU working directory used for extraction. It contains the projected land mask, the ordered OSM cache, the grid and the per-feature sample arrays with their link tables. The scripts also use the previously sampled Korzo CSV in the neighbouring Korzo folder. Use only a trusted cache because it includes a Python pickle. The Aleph directory contains `manifest.json`, `map.osm` and `satellite.tif`.

Run from the repository root with the two directories supplied as arguments. Run the roads pass before buildings, as its final widths determine setbacks.

```powershell
python tools/expansion/terrain.py $DguDirectory $AlephDirectory
python tools/expansion/roads.py $DguDirectory $AlephDirectory
python tools/expansion/buildings.py $DguDirectory $AlephDirectory --footprints ..\Rijeka-DGU\Microsoft\buildings-120230322.csv.gz
python tools/expansion/flora.py $DguDirectory $AlephDirectory
python tools/expansion/controls.py $AlephDirectory
python tools/expansion/parking.py $DguDirectory $AlephDirectory
python tools/expansion/structures.py $AlephDirectory
```

## Notches between road ends

Road ends are cut square, so arms that meet at an angle used to leave a wedge without asphalt. `fill_gaps` in `roads.py` closes the arms of a junction over up to 4 m and any other carriageway beside it over up to 1.5 m, and drops leftover islands under 4 m². The patches are stored in `row[14]` as `[point index, rings]`; centre lines, widths and cuts are not changed. `roads.sample.patched(x, z)` returns the distance to the nearest patch, and buildings, plants, parked cars, signs and noted things keep clear of them. Edges without a kerb run into the ground as a shallow slope. Rebuild everything after `roads.py` in the order above, including `observed.py`.

## Bridges, overpasses and tunnels

`src/world/expansion/structures.js` builds them all. `roads.js` only lays the carriageway and the guard walls.

* **Tunnels** share one style. A tunnel of at least 45 m under enough ground, and wide enough for cars both ways, gets a vault with joints, kerbs, cable trays, lamps, a slanted mouth and lane signals. Everything shorter is an underpass with straight walls. Where tubes meet inside a hill they are cut against each other, and end walls close what is left. A tube that stands out of the ground gets a grassy bank. `daylight` gives a mouth to a tunnel that leads straight onto a bridge.
* **Light** in tunnels comes from `tunnel_light.js`, for the road, the walls and the car alike.
* **Road bridges** follow `roads.bin`: a deck with real depth, girders or a box beam, piers with caps, abutments, wing walls and railings. `tools/expansion/bridges.json` tells the look of each one, noted from photos: kind, depth, piers, railings and colours. A bridge without notes gets girders or a plain slab, by its length, in light concrete.
* **Railway and foot bridges** over roads carry no road of the game. `structures.py` takes their lines from `map.osm`, and writes them with the styles to `public/data/expansion/structures.bin`. A railway bridge continues on a bank, a foot bridge on a bank or on stairs. Foot bridges away from roads are not built.
* Noted things that stood in for a bridge before are left out while the region loads (`covers`), and walls that ran into a tunnel are shortened (`trim`). The notes themselves stay as they are.

Piers, abutments and banks stop the car. Their walls are registered once, before any tile is built.

## Dual carriageways

`settle.py` is the last height step of `roads.py`. It closes ring roads, solves the heights of all roads together so that none changes its slope faster than its class allows, and levels side roads onto the more important road they meet. Heights near the centre stay fixed, and an interchange with less than 4 m under its bridge is left as it was. A road less than 4 m over a tunnel is lifted and the tunnel lowered until 6.3 m lie between them (Brajdica, where the street caught the cars in the Pećine tunnel). In the game, `sample()` in `roads.js` lets the more important road keep its even surface at a junction. `node tools/expansion/bumps_check.mjs` walks every road at the usual pace and lists the places where the tyres would leave it (`--list out.json`, or `--limit N` to fail above N places over 15 cm). On 28 December 2026 it fell from 1,599 to 41. What remains is mostly very steep streets. `node tools/expansion/levels_check.mjs` asks near all bridges and tunnels whether a car keeps the level it drives on.

Grass and woods in the region have their own grip (`LOOSE_GRIP` in `surface.js`), higher than on the lawns of the centre, and slow tyres hold a little better there (`soft` in `body.js`).

`medians.py` is called by `roads.py`. `level` brings the two directions of a motorway or expressway to one height, because the height samples lie 32 m apart and one direction was often read metres above the other on a hillside. The shift fades out over the slip roads. `separate` then narrows the inner edges where the two directions would overlap, so a central reservation of about 1.7 m fits. The outer edges stay. `src/world/expansion/railings.js` puts a guard rail with two beams into it and joins the pieces across ways and tiles. After a new `roads.bin`, run the building, vegetation, control, parking and notes steps again.

## Places described by eye

`observations.json` holds notes on 100 places along Skvažići, Benčani, Saršoni, Ulica svetog Jurja, Podbreg and Šamburinski put, made in two rounds of 50: storeys, roofs and colours of single houses, walls, fences, hedges, gates, poles, trees, driveways and signs. One agent per place compared a street-level photograph with the same view in the game and described what it saw as simple shapes. The notes contain no pictures or captured pixels. The photographs are Google Street View images and stay outside the repository; review the rights before publishing the notes.

```powershell
python tools/expansion/observed.py
```

This merges the notes into `public/data/expansion/observed.bin` (gzipped JSON). The nearest place decides what stands where, a neighbour only adds what it saw about as well, and anything on a carriageway or inside a house is cut away. `--collect DIR` first adds the drafts in `DIR/NNN/draft.json` as a new round. Places already in the notes stay as they are, and a later round doesn't push out what an earlier one placed. `src/world/expansion/observed.js` draws the result over the generated region and removes generated trees, parked cars, lamps, railings and pavements where the notes say so. The other data files stay unchanged, but run the merge again after rebuilding roads or buildings. House notes refer to building ids. A `gable` roof works on any outline here; the optional field `gable` gives the compass direction one gable faces. An empty `{}` in `observed.json` turns the layer off.

### Junctions

Seven note types describe what streets rarely have: `island` (round or splitter island with kerb, apron, stones and grass), `signal` (traffic light on an overhead arm, with the timing of the generated light it replaces), `rock`, `barrier` (noise barrier), `arrow` (lane arrow) and `canopy` (wide roof over set-back glass). A `sign` can also be a `chevron`. The roundabout by the store on Ulica Petra Radakovića, place 1010, is the first one made with them, from three photographs. Junctions use 1000 plus their number in the junction list.

The seventh, `arcade`, is a row of round arches in front of a house wall: `pts` left and right end as seen from the street, `h`, `base` (height of its floor), `count`, `rail`, `colour` and `trim`. Use one per storey. A `signal` can have a `colour` for its mast, and a `box` may be as tall as a stair shaft.

Blocks and towers draw bright stripes and balconies by default. On a noted house `accent` sets the stripe colour, `ends` makes the short end walls plain in that colour, and `"balcony":false` leaves only windows.

Notes so far: 89 of the first 100 junctions of the ranked list, numbered 1000 + rank. Ranks 22, 51, 70, 75 and 88 have no notes of their own because a neighbour's photo shows nearly the same view. Ranks 34, 38, 40, 41 and 48 are left out because they showed the Matulji building site, and 87 because its photo was taken inside a tunnel. Of ranks 101 to 200, 97 are in; 105, 165 and 195 share a neighbour's view. Of ranks 201 to 300, 90 are in, and of 301 to 373, 69; the others have no usable photo or share a view. Numbers from 1401 on are points about every 80 m along the main roads; 198 of the points 401 to 600 are in, without 428 and 431. Of 601 to 800, 199 are in, without 756. Of 801 to 1000, 196 are in, without 893, 896, 905 and 916. A fourth value of 1 in a `clear` entry removes only the generated bus shelter there. Each later batch has a higher `round` (51 to 100: 4, 101 to 200: 5, 201 to 300: 6, 301 to 373: 7, main roads from 8), so it adds to what earlier ones placed instead of pushing it out. Main-road points 1001 to 1200: 198 in, without 1086 and 1139.
Main-road points 1201 to 1400: all 200 in. `autumn` on a tree now really turns the crown red-brown (`flora.js`).
Main-road points 1401 to 1600: 199 in (1424 has no photo). Meadows and lawns outside the centre are yellow-green now, fading in over 150 m (`terrain.js`).
Main-road points 1601 to 1800: 199 in (1742 left out).
Main-road points 1801 to 2000: 197 in (1882, 1894 and 1940 left out). Walls between 0.8 and 4.5 m have an evened top now (`steady` in `observed.js`).
Detail and effects outside the centre (2026-12-28): full trees from about 110 m (high), grass from 84 m, tiles are built one layer per step (`index.js`), new scenery casts shadows at once (`admit` in `env/csm.js`). Wear, normal maps and roughness in `roads.js`/`terrain.js` (the ground shader has one texture slot left), wet mirror and puddles outside in `env/wetmirror.js`, light through leaves in `flora.js` (`sunThrough`), drifting leaves and dust in `env/drift.js`.
Main-road points 2001 to 2200: all 200 in. Rock faces no longer shade themselves (`shadowSide` in `observed.js`). `terrain.py` fills false sea cells of under 160 m² along the edge of the map; 460 of them had pulled the ground down into round pits.
Main-road points 2201 to 2400: all 200 in. Underpasses keep their side walls under a road less than 5.6 m above, and their roof stays below it (`sample.room` and `registerBarriers` in `roads.js`). Paving patches stay on their own level where roads cross.
Main-road points 2401 to 2600: all 200 in.
Main-road points 2601 to 2800: all in but 2797.
Main-road points 2801 to 3000: all in but 2813, 2828, 2844 and 2863.
Main-road points 3001 to 3200: all in but 3187.
Main-road points 3201 to 3400: all in but 3269 and 3272.
Main-road points 3401 to 3600: all in.
Main-road points 3601 to 3800: all in but the A8 building site.
Main-road points 3801 to 3884: all in but the A8 building site and four tunnel photos. This was the last group.

More note types: `board` (sign or billboard of any size with colour bands), `gantry` (beam over the road), `cylinder` (silo, tank, column, cone), `hatch` (painted island), rock with `"finish":"smooth"` (sprayed concrete), trees `cedar_a`, `palm` and `olive` and an `autumn` share. A noise `barrier` may have `glass`, a share of clear panes from the top. A `pole` with `"arms":2` lights both sides, and a `box` may have a `bottom`. Guard rails, barriers and walls close to a motorway or expressway follow the level of the road instead of the ground behind it. `ivy` hangs leaves over a wall or rock face: `pts` along its foot, `h` of the wall top, `drop`, `lean`, `colour`, `autumn`. Walls may be 12 m high; walls and smooth rock above 4.5 m keep a level top.

An island may lie on the paved wedges between arms. Where it reaches into a lane it is cut to the free space, and it is dropped only if less than a fifth or 1.2 m² is left. In these places, short wall panels and pairs of poles are kept.

```powershell
python tools/expansion/observed.py --place FILE
```

This adds or replaces the one place noted in `FILE` and merges again. `reach` in the file is the radius in which generated lamps and railings are removed. An island with a kerb of 0.3 m or more is solid; a lower one can be driven over, and the car then passes through its raised top.

### Landmarks

Places 9002 to 9031 (round 26, `"landmark": true`) are single well-known buildings outside the centre, each described from several photos and the aerial picture. `observed.py` keeps everything a landmark notes and reads them last, so their house notes win. `erase` holds `[x, z, radius]` circles in which things of earlier rounds are dropped.

Their buildings are things of type `model`: simple solids in metres, built by `src/world/expansion/model.js`. Points are `[u, v]`, `u` to the right and `v` forward of `heading`, or map coordinates with `"world": true`; heights count from the ground at `x, z`, or from `base` (metres above the sea). Parts (`k`): `prism`, `box`, `gable`, `hip`, `cyl`, `dome`, `loft`, `bar`, `truss`, `grid` (windows on a wall), `strip` (ledges, columns, fins) and `repeat`. Solids that start near the ground stop the car unless they say `"pass": true`, and nothing grows or parks inside them. The generated house gives way with `{"id": …, "gone": true}`.

The buildings: Vila Olga (9002), Islamic centre (9003), Church of St Therese (9004), campus (9005, 9006), Astronomical Centre (9007), warehouses 19 to 22 (9009), Hotel Emigranti (9010), 3. maj shipyard (9011), hospital Susak (9013, 9014), Hotel Jadran (9015), Hilton Costabella (9016), Novi list (9017), Turnic (9018, 9019), Rastocine (9020, 9021), Gornja Vezica (9022 to 9024), Tower Center (9025, 9026), ZTC (9027), Kantrida stadium and pools (9028, 9030), Rujevica stadium (9029), Centar Zamet (9031). `INDOORS` in `roads.py` leaves out the car park lanes inside Tower Center.

### A whole street from its photos

Places 9100 to 9136 (round 27, also `"landmark": true`) are one 430 m stretch of an old road, as a trial of how far this method goes. All 43 photos along it were used, one every 10 m. The strip was emptied up to 50 m on both sides and described again in zones: 9101 to 9110 on the left and 9111 to 9120 on the right, seen from the north-west, and 9131 to 9136 for the houses. Place 9100 holds what the whole street shares: the empty strip and the worn road.

New in this round, and usable everywhere outside the centre:

- `worn` (`pts` along the street, `k` 0 to 1): the surface of a street nobody has renewed for decades. Bleached asphalt, a torn middle seam, crazed patches, strips laid anew, gravel at the edges, hardly any paint and a pavement without slabs. It reaches 6 m from the line and fades out over the next 20 m. Phones on the low setting get the colour and the faded paint only (`ROAD_OLD` in `roads.js`).
- `"material": "rubble"` for walls, boxes, gate pillars and models: field stones of every size in pale mortar, worked out in the shader without a new texture. Phones draw the usual stone wall instead.
- `dry` (0 to 1) on a tree: late summer, from green to a dusty olive yellow.
- `weeds` (`pts` of an area, `tall` in metres, `many` blades per m², `colour`): tall dry grass along verges and behind field walls. It keeps off the road and is only built near the car.

## Parallel district review

Run `python tools/expansion/districts.py $AlephDirectory --port 5173 --limit 12 --tile=-7,-3` after the bakes. This reads the local GeoTIFF and writes an ordered CSV for all expansion land tiles and a reference sheet for selected sites in `.shots/expansion/districts/Review.html`. Use additional `--tile=i,j` options to include specific districts. The sheet, local extracts and work orders stay out of public game assets.

1. Select high-priority tiles from the CSV with at least two tiles between centres. The score weighs visible roads, industrial sites, dense architecture, steep sections and colour disagreements. A high score is a reason to review a location, not proof of a defect.
2. Give each reviewer a different tile JSON file and its matching north-up satellite reference. The overlay shows game footprints and roads. Compare it with the linked drive and adjacent tiles. Record suspect feature IDs, evidence, confidence and a proposed correction. Consider parallax, shadows, trees above pavement and differences in survey dates. Satellite imagery alone cannot establish façade details.
3. Group repeated defects by type. Give one implementer ownership of each generator and its output. Road grades and junctions go together, as do building classes and geometry, and ground cover and planting. Keep location-specific proposals in separate files until reviewed. A single maintainer should bake any shared output after reconciling proposals.
4. Compare matched frames, check adjacent tiles and run the checks below. Keep a reproducible street position and heading for each regression. Use the central city as the reference for quality and leave its authored geometry intact.

## Verification

The desktop and phone street files must leave the centre open. The game adds the four perimeter walls and concrete roadblocks at startup only if the region is unavailable or disabled. The road test reads both street files, compares their collisions and drives Krešimirova in both directions. After editing the street geometry, rebuild the street files, phone tiles and phone props together.

```powershell
python tools/expansion/coverage.py
node tools/expansion/roads_check.mjs
node tools/expansion/junction_check.mjs
node tools/expansion/controls_check.mjs
node tools/expansion/buildings_check.mjs
node tools/expansion/parking_check.mjs
node tools/expansion/railings_check.mjs
node tools/expansion/grade_check.mjs
node tools/expansion/network_check.mjs
node tools/expansion/flora_check.mjs
node tools/expansion/yard_check.mjs
node tools/bake_props_phone.mjs --check
$env:UJ_GPU='1'
node tools/expansion/smoke.mjs
node tools/expansion/review.mjs 5173
npm run build
```

Use the running Vite server's port in place of 5173 to generate `.shots/expansion/Review.html` with direct links to the starting streets.

Coverage writes a map and JSON report to `.shots/expansion`. The road test exercises representative transitions, a tunnel and a raised deck using vehicle physics. The network test compares course lengths and checks return routes and resets. The foliage test checks placement and tile unloading. The Chrome smoke test writes game frames and map views under `.shots/expansion`. These checks measure spatial coverage and selected routes. They cannot establish that every junction or façade matches the real city.

Tunnel mouths: `terrain.js` leaves the ground open inside a tunnel (`road.bore`, set by `structures.js`). A noted wall may have `h2`, its height at the last point, for a top that slopes.
