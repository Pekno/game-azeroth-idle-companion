import { describe, expect, it, vi } from 'vitest';
import { CONTENT, cloneContent, dj, trainedSave, openDoors } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { frameMates, heroAuras } from '../../src/sim/auras.ts';
import { HERO_ID } from '../../src/sim/combat-party.ts';
import { addBuff, buffGroup, HERO_UNIT, buffSuits, buffText, buffUp, drinkAtStart, keptBuff, restoration, stackPlan, useBlock } from '../../src/sim/buffs.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { craftAdd, learnCraft, recipeById } from '../../src/sim/crafting.ts';
import { Game } from '../../src/sim/game.ts';
import { buyEmissaryFood, emissaryFood, emissaryFoodBlock } from '../../src/sim/goods.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { pricedFor } from '../../src/sim/rep.ts';
import { meMate } from '../../src/sim/members.ts';
import { innSale, isJunk, itemCount } from '../../src/sim/player.ts';
import { createRun } from '../../src/sim/run.ts';
import { toSave } from '../../src/save/migrate.ts';
import type { ClassId, GuildMember, Role } from '../../src/sim/types.ts';
import { raidRec } from '../../src/sim/raid.ts';

/*
 * The timed buffs (sim/buffs.ts, phase 5 of the reputation work): the list on the player and its timers, the fights that carry it (the road's, a dungeon's,
 * a raid's: the real stat on the hero's unit, with the time left), CMaNGOS's stacking, the use by hand and at the start of a run, who a consumable suits,
 * Argent Dawn's food, Alchemy's casts and potions, the save and the replay.
 */

vi.setConfig({ testTimeout: 120_000 });

const MIN = 60_000;
/** The items (World.buffs) and the auras they lay. */
const GIANTS = 'item:9206';
const OGRE = 'item:3391';
const MONGOOSE = 'item:13452';
const INTELLECT = 'item:9179';
const SUNFRUIT = 'item:13810';
const JUICE = 'item:13813';
const BISCUIT = 'item:13724';
const WISDOM = 'item:13511';
const SUPREME = 'item:13512';
const CHROMATIC = 'item:13513';
const FIRE_PROT = 'item:13457';
const SWIFTNESS = 'item:2459';
const DREAMLESS = 'item:12190';
const DETECT_UNDEAD = 'item:9154';
const aura = (item: string): number => CONTENT.buffs[item].aura;

function hero(cls: ClassId = 'Guerrier', over: object = {}, seed = 31, level = 60): Game {
  const g = new Game({ content: CONTENT, seed, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls }), level, equipment: dollOf(CONTENT, cls, level, 'blue'), gold: 100_000_000, ...over } });
  g.settings.invitePolicy = 'none';
  g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
  g.takeEvents();
  return g;
}
const give = (g: Game, id: string, n = 1): void => {
  const it = instantiate(g.content, id)!;
  it.count = n;
  g.player.bag.push(it);
};
const said = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
function until(g: Game, done: () => boolean, max = 5 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (mode ${g.mode}, phase ${g.zone.phase})`);
    g.step();
  }
}
const play = (g: Game, ms: number): void => {
  for (let t = 0; t < ms; t += CONFIG.tickMs) g.step(CONFIG.tickMs);
};
/** The hero's unit in the fight on (the road's or the run's). */
const unit = (g: Game) => (g.mode === 'zone' ? g.zone.fight! : g.run!.fight!).combat.units.get('hero')!;

describe('the list and its timers', () => {
  it('ticks down in game time wherever the hero is, and a buff at zero is gone', () => {
    const g = hero();
    g.player.buffs = [{ spell: aura(GIANTS), left: 1000 }, { spell: aura(SUNFRUIT), left: 5 * MIN }];
    play(g, 500);
    expect(g.player.buffs.map((b) => b.left)).toEqual([500, 5 * MIN - 500]);
    play(g, 520);
    expect(g.player.buffs).toEqual([{ spell: aura(SUNFRUIT), left: 5 * MIN - 1020 }]);
  });

  it('a hero with none has no buffs key in the fingerprint; one with a buff has it', () => {
    const g = hero();
    expect(fingerprint(g)).not.toContain('"buffs"');
    g.player.buffs = [{ spell: aura(GIANTS), left: 5 * MIN }];
    expect(fingerprint(g)).toContain('"buffs"');
  });

  it('the same aura refreshes: one entry, the full time again', () => {
    const g = hero();
    addBuff(g, CONTENT.buffs[GIANTS]);
    play(g, 10_000);
    addBuff(g, CONTENT.buffs[GIANTS]);
    expect(g.player.buffs).toEqual([{ spell: aura(GIANTS), left: CONTENT.buffs[GIANTS].durationMs }]);
  });
});

describe('the fights carry them', () => {
  it('the road: +25 Strength on the hero’s unit, with the time left; the aura ends with the buff', () => {
    const plain = hero('Guerrier', {}, 31);
    until(plain, () => plain.zone.phase === 'fight');
    // (The buff has 2 s left when the fight begins: the same seed reaches it at the same moment.)
    const buffed = hero('Guerrier', { buffs: [{ spell: aura(GIANTS), left: plain.time + 2000 }] }, 31);
    until(buffed, () => buffed.zone.phase === 'fight');
    expect(buffed.time).toBe(plain.time);
    expect(unit(buffed).auras.some((x) => x.spell.id === aura(GIANTS))).toBe(true);
    expect(unit(buffed).stats.str - unit(plain).stats.str).toBe(25);
    // The fight started mid-buff: the frame reads what is left (2 s), not the hour.
    expect(heroAuras(buffed).find((x) => x.spell.id === aura(GIANTS))!.left).toBe(2000);
    // The player's timer ends the aura on the unit, whatever the fight's own clock says (it starts after the buff's).
    play(buffed, 2100);
    expect(buffed.player.buffs).toEqual([]);
    if (buffed.zone.fight && buffed.zone.phase === 'fight') {
      expect(unit(buffed).auras.some((x) => x.spell.id === aura(GIANTS))).toBe(false);
      expect(unit(buffed).stats.str).toBe(unit(plain).stats.str);
    }
  });

  it('two effects of one spell (Mongoose: Agility and critical strikes) are both laid; a flask raises the mana pool', () => {
    const g = hero('Voleur', { buffs: [{ spell: aura(MONGOOSE), left: 30 * MIN }] });
    until(g, () => g.zone.phase === 'fight');
    expect(unit(g).auras.filter((x) => x.spell.id === aura(MONGOOSE)).map((x) => x.kind).sort()).toEqual(['crit', 'stat']);
    const m = hero('Mage', { buffs: [{ spell: aura(WISDOM), left: 30 * MIN }] });
    const p = hero('Mage');
    until(m, () => m.zone.phase === 'fight');
    until(p, () => p.zone.phase === 'fight');
    expect(unit(m).stats.manaMax - unit(p).stats.manaMax).toBe(2000);
  });

  it('a dungeon’s hero has the same stat', () => {
    const plain = hero('Guerrier', {}, 5);
    const buffed = hero('Guerrier', { buffs: [{ spell: aura(GIANTS), left: 50 * MIN }] }, 5);
    for (const g of [plain, buffed]) {
      g.run = createRun(g, dj('dungeon:36'), 777, [meMate(g, 'tank')], false);
      g.mode = 'dungeon';
      until(g, () => !!g.run?.fight, 20 * MIN);
    }
    expect(unit(buffed).stats.str - unit(plain).stats.str).toBe(25);
    expect(unit(buffed).auras.some((x) => x.spell.id === aura(GIANTS))).toBe(true);
  });

  it('a raid’s hero too, and the buff frame shows it with its timer in and out of a fight', () => {
    const RAID = 'raid:409';
    const member = (name: string, role: Role): GuildMember => ({
      name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
      gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
    });
    const make = (over: object): Game => {
      const g = hero('Voleur', over, 1);
      g.player.role = 'dps';
      g.refreshHero();
      Object.assign(g.player.guild, { founded: true, tier: 3 });
      for (let i = 0; i < 39; i++) g.player.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps'));
      return g;
    };
    const plain = make({});
    const buffed = make({ buffs: [{ spell: aura(MONGOOSE), left: 50 * MIN }] });
    // Out of a fight, the standing set shows it with the time left (live: it follows the clock).
    const view = heroAuras(buffed).find((a) => a.spell.id === aura(MONGOOSE))!;
    expect(view.left).toBe(50 * MIN);
    play(buffed, 3000);
    // (A fight may have begun meanwhile: its unit's aura then says the same, to a tick.)
    expect(heroAuras(buffed).find((a) => a.spell.id === aura(MONGOOSE))!.left).toBe(50 * MIN - 3000);
    for (const g of [plain, buffed]) {
      openDoors(g);
      expect(g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w1' })).toBe(true);
      until(g, () => !!g.run?.fight, 30 * MIN);
    }
    expect(frameMates(buffed).length).toBeGreaterThan(0);
    expect(unit(buffed).stats.agi - unit(plain).stats.agi).toBeGreaterThanOrEqual(25);
    const live = heroAuras(buffed).find((a) => a.spell.id === aura(MONGOOSE))!;
    expect(live.left).toBeGreaterThan(0);
    expect(live.left).toBeLessThan(50 * MIN);
    expect(live.debuff).toBe(false);
  });
});

describe('the fights’ hero', () => {
  it('is the unit id the fights give the hero', () => {
    expect(HERO_UNIT).toBe(HERO_ID);
  });
});

describe('stacking (CMaNGOS’s)', () => {
  it('the potion family stacks: two elixirs of one stat both stay; a Sunfruit stays beside an elixir', () => {
    const g = hero();
    for (const id of [GIANTS, OGRE, MONGOOSE, SUNFRUIT]) expect(addBuff(g, CONTENT.buffs[id])).toBe(true);
    expect(g.player.buffs.map((b) => b.spell)).toEqual([aura(GIANTS), aura(OGRE), aura(MONGOOSE), aura(SUNFRUIT)]);
  });

  it('a flask holds one at a time, the new one taking the old one off; it stays beside elixirs', () => {
    const g = hero();
    addBuff(g, CONTENT.buffs[GIANTS]);
    addBuff(g, CONTENT.buffs[SUPREME]);
    addBuff(g, CONTENT.buffs[CHROMATIC]);
    expect(g.player.buffs.map((b) => b.spell)).toEqual([aura(GIANTS), aura(CHROMATIC)]);
    expect([buffGroup(aura(SUPREME)), buffGroup(aura(WISDOM)), buffGroup(aura(GIANTS))]).toEqual(['flask', 'flask', null]);
  });

  it('Blessed Sunfruit and its Juice are one « Well Fed »: the Juice takes the Sunfruit off', () => {
    const g = hero();
    addBuff(g, CONTENT.buffs[SUNFRUIT]);
    addBuff(g, CONTENT.buffs[JUICE]);
    expect(g.player.buffs.map((b) => b.spell)).toEqual([aura(JUICE)]);
    expect(buffGroup(aura(SUNFRUIT))).toBe('wellFed');
  });

  it('any other buff keeps one per aura kind and misc value, the strongest (a world where the elixirs are not potions)', () => {
    const content = cloneContent();
    for (const id of [GIANTS, OGRE]) content.spells[content.buffs[id].aura].family = 0;
    const g = new Game({ content, seed: 1, save: { ...trainedSave(content, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 60 } });
    addBuff(g, content.buffs[OGRE]);
    // The stronger one replaces the weaker.
    expect(addBuff(g, content.buffs[GIANTS])).toBe(true);
    expect(g.player.buffs.map((b) => b.spell)).toEqual([aura(GIANTS)]);
    // The weaker is refused while the stronger holds the place.
    expect(stackPlan(g, aura(OGRE)).refused).toBe(true);
    expect(addBuff(g, content.buffs[OGRE])).toBe(false);
    expect(g.player.buffs.map((b) => b.spell)).toEqual([aura(GIANTS)]);
  });
});

describe('using them by hand', () => {
  it('« Utiliser » lays the buff, spends one, and says so; refused in a fight, below the level, and for an effect the game lacks', () => {
    const g = hero();
    give(g, SUNFRUIT, 3);
    give(g, DETECT_UNDEAD);
    const i = g.player.bag.findIndex((x) => x.id === SUNFRUIT);
    expect(useBlock(g, i)).toBeNull();
    expect(g.dispatch({ type: 'useItem', bagIndex: i })).toBe(true);
    expect(itemCount(g.player, SUNFRUIT)).toBe(2);
    expect(buffUp(g.player, aura(SUNFRUIT))).toBe(true);
    expect(g.player.buffs[0].left).toBe(10 * MIN);
    expect(said(g).join(' ')).toMatch(/Tu utilises Blessed Sunfruit : \+10 Force pendant 10 min/);
    // The effect is not in the game (Detect Undead).
    expect(useBlock(g, g.player.bag.findIndex((x) => x.id === DETECT_UNDEAD))).toMatch(/n’existe pas/);
    // A low level.
    const low = hero('Guerrier', {}, 31, 20);
    give(low, GIANTS);
    expect(useBlock(low, low.player.bag.findIndex((x) => x.id === GIANTS))).toMatch(/Dès le niveau 38/);
    // In a fight.
    until(g, () => g.zone.phase === 'fight');
    expect(useBlock(g, g.player.bag.findIndex((x) => x.id === SUNFRUIT))).toMatch(/combat/);
    expect(g.dispatch({ type: 'useItem', bagIndex: 0 })).toBe(false);
  });

  it('Sunfruit’s points come back at the camp’s rest (the dump’s aura: 358 every 5 s over 27 s), the Biscuit’s too; a Biscuit lays no buff', () => {
    const g = hero();
    const r = restoration(g, CONTENT.buffs[SUNFRUIT]);
    expect(r).toEqual({ food: Math.floor((358 * 27_000) / 5000), drink: 0 });
    expect(restoration(g, CONTENT.buffs[JUICE])).toEqual({ food: 0, drink: Math.floor((735 * 30_000) / 5000) });
    // The Biscuit eats and drinks (its two triggered spells: Food, Drink).
    expect(restoration(g, CONTENT.buffs[BISCUIT])).toEqual({ food: 358 * 6, drink: 735 * 6 });
    g.zone.phase = 'rest';
    g.zone.meal = { food: { left: 0, rate: 0 }, drink: { left: 0, rate: 0 } };
    give(g, SUNFRUIT);
    give(g, BISCUIT);
    g.dispatch({ type: 'useItem', bagIndex: g.player.bag.findIndex((x) => x.id === SUNFRUIT) });
    expect(g.zone.meal.food.left).toBeGreaterThan(0);
    const left = g.zone.meal.food.left;
    g.dispatch({ type: 'useItem', bagIndex: g.player.bag.findIndex((x) => x.id === BISCUIT) });
    expect(g.zone.meal.food.left).toBeGreaterThan(left);
    expect(g.player.buffs.map((b) => b.spell)).toEqual([aura(SUNFRUIT)]);
    expect(said(g).join(' ')).toMatch(/Enriched Manna Biscuit : rend 2148 points de vie et 4410 mana/);
    // Away from the rest, only the buff lands: the line says the points wait for the camp.
    const h = hero();
    give(h, SUNFRUIT);
    h.takeEvents();
    h.dispatch({ type: 'useItem', bagIndex: 0 });
    expect(said(h).join(' ')).toMatch(/pause du camp/);
  });

  it('describes a buff in French from the aura’s own numbers', () => {
    expect(buffText(CONTENT, CONTENT.buffs[GIANTS])).toBe('+25 Force pendant 1 h');
    expect(buffText(CONTENT, CONTENT.buffs[MONGOOSE])).toBe('+25 Agilité, +2 % aux critiques pendant 1 h');
    expect(buffText(CONTENT, CONTENT.buffs[WISDOM])).toBe('+2000 points de mana pendant 2 h');
    expect(buffText(CONTENT, CONTENT.buffs[SWIFTNESS])).toBe('effet pendant 15 s');
  });
});

describe('at the start of a dungeon or a raid', () => {
  const start = (g: Game, raid = false): void => {
    drinkAtStart(g, g.hero.role, raid);
  };

  it('a warrior drinks Giants and the Sunfruit, not Greater Intellect; a mage the reverse; each once, and only while the aura is not up', () => {
    const w = hero('Guerrier');
    for (const id of [GIANTS, INTELLECT, SUNFRUIT]) give(w, id, 2);
    start(w);
    expect(w.player.buffs.map((b) => b.spell).sort()).toEqual([aura(GIANTS), aura(SUNFRUIT)].sort());
    expect(itemCount(w.player, GIANTS)).toBe(1);
    expect(itemCount(w.player, INTELLECT)).toBe(2);
    expect(said(w).join(' ')).toMatch(/Tu bois .*Blessed Sunfruit.*Elixir of Giants.* avant le donjon./);
    // A second start with them up spends nothing.
    start(w);
    expect(itemCount(w.player, GIANTS)).toBe(1);
    expect(itemCount(w.player, SUNFRUIT)).toBe(1);
    const m = hero('Mage');
    for (const id of [GIANTS, INTELLECT]) give(m, id, 1);
    start(m);
    expect(m.player.buffs.map((b) => b.spell)).toEqual([aura(INTELLECT)]);
    expect(itemCount(m.player, GIANTS)).toBe(1);
  });

  it('only once per run: createRun drinks, and the buffs stay on for the run’s fights', () => {
    const g = hero('Guerrier');
    give(g, GIANTS, 3);
    g.run = createRun(g, dj('dungeon:36'), 777, [meMate(g, 'tank')], false);
    g.mode = 'dungeon';
    expect(itemCount(g.player, GIANTS)).toBe(2);
    until(g, () => !!g.run?.fight, 20 * MIN);
    expect(itemCount(g.player, GIANTS)).toBe(2);
    expect(unit(g).auras.some((x) => x.spell.id === aura(GIANTS))).toBe(true);
  });

  it('suits the class and the role: a healer priest wants Intellect, a protection warrior not; a raid alone drinks resistances and absorbs; fight tricks never', () => {
    const priest = hero('Prêtre');
    const war = hero('Guerrier');
    expect(buffSuits(priest, CONTENT.buffs[INTELLECT], 'heal', false)).toBe(true);
    expect(buffSuits(priest, CONTENT.buffs[GIANTS], 'heal', false)).toBe(false);
    expect(buffSuits(war, CONTENT.buffs[INTELLECT], 'tank', false)).toBe(false);
    expect(buffSuits(war, CONTENT.buffs[GIANTS], 'tank', false)).toBe(true);
    for (const id of [CHROMATIC, FIRE_PROT]) {
      expect(buffSuits(war, CONTENT.buffs[id], 'tank', false), id).toBe(false);
      expect(buffSuits(war, CONTENT.buffs[id], 'tank', true), id).toBe(true);
    }
    for (const id of [SWIFTNESS, DREAMLESS, DETECT_UNDEAD, BISCUIT]) expect(buffSuits(war, CONTENT.buffs[id], 'tank', true), id).toBe(false);
    // The raid start drinks the flask; the dungeon start does not.
    const d = hero('Guerrier');
    give(d, CHROMATIC);
    start(d, false);
    expect(d.player.buffs).toEqual([]);
    start(d, true);
    expect(d.player.buffs.map((b) => b.spell)).toEqual([aura(CHROMATIC)]);
    expect(said(d).join(' ')).toMatch(/avant le raid/);
  });

  it('one flask and one Well Fed: the strongest first, the rest stay in the bag', () => {
    const g = hero('Mage');
    give(g, WISDOM);
    give(g, SUPREME);
    give(g, SUNFRUIT);
    give(g, JUICE);
    start(g, true);
    const up = g.player.buffs.map((b) => buffGroup(b.spell));
    expect(up.filter((x) => x === 'flask').length).toBe(1);
    expect(up.filter((x) => x === 'wellFed').length).toBe(1);
    expect(g.player.bag.length).toBe(2);
  });

  it('with the setting off nothing is drunk, and the elixirs go in the nightly sale again; on, they are kept', () => {
    const g = hero('Guerrier');
    give(g, GIANTS, 2);
    const it = g.player.bag[0];
    expect(keptBuff(g, it)).toBe(true);
    expect(isJunk(g, it)).toBe(false);
    g.dispatch({ type: 'setAutoBuffs', on: false });
    expect(g.player.autoBuffs).toBe(false);
    start(g);
    expect(g.player.buffs).toEqual([]);
    expect(itemCount(g.player, GIANTS)).toBe(2);
    expect(isJunk(g, it)).toBe(true);
    const before = g.player.gold;
    innSale(g);
    expect(itemCount(g.player, GIANTS)).toBe(0);
    expect(g.player.gold).toBeGreaterThan(before);
  });

  it('keeps at most a few stacks of them, and what the class cannot use is sold as before', () => {
    const g = hero('Mage');
    give(g, GIANTS);
    expect(isJunk(g, g.player.bag[0])).toBe(true);
    const w = hero('Guerrier');
    for (const id of [GIANTS, OGRE, MONGOOSE, INTELLECT, SUNFRUIT, JUICE, WISDOM, SUPREME]) give(w, id);
    const kept = w.player.bag.filter((it) => keptBuff(w, it));
    expect(kept.length).toBeLessThanOrEqual(CONFIG.buffs.keepStacks);
    expect(kept.length).toBeGreaterThan(0);
  });
});

describe('Argent Dawn’s food at the emissary', () => {
  const ARGENT = 'faction:529';
  const atEmissary = (rank: number): Game => {
    const g = hero('Guerrier', { zone: 'zone:28', gold: 10_000_000 });
    g.player.reputations[ARGENT] = rank;
    g.zone.shop = { t: 0 } as never;
    return g;
  };

  it('sells the three foods at their real ranks and prices, a lot of five each', () => {
    const g = atEmissary(CONFIG.reputation.ranks[4].min);
    const list = emissaryFood(g, ARGENT);
    expect(list.map((x) => [x.item.name, x.good.rank, x.lot, x.price])).toEqual([
      ['Enriched Manna Biscuit', 4, 5, 6000],
      ['Blessed Sunfruit', 6, 5, 6000],
      ['Blessed Sunfruit Juice', 6, 5, 6000],
    ].map(([n, r, l, p]) => [n, r, l, pricedFor(g, p as number)]));
  });

  it('is bought by the lot once the rank is there, at the Town, and kept', () => {
    const g = atEmissary(0);
    expect(emissaryFoodBlock(g, SUNFRUIT)).toMatch(/Révéré/);
    g.player.reputations[ARGENT] = CONFIG.reputation.ranks[3].min;
    const gold = g.player.gold;
    expect(emissaryFoodBlock(g, SUNFRUIT)).toBeNull();
    expect(buyEmissaryFood(g, SUNFRUIT, 1)).toBe(true);
    expect(itemCount(g.player, SUNFRUIT)).toBe(5);
    expect(gold - g.player.gold).toBe(emissaryFood(g, ARGENT).find((x) => x.good.item === SUNFRUIT)!.price);
    expect(g.dispatch({ type: 'buyFood', item: SUNFRUIT, n: 2 })).toBe(true);
    expect(itemCount(g.player, SUNFRUIT)).toBe(15);
    // Away from the Town, nothing.
    g.zone.shop = null;
    expect(emissaryFoodBlock(g, SUNFRUIT)).toMatch(/en ville/);
    // The Biscuit is Friendly's.
    const f = atEmissary(CONFIG.reputation.ranks[1].min);
    expect(emissaryFoodBlock(f, BISCUIT)).toBeNull();
    expect(emissaryFoodBlock(f, SUNFRUIT)).toMatch(/Révéré/);
  });
});

describe('Alchemy', () => {
  const alchemist = (): Game => {
    const g = hero('Mage', { gold: 100_000_000 });
    g.zone.shop = { t: 0 } as never;
    expect(learnCraft(g, 'alchemy')).toBe(true);
    return g;
  };
  const playQueue = (g: Game, limit = 60 * MIN): void => {
    for (let t = 0; t < limit && (g.player.craftQueue.length || g.craftCast); t += CONFIG.tickMs) g.step(CONFIG.tickMs);
  };

  it('is taught, casts a start recipe on game time, and its product is an elixir the hero can use', () => {
    const g = alchemist();
    const r = recipeById(CONTENT, 'recipe:2329')!;
    expect(r.name).toBe("Elixir of Lion's Strength");
    for (const x of r.reagents) give(g, x.item, x.count * 2);
    expect(craftAdd(g, r.id, 2)).toBe(true);
    playQueue(g);
    expect(itemCount(g.player, r.product!.item)).toBe(2);
    expect(CONTENT.buffs[r.product!.item]).toBeDefined();
  });

  it('keeps its reagents from the nightly sale; the vials come from the goods vendor', () => {
    const g = alchemist();
    const r = recipeById(CONTENT, 'recipe:2329')!;
    for (const x of r.reagents) give(g, x.item, 3);
    innSale(g);
    for (const x of r.reagents) expect(itemCount(g.player, x.item)).toBeGreaterThan(0);
    const vendor = new Set(CONTENT.merchant.reagents.map((x) => x.item));
    expect([...vendor].some((id) => CONTENT.items[id].name === 'Empty Vial')).toBe(true);
  });

  it('a healing potion cast joins the potion pocket (the engine drinks it in a fight), as a looted one does', () => {
    const g = alchemist();
    const r = recipeById(CONTENT, 'recipe:2330')!;
    expect(r.name).toBe('Minor Healing Potion');
    for (const x of r.reagents) give(g, x.item, 2);
    g.player.supplies.potion = 0;
    g.player.supplyLevel.potion = 0;
    craftAdd(g, r.id, 1);
    playQueue(g);
    expect(g.player.supplies.potion).toBe(1);
    expect(itemCount(g.player, r.product!.item)).toBe(0);
  });

  it('Transmute: Arcanite is the dump’s 48 h on game time, and the sixteen bars of Blackfury need fifteen of them', () => {
    const arcanite = recipeById(CONTENT, 'recipe:17187')!;
    expect(arcanite.cooldownMs).toBe(48 * 60 * MIN);
    const cd = arcanite.cooldownMs!;
    const blackfury = recipeById(CONTENT, 'recipe:23639')!;
    expect(blackfury.reagents.find((x) => x.item === arcanite.product!.item)!.count).toBe(16);
    const hours = ((16 - 1) * cd) / (60 * MIN);
    expect(hours).toBe(720);
  });
});

describe('save and replay', () => {
  it('a hero with buffs is the same after a save and load (the list, the rule, the timers)', () => {
    const g = hero('Guerrier', { buffs: [{ spell: aura(GIANTS), left: 40 * MIN }, { spell: aura(SUNFRUIT), left: 9 * MIN }], autoBuffs: false });
    play(g, 5000);
    const again = new Game({ content: CONTENT, seed: 31, save: toSave(g.player) });
    expect(again.player.buffs).toEqual([{ spell: aura(GIANTS), left: 40 * MIN - 5000 }, { spell: aura(SUNFRUIT), left: 9 * MIN - 5000 }]);
    expect(again.player.autoBuffs).toBe(false);
  });

  it('a session with a use, a setting and fights under the buff replays to the same fingerprint', () => {
    const giants = instantiate(CONTENT, GIANTS)!;
    giants.count = 2;
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 60, equipment: dollOf(CONTENT, 'Guerrier', 60, 'blue'), bag: [giants] };
    const live = new Game({ content: CONTENT, seed: 31, save });
    live.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    live.dispatch({ type: 'useItem', bagIndex: 0 });
    simulate(live, 3 * MIN);
    live.dispatch({ type: 'setAutoBuffs', on: false });
    simulate(live, 3 * MIN);
    expect(live.player.buffs.length).toBe(1);
    expect(fingerprint(live)).toContain('"buffs"');
    const again = replay({ seed: 31, content: CONTENT, save }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
    expect(again.player.buffs).toEqual(live.player.buffs);
  });
});
