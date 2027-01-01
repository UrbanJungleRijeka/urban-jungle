# Urban Jungle: Rijeka

Racing and drifting through the real centre of Rijeka at 1:1 scale, a modern three.js reimagining of the 2005 driving game. Ten race circuits and ten drift circuits with best times, medals and a ghost rival, free roam, and the older "Classic" half with jobs, a driving school and time trials. In free roam there is traffic that keeps to lanes, lights and right of way, and people walk, wait and sit in the streets, most of them in the centre. Races and drifts have empty streets.

## Run

Use Node.js 22.14 or newer. The optional online service uses Node.js 24. The prebuilt city and car data are included. Local play needs no API keys or online account.

```
npm ci
npm run dev        # http://localhost:5173
```

For a production build, run these commands separately. Deploy the contents of `dist/` to a static web host.

```
npm run build
npm run preview
```
Needs a browser with WebGL2 and a real graphics card. Start with the high preset and adjust it in Postavke (settings).

For a quick drive on the waterfront, start the dev server and open [dry daylight](http://localhost:5173/?showcase=day&q=ultra), [sunset after rain](http://localhost:5173/?showcase=sunset&q=ultra) or [night](http://localhost:5173/?showcase=night&q=ultra). Press W or ↑ to leave the opening shot and reveal the driving HUD. Use `q=high` for lighter GPU load. These links work on the dev server only, not in the public game.

### Greater Rijeka

The game includes a generated region around the handcrafted city. Drive out of the centre or zoom out on the map to set a destination. Try [Istarska ulica](http://localhost:5173/?showcase=day&x=-5008.11&z=-1398.86&h=271&time=14.9&q=high) or [Grohovski put](http://localhost:5173/?showcase=day&x=-6.71&z=-3995.78&h=308&time=14.9&q=high) on the development server. Add `?region=0` to load only the old district. The original race and drift courses are in the centre.

During free driving press **M**, select **Move car**, choose a road and confirm **Drive here**. **Whole map** fits the region, and **Turn around** previews the opposite direction where available. Normal map clicks still set the GPS destination.

Phones and tablets load the region in squares ahead of the car, together with compressed pictures. After a start that died they keep the handcrafted centre only. `?region=0` leaves the region out.

See the [regional bake and checks](tools/expansion/README.md) for data sources, limitations, the satellite review queue and the local processing steps.

## Controls
W A S D or arrows drive · Space handbrake · C camera · B look back · Q / E indicators · X hazards · L lights · T wipers · H horn · N radio · F interact · M map (click sets GPS) · V opens this spot in Google Street View · G Google 3D view (needs a key) · P report a mistake · O photo · R reset · Esc pause. Manual gearbox: `.` up, `,` down. Gamepads work with the standard layout.

In a race or drift session: hold **Shift** or **Enter** for boost, tap **Space** to start a slide, tap **R** to get back on the road, hold **R** to start again. The rules are in `docs/ARCADE.md`.

## Zahvale / Acknowledgements

**Hvala svima koji su nam 2005. omogućili da se po Rijeci vozimo i bez vozačke!**

In 2005, *Urban Jungle* turned the streets of Rijeka into a driving school. This independent browser game is our thank-you to the people who made it.

- **Autoklub Rijeka** and **Udruga darovitih informatičara Rijeke (DIR)** started the project together. Autoklub Rijeka published the game.
- **Urban Development**, the team formed within DIR, built the simulation.
- **Kreativni odjel** handled marketing and public relations.
- **Hrvatski autoklub (HAK)**, **Croatia osiguranje** and **Raiffeisenbank** supported the original project from the start.

For the original credits, see the [2005 announcement from Kreativni odjel](https://www.kreativni.hr/PortContent/502/PR_Urban_Jungle-najava.pdf) and [coverage of the launch](https://www.index.hr/magazin/clanak/igra-urban-jungle-prva-cestovna-simulacija-u-hrvatskoj/293535.aspx).

Thanks also to the **OpenStreetMap contributors** who mapped Rijeka, **Mapzen** and **AWS Open Data** for the terrain, **Poly Haven** and **ambientCG** for textures, and the teams behind **three.js**, **postprocessing** and **N8AO** for the rendering tools.

*Any resemblance to real streets is intentional. Any resemblance to your parking is not.*

## Where the city comes from
| What | Source | Licence |
|---|---|---|
| Streets, buildings, signals, trees, shop names | OpenStreetMap | ODbL, "© OpenStreetMap contributors" must stay visible |
| Terrain heights | Terrain Tiles (Mapzen / AWS open data), corrected by hand-set street levels in the centre | see their attribution page |
| Regional terrain, road grades and roof samples | [Državna geodetska uprava](https://geoportal.dgu.hr/), Croatia | Redistribution rights unverified |
| Houses missing from OpenStreetMap in the region | [Microsoft Global ML Building Footprints](https://github.com/microsoft/globalmlbuildingfootprints) | ODbL |
| Roof and ground classifications | Aleph capture, satellite imagery © Google and its providers, OpenStreetMap land use | The game stores classification data without the source imagery. Redistribution rights unverified |
| Surface textures and scans (asphalt, plaster, stone, bark, wood, tiles) | Poly Haven; ambientCG (`Asphalt031`, `Granite001A`). The texture names are in `tools/fetch_textures.mjs` and `tools/fetch_facades.mjs`, among them `white_stucco_02`, `plaster_stone_wall_02`, `brick_wall_09`, `marble_01`, `grey_plaster_02` | CC0 |
| Rooms and goods behind shop windows, leaf and bark sheets of the trees, soil, some posters and notices | generated for this project with GPT Image 2.5 through OpenRouter (`tools/gen_image.mjs`, prompts in `tools/facades/rooms_jobs.mjs`) | made for this project |
| Main menu and loading screen (`public/menu`) | street and kerb generated for this project with GPT Image 2.5 through OpenRouter (`tools/gen_image.mjs`); car and mirrored city are pictures from our own game; puddle, washing and ripples drawn by code | made for this project |
| Shapes of trees, signs, car, parked vehicles, circuit dressing, interface, stamp and menu pictures | made for this project by the scripts in `tools/` and `src/` | made for this project |
| Sounds, also of the city (cafés, harbour, container terminal, gallery, tunnels) | synthesised by this project; no recordings | made for this project |
| People and their movements | [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) in the three.js form of [rocketbox-threejs](https://github.com/ch-bas/rocketbox-threejs) v0.3.1; 44 people in everyday clothes, prepared by `tools/bake_people.mjs` and `tools/bake_people.py` | MIT, Copyright (c) 2020 Microsoft; text in `public/data/LICENSE-ROCKETBOX.md` |
| Libraries | three.js, postprocessing, N8AO, three-mesh-bvh, 3d-tiles-renderer | [Third-party notices](docs/NOTICES.md) |

### Google Maps and Street View
Google's terms do not allow storing its imagery, or tracing or extracting models from it, so the handcrafted centre is not derived from it. **The generated region is an exception:** its ground and roof colours were classified from a satellite capture, and `tools/expansion/observations.json` holds written notes (storeys, colours, walls, plants, positions) made while looking at Street View. No pictures are stored. The rights to those notes and classes are not settled. Two live links exist:
- **V** opens the official Google Street View page for your exact position and heading, to compare the game with reality.
- **G** streams Google's Photorealistic 3D Tiles over the same roads. Copy `.env.example` to `.env.local`, add your own Map Tiles API key (it is billed to you), restart. Accounts with a billing address in the EEA may not be offered 3D Tiles. This path has not been tested with a real key.


## Rebuilding the data

For the Python tools, install the packages in `tools/requirements.txt` inside a virtual environment. The included OpenStreetMap extract keeps the map features used to build the city. The game needs no external map service for normal play. See [Third-party notices](docs/NOTICES.md) for data and library credits.
The game loads prebaked files. A change to the source on the left only shows after running the script on the right (the dev server must be running for the `.mjs` ones).

| Changed | Run |
|---|---|
| city data, `tools/bake_city.py` | `python tools/bake_city.py`, then everything below |
| terrain, coast, hills | `python tools/bake_vista.py`, `node tools/bake_relief.mjs`, `node tools/bake_shore.mjs` |
| `src/world/streets/*`, `ground.js` | `node tools/bake_streets.mjs`, then `node tools/check_ground.mjs` and `node tools/check_edges.mjs` |
| `src/world/landmarks/*` | `node tools/bake_landmarks.mjs` (`?lmbuild=1` previews without it) |
| shapes of trees | `node tools/bake_flora.mjs` |
| anything above, or props and parked vehicles | `node tools/bake_flora/bake.mjs`, always last: it bakes the finished planting |
| menu pictures | `node tools/bake_menu.mjs` |
| shopfronts and facade decals | `node tools/bake_facades.mjs` |
| the car's shape | `node src/vehicle/model/bake.mjs` |
| city map | `node tools/bake_map.mjs` |
| stamp pictures | `node tools/bake_stamps.mjs` |
| scanned textures | `node tools/fetch_textures.mjs`, `node tools/fetch_facades.mjs`, `python tools/bake_street_scans.py` |

To enlarge the map, change the bounds at the top of `tools/bake_city.py` and download a larger extract into `tools/source`.

## Checks
- `node tools/bot.mjs all`: a test driver finishes every job, lesson and trial.
- `node tools/arcade_bot.mjs verify`: the recorded best runs of all 20 circuits still hold.
- `node tools/profile.mjs high`: triangles and draw calls per module in eight views.
- `node tools/shot.mjs name "x=-180&z=121&h=118&cam=cockpit&time=17"`: a picture of the real game.


## Optional online service

The game uses local saves on a static host. To enable the leaderboards, shared ghost runs and reports during development, start the [online service](docs/ONLINE.md) in a second terminal. The Vite development server forwards API calls to it.

Create a private folder for your database. For example, on PowerShell run the following from the project directory.

```powershell
New-Item -ItemType Directory -Force local
$env:UJ_DB = (Resolve-Path local).Path + '/game.db'
node server/server.mjs
```

Keep database files, player reports and backups out of the web root and source control. The game works without the service.

## Developer guides

- [Architecture and module interfaces](docs/ARCHITECTURE.md)
- [Race and drift modes](docs/ARCADE.md)
- [Classic mode](docs/GAMEPLAY.md)
- [City tiles](docs/TILES.md)
- [Data and library notices](docs/NOTICES.md)

## License

The project's original code is available under the [MIT License](LICENSE). Third-party libraries, map data, terrain and textures retain their own licenses. See [Third-party notices](docs/NOTICES.md) and [Where the city comes from](#where-the-city-comes-from) for attribution and asset details.
