// Markup of the painted screens (look: paint.css, words: paint_text.js): the settings with their four tabs and the list "Who do you race?".
// Only strings are made here. Names typed by players never pass through these functions: the element stays empty and the caller fills it with textContent.
import { t } from './i18n.js';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The settings by tab; `more` = the technical rows, shown on request. The ghosts are chosen on the page of a circuit, not here */
export const SETS = {
  drive: { rows: ['drive', 'gearbox', 'assists', 'steerHelp', 'lineHelp', 'driftHelp', 'gentleBrake', 'rumble', 'rules'], more: ['neviaFull', 'unlockAll', 'ghost'] },
  pic: { rows: ['quality', 'fov', 'motionBlur', 'reducedMotion', 'lookIntoTurn', 'time', 'weather'], more: ['dynamicRes', 'msaa', 'lookSens', 'invertLook', 'freezeTime'] },
  sound: { rows: ['volume.master', 'volume.engine', 'volume.world', 'volume.ui', 'volume.music', 'radio'], more: [] },
  show: { rows: ['lang', 'units', 'uiscale', 'hudscale', 'minimap', 'life', 'others', 'routeline', 'colors', 'contrast'], more: [] },
};
export const SET_TABS = Object.keys(SETS);

/** one row of the settings. d = its entry of _defs(); the value goes into .val, the bar into .p-bar i, as in the old rows */
export const setRow = (k, d, hint = '') => `<div class="p-set ${d.no ? 'shut' : ''}" ${d.no ? 'aria-disabled="true"' : ''} data-f data-set="${k}" tabindex="-1"><span>${esc(t(`set.${d.k ?? k}`))}</span><div class="c">${d.r ? '<div class="p-bar slide"><i></i></div><b class="val"></b>' : '<button type="button" tabindex="-1" class="p-arr l prev" aria-label="-"></button><b class="val"></b><button type="button" tabindex="-1" class="p-arr next" aria-label="+"></button>'}</div>${hint ? `<p class="hint">${esc(hint)}</p>` : ''}</div>`;

/** the page. o: tab, more (open or not), defs = _defs(), skip(k) = rows that do not exist here, hint(k) = the sentence under a row or '', wait = what needs a reload, or '',
    extra = markup under the rows of the tab "show" (nickname, delete me), keys = markup of the keys left and right of the tabs [left, right], back = markup of the back button */
export const settings = o => {
  const T = SETS[o.tab] ?? SETS.drive, ks = [...T.rows, ...(o.more ? T.more : [])].filter(k => o.defs[k] && !o.skip?.(k));
  return `<div class="p-page p-settings"><header class="p-head"><h2 class="st">${esc(t('menu.settings'))}</h2></header><div class="p-tabs" role="tablist">${o.keys?.[0] ?? ''}${SET_TABS.map(k => `<button type="button" class="p-tab ${k === o.tab ? 'on' : ''}" role="tab" aria-selected="${k === o.tab}" data-f data-a="settab:${k}" tabindex="-1"><b class="st">${esc(t(`set.t.${k}`))}</b></button>`).join('')}${o.keys?.[1] ?? ''}</div>
<div class="body"><div class="p-sets">${ks.map(k => setRow(k, o.defs[k], o.hint?.(k))).join('')}</div>${o.tab === 'show' ? o.extra ?? '' : ''}</div>
<footer class="p-foot">${o.back ?? ''}<div class="reload" ${o.wait ? '' : 'hidden'}><span>${esc(o.wait)}</span><button type="button" class="p-btn" data-f data-a="reload" tabindex="-1">${esc(t('set.reload.y'))}</button></div><span class="sp"></span>${T.more.length ? `<button type="button" class="p-btn" data-f data-a="setmore" aria-expanded="${!!o.more}" tabindex="-1">${esc(t(o.more ? 'set.less' : 'set.more'))}</button>` : ''}<p class="attrib">© OpenStreetMap contributors</p></footer></div>`;
};

const AT = [0, 12, 42, 71, 97]; // places of start, bronze, silver, gold and Nevia on the bar, in percent; between two medals the bar is even
/** Where a run stands between the medals. goals = the four targets { t, score }, own = { t, score } or null, m = medal reached, label(g) = a target as finished text.
    In drift points and time count both, the worse of the two decides; the mark never leaves the stretch of the medal that was really reached */
export const medalBar = ({ goals, own, m = 0, drift, label }) => {
  const worst = goals[0].t * 1.4, part = (from, to, v) => Math.min(1, Math.max(0, (v - from) / ((to - from) || 1))), lo = goals[m - 1], hi = goals[m];
  let x = 0; if (own) { x = AT[4]; if (hi) { const time = part(lo?.t ?? worst, hi.t, own.t), pts = part(lo?.score ?? 0, hi.score, own.score ?? 0), f = !drift ? time : own.t > hi.t ? Math.min(time, pts) : pts; x = AT[m] + (AT[m + 1] - AT[m]) * Math.min(0.96, Math.max(0.04, f)); } }
  return `<div class="p-medals"><div class="way"><i style="width:${x.toFixed(1)}%"></i>${own ? `<u style="left:${x.toFixed(1)}%"></u>` : ''}</div><ol>${goals.map((g, i) => `<li class="${m > i ? 'got' : ''}" style="left:${AT[i + 1]}%" title="${esc(t(`a.m${i + 1}`))}"><i class="md m${i + 1}"></i><b>${esc(label(g))}</b></li>`).join('')}</ol></div>`;
};

const WIN = { day: 'bo.day', week: 'bo.week', all: 'bo.all' };
/** "Who do you race?": opponents and medal targets in one list, the fastest first. rows: { opp: 'nevia'|'me'|'day'|'week'|'all'|'pick'|'none', v = time or points as text } or { medal: 1..4, v }.
    chosen = the opp that is raced. The caller fills .nm of day, week, all and pick with textContent */
export const who = (rows, chosen) => `<h3 class="st">${esc(t('ri.t'))}</h3><ol class="p-who">${rows.map(r => r.medal
  ? `<li><i class="md m${r.medal}"></i><span>${esc(t(`a.m${r.medal}`))}</span><b class="st">${esc(r.v)}</b></li>`
  : `<li class="p-opp ${r.opp === chosen ? 'on' : ''}" role="option" aria-selected="${r.opp === chosen}" data-f data-opp="${r.opp}" tabindex="-1"><i class="rb"></i><span>${WIN[r.opp] ? `<i class="w">${esc(t(WIN[r.opp]))}</i>` : ''}<span class="nm">${r.opp === 'nevia' ? esc(t('ri.nevia')) : /^(me|none)$/.test(r.opp) ? esc(t('ri.' + r.opp)) : ''}</span></span><b class="st">${esc(r.v)}</b></li>`).join('')}</ol>`;
