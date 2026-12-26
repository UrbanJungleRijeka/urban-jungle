// Shared dimensions and tuning of the one car in v1: fictional 2010s compact hatchback, 1.6 petrol, FWD, 5-speed.
// Car space: origin on the ground at the middle of the wheelbase, +x right, +y up, the nose points to -z.
export const spec = {
  length: 4.05, width: 1.74, height: 1.46, wheelbase: 2.51, track: 1.48, wheelRadius: 0.305, wheelWidth: 0.195,
  axleFront: -1.255, axleRear: 1.255, eye: [-0.37, 1.17, 0.12], steeringLock: 0.59, steeringRatio: 14.5,
  mass: 1120, powerKW: 85, drive: 'fwd', tank: 45, idleRpm: 860, redline: 6300, limiter: 6500,
  ratios: { '-1': -3.35, 0: 0, 1: 3.45, 2: 1.95, 3: 1.31, 4: 1.03, 5: 0.82 }, final: 4.06,
};
export const tune = {
  com: [0, 0.5, -0.276], inertia: [1420, 1560, 440],               // pitch (x), yaw (y), roll (z)
  k: [27000, 24000], bump: [1650, 1450], rebound: [2700, 2300], arb: [8800, 5900], bumpStop: 190000, bumpAt: 0.06, travelUp: 0.12, travelDown: 0.09,
  wheelMass: 30, wheelInertia: 0.9, tyreK: 180000, tyreC: 1300, maxLoad: 32000,
  mux: 1.005, muy: 0.882, loadSens: 0.07, load0: 2750, kPeak: 0.09, aPeak: [0.14, 0.126], relaxX: 0.25, relaxY: 0.42,
  brakeF: 1650, brakeR: 640, handbrake: 1700, cda: 0.81, wetLoss: 0.28,
};
/** Handling numbers of the arcade profile (docs/ARCADE.md). Same car, same integrator: rear driven, more power, grip and springs, and the blocks `drift` and `boost` that phys/arcade.js reads. */
export const ARCADE = {
  arcade: true, com: [0, 0.3, -0.04], inertia: [1420, 1500, 440],
  k: [40000, 38000], bump: [2500, 2400], rebound: [4000, 3800], arb: [15000, 12000], bumpStop: 190000, bumpAt: 0.06, travelUp: 0.12, travelDown: 0.09,
  wheelMass: 30, wheelInertia: 1.0, tyreK: 190000, tyreC: 1500, maxLoad: 36000,
  mux: 1.52, muy: 1.42, loadSens: 0.02, load0: 2750, kPeak: 0.1, aPeak: [0.125, 0.125], relaxX: 0.22, relaxY: 0.28,
  brakeF: 2500, brakeR: 1700, handbrake: 2600, cda: 0.62, wetLoss: 0.2,
  driven: 2, power: 1.82, surge: 0.55, top: 60.5, clutch: 620, shift: 0.15, ratios: { '-1': -11.5, 0: 0, 1: 11.6, 2: 7.4, 3: 5.2, 4: 3.85, 5: 2.95 },    // overall ratios, axle included
  lock: 0.59, steerRate: [4.4, 2.6], down: 0.0011, kerbTilt: 0.22, scrape: 0.1, corner: 0.42,
  drift: { min: 21, max: 48, flick: 4.2, grip: 1.02, tight: 0.4, pull: 6.2, power: 118, scrub: 0.93 },   // degrees, degrees, rad/s, share of tyre grip, more of it below 60 km/h (hairpins), m/s^2, W/kg, share of tyre grip
  bounce: { keep: 0.38, glance: 0.8, off: 0.16, time: 0.5, daze: 2 },                                  // a hit on something solid: share of the speed kept head-on and at 45 degrees, angle away from the wall (rad), seconds the nose is brought round, seconds without full power after a fast one (else the wall would be the quickest way round a corner)
  aid: 0.6,                                                                                  // most that the steering help for keys adds or takes, share of full lock, at help 1
  boost: { power: 0.45, push: 0.6, top: 0.18, time: 3.2, own: 0.06 },                         // more torque, m/s^2, more top speed; free roam only: seconds of a full bar, refill per second
};
/** drift circuits only: the wheel holds the slide more than the angle does, so a slide can be long, fast and steered with keys. angle and wheel = share of the sideways grip that comes from each (without `show` 0.7 and 0.4). ?slide=old in the address gives the slide of races and free roam and the old scoring, to compare by hand */
if (!/[?&]slide=old/.test(globalThis.location?.search ?? globalThis.__address ?? '')) ARCADE.show = { ...ARCADE.drift, angle: 0.2, wheel: 0.85, max: 42, scrub: 0.87, pull: 7.5, /* either pedal keeps a slide alive with the key let go: degrees it settles at, then how fast it runs out (rad/s) */ hold: 25, fade: 0.05, /* seconds the counter key is held before the tail goes over; a shorter touch only takes angle off, soft = how gently at first (rad/s) */ flip: 0.18, soft: 0.4, /* m, the tightest circle a slide can turn */ radius: 6 };
/** The realistic car up to version 31, today the base of the other two: REAL (races and free roam, SPORT below) and REAL_DRIFT (drift circuits). A well-prepared rear-driven hatchback on road tyres of the sporty kind. Everything it does comes from the tyres, springs and weight in body.js; phys/race.js holds the driver aids. Weight on the front wheels 51 %. */
const CLUB = {
  real: true, com: [0, 0.5, -0.03], inertia: [1500, 1720, 470],
  k: [30000, 27000], bump: [2250, 2100], rebound: [4350, 4050], arb: [15000, 3000], bumpStop: 190000, bumpAt: 0.06, travelUp: 0.12, travelDown: 0.09,
  wheelMass: 30, wheelInertia: 1.0, tyreK: 190000, tyreC: 1400, maxLoad: 34000,
  mux: 1.18, muy: 1.14, axle: [0.99, 1.05], loadSens: 0.11, load0: 2750, kPeak: 0.095, aPeak: [0.14, 0.1], relaxX: 0.3, relaxY: 0.48,
  brakeF: 1800, brakeR: 640, handbrake: 1900, cda: 0.74, wetLoss: 0.3,
  driven: 2, power: 1.8, engineBrake: 1.6, clutch: 700, shift: 0.16, sport: true, ratios: { '-1': -11.5, 0: 0, 1: 11.6, 2: 7.4, 3: 5.2, 4: 3.85, 5: 2.95 }, lsd: [50, 0.45, 0.25],      // lsd: Nm always, share of the torque under power, share when the engine brakes
  lock: 0.59, steerRate: [1.6, 1], over: [0.07, 0.14], overWet: 0, escAt: 0.05, caster: 0.6, hands: [1.5, 0.14], line: [0.6, 0, 0.2], tcSlip: 0.92, esc: 1500, down: 0.0002, downAt: 0.12, kerbTilt: 0.45, kerbLoss: [180, 0.05, 0.12, 0], scrape: 0.2, corner: 0.32,
  wall: { from: 0.3, to: 0.7, ease: 0.7, rub: 0.4, press: [1.2, 4], lean: 1.1, own: 0.3, metal: 0.8, drag: 2.8, most: 8 },                                 // from, to: sideways share of the speed below and above which a hit is a brush or a blow; rub = friction of a brush; lean = friction on top of it for a car that leans on the wall (metal: share of it on a rail), press = m/s across the wall it took lately: from the first number on it counts as leaning, from the second fully; own = how much of a push counts for itself already, so that a single blow is no lean; drag = m/s2 that the pressed-in wing costs at 90 km/h for each m/s of press above the first number, until the lean is forgotten, never more than most
  drift: {
    // Outer front brake and power cut are a last resort. Predict rear slip 150 ms ahead.
    from: 0.70, to: 0.96, ahead: 0.15, cut: 0.9, brake: 1500, caster: 0.6,
    // The rack speeds up in a slide (rad/s). The other angles are degrees.
    rack: 2.55, start: 10, full: 19, goal: 35, lift: 25, counter: 21, turnIn: 4, transfer: 13,
    frontSlip: 4.7, gain: 0.29, damping: 0.126, limit: 11,
  },
};
/** What is changed on the car for the drift circuits, as people do who drift a real one: tyres that let go more gently and hold a little less at the rear. The dampers there are those of version 30, and it did not get the sports car of version 32. More steering lock (49 degrees) brought nothing measurable. The races and the city never see these numbers. Named in the game as "drift gume" / "drift tyres" */
export const DRIFT_SET = { curve: [1.25, 3.078], aPeak: [0.14, 0.13], axle: [0.99, 1], bump: [1500, 1400], rebound: [2900, 2700] }, REAL_DRIFT = { ...CLUB, ...DRIFT_SET };
const ADDRESS = globalThis.location?.search ?? globalThis.__address ?? '', SAVED = (() => { try { return globalThis.location ? JSON.parse(localStorage.getItem('uj3.settings'))?.drive : null; } catch { return null; } })();
/** The sports car of races and free roam since version 32: a light hatch on stiffer springs, with a lower centre of mass, a quicker rack and an engine that likes revs. Torque in Nm at the crank (157 kW near 7000), key = full locks per second of the arrow keys (race.js), flywheel in kg m2, revs = limiter / 6500, knee = dampers that give way on kerbs (body.js) */
const SPORT = {
  mass: 1060, com: [0, 0.44, -0.03], inertia: [1250, 1280, 400],
  k: [37000, 36000], bump: [3200, 3100], rebound: [4200, 4100], arb: [21000, 9000], knee: [0.25, 0.25, 1], bumpAt: 0.075, bumpStop: 95000, wheelMass: 26, wheelInertia: 0.9,
  mux: 1.22, muy: 1.26, axle: [1, 1.08], aPeak: [0.12, 0.09], relaxX: 0.25, relaxY: 0.32,
  power: 1, torque: [[600, 70], [1000, 115], [1500, 145], [2000, 165], [2500, 182], [3000, 194], [3500, 203], [4000, 210], [4500, 216], [5000, 220], [5500, 222], [6000, 222], [6500, 220], [7000, 214], [7400, 204], [8200, 110]],
  limiter: 7400, revs: 1.14, flywheel: 0.09, engineBrake: 1.3, shift: 0.14, ratios: { '-1': -14.5, 0: 0, 1: 14.6, 2: 9.25, 3: 6.55, 4: 4.8, 5: 3.55 },
  steerRate: [2, 1.3], over: [0.07, 0.11], feel: 1.15, key: { slow: 5.5, fast: 3, back: 8, cross: 11 },
  /* calm hands in town (race.js): whole effect up to from, none above to (m/s). mid = share taken off the wheel's gain in the middle, help = share taken off the steering help */ soft: { mid: 0.7, help: 0.6, from: 14, to: 25 },
};
export const REAL = { ...CLUB, ...SPORT };
/** The realistic car REAL is the normal one in free roam and in races. The setting drive = 'old', read once when the page loads, or drive=old in the address brings the old arcade car back for comparing (DRIVE = null); arcade.js then stores no time, medal or ghost (ARCADE.trial). drive=real in the address wins over the setting. */
export const DRIVE = (/[?&]drive=([a-z]+)/.exec(ADDRESS)?.[1] ?? SAVED) === 'old' ? null : 'real'; if (!DRIVE) ARCADE.trial = true;
/** &aids=0: the same car raw, without ABS, traction and stability control and without steering help */
export const LINE_HELP = 0;      // default of settings.lineHelp: keys only, races only, share of the way towards the turn of the racing line. The settings page imports it
export const DRIFT_HELP = 1;     // default of settings.driftHelp: drift circuits only
export const RAW = !!DRIVE && /[?&]aids=0/.test(ADDRESS);
const stock = structuredClone(tune), arc = structuredClone(ARCADE), SCALED = ['mux', 'muy', 'wetLoss', 'brakeF', 'brakeR'], PAIRS = ['k', 'arb', 'bump', 'rebound'];
/** the numbers for a profile. The workshop (game/career.js) writes its factors into `tune`; the arcade car takes the same ones. */
export function tuning(profile, drift = false) { if (profile === 'real') return drift ? REAL_DRIFT : REAL; if (profile !== 'arcade') return tune; for (const k of SCALED) arc[k] = ARCADE[k] * tune[k] / stock[k]; for (const k of PAIRS) for (let i = 0; i < 2; i++) arc[k][i] = ARCADE[k][i] * tune[k][i] / stock[k][i]; return arc; }
// crank torque at full throttle, Nm (85 kW near 6000)
export const TORQUE = [[600, 60], [1000, 96], [1500, 113], [2000, 124], [2500, 132], [3000, 139], [3500, 145], [4000, 150], [4500, 150], [5000, 146], [5500, 141], [6000, 135], [6500, 122], [7500, 60]];
export function torqueAt(rpm, T = TORQUE) {
  if (rpm <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) if (rpm < T[i][0]) { const a = T[i - 1], b = T[i]; return a[1] + (b[1] - a[1]) * (rpm - a[0]) / (b[0] - a[0]); }
  return 0;
}
