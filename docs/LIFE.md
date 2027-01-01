# City life: traffic and people

In free roam only. Races, drifts, jobs and the crowd race have empty streets. Setting: Prikaz / Display, "Promet i ljudi / Traffic and people" (off, few, normal, many; `settings.life`). Each player sees his own cars and people; nothing of it goes over the network.

## Files
- `src/life/index.js`: when it is on, where the net of lanes, stops, crossings and seats comes from, how many are wanted.
- `src/life/lanes.js`: lanes and turns made from the road graph, and which turns get in each other's way.
- `src/life/traffic.js`: the drivers: distance, lights, right of way, crossings, bus stops, being hit. Beyond 55 m a car's height comes from the heights of its lane, measured every 3 m and renewed each second (`_road`); nearer cars ask the ground at every step. Before, far cars kept the height of the place where they had appeared and dropped to the road when you came close.
- `src/life/cars_view.js`: draws them with the shapes of the parked cars. Moving buses show "2 TRSAT" instead of GARAŽA; the parked ones keep it. All buses are orange up to the windows and cream white above, like the city's own (colours looked up in photos on Wikimedia Commons; no operator's name or sign). On phones the shapes are only on the card, so all buses keep GARAŽA.
- `src/life/people.js`: where people walk, wait, cross, sit and talk. `look.js`: who, in which movement. `people_view.js`, `pics_worker.js`: drawing.
- `src/audio/street.js`: the nearest four cars (phones: two) and horns, on the slider for the surroundings.

## Numbers (at "normal")
| | cars | people at most |
|---|---|---|
| high | 100 | 200 walking and standing, more with those who sit |
| medium | 60 | 110 |
| low | 34 | 45 |
| phone | 24 | 40 |

The hour, the rain and the kind of street decide how many of them are there. Nobody appears near the player: cars and people begin at the distances in `index.js` (`near`) and fade in.

## The people
Microsoft Rocketbox, MIT, Copyright (c) 2020 Microsoft, in the three.js form of `ch-bas/rocketbox-threejs` v0.3.1 (files mid, low and animations). The licence text goes out with the game: `public/data/LICENSE-ROCKETBOX.md`.

**Only everyday clothes one sees in Rijeka**: no robes, veils, headscarves, swimwear, uniforms or football kits. 44 people are left, 13 of them on phones. The list is in `tools/bake_people.mjs`.

    node tools/bake_people.mjs <folder with mid, low, anim>     # people.bin, people_s.bin (phones)
    python tools/bake_people.py <the same folder> <ktx.exe>     # people_c.bin, people_n.bin, public/ktx/people.astc.bin

Bodies are read from textures in the vertex shader, so all people are drawn in one call per level of detail. Positions are stored as int16 with 10,000 steps per metre; 16,000 overflowed for a raised arm.

## Known
- Where two lanes merge tightly, two cars can brush each other for less than a second. In six runs of 45 s with 59 to 100 cars this happened four times. No car ran a red light.
- When everything is switched on again (after a race), one frame can take 20 to 30 ms.
- The sound has only been calculated, never heard. Not tried on a real iPhone.
