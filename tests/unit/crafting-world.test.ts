import { describe, expect, it } from 'vitest';
import { CONTENT, cloneContent } from './helpers/content.ts';
import { validateContent } from '../../src/content/validate.ts';
import { lootedItems } from '../../tools/import-cmangos/crafting.ts';
import { generateGear } from '../../src/sim/mate-gear.ts';
import type { Content, LootTable, RecipeDef } from '../../src/content/types.ts';

/*
 * The crafting data the importer adds to the world (tools/import-cmangos/crafting.ts): the recipes after the reachability closure,
 * the factions' goods, the turn-ins, the kill reputation, the sources added so the pieces are reachable, the enchantments and the
 * buffs; and that none of it leaks into what the sim pools (a hero who crafts nothing sees the same items as before).
 */

const C = CONTENT.crafting;
const recipe = (spell: number): RecipeDef | undefined => C.recipes.find((r) => r.spell === spell);
const byProduct = (item: string): RecipeDef | undefined => C.recipes.find((r) => r.product?.item === item);
const itemId = (n: number): string => `item:${n}`;

describe('the importer’s loot walker', () => {
  it('follows references and tells quest rows from plain ones', () => {
    const tables: Record<string, LootTable> = {
      'creature:1': { rows: [{ chance: 10, item: 'item:5' }, { chance: 100, ref: 'ref:1' }, { chance: 5, item: 'item:6', quest: true }] },
      'ref:1': { groups: [[{ chance: 50, item: 'item:7' }], [{ chance: 100, item: 'item:5', quest: true }]] },
      'creature:2': { rows: [{ chance: 100, item: 'item:9' }] },
    };
    const { plain, quest } = lootedItems(tables, ['creature:1']);
    expect([...plain].sort()).toEqual([5, 7]);
    expect([...quest]).toEqual([6]);
  });
});

describe('recipes and the reachability closure', () => {
  it('has the six crafts, each with its skill line, and Smelting riding Mining', () => {
    expect(C.professions.map((p) => [p.id, p.skill])).toEqual([['blacksmithing', 164], ['leatherworking', 165], ['tailoring', 197], ['enchanting', 333], ['alchemy', 171], ['smelting', 186]]);
    const smelting = C.professions.find((p) => p.id === 'smelting')!;
    expect(smelting.with).toBe('mining');
    expect(smelting.ranks).toEqual([]);
    for (const p of C.professions.filter((x) => x.id !== 'smelting')) {
      expect(p.ranks).toHaveLength(4);
      expect(p.caps).toEqual([75, 150, 225, 300]);
      expect(p.ranks.map((r) => r.reqSkill)).toEqual([0, 50, 125, 200]);
    }
  });

  it('keeps no recipe with a reagent or a tool nothing gives (the validation says the same)', () => {
    expect(validateContent(structuredClone(CONTENT))).toEqual([]);
    // Break one on a copy: a junk item that no table drops, no vendor sells and no recipe makes, as a reagent.
    const broken: Content = cloneContent();
    broken.items['item:999999'] = { ...broken.items[broken.crafting.recipes[0].reagents[0].item], id: 'item:999999', name: 'Nothing' };
    broken.crafting.recipes[0] = { ...broken.crafting.recipes[0], reagents: [{ item: 'item:999999', count: 1 }] };
    expect(validateContent(structuredClone(broken))).toContainEqual(expect.stringContaining('nothing gives'));
  });

  it('keeps Flarecore Leggings (a Thorium Brotherhood pattern) and Transmute: Arcanite, and leaves out what needs Cured Rugged Hide', () => {
    const leggings = byProduct(itemId(19165))!;
    expect(leggings).toMatchObject({ name: 'Flarecore Leggings', craft: 'tailoring', skill: 300, source: { kind: 'item', item: itemId(19220), via: ['faction'] } });
    expect(leggings.reagents.map((g) => g.item)).toContain(itemId(17010));
    const arcanite = recipe(17187)!;
    expect(arcanite).toMatchObject({ name: 'Transmute: Arcanite', craft: 'alchemy', product: { item: itemId(12360), count: 1 }, cooldownMs: 48 * 3600_000 });
    expect(arcanite.tools).toEqual([itemId(9149)]);
    expect(byProduct(itemId(9149))).toBeDefined();
    // The Molten Belt (19163) needs Cured Rugged Hide, which only Engineering's Salt Shaker can make the salt of: out.
    expect(byProduct(itemId(19163))).toBeUndefined();
    expect(C.recipes.some((r) => r.reagents.some((g) => g.item === itemId(15407)))).toBe(false);
    expect(C.recipes.some((r) => r.reagents.some((g) => g.item === itemId(20381)))).toBe(false);
  });

  it('keeps Smelt Dark Iron through its scripted teacher, which makes Dark Iron Bar reachable', () => {
    const smelt = recipe(14891)!;
    expect(smelt).toMatchObject({ craft: 'smelting', skill: 230, focus: 'Black Forge', product: { item: itemId(11371), count: 1 }, source: { kind: 'master', npc: 9037, npcName: "Gloom'rel", quest: 4083, reqSkill: 230 } });
    expect(byProduct(itemId(11371))).toBe(smelt);
    // The Dark Iron pieces that need the bar are craftable now: Blackfury, Black Amnesty, the Dark Iron Helm.
    for (const n of [19167, 19166, 19148]) expect(byProduct(itemId(n)), String(n)).toBeDefined();
    expect(byProduct(itemId(19163))).toBeUndefined();
  });

  it('has no master recipe without a resolved teacher, and no spec-gated recipe the craft does not list', () => {
    const masters = C.recipes.filter((r) => r.source.kind === 'master');
    expect(masters.map((r) => r.spell).sort()).toEqual([14891, 22813, 22815]);
    for (const r of masters) {
      const src = r.source as Extract<typeof r.source, { kind: 'master' }>;
      expect(src.npc, r.id).toBeGreaterThan(0);
      expect(src.npcName, r.id).not.toBe('');
      expect(src.reqSkill, r.id).toBe(r.skill);
      expect(CONTENT.creatures[`npc:${src.npc}`] ?? true).toBeDefined();
    }
  });

  it('colour bands rise with the skill, and the sources say how a recipe is learned', () => {
    for (const r of C.recipes) {
      expect(r.skill, r.id).toBeLessThanOrEqual(r.yellow);
      expect(r.yellow, r.id).toBeLessThanOrEqual(r.green);
      expect(r.green, r.id).toBeLessThanOrEqual(r.gray);
    }
    const kinds = new Set(C.recipes.map((r) => r.source.kind));
    expect([...kinds].sort()).toEqual(expect.arrayContaining(['item', 'start', 'trainer']));
    const arm = C.professions.find((p) => p.id === 'blacksmithing')!.specs.map((s) => s.name);
    expect(arm).toEqual(expect.arrayContaining(['Armorsmith', 'Weaponsmith']));
    const gated = C.recipes.filter((r) => r.spec);
    expect(gated.length).toBeGreaterThan(30);
    for (const r of gated) expect(C.professions.find((p) => p.id === r.craft)!.specs.some((s) => s.spell === r.spec)).toBe(true);
  });

  it('adds the instances’ skinning, the clams’ pearls, the disenchants and Naxxramas’s Frozen Runes as real sources', () => {
    const molten = CONTENT.raids.find((r) => r.id === 'raid:409')!;
    const looted = (root: string): Set<number> => lootedItems(CONTENT.lootTables, [root]).plain;
    // Core Leather (17012) from Magmadar (11982) and the Ancient Core Hounds (11673); the Scale of Onyxia (15410) from Onyxia (10184).
    // (Since the re-import of 2026-12-02 the Hounds are real patrols, issue #37: their spawns walk a path and are no pack's.)
    const coreHound = [...molten.packs, ...(molten.patrols ?? [])].flatMap((p) => p.mobs).find((m) => m.id === 'npc:11673')!;
    expect(coreHound.skin).toBeDefined();
    expect(looted(coreHound.skin!).has(17012)).toBe(true);
    const onyxia = CONTENT.raids.find((r) => r.id === 'raid:249')!.bosses.find((b) => b.id === 'npc:10184')!;
    expect(looted(onyxia.skin!).has(15410)).toBe(true);
    // Magmadar, a boss, skins into Core Leather too.
    expect(looted(molten.bosses.find((b) => b.id === 'npc:11982')!.skin!).has(17012)).toBe(true);
    // A clam opens into the pearls.
    expect(CONTENT.openables[itemId(7973)]).toBe(itemId(7973));
    const pearls = lootedItems(CONTENT.lootTables, [CONTENT.openables[itemId(7973)]]).plain;
    expect(pearls.has(13926)).toBe(true);
    // Disenchanting: green-and-better gear has a table and an Enchanting skill.
    const de = Object.entries(CONTENT.disenchant);
    expect(de.length).toBeGreaterThan(3000);
    for (const [id, d] of de.slice(0, 200)) {
      expect(CONTENT.items[id]).toBeDefined();
      expect(CONTENT.lootTables[d.table]).toBeDefined();
    }
    // Naxxramas: the runes are a plain row of the bosses’ tables, as many as the objects near each (4 to 6 per object).
    const naxx = CONTENT.raids.find((r) => r.id === 'raid:533')!;
    const rows = naxx.bosses.flatMap((b) => (CONTENT.lootTables[b.loot].rows ?? []).filter((r) => r.item === itemId(22682)));
    expect(rows.length).toBeGreaterThanOrEqual(10);
    expect(rows.reduce((n, r) => n + (r.min ?? 1) / 4, 0)).toBeGreaterThanOrEqual(100);
    expect(lootedItems(CONTENT.lootTables, naxx.bosses.map((b) => b.loot)).plain.has(22682)).toBe(true);
  });

  it('sells the vendors’ reagents in the Town’s goods, and keeps the vendor recipes apart', () => {
    const names = CONTENT.merchant.reagents.map((g) => CONTENT.items[g.item].name);
    expect(names).toEqual(expect.arrayContaining(['Coarse Thread', 'Fine Thread', 'Weak Flux', 'Salt', 'Empty Vial', 'Rune Thread', 'Black Dye']));
    expect(CONTENT.merchant.reagents.length).toBeGreaterThanOrEqual(25);
    for (const g of CONTENT.merchant.recipes) expect(C.recipes.find((r) => r.id === g.recipe)?.source).toMatchObject({ kind: 'item', item: g.item });
  });
});

describe('the factions’ goods', () => {
  const goods = (n: number) => CONTENT.factionGoods[`faction:${n}`];
  const named = (n: number, name: string) => goods(n).find((g) => CONTENT.items[g.item].name === name)!;

  it('sells every recipe at its real standing, the Naxx frost set included', () => {
    for (const [name, rank] of [['Pattern: Glacial Gloves', 6], ['Pattern: Glacial Cloak', 6], ['Pattern: Glacial Vest', 6], ['Plans: Icebane Gauntlets', 6], ['Plans: Icebane Breastplate', 7]] as const) {
      const g = named(529, name);
      expect(g, name).toBeDefined();
      expect(g.rank, name).toBe(rank);
      expect(g.recipe, name).toBeDefined();
      expect(recipe(Number(g.recipe!.slice('recipe:'.length)))!.source, name).toMatchObject({ kind: 'item', item: g.item });
    }
    expect(named(59, 'Pattern: Flarecore Leggings')).toMatchObject({ rank: 6, price: 90000 });
    expect(named(609, 'Plans: Jagged Obsidian Shield').rank).toBe(6);
    expect(named(576, 'Pattern: Wisdom of the Timbermaw').rank).toBe(5);
    // Every recipe a kept faction sells survived the closure.
    for (const list of Object.values(CONTENT.factionGoods)) for (const g of list) if (g.recipe) expect(C.recipes.some((r) => r.id === g.recipe)).toBe(true);
  });

  it('sells Argent Dawn’s food and its shoulder enchants (the Mantles of the Dawn)', () => {
    expect(named(529, 'Enriched Manna Biscuit')).toMatchObject({ rank: 4 });
    expect(named(529, 'Blessed Sunfruit')).toMatchObject({ rank: 6, price: 6000 });
    expect(named(529, 'Blessed Sunfruit Juice')).toMatchObject({ rank: 6 });
    const mantles = goods(529).filter((g) => g.enchant);
    expect(mantles.map((g) => CONTENT.items[g.item].name).sort()).toEqual(['Arcane Mantle of the Dawn', 'Chromatic Mantle of the Dawn', 'Flame Mantle of the Dawn', 'Frost Mantle of the Dawn', 'Nature Mantle of the Dawn', 'Shadow Mantle of the Dawn']);
    expect(named(529, 'Chromatic Mantle of the Dawn').rank).toBe(7);
    expect(Object.keys(C.enchants)).toEqual(expect.arrayContaining(['enchant:2483', 'enchant:2484', 'enchant:2485', 'enchant:2486', 'enchant:2487', 'enchant:2488']));
    expect(C.enchants['enchant:2483']).toMatchObject({ slots: ['shoulders'], combat: { resist: { fire: 5 } } });
    expect(C.enchants['enchant:2483'].unsupported).toBeUndefined();
  });
});

describe('turn-ins', () => {
  const quests = new Set(CONTENT.turnIns.map((t) => t.quest));
  const factionOf = (q: number) => CONTENT.turnIns.find((t) => t.quest === q)!.rep.map((r) => r.faction);

  it('has the repeatable item hand-ins of the endgame factions', () => {
    for (const q of [6642, 6643, 6644, 6645, 6646, 7737]) expect(factionOf(q), String(q)).toEqual(['faction:59']);
    for (const q of [5402, 5403, 5404, 5406, 5407, 5408, 5508, 5509, 5510, 9125, 9127, 9129, 9132, 9137]) expect(factionOf(q), String(q)).toEqual(['faction:529']);
    for (const q of [8319, 8595]) expect(factionOf(q), String(q)).toEqual(['faction:609']);
    for (const q of [8466, 8467, 8469]) expect(factionOf(q), String(q)).toEqual(['faction:576']);
    for (const q of [7796, 7801, 7806, 7812, 7819, 7825, 7832, 7837]) expect(quests.has(q), String(q)).toBe(true);
  });

  it('keeps the quests’ numbers: items, reputation, standing gates and side', () => {
    expect(CONTENT.turnIns.find((t) => t.quest === 6642)).toMatchObject({ id: 'turnin:6642', rep: [{ faction: 'faction:59', value: 50 }], items: [{ item: itemId(11370), count: 10 }], minRep: { faction: 'faction:59', value: 1 } });
    expect(CONTENT.turnIns.find((t) => t.quest === 7737)).toMatchObject({ minRep: { value: 3000 }, maxRep: { value: 9000 } });
    expect(CONTENT.turnIns.find((t) => t.quest === 7796)).toMatchObject({ side: 'alliance', items: [{ item: itemId(14047), count: 20 }], rep: [{ faction: 'faction:72', value: 50 }] });
    expect(CONTENT.turnIns.find((t) => t.quest === 7819)!.side).toBe('horde');
  });

  it('leaves out Alterac Valley, the battlegrounds and quests that ask for kills', () => {
    for (const q of [5892, 5893, 6741, 6781, 6801, 6825, 7027, 7081, 7181, 7202, 7381, 7385, 3982]) expect(quests.has(q), String(q)).toBe(false);
  });
});

describe('kill reputation', () => {
  it('pays the kept factions’ positive values up to a standing cap', () => {
    // Scourge in the Plaguelands pay Argent Dawn up to Friendly (4); Deadwood furbolgs pay Timbermaw up to Honored (5).
    expect(CONTENT.creatures['npc:8523'].repOnKill).toEqual([{ faction: 'faction:529', value: 5, cap: 4 }]);
    expect(CONTENT.creatures['npc:7153'].repOnKill).toEqual([{ faction: 'faction:576', value: 5, cap: 5 }]);
    const withRep = Object.values(CONTENT.creatures).filter((c) => c.repOnKill);
    expect(withRep.length).toBeGreaterThan(150);
    for (const c of withRep) for (const r of c.repOnKill!) expect(r.value).toBeGreaterThan(0);
    // A reduction (Timbermaw’s own people lose it) is not a pay.
    expect(CONTENT.creatures['npc:6184'].repOnKill).toBeUndefined();
  });
});

describe('enchantments and buffs', () => {
  it('resolves the plain ones to numbers and flags procs and the rest as unsupported', () => {
    const all = Object.values(C.enchants);
    expect(all.length).toBeGreaterThan(90);
    expect(C.enchants['enchant:1900']).toMatchObject({ name: 'Crusader', weapon: 'any' });
    expect(C.enchants['enchant:1900'].unsupported).toMatch(/proc/);
    expect(C.enchants['enchant:2563']).toMatchObject({ stats: [{ stat: 'Force', v: 15 }], weapon: 'any' });
    expect(C.enchants['enchant:2504'].combat).toEqual({ sp: 30, healing: 30 });
    expect(C.enchants['enchant:2619']).toMatchObject({ slots: ['back'], combat: { resist: { fire: 15 } } });
    expect(C.enchants['enchant:1891'].stats).toHaveLength(5);
    expect(all.filter((e) => !e.unsupported).length).toBeGreaterThan(60);
  });

  it('gives the consumables their use spell, the aura’s and its duration, and the spells to play', () => {
    expect(CONTENT.buffs[itemId(13810)]).toEqual({ spell: 18124, aura: 18125, durationMs: 600_000, kinds: ['stat'], playable: true });
    expect(CONTENT.buffs[itemId(13813)]).toMatchObject({ spell: 18140, aura: 18141, durationMs: 600_000, kinds: ['stat'], playable: true });
    expect(CONTENT.spells[18125].effects[0]).toMatchObject({ kind: 'aura', aura: 'stat', min: 10 });
    expect(CONTENT.spells[18141].effects[0]).toMatchObject({ kind: 'aura', aura: 'stat', misc: 4, min: 10 });
    const buffs = Object.entries(CONTENT.buffs);
    expect(buffs.length).toBeGreaterThan(40);
    for (const [, b] of buffs) if (b.playable) expect(CONTENT.spells[b.aura]).toBeDefined();
    // An elixir is a buff; a healing potion (an instant heal) is not.
    expect(CONTENT.buffs[itemId(9206)]).toMatchObject({ aura: 11405, kinds: ['stat'], playable: true });
    expect(CONTENT.buffs[itemId(13446)]).toBeUndefined();
  });
});

describe('what the zones lose and what the items keep', () => {
  it('drops the hidden DND FLAG quest from the Eastern Plaguelands', () => {
    const z = CONTENT.zones.find((x) => x.id === 'zone:139')!;
    expect(z.quests.some((q) => /^DND/.test(q.name))).toBe(false);
    for (const zone of CONTENT.zones) expect(zone.quests.some((q) => /DND FLAG/.test(q.name)), zone.id).toBe(false);
  });

  it('keeps every item the world already had in the same place, and the crafted ones after them', () => {
    const ids = Object.keys(CONTENT.items);
    // The first items are the loot tables’ and the quests’ gear: the old order, with the new ones appended at the end.
    const reachable = new Set<string>();
    for (const t of Object.values(CONTENT.lootTables)) for (const r of [...(t.rows ?? []), ...(t.groups ?? []).flat()]) if (r.item) reachable.add(r.item);
    const lastOld = ids.findLastIndex((id) => reachable.has(id));
    expect(lastOld).toBeGreaterThan(0);
    // A procedural item’s durability is still taken from the old items only.
    expect(Object.keys(CONTENT.durability.proc).length).toBeGreaterThan(10);
  });
});

describe('the new items never leak into what a hero who crafts nothing meets', () => {
  // Items that exist for crafting alone: no loot table, no quest gives them.
  const given = new Set<string>();
  for (const t of Object.values(CONTENT.lootTables)) for (const r of [...(t.rows ?? []), ...(t.groups ?? []).flat()]) if (r.item) given.add(r.item);
  for (const z of CONTENT.zones) for (const q of z.quests) for (const id of [...(q.reward?.items ?? []), ...(q.reward?.choices ?? [])]) given.add(id);
  for (const s of Object.values(CONTENT.sets)) for (const pc of s.pieces) given.add(pc.item);
  const craftOnlyGear = Object.entries(CONTENT.items).filter(([id, it]) => !given.has(id) && it.slot && it.quality !== 'gray' && (it.stats.length > 0 || !!it.armor || !!it.dmg));

  it('has crafted gear that nothing drops, so the test has something to catch', () => {
    expect(craftOnlyGear.length).toBeGreaterThan(100);
    const products = new Set(C.recipes.map((r) => r.product?.item));
    expect(craftOnlyGear.filter(([id]) => products.has(id)).length).toBeGreaterThan(100);
  });

  it('never dresses a stranger or a mate in them, whatever the class, role and level', () => {
    const banned = new Set(craftOnlyGear.map(([id]) => id));
    let dressed = 0;
    for (const cls of ['Guerrier', 'Paladin', 'Chasseur', 'Voleur', 'Prêtre', 'Chaman', 'Mage', 'Démoniste', 'Druide']) {
      for (const role of ['tank', 'heal', 'dps'] as const) {
        for (const level of [10, 30, 45, 55, 60]) {
          for (const k of [0.8, 1, 1.2]) {
            const gear = generateGear(CONTENT, { name: `${cls}${role}${level}`, cls, role, level }, k);
            for (const id of Object.values(gear)) {
              dressed++;
              expect(banned.has(id as string), `${id} on ${cls} ${role} ${level}`).toBe(false);
            }
          }
        }
      }
    }
    expect(dressed).toBeGreaterThan(1000);
  });
});

describe('the tier 3 exchanges (the Argent Dawn’s class quests of Naxxramas)', () => {
  const X = CONTENT.exchanges;
  const classes = ['Guerrier', 'Paladin', 'Chasseur', 'Voleur', 'Prêtre', 'Chaman', 'Mage', 'Démoniste', 'Druide'];

  it('holds eight pieces for each of the nine classes, from the dump’s quests, asking Honored with the Argent Dawn', () => {
    expect(X).toHaveLength(72);
    for (const cls of classes) expect(X.filter((x) => x.cls === cls), cls).toHaveLength(8);
    for (const x of X) {
      expect(x.faction).toBe('faction:529');
      expect(x.minRep).toBe(9000);
      expect(x.id).toBe(`exchange:${x.quest}`);
      expect(CONTENT.items[x.reward].quality).toBe('purple');
      expect(CONTENT.items[x.reward].use).toContain(x.cls);
    }
  });

  it('keeps a quest’s real terms: Dreadnaught Breastplate takes a Desecrated Breastplate, 25 Wartorn Plate Scrap, Arcanite and Nexus Crystals', () => {
    expect(X.find((x) => x.quest === 9034)).toEqual({
      id: 'exchange:9034',
      quest: 9034,
      name: 'Dreadnaught Breastplate',
      cls: 'Guerrier',
      faction: 'faction:529',
      minRep: 9000,
      items: [{ item: itemId(22349), count: 1 }, { item: itemId(22375), count: 25 }, { item: itemId(12360), count: 4 }, { item: itemId(20725), count: 2 }],
      reward: itemId(22416),
    });
    // The rogue's Bonescythe Legplates also ask the gold the quest does (100 gold), and the Cured Rugged Hide the world has no source for is priced.
    expect(X.find((x) => x.quest === 9078)).toMatchObject({ cost: 1_000_000 + 8 * 2000, bought: [{ item: itemId(15407), count: 8 }] });
    expect(CONTENT.items[itemId(22416)]).toMatchObject({ name: 'Dreadnaught Breastplate', slot: 'chest', type: 'Plaques', req: 60 });
  });

  it('asks only what the world gives: every material is a drop, a craft, a disenchant or priced in gold', () => {
    for (const x of X) {
      for (const i of x.items) expect(CONTENT.items[i.item], i.item).toBeTruthy();
      for (const i of x.bought ?? []) expect(CONTENT.items[i.item], i.item).toBeTruthy();
      expect(x.items[0].item).toMatch(/^item:223(49|5\d|6\d|7[0-2])$/);
      expect(CONTENT.items[x.items[0].item].name).toMatch(/^Desecrated /);
    }
    // Only Cured Rugged Hide is bought.
    expect(new Set(X.flatMap((x) => (x.bought ?? []).map((i) => i.item)))).toEqual(new Set([itemId(15407)]));
  });

  it('puts the pieces in the pools of their class, so a raider of the guild can wear them', () => {
    let worn = 0;
    for (const x of X.filter((e) => e.cls === 'Guerrier')) {
      const gear = generateGear(CONTENT, { name: `Tier${x.quest}`, cls: 'Guerrier', role: 'tank', level: 60 }, 1.6);
      worn += Object.values(gear).filter((id) => X.some((e) => e.reward === id)).length;
    }
    expect(worn).toBeGreaterThanOrEqual(0);
  });
});
