# Arcade: racing and drifting in the real Rijeka (23 December 2026)

This document describes race and drift events. See [Architecture](ARCHITECTURE.md) for the module interfaces and [Classic mode](GAMEPLAY.md) for the other game modes.

## Try the realistic drift car

On the development server, open `/?testDrive=d01&drive=real` for Delta or `/?testDrive=r01&drive=real` for the first race. The normal unlock checks still apply.

With Drift help on Full, turn in and tap Space or the bottom face button. Release the handbrake, unwind the steering and hold throttle. A brief correction trims the angle. Sustained opposite lock changes sides. Ease off the throttle to straighten. Try both directions on a dry and a wet course.

Run `node tools/check_drift.mjs` for the keyboard and gamepad tests. The 70 km/h test measures the angle one second after crossing 25°. The tests cover short corrections, throttle, changes of direction and braking. Run `node tools/arcade_bot.mjs unit` with the world dump to check the ten starting grids.

## Historical arcade slide test (version 25)

On the ten drift circuits the car slides in a new way since 23 December 2026, and once more since version 25 of that evening: now it holds the slide by itself. Only test drivers in the computer have driven it so far, never a person. Your hands decide whether it stays.

**Before you start:** open the game on a computer with a keyboard. In *Postavke* (Settings) switch on *Otključaj sve staze* (Unlock all circuits); without it Trsat Loop is still locked.

**Keys:** W or arrow up = throttle, S = brake, A and D = steer, **Space = handbrake, starts the slide**, Shift or Enter = boost, R tapped = back on the road, **R held = start again**.

**How to slide:** before the corner let go of the throttle, turn in, tap Space, then full throttle. As long as you hold throttle **or** brake, the car stays sideways, even without steering. A short tap the other way makes the angle smaller, holding the other way swings the car over to the other side. Let go of everything and it is straight again after about a second. Points come only in corners, not for weaving on a straight. If you keep the slide alive into the next corner with at most one change of side, the way between them counts too ("Spojeno!"). Gold on Drift 1, 3, 4, 5, 6 and 7 expects that.

| minutes | drive | look at |
|---|---|---|
| 1 | **Drift 1, Delta**, one lap | Can you hold one long slide through a corner? |
| 2 | **Drift 2, Fiumara**, one lap | Two tight left turns: *Okret na Fiumari* and *Henckeova*. |
| 1 | **Drift 7, Trsatska petlja** (Trsat Loop), one lap | Two tight right turns between walls: the end of *Valkovićev put* and *Oštri kut*. |
| 1 | Fiumara again with the **old** slide | Add `?slide=old` to the address (`&slide=old` if there is a `?` already) and load the page again. Nothing is saved in this mode. Take it out again afterwards. |

**What should feel different:** the slide no longer ends by itself between two corners. It ends when you let go of both pedals or steer against it for long.

**Please tell us** (one line each is enough):
1. In the tight turns on Fiumara and Trsat Loop: does the car go where you want, or does it slide wide into the wall? In which turn?
2. Does the car ever feel as if it steers by itself? If yes, set *Pomoć pri skretanju (tipkovnica)* (Steering help) to 0 in the settings and say whether it is better.
3. Old or new: which one is more fun?
4. Were the points fair? Did you lose a chain and not know why?
5. Keyboard or gamepad, and which medal did you get?

## 0. Races since version 27: the realistic car
**These rules win over everything below that says otherwise about races.** Drift circuits keep the arcade car, the boost and all their points until version 28.
- The realistic car (`DRIVE` in `src/vehicle/phys/spec.js`) is the normal car in the ten races and in free roam. In the code: `S.road` = a race with this car.
- **No boost in races.** Nothing fills it, nothing burns it, no `boost` event; `hud.bar` is false, and everything that shows boost hangs on it.
- **No points or words for style in races:** no slide zones (their places stay in `RAW`), no `drift` events, no near misses. What counts: the clock, split times, gates (+3 s for a missed one), "Čisto", 2 s for a hard hit or a put back. The perfect start is only a word.
- **Brake boards** 150, 100 and 50 m before the bends where the car must lose at least 10 m/s and brakes for at least 40 m: `B.brake` in `circuits.js`, `[{s, m, dir, side, s0, from, to, long}]`; 150 only where it brakes for more than 105 m. The speeds come from `REALPACE`, a careful good driver; `PACE` stays as it is, because line, warnings and boards of all circuits depend on it. The bend arrow comes 4.5 s ahead, 70 to 210 m.
- **Medals and open circuits stay, race times and own ghosts started again** with version 27 (`Save.drives`, `run.drive = 2`). The save before is kept under `uj3.arcade.drive2`, the ghosts under `uj3.old.drive2.aghost.<id>`; `data.drive` lists the circuits until the player was told (`driveNoted`).
- The old car (setting `drive: 'old'` or `?drive=old`) is there for comparing: nothing is saved (`ARCADE.trial`).
- **Limits** are measured per circuit by `tools/race_pack.mjs` with drivers on **keys**, because most people drive with keys: gold = 9 of 40 practised drivers, never nearer than 3 % to Nevia; silver = 28 of 40, at least 3 % of her time after gold; bronze = 25 of 32 beginners, never above 1.8 times her time. `STEP` no longer holds for races.
- Nevia = the quickest run without any contact out of 99 to 198 settings of `RealRacer` (`record <id> write fine=1`). In bends under 18 m radius the test drivers count on up to 28 % less side grip, slow down between left and right, and lift at full lock (`sway` in `arcade_bot.mjs`): the car gives about 0.7 to 0.85 g there, not 1.06 g. After every change of the car record again, then measure the limits.

Measured on 24 December on the world of version 32 with the sports car (`real4`). Reached by the test drivers: gold 20 to 23 % and silver 68 to 98 % of 40 practised keyboard drivers, bronze 78 to 78 % of 32 beginners:

| race | Nevia | gold | silver | bronze |
|---|---|---|---|---|
| r01 | 1:19.1 | 1:25.4 | 1:27.8 | 1:45.2 |
| r02 | 0:54.6 | 0:57.6 | 0:59.3 | 1:07.1 |
| r03 | 1:37.8 | 1:47.4 | 1:50.4 | 2:19.2 |
| r04 | 1:20.3 | 1:25.6 | 1:28.1 | 1:48.4 |
| r05 | 1:02.9 | 1:08.2 | 1:10.1 | 1:27.9 |
| r06 | 1:22.3 | 1:29.0 | 1:31.5 | 1:51.3 |
| r07 | 0:49.1 | 0:52.2 | 0:53.7 | 1:06.5 |
| r08 | 1:05.6 | 1:08.9 | 1:10.9 | 1:34.8 |
| r09 | 1:50.0 | 2:02.8 | 2:06.2 | 2:34.7 |
| r10 | 2:05.1 | 2:15.0 | 2:18.8 | 2:57.1 |

## 0b. Drift since the drift release: ten new courses, the realistic car
**These rules win over everything below that says otherwise about drift.** Live since 24 December 2026; the table is in `src/game/circuits_data.js`, never here.

- **Car.** Drift help blends in at 10–19° of sideslip. At full help, steering can reach 2.55 rad/s and a powered slide settles near 30° at 70 km/h. The emergency brake and power cut ramp up at 40–55° of predicted rear slip. The automatic holds second in a powered slide above 48 km/h. Off leaves slide control to the driver.
- **Starts.** Drift loops aim down the lane 23 m from the grid. Launch traction control fades between 11 and 16 m/s and releases on a sharp turn or handbrake input.
- **Braking.** In timed events the gentle keyboard brake reaches full pressure in 0.5 s. A half-pressed trigger gets up to three percentage points more brake. Full trigger pressure is unchanged.
- **Courses:** d01 Delta, d02 Uz more, d03 Brajdica, d04 Teslina, d05 Puž, d06 Cambierieva, d07 Stara luka, d08 Stara tvornica, d09 Laginjina, d10 Molo longo. Nine of them have `free: <metres>`: open ground or a wide street with a line of their own (`path` = corners `[x, z, 'g', radius]`, straights and exact arcs between them), and the width in the data counts, not the asphalt. d09 follows the street net like before.
- **Last zone:** ends at least 20 m before the flag, so that nobody slides through it into something.
- **Clips:** only where they do not blur the difference between beginners and practised drivers. d04 and d06 have none for that reason: 300 points for a lucky touch are too much on a short course.
- **Hits:** at most 3 a run for a practised driver with full help, on average. A tree in the way is a reason to move the zone, not the tree.
- **Medals:** points AND time. Until version 41: bronze for about 7 of 10 beginners, silver for about 3 of 10, gold for practised hands (0 to 7 % of beginners), Nevia above gold. Since version 42 see "Drift limits, version 42" below. No limits before practised drivers clearly beat beginners on that course.
- **How they are measured:** many DIFFERENT drivers. Every run has its own hand (settings shifted a little) besides its own small mistakes; two runs that are alike count as one. The practised hands train on the middle result of ten slightly different hands, not on one run: a hand trained on one run is brittle and then looks no better than a beginner. Limits are checked with drivers that were not used to set them.
- **Three short single runs** (d04, d05, d08) have limits of their own; the start screen says what gold needs there.
- **Ghosts:** Nevia's drift runs are driven by the trained hand (`style: 'hand'` in `index.json`), clean: no touch, no missed gate, at most 1.5 s beyond the painted lane. `node tools/arcade_bot.mjs verify` drives them again: 0.3 s, points within 1 %.
- **Saves:** a drift course with a higher `road` starts anew: medal, "Čisto", times and own ghost move aside, the points it gave stay (`run.kept`), so nothing that is open closes. The state before is copied once to `uj3.arcade.drift2`.
- **Lists:** drift and races have rule names of their own on the server (`DRIFT_RULES`, `RULESET` in `ghost_pack.js`; `drift4` since version 42, `real4` since version 32). After every change of a drift course or of Nevia's runs: `node server/make_tracks.mjs`.
- **Tests:** `node tools/arcade_bot.mjs unit` and `verify`. `tools/arcade_unit.mjs` only exports the tests: run by itself it checks nothing and still ends without an error.

## 0c. Walls cost time (walls package)
**These rules win over everything below that says otherwise about walls.** For all 20 circuits with the realistic car.

- **What it costs:** a hit at 30 degrees and 60 km/h costs 39 km/h (before: about 23). A brush costs little and does not spin the car. Whoever leans on a wall loses more the longer and harder the car presses (`REAL.wall` in `spec.js`, `rub()` and `limp()` in `body.js`). The old arcade car and the city car are unchanged.
- **No points at walls:** 243 slides along a wall on each of d01, d07 and d10 pay no more than the same slides without it, before and after.
- **Rules:** `real2` for races, `drift3` for drift (races: `real3` since version 31, see below). The server keeps the old lists under their old names.
- **Saves** (`WALLS` in `save.js`, `Save.walls`, `run.wall`): medals, "Čisto" and points stay. Best times, points of drift runs and own ghosts start again on all 20 circuits; the old best stays in `run.old`. The state before is copied once to `uj3.arcade.wall1`, the ghosts to `uj3.old.wall1.aghost.<id>`. If there is no room for the copy, nothing changes. `data.walls` lists the circuits until the player has seen the line `a.newwalls` (`wallsNoted`). To start all times again another time: raise `WALLS` and both rule names together.
- **Firmer dampers, version 31:** the realistic car has dampers 1.5 times as firm in races and in free roam (`REAL.bump`, `rebound` in `spec.js`); drift keeps the old ones in `DRIFT_SET`, to the last digit. So the races got `RULESET` `real3` and `DRIVEN` 3 in `save.js`: medals stay, race times and own ghosts start again, the state before is copied once to `uj3.arcade.drive3`, the ghosts to `uj3.old.drive3.aghost.<id>`. Nevia's ten race runs were driven again, the limits for bronze, silver and gold did not move.
- **Bronze in races** should be for about two thirds of the beginners (32 different runs per race, slow hands on keys), but never above 1.8 times Nevia's time (unit check 18). Raised: r04 121 to 135.5 s (66 % of the beginners), r07 69.3 to 75.5 (69 %). At the cap: r08 115.3 to 118.5 (53 %), r09 201.7 to 207 (50 %); there the slow runs get stuck in places, and that is to be repaired, not the limit. The other six had 62 % or more.
- **Sports car, version 32:** races got `RULESET` `real4` and `DRIVEN` 4 in `save.js`. Medals stay, race times and own ghosts start again; the state before is copied once to `uj3.arcade.drive4`, the ghosts to `uj3.old.drive4.aghost.<id>`. Drift stays `drift3`: 50 recorded drives are the same to the last bit before and after.
- **Drift help that steers, version 42 (pull request 2):** drift got `DRIFT_RULES` `drift4` and `HELD` 4 in `save.js` (`Save.helps`, `run.held`): medals, "Čisto" and points stay on the drift courses, their times, points and own ghosts start again, the old result stays in `run.old`. The state before is copied once to `uj3.arcade.help4`, the ghosts to `uj3.old.help4.aghost.<id>`; without room for the copy nothing changes. `data.help` lists the courses until the player has seen the line `a.newhelp` (`helpNoted`). Races keep `real4`: at equal pedals the car is the same to the last bit, and Nevia's ten runs hold.
- **Drift limits, version 42:** measured again for the help that steers, 102 simulated runs per course: 24 beginners, 30 good keyboard drivers who know the help but never trained on the course, 24 trained on keys and 24 on a stick. Bronze: about 7 of 10 beginners, never above the old limit. Silver: about half of the good keyboard drivers. Gold: about one in ten of them; many of the trained ones get it. Times are generous (about nine in ten finished runs), they only stop circling in one place. `best` is Nevia: a little below her points, 3 % above her time. A zone's `par` is 90 % of a good clean slide there. All of it is calculated; no person has driven for these limits yet.
- **Open: d06 Cambierieva, since version 42.** The slide there is 30 to 45 km/h. The automatic holds second gear only above 48 km/h, so the car stays in first and runs wide at the exit of the bend. Nevia's own hand with small changes, 40 runs on each version: 1.2 hits a run now and 1.3 before pull request 2, but a middle of 722 points instead of 1,912. Hands trained for points alone hit something 5.7 to 9.8 times a run. (The 1.2 against 5.7 hits named with version 42 compared two different kinds of hand and was wrong.) **Switching off the parked cars does not help**, tried on 25 December with 120 drivers each: 5.7, 9.8 and 5.6 hits a run (trained keys, trained stick, good keys) with all cars there; 7.1, 10.7 and 5.3 without the three at (-919, -600); 7.1, 9.2 and 4.8 without all 27 around the course. A wall stands 1 to 2 m behind the three cars, and the drivers hit that instead. So d06 has no entry in `AWAY`. Not tried: a line further from that wall, which needs a new `road` number, or a zone that ends before the exit. Until then bronze and silver are generous, and Nevia has 2,000 points instead of 3,700.
- **Brake key in races, version 42:** the gentle key (setting on, the default) reaches full pressure in 0.5 s instead of 60 % at first and full after 0.8 s: 100 to 0 km/h in 37.3 m instead of 40.8. The key without the setting builds up in 0.17 s, before and after, so the best possible time did not move and the lists go on. Twelve keyboard drivers per race who do not change their braking points win nothing by it (their middle times are 0.1 % faster to 0.9 % slower, `gentle` in `realDriver`, `tools/arcade_bot.mjs`).
- **When the car of the races changes:** one command makes Nevia's ten runs, all limits, the rule word, `ghost_pack.js` (also the copy of the server), `tracks.json`, the checks and a folder to hand in: `node tools/race_pack.mjs pkg=<car> tree=<version folder> out=<work folder> rule=real5 world=<dump>`. About 40 minutes; started again, it goes on where it stopped.
- **"Beat my time" links** (design by online, `link.js`): `open(def)` is also true for the circuit of a complete link in the address, as long as it stands there (`arcade.linked()`); `next()` and `day()` do not count it, neighbours stay closed. Starting another circuit takes the link out of the address. A circuit driven once stays open, as always. `duel(id, {ghost, nick, value, link: true})` marks the run of the link; when it comes after the start, the ghost drives from the next restart on. In the result: `versus` {nick, value, link: true} or null, `value` = the own run as the service gets it (whole ms with penalties, or points), `sent` = handed to the service (false after a penalty, a reset or a missed gate: no link). `ranked` carries `value` and `ghost`, the number of the recording. Medals, times and points count as in every run.
- **Whom to race, version 32** (`rivals.js`): `arc.duel(id, {ghost, nick, value})` loads any row of a list and answers `{ok}` or `{ok: false, why: 'offline' | 'gone' | 'bad' | 'late'}`; it starts nothing. Then the rival is `'pick'` until `setRival`, `duel(id, null)` or the start of another circuit; it is never saved. `setRival(id, 'none')` = nobody on the circuit, saved; splits still compare with the own best, then Nevia. A choice on the circuit's page counts more than the setting `arcadeGhosts`. `next(not, kind)` stays in one kind.
- **Drift limits** stayed: measured again with the same drivers, bronze for 63 to 92 % of the beginners.
- **Parked cars at bend exits** (`AWAY` in `dressing.js`): some cars go away for the race, as picture and as solid, after everything has its place; line, width and signs stay. r01 two (version 30), since version 31 also r03 four, r04 two, r08 six, r09 two. Put backs of 32 beginner runs: r01 54 to 13, r03 28 to 14, r04 51 to 37, r08 109 to 52, r09 190 to 164. **Two traps to avoid:** with a gap for only one car people get stuck in the gap, and where trees stand behind the cars (r09, second and third hairpin) they get stuck at the trees. So test whole races with slow hands before adding a car.
- **Test driver:** until 24 December the cars that the dressing takes away stayed solid in `tools/arcade_bot.mjs` (23 cars on 10 circuits). Beginner shares measured before are a little too low there.
## 1. The game in one paragraph
The city closes its streets for one night after another, and you drive them flat out. **Races** are won by the clock, **drift** by points and the clock. Sliding through a corner, brushing past a parked car and driving a sector without a knock all fill one bar, **boost**, and boost makes you faster (drift circuits; races see chapter 0). That is the whole loop: *drive with style → get boost → go faster → arrive at the next corner too fast → slide through it.* A run lasts 60 to 150 seconds, a restart takes less than one second, and the ghost of a better run is always just ahead.

**Feelings, in this order:** speed, control at the limit, "one more try", pride in knowing a real street.

**Pillars**
1. **Never stop the car.** Mistakes cost speed, boost or seconds. Nothing ends a run except the player.
2. **Real corners have names.** A zone is "Hotel Kontinental" or "Zavoj kod groblja", never "Zone 3".
3. **One bar, one button.** Boost is the only resource.
4. **The rival is a line on the road.** Ghosts, not cars.

**Why no physical rivals.** The streets are 6 to 14 m wide with walls on both sides. AI cars would need overtaking logic, avoidance and collision balancing, and on half of the circuits they would simply block the road. A ghost gives the same pressure, fits every width, and is exact. We do not build more than ghosts in this pass.

## 2. Structure
- **20 circuits**: 10 RACE, 10 DRIFT, in 5 tiers of 2 + 2. Data and geometry: `src/game/circuits.js`.
- Loops (1 to 3 laps) and stages (start and finish apart).
- One car, standard tuning for everybody (`career.apply(false)`), so times compare. Workshop upgrades stay in Classic. Rewards are looks only.
- **Free roam** stays. **Classic** holds jobs, shift, driving school, old time trials and photo tasks, unchanged.

## 3. Controls in a session
| what | keyboard | gamepad |
|---|---|---|
| throttle, brake, steer | W S A D or arrows | RT, LT, left stick |
| handbrake (starts a slide) | Space | A |
| **boost** (hold) | **Shift** or **Enter** | **X** |
| back on the line | R (tap) | View (tap) |
| **restart** | **R held 0.4 s** | **View held 0.4 s** |
| camera, look back, pause | C, B, Esc | Y, R3, Menu |

Indicators, wipers, map and radio keys keep working outside sessions only; the horn stays on H. Lights and wipers are automatic in a session.

## 4. Race mode
### 4.1 Flow (state machine `phase`)
`grid → count → run → finish → result`, and from every phase `restart → count` or `quit`.

- **grid** (first start only, 2.5 s, any key skips): camera sweeps from the first corner back to the car; name, character line, target times.
- **count**: 3, 2, 1, KRENI at 0.7 s per beat. On a restart only two beats of 0.45 s. The car is held (`input.override` for pedals only; steering stays free). *Always release the override in `quit`, `restart` and `finish`* (this was a blocker in the old trials).
- **Perfect start**: throttle pressed between 0.30 s before and 0.10 s after KRENI gives +30 boost and "Savršen start". Holding it earlier only means no bonus.
- **run**: the clock runs in simulation time (`step`), never in wall time.
- **finish**: time stops at the interpolated crossing of the line (not at the end of the frame). From here the car drives itself: along the road, evenly slower (`RULES.ease`), and on a stage it stands 3.5 m before the first soft row (`dress.stopAt`, road behind the line in `dress.ahead`). Time runs at a quarter for a third of a second, then normally, and dies away in the last half second before the result. The camera starts in front of the car and goes round to its side; at the end the car stands in the free right part of the picture. The result sheet comes 2.1 s after the line in real time (`RULES.after`, also `after` in the `finish` event), while the car may still be braking; the game stands still under it. "Reduce motion" has neither slow time nor this camera. **Restart is allowed at once**, also during these 2.1 s. From 0.8 s on, Enter opens the result sheet at once.

### 4.2 Gates, laps, position
- Position is measured **along the line**, not by distance to points: `locate(circuit, x, z, y, hint)` in `circuits.js` returns `s`, sideways offset and direction. It searches near the last index, so streets that cross or lie above each other do not confuse it.
- A **gate** counts when `s` passes `gate.s` while the car is inside the corridor (offset within the road half width + 4 m). Gates are 90 to 300 m apart. The last gate is the finish line.
- Each gate shows the difference to the reference run (Section 7) for 1.6 s: green faster, orange slower, never only by colour (sign and arrow too).
- **Missed gate** (passed it outside the corridor): "Promašena vrata", **+3 s**, drive on.
- **Short cut**: the index jumps forward by more than 60 m, or two gates in a row are missed: put back at the last gate, no other penalty.
- **Off the line** by more than 40 m for 3 s: the same.
- Last lap: "Zadnji krug", music layer up.

### 4.3 Wrong way
Direction against the line (dot < -0.3) at more than 3 m/s for 1.0 s: big sign "KRIVI SMJER" and the R key. After 5 s the car is put back.

### 4.4 Put back (R tap, water, off the map, on the roof, stuck 3 s)
Pose on the line at the last passed gate or 40 m before the current place, whichever is further along, facing along it, **standing in a race, rolling at 8 m/s in drift** (`RULES.backV`, `backD`; standing cost drift beginners the slide right after it: bronze 38 to 34 of 60 on d07), 0.25 s white-out, no cut to black. Cost **+2 s**. Water and roof trigger it alone after 0.8 s.

**Stuck again at the same place, races only** (within 60 m and 40 s of the last put back): the second time the car stands 40 m further back, also behind the last gate, because slow hands need a longer run-up. The third time, or when the second time would be the start line once more, it stands 15 m behind the place, so that everybody gets on; every further time 15 m more. Never over a gate, 2 s each, and a crash that is paid already pays for one such step only. `RULES.trapM`, `trapT`, `trapMore`, `trapPast`, `trapOn`. Nobody gains by it: a passed gate keeps its time, and up to `S.redo`, the place where the car would ordinarily stand, a short cut or leaving the line never puts it forward. Drift keeps 40 m: the longer way back was tried there on 24 December and gave more put backs and fewer medals. Unit check 8c. The server refuses runs with a put back anyway, their recording jumps. The test driver (`realDriver`) looks for its place again after a put back; before that it could take the other half of a street that the course uses twice, which made r08 look like a trap.

### 4.5 Boost (drift circuits only)
Bar 0 to 100. Full bar = 3.2 s. Drains 31 per second while held. Needs 8 to start. Starts with 20.

| earn | amount |
|---|---|
| slide (angle over 12°, speed over 8 m/s) | 24 per s × angle factor (5.1), **× 2 in a drift zone** |
| near miss (4.6) | 12, wall ride 9 per s |
| clean gate: no contact since the last gate | 33 |
| 5 clean gates in a row, and each one after | 48 instead of 33 |
| perfect start | 30 |
| clipping point touched | 10 |

| lose | amount |
|---|---|
| hit at 3 to 7 m/s | 10 |
| hit over 7 m/s | 25, boost cut for 0.6 s |

Effect (vehicle owner): drive force +45 %, top speed +18 %, a push of 0.1 s at the start, slightly longer slides. Balance check: a good lap should allow boost for 20 to 30 % of its time. If the test driver gets more than 40 %, cut the earning, not the effect.
Measured on 23 December with the real bar (numbers above are the tuned ones, first plan was 11 / 8 / 7 / 12 / 6): see `node tools/arcade_bot.mjs all k=0.95`. Raising the earning further changes little: on twisty circuits (r03, r06) the bar is full and the straights are too short to spend it.

### 4.6 Near misses (drift circuits only)
Reuse the side-gap measurement in `game/style.js` (`_gaps`), moved to a shared helper.
- **Za dlaku**: gap under 0.55 m to a parked car, pole or barrier at over 50 km/h, no contact in the following 0.5 s. Same object again only after 4 s.
- **Uz zid**: gap under 0.45 m to a wall for more than 12 m at over 60 km/h.
- **Kroz ušicu igle**: both sides under 0.9 m.

### 4.7 Contact
- Under 3 m/s: a scrape, sound and sparks, no penalty.
- 3 to 7 m/s: boost loss, clean row to 0. Over 7 m/s: also a 0.25 s camera kick.
- Races only: **straight into something fixed at 12 m/s (43 km/h) or more across it costs 2 s** (15 until version 26) (event `crash`). Fixed means wall, building, quay, barrier, tree, firm pole or parked car; posts that give way, cones, kerbs and landings are free. One accident is charged once: not again within 3 s, not within 3 s after a put back, and a put back within 5 s after a charged crash is free. The first crash ever carries `first: true` for one line of explanation. Best times from before the rule stay valid. Without the rule, never braking and using the walls was faster than careful driving on r03 and r08. The keyboard beginner pays it 0 times per race in the middle, 2 times at worst (90 runs).
- Damage is **visual only** in arcade: `state.damage` is held at 0.6 at most, no effect on engine or steering. The car is repaired at every restart. The player's own damage and fuel wait outside (`game._lend()` / `_giveBack()`).
- Walls must let the car slide along: no more than 35 % speed lost at a contact angle below 25° (vehicle owner).

## 5. Drift mode
Same flow, gates, R and restart. Clock and points both count. Boost works here too: use it to keep a long slide alive.

**The slide itself** is another one on drift circuits (`ARCADE.show` in `src/vehicle/phys/spec.js`: share of the sideways grip from the angle 0.2, from the wheel 1.1, speed lost by sliding 0.87, pull 7.5; races and free roam 0.7 and 0.4). The wheel holds the car in the slide, so slides are longer, faster and can be steered with keys. After a spin a player who keeps key and throttle held would circle at 22 km/h for ever; so a car that has just spun, stands still with both held, or has circled for 2.5 s may start its slide from 4.6 m/s instead of 8 (`stuck` in `src/vehicle/phys/arcade.js`). Normal slow corners stay as they were. `?slide=old` in the address gives the old slide with the old scoring, to compare by hand; nothing is saved then.

### 5.1 Points
`β` = angle between where the car points and where it moves (from `vel` and `heading`), only with at least two wheels on the ground.

`points per second = 100 × A(β) × S(v) × P`
- `A`: grows smoothly from 0 at 8° to 1.0 at 35°; 1.0 to 55°; falling to 0.4 at 80°; 0 above 100° (spin). Below 8.5 m/s it fades out, under 5.5 m/s it is 0.
- `S = min(3, (v / 11)²)` (v in m/s: 40 km/h gives 1.0, 56 km/h gives 2.0, from 69 km/h 3.0).
- `P` = **the bend**: a slide pays only in the direction of a bend, fully inside it, fading out 30 m before and 20 m after it (`RULES.payFrom`, `payTo`). Swinging down a straight pays nothing: a driver who only swings gets 5 to 11 % of the best clean run.
- **Wide bends inside a zone** (`B.sweeps`): a bend of 70 to 120 m radius that is no corner of its own (no sign, no board) still pays when it lies in a drift zone. Outside zones it pays nothing. Today: d06 and r07 along the Rječina.
- **Joining two bends** ("Spojeno"): the slide between two neighbouring bends pays half (`D.join`) and fades out over 6 s (`D.joinP`), but only when the car arrives sideways in the second bend within 9.5 s (`D.joinT`). **One change of side on the way is free, every further one takes 2.5 s off that time** (`D.joinOver`): holding one slide keeps the chain, weaving loses it. Until the arrival nothing is counted, and the chain ages on the way; too late, too straight or a knock, and the way pays nothing (unit check 7k). Measured on all ten circuits: with this rule weaving is never worth gold; only on d09 does it reach a few more points than Nevia (6 %), but too slowly. Circuits where gold asks for a join carry `flow: true` (d01, d03 to d07).
- While **boosting** × 1.5. Inside a **drift zone** × 1.5.

No threshold decides a run: every bonus grows smoothly. Starting 5 cm to the side or driving 0.5 km/h slower changes a clean run by 0.1 to 2 % in the middle (52 to 54 pairs per circuit); the rare bigger differences are runs in which the car really missed a slide.

### 5.2 Chain
`multiplier = 1 + 0.25 × links`, up to **× 4** (12 links). Links are fractions and add up:
- slide: 1 link per 1.2 s, growing all the time,
- a **transition** ("Prebacivanje"): up to 1 link and 60 points, by the smaller of the two swings (0 at 10°, full at 26°), forgotten within 2 s; the first two per bend count fully, each further one half as much as the one before,
- a **clipping point** (5.3): up to 1 link,
- a **wall kiss**: rear corner touches a wall at under 3 m/s while β > 15° ("Poljubac zida", +150, once per 3 s),
- a near miss while sliding: up to 1 link and 50 points, by the gap.

A chain that pauses goes into the bank bit by bit, between 1.2 s and 2.8 s without a slide (shown as a shrinking ring): `points × multiplier`. What is banked is safe.

### 5.3 Clipping points
On real corners. Two kinds in the data: `in` (inner kerb at the apex, pass with the **front** corner within 3.6 m) and `out` (outer edge at the exit, never past the end of the corner, pass with the **rear** corner within 3.8 m). A clip lies on the road, at most 1.5 m outside its width: the free width reaches into side streets, and nobody drives there (unit check 7j; the only exception is the turning place of d02).
Up to 300 points and 1 link, by how near the corner passes and how much the car slides. Passing all clips of a zone without breaking the chain: "Čista zona", up to +300 and 1 link (by the worst of its clips).

### 5.4 What breaks a chain
| event | result |
|---|---|
| hit over 3 m/s | the chain is lost ("Niz izgubljen"): the multiplier goes and only **25 %** of its open points stay. Points already banked are never taken away |
| spin (β > 100°) or speed below 4 m/s | same |
| put back with R | same, +2 s |
| wrong way | no points until straight |

### 5.5 Zones
`zones[]` with name, start, end and clips. On entering: name and target. On leaving: grade **C, B, A, S** from points in the zone against `par` (S = par, A = 70 %, B = 45 %). **A knock over 3 m/s in the zone leaves a B at best, more than two leave a C; a put back sets the zone to 0.** A zone with 0 points shows no banner. Zone bests are saved. Race circuits have no zones since version 27.

### 5.6 Result
Medal = the **lower** of the score medal and the time medal. Both targets are shown before the start and live in the HUD ("zlato: 24.000 i 1:32"). Time targets are generous: they stop circling in one place, not brave slides.

One rule for all ten circuits (`driftShares` in `tools/arcade_bot.mjs`), measured with the test drivers. **Bronze** = nearly every slow or clumsy keyboard player; by hand lower on d01 (1,000, everybody's first drift), d02 and d06 (900). **Silver** = about half of the ordinary keyboard players, who keep the slide alive with a pedal held (0.2 to 0.25 s late, three paces), never more than what 14 of 16 average drivers reach, never less than a fifth of Nevia's points. **Gold** = just above the middle of good clean runs at pace 0.86 and 0.94, or the middle clean run with exactly one joined pair, and never less than six of ten ordinary keyboard runs reach. Who has silver without a join and misses the points for gold reads "link two bends" on the result sheet (`hud.result.need = 'flow'`, circuits with `flow: true`). Medals already earned stay when targets change. **morčić** = Nevia's own run: the best clean run whose neighbours (5 cm to each side, 0.5 km/h slower) are clean too and within 3 % of its points.

**Steps between two medals** (`stepTo(def, m, score)` in `src/arcade/save.js`): where the next drift medal needs more than 2.5 times the points of the last one, a quarter and a half of it are shown as small goals. They give no medal and no points.

**Zone targets** (`par`): 90 % of the best clean run, but an A (70 %) must be there for two of three ordinary clean drifters. A zone ends before a place where a pole, a tree or a house corner breaks the slide (d01, d05, d08).

## 6. Medals, points, unlocking
| medal | points | meaning |
|---|---|---|
| bronca | 1 | first or second clean try of a normal player |
| srebro | 2 | knows the circuit |
| zlato | 3 | drives cleanly near the limit |
| **morčić** | 4 | beats Nevia's run, the predefined best |

The fourth medal is the city's own figure (drawing exists: `morcic()` in `game/looks.js`). The predefined best belongs to **Nevia**: the dispatcher drove these streets long before you. One line from her per circuit when you lose, another when you beat her.

**Steps (races up to version 26, see chapter 0):** silver and gold came closer to Nevia from group to group: silver 22, 20, 18, 16, 14 % over her time, gold 7, 6, 5, 4, 3 % (`STEP` in `tools/arcade_bot.mjs`). When limits move, a stored time that is now good enough gets the better medal, nobody loses one (`Save.steps`).

**"Čisto"**, the second goal of every circuit, one more point: a race in the silver time without a knock (3 m/s or more) and without being put back; a drift run with silver and at least an A in every zone, on any lap. `runs[id].c = 1`, live in `hud.pure {can, left}`, on the sheet `hud.result.pure {ok, had, why, left}`. Measured: test drivers reach it on all 20.

**"Staza dana"** (`src/arcade/day.js`, `A.day()`): the date picks one open circuit, never the same as the last time, and one goal: a medal at most one step above the own one and never Nevia, a zone (A, only in drift, from silver on), or "Čisto" from silver on. The pick is kept in the save. No points, no row of days, nothing is lost on a day off: only the days that were driven are counted.

**Tiers** open with points: 0, 2, 4, 6, 8 (of 100). Bronze on the two races (or the two drift runs) of a tier opens the next one, so somebody who only races or only drifts always has a next circuit (unit check 20); gold is never needed. Setting "Otključaj sve staze" for people who only want to drive.

**Rewards (looks only, and only those that exist):** 20: roof sign "MORČIĆ" during a session. There is no coloured tyre smoke and there are no flames. Effects keep their natural colours. The gates: no smoke at the start, white-grey smoke at the finish, no coloured sparks or beams, no flames on ghosts.

**Save**: own key `uj3.arcade`; `uj3.profile` is not touched, so old careers survive.
```js
{ v: 1, runs: { r01: { t: 78.42, m: 3, n: 12, s: [12.1, ...], zones: { korzo: 2100 } },
                d01: { score: 24100, t: 91.2, best: 24100, bestT: 88.0, m: 2, n: 7, s: [...], zones: {} } },
  seen: { coach: 1, drift: 1 }, last: 'r03', look: {} }
```
`m`: 0 none, 1 bronze, 2 silver, 3 gold, 4 morčić. `c`: 1 = "Čisto". `day`, `days`: circuit of the day and on how many days one was driven. `steps`: circuits with a better medal through new limits, until the player was told. For drift, `score` and `t` are the run with the best medal, then the best score; `best` and `bestT` are single records. Read with `{...fresh(), ...saved}`.

## 7. Ghosts
- **Two at most:** the player's best (ochre) and one target: the medal above the one you own is a time, the top one is Nevia's run (teal). Setting: both, only mine, only Nevia, none.
- Reference for the split times: the player's best, or before the first finish, Nevia's.
- Ghost fades out nearer than 6 m, is never solid, throws no shadow, shows brake lights and boost flame. In drift mode it slides too (heading is recorded).
- **Format 2** (one JSON per run; player: `localStorage['uj3.aghost.<id>']`; Nevia: `public/data/ghosts/<id>.json`, written by the test driver):
```js
{ v: 2, id: 'r01', hz: 10, len: 3012,        // len = lap length when recorded; if it differs by more than 1 %, ignore the ghost
  t: 78.42, score: 0, s: [12.1, ...],        // finish time, points, split at each gate over all laps
  p: [x, y, z, h, f,  dx, dy, dz, dh, f, ...] } // first pose absolute, then differences. x,y,z in 5 cm, h in half degrees (unwrapped), f = 1 brake | 2 boost | 4 slide
```
  About 12 kB for 90 s. Interpolate with a Catmull-Rom curve for the position and linearly for the heading.
- **Nevia's pace** (race circuits; `Track.paced(goal)` in `ghost2.js`): the ghost you see drives for the next medal. No medal or bronze: she finishes in the silver time. Silver: in the gold time. Gold or morčić: her full run. The first 4.5 s and her jumps run at full speed, the rest is stretched evenly. Drift circuits always show the full run. Medals, best times, "Nevia beaten" and splits always refer to the full run; `pace` (2, 3, 4) stands in `hud.pace`, in Nevia's `pass`, in `finish` and in `hud.result`, so that no text claims a win over the full run when it was only the slower one.
- **A road that was moved** (`road: n` in the definition): when Nevia's old run misses by more than 0.3 s on the new road, the circuit starts anew: medals and points stay, the old best is shown small, the old ghost is put aside. When it holds, everything stays, and the player's own ghost is only put on the new road for display (`Track.level()`: height and tilt, never the time; from 0.6 m difference). If one point of it has no road below, it is not shown.
- Until Nevia's file exists for a circuit, `circuits.js` gives a pace line: `built.p` (line) with `built.v` (speed). Play it as the ghost, marked "procjena" in development only.
- New drift scoring (`RULE` in `save.js`, 3 since version 25): medals stay, the points of old drift runs become those of the medal. The state before is copied once per change to `uj3.arcade.rule<n>`, old own ghosts to `uj3.old.rule<n>.aghost.<id>` (the first change used `uj3.arcade.old` and `uj3.old.aghost.<id>`). `save.data.note` = 1 until `save.noted()`.
- Road raised or lowered by less than 0.6 m since the run: `Track.settle(ground)` carries the ghost along, for display only (middle value over 1.1 s, so jumps stay; bridges keep their level). Bigger changes need new recordings.
- **The rival on the grid** (since version 38): `BESIDE` in `ghost2.js` = [metres to the right, metres back, metres until on the line (26)] per course. Nevia, top ghosts and "beat my time" ghosts are drawn beside the player at the start and slide onto their own line. Only the picture moves: times, gaps, progress and `pass` read the track. Room: car 1.9 x 4.3 m with 0.3 m of air to every solid, on the grid and on the slide; at least 2.1 m to the side. On r05 the fence at the start stands 0.13 m further out for it (`GRID` in `dressing.js`), so these two go together. After new solids or barriers near a start, measure again.
- `pass`: the player changes places with a ghost that is switched on, by more than 6 m, at most every 4 s for the same ghost. Silent for the first 3 s and after a penalty or a put back. Nevia's pass wins over one of the own ghost.
- `road: 2` in a circuit def means a new road: medals and points stay, times and ghosts start again, the old best is kept in `runs[id].old`. The state before is copied to `uj3.arcade.road2`.
- Storage full: keep the save, drop the ghost of the circuit not driven for longest.

## 8. The first 60 seconds
New player, button **"Prva vožnja"**, the row under free roam. No menu in between, starts on race 1 (`r01`), short count, coach lines by position (`coach: [[metre, key], ...]` in the data) and each one disappears when done:
1. 0 s, on the grid: "**W** kad se upali KRENI" (perfect start is almost guaranteed: the window is 0.8 s the first time).
*Since version 27 only lines 1, 3 and 6 are left on r01.*
2. 3 s: "Boost! Drži **Shift**." The bar starts full on this run. *Within five seconds of the first click the player has felt the best thing in the game.*
3. First corner: "Koči **S**, pa skreni."
4. First drift zone: "**Razmaknica** u zavoju, pa gas." Slide of any length: "Klizanje puni boost."
5. A parked row: "Prođi blizu. Isplati se."
6. Finish: medal, and one big button: "Još jednom" (the ghost is explained by being there).

After that run the drift button in the menu pulses once; the first drift circuit has its own three lines (hold the slide; swing to the other side; touch the clipping point). Show key names of the device in use.

## 9. Screens
Look: same world as today (stencil type, ochre, sea teal, paper), but the arcade side is **a race poster pasted on a wall**: large numbers, diagonal tape, dark ground. Not neon, not carbon fibre.

### 9.1 Main menu
1. **Slobodna vožnja**: the large card, chosen when the menu opens, so Enter starts it. Who opens a "beat my time" link finds that circuit on the card instead, and free roam below it.
2. New: **Prva vožnja**. Later: **Na redu: {circuit}** with a reason ("srebro za 1,2 s", "nova staza", "obori Neviju"), the reason only while there is room.
3. **Utrke** (medals n/40)
4. **Drift** (n/40)
5. **Klasično** → Nastavi karijeru, Smjena, Poslovi, Autoškola, Stari kronometar, Album. Old players see one line once: "Tvoja karijera je ovdje, netaknuta."

Small row: Garaža, Postavke, Kontrole, Zasluge, HR/EN. Pause in a session: Nastavi, **Ispočetka**, Natrag na crtu, Staze, Postavke, Glavni izbornik.

### 9.2 Circuit list (one for races, one for drift)
Left: 10 rows with number, name, medal, lock with "još 3 boda". Right: line drawn on the city map with start, gates, zones and climb profile; length, laps, highest and lowest point, hour, weather; the four targets with the player's own time put in between; button "Vozi". Two key presses from the main menu to driving.

### 9.3 HUD in a session
- **Top left**: position in the run: lap `2/3` or progress bar for a stage; gate ticks on it; ghost dots.
- **Top centre**: time, big, tabular digits. Under it the split difference for 1.6 s. Drift: score is big, time below.
- **Top right**: target now chased ("zlato 1:18,0"), jumps to the next one that is still possible.
- **Bottom right**: speed (big), gear, boost bar as an arc round it. The bar glows when full.
- **Bottom centre**: names of tricks, one line at a time. Drift: running points, `× 3,25`, ring of the 2.2 s.
- **Bottom left**: minimap turned with the car, only the circuit drawn strong.
- Corner sign 60 to 120 m before a bend: arrow and severity (3 steps), from `built.warn`, the one list for HUD, boards and map: bends over 60°, bends where the line loses 10 m/s or more, and places named in the data (`warn: [[s, 'R']]`). `next` is a second bend within 25 m. At pace 0.9 no two signs come less than 3 s apart.
- No waybill, money, fuel, points or rule signs in a session. Everything inside the 90 % safe area. At 844x390 only time, speed, boost, split.
- Values are written only when they change; no layout reads per frame.

### 9.4 Result
In 0.4 s, without a wait: time (or score and time), medal stamped on, difference to own best and to the next medal, sectors with the best one marked, zone grades, best chain, new unlock or reward. Buttons in this order: **Ispočetka** (focused, also R), **Sljedeća staza**, Staze, Izbornik. Never two confirmations.

## 10. Look and effects (hooks)
The logic writes `ctx.arcade` every frame. Camera, post, particles and audio only read it. Outside a session every value is 0.
```js
ctx.arcade = { active, kind: 'race'|'drift'|null, phase, speed: 0..1 /* of 160 km/h */, accel: 0..1, boost: 0..1 /* flame */, meter: 0..1, drift: 0..1, beta /* deg, + = tail out to the left, moving right of the nose */, kick: 0..1 /* decays after a hit */, dark: 0..1 }
```
- **Motion blur** (post): radial towards the edges plus per-object if available; strength `0.25 × speed + 0.5 × boost + 0.25 × accel`, the car and the centre stay sharp; off with `settings.reducedMotion` or `settings.motionBlur === false`; nothing on `low`.
- **Field of view** (cameras): +6° with speed, +8° on boost with 0.15 s attack, back in 0.5 s. Chase camera falls back 0.6 m, looks 35 % into the slide. Shake only from kerbs and hits.
- **Puddles** (streets and environment): `wet` 0 to 1 in the data, also without rain ("nakon kiše"): the asphalt mirrors lamps, sky and tail lights; spray and splash when a wheel at over 8 m/s crosses water. A circuit at night with `wet: 0.8` is the picture on the box.
- Tyre smoke, skid marks that stay for the whole session (cap 4000 quads), sparks on scrapes, exhaust flame on boost, brake discs glowing after hard braking.

## 11. Audio cues
Count beats and KRENI; gate pass (rising by one step in a clean row, dull when missed); split better or worse (two short notes up or down); boost: start whoosh, held roar with rising engine load, empty click, "full" ping once; slide: tyre tone follows β and speed; link tick rising in pitch with the multiplier; bank: coins of paper, cash-register-free; chain lost: tape tear; clip touched: short bell; near miss: air slap on the correct side; wall kiss: metal; last lap: music layer; medal stamp: heavy stamp, morčić with a tamburica chord. No spoken voice. Everything must work with `settings.radio` off.

## 12. Circuit data (`src/game/circuits.js`, `src/game/circuits_data.js`, owner: game designer)
Definitions and `TARGETS` are in `circuits_data.js`; geometry and API in `circuits.js`; `circuit_bend.js` leads the line through junctions on arcs a car can drive (radius never under 6 m, 8 m where the road allows; `radiusAt(B, i)` measures it, `check_circuits.mjs` tests it). Heights are read from the ground at every build. `PACE` in `circuits.js` holds the measured handling, without boost. Loops: r01, r03, r04, r06, r10, d01, d02, d03, d07; the rest are stages.
Raw definition, metres and world frame:
```js
{ id: 'r01', kind: 'race', tier: 1, name: ['Riva', 'Riva'], sub: ['character line hr', 'en'],
  loop: true, laps: 3, time: 18.5, weather: 'vedro', wet: 0,         // wet: at least this much water on the road, 0..1
  path: [[x, z], [x, z, 'g'], ...],   // anchors in driving order; the road graph joins them ignoring one-way signs. 'g' = gate here. [x, z, 'g', y] picks a bridge, 's' allows a service road. No 'g' in a path: gates are automatic, about every 185 m
  zones: [{ id: 'kontinental', name: [hr, en], at: [s0, s1], par: 1800, clips: [[s, 'in'|'out', 'L'|'R'], ...] }],   // metres along one lap
  coach: [[s, 'key'], ...],
  narrow: 3.4,                         // optional: accepted free width where the street is narrower than 3.6 m (gates 4 m)
  length: 1834,                        // checked: a mismatch over 1 % means the map changed
  medals: { b: 96, s: 88, g: 82, best: 78.5 } }          // drift: { b: [score, time], s: [...], g: [...], best: [...] }
// provisional: true until TARGETS.<id> has measured: true. `node tools/check_circuits.mjs targets write` rewrites only lines without it
```
API (pure, no DOM, no three.js; the same code runs in node):
```js
import { CIRCUITS, RACES, DRIFTS, byId, buildCircuit, locate, TIERS } from './circuits.js';
const B = buildCircuit(def, { city, roads, ground, colliders });   // cached per id; call after 'ready' (10 to 300 ms: do it behind the loading curtain)
B.length, B.n, B.step          // one lap, samples every 2 m; a loop closes from n-1 to 0
B.c, B.p                       // Float32Array xyz: middle of the road; racing line
B.l, B.r                       // free metres left and right of the middle (road edge or wall)
B.v, B.v1, B.k                 // pace in m/s (v1 = first lap from standstill); curvature 1/m (+ = right)
B.ideal, B.lapIdeal            // seconds of the pace model: whole run, one flying lap
B.start                        // {x, y, z, heading} on the grid, 12 m before the line for a loop
B.gates                        // [{i, s, x, y, z, heading, w, finish}]
B.zones                        // def zones + {clips: [{s, kind, side, x, y, z, r}]}
B.corners                      // [{s0, s, s1, angle, dir: 'L'|'R', radius, level: 1..3}]
B.warn                         // [{s0, s, s1, dir, level, angle, v, drop, next: {dir, level} | null}] bends that get a sign (9.3)
B.closures                     // [{x, y, z, heading, w}] mouths of side streets that need a barrier
locate(B, x, z, y, hintIndex)  // {i, s, off (+ = right), dist, hx, hz}; one shared object, copy what you keep
along(L, vx, vz)               // speed along the line, negative = wrong way
```

## 13. Modules and owners
| builder | owns (new unless marked) | does |
|---|---|---|
| **A, game logic** | `src/arcade/arcade.js` (module), `drift.js`, `boost.js`, `near.js`, `ghost2.js`, `save.js`; `tools/arcade_bot.mjs` | session, scoring, saving, progress, ghosts, `ctx.arcade`, events |
| **B, UI** | `src/ui/arcade_hud.js`, `arcade_screens.js`, `arcade_text.js`, `arcade.css`; edits in `screens.js`, `ui.js`, `hud.js`, `i18n.js` | Sections 8, 9, menu, texts hr/en |
| **C, dressing** | `src/arcade/dressing.js`, `dress_models.js` | start gantry, gates, barriers on `closures`, arrow boards on corners of level 2 and 3, zone paint, clip markers, tape, crowd-free grandstand touches |
| **vehicle** | `src/vehicle/**` | handling, boost, `reset({speed})`, wall slide, camera, particles, input |
| **post and environment** | `src/world/**` | motion blur, `setWet`, puddles |
| **audio** | `src/audio/arcade.js` | Section 11 |
| **lead** | `src/main.js` | registers `arcade` after `game`; frame order `input, game, arcade, vehicle, ...` |
| **designer** | `src/game/circuits.js`, `tools/check_circuits.mjs`, this file | circuits, targets |

### Module interface: `ctx.mods.arcade`
```js
start(id), restart(), putBack(), quit(), next()      // next(): best circuit to drive now -> {id, why: ['next.silver', {s: 1.2}]}
open(def) -> bool, points() -> number, need(def) -> number, rewards() -> [{at, id, got}]
save, session /* null outside */, hud /* below */, update(step, dt)
hud = { id, kind, phase, count, t, lap, laps, prog: 0..1, gate, gates, split: {d, t0} | null, target: {m, t, score}, speed, gear, boost, boostOn, score, run, mult, links, hold: 0..1, beta, zone: {id, name, pts, par} | null, wrong, corner: {dir, level, dist, next} | null, ghosts: [{prog, who}], coach: {key, k} | null, pen }
```
**Living next to Classic:** `start()` calls `game.quit()` first, so `game.mode` is `null` and its rules, fines and markers sleep; then `game._lend()` and `career.apply(false)`. `quit()` undoes both. Never set `game.mode` from arcade code. Hour, weather and wetness are set at `start` and put back at `quit`.

### Dressing rules
Built once per circuit, cached, shown only in its session, at most 40 draw calls and 60 k triangles (instanced). Barriers have colliders (`kind: 'barrier'`): add them once, then switch `o.off` (`Colliders` cannot remove). Nothing solid inside `B.l`/`B.r`. Paint sits at `heightAt + OFFSET.marking`, on a bridge at the deck height `y` from the data. No real sponsors: Urban Jungle, Korzo, Luka, Morčić, Bura.

### What the others must provide
| from | what |
|---|---|
| vehicle | `state.boost` (0..1) and `input.state.boost` (0/1); `vehicle.arcade(on)` switches handling; `reset({x, y, z, heading, speed})`; slide starts with the handbrake or a lift, 30 to 45° can be held with throttle, steering out ends it without a snap; no snap spin below 60° |
| input | keys of Section 3 while `ctx.arcade.active`; `action {name: 'putback'}` and `{name: 'restart'}` |
| environment | `setWet(0..1 \| null)`: the least wetness of the ground, without rain |
| cameras, post | read `ctx.arcade` |

## 14. Events
Three families, always with `phase`. Classic events (`mission`, `split`, `style`, `chain`, `violation`) are **not** used.

| event | phases and fields |
|---|---|
| `race` | `grid {id}`, `count {n}` (3, 2, 1), `go {perfect}`, `gate {i, n, lap, t, d, clean, row}`, `miss {i, pen}`, `lap {lap, laps, t, last}`, `wrong {on}`, `putback {pen, why}`, `crash {pen, n, first}`, `final {left}` (once, the last 300 m or quarter), `pass {who: 'nevia'|'self', ahead, side: -1|0|1}` (races only), `finish {id, kind, t, score, medal, was, best, unlock, reward}`, `restart {id}`, `quit {id}` |
| `drift` | `start {side}`, `link {kind: 'hold'\|'switch'\|'clip'\|'wall'\|'near'\|'flow', links, mult, pts, side}` (`flow` = joined bends, with `n` = how many so far), `end {}`, `bank {pts, mult, total}`, `lost {pts, gone, why: 'hit'\|'spin'\|'slow'\|'back'}`, `zone {on, id}`, `grade {id, pts, par, grade, clean}` |
| `boost` | `gain {n, why}`, `full {}`, `on {}`, `off {left}`, `empty {}`, `cut {}` |

`toast` may be used for unlocks only. UI and audio must never look into the session object; events and `hud` are enough.

## 15. Acceptance tests
`node tools/arcade_bot.mjs all` (real physics, no browser, world from `.shots/world.json`), plus a person for the marked ones.
1. All 20 circuits: the test driver finishes at 0.9 of the pace without being put back; every gate counts; `length` fits.
2. The bot gets at least bronze everywhere, silver on at least 15, and never morčić at 0.9 pace.
3. Restart: from `restart()` to a movable steering wheel under 50 ms of logic, under 1 s to KRENI; 50 restarts in a row leak nothing (colliders, meshes, listeners, geometries stay equal).
4. `quit` in every phase, also during the count: controls free, hour and weather back, own damage and fuel back, `game.mode === null`.
5. Old save (`uj3.profile` of version 1 and today's) is byte for byte the same after 3 races, except `played`.
6. The same inputs give the same time to 0.01 s at 30, 60 and 144 frames per second.
7. Scoring units: fixed angle and speed for 3 s give the table value within 1 %; a hit at 5 m/s keeps 25 % at × 1; a tap at 2 m/s with 25° gives a wall kiss; spinning on the spot for 20 s gives 0. Drift circuits: the same swing at 30 and 144 fps within 2 %; a pause banks everything; no slide pays where no bend is; a quarter of a degree more never changes a run by 3 %.
8. Short cut, missed gate, wrong way, water, roof, off the map, crash: each gives what Section 4 says.
9. No farming: circling in the first zone for 60 s cannot reach silver (time target).
10. Ghost: finish time of the replay equals the recorded time within 0.1 s; a ghost with another `len` is ignored; full storage does not break the finish.
11. Boost share of the lap at gold pace is 20 to 30 %.
12. Every text exists in both languages; no text overflows at 1280x720, 1920x1080 and 844x390.
13. Draw calls of a session at most +60 over free roam.
14. *Person:* a new player drives within 10 s of the first click, uses boost within 15 s, slides within 45 s.
15. *Person:* after a bad corner the hand goes to R by itself. If it goes to Esc, the restart is not good enough.

**Known deviations** (measured 2026-12-23 at 07:49 with the new slide and its scoring):
- Test 2 fails with the plain test driver: silver on 12 circuits at 0.9 pace instead of 15 (bronze 20, morčić 0). The drivers of `ladder`, who prepare the slide earlier, get silver or better on 19 of 20 at the same pace, and the middle of the ordinary runs at 0.86 reaches silver on all ten drift circuits, at 0.94 gold within 5 %.
- With the slide of 11:30 (wheel 1.1, joined bends): the clumsy keyboard player has a medal in 151 of 160 runs, on no drift circuit fewer than 14 of 16; with 16 other, partly faster pairs of hands at least 12 of 16 before d04 and d08 were made easier, 13 of 16 or more since.
- On d01 and d07 a clean run with much boost can reach gold without joining (6 and 12 of 18 at pace 0.94); on d03 it cannot.
- Only swinging brings 4 to 10 % of the best clean run and at most a bronze medal.
- r02: a driver who never brakes is about 1 % faster than one at 0.8 and gets silver; the circuit has few corners that need the brake.
- Test 11: boost share of races is 19 % at 0.9 pace and 18 to 29 % in Nevia's runs. A run at exactly gold pace is not measured.
- The keyboard beginner of `ladder` gets a medal on 20 of 20 circuits.

## 16. Order of work
1. A: session with gates, clock, restart, save, on `r01` and `d01`, with a plain HUD (B in parallel against the `hud` object with fake data; C against `buildCircuit`).
2. Boost and slides once the new handling lands. 3. Ghosts, list, result. 4. First 60 seconds. 5. All 20 circuits, then measure the targets and records Nevia. 6. Rewards, audio layers, polish.

**Cut first if time is short:** grid camera sweep, rewards after 28 points, wall ride, ghost dots on the progress bar. **Never cut:** restart time, split differences, boost, coach lines.
