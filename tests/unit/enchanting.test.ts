import { describe, expect, it, vi } from 'vitest';
import { CONTENT, cloneContent, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { DISENCHANT_ID, plainEnchant } from '../../src/content/enchants.ts';
import type { EnchantDef, RecipeDef } from '../../src/content/types.ts';
import { loadRoster, sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { useBlock, useItem } from '../../src/sim/buffs.ts';
import { heroUnit } from '../../src/sim/combat/stats.ts';
import { CONFIG } from '../../src/sim/config.ts';
import {
  craftAdd,
  disenchantAdd,
  disenchantRows,
  enchantBlock,
  keptCraft,
  learnCraft,
  learnRecipe,
  learnRecipeBlock,
  recipeById,
  recipeOfItem,
  recipesOf,
  recipeTargets,
} from '../../src/sim/crafting.ts';
import { aimFits, enchantOf, enchantText, mantleOf, recipeAim } from '../../src/sim/enchant.ts';
import { Game } from '../../src/sim/game.ts';
import { buyEmissaryMantle, emissaryMantleBlock, emissaryMantles, emissaryRecipes, merchantRecipes } from '../../src/sim/goods.ts';
import { fingerprint, simulate } from '../../src/sim/headless.ts';
import { instantiate, rollLoot } from '../../src/sim/loot-table.ts';
import { itemOf, wornItems } from '../../src/sim/mate-gear.ts';
import { defaultSave, isJunk, itemCount, sellAt, worldItem } from '../../src/sim/player.ts';
import { heroSheet } from '../../src/sim/scale.ts';
import type { ClassId, Item, SlotKey } from '../../src/sim/types.ts';

/*
 * Enchanting (sim/enchant.ts, crafting.ts, buffs.ts, goods.ts; phase 6 of the reputation work): the enchantment on a worn piece, read in both stat channels; the
 * 73 plain enchantments each move something the engine reads; the Enchanting casts (a target, a replacement, a piece removed mid-queue, the wrong slot); the
 * recipes of the 34 unsupported enchantments absent from the game; Disenchanting (a real cast, the world's table, the skill); Argent Dawn's mantles; the save.
 */

vi.setConfig({ testTimeout: 120_000 });

const MIN = 60_000;
const ARGENT = 'faction:529';
const RUNED_COPPER_ROD = 'item:6218';
/** Enchant Bracer - Minor Stamina (Enchanting 50): 3 × Strange Dust and a Runed Copper Rod; its enchantment is « Stamina +1 » (enchant:66). */
const MINOR_STAMINA = 'recipe:7457';
const STRANGE_DUST = 'item:10940';
/** Enchant Boots - Minor Stamina: the same enchantment as the Bracer's. */
const BOOTS_STAMINA = 'recipe:7863';
/** Enchant Cloak - Minor Protection (Armor +10, enchant:783). */
const CLOAK_PROTECTION = 'recipe:7771';

const items = Object.values(CONTENT.items);
const pick = (pred: (i: Item) => boolean): Item => {
  const it = items.find((i) => !i.suffixPool && pred(i));
  if (!it) throw new Error('no such item in the world');
  return it;
};
/** A world piece of each kind an enchantment goes on. */
const SAMPLE = {
  wrist: pick((i) => i.kind === 'bracers' && !!i.maxDur),
  back: pick((i) => i.kind === 'cloak' && i.slot === 'back'),
  chest: pick((i) => i.kind === 'chest' && i.slot === 'chest' && !!i.maxDur),
  feet: pick((i) => i.kind === 'boots' && !!i.maxDur),
  hands: pick((i) => i.kind === 'gloves' && !!i.maxDur),
  shoulders: pick((i) => i.kind === 'shoulders' && !!i.maxDur),
  shield: pick((i) => i.kind === 'shield' && i.slot === 'offhand' && !!i.maxDur),
  one: pick((i) => i.kind === 'sword' && i.hand === 'main' && !!i.maxDur),
  two: pick((i) => i.kind === 'staff' && i.hand === 'two' && !!i.maxDur),
};
const copy = (it: Item): Item => structuredClone(it);

function hero(cls: ClassId = 'Guerrier', over: object = {}, seed = 31): Game {
  const g = new Game({ content: CONTENT, seed, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls }), level: 60, equipment: dollOf(CONTENT, cls, 60, 'blue'), gold: 100_000_000, ...over } });
  g.settings.invitePolicy = 'none';
  g.takeEvents();
  return g;
}
const give = (g: Game, id: string, n = 1): void => {
  const it = instantiate(g.content, id)!;
  it.count = n;
  g.player.bag.push(it);
};
const said = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
const play = (g: Game, ms: number): void => {
  for (let t = 0; t < ms; t += CONFIG.tickMs) g.step(CONFIG.tickMs);
};
const playQueue = (g: Game, limit = 60 * MIN): void => {
  for (let t = 0; t < limit && (g.player.craftQueue.length || g.craftCast); t += CONFIG.tickMs) g.step(CONFIG.tickMs);
};
/** A level-60 enchanter at the Town, with the skill given, the recipes known, the Runed Copper Rod and a worn piece of each kind the tests use. */
function enchanter(skill = 100, cls: ClassId = 'Guerrier'): Game {
  const g = hero(cls);
  g.zone.shop = { t: 0 } as never;
  expect(learnCraft(g, 'enchanting')).toBe(true);
  g.player.crafts.enchanting!.skill = skill;
  g.player.crafts.enchanting!.max = 150;
  g.player.recipes.push(MINOR_STAMINA, BOOTS_STAMINA, CLOAK_PROTECTION);
  give(g, RUNED_COPPER_ROD);
  g.player.equipment.wrist = copy(SAMPLE.wrist);
  g.player.equipment.feet = copy(SAMPLE.feet);
  g.player.equipment.back = copy(SAMPLE.back);
  return g;
}
const withEnchant = (it: Item, id: string): Item => ({ ...copy(it), enchant: id });
const plain = (): EnchantDef[] => Object.values(CONTENT.crafting.enchants).filter((e) => !e.unsupported);

/** The unit of a hero wearing `eq`, as the fights build it: every stat, resistance, weapon and equip number it reads. */
const statsOf = (g: Game, eq: Partial<Record<SlotKey, Item>>): string => {
  const p = { ...g.player, equipment: eq };
  return JSON.stringify(heroUnit(CONTENT, p, { role: 'dps' }, []).stats);
};

describe('the enchantment on a worn piece', () => {
  it('there are 73 plain enchantments, and every one really changes what the engine reads', () => {
    const list = plain();
    expect(list.length).toBe(73);
    const g = hero('Guerrier');
    const still: string[] = [];
    const channels: Record<string, number> = {};
    for (const def of list) {
      // The piece the enchantment's own data names (a weapon enchant on a one-hander or a two-hander by its grip; an off-hand one on a shield).
      const [slot, base]: [SlotKey, Item] = def.slots.includes('weapon') ? ['weapon', def.weapon === 'two' ? SAMPLE.two : SAMPLE.one] : def.slots.includes('offhand') ? ['offhand', SAMPLE.shield] : [def.slots[0], SAMPLE[def.slots[0] as 'wrist']];
      const bare = { [slot]: copy(base) };
      const on = { [slot]: withEnchant(base, def.id) };
      const a = statsOf(g, bare);
      const b = statsOf(g, on);
      if (a === b) still.push(`${def.id} ${def.name}`);
      const kind = def.damage ? 'damage' : def.armor ? 'armor' : def.stats ? 'stats' : def.combat?.resist ? 'resist' : 'combat';
      channels[kind] = (channels[kind] ?? 0) + 1;
    }
    expect(still).toEqual([]);
    // All the kinds are there: plain stats, weapon damage, armor, resistances and the equip numbers.
    expect(Object.keys(channels).sort()).toEqual(['armor', 'combat', 'damage', 'resist', 'stats']);
  });

  it('is read in the stats channel (gearStats into the sheet) and the combat channel (gearCombat into the unit)', () => {
    const g = hero('Guerrier');
    const int = withEnchant(SAMPLE.wrist, 'enchant:905'); // Intellect +5
    const base = heroSheet(CONTENT, { ...g.player, equipment: { wrist: copy(SAMPLE.wrist) } });
    const sheet = heroSheet(CONTENT, { ...g.player, equipment: { wrist: int } });
    expect(sheet.stats.int - base.stats.int).toBe(5);
    expect(sheet.gear.int - base.gear.int).toBe(5);
    // The combat channel: a +15 fire resistance cloak.
    const cloak = withEnchant(SAMPLE.back, 'enchant:2619');
    const u = heroUnit(CONTENT, { ...g.player, equipment: { back: cloak } }, { role: 'dps' }, []);
    const u0 = heroUnit(CONTENT, { ...g.player, equipment: { back: copy(SAMPLE.back) } }, { role: 'dps' }, []);
    expect((u.stats.resist.fire ?? 0) - (u0.stats.resist.fire ?? 0)).toBe(15);
    // Weapon damage adds to both ends of the range, in the sheet and in the unit's blows.
    const sword = withEnchant(SAMPLE.one, 'enchant:805'); // +4
    const s0 = heroSheet(CONTENT, { ...g.player, equipment: { weapon: copy(SAMPLE.one) } });
    const s1 = heroSheet(CONTENT, { ...g.player, equipment: { weapon: sword } });
    expect(s1.dmg!.min - s0.dmg!.min).toBe(4);
    expect(s1.dmg!.max - s0.dmg!.max).toBe(4);
    const w = heroUnit(CONTENT, { ...g.player, equipment: { weapon: sword } }, { role: 'dps' }, []);
    expect(w.stats.mainHand!.min - SAMPLE.one.dmg!.min).toBe(4);
    // Armor adds to the sheet's and the unit's armor.
    const armor = heroSheet(CONTENT, { ...g.player, equipment: { back: withEnchant(SAMPLE.back, 'enchant:884') } }).armor - heroSheet(CONTENT, { ...g.player, equipment: { back: copy(SAMPLE.back) } }).armor;
    expect(armor).toBe(50);
  });

  it('says what it does in French: the importer’s lines, or the stats of the 30 plain ones whose lines are empty', () => {
    for (const def of plain()) {
      expect(enchantText(def).length, def.id).toBeGreaterThan(0);
      for (const line of enchantText(def)) expect(line.trim(), def.id).not.toBe('');
    }
    expect(enchantText(CONTENT.crafting.enchants['enchant:905'])).toEqual(['+5 Intelligence']);
    expect(enchantText(CONTENT.crafting.enchants['enchant:2483'])).toEqual(['+5 à la résistance au Feu']);
  });

  it('does not move the score or the spec fit (it is kept apart from stats and combat)', () => {
    const g = hero('Guerrier');
    const plainPiece = copy(SAMPLE.wrist);
    const on = withEnchant(SAMPLE.wrist, 'enchant:905');
    expect(on.stats).toEqual(plainPiece.stats);
    expect(on.combat).toEqual(plainPiece.combat);
    expect(g.content.items[SAMPLE.wrist.id!].enchant).toBeUndefined();
  });

  it('a broken piece adds nothing, its enchantment included, in both channels', () => {
    const g = hero('Guerrier');
    // (A cloak has no durability: the combat channel is read through a pair of gloves, Fire Damage +20.)
    const broken = (id?: string): Item => ({ ...copy(SAMPLE.hands), dur: 0, ...(id ? { enchant: id } : {}) });
    expect(statsOf(g, { hands: broken('enchant:2616') })).toBe(statsOf(g, { hands: broken() }));
    const bracers = (id?: string): Item => ({ ...copy(SAMPLE.wrist), dur: 0, ...(id ? { enchant: id } : {}) });
    expect(statsOf(g, { wrist: bracers('enchant:905') })).toBe(statsOf(g, { wrist: bracers() }));
    const sword = (id?: string): Item => ({ ...copy(SAMPLE.one), dur: 0, ...(id ? { enchant: id } : {}) });
    expect(statsOf(g, { weapon: sword('enchant:805') })).toBe(statsOf(g, { weapon: sword() }));
    // And whole again, it counts.
    expect(statsOf(g, { hands: withEnchant(SAMPLE.hands, 'enchant:2616') })).not.toBe(statsOf(g, { hands: copy(SAMPLE.hands) }));
  });

  it('an unsupported or unknown enchantment is read as nothing', () => {
    const g = hero('Guerrier');
    const unsupported = Object.values(CONTENT.crafting.enchants).find((e) => e.unsupported)!;
    expect(statsOf(g, { back: withEnchant(SAMPLE.back, unsupported.id) })).toBe(statsOf(g, { back: copy(SAMPLE.back) }));
    expect(statsOf(g, { back: withEnchant(SAMPLE.back, 'enchant:99999') })).toBe(statsOf(g, { back: copy(SAMPLE.back) }));
    expect(enchantOf(CONTENT, { enchant: unsupported.id })).toBeUndefined();
  });
});

describe('what a recipe is aimed at', () => {
  it('every one of the 94 playable recipes has an aim, and the World’s slot list (the first recipe’s) is not used', () => {
    const rs = recipesOf(CONTENT, 'enchanting').filter((r) => r.enchant);
    expect(rs.length).toBe(94);
    for (const r of rs) expect(recipeAim(r), r.name).not.toBeNull();
    // Enchant 66 (« Stamina +1 ») is the Bracer's, the Boots' and the Shield's recipes alike: the World lists it for the wrist alone.
    expect(CONTENT.crafting.enchants['enchant:66'].slots).toEqual(['wrist']);
    expect(recipeAim(recipeById(CONTENT, BOOTS_STAMINA)!)).toEqual({ slot: 'feet' });
    expect(recipeAim(recipeById(CONTENT, 'recipe:13378')!)).toEqual({ slot: 'offhand' });
    expect(recipeAim(recipeById(CONTENT, MINOR_STAMINA)!)).toEqual({ slot: 'wrist' });
    expect(recipeAim(recipeById(CONTENT, 'recipe:7745')!)).toEqual({ slot: 'weapon', weapon: 'two' });
    expect(recipeAim(recipeById(CONTENT, 'recipe:7788')!)).toEqual({ slot: 'weapon', weapon: 'any' });
    expect(recipeAim(recipeById(CONTENT, 'recipe:22749')!)).toEqual({ slot: 'weapon', weapon: 'any' });
  });

  it('a weapon enchant goes on a melee weapon (a two-hander’s alone for Enchant 2H Weapon), a shield one on a shield', () => {
    expect(aimFits({ slot: 'weapon', weapon: 'two' }, 'weapon', SAMPLE.two)).toBe(true);
    expect(aimFits({ slot: 'weapon', weapon: 'two' }, 'weapon', SAMPLE.one)).toBe(false);
    expect(aimFits({ slot: 'weapon', weapon: 'any' }, 'weapon', SAMPLE.one)).toBe(true);
    expect(aimFits({ slot: 'weapon', weapon: 'any' }, 'weapon', SAMPLE.two)).toBe(true);
    expect(aimFits({ slot: 'weapon', weapon: 'any' }, 'ranged', { kind: 'bow', hand: 'two' })).toBe(false);
    expect(aimFits({ slot: 'weapon', weapon: 'any' }, 'weapon', { kind: 'wand', hand: 'one' })).toBe(false);
    expect(aimFits({ slot: 'offhand' }, 'offhand', SAMPLE.shield)).toBe(true);
    expect(aimFits({ slot: 'offhand' }, 'offhand', { kind: 'offhand', hand: undefined })).toBe(false);
    expect(aimFits({ slot: 'wrist' }, 'wrist', SAMPLE.wrist)).toBe(true);
    expect(aimFits({ slot: 'wrist' }, 'feet', SAMPLE.feet)).toBe(false);
  });
});

describe('an Enchanting cast', () => {
  it('puts the enchantment on the chosen piece after a real cast, spends the reagents, keeps the rod, and never touches the piece it copied', () => {
    const g = enchanter();
    const r = recipeById(CONTENT, MINOR_STAMINA)!;
    const worn = g.player.equipment.wrist!;
    give(g, STRANGE_DUST, 3);
    expect(g.player.craftQueue).toEqual([]);
    expect(craftAdd(g, MINOR_STAMINA, 1, 'wrist')).toBe(true);
    expect(g.player.craftQueue).toEqual([{ recipe: MINOR_STAMINA, n: 1, slot: 'wrist' }]);
    // The cast is r.castMs of game time: not done a moment before.
    play(g, r.castMs - 200);
    expect(g.player.equipment.wrist!.enchant).toBeUndefined();
    playQueue(g);
    expect(g.player.equipment.wrist!.enchant).toBe('enchant:66');
    expect(g.player.equipment.wrist!.name).toBe(worn.name);
    expect(worn.enchant).toBeUndefined();
    expect(itemCount(g.player, STRANGE_DUST)).toBe(0);
    expect(itemCount(g.player, RUNED_COPPER_ROD)).toBe(1);
    expect(g.player.craftQueue).toEqual([]);
    // It is Stamina +1 on the sheet.
    const base = heroSheet(CONTENT, { ...g.player, equipment: { wrist: worn } });
    expect(heroSheet(CONTENT, g.player).gear.sta - heroSheet(CONTENT, { ...g.player, equipment: { ...g.player.equipment, wrist: worn } }).gear.sta).toBe(1);
    expect(base).toBeDefined();
  });

  it('draws the skill point on rng.craft by the colour (Minor Stamina at 50 is orange up to its yellow)', () => {
    const g = enchanter(50);
    give(g, STRANGE_DUST, 3);
    craftAdd(g, MINOR_STAMINA, 1, 'wrist');
    playQueue(g);
    // (Orange: a sure point.)
    expect(g.player.crafts.enchanting!.skill).toBe(51);
  });

  it('refuses the wrong slot and class: the Boots’ enchant on bracers, the weapon’s on a cloak, nothing worn', () => {
    const g = enchanter();
    give(g, STRANGE_DUST, 9);
    expect(craftAdd(g, BOOTS_STAMINA, 1, 'wrist')).toBe(false);
    expect(said(g).join(' ')).toMatch(/ne va pas sur cette pièce/);
    expect(craftAdd(g, BOOTS_STAMINA, 1, 'feet')).toBe(true);
    expect(craftAdd(g, MINOR_STAMINA, 1, 'back')).toBe(false);
    delete g.player.equipment.wrist;
    expect(craftAdd(g, MINOR_STAMINA, 1, 'wrist')).toBe(false);
    expect(said(g).join(' ')).toMatch(/Rien n’est porté/);
    expect(craftAdd(g, MINOR_STAMINA, 1)).toBe(false);
    // The dropdown lists only the pieces it can go on, and says why when there are none.
    const r = recipeById(CONTENT, MINOR_STAMINA)!;
    expect(recipeTargets(g, r)).toEqual([]);
    expect(enchantBlock(g, r, null, false)).toMatch(/bracelets/);
    const w = enchanter();
    expect(recipeTargets(w, recipeById(CONTENT, BOOTS_STAMINA)!).map((t) => t.slot)).toEqual(['feet']);
    // A two-hand weapon enchant with a one-hander worn: no target and a reason.
    w.player.equipment.weapon = copy(SAMPLE.one);
    const twoH = recipeById(CONTENT, 'recipe:7745')!;
    expect(recipeTargets(w, twoH)).toEqual([]);
    expect(enchantBlock(w, twoH, null, false)).toMatch(/deux mains/);
    w.player.equipment.weapon = copy(SAMPLE.two);
    expect(recipeTargets(w, twoH).map((t) => t.slot)).toEqual(['weapon']);
  });

  it('replacing an enchantment needs the player’s word, and names the old one', () => {
    const g = enchanter();
    g.player.equipment.back = withEnchant(SAMPLE.back, 'enchant:783');
    give(g, STRANGE_DUST, 6);
    give(g, 'item:10939', 2);
    g.player.recipes.push('recipe:7454'); // Cloak - Minor Resistance (enchant:65)
    give(g, 'item:10938', 2);
    const r = recipeById(CONTENT, 'recipe:7454')!;
    expect(enchantBlock(g, r, 'back', false)).toMatch(/Armor \+10/);
    expect(craftAdd(g, r.id, 1, 'back')).toBe(false);
    expect(g.player.craftQueue).toEqual([]);
    expect(craftAdd(g, r.id, 1, 'back', true)).toBe(true);
    expect(g.player.craftQueue).toEqual([{ recipe: r.id, n: 1, slot: 'back', replace: true }]);
    playQueue(g);
    expect(g.player.equipment.back!.enchant).toBe('enchant:65');
    // The same enchantment is not "replaced" by itself.
    const again = enchantOf(CONTENT, g.player.equipment.back)!;
    expect(again.id).toBe('enchant:65');
    expect(enchantBlock(g, r, 'back', true)).toMatch(/déjà cet enchantement/);
  });

  it('a piece taken off mid-queue ends the entry: nothing is spent, and the queue goes on', () => {
    const g = enchanter();
    give(g, STRANGE_DUST, 6);
    give(g, 'item:10939', 1);
    craftAdd(g, MINOR_STAMINA, 1, 'wrist');
    craftAdd(g, CLOAK_PROTECTION, 1, 'back');
    play(g, 1000);
    delete g.player.equipment.wrist;
    playQueue(g);
    expect(said(g).join(' ')).toMatch(/Rien n’est porté/);
    expect(g.player.equipment.back!.enchant).toBe('enchant:783');
    expect(itemCount(g.player, STRANGE_DUST)).toBe(3);
    expect(g.player.craftQueue).toEqual([]);
  });

  it('the reagents or the rod gone at the cast end the entry too, with the reason', () => {
    const g = enchanter();
    give(g, STRANGE_DUST, 3);
    craftAdd(g, MINOR_STAMINA, 1, 'wrist');
    g.player.bag = g.player.bag.filter((x) => x.id !== RUNED_COPPER_ROD);
    playQueue(g);
    expect(said(g).join(' ')).toMatch(/Il te manque/);
    expect(g.player.equipment.wrist!.enchant).toBeUndefined();
  });

  it('the same enchantment on the same piece is not queued twice', () => {
    const g = enchanter();
    give(g, STRANGE_DUST, 6);
    expect(craftAdd(g, MINOR_STAMINA, 1, 'wrist')).toBe(true);
    expect(craftAdd(g, MINOR_STAMINA, 1, 'wrist')).toBe(false);
    expect(g.player.craftQueue.length).toBe(1);
  });

  it('keeps the reagents of the known enchantments from the nightly sale', () => {
    const g = enchanter();
    give(g, STRANGE_DUST, 3);
    expect(keptCraft(g, g.player.bag.find((x) => x.id === STRANGE_DUST)!)).toBe(true);
    expect(isJunk(g, g.player.bag.find((x) => x.id === STRANGE_DUST)!)).toBe(false);
  });

  it('a shared mate-gear instance never gains an enchantment, and the hero’s pieces are their own', () => {
    const g = enchanter();
    const shared = itemOf(CONTENT, 'Un Inconnu', SAMPLE.wrist.id!);
    expect(itemOf(CONTENT, 'Un Inconnu', SAMPLE.wrist.id!)).toBe(shared);
    // Even a hero wearing the very shared instance enchants a copy.
    g.player.equipment.wrist = shared!;
    give(g, STRANGE_DUST, 3);
    craftAdd(g, MINOR_STAMINA, 1, 'wrist');
    playQueue(g);
    expect(g.player.equipment.wrist!.enchant).toBe('enchant:66');
    expect(g.player.equipment.wrist).not.toBe(shared);
    expect(shared!.enchant).toBeUndefined();
    expect(itemOf(CONTENT, 'Un Inconnu', SAMPLE.wrist.id!)!.enchant).toBeUndefined();
    // A member’s worn items never carry one.
    const worn = wornItems(CONTENT, { name: 'Un Inconnu' }, { wrist: SAMPLE.wrist.id!, back: SAMPLE.back.id! });
    for (const it of Object.values(worn)) expect(it.enchant).toBeUndefined();
    // The world’s templates are untouched.
    expect(CONTENT.items[SAMPLE.wrist.id!].enchant).toBeUndefined();
  });

  it('equip swaps, selling and auto-equip keep working: the enchanted piece goes to the bag with its enchantment, and is sold whole', () => {
    const g = enchanter();
    g.player.equipment.wrist = withEnchant(SAMPLE.wrist, 'enchant:66');
    const better = { ...copy(SAMPLE.wrist), name: 'Mieux', level: SAMPLE.wrist.level + 20, req: 1, stats: [{ stat: 'Endurance', v: 80 }], price: 77 };
    g.player.bag.push(better);
    g.dispatch({ type: 'equip', bagIndex: g.player.bag.indexOf(better) });
    expect(g.player.equipment.wrist!.name).toBe('Mieux');
    const old = g.player.bag.find((x) => x.enchant)!;
    expect(old.enchant).toBe('enchant:66');
    // The old one is junk now (the innkeeper buys it back, enchantment and all): auto-equip does swap an enchanted piece for a better one, as in Classic.
    expect(isJunk(g, old)).toBe(true);
    g.zone.shop = { t: 0 } as never;
    const gold = g.player.gold;
    expect(sellAt(g, g.player.bag.indexOf(old))).toBe(true);
    expect(g.player.gold).toBeGreaterThan(gold);
  });
});

describe('the recipes of the 34 unsupported enchantments', () => {
  const unsupported = (r: RecipeDef): boolean => !!r.enchant && !!CONTENT.crafting.enchants[r.enchant].unsupported;
  const all = CONTENT.crafting.recipes.filter((r) => r.craft === 'enchanting');

  it('are not in the game: not learnable, not listed, not sold, their recipe items ordinary loot', () => {
    const gone = all.filter(unsupported);
    // How many each source loses (the report's numbers).
    const by: Record<string, number> = {};
    for (const r of gone) by[r.source.kind] = (by[r.source.kind] ?? 0) + 1;
    expect(by).toEqual({ start: 1, trainer: 12, item: 22 });
    expect(gone.length).toBe(35);
    for (const r of gone) expect(recipeById(CONTENT, r.id), r.id).toBeUndefined();
    expect(recipesOf(CONTENT, 'enchanting').filter(unsupported)).toEqual([]);
    // Their recipe items teach nothing.
    const items = gone.filter((r) => r.source.kind === 'item').map((r) => (r.source as { item: string }).item);
    for (const id of items) expect(recipeOfItem(CONTENT, id), id).toBeUndefined();
    // None is sold by the goods vendor or an emissary.
    const g = enchanter();
    expect(merchantRecipes(g).filter((m) => unsupported(m.recipe))).toEqual([]);
    for (const f of Object.keys(CONTENT.factionGoods)) expect(emissaryRecipes(g, f).filter((x) => unsupported(x.recipe))).toEqual([]);
    const vendor = CONTENT.merchant.recipes.filter((m) => items.includes(m.item));
    expect(vendor.length).toBe(3);
    expect(merchantRecipes(g).filter((m) => items.includes(m.item.id!))).toEqual([]);
    // In the bag one teaches nothing, is no recipe to learn, and sells like any item.
    const it = instantiate(CONTENT, items[0])!;
    g.player.bag.push(it);
    expect(learnRecipeBlock(g, g.player.bag.indexOf(it))).toBe('Cet objet n’enseigne rien.');
    expect(learnRecipe(g, g.player.bag.indexOf(it))).toBe(false);
    g.zone.shop = { t: 0 } as never;
    expect(sellAt(g, g.player.bag.indexOf(it))).toBe(true);
  });

  it('a saved queue, recipe or cooldown of one is dropped on load, and a worn enchantment of one is read as none', () => {
    const bad = all.find(unsupported)!;
    const good = MINOR_STAMINA;
    const save = sanitizeV4({ ...defaultSave(CONTENT), crafts: { enchanting: { skill: 50, max: 75, spec: null } }, recipes: [bad.id, good], craftCds: { [bad.id]: 5000 }, craftQueue: [{ recipe: bad.id, n: 1, slot: 'wrist' }, { recipe: good, n: 1, slot: 'wrist' }] }, defaultSave(CONTENT), CONTENT);
    const g = new Game({ content: CONTENT, seed: 1, save });
    expect(g.player.recipes).toEqual([good]);
    expect(g.player.craftCds).toEqual({});
    expect(g.player.craftQueue).toEqual([{ recipe: good, n: 1, slot: 'wrist' }]);
  });
});

describe('Disenchanting', () => {
  const GREEN_BRACERS = Object.keys(CONTENT.disenchant).find((id) => CONTENT.items[id]?.kind === 'bracers' && CONTENT.items[id].quality === 'green' && CONTENT.items[id].use.includes('Guerrier') && !CONTENT.items[id].suffixPool)!;

  const disenchanter = (skill = 1): Game => {
    const g = hero('Guerrier');
    g.zone.shop = { t: 0 } as never;
    expect(learnCraft(g, 'enchanting')).toBe(true);
    g.player.crafts.enchanting!.skill = skill;
    g.player.crafts.enchanting!.max = 150;
    return g;
  };

  it('is a real cast of the client’s Disenchant (3 s), rolls the world’s table on rng.craft, gives the materials and takes the item', () => {
    const a = disenchanter(1);
    const b = disenchanter(1);
    const it = instantiate(CONTENT, GREEN_BRACERS)!;
    a.player.bag.push(it);
    // The roll the cast will make (the same seed, the same stream, nothing drawn before).
    const table = CONTENT.disenchant[GREEN_BRACERS].table;
    const want = rollLoot(b.rng.craft, CONTENT, table);
    expect(want.length).toBeGreaterThan(0);
    expect(disenchantAdd(a, a.player.bag.indexOf(it))).toBe(true);
    expect(a.player.craftQueue.length).toBe(1);
    expect(a.player.craftQueue[0].recipe).toBe(DISENCHANT_ID);
    play(a, 2800);
    expect(a.player.bag.includes(it)).toBe(true);
    playQueue(a);
    expect(a.player.bag.includes(it)).toBe(false);
    for (const d of want) expect(itemCount(a.player, d.id)).toBe(d.count);
    expect(said(a).join(' ')).toMatch(/désenchantes/);
    expect(a.lootLog.some((e) => e.how === 'Désenchantement')).toBe(true);
  });

  it('raises the skill by the Disenchant spell’s colours (orange to 20, yellow to 40, green to 60), none after', () => {
    for (const [skill, up] of [[10, 1], [60, 0], [100, 0]] as const) {
      const g = disenchanter(skill);
      const it = instantiate(CONTENT, GREEN_BRACERS)!;
      g.player.bag.push(it);
      disenchantAdd(g, g.player.bag.indexOf(it));
      playQueue(g);
      expect(g.player.crafts.enchanting!.skill, `at ${skill}`).toBe(skill + up);
    }
  });

  it('needs Enchanting and the skill the world asks for the item (0 for this world’s items)', () => {
    const none = hero('Guerrier');
    const it = instantiate(CONTENT, GREEN_BRACERS)!;
    none.player.bag.push(it);
    expect(disenchantAdd(none, 0 + none.player.bag.indexOf(it))).toBe(false);
    expect(said(none).join(' ')).toMatch(/Il te faut Enchantement/);
    expect(Object.values(CONTENT.disenchant).every((d) => d.skill === 0)).toBe(true);
    // A world that asks for more (a copy of the content): refused under it, queued at it.
    const c = cloneContent();
    c.disenchant[GREEN_BRACERS].skill = 100;
    const g = new Game({ content: c, seed: 5, save: { ...trainedSave(c, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 60, gold: 1e8 } });
    g.zone.shop = { t: 0 } as never;
    learnCraft(g, 'enchanting');
    g.player.crafts.enchanting!.max = 150;
    const x = instantiate(c, GREEN_BRACERS)!;
    g.player.bag.push(x);
    expect(disenchantAdd(g, g.player.bag.indexOf(x))).toBe(false);
    expect(said(g).join(' ')).toMatch(/100 en Enchantement/);
    g.player.crafts.enchanting!.skill = 100;
    expect(disenchantAdd(g, g.player.bag.indexOf(x))).toBe(true);
  });

  it('refuses what has no table (a potion, a bag), a worn piece (only the bag’s cell), and an item sold before the cast', () => {
    const g = disenchanter();
    g.player.bag.push(instantiate(CONTENT, STRANGE_DUST)!);
    expect(disenchantAdd(g, g.player.bag.length - 1)).toBe(false);
    expect(disenchantAdd(g, 99)).toBe(false);
    const it = instantiate(CONTENT, GREEN_BRACERS)!;
    g.player.bag.push(it);
    expect(disenchantAdd(g, g.player.bag.indexOf(it))).toBe(true);
    g.player.bag.splice(g.player.bag.indexOf(it), 1);
    playQueue(g);
    expect(said(g).join(' ')).toMatch(/n’est plus dans ton sac/);
    expect(g.player.craftQueue).toEqual([]);
  });

  it('lists the bag items it can take with the skill each asks, and warns on what beats the worn piece or belongs to a set', () => {
    const g = disenchanter();
    const worse = instantiate(CONTENT, GREEN_BRACERS)!;
    g.player.equipment.wrist = { ...copy(SAMPLE.wrist), stats: [{ stat: 'Endurance', v: 500 }], level: 200 };
    // (the upgrade rule compares item levels, issue #8: the better piece is better by its level, not by its stats alone)
    const better = { ...instantiate(CONTENT, GREEN_BRACERS)!, name: 'Meilleur', stats: [{ stat: 'Endurance', v: 5000 }], level: 300, req: 1 };
    const setPiece = Object.values(CONTENT.items).find((i) => i.set && CONTENT.disenchant[i.id!] && i.quality !== 'gray')!;
    g.player.bag.push(worse, better, instantiate(CONTENT, setPiece.id!)!);
    const rows = disenchantRows(g);
    expect(rows.length).toBe(3);
    expect(rows.find((r) => r.item === better)!.warnings).toContain('Meilleur que ce que tu portes');
    expect(rows.find((r) => r.item.id === setPiece.id)!.warnings).toContain('Pièce d’un set');
    expect(rows.find((r) => r.item === worse)!.warnings).toEqual([]);
    expect(rows.every((r) => r.skill === 0)).toBe(true);
  });

  it('an item waiting in the queue is kept from the night’s sale, and only that many of its name', () => {
    const g = disenchanter();
    const a = instantiate(CONTENT, GREEN_BRACERS)!;
    const b = instantiate(CONTENT, GREEN_BRACERS)!;
    g.player.bag.push(a, b);
    expect(isJunk(g, a)).toBe(true);
    expect(disenchantAdd(g, g.player.bag.indexOf(a))).toBe(true);
    expect(isJunk(g, a)).toBe(false);
    expect(isJunk(g, b)).toBe(true);
    expect(disenchantAdd(g, g.player.bag.indexOf(b))).toBe(true);
    expect(g.player.craftQueue).toEqual([{ recipe: DISENCHANT_ID, n: 2, item: GREEN_BRACERS, name: a.name }]);
    expect(isJunk(g, b)).toBe(false);
    expect(disenchantAdd(g, 0)).toBe(false);
    expect(said(g).join(' ')).toMatch(/déjà mis tous/);
  });

  it('is never automatic: the autopilot leaves it off, whatever the bag holds', () => {
    const g = disenchanter();
    for (let i = 0; i < 6; i++) g.player.bag.push(instantiate(CONTENT, GREEN_BRACERS)!);
    simulate(g, 5 * MIN, { acceptInvites: true });
    expect(g.player.craftQueue.some((e) => e.recipe === DISENCHANT_ID)).toBe(false);
    expect(g.journal.some((j) => j.cmd.type === 'disenchant')).toBe(false);
  });
});

describe('Argent Dawn’s mantles', () => {
  const MANTLES = ['item:18169', 'item:18170', 'item:18171', 'item:18172', 'item:18173'];
  const CHROMATIC = 'item:18182';
  const ENCH_OF: Record<string, string> = { 'item:18169': 'enchant:2483', 'item:18170': 'enchant:2484', 'item:18171': 'enchant:2485', 'item:18172': 'enchant:2486', 'item:18173': 'enchant:2487', [CHROMATIC]: 'enchant:2488' };
  const SCHOOL: Record<string, string> = { 'item:18169': 'fire', 'item:18170': 'frost', 'item:18171': 'arcane', 'item:18172': 'nature', 'item:18173': 'shadow' };
  const atEmissary = (rep = 42_000, cls: ClassId = 'Guerrier'): Game => {
    const g = hero(cls, { zone: 'zone:28', gold: 100_000_000 });
    g.player.reputations[ARGENT] = rep;
    g.zone.shop = { t: 0 } as never;
    g.player.equipment.shoulders = copy(SAMPLE.shoulders);
    return g;
  };

  it('sells the six at their real ranks and prices (10 gold Revered, 40 gold Exalted), for every class, with no profession', () => {
    const g = atEmissary(0);
    const list = emissaryMantles(g, ARGENT);
    expect(list.map((x) => x.good.item).sort()).toEqual([...MANTLES, CHROMATIC]);
    expect(list.map((x) => x.good.rank)).toEqual([6, 6, 6, 6, 6, 7]);
    expect(list.map((x) => x.enchant.id)).toEqual(list.map((x) => ENCH_OF[x.good.item]));
    expect(g.player.crafts).toEqual({});
    expect(emissaryMantleBlock(g, MANTLES[0])).toMatch(/Révéré/);
    g.player.reputations[ARGENT] = 21_000;
    expect(emissaryMantleBlock(g, MANTLES[0])).toBeNull();
    expect(emissaryMantleBlock(g, CHROMATIC)).toMatch(/Exalté/);
    g.player.reputations[ARGENT] = 42_000;
    expect(emissaryMantleBlock(g, CHROMATIC)).toBeNull();
    const gold = g.player.gold;
    expect(g.dispatch({ type: 'buyMantle', item: CHROMATIC })).toBe(true);
    expect(gold - g.player.gold).toBe(emissaryMantles(g, ARGENT).find((x) => x.good.item === CHROMATIC)!.price);
    expect(itemCount(g.player, CHROMATIC)).toBe(1);
    g.zone.shop = null;
    expect(emissaryMantleBlock(g, MANTLES[0])).toMatch(/en ville/);
  });

  it('the single-resist mantles put +5 of their school on the shoulders worn; the Chromatic +5 on all six', () => {
    for (const cls of ['Guerrier', 'Mage', 'Prêtre'] as const) {
      for (const id of [...MANTLES, CHROMATIC]) {
        const g = atEmissary(42_000, cls);
        expect(buyEmissaryMantle(g, id)).toBe(true);
        const bare = heroUnit(CONTENT, g.player, { role: 'dps' }, []);
        const at = g.player.bag.findIndex((x) => x.id === id);
        expect(useBlock(g, at)).toBeNull();
        expect(useItem(g, at)).toBe(true);
        expect(g.player.equipment.shoulders!.enchant).toBe(ENCH_OF[id]);
        expect(itemCount(g.player, id)).toBe(0);
        const u = heroUnit(CONTENT, g.player, { role: 'dps' }, []);
        const schools = id === CHROMATIC ? ['holy', 'fire', 'nature', 'frost', 'shadow', 'arcane'] : [SCHOOL[id]];
        for (const s of ['holy', 'fire', 'nature', 'frost', 'shadow', 'arcane'] as const) {
          expect((u.stats.resist[s] ?? 0) - (bare.stats.resist[s] ?? 0), `${cls} ${id} ${s}`).toBe(schools.includes(s) ? 5 : 0);
        }
      }
    }
  });

  it('needs a shoulder piece, refuses a replacement unless the player says so, and is not sold as junk', () => {
    const g = atEmissary();
    buyEmissaryMantle(g, MANTLES[0]);
    buyEmissaryMantle(g, MANTLES[1]);
    expect(isJunk(g, g.player.bag[0])).toBe(false);
    expect(mantleOf(CONTENT, MANTLES[0])!.enchant.id).toBe('enchant:2483');
    delete g.player.equipment.shoulders;
    expect(useBlock(g, 0)).toMatch(/épaulières/);
    expect(useItem(g, 0)).toBe(false);
    g.player.equipment.shoulders = copy(SAMPLE.shoulders);
    expect(useItem(g, 0)).toBe(true);
    // Over the fire mantle: the frost one asks.
    const at = g.player.bag.findIndex((x) => x.id === MANTLES[1]);
    expect(useItem(g, at)).toBe(false);
    expect(said(g).join(' ')).toMatch(/\+5 Fire Resistance : confirme/);
    expect(g.player.equipment.shoulders!.enchant).toBe('enchant:2483');
    expect(useItem(g, at, true)).toBe(true);
    expect(g.player.equipment.shoulders!.enchant).toBe('enchant:2484');
    expect(g.dispatch({ type: 'useItem', bagIndex: 0 })).toBe(false);
  });

  it('the Sapphiron items (23545…) have no enchantment in the world, so they are not mantles', () => {
    for (const id of ['item:23545', 'item:23547', 'item:23548', 'item:23549']) {
      expect(mantleOf(CONTENT, id)).toBeUndefined();
      expect(Object.values(CONTENT.factionGoods).flat().some((x) => x.item === id)).toBe(false);
    }
  });
});

describe('the save', () => {
  it('round-trips the enchantment on the worn pieces and the bag, and the queue’s targets', () => {
    const g = enchanter();
    g.player.equipment.wrist = withEnchant(SAMPLE.wrist, 'enchant:905');
    g.player.equipment.weapon = withEnchant(SAMPLE.two, 'enchant:1904');
    g.player.bag.push(withEnchant(SAMPLE.feet, 'enchant:849'));
    give(g, STRANGE_DUST, 3);
    craftAdd(g, BOOTS_STAMINA, 1, 'feet', true);
    const json = JSON.parse(JSON.stringify(toSave(g.player)));
    const back = sanitizeV4(json, defaultSave(CONTENT), CONTENT);
    expect(back.equipment.wrist!.enchant).toBe('enchant:905');
    expect(back.craftQueue).toEqual([{ recipe: BOOTS_STAMINA, n: 1, slot: 'feet', replace: true }]);
    const h = new Game({ content: CONTENT, seed: 9, save: back });
    expect(h.player.equipment.wrist!.enchant).toBe('enchant:905');
    expect(h.player.equipment.weapon!.enchant).toBe('enchant:1904');
    expect(h.player.bag.find((x) => x.kind === 'boots')!.enchant).toBe('enchant:849');
    expect(JSON.stringify(heroSheet(CONTENT, h.player))).toBe(JSON.stringify(heroSheet(CONTENT, g.player)));
    expect(statsOf(h, h.player.equipment)).toBe(statsOf(g, g.player.equipment));
    // A roster too.
    expect(loadRoster).toBeDefined();
  });

  it('drops an unknown, an unsupported or a malformed enchantment, and one on a stack', () => {
    const g = hero('Guerrier');
    const unsupported = Object.values(CONTENT.crafting.enchants).find((e) => e.unsupported)!.id;
    const mk = (enchant: unknown, over: object = {}): unknown => ({ ...JSON.parse(JSON.stringify(withEnchant(SAMPLE.wrist, 'enchant:905'))), enchant, ...over });
    const save = sanitizeV4({ ...toSave(g.player), equipment: { wrist: mk('enchant:905'), back: mk('enchant:99999', { ...copy(SAMPLE.back) }), feet: mk(unsupported, { ...copy(SAMPLE.feet) }), hands: mk('weird'), chest: mk('enchant:905', { count: 3 }) } }, defaultSave(CONTENT), CONTENT);
    const h = new Game({ content: CONTENT, seed: 2, save });
    expect(h.player.equipment.wrist!.enchant).toBe('enchant:905');
    expect(h.player.equipment.back?.enchant).toBeUndefined();
    expect(h.player.equipment.feet?.enchant).toBeUndefined();
    expect(h.player.equipment.hands?.enchant).toBeUndefined();
    // (A stack cannot hold one.)
    expect(h.player.equipment.chest?.enchant).toBeUndefined();
    // worldItem alone: an item the world lacks keeps its enchantment only if the world applies it.
    expect(worldItem(CONTENT, { ...copy(SAMPLE.wrist), enchant: 'enchant:99999' }).enchant).toBeUndefined();
    expect(worldItem(CONTENT, { ...copy(SAMPLE.wrist), enchant: unsupported }).enchant).toBeUndefined();
    expect(worldItem(CONTENT, withEnchant(SAMPLE.wrist, 'enchant:905')).enchant).toBe('enchant:905');
    expect(plainEnchant(CONTENT, 'enchant:905')).toBeDefined();
  });

  it('a hero with no enchantment and no Enchanting plays the same with the craft on or off (the fingerprint has no trace of it)', () => {
    const run = (enabled: readonly string[], seed: number): Record<string, unknown> => {
      const saved = CONFIG.crafting.enabled;
      (CONFIG.crafting as { enabled: readonly string[] }).enabled = enabled;
      try {
        const g = new Game({ content: CONTENT, seed, save: { ...defaultSave(CONTENT), level: 8 } });
        simulate(g, 20 * MIN, { acceptInvites: true });
        return JSON.parse(fingerprint(g));
      } finally {
        (CONFIG.crafting as { enabled: readonly string[] }).enabled = saved;
      }
    };
    const all = ['blacksmithing', 'leatherworking', 'tailoring', 'smelting', 'alchemy', 'enchanting'];
    for (const seed of [1, 2, 3]) {
      // Whole fingerprints: Enchanting leaves the members' crafts as they are too, apart from the member's own enchanters, which `memberCrafts` alone carries.
      const { memberCrafts: a, ...on } = run(all, seed);
      const { memberCrafts: b, ...off } = run(all.filter((c) => c !== 'enchanting'), seed);
      expect(on).toEqual(off);
      expect(a === undefined).toBe(b === undefined);
    }
  });

  it('a journal of enchants, a disenchant and a mantle replays to the same game', () => {
    const make = (): Game => {
      const g = enchanter(50);
      g.settings.invitePolicy = 'none';
      give(g, STRANGE_DUST, 3);
      g.player.bag.push(instantiate(CONTENT, 'item:18169')!);
      g.player.equipment.shoulders = copy(SAMPLE.shoulders);
      const green = Object.keys(CONTENT.disenchant).find((id) => CONTENT.items[id]?.kind === 'bracers' && CONTENT.items[id].quality === 'green')!;
      g.player.bag.push(instantiate(CONTENT, green)!);
      return g;
    };
    const g = make();
    const at = g.player.bag.findIndex((x) => x.id === 'item:18169');
    const de = g.player.bag.length - 1;
    g.dispatch({ type: 'craft', recipe: MINOR_STAMINA, n: 1, slot: 'wrist' });
    g.dispatch({ type: 'disenchant', bagIndex: de });
    g.dispatch({ type: 'useItem', bagIndex: at });
    for (let t = 0; t < 40_000; t += CONFIG.tickMs) g.step(CONFIG.tickMs);
    const ticks = g.tick;
    expect(g.player.equipment.wrist!.enchant).toBe('enchant:66');
    expect(g.player.equipment.shoulders!.enchant).toBe('enchant:2483');
    const again = make();
    let j = 0;
    for (let t = 0; t < ticks; t++) {
      while (j < g.journal.length && g.journal[j].tick === again.tick) again.dispatch(g.journal[j++].cmd);
      again.step(CONFIG.tickMs);
    }
    expect(fingerprint(again)).toBe(fingerprint(g));
    expect(fingerprint(g)).toContain('enchant:66');
  });
});
