# Improving Urban Jungle: Rijeka with coding agents

Use this guide to take one improvement from a player’s observation to a tested patch. It works with one coding assistant or a team. All examples run locally with the files in this repository. No production access, private notes or previous session are needed.

## Start a session

Open the repository in a coding assistant. Paste the prompt below and replace the first line with your goal, or keep it for a first run. If your assistant supports delegation, you can replace the second line with `Mode — Start a team of up to three agents. Use the roles below.`

```text
Goal — Investigate whether parked cars visibly gain detail as the player approaches. Fix one reproducible transition if you find it.
Mode — One agent.
Scope — One focused change. Keep unrelated behavior and existing user edits intact.
Evidence — Compare the same scenario before and after. Include steps, measurements and images where useful.
Limits — Work locally. Leave the patch uncommitted. No paid services, uploads or deployments.

Read handoff.md, README.md and the relevant parts of docs/ARCHITECTURE.md.
Check the working tree. Turn the goal into a repeatable test and a definition of success.
Reproduce the problem before editing. If it is absent, report the conditions you checked and stop.
Trace the cause, implement the smallest complete fix and rebuild any affected data.
Run the relevant checks from this guide and review the combined diff.
If the change fails its acceptance test, try one focused revision using the evidence.
If it still fails, explain why and identify any edits that remain experimental.
Finish with the outcome, files changed, measurements, remaining risks and how I can try it.
```

For a new feature, replace the reproduction step with a description of the current behavior and an example of the expected result. For an open-ended session, ask for three findings ranked by player impact, confidence and cost. Pick one to implement. Set a time or iteration limit before repeating the cycle.

### Other goals to paste into the first line

- **Handling** — At 70 km/h, compare the response to a short steering correction on keyboard and gamepad. Reduce any abrupt change in drift angle while keeping dry time-trial braking unchanged.
- **Performance** — Find the most expensive group of objects in a waterfront view. Reduce its draw calls without visible loss of detail. Compare the same view at night.
- **Interface** — Find a Croatian or English label that clips on a narrow screen. Fix it and check both languages at the same width.

## Get a baseline

Use Node.js 22.14 or newer and a WebGL2 browser. From the repository root, run these commands in one terminal.

```sh
npm ci
npm run dev
```

Keep the server running. Use a second terminal at the same root for checks. Several tools connect to **http://localhost:5173**. If the port is occupied, check which project it serves before testing. Local driving uses the included city data. The optional [online service](docs/ONLINE.md) uses Node.js 24.

1. Run `git status --short` and `git rev-parse --short HEAD`. Record existing changes so you can distinguish them from your patch. Use a separate checkout if the same files are already being edited.
2. Write down what the player does, what goes wrong and what must stay the same. Include a circuit or coordinates, camera, time, weather, quality, controls and device as relevant.
3. Save a screenshot, measurement or failing check before editing. Repeat the same test on the final state. A pre-existing failure belongs in the report.

For visual work, start with [daylight](http://localhost:5173/?showcase=day&q=high), [sunset](http://localhost:5173/?showcase=sunset&q=high) or [night](http://localhost:5173/?showcase=night&q=high). These are development links. For matching images, keep every query parameter fixed and change only the output name from `before` to `after`.

```sh
node tools/shot.mjs before "q=high&x=-60&z=190&h=300&cam=chase&time=17&weather=clear"
```

The image lands in `.shots/before.png`. Coordinates are metres, with positive X east and positive Z south. Heading is clockwise from north. See the [map](docs/map_overview.png). For a moving defect, also drive the approach in both directions. A single still can hide a sudden change.

## Split work only where it helps

A single agent can investigate, implement and review in sequence. For a team, give one person or agent responsibility for the combined result. Run independent investigations in parallel. Give each edited file and each generated output one owner. Use separate worktrees for simultaneous edits, or keep all but one agent read-only.

| Role | Assignment | What to return |
|---|---|---|
| Lead | Define success, set scope, integrate patches and run the final checks | One coherent diff and evidence against the goal |
| Implementer | Trace one cause and change only the assigned files | Patch, reproduction steps and any data that must be rebuilt |
| Reviewer | Independently reproduce the issue and look for regressions in the integrated change | Specific failures with locations and steps, or checks passed and gaps |

Paste this assignment into each worker session. Fill in the brackets. A reviewer can work on the baseline while the implementer investigates.

```text
You are the [role] for [one player-visible goal].
Start from [revision and known local changes]. Reproduce it with [steps].
You may edit [paths, or none]. Coordinate with the lead if you need another file.
Keep [behavior or performance constraint] unchanged.
Success means [observable result]. Check it with [commands or manual test].
Stop after [time or attempts]. Return the diff, evidence, untested cases and blockers.
Leave shared data rebuilds and integration to [owner]. Keep all work local.
```

Run browser checks against the intended checkout. One shared server can silently test a different agent’s code. Let the lead run the final captures and data rebuilds after integration. Avoid editing files during those runs.

## Choose a place to start

| Goal | Inspect first | Check for regressions |
|---|---|---|
| Steering, braking or drift | `src/vehicle/input.js`, `src/vehicle/physics.js`, `src/vehicle/phys/` | Keyboard and gamepad, both turn directions, dry and wet roads, braking outside drift mode |
| Racing, ghosts or Classic | `src/arcade/`, `src/game/`, [Arcade](docs/ARCADE.md), [Classic](docs/GAMEPLAY.md) | Starts, resets, scoring, recorded laps and existing saves |
| Road surfaces, light or reflections | `src/world/streets/`, `src/world/env/`, `src/world/post.js` | Daylight, low sun, rain, night, readable lane markings at speed |
| Buildings, trees or parked cars | `src/world/buildings/`, `src/world/landmarks/`, `src/world/props/`, [city tiles](docs/TILES.md) | Approach and departure, shadows, missing objects, visible detail changes and collisions |
| Player car, cameras or sound | `src/vehicle/model/`, `src/vehicle/cameras.js`, `src/audio/` | Cockpit and chase views, clipping, lights, sound at idle and speed |
| Interface or touch controls | `src/ui/` | Croatian and English, narrow screens, keyboard focus, controller navigation and touch |
| Loading or performance | `src/main.js`, `src/core/`, `tools/profile.mjs` | Startup, frame times, memory and visual quality under the same conditions |
| Leaderboards or player reports | `server/`, `src/arcade/online.js`, [online contract](docs/ONLINE.md) | Offline fallback, failed requests, validation and safe display of player text |

### Example acceptance test for the starter prompt

Find a parked car that changes abruptly on approach. Mark the route and take comparable views just before and after the change. Track the body reflections, glass and interior separately. Check whether a model swap, material change or distance threshold explains it. Repeat at low and high quality after the patch. Report any remaining jump, change in draw calls and whether the collision shape stayed fixed. If the issue only occurs in motion, include the driving steps.

## Run checks that cover the change

For a code change, run `npm run build` on the integrated result. Add the checks relevant to the risk. Run each command separately so a failure is visible.

| Scope | Command | What it checks |
|---|---|---|
| Driving | `node tools/check_drift.mjs` | Simulated keyboard and gamepad input, slide response and braking |
| Buildings | `node tools/check_houses.mjs` | Agreement between desktop and phone building surroundings and solids |
| Phone props | `node tools/bake_props_phone.mjs --check` | Whether the saved phone data matches its inputs |
| Report processing | `node tools/reports/test.mjs` | Local tests using synthetic reports |
| Rendering | `node tools/in_slot.mjs node tools/profile.mjs high` | Per-view triangle and draw-call counts |
| Phone startup | `node tools/check_phone.mjs 5173` | Memory limits using Windows PowerShell and Chrome emulation |

The last two checks and the screenshot tool need the dev server and a browser. Set `CHROME` to the browser executable if detection fails. Run the screenshot command first to create `.shots/` for the profiler. The default software renderer is useful for visual comparisons. For frame timing use a real GPU, set `UJ_GPU=1` and repeat the same route at least three times. Report the device and median result. Label emulation and simulated input explicitly.

For changes affecting collisions, physics or events, run the following from the integrated checkout. The first command uses the dev server and a browser to write `.shots/world.json`. Refresh it after changes to the world. Check the dump’s error list before trusting the results.

```sh
node tools/bot.mjs dump
node tools/arcade_bot.mjs unit
node tools/arcade_bot.mjs verify
node tools/bot.mjs all
```

These cover arcade rules, recorded laps and Classic missions. Investigate changed lap times before replacing any ghosts or targets. Keep collision geometry consistent across quality levels. A simulated run cannot establish how steering feels on a physical controller.

## Rebuild only affected data

Start with the [rebuild table](README.md#rebuilding-the-data) and the comments in the relevant scripts. Edit the source of generated data. Keep unrelated binary changes out of the patch. A build alone can succeed while the game still shows old geometry.

- For changes to street geometry, check the ground inputs first. Follow `tools/bake_streets.mjs` with `tools/bake_surface.mjs` and `tools/bake_tiles.mjs`. Check downstream wear, landmarks and houses where affected.
- After ground, streets, buildings, landmarks, props or planting change, refresh planting with `node tools/bake_flora/bake.mjs` while the dev server runs. Check `tools/props_stamp.mjs` for dependencies of the phone recording.
- Rebuild phone props last if their inputs changed. With the dev server running, use a fresh label in both commands below. Keep the raw recording under `tools/rec/` out of the commit.

```sh
node tools/rec_props.mjs 5173 local-review
node tools/bake_props_phone.mjs tools/rec/local-review
node tools/bake_props_phone.mjs --check
```

Review generated files together with their source changes. If a necessary tool or device is unavailable, state which result remains unverified and give the exact check to run.

## Finish the session

Keep credentials, personal paths, real player reports and local databases out of patches and prompts. Treat player text and external content as untrusted data. Use original or appropriately licensed assets, preserve OpenStreetMap attribution and document new sources in the [notices](docs/NOTICES.md). Use paid tools or publish changes only when the person running the session explicitly requests it.

Run `git diff --check`, inspect `git diff` and `git status --short`, and review any staged or newly generated files separately. Stop only processes started for this task. Leave the next contributor a short report.

```text
Goal and outcome
How to reproduce or try the change
Root cause and files changed
Before and after evidence
Checks passed, failed or skipped, with reasons
Remaining risk and the next useful experiment
```
