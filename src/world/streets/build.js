// Runs every street builder once. Used by tools/bake_streets.mjs (node) and, when no matching bake exists, by the game itself.
import { SoupSet } from './soup.js';
import { beforeCut } from './raster.js';
import { Decks } from './decks_data.js';
import { buildSurfaces, buildQuays } from './surfaces.js';
import { Steep } from './zones.js';
import { buildTerraces } from './terrace.js';
import { weldGround } from './weld.js';
import { markStrips } from './tree_strips.js';
import { Banks, bankPaving } from './bank.js';
import { buildMarkings } from './markings.js';
import { buildDecks, FootBridges, railing, barRailing, guardRail, VIADUCT, ORANGE } from './decks.js';
import { buildBarriers, buildSteps, buildRails, buildCliffs } from './lines.js';
import { buildApron } from './apron.js';
import { buildDomes } from './domes.js';
import { ClearColliders } from './clear.js';
import { buildFar, farStructures } from './far.js';
import { softEdges } from './edge.js';

/** pieces of parapet that follow each other along one edge of a deck, as one run: posts every 2 m instead of one per piece */
const joined = runs => { const out = []; for (const r of runs) { const o = out.at(-1), e = o?.at(-1); if (r.side && o?.deck === r.deck && o.side === r.side && Math.hypot(e[0] - r[0][0], e[2] - r[0][2]) < 0.4 && Math.abs(e[1] - r[0][1]) < 0.1) { o[o.length - 1] = r[0]; o.push(r[1]); } else out.push(Object.assign([...r], { deck: r.deck, side: r.side })); } return out; };

/** world: {city, ground (with surface raster), roads, colliders}. step(name, fn) times and yields. */
export async function buildAll(world, step) {
  const walls = new ClearColliders(world), ctx = { ...world, colliders: walls, before: beforeCut(world.city) }; // walls are checked against the carriageways before they reach the game
  const S = new SoupSet(ctx.city.meta), info = {}, decks = await step('decks', () => new Decks(ctx.city, ctx.ground)), foot = new FootBridges(ctx, decks);
  const steep = new Steep(ctx.ground), banks = await step('banks', () => new Banks(ctx.ground, ctx.city)); await step('surfaces', () => buildSurfaces(ctx, S, decks, steep, banks)); info.terraces = await step('terraces', () => buildTerraces(ctx, S, steep)); info.banked = await step('bank paving', () => bankPaving(ctx, S, banks)); info.weld = await step('weld', () => weldGround(ctx, S)); info.strips = markStrips(ctx, S); await step('quays', () => buildQuays(ctx, S, decks));
  const marks = await step('markings', () => buildMarkings(ctx, S, decks)); info.marks = marks.stats;
  info.decks = await step('bridges', () => buildDecks(ctx, S, decks, foot)); info.foot = foot.build(S);
  info.barriers = await step('barriers', () => buildBarriers(ctx, S, decks)); info.steps = await step('steps', () => buildSteps(ctx, S)); info.rails = await step('rails', () => buildRails(ctx, S, decks)); info.cliffs = buildCliffs(ctx, S, decks); info.domes = await step('domes', () => buildDomes(ctx, S));
  info.walls = await step('walls', () => { walls.flush(); const gaps = walls.guardDecks(decks); for (const r of joined(gaps)) !VIADUCT.has(r.deck.e.name) ? railing(S, r, 0.95) : r.side ? guardRail(S, r, -r.side) : barRailing(S, r, 1.05, ORANGE); return { ...walls.stats, gaps: gaps.length }; });
  info.apron = await step('apron', () => buildApron(world, S)); await step('far', () => { buildFar(ctx, S, decks); farStructures(S); }); info.soft = await step('soft edges', () => softEdges(ctx, S));
  return { S, info, decks, zebras: marks.zebras, stopLines: marks.stopLines };
}
