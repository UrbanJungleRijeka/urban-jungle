// Weather presets. Every field is a number, so any two states can be blended.
// cover, thick, dark, cirrus: clouds | over: grey sheet over the sky | vis: visibility (m) | sun: share of direct light | rain | wind (m/s), wx/wz: where it blows TO
// far: 1 = heap clouds only in the distance, low over the hills
// wet: water the ground keeps by itself, without rain
// form: shape in the underside of a closed sheet: large soft masses and a darker band (only what one sees, not the light in the street)
// amp: wave slope | foam | grey: brightness of the sheet | exp: exposure factor
const F = ['cover', 'thick', 'dark', 'cirrus', 'over', 'vis', 'sun', 'rain', 'wind', 'wx', 'wz', 'amp', 'foam', 'grey', 'exp', 'turb', 'far', 'wet', 'form'];
export const FIELDS = F;
const mk = o => Float64Array.from(F, k => o[k] ?? 0);
export const WEATHER = {
  vedro:   mk({ cover: 0.4, thick: 1100, dark: 0, cirrus: 0.34, over: 0, vis: 60000, sun: 1, rain: 0, wind: 2.2, wx: 0.5, wz: -0.86, amp: 0.42, foam: 0, grey: 1, exp: 1, turb: 1, far: 1 }),
  oblačno: mk({ cover: 0.86, thick: 900, dark: 0.28, cirrus: 0.5, over: 0.8, vis: 32000, sun: 0.04, rain: 0, wind: 4, wx: -0.4, wz: -0.9, amp: 0.4, foam: 0.05, grey: 1.24, exp: 1.3, turb: 1.6, far: 0, form: 1 }),
  kiša:    mk({ cover: 1, thick: 1400, dark: 0.8, cirrus: 0, over: 0.92, vis: 5200, sun: 0.03, rain: 0.7, wind: 6, wx: -0.5, wz: -0.86, amp: 0.48, foam: 0.1, grey: 0.7, exp: 1.45, turb: 2, far: 0 }),
  bura:    mk({ cover: 0.33, thick: 650, dark: 0.05, cirrus: 0.22, over: 0, vis: 200000, sun: 1.05, rain: 0, wind: 17, wx: -0.71, wz: 0.71, amp: 0.85, foam: 0.6, grey: 1, exp: 1, turb: 0.45, far: 1 }),
  magla:   mk({ cover: 1, thick: 700, dark: 0.2, cirrus: 0, over: 1, vis: 230, sun: 0.05, rain: 0, wind: 0.8, wx: 0.3, wz: -0.95, amp: 0.2, foam: 0, grey: 0.85, exp: 1.2, turb: 2, far: 0 }),
  lokve:   mk({ cover: 0.55, thick: 1000, dark: 0.15, cirrus: 0.4, over: 0.1, vis: 90000, sun: 0.95, rain: 0, wind: 2, wx: 0.4, wz: -0.9, amp: 0.4, foam: 0, grey: 1, exp: 1, turb: 0.8, far: 0, wet: 0.62 }), // after the rain: washed air, sun, puddles
  oluja:   mk({ cover: 1, thick: 1900, dark: 1, cirrus: 0, over: 0.9, vis: 3800, sun: 0.01, rain: 1, wind: 13, wx: -0.6, wz: -0.8, amp: 0.85, foam: 0.5, grey: 0.36, exp: 1.5, turb: 2, far: 0 }),
};
const EN = { clear: 'vedro', overcast: 'oblačno', cloudy: 'oblačno', oblacno: 'oblačno', rain: 'kiša', kisa: 'kiša', fog: 'magla', storm: 'oluja', bora: 'bura', 'nakon kiše': 'lokve', 'nakon kise': 'lokve', afterrain: 'lokve', puddles: 'lokve' };
export const weatherName = n => { const k = String(n ?? '').toLowerCase(), r = EN[k] ?? k; return WEATHER[r] ? r : 'vedro'; };
