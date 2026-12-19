import type { Content, SupplyTier } from '../content/types.ts';
import { barsKey } from './bar.ts';
import { bagCells } from './bags.ts';
import { CONFIG } from './config.ts';
import { stat } from './stats.ts';
import type { Game } from './game.ts';
import { restK } from './racial-world.ts';
import { pricedFor, priceK } from './rep.ts';
import { creatureUnitOf, fightCost, fightMana, hunterPetRotation, petUnit, ttk, type PotionOptions, type Unit } from './combat/index.ts';
import { petLevelOf } from './hunter-pet.ts';
import { petOf } from './pet.ts';
import { heroShown } from './mate-gear.ts';
import { activePosture } from './posture.ts';
import { foeId, HERO_ID, heroUnitOf } from './combat-party.ts';
import { classPools, hasDurability, hasMana, heroSheet, itemRepairCost, tierHeal, tierPrice, tierSeconds } from './scale.ts';
import { typicalFoe } from './zone.ts';
import { carriedConjure, conjures, tapsMana } from './uses.ts';
import { clamp, commaSegs, money, msg, type Seg } from './text.ts';
import { itemCount, removeItems } from './player.ts';
import { POTION_KINDS, SUPPLY_KINDS, type Item, type Mate, type MealKind, type PotionKind, type SupplyKind } from './types.ts';

/*
 * What the hero takes on the road: how far an outing goes, the food, drink, healing and mana potions in the bag (one tier
 * of each, carried), what a meal's tier restores and how fast, and what the innkeeper (the food and the drink) and the
 * Town's merchant (the potions, the tiers he sells) sell each night (the restock's pick: the best tier the level allows by
 * default). A potion is never eaten at a meal (it is drunk by the fight engine: the healing one when the hero is nearly
 * dying, the mana one when they would run dry: sim/combat/fight.ts), so the meal's maths below are on MealKind. Meals, the
 * shop window and the hearthstone live in zone.ts.
 */

const O = CONFIG.zone.outing;
const S = CONFIG.supplies;

/** An outing length the game accepts (min..max, by step): the save and the setting both go through it. */
export const outingLength = (n: number): number => clamp(Math.round(n / O.step) * O.step, O.min, O.max);

/** A supply count: whole, 0..max. */
export const supplyCount = (n: number): number => clamp(Math.round(n), 0, S.max);

/* ---------- how far from the inn ---------- */

const F = CONFIG.zone.far;

/** The monsters' blows `at` steps from the inn: +far.damage per step done (past far.damageFrom). */
export const farDamageAt = (at: number): number => 1 + F.damage * Math.max(0, at - F.damageFrom);

/**
 * Monsters to an ordinary fight: a tank in front (a partner of role tank, or a tank-style hero) pulls CONFIG.combat.pull.tank,
 * two (`tankWithHealer`) when a healer (a partner of role heal, or a heal-style hero) is in the group.
 */
export function zonePull(g: Game): number {
  const tank = g.hero.style === 'tank' || g.group.some((m) => !m.me && m.role === 'tank');
  if (!tank) return 1;
  const heal = g.hero.style === 'heal' || g.group.some((m) => !m.me && m.role === 'heal');
  return heal ? CONFIG.combat.pull.tankWithHealer : CONFIG.combat.pull.tank;
}

/** A computation that changes nothing (heroKeyPinned): the hero's key is built once inside it, not once per estimate asked. */
let pinned: { g: Game; key: string | null } | null = null;

/**
 * Runs `fn`, which must not change the game (a question such as zone.ts autoTravel's « which zone suits me »), with the
 * hero's key built at most once: it asks foeCost for every monster of every quest put off, on every tick of a walk (issue #170).
 */
export function heroKeyPinned<T>(g: Game, fn: () => T): T {
  if (pinned?.g === g) return fn();
  const outer = pinned;
  pinned = { g, key: null };
  try {
    return fn();
  } finally {
    pinned = outer;
  }
}

/** What the hero's gear, level, spells, bar and posture are, as a key: the estimates below are kept until it changes. */
function heroKey(g: Game): string {
  if (pinned?.g === g) return (pinned.key ??= heroKeyOf(g));
  return heroKeyOf(g);
}

export function heroKeyOf(g: Game): string {
  const p = g.player;
  // (Not the wear: a fight's worn points would price every monster again; a broken piece shows at the next gear change.)
  let gear = '';
  for (const k in p.equipment) {
    const it = p.equipment[k as keyof typeof p.equipment];
    gear += `${gear ? ',' : ''}${k}:${it?.id ?? it?.name}:${it && it.dur !== undefined && it.dur <= 0 ? 'x' : ''}`;
  }
  const pet = petOf(g);
  return [p.level, p.role, p.spells.length, barsKey(p), activePosture(g) ?? '', gear, JSON.stringify(p.totems), pet ? `${pet.creature ?? pet.beast ?? ''}:${petLevelOf(g, pet)}` : ''].join(';');
}

/**
 * The hero with their own pet (a hunter's beast, a warlock's demon): the monster goes for a tank pet, the hunter shoots behind it,
 * and the estimate (combat/estimate.ts fightCost) gives the pet the blows it holds.
 */
function heroParty(g: Game, hero: Unit): Unit[] {
  const party: Unit[] = [hero];
  const pet = petOf(g);
  const creature = pet ? pet.creature ?? pet.beast : null;
  if (pet && creature) {
    const level = pet.beast ? petLevelOf(g, pet) : hero.level;
    const u = petUnit(g.content, hero, creature, level, undefined, hunterPetRotation(g.content, creature, level));
    u.role = pet.role;
    party.push(u);
  }
  return party;
}

const foeCosts = new WeakMap<Game, { key: string; map: Map<string, number> }>();

/** What a fight against `n` monsters of `level` costs the hero alone (with their own pet), in a share of their life (the engine's estimate, the racials in). */
export function foeCost(g: Game, mobId: string, level: number, n = 1): number {
  const key = heroKey(g);
  let c = foeCosts.get(g);
  if (!c || c.key !== key) foeCosts.set(g, (c = { key, map: new Map() }));
  const k = `${mobId}|${level}|${n}`;
  let v = c.map.get(k);
  if (v === undefined) {
    const hero = heroUnitOf(g);
    const foes: Unit[] = Array.from({ length: n }, (_, i) => creatureUnitOf(g.content, mobId, level, { id: foeId(i) }));
    c.map.set(k, (v = fightCost(heroParty(g, hero), foes, hero.id)));
  }
  return v;
}

const foeTimes = new WeakMap<Game, { key: string; map: Map<string, number> }>();

/** How long, in seconds, the hero alone (with their own pet) takes to kill one monster of `level`, the engine's estimate (what the route's best camp is priced with). */
export function foeSeconds(g: Game, mobId: string, level: number): number {
  const key = heroKey(g);
  let c = foeTimes.get(g);
  if (!c || c.key !== key) foeTimes.set(g, (c = { key, map: new Map() }));
  const k = `${mobId}|${level}`;
  let v = c.map.get(k);
  if (v === undefined) {
    const hero = heroUnitOf(g);
    c.map.set(k, (v = ttk(heroParty(g, hero), [creatureUnitOf(g.content, mobId, level, { id: foeId(0) })])));
  }
  return v;
}

/** Monsters to an ordinary fight of the hero alone: a tank-style hero pulls one (CONFIG.combat.pull.tank). */
export const soloPull = (g: Game): number => (g.hero.style === 'tank' ? CONFIG.combat.pull.tank : 1);

/** What the hero's gear, level, spells and zone make a solo fight cost, kept until one of them changes (the HUD asks every frame). */
const costs = new WeakMap<Game, { key: string; cost: number; mana: number }>();

/** The hero's solo fight as the engine's estimate prices it: the share of their life it costs at the road's first step. */
function soloCost(g: Game): { cost: number; mana: number } {
  const p = g.player;
  let gear = '';
  for (const k in p.equipment) {
    const it = p.equipment[k as keyof typeof p.equipment];
    gear += `${gear ? ',' : ''}${k}:${it?.id ?? it?.name}:${it && it.dur !== undefined && it.dur <= 0 ? 'x' : ''}`;
  }
  const pet = petOf(g);
  const creature = pet ? `${pet.creature ?? pet.beast ?? ''}:${petLevelOf(g, pet)}` : null;
  const key = [p.zone, p.level, p.role, p.spells.length, barsKey(p), activePosture(g) ?? '', soloPull(g), gear, creature ?? '', JSON.stringify(p.totems)].join(';');
  const hit = costs.get(g);
  if (hit && hit.key === key) return hit;
  const hero = heroUnitOf(g);
  const party = heroParty(g, hero);
  const { mob, level } = typicalFoe(g);
  const foes: Unit[] = Array.from({ length: soloPull(g) }, (_, i) => creatureUnitOf(g.content, mob.id, level, { id: foeId(i), name: mob.name }));
  const out = { key, cost: fightCost(party, foes, hero.id), mana: fightMana(party, foes, hero.id) };
  costs.set(g, out);
  return out;
}

/**
 * What an ordinary fight against monsters of the hero's level costs them alone (one, or a tank's pull), `at` steps
 * from the inn, in percent of their life, on average: the engine's estimate (combat/estimate.ts fightCost: the foes'
 * damage per second on the hero over the time their rotation takes to kill them, over their life) × the distance's damage
 * (farDamageAt). The hero's gear, level, spells, bar and racials are all in it, and their own pet (a hunter's beast, a warlock's demon: a hunter behind a tank beast shoots, alone he fights in melee); a partner is not.
 */
export const fightDamage = (g: Game, at: number): number => 100 * soloCost(g).cost * farDamageAt(at);

/**
 * The life and the mana (percent) under which the hero sits down before the next fight: what an ordinary fight costs them
 * (fightDamage at `at` steps from the inn, and the mana the rotation burns) times CONFIG.zone.rest.margin, never under the
 * meal's floors (rest.hpBelow, rest.manaBelow) and never over what a meal brings them back to (rest.eatBelow): nobody pulls
 * with less than the next fight costs.
 */
export function restFloor(g: Game, at: number): { hp: number; mana: number } {
  const R = CONFIG.zone.rest;
  const c = soloCost(g);
  return {
    hp: clamp(100 * c.cost * farDamageAt(at) * R.margin, R.hpBelow, R.eatBelow),
    mana: clamp(100 * c.mana * R.margin, R.manaBelow, R.eatBelow),
  };
}

/**
 * How far the hero's gear holds (« Ton équipement tient ≈ 14 étapes »): the most steps of an outing whose every
 * ordinary fight costs at most far.safe.share (two thirds) of the meal's threshold (rest.hpBelow) on average, so that
 * a bad one from where the hero sits down to eat still leaves them standing (a self-healer's counted at far.safe.selfHeal).
 * Past it, the deaths come: on the waves, the packs and the elites first. 0 when even the first fight costs more,
 * outing.max at most.
 */
export function safeSteps(g: Game): number {
  const margin = F.safe.share * CONFIG.zone.rest.eatBelow;
  const first = fightDamage(g, 0) * (g.hero.style === 'heal' ? F.safe.selfHeal : 1);
  if (first > margin) return 0;
  // The last fight of N steps is at step N − 1 (steps done before it).
  const last = F.damage > 0 ? Math.floor((margin / first - 1) / F.damage + 1e-9) + F.damageFrom : O.max;
  return Math.min(O.max, last + 1);
}

/** The hero spends mana in the zone, and so drinks: every class with a mana pool (the others fight on rage or energy). */
export const usesMana = (g: Game): boolean => hasMana(g.content, g.player.cls);

/**
 * The kinds the hero needs: food and the healing potion always, drink when they spend mana and have no Life Tap (a warlock
 * who taps his life for mana drinks nothing: he taps, then eats; his Life Tap does not touch his potions), and the mana
 * potion for every hero with a mana pool, the Life Tap warlock included (issue #27: Classic's potions take a bag cell).
 */
export const supplyKinds = (g: Game): SupplyKind[] => SUPPLY_KINDS.filter((k) => (k === 'drink' ? usesMana(g) && !tapsMana(g) : k === 'mana' ? usesMana(g) : true));

/** The kinds a meal eats: the supply kinds the hero needs, less the potions (drunk in a fight, never at a meal). */
export const mealKinds = (g: Game): MealKind[] => supplyKinds(g).filter((k): k is MealKind => k === 'food' || k === 'drink');

/** What the bag's first slots hold: the hearthstone, then the supplies. */
export type RoadCell = 'hearth' | SupplyKind;

export const roadCells = (g: Game): RoadCell[] => ['hearth', ...supplyKinds(g)];

/** Room for items: the backpack's cells and the worn bags' (bags.ts), less the stone's and the supplies'. */
export const bagRoom = (g: Game): number => CONFIG.player.bagSize + bagCells(g) - roadCells(g).length;

/* ---------- the tiers: the innkeeper's goods by level ---------- */

/** A kind's tiers, in level order. */
export const tiersOf = (content: Content, kind: SupplyKind): SupplyTier[] => [...content.supplies[kind]].sort((a, b) => a.level - b.level);

/** A potion kind (the merchant's: the healing and the mana potion), not a meal's. */
export const isPotionKind = (kind: SupplyKind): kind is PotionKind => kind === 'potion' || kind === 'mana';

/**
 * The tiers a kind's seller has, in level order: every food and drink tier (the innkeeper's), the `sold` potion tiers only
 * (the merchant's, issue #27: what a vendor of the dump sells without limit; the others come from loot and Alchemy).
 */
export const soldTiers = (content: Content, kind: SupplyKind): SupplyTier[] => tiersOf(content, kind).filter((t) => !isPotionKind(kind) || t.sold);

/** The tier of exactly that level, if the world has one (sold or not: a potion looted or crafted is carried too). */
export const tierAt = (content: Content, kind: SupplyKind, level: number): SupplyTier | undefined => content.supplies[kind].find((t) => t.level === level);

/** The tier the seller has at exactly that level (a potion tier that is not `sold` is not his). */
export const soldAt = (content: Content, kind: SupplyKind, level: number): SupplyTier | undefined => soldTiers(content, kind).find((t) => t.level === level);

const top = (a: SupplyTier, b: SupplyTier): SupplyTier => (b.level > a.level ? b : a);

/**
 * The best tier the seller has for a level: the highest of his tiers at or under it, or null when he has none (a potion
 * below its line's first sold tier: the healing one under level 3, the mana one under 14): the night then buys nothing.
 */
export function sellable(content: Content, kind: SupplyKind, level: number): SupplyTier | null {
  const sold = soldTiers(content, kind).filter((t) => t.level <= level);
  return sold.length ? sold.reduce(top) : null;
}

/**
 * The best food, drink or potion a level allows (the one the seller has for it, `sellable`): the highest tier at or under
 * it. Where the seller has none (a potion before its first sold tier) the highest tier of the line at or under the level,
 * else its first: a tier to show and to carry, never one to buy (the night asks `sellable`).
 */
export function bestTier(content: Content, kind: SupplyKind, level: number): SupplyTier {
  const sold = sellable(content, kind, level);
  if (sold) return sold;
  const tiers = content.supplies[kind];
  const under = tiers.filter((t) => t.level <= level);
  return under.length ? under.reduce(top) : tiers[0];
}

/** The best tier's name and price at a level (the genre's innkeepers: 5 pc for the bread, 8 pa for the cherry pie). */
export const supplyName = (content: Content, kind: SupplyKind, level: number): string => bestTier(content, kind, level).name;

/** The world item a tier is, for a link to it. A conjured tier has none (only what drops or sells is in the world's items). */
export const tierItem = (content: Content, tier: SupplyTier): Item | undefined => (tier.item ? content.items[tier.item] : undefined);

/** A tier in a chat line (`msg`): a link to its item, else its name. */
export const tierRef = (content: Content, tier: SupplyTier): Item | string => tierItem(content, tier) ?? tier.name;
export const supplyPrice = (content: Content, kind: SupplyKind, level: number): number => tierPrice(bestTier(content, kind, level));

/**
 * What the night's restock buys: the player's pick (Player.supplyPick, a tier the seller has), 0 (the default) or one out of
 * reach: the best he has for the level. Null when he has none (a potion before its line's first sold tier).
 */
export function pickedSale(g: Game, kind: SupplyKind): SupplyTier | null {
  const best = sellable(g.content, kind, g.player.level);
  const pick = g.player.supplyPick[kind];
  const t = pick ? soldAt(g.content, kind, pick) : undefined;
  return t && t.level <= g.player.level ? t : best;
}

/** The pick as a tier to show and to price (`pickedSale`; where the seller has none, `bestTier`'s: nothing is bought of it). */
export const pickedTier = (g: Game, kind: SupplyKind): SupplyTier => pickedSale(g, kind) ?? bestTier(g.content, kind, g.player.level);

/** Who sells a kind: the innkeeper his food and drink, the Town's merchant the potions (Classic's). */
const sellerOf = (kind: SupplyKind): { the: string; The: string; at: string; takes: string } =>
  isPotionKind(kind) ? { the: 'le marchand', The: 'Le marchand', at: 'au marchand', takes: 'Le marchand te reprend' } : { the: 'l’aubergiste', The: 'L’aubergiste', at: 'à l’aubergiste', takes: 'L’aubergiste te reprend' };

/**
 * The tier of the units carried (Player.supplyLevel), else the best of the hero's level. A kind the hero conjures (the mage's
 * food and water) is carried as the conjured tier of that level (uses.ts carriedConjure), not the innkeeper's.
 */
export const carriedTier = (g: Game, kind: SupplyKind): SupplyTier =>
  carriedConjure(g, kind) ?? tierAt(g.content, kind, g.player.supplyLevel[kind]) ?? bestTier(g.content, kind, g.player.level);

/** One food, drink or potion of a tier (the pick by default) as the hero pays it: its price × their reputation rank's (rep.ts priceK). */
export const supplyCost = (g: Game, kind: SupplyKind, tier: SupplyTier = pickedTier(g, kind)): number => pricedFor(g, tierPrice(tier));

/* ---------- what a tier restores, and how fast ---------- */

const R = CONFIG.zone.rest;

/**
 * The points a food (the hero's life) or a drink (their mana) is measured against, as the player frame reads them (issue
 * #136): the hero as the fight builds them, their talents' life and mana in (mate-gear.ts heroShown), not the bare sheet's.
 * Null without mana (a class without a mana pool).
 */
export function supplyPoints(g: Game, kind: MealKind, who?: Mate): number | null {
  if (who && !who.me) {
    const pools = classPools(g.content, who.cls, who.level ?? g.player.level);
    const v = kind === 'food' ? pools.hp : pools.mana;
    return v && v > 0 ? v : null;
  }
  const shown = heroShown(g.content, g.player);
  const v = kind === 'food' ? shown.stats.hpMax : heroSheet(g.content, g.player).mana === null ? null : shown.manaMax;
  return v && v > 0 ? v : null;
}

/** What one unit of a tier gives back, in percent of the hero's life (food) or mana (drink): its points over theirs. */
export function supplyShare(g: Game, kind: MealKind, tier: SupplyTier, who?: Mate): number {
  const pts = supplyPoints(g, kind, who);
  return pts ? (tierHeal(kind, tier) / pts) * 100 : 100;
}

/**
 * How fast a tier gives its points back during a meal, in percent a second (before the racials): the genre's rate,
 * its points over its seconds, against the hero's life or mana, × CONFIG.zone.rest.mealK; `natural` comes on top.
 */
export function supplyRate(g: Game, kind: MealKind, tier: SupplyTier, who?: Mate): number {
  const pts = supplyPoints(g, kind, who);
  return pts ? (tierHeal(kind, tier) / tierSeconds(tier) / pts) * 100 * R.mealK : R.perSecond;
}

/** The units a meal eats of a tier, from `from` percent: a second one when the first won't take the hero back over eatBelow. */
export const unitsFor = (share: number, from: number): number => (from + share < R.eatBelow ? R.unitsPerMeal : 1);

/**
 * A meal under way, per kind: the percent of the hero's life (food) or mana (drink) the units eaten still have to give
 * back, and how fast (supplyRate, before the racials); the natural rest comes on top, always. (No potion: a healing
 * potion is drunk in the fight, not at a meal.)
 */
export type Meal = Record<MealKind, { left: number; rate: number }>;

/** No meal: nothing eaten, nothing to come. */
export const noMeal = (): Meal => ({ food: { left: 0, rate: 0 }, drink: { left: 0, rate: 0 } });

/**
 * The hero eats and drinks from their bag, for the kinds asked (`kinds`, each one they have some of), from where their
 * life and mana stand (`from`): one unit, a second when the first won't take them back over rest.eatBelow. Returns the
 * meal under way and what was eaten, for the chat line (« Tough Jerky ×2 (encore 3) »).
 */
export function eatSupplies(g: Game, kinds: Readonly<Record<MealKind, boolean>>, from: Readonly<Record<MealKind, number>>, who?: Mate): { meal: Meal; eaten: Seg[][] } {
  // The hero's bag and tier, or a partner's own stock at the best tier of their level: the same rules, the eater's points.
  const mate = who && !who.me ? who : undefined;
  const stock = mate ? mateStock(mate) : g.player.supplies;
  const meal = noMeal();
  const eaten: Seg[][] = [];
  for (const k of ['food', 'drink'] as const) {
    if (!kinds[k]) continue;
    const tier = mate ? bestTier(g.content, k, mate.level ?? g.player.level) : carriedTier(g, k);
    const share = supplyShare(g, k, tier, mate);
    const n = Math.min(stock[k], unitsFor(share, from[k]));
    stock[k] -= n;
    meal[k] = { left: n * share, rate: supplyRate(g, k, tier, mate) };
    eaten.push(msg`${tierRef(g.content, tier)}${n > 1 ? ` ×${n}` : ''} (encore ${stock[k]})`);
  }
  return { meal, eaten };
}

/** A partner's stock of food and drink, made full the first time they need it (CONFIG.supplies.max units of each: a stranger brings it to the run, a partner when they join). */
export function mateStock(m: Mate): Record<MealKind, number> {
  m.stock ??= { food: CONFIG.supplies.max, drink: CONFIG.supplies.max };
  return m.stock;
}

/**
 * A partner sits down at a break by the hero's rules: they eat one food under `below` life and drink one drink under `below` mana (a class
 * with a pool), from their own stock, a second unit when the first won't take them back over rest.eatBelow. With none left they recover at
 * the natural rest alone. No chat line.
 */
export function mateEats(g: Game, m: Mate, below: number): void {
  const pool = supplyPoints(g, 'drink', m) !== null;
  const stock = mateStock(m);
  m.meal = eatSupplies(g, { food: m.hp < below && stock.food > 0, drink: pool && m.mana < below && stock.drink > 0 }, { food: m.hp, drink: m.mana }, m).meal;
}

/** What a partner recovers in `s` seconds of a rest: the units they eat still have (taken off their meal), the natural rest always (the racials are the hero's own). */
export function mateBite(g: Game, m: Mate, s: number): { hp: number; mana: number } {
  const nat = s * R.natural;
  const meal = m.meal ?? noMeal();
  // (A class with no mana pool has none to wait for: its mana comes back with the road's rate, as the pets'.)
  const mana = supplyPoints(g, 'drink', m) === null ? s * R.perSecond : mealBite(meal, 'drink', 1, s) + nat;
  return { hp: mealBite(meal, 'food', 1, s) + nat, mana };
}

/** What a meal gives back of a kind in `s` seconds, taken off what it still holds (`perk`: the racial speeds it, not its points). */
export function mealBite(meal: Meal, k: MealKind, perk: number, s: number): number {
  const m = meal[k];
  const d = Math.min(m.left, m.rate * perk * s);
  m.left -= d;
  return d;
}

/**
 * A meal's length with a tier, in game seconds (the tooltips' « ta pause ≈ 4 s »): from the meal's threshold (hpBelow for
 * the food, manaBelow for the drink) to full, the units' points at their rate and the natural rest always, × the racial trait.
 */
export function mealSeconds(g: Game, kind: MealKind, tier: SupplyTier): number {
  const from = kind === 'food' ? R.hpBelow : R.manaBelow;
  const perk = restK(g);
  const r = supplyRate(g, kind, tier) * perk;
  const nat = R.natural * perk;
  const share = supplyShare(g, kind, tier);
  const left = unitsFor(share, from) * share;
  const need = 100 - from;
  // What the units bring while they last, the natural rest with them.
  const withFood = left * (1 + nat / r);
  return withFood >= need ? need / (r + nat) : left / r + (need - withFood) / nat;
}

/* ---------- the innkeeper ---------- */

/** What the innkeeper gives back for the units carried (another tier coming in): sellBack of their price, in copper. */
export const buyBackValue = (g: Game, kind: SupplyKind): number => Math.floor(g.player.supplies[kind] * tierPrice(carriedTier(g, kind)) * S.sellBack);

/** The seller takes back the units carried (one tier carried at a time): one chat line. */
function sellBackCarried(g: Game, kind: SupplyKind): void {
  const p = g.player;
  const n = p.supplies[kind];
  if (!n) return;
  const back = buyBackValue(g, kind);
  g.say(msg`${sellerOf(kind).takes} ${n} × ${tierRef(g.content, carriedTier(g, kind))} (${money(back)}).`, 'dim', 'loot');
  p.gold += back;
  p.supplies[kind] = 0;
}

const AWAY = 'L’aubergiste n’est pas là : on lui achète ses provisions à l’auberge.';
const AWAY_MERCHANT = 'Le marchand est en ville : passe la nuit à l’auberge.';

/**
 * Why `n` of a tier can't be bought now (null: they can): a kind the hero doesn't need, a potion the merchant doesn't sell
 * (his `sold` tiers only), a tier above their level, the window shut, the cap (the units of another tier carried are taken
 * back first), the gold (their buy-back counted).
 */
export function supplyBlock(g: Game, kind: SupplyKind, tier: SupplyTier, n = 1): string | null {
  const p = g.player;
  if (!supplyKinds(g).includes(kind)) return 'Tu n’en as pas l’usage.';
  if (conjures(g, kind)) return 'Tu l’invoques toi-même.';
  if (isPotionKind(kind) && !tier.sold) return 'Le marchand ne vend pas cette potion.';
  if (tier.level > p.level) return `Il faut être niveau ${tier.level}.`;
  if (!g.zone.shop) return isPotionKind(kind) ? AWAY_MERCHANT : AWAY;
  const same = tier.level === carriedTier(g, kind).level || !p.supplies[kind];
  if (S.max - (same ? p.supplies[kind] : 0) < n) return `Tu ne peux pas porter plus de ${S.max} × ${tier.name}.`;
  if (p.gold + (same ? 0 : buyBackValue(g, kind)) < n * supplyCost(g, kind, tier)) return 'Tu n’as pas assez d’argent.';
  return null;
}

/**
 * At the inn: buys what is missing up to the restock amounts (at the hero's price: supplyCost), as far as the gold goes, in one chat
 * line. Returns the copper spent, and whether it fell short (not enough gold to restock all of it; a supply
 * whose restock is 0 is the player's choice): then the innkeeper's window opens even when it is off (zone.ts openShop).
 * It buys the pick (the best the seller has for the hero's level by default): carrying another tier, the seller takes it
 * back first (its own line), when the gold with that pays for the whole restock (a poor hero keeps and tops up what they
 * carry) and the restock isn't 0 (nothing is sold of a stock the player keeps no restock of).
 *
 * The potions (issue #27) are the merchant's, and only his `sold` tiers: with none for the hero's level (the healing one
 * under level 3, the mana one under 14) nothing is bought and nothing breaks. A better potion than the pick, looted or
 * crafted and carried (adoptPotions), is never sold back for the merchant's: it is kept and drunk first, topped up only
 * when the merchant sells that tier, and once it is drunk the night buys the pick again.
 *
 * `bought`: per kind, how many and of which tier (the Town window's receipt). `kinds`: the supplies it restocks (all of them
 * by default; the night's errands buy the potions apart, after the Forge: zone.ts errands); `keep`: copper it leaves in
 * the purse (potionReserve). One chat line per seller (the innkeeper's, the merchant's).
 */
export function restock(g: Game, kinds: readonly SupplyKind[] = supplyKinds(g), keep = 0, innWho = 'à l’aubergiste'): { spent: number; short: boolean; bought: SupplyBought } {
  const p = g.player;
  const lines: { inn: Seg[][]; shop: Seg[][] } = { inn: [], shop: [] };
  const spentBy = { inn: 0, shop: 0 };
  const shortBy = { inn: false, shop: false };
  const bought: SupplyBought = {};
  let spent = 0;
  let short = false;
  const purse = (): number => Math.max(0, p.gold - keep);
  for (const k of kinds) {
    // What the hero conjures is not bought: the receipt says so (the Town window's « invoquée »).
    if (conjures(g, k)) {
      bought[k] = { n: 0, name: carriedTier(g, k).name, conjured: true };
      continue;
    }
    const at = isPotionKind(k) ? 'shop' : 'inn';
    const pick = pickedSale(g, k);
    // No tier of the seller's for this level: nothing to buy (the units carried stay as they are).
    if (!pick) continue;
    const carried = carriedTier(g, k);
    if (isPotionKind(k) && p.supplies[k] > 0 && carried.level > pick.level) {
      // A better tier carried is never sold back for a lesser one; the merchant tops up only the tiers he sells.
      if (!carried.sold) continue;
    } else if (pick.level !== p.supplyLevel[k]) {
      if (!p.supplies[k]) p.supplyLevel[k] = pick.level;
      else if (p.restock[k] > 0 && purse() + buyBackValue(g, k) >= p.restock[k] * supplyCost(g, k, pick)) {
        sellBackCarried(g, k);
        p.supplyLevel[k] = pick.level;
      }
    }
    const tier = carriedTier(g, k);
    const price = supplyCost(g, k, tier);
    const want = Math.max(0, p.restock[k] - p.supplies[k]);
    const n = Math.min(want, Math.floor(purse() / price));
    if (n < want) {
      short = true;
      shortBy[at] = true;
    }
    if (!n) continue;
    p.gold -= n * price;
    p.supplies[k] += n;
    spent += n * price;
    spentBy[at] += n * price;
    lines[at].push(msg`${n} × ${tierRef(g.content, tier)}`);
    bought[k] = { n, name: tier.name };
  }
  g.zone.spent += spent;
  stat(g, 'goldSupplies', spent);
  for (const at of ['inn', 'shop'] as const) {
    if (lines[at].length) g.say([`${shortBy[at] ? 'Pas assez d’argent pour tout : tu n’achètes que' : `Tu achètes ${at === 'inn' ? innWho : 'au marchand'} :`} `, ...commaSegs(lines[at]), ` (${money(spentBy[at])}).`], shortBy[at] ? 'orange' : 'dim', 'loot');
    else if (shortBy[at]) g.say(`Pas assez d’argent pour ${at === 'inn' ? 'tes provisions' : 'tes potions'}.`, 'red', 'loot');
  }
  if (spent) g.touch('inventory', 'hud', 'save', 'tracker', 'shop');
  return { spent, short, bought };
}

/**
 * What the night's potions leave in the purse (zone.ts errands): the Forge's bill for the whole gear broken and a full
 * restock of the food and drink, at the hero's prices. The potions spend only what is over it: bought with every coin
 * left, they ate the savings that carry a hero through a bad streak (the deaths' repairs, a night short of food), and a
 * climb fell into nights of « pas assez d’argent », broken gear and deaths (52 → 80 h, 2026-11-02).
 */
export function potionReserve(g: Game): number {
  const p = g.player;
  // The worn items broken to 0, at the hero's rank's price.
  let gear = 0;
  for (const it of Object.values(p.equipment)) if (it && hasDurability(it)) gear += itemRepairCost(g.content, { ...it, dur: 0 }, priceK(g));
  const meals = mealKinds(g).reduce((s, k) => s + (conjures(g, k) ? 0 : p.restock[k] * supplyCost(g, k, pickedTier(g, k))), 0);
  return gear + meals;
}

/**
 * What tonight's food and drink restock costs (zone.ts errands: a hero whose gold can't pay both it and the Forge's bill
 * pays the Forge first, issue #187): the units missing up to the restock amounts, at the tier carried (the pick when
 * nothing is carried), nothing for what the hero conjures or the seller doesn't have.
 */
export function mealBill(g: Game): number {
  const p = g.player;
  let sum = 0;
  for (const k of mealKinds(g)) {
    const pick = pickedSale(g, k);
    if (conjures(g, k) || !pick) continue;
    sum += Math.max(0, p.restock[k] - p.supplies[k]) * supplyCost(g, k, p.supplies[k] ? carriedTier(g, k) : pick);
  }
  return sum;
}

/** What a night's restock bought, per kind: how many, and the tier's name (`conjured`: the hero conjures that kind, nothing was bought). */
export type SupplyBought = Partial<Record<SupplyKind, { n: number; name: string; conjured?: boolean }>>;

/**
 * « Acheter » in the innkeeper's window: up to `n` of a tier (`level`; missing, the one carried), as far as the gold and
 * the cap go. Another tier than the one carried: the innkeeper takes the units carried back first. The tier bought is
 * carried from then on, and becomes the night's pick (« Toujours la meilleure » stays on when it is the best).
 */
export function buySupply(g: Game, kind: SupplyKind, n: number, level?: number): boolean {
  const p = g.player;
  if (!supplyKinds(g).includes(kind) || conjures(g, kind)) return false;
  const tier = level != null ? tierAt(g.content, kind, Math.round(level)) : carriedTier(g, kind);
  if (!tier) return false;
  const why = supplyBlock(g, kind, tier, 1);
  if (why) {
    g.say(why, 'red', 'loot');
    return false;
  }
  const same = tier.level === carriedTier(g, kind).level || !p.supplies[kind];
  const price = supplyCost(g, kind, tier);
  const k = Math.min(Math.max(0, Math.round(n)), S.max - (same ? p.supplies[kind] : 0), Math.floor((p.gold + (same ? 0 : buyBackValue(g, kind))) / price));
  if (k <= 0) return false;
  if (!same) sellBackCarried(g, kind);
  p.supplyLevel[kind] = tier.level;
  p.gold -= k * price;
  p.supplies[kind] += k;
  g.zone.spent += k * price;
  stat(g, 'goldSupplies', k * price);
  const keep = p.supplyPick[kind] === 0 && tier.level === bestTier(g.content, kind, p.level).level ? 0 : tier.level;
  const repick = keep !== p.supplyPick[kind];
  p.supplyPick[kind] = keep;
  g.say(msg`Tu achètes ${k} × ${tierRef(g.content, tier)} (${money(k * price)}).${repick ? ` ${sellerOf(kind).The} t’en gardera désormais chaque nuit.` : ''}`, 'dim', 'loot');
  g.touch('inventory', 'hud', 'save', 'tracker', 'shop');
  return true;
}

/**
 * What the night's restock buys (Player.supplyPick): a tier of the world's (not above the hero's level), or 0, « Toujours la
 * meilleure » (the best the level allows, the default). Set anywhere: it acts at night.
 */
export function pickSupply(g: Game, kind: SupplyKind, level: number): boolean {
  const p = g.player;
  if (!supplyKinds(g).includes(kind)) return false;
  const lv = Math.max(0, Math.round(level));
  if (lv) {
    const t = tierAt(g.content, kind, lv);
    if (!t) return false;
    // (The merchant keeps only the tiers he sells.)
    if (isPotionKind(kind) && !t.sold) {
      g.say('Le marchand ne vend pas cette potion.', 'red', 'loot');
      return false;
    }
    if (t.level > p.level) {
      g.say(`Il faut être niveau ${t.level}.`, 'red', 'loot');
      return false;
    }
  }
  if (p.supplyPick[kind] === lv) return false;
  p.supplyPick[kind] = lv;
  const t = pickedSale(g, kind);
  const who = sellerOf(kind).The;
  if (!t) g.say(`${who} n’a encore rien pour ton niveau.`, 'faint', 'loot');
  else {
    const ti = tierRef(g.content, t);
    g.say(lv ? msg`${who} te gardera chaque nuit : ${ti}.` : msg`${who} te gardera chaque nuit la meilleure de ton niveau (${ti}).`, 'faint', 'loot');
  }
  g.touch('save', 'shop', 'inventory', 'tracker');
  return true;
}

/**
 * What a seller has new for the hero tonight (zone.ts openShop, before the night's restock switches to it): for each kind
 * they need, the best tier he has for their level when it is above the one carried, `supply:<kind>:<level>`, once a
 * session each. None for a potion kind before its line's first sold tier.
 */
export function supplyNews(g: Game): string[] {
  return supplyKinds(g).flatMap((k) => {
    const best = sellable(g.content, k, g.player.level);
    return best && best.level > g.player.supplyLevel[k] ? [`supply:${k}:${best.level}`] : [];
  });
}

/**
 * The hero's potion of a line for a fight (every `newFight` that has the hero as a unit passes both: the zone's, the
 * dungeons' and the raids'; the mates carry none): the tier carried, how many, the cooldown left from the last potion
 * (Player.potionCd, shared by the two lines) and what drinking one does to the player, said in one French line: the count
 * goes down, the cooldown starts, the chat tells it (« Tu bois une Minor Healing Potion : +83 points de vie (encore 2). »),
 * so a save in the middle of the fight is right. Undefined with none carried (the engine then has nothing to drink), and
 * for the mana line a hero with no mana pool.
 */
export function potionPocket(g: Game, kind: PotionKind = 'potion'): PotionOptions | undefined {
  const p = g.player;
  if (p.supplies[kind] <= 0 || (kind === 'mana' && !usesMana(g))) return undefined;
  const tier = carriedTier(g, kind);
  if (!tier.item || !tier.heal || !tier.healMax || !tier.cooldownMs) return undefined;
  return {
    unit: HERO_ID,
    id: Number(tier.item.slice('item:'.length)),
    min: tier.heal,
    max: tier.healMax,
    below: CONFIG.potion.below,
    cooldownMs: tier.cooldownMs,
    readyIn: p.potionCd,
    count: p.supplies[kind],
    ...(kind === 'mana' ? { mana: true } : {}),
    onDrink: (restored, left) => potionDrunk(g, kind, tier, restored, left),
  };
}

/**
 * A potion of `tier` was drunk (by the fight's automatic drink or by hand, sim/potion.ts): the count goes down to `left`, the
 * shared cooldown starts and the chat tells it (the life or the mana it gave back). One path for both, so a save in the
 * middle of the fight is right.
 */
export function potionDrunk(g: Game, kind: PotionKind, tier: SupplyTier, restored: number, left: number): void {
  const p = g.player;
  p.supplies[kind] = left;
  p.potionCd = tier.cooldownMs!;
  g.say(msg`Tu bois une ${tierRef(g.content, tier)} : +${Math.round(restored)} points de ${kind === 'mana' ? 'mana' : 'vie'} (encore ${left}).`, 'orange');
  g.touch('inventory', 'hud', 'save', 'tracker', 'party');
}

/** The potion line an item of the world belongs to, and its tier: a healing or a mana potion, undefined for anything else. */
export function potionOf(content: Content, it: Item): { kind: PotionKind; tier: SupplyTier } | undefined {
  if (it.id === undefined || it.kind !== 'potion') return undefined;
  for (const kind of POTION_KINDS) {
    const tier = content.supplies[kind].find((t) => t.item === it.id);
    if (tier) return { kind, tier };
  }
  return undefined;
}

/**
 * A potion of the hero's lines that is a better tier than the one carried (and that their level lets them drink), while
 * some is carried: it waits in the bag as an item (player.ts bagPut), is never junk (not sold at night, not thrown for room)
 * and takes over the stack at the night (adoptPotions).
 */
export function betterPotion(g: Game, it: Item): boolean {
  const f = potionOf(g.content, it);
  if (!f || !supplyKinds(g).includes(f.kind) || f.tier.level > g.player.level) return false;
  return g.player.supplies[f.kind] > 0 && f.tier.level > carriedTier(g, f.kind).level;
}

/**
 * A potion looted (a drop, a quest or run reward, a won roll; player.ts bagPut asks first): up to `count` of it go to
 * the potion stack of its line instead of a bag slot, when the hero can drink it (their level, a line they use) and it is
 * the tier carried, or none is carried (then it becomes the one carried), up to CONFIG.supplies.max. A better tier than the
 * one carried waits in the bag (betterPotion), a lesser one is junk. Returns how many went to the stack; the rest stays bag
 * loot. One chat line.
 */
export function stackPotion(g: Game, it: Item, count: number): number {
  const p = g.player;
  const f = potionOf(g.content, it);
  if (!f || !supplyKinds(g).includes(f.kind) || f.tier.level > p.level) return 0;
  const { kind, tier } = f;
  if (p.supplies[kind] > 0 && tier.level !== carriedTier(g, kind).level) return 0;
  const n = Math.min(count, S.max - p.supplies[kind]);
  if (n <= 0) return 0;
  p.supplyLevel[kind] = tier.level;
  p.supplies[kind] += n;
  g.say(msg`${it}${n > 1 ? ` ×${n}` : ''} rejoint tes potions${kind === 'mana' ? ' de mana' : ''} (encore ${p.supplies[kind]}).`, 'faint', 'loot');
  g.touch('inventory', 'hud', 'save', 'tracker');
  return n;
}

/** A potion of the bag the night makes the tier carried: one the hero can drink, better than the tier carried (any, when none is carried). */
function adoptable(g: Game, it: Item): boolean {
  const f = potionOf(g.content, it);
  if (!f || !supplyKinds(g).includes(f.kind) || f.tier.level > g.player.level) return false;
  return g.player.supplies[f.kind] <= 0 || f.tier.level > carriedTier(g, f.kind).level;
}

/**
 * At the night, before the sale and the restock (zone.ts errands): the potions in the bag of a better tier than the one
 * carried (looted or crafted: betterPotion) become the tier carried, per line, the best of them: the units carried of the
 * lower tier are sold back at CONFIG.supplies.sellBack, as a tier switch does, and the better ones come out of the bag into
 * the stack (up to CONFIG.supplies.max; the rest stays in the bag). The night then tops up only a tier the merchant sells.
 */
export function adoptPotions(g: Game): void {
  const p = g.player;
  for (const kind of POTION_KINDS) {
    if (!supplyKinds(g).includes(kind)) continue;
    let best: SupplyTier | undefined;
    for (const it of p.bag) {
      const f = potionOf(g.content, it);
      if (f && f.kind === kind && adoptable(g, it) && (!best || f.tier.level > best.level)) best = f.tier;
    }
    if (!best) continue;
    const id = best.item!;
    const n = Math.min(itemCount(p, id), S.max);
    if (p.supplies[kind] > 0) sellBackCarried(g, kind);
    const it = p.bag.find((x) => x.id === id)!;
    removeItems(p, id, n);
    p.supplyLevel[kind] = best.level;
    p.supplies[kind] = n;
    g.say(msg`${it}${n > 1 ? ` ×${n}` : ''} rejoint tes potions${kind === 'mana' ? ' de mana' : ''} (encore ${n}).`, 'faint', 'loot');
    g.touch('inventory', 'hud', 'save', 'tracker');
  }
}

/** The bag's « Rentrer après N étapes »: from the next outing on. */
export function setOutingSteps(g: Game, n: number): void {
  const p = g.player;
  const v = outingLength(n);
  if (v === p.outingSteps) return;
  p.outingSteps = v;
  g.say(`Prochaines sorties : ${v} étapes avant l’auberge.`, 'faint');
  g.touch('save', 'inventory', 'shop', 'tracker');
}

/** How much of a supply the innkeeper restocks to each night. */
export function setRestock(g: Game, kind: SupplyKind, n: number): void {
  g.player.restock[kind] = supplyCount(n);
  g.touch('save', 'inventory', 'shop', 'tracker');
}

export function setHearthWhenOut(g: Game, on: boolean): void {
  g.player.hearthWhenOut = on;
  g.touch('save', 'inventory', 'shop');
}

/** « Rentrer quand le sac est plein »: home once the bag has no room left and junk for the innkeeper. */
export function setHearthWhenFull(g: Game, on: boolean): void {
  g.player.hearthWhenFull = on;
  g.touch('save', 'inventory', 'shop');
}

/** « Ouvrir la boutique chaque nuit »: off, the window only opens when the night's restock fell short. */
export function setInnShop(g: Game, on: boolean): void {
  g.settings.innShop = on;
  g.touch('inventory', 'shop', 'save');
}
