// Jobs, lessons, trials, landmarks: pure data. Positions are anchors (metres, world frame); game.js snaps them to real roads.
// Texts live in src/ui/i18n.js under job.<id>.*, les.<id>.*, tri.<id>.*, lm.<id>
// goal = gušt for the third star, [answer 1, answer 2]: about 70 % of a careful run by bot.js, less where one long chain made most of it. Trial gold = 5 % faster than the lawful bot.
// task = what the hands do there (tasks.js), hours = when a shift may offer it. d = district (reputation), lvl = rank that opens it. What happens on the way: beats.js
export const JOBS = [
  // stage: [x, z, labelKey, {type}]. cond: fresh (cools/warms with time and rough driving), cargo (g limit), cap (km/h), lights, clean
  { id: 'proba', goal: [120, 120], d: 'centar', lvl: 0, pay: 30, time: 17, from: [-92, 172, 'kafic'], to: [[405, 267, 'centrala']], cargo: 0.62, tight: 1.1 },
  { id: 'burek', goal: [560, 390], hours: [17, 24], d: 'zapad', lvl: 0, pay: 45, time: 22.5, from: [-62, 190, 'burekKod'], to: [[-1252, -430, 'kbc']], fresh: 1 },
  { id: 'ispit', goal: [560, 220], hours: [7, 18], d: 'centar', lvl: 0, pay: 40, time: 7.9, from: [-388, 14, 'zabica'], to: [[-478, -312, 'pomorski']], tight: 0.85 },
  { id: 'trajekt', goal: [750, 750], d: 'luka', lvl: 0, pay: 50, time: 16.5, from: [-908, -313, 'kolodvor'], to: [[-261, 368, 'terminal']], tight: 0.92 },
  { id: 'maskare', goal: [320, 1400], d: 'susak', lvl: 1, pay: 55, time: 18, from: [663, 191, 'hkd'], to: [[9, -225, 'guvernerova']], noImpact: 1 },
  { id: 'kontrabas', goal: [360, 360], hours: [9, 21], task: 'dock', d: 'centar', lvl: 2, pay: 80, time: 17.5, from: [12, -285, 'glazbena'], to: [[170, 345, 'hnk']], cargo: 0.6, tight: 1.1 },
  { id: 'papiri', goal: [1500, 1500], hours: [7, 15.5], task: 'lane', d: 'luka', lvl: 1, pay: 65, time: 14.4, from: [700, 480, 'brajdica'], to: [[-420, 36, 'luka']] },
  { id: 'torta', goal: [1200, 600], hours: [10, 18], d: 'susak', lvl: 2, pay: 95, time: 13, from: [-560, -200, 'kresimirova'], to: [[645, 170, 'neboderSusak']], cargo: 0.55 },
  { id: 'cvijece', goal: [1100, 1100], hours: [7, 18], task: 'kerb', d: 'kozala', lvl: 1, pay: 60, time: 9.5, from: [126, 178, 'scarpina'], to: [[-2, -595, 'kozala']], cap: 50, clean: 1, tight: 1.08 },
  { id: 'riba', goal: [1100, 1100], hours: [7, 18], task: 'hill', d: 'trsat', lvl: 2, pay: 110, time: 10.5, from: [9, 392, 'ribarnica'], to: [[1121, -411, 'trsat']], fresh: 1.1 },
  { id: 'bubnjevi', goal: [1600, 1600], hours: [17, 24], task: 'yard', d: 'kozala', lvl: 3, pay: 90, time: 22.8, from: [-220, -67, 'palach'], to: [[739, -640, 'hartera']], lights: 1, cargo: 0.7 },
  { id: 'turisti', goal: [2700, 3400], d: 'centar', lvl: 3, pay: 140, time: 15.5, from: [516, 78, 'kontinental'], to: [[170, 345, 'hnk'], [-299, 60, 'jadran'], [-878, -330, 'secerana'], [9, -225, 'guvernerova'], [424, 24, 'titov']], cap: 55, cargo: 0.6, pax: 1 },
];
export const TRIALS = [
  { id: 'krug', gold: 500, pts: [[-184, 126], [300, 262], [345, 85], [-30, -215], [-560, -240], [-184, 126]] },
  { id: 'uspon', gold: 292, pts: [[424, 24], [860, 150], [935, -200], [1121, -411]] },
  { id: 'zapad', gold: 264, pts: [[-184, 126], [170, 345], [-300, -60], [-1252, -430]] },
  { id: 'lukobran', gold: 68, free: { 'Riječki lukobran': 90 }, pts: [[-100, 300], [-261, 368], [-700, 320], [-1250, 100]] },
];
export const LESSONS = [
  { id: 'start', pts: [[-60, 286, 'stop'], [-88, 337, 'stop']], vmax: 34, only: ['speed'] },
  { id: 'brzina', pts: [[-138, 143, 'pass'], [-60, 286, 'pass'], [0, 408, 'pass'], [214, 348, 'stop']], only: ['speed'], minAvg: 0.5 },
  { id: 'stop', pts: [[-63, 314, 'pass'], [84, 455, 'pass'], [118, 414, 'pass'], [100, 462, 'stop']], only: ['stop'] },
  { id: 'semafor', pts: [[424, 24, 'pass'], [300, 175, 'pass'], [-330, -60, 'stop']], only: ['red', 'speed'] },
  { id: 'jednosmjerne', pts: [[-300, 54, 'pass'], [-270, 35, 'pass'], [-333, 2, 'pass'], [-180, 120, 'stop']], only: ['oneway', 'indicator'] },
  { id: 'uzbrdica', pts: [[775, 177, 'hill']], only: ['speed'] },
  { id: 'parking', pts: [[376, 200, 'bay']], only: ['impact'] },
  { id: 'ispit', pts: [[340, 86, 'pass'], [-20, -215, 'pass'], [-500, -300, 'pass'], [-380, 20, 'pass'], [170, 345, 'stop']], only: null, exam: 1 },
];
/** what you get when you drive off the job; real petrol station from OpenStreetMap */
export const FUEL = [{ id: 'ina', x: 430, z: -70 }];
export const WORKSHOP = { x: 505, z: -190 };
export const LANDMARKS = [
  { id: 'guvernerova', x: 9, z: -225 }, { id: 'toranj', x: 42, z: 104 }, { id: 'vid', x: 149, z: -28 }, { id: 'gradina', x: 1005, z: -545 }, { id: 'gospa', x: 1160, z: -404 },
  { id: 'hnk', x: 170, z: 345 }, { id: 'ribarnica', x: 9, z: 392 }, { id: 'modello', x: 94, z: 230 }, { id: 'kapucini', x: -415, z: -117 }, { id: 'neboder', x: -330, z: -59 },
  { id: 'kontinental', x: 516, z: 78 }, { id: 'secerana', x: -878, z: -358 }, { id: 'kolodvor', x: -908, z: -320 }, { id: 'kosi', x: 226, z: 102 }, { id: 'molo', x: -700, z: 330 },
  { id: 'romuald', x: 122, z: -586 }, { id: 'sinagoga', x: -651, z: -398 }, { id: 'hartera', x: 739, z: -650 }, { id: 'jadran', x: -299, z: 13 }, { id: 'susak', x: 645, z: 170 },
];
export const START = { x: -184, z: 126 };
// Fines in euros: about a third of the amounts in the Croatian road safety act (real), so that one mistake does not eat a week's pay. Points: 12 and the licence is gone.
// pen = seconds added in a time trial; a red has to cost more than waiting for green.
export const FINES = {
  speed1: { fine: 10, real: 30, points: 0, pen: 5 }, speed2: { fine: 20, real: 60, points: 0, pen: 10 }, speed3: { fine: 45, real: 130, points: 1, pen: 15 }, speed4: { fine: 130, real: 390, points: 3, pen: 25 }, speed5: { fine: 440, real: 1320, points: 6, pen: 40 },
  red: { fine: 130, real: 390, points: 3, pen: 30 }, stop: { fine: 45, real: 130, points: 2, pen: 10 }, oneway: { fine: 45, real: 130, points: 2, pen: 15 }, pedestrian: { fine: 20, real: 60, points: 1, pen: 10 }, lights: { fine: 20, real: 60, points: 0, pen: 5 },
  indicator: { fine: 10, real: 30, points: 0, pen: 5 }, impact: { fine: 45, real: 130, points: 1, pen: 5 }, bump: { fine: 20, real: 60, points: 0, pen: 5 },
};
export const PRICE = { fuel: 1.52, tank: 45, repairFull: 900, tow: 20 };
