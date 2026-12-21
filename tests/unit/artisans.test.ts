import { describe, expect, it } from 'vitest';
import { CONTENT, cloneContent, trainedSave } from './helpers/content.ts';
import { atLokhtos } from './helpers/quartermaster.ts';
import { veteranSave } from './helpers/gear.ts';
import { giveRecipe, giveRecipeBlock, learnersOf, orderWant, memberKnows, artisanTick, cancelOrder, deliverOrders, craftSkillOf, initCrafts, orderBlock, orderStatus, paceWord, personCrafts, personSpec, placeOrder } from '../../src/sim/artisans.ts';
import { kickMember, quitGuild } from '../../src/sim/guild.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { itemCount } from '../../src/sim/player.ts';
import { buyEmissaryRecipe, emissaryRecipeBlock, emissaryRecipes } from '../../src/sim/goods.ts';
import { isJunk } from '../../src/sim/player.ts';
import { toSave, sanitizeV4 } from '../../src/save/migrate.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { enchantBlock, recipeById, recipeOfItem } from '../../src/sim/crafting.ts';
import type { Content } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { bagRoom } from '../../src/sim/road.ts';
import { Game } from '../../src/sim/game.ts';
import { townErrands } from '../../src/sim/zone.ts';
import { levelCap, levelSkill, mateProfessions } from '../../src/sim/professions.ts';
import { playerName } from '../../src/sim/names.ts';
import { fnv1a, Rng } from '../../src/sim/rng.ts';
import type { MemberSave, SlotKey } from '../../src/sim/types.ts';

/* Guild crafters (issue #2), step 2: a person's crafts from their name, the saved skill and its rise. */

const VETERAN = veteranSave(CONTENT);
const NAMES = Array.from({ length: 2000 }, (_, i) => playerName(CONTENT, i, i % 2 ? 'horde' : 'alliance'));
const withCraft = NAMES.filter((n) => personCrafts(n).length > 0);
const withoutCraft = NAMES.filter((n) => personCrafts(n).length === 0 && mateProfessions(n).length === 0);

const save = (name: string, level: number, over: Partial<MemberSave> = {}): MemberSave => ({
  name, cls: 'warrior', role: 'tank', level, loyalty: 60, gs: 150, xp: 0, traits: [], dkp: 0, pace: 1, ...over,
});

/** A founded guild of these members, everyone online, nobody toggling. */
function guildOf(members: MemberSave[], seed = 1): Game {
  const g = new Game({ content: CONTENT, seed, save: { ...VETERAN, companion: null, guild: { ...VETERAN.guild, founded: true, tier: 3, places: 4, members } } });
  g.settings.invitePolicy = 'none';
  for (const m of g.members) Object.assign(m, { online: true, nextToggle: 1e12 });
  return g;
}

/** Plays `total` ms in calls of `chunk` ms (one call plays 500 ticks at most). */
const run = (g: Game, total: number, chunk: number): void => {
  for (let t = 0; t < total; t += chunk) g.advance(chunk);
};

describe('a person’s crafts', () => {
  it('leave the gathering draw as it was, and nobody has more than two professions in all', () => {
    for (const n of NAMES) {
      // The gathering draw, as `mateProfessions` itself computes it from its own hash.
      const r = new Rng(fnv1a(`prof:${n}`));
      const x = r.next();
      expect(mateProfessions(n).length).toBe(x < 0.4 ? 0 : x < 0.8 ? 1 : 2);
      expect(mateProfessions(n).length + personCrafts(n).length).toBeLessThanOrEqual(CONFIG.professions.max);
      expect(new Set(personCrafts(n)).size).toBe(personCrafts(n).length);
    }
  });

  it('give about half of people (≈ 52 %: 0.4 × 0.65 with no gatherer, 0.4 × 0.65 with one, none with two) at least one craft, never Smelting, and come from the name alone', () => {
    const share = withCraft.length / NAMES.length;
    expect(share).toBeGreaterThan(0.48);
    expect(share).toBeLessThan(0.56);
    for (const n of NAMES.slice(0, 200)) {
      expect(personCrafts(n)).toEqual(personCrafts(n));
      expect(personCrafts(n)).not.toContain('smelting' as never);
    }
  });
});

describe('a member’s skill', () => {
  it('starts at what the level gives, under the rank cap: 60 at level 12, 300 at level 60', () => {
    const n = withCraft[0];
    const craft = personCrafts(n)[0];
    const a: { name: string; level: number; crafts?: Partial<Record<typeof craft, number>> } = { name: n, level: 12 };
    initCrafts(a);
    expect(a.crafts?.[craft]).toBe(60);
    const b: typeof a = { name: n, level: 60 };
    initCrafts(b);
    expect(b.crafts?.[craft]).toBe(300);
    expect(craftSkillOf({ name: n, level: 12 }, craft)).toBe(60);
    expect(craftSkillOf({ name: withoutCraft[0], level: 60 }, craft)).toBe(0);
  });

  it('drops a saved craft that is not theirs and keeps one that is', () => {
    const n = withCraft[0];
    const mine = personCrafts(n)[0];
    const other = (['alchemy', 'tailoring', 'enchanting', 'blacksmithing', 'leatherworking'] as const).find((c) => !personCrafts(n).includes(c))!;
    const m = { name: n, level: 30, crafts: { [mine]: 111, [other]: 99 } };
    initCrafts(m);
    expect(m.crafts).toEqual({ [mine]: 111 });
  });

  it('rises by 4 an hour online at pace 1 and 2.4 at pace 0.6, nothing offline, nothing past the level’s cap', () => {
    const n = withCraft[0];
    const craft = personCrafts(n)[0];
    const g = guildOf([save(n, 30, { pace: 1, crafts: { [craft]: 100 } }), save(withCraft[1], 30, { pace: 0.6 }), save(withCraft[2], 30, { pace: 1 })]);
    const [a, b, off] = g.members;
    initCrafts(b);
    initCrafts(off);
    b.crafts = Object.fromEntries(Object.keys(b.crafts!).map((k) => [k, 100]));
    off.crafts = Object.fromEntries(Object.keys(off.crafts!).map((k) => [k, 100]));
    off.online = false;
    artisanTick(g, 60);
    expect(a.crafts![craft]).toBe(104);
    for (const v of Object.values(b.crafts!)) expect(v).toBe(102.4);
    for (const v of Object.values(off.crafts!)) expect(v).toBe(100);
    // At the cap their level allows (level 30: rank 3 → 225) nothing more.
    a.crafts![craft] = levelCap(30);
    artisanTick(g, 600);
    expect(a.crafts![craft]).toBe(levelCap(30));
  });

  it('rises the same in one call of 2 h and in 20 ms steps', () => {
    const names = withCraft.slice(0, 6);
    const roster = names.map((n) => save(n, 20, { pace: 1.1 }));
    const a = guildOf(roster, 5);
    const b = guildOf(roster, 5);
    for (const m of [...a.members, ...b.members]) m.crafts = Object.fromEntries(Object.keys(m.crafts ?? {}).map((k) => [k, 50]));
    run(a, 2 * 3_600_000, 10_000);
    run(b, 2 * 3_600_000, 20);
    expect(a.members.map((m) => m.crafts)).toEqual(b.members.map((m) => m.crafts));
    expect(a.members.some((m) => Object.values(m.crafts ?? {}).some((v) => v > 50))).toBe(true);
  });

  it('draws nothing on the guild stream: a roster with crafts and one without end on the same state', () => {
    const mk = (names: string[]) => guildOf(names.map((n) => save(n, 20, { pace: 1 })), 9);
    const a = mk(withCraft.slice(0, 4));
    const b = mk(withoutCraft.slice(0, 4));
    for (const g of [a, b]) for (const m of g.members) Object.assign(m, { nextToggle: 1e12 });
    run(a, 2 * 3_600_000, 10_000);
    run(b, 2 * 3_600_000, 10_000);
    expect(a.rng.guild.state).toBe(b.rng.guild.state);
    expect(a.members.some((m) => Object.values(m.crafts ?? {}).some((v) => v > levelSkill(20)))).toBe(true);
  });
});

describe('the pace word and the specialization', () => {
  it('reads the pace from its cuts, and nothing without one', () => {
    expect(paceWord({ pace: 1.3 })).toBe('vite');
    expect(paceWord({ pace: 1 })).toBe('normalement');
    expect(paceWord({ pace: 0.7 })).toBe('lentement');
    expect(paceWord({})).toBeNull();
  });

  it('is held only once the skill and the level are met, and is a spec of the craft', () => {
    const smith = NAMES.find((n) => personCrafts(n).includes('blacksmithing'))!;
    expect(personSpec(CONTENT, { name: smith, level: 20 }, 'blacksmithing')).toBeNull();
    const spec = personSpec(CONTENT, { name: smith, level: 60 }, 'blacksmithing');
    expect(spec).not.toBeNull();
    expect(CONTENT.crafting.professions.find((c) => c.id === 'blacksmithing')!.specs.map((s) => s.spell)).toContain(spec);
    expect(personSpec(CONTENT, { name: smith, level: 60 }, 'smelting')).toBeNull();
  });
});


/* Step 4: orders, from the hero's reagents to a member's cast. */

const ALCHEMISTS = NAMES.filter((n) => personCrafts(n).includes('alchemy'));
const POTION = 'recipe:2330'; // Minor Healing Potion: a start recipe, 3 s, three cheap reagents
const IRON_TO_GOLD = 'recipe:11479'; // a recipe item, 24 h of cooldown

/** `n` of an item in the hero's bags. */
function give(g: Game, id: string, n: number): void {
  const it = instantiate(g.content, id)!;
  if (n > 1) it.count = n;
  g.player.bag.push(it);
}
const stock = (g: Game, id: string, n: number): void => {
  for (const x of g.player.bag.filter((b) => b.id === id)) g.player.bag.splice(g.player.bag.indexOf(x), 1);
  give(g, id, n);
};
const potionReagents = (g: Game): void => {
  for (const x of recipeById(g.content, POTION)!.reagents) stock(g, x.item, x.count * 5);
};
const alchGuild = (n = 3, level = 60, seed = 3, content: Content = CONTENT): Game => {
  const g = new Game({ content, seed, save: { ...VETERAN, companion: null, guild: { ...VETERAN.guild, founded: true, tier: 3, places: 4, members: ALCHEMISTS.slice(0, n).map((a) => save(a, level)) } } });
  g.settings.invitePolicy = 'none';
  for (const m of g.members) Object.assign(m, { online: true, nextToggle: 1e12 });
  return g;
};
const bagTotals = (g: Game): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const b of g.player.bag) out[b.id!] = (out[b.id!] ?? 0) + (b.count ?? 1);
  return out;
};

describe('orders', () => {
  it('take the reagents and nothing else, and end in a ready order after the recipe’s cast time', () => {
    const g = alchGuild();
    potionReagents(g);
    const before = bagTotals(g);
    const gold = g.player.gold;
    const r = recipeById(g.content, POTION)!;
    expect(placeOrder(g, g.members[0].name, POTION)).toBe(true);
    const after = bagTotals(g);
    for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const used = r.reagents.find((x) => x.item === id)?.count ?? 0;
      expect((before[id] ?? 0) - (after[id] ?? 0)).toBe(used);
    }
    expect(g.player.gold).toBe(gold);
    const o = g.player.craftOrders[0];
    expect(o).toMatchObject({ member: g.members[0].name, recipe: POTION, state: 'cast', t: 0, seq: 1 });
    expect(g.player.orderSeq).toBe(1);
    run(g, r.castMs - 1000, 20);
    expect(o.state).toBe('cast');
    run(g, 1500, 20);
    expect(o.state).toBe('ready');
    expect(orderStatus(g, o).state).toBe('Prête');
    // Room in the bags: no « sac plein » note, whatever the phase.
    expect(orderStatus(g, o).note).toBe('');
  });

  it('do not advance while the member is offline, and resume when they are back', () => {
    const g = alchGuild();
    potionReagents(g);
    const m = g.members[0];
    placeOrder(g, m.name, POTION);
    m.online = false;
    run(g, 20_000, 500);
    const o = g.player.craftOrders[0];
    expect(o.state).toBe('cast');
    expect(o.t).toBe(0);
    expect(orderStatus(g, o).note).toContain('hors ligne');
    m.online = true;
    run(g, 4000, 500);
    expect(o.state).toBe('ready');
  });

  it('refuse a second order on a member who has one, a recipe they don’t know, and missing reagents', () => {
    const g = alchGuild();
    potionReagents(g);
    const [a, b] = g.members;
    expect(placeOrder(g, a.name, POTION)).toBe(true);
    expect(orderBlock(g, a.name, POTION)).toBe(`${a.name} a déjà une commande en cours.`);
    expect(placeOrder(g, a.name, POTION)).toBe(false);
    expect(orderBlock(g, b.name, IRON_TO_GOLD)).toBe(`${b.name} ne connaît pas cette recette.`);
    expect(orderBlock(g, 'Personne', POTION)).not.toBeNull();
    const ids = recipeById(g.content, POTION)!.reagents.map((x) => x.item);
    g.player.bag = g.player.bag.filter((x) => !ids.includes(x.id!));
    expect(orderBlock(g, b.name, POTION)).toMatch(/^Il te manque : /);
  });

  it('give each member one cooldown cast; a second order waits on the cooldown', () => {
    const g = alchGuild(2);
    const gold = recipeById(g.content, IRON_TO_GOLD)!;
    for (const m of g.members) (m.recipes ??= []).push(IRON_TO_GOLD);
    stock(g, gold.reagents[0].item, 4);
    const [a, b] = g.members;
    expect(placeOrder(g, a.name, IRON_TO_GOLD)).toBe(true);
    expect(placeOrder(g, b.name, IRON_TO_GOLD)).toBe(true);
    run(g, gold.castMs + 2000, 500);
    expect(g.player.craftOrders.map((o) => o.state)).toEqual(['ready', 'ready']);
    for (const m of g.members) expect(m.craftCds![IRON_TO_GOLD]).toBeGreaterThan(gold.cooldownMs! - 60_000);
    // Delivered (step 5's job): the rows are done, and a second order waits.
    for (const o of g.player.craftOrders) o.state = 'done';
    expect(placeOrder(g, a.name, IRON_TO_GOLD)).toBe(true);
    const second = g.player.craftOrders[2];
    run(g, gold.castMs + 5000, 500);
    expect(second.state).toBe('cast');
    expect(second.t).toBe(0);
    expect(orderStatus(g, second).note).toMatch(/^recharge : encore /);
    delete a.craftCds;
    run(g, gold.castMs + 1000, 500);
    expect(second.state).toBe('ready');
  });

  it('leave rng.craft and rng.guild where a game that never orders leaves them, ranged product included', () => {
    const content = cloneContent();
    recipeById(content, POTION)!.product!.max = recipeById(content, POTION)!.product!.count + 3;
    const a = alchGuild(3, 60, 11, content);
    const b = alchGuild(3, 60, 11, content);
    potionReagents(a);
    potionReagents(b);
    placeOrder(a, a.members[0].name, POTION);
    run(a, 8000, 20);
    run(b, 8000, 20);
    expect(a.player.craftOrders[0].state).toBe('ready');
    expect(a.player.craftOrders[0].n).toBeGreaterThanOrEqual(1);
    expect(a.rng.craft.state).toBe(b.rng.craft.state);
    expect(a.rng.guild.state).toBe(b.rng.guild.state);
  });

  it('turn to back with the reagents intact when the member is kicked, leaves, or is rejected', () => {
    for (const how of ['kick', 'quit'] as const) {
      const g = alchGuild();
      potionReagents(g);
      const m = g.members[0];
      placeOrder(g, m.name, POTION);
      const held = bagTotals(g);
      if (how === 'kick') kickMember(g, m.name);
      else quitGuild(g, m);
      const o = g.player.craftOrders[0];
      expect(o).toMatchObject({ state: 'back', why: 'gone' });
      expect(o.reagents).toEqual(recipeById(g.content, POTION)!.reagents.map((x) => ({ item: x.item, count: x.count })));
      expect(bagTotals(g)).toEqual(held);
      expect(JSON.stringify(g.takeEvents())).toContain('est annulée');
    }
  });

  it('are cancelled with the exact stacks back, a delivered row removed and a made one refused', () => {
    const g = alchGuild();
    potionReagents(g);
    const before = bagTotals(g);
    placeOrder(g, g.members[0].name, POTION);
    const seq = g.player.craftOrders[0].seq;
    expect(cancelOrder(g, seq)).toBe(true);
    expect(g.player.craftOrders).toEqual([]);
    expect(bagTotals(g)).toEqual(before);
    for (const x of recipeById(g.content, POTION)!.reagents) expect(itemCount(g.player, x.item)).toBe(before[x.item]);
    placeOrder(g, g.members[0].name, POTION);
    run(g, 5000, 500);
    const o = g.player.craftOrders[0];
    expect(o.state).toBe('ready');
    expect(cancelOrder(g, o.seq)).toBe(false);
    o.state = 'done';
    expect(cancelOrder(g, o.seq)).toBe(true);
    expect(g.player.craftOrders).toEqual([]);
  });
});

/* Step 5: delivery at the Town. */

/** The hero's night at the Town: the errands run (the inn's sale, then the deliveries). */
const night = (g: Game): void => {
  g.zone.phase = 'inn';
  g.zone.shopDone = false;
  townErrands(g);
};
const countOfItem = (g: Game, id: string): number => g.player.bag.filter((b) => b.id === id).reduce((s, b) => s + (b.count ?? 1), 0);

describe('delivery', () => {
  it('gives a ready order’s product at the night, in the bags and not sold, and lists it as delivered', () => {
    const g = alchGuild();
    potionReagents(g);
    const m = g.members[0];
    placeOrder(g, m.name, POTION);
    run(g, 5000, 500);
    const o = g.player.craftOrders[0];
    expect(o.state).toBe('ready');
    const prod = recipeById(g.content, POTION)!.product!;
    const had = countOfItem(g, prod.item);
    night(g);
    expect(o.state).toBe('done');
    expect(countOfItem(g, prod.item)).toBe(had + (o.n ?? prod.count));
    expect(g.lootLog[0].how).toBe('Commande');
    expect(orderStatus(g, o).state).toBe('Livrée');
  });

  it('stays ready with full bags and is delivered once there is room', () => {
    const g = alchGuild();
    potionReagents(g);
    placeOrder(g, g.members[0].name, POTION);
    run(g, 5000, 500);
    const o = g.player.craftOrders[0];
    const prod = recipeById(g.content, POTION)!.product!;
    const held = [...g.player.bag];
    const junk = instantiate(g.content, 'item:2589')!; // Linen Cloth
    while (g.player.bag.length < bagRoom(g)) g.player.bag.push({ ...junk, id: `fill:${g.player.bag.length}` });
    const filler = g.player.bag.length;
    deliverOrders(g); // (not the night: the innkeeper would buy the filler first)
    expect(o.state).toBe('ready');
    expect(countOfItem(g, prod.item)).toBe(held.filter((b) => b.id === prod.item).reduce((s, b) => s + (b.count ?? 1), 0));
    g.player.bag.length = 0;
    g.player.bag.push(...held);
    deliverOrders(g);
    expect(filler).toBeGreaterThan(0);
    expect(o.state).toBe('done');
  });

  it('hands a made order over at once during a Town stay, but not with full bags (and says so as text)', () => {
    const g = alchGuild();
    potionReagents(g);
    placeOrder(g, g.members[0].name, POTION);
    g.zone.phase = 'inn';
    const o = g.player.craftOrders[0];
    run(g, 5000, 500);
    expect(o.state).toBe('done');
    expect(orderStatus(g, o).note).toBe('');
    // Full bags: it stays ready and the note says the bag is full.
    potionReagents(g);
    placeOrder(g, g.members[1].name, POTION);
    const o2 = g.player.craftOrders[1];
    const junk = instantiate(g.content, 'item:2589')!;
    const fill = (): void => {
      while (g.player.bag.length < bagRoom(g)) g.player.bag.push({ ...junk, id: `fill:${g.player.bag.length}` });
    };
    const reagentIds = new Set(recipeById(g.content, POTION)!.reagents.map((x) => x.item));
    expect(orderStatus(g, o2).note).toBe('');
    g.zone.phase = 'inn';
    fill();
    const kept = g.player.bag.length;
    run(g, 5000, 500);
    expect(o2.state).toBe('ready');
    expect(g.player.bag.length).toBe(kept);
    expect(reagentIds.size).toBeGreaterThan(0);
    expect(orderStatus(g, o2).note).toBe('ton sac est plein');
  });

  it('puts an enchantment on the worn piece, or gives the reagents back when the piece is gone', () => {
    const ENCHANTERS = NAMES.filter((n) => personCrafts(n).includes('enchanting'));
    const mk = () => {
      const g = new Game({ content: CONTENT, seed: 3, save: { ...VETERAN, companion: null, guild: { ...VETERAN.guild, founded: true, tier: 3, places: 4, members: ENCHANTERS.slice(0, 2).map((a) => save(a, 60)) } } });
      g.settings.invitePolicy = 'none';
      for (const m of g.members) Object.assign(m, { online: true, nextToggle: 1e12 });
      return g;
    };
    const g = mk();
    let pick: { r: ReturnType<typeof recipeById>; slot: SlotKey } | null = null;
    for (const r of g.content.crafting.recipes) {
      if (r.craft !== 'enchanting' || !r.enchant || !g.members.some((m) => memberKnows(g, m, r))) continue;
      const slot = (Object.keys(g.player.equipment) as SlotKey[]).find((k) => g.player.equipment[k] && !enchantBlock(g, r, k, true) && !enchantBlock(g, r, k, false));
      if (slot) { pick = { r, slot }; break; }
    }
    expect(pick).not.toBeNull();
    const { r: rr, slot } = pick!;
    const r = rr!;
    for (const x of r.reagents) stock(g, x.item, x.count);
    const m = g.members.find((x) => memberKnows(g, x, r))!;
    expect(placeOrder(g, m.name, r.id, slot)).toBe(true);
    run(g, (r.castMs ?? 0) + 2000, 500);
    const o = g.player.craftOrders[0];
    expect(o.state).toBe('ready');
    night(g);
    expect(o.state).toBe('done');
    expect(g.player.equipment[slot]!.enchant).toBeTruthy();
    // The same order, the piece taken off meanwhile: the reagents come back.
    const h = mk();
    for (const x of r.reagents) stock(h, x.item, x.count);
    placeOrder(h, m.name, r.id, slot);
    run(h, (r.castMs ?? 0) + 2000, 500);
    h.player.equipment[slot] = null as never;
    const before = bagTotals(h);
    night(h);
    expect(h.player.craftOrders).toEqual([]);
    for (const x of r.reagents) expect(bagTotals(h)[x.item]).toBe((before[x.item] ?? 0) + x.count);
  });
});

/* Step 6: recipes handed to a member, followed recipes, the emissary. */

/** An alchemy recipe item that teaches a plain recipe (no specialization) at a skill above a level-12 member's 60, a level the member of level 60 meets. */
function planItem(): { id: string; r: NonNullable<ReturnType<typeof recipeById>> } {
  for (const id of Object.keys(CONTENT.items)) {
    const r = recipeOfItem(CONTENT, id);
    if (r && r.craft === 'alchemy' && !r.spec && r.skill > 60 && r.skill <= 250 && (r.product || r.enchant) && (CONTENT.items[id].req ?? 0) <= 55 && r.source.kind !== 'start') return { id, r };
  }
  throw new Error('no plan');
}

describe('recipes handed to a member', () => {
  it('refuse a member under the skill, accept one above, consume one item, and keep the recipe through a save', () => {
    const { id, r } = planItem();
    const g = alchGuild(2, 60);
    const [a, b] = g.members;
    b.level = 12;
    b.crafts = { alchemy: 60 };
    // `a` may already know it through a trainer row: hand it to whoever does not.
    const who = [a, b].find((m) => !memberKnows(g, m, r))!;
    give(g, id, 2);
    const at = g.player.bag.length - 1;
    expect(giveRecipeBlock(g, at, b.name)).toMatch(/n’a pas|n’a pas le niveau/);
    expect(giveRecipeBlock(g, at, 'Nobody')).toMatch(/pas dans ta guilde/);
    expect(who).toBe(a);
    expect(giveRecipeBlock(g, at, who.name)).toBeNull();
    expect(learnersOf(g, r, id).map((m) => m.name)).toContain(who.name);
    expect(giveRecipe(g, at, who.name)).toBe(true);
    expect(g.player.bag[at].count).toBe(1);
    expect(who.recipes).toEqual([r.id]);
    expect(memberKnows(g, who, r)).toBe(true);
    expect(giveRecipeBlock(g, at, who.name)).toMatch(/connaît déjà/);
    const s = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), defaultSave(CONTENT), CONTENT);
    expect(s.guild.members.find((m) => m.name === who.name)!.recipes).toEqual([r.id]);
  });

  it('are refused for a member of another craft, and an item that teaches nothing', () => {
    const { id } = planItem();
    const g = alchGuild(1, 60);
    const other = NAMES.find((n) => personCrafts(n).length > 0 && !personCrafts(n).includes('alchemy'))!;
    const h = guildOf([save(other, 60)]);
    give(h, id, 1);
    expect(giveRecipeBlock(h, h.player.bag.length - 1, other)).toMatch(/n’a pas Alchimie/);
    give(g, 'item:2589', 1);
    expect(giveRecipeBlock(g, g.player.bag.length - 1, g.members[0].name)).toMatch(/n’enseigne rien/);
  });
});

describe('followed recipes and what the night keeps', () => {
  it('keep a followed recipe’s reagents from the junk and leave an unfollowed one’s', () => {
    const g = alchGuild(2, 60);
    const r = recipeById(g.content, POTION)!;
    const x = r.reagents.find((q) => g.content.items[q.item])!;
    const stack = (): ReturnType<typeof instantiate> => instantiate(g.content, x.item)!;
    g.player.bag.push(stack()!);
    const junk = g.player.bag[g.player.bag.length - 1];
    expect(isJunk(g, junk)).toBe(true);
    expect(orderWant(g, POTION, true)).toBe(true);
    expect(g.player.orderWants).toEqual([POTION]);
    expect(isJunk(g, junk)).toBe(false);
    expect(orderWant(g, POTION, false)).toBe(true);
    expect(isJunk(g, junk)).toBe(true);
  });

  it('follow at most five recipes, only ones a member knows', () => {
    const g = alchGuild(1, 60);
    const known = g.content.crafting.recipes.filter((r) => r.craft === 'alchemy' && (r.product || r.enchant) && memberKnows(g, g.members[0], r)).slice(0, 6);
    expect(known.length).toBe(6);
    for (const r of known.slice(0, 5)) expect(orderWant(g, r.id, true)).toBe(true);
    expect(orderWant(g, known[5].id, true)).toBe(false);
    expect(g.player.orderWants.length).toBe(5);
    expect(orderWant(g, 'recipe:0', true)).toBe(false);
  });

  it('keep a recipe item only while a member can learn it', () => {
    const { id, r } = planItem();
    const g = alchGuild(1, 60);
    const m = g.members[0];
    const had = (): boolean => learnersOf(g, r, id).length > 0;
    give(g, id, 1);
    const it = g.player.bag[g.player.bag.length - 1];
    if (had()) expect(isJunk(g, it)).toBe(false);
    m.recipes = [r.id];
    expect(had()).toBe(false);
  });
});

describe('the emissary and a guild crafter', () => {
  const THORIUM = 'faction:59';
  const mk = (members: ReturnType<typeof save>[]): Game => {
    const base = trainedSave(CONTENT, { name: 'Testeur', race: 'nain', gender: 'm', cls: 'Guerrier' });
    const g = new Game({ content: CONTENT, seed: 5, save: { ...base, level: 60, zone: 'zone:51', gold: 100_000_000, reputations: { [THORIUM]: 42_000 }, guild: { ...base.guild, founded: true, tier: 3, places: 4, members } } as never });
    atLokhtos(g, CONTENT);
    for (const m of g.members) Object.assign(m, { online: true, nextToggle: 1e12 });
    return g;
  };

  it('sells a plan of a craft the hero lacks only when a member can learn it', () => {
    const none = mk([]);
    const plan = emissaryRecipes(none, THORIUM).find((x) => x.recipe.craft === 'alchemy' && !x.recipe.spec)!;
    expect(emissaryRecipeBlock(none, plan.good.item)).toMatch(/Il te faut Alchimie/);
    const g = mk(ALCHEMISTS.slice(0, 2).map((a) => save(a, 60)));
    const can = learnersOf(g, plan.recipe, plan.good.item).length > 0;
    if (!can) throw new Error('the picked plan has no learner among the first two alchemists');
    expect(emissaryRecipeBlock(g, plan.good.item)).toBeNull();
    expect(buyEmissaryRecipe(g, plan.good.item)).toBe(true);
    // One copy carried at a time.
    expect(emissaryRecipeBlock(g, plan.good.item)).toMatch(/portes déjà/);
  });
});
