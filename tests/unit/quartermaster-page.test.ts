import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { atLokhtos, atQuartermaster, inRun, stopOf } from './helpers/quartermaster.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { factionsHere, pageOpen, quartermasterNames, quartermastersHere, sellingHere, takingHere } from '../../src/sim/emissary.ts';
import { Game } from '../../src/sim/game.ts';
import { emissaryRecipeBlock, emissaryRecipes } from '../../src/sim/goods.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import { goodBlock } from '../../src/sim/reputation.ts';
import { buildTowns, nearestTown, townById, townPages, zoneTowns } from '../../src/sim/towns.ts';
import { nightTown } from '../../src/sim/zone/walk.ts';
import { nextGoals } from '../../src/sim/goals.ts';

/*
 * Issue #516: the Town's « Émissaire » page is the faction quartermaster's: in a town where one stands, at his outpost on the player's order (a quartermaster of no town),
 * and in a run, from the node he stands at until the run ends.
 */

const TIMBERMAW = 'faction:576';
const THORIUM = 'faction:59';
const FELWOOD = 'zone:361';
const WPL = 'zone:28';
const MIN = 60_000;

const hero = (zone: string, over: Record<string, unknown> = {}, race = 'humain'): Game =>
  new Game({
    content: CONTENT,
    seed: 7,
    save: { ...trainedSave(CONTENT, { name: 'Testeur', race, gender: 'm', cls: 'Guerrier' }), level: 60, zone, gold: 100_000_000, equipment: dollOf(CONTENT, 'Guerrier', 60, 'blue'), reputations: { [TIMBERMAW]: 42_000, [THORIUM]: 42_000, 'faction:609': 42_000, 'faction:529': 42_000 }, ...over } as never,
  });

const outpostOf = (entry: number) => townById(CONTENT, `town:qm:${entry}`)!;
const GORN = 11555;

/** Gives the order to the outpost and plays until its window opens there (or fails after `limit`). */
function walkTo(g: Game, town: string, limit = 25 * MIN): boolean {
  const t = townById(CONTENT, town)!;
  expect(g.dispatch({ type: 'mapOrder', order: { kind: 'town', zone: t.zone, at: [t.at[0], t.at[1]], town } })).toBe(true);
  for (let ms = 0; ms < limit; ms += CONFIG.tickMs) {
    if (g.zone.shop && g.zone.town === town) return true;
    g.step();
  }
  return false;
}

describe('the quartermaster’s page in a town (#516)', () => {
  it('opens where a quartermaster stands and not in the zone’s other towns', () => {
    const g = hero(WPL);
    const towns = zoneTowns(CONTENT, WPL);
    expect(towns.length).toBeGreaterThan(1);
    for (const t of towns) {
      const stands = t.people.some((p) => p.roles.includes('quartermaster'));
      expect(townPages(g, t).includes('emissary'), t.name).toBe(stands);
    }
    // Argent Dawn's Chillwind Camp has it, and it serves the faction there.
    atQuartermaster(g, 'faction:529');
    expect(nightTown(g)!.name).toBe('Chillwind Camp');
    expect(factionsHere(g).map((f) => f.id)).toEqual(['faction:529']);
    expect(quartermasterNames(g)).toContain('Lightspark');
  });

  it('sells where one sells, takes where one takes: Chillwind’s Lightspark sells, Pureheart takes', () => {
    const g = hero(WPL);
    atQuartermaster(g, 'faction:529');
    expect(sellingHere(g).map((f) => f.id)).toEqual(['faction:529']);
    expect(takingHere(g).map((f) => f.id)).toEqual(['faction:529']);
    // Thorium Point holds Burninate, who takes Thorium Brotherhood's turn-ins and sells nothing: its goods are Lokhtos'.
    const h = hero('zone:51');
    atQuartermaster(h, THORIUM, 'takes');
    expect(takingHere(h).map((f) => f.id)).toEqual([THORIUM]);
    expect(sellingHere(h)).toEqual([]);
    expect(goodBlock(h, 'tabard')).not.toBe('Aucune faction n’a d’émissaire ici.');
  });

  it('buys through the page: a recipe at Chillwind Camp', () => {
    const g = hero(WPL);
    atQuartermaster(g, 'faction:529');
    const plan = emissaryRecipes(g, 'faction:529').find((x) => !x.recipe.spec && CONFIG.crafting.enabled.includes(x.recipe.craft))!;
    g.player.crafts[plan.recipe.craft as 'tailoring'] = { skill: 300, max: 300, spec: null };
    expect(emissaryRecipeBlock(g, plan.good.item)).toBeNull();
    expect(g.dispatch({ type: 'buyRecipe', item: plan.good.item })).toBe(true);
    expect(g.player.bag.some((i) => i.id === plan.good.item)).toBe(true);
  });
});

describe('a quartermaster of no town: the player’s order (#516)', () => {
  it('Timbermaw’s Gorn One Eye has an outpost of his own, no town’s', () => {
    const post = outpostOf(GORN);
    expect(post).toMatchObject({ zone: FELWOOD, kind: 'quartermaster' });
    expect(post.people.map((p) => p.name)).toEqual(expect.arrayContaining(['Gorn One Eye', 'Meilosh']));
    expect(buildTowns(CONTENT).filter((t) => t.kind !== 'quartermaster').every((t) => !t.people.some((p) => p.entry === GORN))).toBe(true);
  });

  it('the order from Felwood walks to him, the page opens on arrival and closes when the window does, goods bought between', () => {
    const g = hero(FELWOOD);
    g.advance(20_000);
    expect(pageOpen(g)).toBe(false);
    expect(walkTo(g, `town:qm:${GORN}`)).toBe(true);
    expect(g.zone.shop).not.toBeNull();
    expect(pageOpen(g)).toBe(true);
    expect(quartermasterNames(g)).toBe('Gorn One Eye · Meilosh');
    expect(sellingHere(g).map((f) => f.id)).toEqual([TIMBERMAW]);
    // Goods bought through the page.
    const plan = emissaryRecipes(g, TIMBERMAW).find((x) => !x.recipe.spec && CONFIG.crafting.enabled.includes(x.recipe.craft))!;
    g.player.crafts[plan.recipe.craft as 'tailoring'] = { skill: 300, max: 300, spec: null };
    const gold = g.player.gold;
    expect(g.dispatch({ type: 'buyRecipe', item: plan.good.item })).toBe(true);
    expect(g.player.gold).toBeLessThan(gold);
    // He leaves (the window closes): the page is shut, the goods refused.
    g.dispatch({ type: 'closeShop' });
    expect(g.zone.shop).toBeNull();
    expect(pageOpen(g)).toBe(false);
    expect(emissaryRecipeBlock(g, emissaryRecipes(g, TIMBERMAW).find((x) => x !== plan && !x.recipe.spec)!.good.item)).not.toBeNull();
  });

  it('is never automatic: no night, no errand, no nearest town takes the hero to an outpost', () => {
    const g = hero(FELWOOD);
    for (let ms = 0; ms < 90 * MIN; ms += CONFIG.tickMs) {
      g.step();
      if (ms % 5000 === 0) expect(nightTown(g)?.kind).not.toBe('quartermaster');
      expect(g.zone.town?.startsWith('town:qm:') ?? false).toBe(false);
    }
    expect(nearestTown(g, [0, 0], FELWOOD, ['emissary'])?.kind).not.toBe('quartermaster');
    expect(nearestTown(g, [0, 0], FELWOOD, null)?.kind).not.toBe('quartermaster');
  });

  it('a goal leads to the real holder (the player’s click is the order), not to the zone’s town', () => {
    const g = hero(FELWOOD);
    const plan = emissaryRecipes(g, TIMBERMAW).find((x) => !x.recipe.spec && CONFIG.crafting.enabled.includes(x.recipe.craft))!;
    g.player.crafts[plan.recipe.craft as 'tailoring'] = { skill: 300, max: 300, spec: null };
    const goal = nextGoals(g, 'w').find((x) => x.id === 'emissary')!;
    expect(goal.to).toMatchObject({ kind: 'town', tab: 'emissary' });
    expect(townById(CONTENT, (goal.to as { town: string }).town)!.kind).toBe('quartermaster');
    expect(g.zone.shop).toBeNull();
  });

  it('replays the same: the order, a purchase, the window’s end', () => {
    const base = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', gender: 'm', cls: 'Guerrier' }), level: 60, zone: FELWOOD, gold: 100_000_000, equipment: dollOf(CONTENT, 'Guerrier', 60, 'blue'), reputations: { [TIMBERMAW]: 42_000 } };
    // (The craft is in the save: a replay starts from it.)
    const plan = emissaryRecipes(new Game({ content: CONTENT, seed: 9, save: base as never }), TIMBERMAW).find((x) => !x.recipe.spec && CONFIG.crafting.enabled.includes(x.recipe.craft))!;
    const save = { ...base, crafts: { ...(base as { crafts?: object }).crafts, [plan.recipe.craft]: { skill: 300, max: 300, spec: null } } } as never;
    const live = new Game({ content: CONTENT, seed: 9, save });
    live.advance(20_000);
    expect(walkTo(live, `town:qm:${GORN}`)).toBe(true);
    expect(live.dispatch({ type: 'buyRecipe', item: plan.good.item })).toBe(true);
    live.dispatch({ type: 'closeShop' });
    live.advance(30_000);
    const again = replay({ seed: 9, content: CONTENT, save: structuredClone(save) }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
  });
});

describe('a quartermaster in a dungeon: the run’s stop (#516)', () => {
  it('every stop is a node of its instance’s route, and only the people with a stop have one', () => {
    for (const [id, stops] of Object.entries(CONFIG.towns.quartermasterStops)) {
      const g = inRun(hero('zone:51', { level: 60 }), CONTENT, id);
      for (const entry of Object.keys(stops)) expect(stopOf(g, Number(entry)), `${id} ${entry}`).toBeGreaterThanOrEqual(0);
    }
  });

  it('Lokhtos’ page: closed before his stop, open from it, closed when the run ends', () => {
    const g = atLokhtos(hero('zone:51'), CONTENT, false);
    expect(quartermastersHere(g)).toEqual([]);
    expect(pageOpen(g)).toBe(false);
    expect(goodBlock(g, 'tabard')).toBe('Aucune faction n’a d’émissaire ici.');
    // The run walks on to his node.
    const at = stopOf(g, 12944);
    g.run!.i = at - 1;
    expect(pageOpen(g)).toBe(false);
    g.run!.i = at;
    expect(quartermastersHere(g).map((p) => p.name)).toEqual(['Lokhtos Darkbargainer']);
    expect(pageOpen(g)).toBe(true);
    expect(sellingHere(g).map((f) => f.id)).toEqual([THORIUM]);
    // Goods bought through the page.
    const plan = emissaryRecipes(g, THORIUM).find((x) => !x.recipe.spec && CONFIG.crafting.enabled.includes(x.recipe.craft))!;
    g.player.crafts[plan.recipe.craft as 'tailoring'] = { skill: 300, max: 300, spec: null };
    expect(g.dispatch({ type: 'buyRecipe', item: plan.good.item })).toBe(true);
    // It stays open as the run goes on…
    g.run!.i = at + 10;
    expect(pageOpen(g)).toBe(true);
    // …until it ends.
    g.run!.mode = 'done';
    expect(pageOpen(g)).toBe(false);
    expect(quartermastersHere(g)).toEqual([]);
    g.mode = 'zone';
    g.run = null;
    expect(pageOpen(g)).toBe(false);
  });

  it('Knot Thimblejack stands in Dire Maul’s North wing only; Kandrostrasz at the Temple Gates', () => {
    const north = inRun(hero('zone:51'), CONTENT, 'dungeon:429:3');
    const knot = stopOf(north, 14338);
    north.run!.i = knot - 1;
    expect(pageOpen(north)).toBe(false);
    north.run!.i = knot;
    expect(quartermasterNames(north)).toBe('Knot Thimblejack');
    for (const wing of ['dungeon:429:1', 'dungeon:429:2']) {
      const g = inRun(hero('zone:51'), CONTENT, wing);
      for (let i = 0; i < g.run!.map.route.length; i++) {
        g.run!.i = i;
        expect(pageOpen(g), `${wing} ${i}`).toBe(false);
      }
    }
    const aq = inRun(hero('zone:51'), CONTENT, 'raid:531');
    const k = stopOf(aq, 15503);
    aq.run!.i = k - 1;
    expect(pageOpen(aq)).toBe(false);
    aq.run!.i = k;
    expect(quartermasterNames(aq)).toBe('Kandrostrasz');
    // (He takes Cenarion Circle's turn-ins and sells nothing.)
    expect(takingHere(aq).map((f) => f.id)).toEqual(['faction:609']);
    expect(sellingHere(aq)).toEqual([]);
  });

  it('a purchase at Lokhtos’ stop is journaled, as every command', () => {
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', gender: 'm', cls: 'Guerrier' }), level: 60, zone: 'zone:51', gold: 100_000_000, reputations: { [THORIUM]: 42_000 } } as never;
    const live = atLokhtos(new Game({ content: CONTENT, seed: 5, save }), CONTENT);
    const plan = emissaryRecipes(live, THORIUM).find((x) => !x.recipe.spec && CONFIG.crafting.enabled.includes(x.recipe.craft))!;
    live.player.crafts[plan.recipe.craft as 'tailoring'] = { skill: 300, max: 300, spec: null };
    expect(live.dispatch({ type: 'buyRecipe', item: plan.good.item })).toBe(true);
    expect(live.journal.some((j) => j.cmd.type === 'buyRecipe')).toBe(true);
  });
});
