# Gameplay plan (22 December 2026)

**One sentence:** you are the driver Nevia sends when it has to arrive in one piece. Rijeka is the opponent: hills, lights, one-way streets, tight lanes, weather. In races and drifts there is no traffic and nobody in the street, so the skill is *driving beautifully*. Free roam has both (`LIFE.md`).

## The verb: gušt
Everything you do well feeds one number, **gušt** (pleasure, in the local speech). Clean bends, stops on the line, slipping past parked cars, a green wave, 400 metres "like oil". Each trick is named on screen the moment it happens and extends a chain; the chain multiplies up to x4 and is banked after 14 seconds of driving without a new one. Hard braking, a knock or an offence loses what is not banked yet. Gušt becomes tips in a job, a star, rank, and workshop money.

## Minute by minute (one job, 3 to 6 minutes)
1. **Pickup.** The customer speaks. A **choice**: short and steep or long and flat, one more stop for more money, a bet, ice for the fish. Two keys, 14 seconds, no pause.
2. **Drive.** The cargo is drawn on the waybill and moves with the car's real g-forces: coffee slops, the cake leans, the ice melts. The chain keeps your hands busy between turns.
3. **Twist.** Halfway something changes: rain, a counter that closes early, a second stop. Nevia comments on how you drive.
4. **Arrival.** Stopping dead centre pays. Result: three goals (on time, clean, gušt), tip, your driven line on the map coloured by speed.

## Hour by hour
- **0 to 5 min:** "Marenda", a coffee run at 17:00 that teaches throttle, stopping, accepting, indicators and smoothness by doing. One short line at a time, each goes away when done.
- **First hour:** jobs open with **rank** (Mulo, Šofer, Barba, Kapetan, Fijuman). Six **districts** keep their own reputation. First tyres and brakes.
- **Later:** **the shift**: four orders in one working day, 08:00 to night, with weather and conditions that raise the pay, then a settlement sheet. Best shift is a record. Trials against your own **ghost** with splits. The **stamp book**: 20 sights, 10 photo tasks; your photo becomes the stamp.

## Why one more
The next star is named on the result screen. The next order is one key away. The upgrade you can almost afford is shown with the pay. Retry and "from the last stop" take under a second.

## Money sinks
Tyres, brakes, suspension, engine map (3 levels each, real physics), paint, rims, roof sign, rear sticker. Fuel, repair, fines.

## Fairness
First offence of a kind is a warning. Every slip says what the rule is and how to avoid it next time. No fine for the edge of the map. Failure keeps the checkpoint.

## Architecture
| file | role |
|---|---|
| game/style.js | trick detection, chain, bank |
| game/story.js + beats.js | messages, choices, twists |
| game/career.js | rank, districts, unlocks, workshop, shift |
| game/ghost.js | trial ghost and splits |
| game/photo.js | photo tasks (framing, light, line of sight) |
| ui/cargo.js | the cargo drawing |
| ui/text.js | strings of this pass (merged into i18n.js) |

New events: `style {kind,key,pts,mult,n}`, `chain {state,pts,mult}`, `radio {who,text,choice}`, `coach {key}`. `violation`, `mission`, `toast` are unchanged. New save fields are added by `{...fresh(), ...saved}`; nothing is renamed.

## Testing
- `node tools/bot.mjs dump` saves walls, poles, parked vehicles and traffic lights of the real world to `.shots/world.json` (one browser). Run it again after props or buildings change.
- `node tools/bot.mjs all` drives every job with both answers, every lesson and trial, with the real physics and rules and no browser. About two minutes on a quiet machine.
- `node tools/bot.mjs clear` lists places where a route or marker leaves the car less than 0.95 m. `career` checks the old save format, shifts, checkpoints, restart time and the workshop.
- `node tools/bake_stamps.mjs` photographs the 20 sights again for the stamp book.

## Tuning notes
- Third star: 300 gušt per kilometre. The careful bot makes 230 to 900, mostly from green waves and clean bends.
- A jolt that breaks the chain is 0.74 g held for 0.12 s. Gentle keyboard braking (on by default) stays near 0.55 g for the first 0.8 s.
- Trials and lessons always use the standard car, so upgrades never decide a medal.
