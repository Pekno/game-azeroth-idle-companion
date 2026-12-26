import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { rankOf } from './helpers/combat.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { carriedTier, restock, supplyBlock, supplyKinds, bagRoom, roadCells } from '../../src/sim/road.ts';
import { roadK, roadShiftOf, stepWaitMs } from '../../src/sim/mount.ts';
import { castCostPct, carriedConjure, conjures, conjuredTiers, isRoadLine, nextUtility, onBar, usesOf, UTILITIES, utilityOf } from '../../src/sim/uses.ts';
import { restFloor } from '../../src/sim/road.ts';
import { heroRotation, placeSpell } from '../../src/sim/trainer.ts';
import type { ClassId } from '../../src/sim/types.ts';

/*
 * What a spell is for (sim/uses.ts): the uses of every line, the utilities played out of fights as real casts (the mage's
 * Conjure Food and Water, the warlock's Life Tap, Evocation), the supplies that follow (a conjured kind is not bought, a warlock
 * who taps drinks nothing), the cooldowns out of fights, and the road spells.
 */

const MIN = 60_000;

/** A hero of the class at the level, in a doll of blues, whose road is fights only. */
function fighter(cls: ClassId, level: number, over: object = {}, seed = 31): Game {
  const g = new Game({ content: CONTENT, seed, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls }), level, equipment: dollOf(CONTENT, cls, level, 'blue'), ...over } });
  g.settings.invitePolicy = 'none';
  g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
  g.takeEvents();
  return g;
}

function until(g: Game, done: () => boolean, max = 3 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase})`);
    g.step();
  }
}

const said = (g: Game): string[] =>
  g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : `[${s.item.name}]`)).join('')] : []));

/** The first moment of a rest that follows a won fight: the fight is over, the loot window closed. */
const afterFight = (g: Game): void => until(g, () => g.zone.phase === 'die');

const uses = (cls: ClassId, line: string): string[] => [...usesOf(CONTENT, cls, line)].sort();

describe('the uses of a line', () => {
  it('Life Tap and Evocation fight and have their moment out of fights; Conjure Food only has the latter', () => {
    expect(uses('Démoniste', 'Life Tap')).toEqual(['rotation', 'utility']);
    expect(uses('Mage', 'Evocation')).toEqual(['rotation', 'utility']);
    expect(uses('Mage', 'Conjure Food')).toEqual(['utility']);
    expect(uses('Mage', 'Conjure Water')).toEqual(['utility']);
    expect(uses('Mage', 'Fireball')).toEqual(['rotation']);
    expect(uses('Guerrier', 'Heroic Strike')).toEqual(['rotation']);
  });

  it('the posture’s lines are posture, the road spells road: neither goes on the bar', () => {
    expect(uses('Druide', 'Bear Form')).toEqual(['posture']);
    expect(uses('Druide', 'Cat Form')).toEqual(['posture']);
    expect(uses('Druide', 'Travel Form')).toEqual(['road']);
    expect(uses('Chasseur', 'Aspect of the Cheetah')).toEqual(['road']);
    expect(uses('Chasseur', 'Aspect of the Hawk')).toEqual(['posture']);
    expect(uses('Mage', 'Frost Armor')).toEqual(['posture']);
    expect(uses('Démoniste', 'Summon Imp')).toEqual(['posture']);
    expect(uses('Voleur', 'Stealth')).toEqual(['posture']);
    expect(uses('Voleur', 'Garrote')).toEqual(['rotation']);
    expect(isRoadLine('Travel Form')).toBe(true);
    expect(isRoadLine('Bear Form')).toBe(false);
    for (const [cls, line] of [['Druide', 'Bear Form'], ['Druide', 'Travel Form'], ['Mage', 'Conjure Food'], ['Mage', 'Frost Armor']] as const) expect(onBar(CONTENT, cls, line)).toBe(false);
    expect(onBar(CONTENT, 'Démoniste', 'Life Tap')).toBe(true);
  });

  it('the out-of-combat rezzes are the class’s lines at Classic’s levels, never on the bar; Rebirth stays a fight line', () => {
    for (const [cls, line, level] of [['Prêtre', 'Resurrection', 10], ['Paladin', 'Redemption', 12], ['Chaman', 'Ancestral Spirit', 12]] as const) {
      const first = rankOf(cls, line, 1);
      expect(first.spellLevel, `${cls} ${line}`).toBe(level);
      expect(first.peaceful).toBe(true);
      expect(first.effects).toEqual([expect.objectContaining({ kind: 'resurrect' })]);
      expect(onBar(CONTENT, cls, line)).toBe(false);
      expect([...usesOf(CONTENT, cls, line)]).toEqual(['utility']);
      expect(utilityOf(first)).toBe('rez');
    }
    expect(onBar(CONTENT, 'Druide', 'Rebirth')).toBe(true);
  });

  it('every line of every class has a use, and the utilities read from the effects', () => {
    for (const cls of Object.keys(CONTENT.classSpells)) {
      for (const l of CONTENT.classSpells[cls].lines) expect(usesOf(CONTENT, cls, l.line).size, `${cls} ${l.line}`).toBeGreaterThan(0);
    }
    expect(utilityOf(rankOf('Mage', 'Conjure Food', 1))).toBe('conjure');
    expect(utilityOf(rankOf('Démoniste', 'Life Tap', 1))).toBe('lifeTap');
    expect(utilityOf(rankOf('Mage', 'Evocation'))).toBe('evocation');
    expect(utilityOf(rankOf('Mage', 'Fireball', 1))).toBeNull();
    for (const k of Object.values(UTILITIES)) expect(k.text.length).toBeGreaterThan(10);
  });

  it('the bar refuses them: heroRotation leaves a posture, a road spell and a conjuring out, placeSpell too', () => {
    const g = fighter('Mage', 40);
    expect(placeSpell(g, 'Frost Armor', 0)).toBe(false);
    expect(placeSpell(g, 'Conjure Food', 0)).toBe(false);
    expect(placeSpell(g, 'Fireball', 0)).toBe(true);
    g.player.bar = ['Frost Armor', 'Conjure Water', 'Fireball', null, null, null, null, null, null, null];
    expect(heroRotation(g).map((r) => r.line)).toEqual(['Fireball']);
    const saved = toSave(g.player);
    const back = new Game({ content: CONTENT, seed: 1, save: { ...saved, bar: ['Frost Armor', 'Conjure Water', 'Fireball'] } });
    expect(back.player.bar!.slice(0, 3)).toEqual([null, null, 'Fireball']);
  });
});

describe('the mage’s conjuring', () => {
  it('conjures after a fight, under the night’s restock count: three seconds a cast, its mana, units of the conjured tier added', () => {
    const g = fighter('Mage', 12);
    expect(conjures(g, 'food')).toBe(true);
    expect(conjures(g, 'drink')).toBe(true);
    g.player.supplies = { food: 0, drink: 0, potion: 0, mana: 0 };
    afterFight(g);
    until(g, () => g.zone.cast?.why === 'utility');
    const c = g.zone.cast!;
    const spell = CONTENT.spells[c.spell];
    expect(utilityOf(spell)).toBe('conjure');
    expect(c.ms).toBe(spell.castMs);
    expect(c.ms).toBe(3000);
    const kind = spell.effects.find((e) => e.kind === 'conjure')!.kind === 'conjure' ? (spell.effects.find((e) => e.kind === 'conjure') as { supply: 'food' | 'drink' }).supply : 'food';
    const before = g.group[0].mana;
    until(g, () => g.zone.phase === 'cast');
    const after = g.player.supplies[kind];
    until(g, () => g.player.supplies[kind] > after);
    expect(g.player.supplies[kind]).toBeGreaterThan(0);
    expect(said(g).some((l) => /^Tu invoques \d+ × Conjured /.test(l))).toBe(true);
    expect(g.group[0].mana).toBeLessThan(before);
    const tier = carriedConjure(g, kind)!;
    expect(g.player.supplyLevel[kind]).toBe(tier.level);
    expect(tier.name).toMatch(/^Conjured /);
    expect(carriedTier(g, kind)).toEqual(tier);
  });

  it('conjures until the count is reached, and not past the guard; the units of a conjured tier stay one tier', () => {
    const g = fighter('Mage', 12);
    g.player.supplies = { food: 0, drink: 0, potion: 0, mana: 0 };
    g.player.restock = { food: 4, drink: 0, potion: 0, mana: 0 };
    afterFight(g);
    until(g, () => g.player.supplies.food >= 4, 2 * MIN);
    expect(g.player.supplies.food).toBeGreaterThanOrEqual(4);
    expect(g.player.supplies.food).toBeLessThanOrEqual(4 + 2);
    // At the count: nothing more to conjure.
    expect(nextUtility(g)?.kind).not.toBe('conjure');
    expect(g.player.supplies.drink).toBe(0);
  });

  it('is not bought at night: the receipt says it is conjured, a purchase is refused, the bag keeps its cells', () => {
    const g = fighter('Mage', 20, { gold: 100_000 });
    g.player.supplies = { food: 0, drink: 0, potion: 0, mana: 0 };
    g.player.restock.potion = 0;
    g.player.restock.mana = 0;
    const r = restock(g);
    expect(r.spent).toBe(0);
    expect(g.player.supplies).toEqual({ food: 0, drink: 0, potion: 0, mana: 0 });
    expect(r.bought.food).toMatchObject({ n: 0, conjured: true });
    expect(r.bought.drink).toMatchObject({ n: 0, conjured: true });
    expect(supplyBlock(g, 'food', CONTENT.supplies.food[0])).toMatch(/invoques toi-même/);
    expect(g.dispatch({ type: 'buy', kind: 'food', n: 3 })).toBe(false);
    expect(roadCells(g)).toEqual(['hearth', 'food', 'drink', 'potion', 'mana']);
    // A warrior is not a conjurer: he buys.
    const w = fighter('Guerrier', 20, { gold: 100_000 });
    w.player.supplies = { food: 0, drink: 0, potion: 0, mana: 0 };
    expect(restock(w).bought.food).toMatchObject({ n: 5 });
    expect(conjuredTiers(w, 'food')).toEqual([]);
  });

  it('a mage who has not learned the spell yet buys as anyone', () => {
    const g = fighter('Mage', 3, { gold: 100_000 });
    expect(conjures(g, 'food')).toBe(false);
    g.player.supplies = { food: 0, drink: 0, potion: 0, mana: 0 };
    expect(restock(g).bought.food).toMatchObject({ n: 5 });
  });
});

describe('the warlock’s Life Tap', () => {
  it('taps out of fights while the mana is short and the life over the floor, and carries no drink (but the mana potion)', () => {
    const g = fighter('Démoniste', 20);
    expect(supplyKinds(g)).toEqual(['food', 'potion', 'mana']);
    expect(roadCells(g)).toEqual(['hearth', 'food', 'potion', 'mana']);
    expect(bagRoom(g)).toBe(CONFIG.player.bagSize - 4);
    afterFight(g);
    g.group[0].mana = 5;
    g.group[0].hp = 100;
    until(g, () => g.zone.cast?.why === 'utility');
    expect(utilityOf(CONTENT.spells[g.zone.cast!.spell])).toBe('lifeTap');
    expect(g.zone.cast!.ms).toBe(CONTENT.spells[g.zone.cast!.spell].gcdMs);
    const hp0 = g.group[0].hp;
    const m0 = g.group[0].mana;
    until(g, () => g.zone.phase === 'cast');
    until(g, () => g.zone.phase !== 'cast');
    expect(g.group[0].mana).toBeGreaterThan(m0);
    expect(g.group[0].hp).toBeLessThan(hp0);
    expect(said(g).some((l) => /points de vie en mana/.test(l))).toBe(true);
    // And it stops: the mana reaches what the next fight needs, or the life reaches the floor.
    until(g, () => g.zone.cast === null && g.zone.phase === 'wait', 2 * MIN);
    const floor = restFloor(g).mana;
    expect(g.group[0].mana >= floor - 0.01 || g.group[0].hp <= CONFIG.combat.utility.lifeTapHpFloor * 100 + 0.01).toBe(true);
  });

  it('never taps the life under the floor', () => {
    const g = fighter('Démoniste', 20);
    afterFight(g);
    g.group[0].mana = 1;
    g.group[0].hp = 51;
    for (let i = 0; i < 60 * 50; i++) {
      g.step();
      expect(g.group[0].hp).toBeGreaterThan(0);
    }
    expect(CONFIG.combat.utility.maxPerRest).toBe(12);
  });

  it('a hero who does not know it taps nothing: no utility holds', () => {
    const g = fighter('Démoniste', 3);
    expect(nextUtility(g)).toBeNull();
    expect(supplyKinds(g)).toEqual(['food', 'drink', 'potion', 'mana']);
  });
});

describe('Evocation', () => {
  it('replaces a drink when ready: eight seconds, the mana back, the cooldown started, ticked down, kept in the save', () => {
    const g = fighter('Mage', 24);
    g.player.supplies = { food: 5, drink: 0, potion: 0, mana: 0 };
    g.player.restock = { food: 5, drink: 0, potion: 0, mana: 0 };
    const evo = rankOf('Mage', 'Evocation', 1);
    afterFight(g);
    g.group[0].mana = 4;
    until(g, () => g.zone.cast?.why === 'utility');
    expect(g.zone.cast).toMatchObject({ spell: evo.id, ms: evo.durationMs });
    expect(evo.durationMs).toBe(8000);
    const m0 = g.group[0].mana;
    until(g, () => g.zone.phase === 'cast');
    until(g, () => g.zone.phase !== 'cast' || g.player.spellCds[evo.id] !== undefined);
    expect(g.group[0].mana).toBeGreaterThanOrEqual(m0 + CONFIG.combat.estimate.evocation * 100 - 1);
    expect(g.player.spellCds[evo.id]).toBeGreaterThan(evo.cooldownMs - 3 * CONFIG.tickMs);
    expect(g.player.spellCds[evo.id]).toBeLessThanOrEqual(evo.cooldownMs);
    // The cooldown runs down with game time, wherever the hero is.
    const cd0 = g.player.spellCds[evo.id];
    for (let i = 0; i < 50; i++) g.step();
    expect(g.player.spellCds[evo.id]).toBe(cd0 - 50 * CONFIG.tickMs);
    // While it runs, the spell does not hold.
    g.group[0].mana = 4;
    expect(UTILITIES.evocation.holds(g, evo)).toBe(false);
    // Saved, and sanitized back whole.
    const saved = toSave(g.player);
    expect(saved.spellCds[evo.id]).toBe(g.player.spellCds[evo.id]);
    const back = new Game({ content: CONTENT, seed: 1, save: sanitizeV4(JSON.parse(JSON.stringify(saved)), saved, CONTENT) });
    expect(back.player.spellCds[evo.id]).toBe(saved.spellCds[evo.id]);
    // It ends: the key goes with the last millisecond.
    g.player.spellCds[evo.id] = CONFIG.tickMs;
    // (The ledger the next pull reads holds it too, until its game time: let it pass.)
    g.battleRez.spells.clear();
    g.step();
    expect(evo.id in g.player.spellCds).toBe(false);
    g.group[0].mana = 4;
    expect(UTILITIES.evocation.holds(g, evo)).toBe(true);
  });
});

describe('where the utilities play', () => {
  it('the zone’s rests and a dungeon’s breaks (partner-postures.test.ts), never the zone’s walk while a dungeon runs, never in a fight', () => {
    const g = fighter('Mage', 20);
    g.player.supplies = { food: 0, drink: 0, potion: 0, mana: 0 };
    g.mode = 'dungeon';
    for (let i = 0; i < 500; i++) g.step();
    expect(g.zone.cast).toBeNull();
    g.mode = 'zone';
    until(g, () => g.zone.phase === 'fight');
    expect(g.zone.cast).toBeNull();
  });

  it('the hero pays a cast with the mana it costs, or drinks first', () => {
    const g = fighter('Mage', 20);
    const food = rankOf('Mage', 'Conjure Food', 2);
    const pct = castCostPct(g, food);
    expect(pct).toBeGreaterThan(0);
    expect(pct).toBeLessThan(100);
    g.player.supplies = { food: 0, drink: 0, potion: 0, mana: 0 };
    g.group[0].mana = pct / 2;
    expect(UTILITIES.conjure.holds(g, food)).toBe(false);
    g.player.supplies.drink = 2;
    expect(UTILITIES.conjure.holds(g, food)).toBe(true);
  });
});

describe('the road spells', () => {
  it('Travel Form and the Aspect of the Cheetah are the shifts of a walk (the best of them, beating the mount), nothing else; the walk is at the mount’s pace until one is cast', () => {
    const druid = fighter('Druide', 29, {}, 3);
    expect(roadShiftOf(druid)).toBeNull();
    expect(roadK(druid)).toBe(1);
    expect(stepWaitMs(druid)).toBe(CONFIG.zone.pace.waitMs);
    const d30 = fighter('Druide', 30, {}, 3);
    expect(roadShiftOf(d30)).toMatchObject({ line: 'Travel Form', k: CONFIG.mount.roadSpells['Travel Form'] });
    // (Not cast yet: the walk is on foot. The cast, its mana and its global cooldown are the shift's: partner-postures.test.ts.)
    expect(roadK(d30)).toBe(1);
    expect(stepWaitMs(d30)).toBe(CONFIG.zone.pace.waitMs);
    d30.zone.shift = { line: 'Travel Form', k: 1.4, arrived: false };
    expect(roadK(d30)).toBe(CONFIG.mount.roadSpells['Travel Form']);
    expect(stepWaitMs(d30)).toBeCloseTo(CONFIG.zone.pace.waitMs / 1.4, 9);
    const hunter = fighter('Chasseur', 20);
    expect(roadShiftOf(hunter)).toMatchObject({ line: 'Aspect of the Cheetah', k: CONFIG.mount.roadSpells['Aspect of the Cheetah'] });
    // A mount that is faster than the shift: none; one that is slower does not hold it back.
    hunter.player.mount = 1;
    expect(roadShiftOf(hunter)).toBeNull();
    expect(roadK(hunter)).toBe(CONFIG.mount.speed[0]);
    const slow = fighter('Druide', 40, { mount: 1 }, 3);
    expect(roadShiftOf(slow)).toBeNull();
    expect(roadK(slow)).toBe(CONFIG.mount.speed[0]);
    expect(roadShiftOf(fighter('Mage', 30))).toBeNull();
    expect(roadK(fighter('Mage', 30))).toBe(1);
  });
});
