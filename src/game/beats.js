// What happens inside a job. on: 'start' | 'pickup' | 0..1 (share of the last leg driven). Text key: m.<job>.<n>, answers m.<job>.<n>a / b.
// Effects: extra [x,z,label] one more stop · via [x,z] another road · pad more seconds · pay · cargo (new g limit) · fresh (factor on the loss) · cost · bet {win,lose} · rush {k,pay} · weather
export const BEATS = {
  proba: [{ on: 'start', who: 'nevia', n: 1 }, { on: 'pickup', who: 'dora', n: 2 }, { on: 0.42, who: 'nevia', n: 3 }, { on: 0.82, who: 'nevia', n: 4 }],
  burek: [{ on: 'start', who: 'nevia', n: 1 }, { on: 'pickup', who: 'vito', n: 2, a: {}, b: { extra: [-908, -313, 'kolodvorB'], pay: 20 } }, { on: 0.4, who: 'marina', n: 3 }, { on: 0.85, who: 'marina', n: 4 }],
  ispit: [{ on: 'start', who: 'nevia', n: 1 }, { on: 'pickup', who: 'luka', n: 2, a: {}, b: { via: [-278, -207], pay: 15, pad: 58 } }, { on: 0.45, who: 'luka', n: 3 }, { on: 0.86, who: 'luka', n: 4 }],
  trajekt: [{ on: 'start', who: 'nevia', n: 1 }, { on: 'pickup', who: 'horvat', n: 2, a: {}, b: { bet: { win: 25, lose: 15 } } }, { on: 0.45, who: 'horvat', n: 3 }, { on: 0.85, who: 'horvat', n: 4 }],
  maskare: [{ on: 'start', who: 'nevia', n: 1 }, { on: 'pickup', who: 'toni', n: 2, a: {}, b: { extra: [-220, -67, 'palachB'], pay: 35 } }, { on: 0.4, who: 'toni', n: 3 }, { on: 0.85, who: 'nevia', n: 4 }],
  kontrabas: [{ on: 'start', who: 'nevia', n: 1 }, { on: 'pickup', who: 'lenac', n: 2, a: {}, b: { cargo: 0.52, pay: 30 } }, { on: 0.45, who: 'lenac', n: 3 }, { on: 0.86, who: 'lenac', n: 4 }],
  papiri: [{ on: 'start', who: 'nevia', n: 1 }, { on: 'pickup', who: 'ive', n: 2 }, { on: 0.38, who: 'nevia', n: 3, do: { rush: { k: 0.86, pay: 20 } } }, { on: 0.88, who: 'ive', n: 4 }],
  torta: [{ on: 'start', who: 'nevia', n: 1 }, { on: 'pickup', who: 'ines', n: 2, a: {}, b: { via: [-237, -305], pay: 15 } }, { on: 0.5, who: 'petra', n: 3 }, { on: 0.88, who: 'petra', n: 4 }],
  cvijece: [{ on: 'start', who: 'nevia', n: 1 }, { on: 'pickup', who: 'host', n: 2 }, { on: 0.4, who: 'host', n: 3, do: { weather: 'kiša' } }, { on: 0.85, who: 'host', n: 4 }],
  riba: [{ on: 'start', who: 'nevia', n: 1 }, { on: 'pickup', who: 'nini', n: 2, a: {}, b: { cost: 10, fresh: 0.7 } }, { on: 0.45, who: 'nevia', n: 3 }, { on: 0.88, who: 'nini', n: 4 }],
  bubnjevi: [{ on: 'start', who: 'nevia', n: 1 }, { on: 'pickup', who: 'kreso', n: 2 }, { on: 0.35, who: 'kreso', n: 3, do: { weather: 'kiša' } }, { on: 0.8, who: 'kreso', n: 4 }],
  turisti: [{ on: 'start', who: 'nevia', n: 1 }, { on: 'pickup', who: 'greta', n: 2, a: {}, b: { extra: [9, 392, 'ribarnicaB'], pay: 30 } }, { on: 0.3, who: 'greta', n: 3 }, { on: 0.8, who: 'greta', n: 4 }],
};
/** dispatcher remarks: how many lines each kind has (r.<kind>.<i>) */
export const REMARKS = { brake: 4, bend: 3, impact: 4, late: 2, praise: 4, fine: 2 };
