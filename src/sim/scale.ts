import { STAT_KEYS, type ClassLevel, type Content, type PowerKind, type StatKey, type SupplyTier } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { enchantArmor, enchantDamage, enchantOf } from './enchant.ts';
import { xpFactor } from './levels.ts';
import type { ClassId, Damage, Item, Player, Quality, SlotKey, SupplyKind } from './types.ts';
import { SLOTS } from './types.ts';

/*
 * The genre's numbers: the XP a level costs and a kill or a quest gives, the life and mana of a
 * character and a monster, an elite's coins, what things cost. Pure functions of levels, the content
 * and a player, so that what the screen shows reads as a lot or a little the way it does in
 * Classic (CONFIG.scale holds the anchors). The fights themselves stay the sim's (zone.ts, run.ts):
 * life here is what their percentages are worth on screen.
 */

const S = CONFIG.scale;

/** Anchors of [level, value]. */
export type Curve = ReadonlyArray<readonly [number, number]>;

/** A curve at x: linear between its anchors, the end values beyond them. */
export function curve(points: Curve, x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x <= x1) {
      const [x0, y0] = points[i - 1];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return points[points.length - 1][1];
}

/* ---------- XP ---------- */

/** XP from this level to the next: ((8 L + diff) × (45 + 5 L)) to the hundred, as WoWWiki gives it (400 at 1, 209 800 at 59). */
export function xpToLevel(level: number): number {
  const L = Math.max(1, Math.round(level));
  const diff = L <= 28 ? 0 : L === 29 ? 1 : L === 30 ? 3 : L === 31 ? 6 : 5 * (L - 30);
  return Math.round(((8 * L + diff) * (45 + 5 * L)) / 100) * 100;
}

/**
 * A kill's XP for one hero alone, CMaNGOS's XP::Gain: BaseGain (45 + 5 × their level for a monster of their level, × the gap's
 * factor), × 2 for an elite (× 2.5 inside an instance), × the creature's ExperienceMultiplier `k` (CreatureDef.xpK). Nothing else.
 */
export const mobXp = (hero: number, mob: number, elite = false, k = 1, instance = false): number =>
  (S.xp.base + S.xp.perLevel * hero) * xpFactor(hero, mob) * (elite ? (instance ? S.xp.eliteDungeon : S.xp.elite) : 1) * k;

/**
 * The target pace's minutes of ×1 game time from this level to the next (CONFIG.scale.climb's bracket): what the climb
 * aims at, and what the guild's members climb on, on their own (guild.ts).
 */
export function minutesPerLevel(level: number): number {
  const C = S.climb;
  const L = Math.round(level);
  for (const [from, to, min] of C) if (L >= from && L <= to) return min;
  return L < C[0][0] ? C[0][2] : C[C.length - 1][2];
}

/** A quest's full XP by its level. */
export const questXpBase = (questLevel: number): number => curve(S.xp.quest, questLevel);

/** What a quest is still worth to a hero over its level: all of it up to 5 levels, then 80, 60, 40, 20 %, then 10 %. */
export function questLevelK(hero: number, questLevel: number): number {
  const d = hero - questLevel - S.xp.questFull;
  if (d <= 0) return 1;
  return S.xp.questSteps[d - 1] ?? S.xp.questMin;
}

/** Quest XP rounded like the game's: to 5 up to 100, to 10 up to 500, to 25 up to 1000, to 50 beyond. */
export function roundQuestXp(xp: number): number {
  const step = xp <= 100 ? 5 : xp <= 500 ? 10 : xp <= 1000 ? 25 : 50;
  return Math.round(xp / step) * step;
}

/* ---------- life, mana and stats ---------- */

/** Item stat names (French, as the content writes them) → stat keys. */
export const STAT_OF: Readonly<Record<string, StatKey>> = { Force: 'str', 'Agilité': 'agi', Endurance: 'sta', Intelligence: 'int', Esprit: 'spi' };

/** A stat's name as the character sheet shows it. */
export const STAT_NAME: Readonly<Record<StatKey, string>> = { str: 'Force', agi: 'Agilité', sta: 'Endurance', int: 'Intelligence', spi: 'Esprit' };

export type Stats = Record<StatKey, number>;

const zero = (): Stats => ({ str: 0, agi: 0, sta: 0, int: 0, spi: 0 });

/** The class spends mana (not rage or energy): Classic's own rule, a class with a `power` of its own has no mana. */
export const hasMana = (content: Content, cls: ClassId): boolean => !content.classes[cls]?.hero?.power;

/** A teammate's life and mana pools at a level, from the class's table alone (no gear, no talents): what a meal's units are measured against for a partner. Null mana: a class without a mana pool. */
export function classPools(content: Content, cls: ClassId, level: number): { hp: number; mana: number | null } {
  const c = classLevel(content, cls, level);
  return { hp: c.hp, mana: hasMana(content, cls) ? c.mana : null };
}

/** A level's index in the world's 60-entry tables (levels 1..60). */
const levelIndex = (level: number): number => Math.min(60, Math.max(1, Math.round(level))) - 1;

/** A class's base life and mana at a level: the dump's player_classlevelstats. */
function classLevel(content: Content, cls: ClassId, level: number): ClassLevel {
  const l = content.classLevels[cls]?.[levelIndex(level)];
  if (!l) throw new Error(`No base life and mana for the class "${cls}"`);
  return l;
}

/** What the class fights with, Classic's: mana, else its own (the warrior's rage, the rogue's energy). The sim only spends mana. */
export const powerOf = (content: Content, cls: ClassId): PowerKind => content.classes[cls]?.hero?.power ?? 'mana';

/**
 * A race and class's own stats at a level, without gear: the dump's player_levelstats. A pair Classic lacks (a human druid:
 * an old save's, a test's) takes the stats of the first race that plays the class.
 */
export function baseStats(content: Content, cls: ClassId, race: string, level: number): Stats {
  const i = levelIndex(level);
  const s = content.raceStats[race]?.[cls]?.[i] ?? Object.values(content.raceStats).find((r) => r[cls])?.[cls]?.[i];
  if (!s) throw new Error(`No base stats for the class "${cls}"`);
  return { ...s };
}

/** What the worn items add to each stat, their enchantments' included (a broken one nothing). */
export function gearStats(content: Content, equipment: Player['equipment']): Stats {
  const out = zero();
  for (const k of SLOTS) {
    const it = equipment[k];
    if (!it || broken(it)) continue;
    for (const s of [...it.stats, ...(enchantOf(content, it)?.stats ?? [])]) {
      const key = STAT_OF[s.stat];
      if (key) out[key] += s.v;
    }
  }
  return out;
}

/** An item's damage range with its enchantment's weapon damage added to both ends (Classic's « +3 damage »); the item's own when it has none. */
export function damageOf(content: Content, it: Item | undefined): Damage | null {
  if (!it?.dmg) return null;
  const d = enchantDamage(content, it);
  return d ? { ...it.dmg, min: it.dmg.min + d, max: it.dmg.max + d } : it.dmg;
}

/** Life from Stamina, mana from Intellect: the first 20 points 1 each, the others 10 (life) or 15 (mana). */
export const staminaLife = (sta: number): number => Math.min(sta, S.stamina.low) + Math.max(0, sta - S.stamina.low) * S.stamina.per;
export const intellectMana = (int: number): number => Math.min(int, S.intellect.low) + Math.max(0, int - S.intellect.low) * S.intellect.per;

/** The character sheet: stats with gear, life, mana (null without), armor (gear and Agility), the main hand's damage; a broken item adds nothing. */
export interface Sheet {
  stats: Stats;
  /** The gear's share of `stats`. */
  gear: Stats;
  life: number;
  mana: number | null;
  armor: number;
  /** The worn items' share of `armor` (their armor and their enchants'): what a form's base-armor percent is a percent of, not the Agility's. */
  itemArmor: number;
  dmg: Damage | null;
}

/** What a sheet needs of someone: the hero, or a person wearing generated gear (sim/mate-gear.ts). */
export type Wearer = Pick<Player, 'cls' | 'race' | 'level' | 'equipment'>;

export function heroSheet(content: Content, p: Wearer): Sheet {
  const base = baseStats(content, p.cls, p.race, p.level);
  const gear = gearStats(content, p.equipment);
  const stats = zero();
  for (const k of STAT_KEYS) stats[k] = base[k] + gear[k];
  const c = classLevel(content, p.cls, p.level);
  const life = Math.round(c.hp + staminaLife(stats.sta));
  const mana = hasMana(content, p.cls) ? Math.round(c.mana + intellectMana(stats.int)) : null;
  let itemArmor = 0;
  for (const k of SLOTS) if (!broken(p.equipment[k])) itemArmor += (p.equipment[k]?.armor ?? 0) + enchantArmor(content, p.equipment[k]);
  const armor = stats.agi * S.armorPerAgi + itemArmor;
  const weapon = p.equipment.weapon;
  return { stats, gear, life, mana, armor: Math.round(armor), itemArmor, dmg: weapon && !broken(weapon) ? damageOf(content, weapon) : null };
}

export const heroLife = (content: Content, p: Wearer): number => heroSheet(content, p).life;

/* ---------- money ---------- */

/** An elite's coins, on average (dungeon chests and bonuses count in them). */
export const eliteCoins = (level: number): number => curve(S.coins.mob, level) * S.coins.elite;

/** What a quest of that level pays (before its objective's factor). */
export const questMoney = (questLevel: number): number => Math.round(curve(S.questMoney, questLevel));

/** A chest on the road at that level, on average. */
export const chestCoins = (level: number): number => curve(S.chest, level);

/* ---------- durability and repairs ---------- */

/** Whether an item has durability: its template says so (`maxDur`: Classic's grays wear, cloaks, rings and most held off-hands don't). */
export const hasDurability = (it: Item): boolean => (it.maxDur ?? 0) > 0;

/** An item's durability in points, 0..maxDur (missing: whole). */
export const durPoints = (it: Item): number => it.dur ?? it.maxDur ?? 0;

/** An item's durability as a fraction, 0..1 (1 for one that has none): what the HUD, the slots and the Forge's thresholds read. */
export const durOf = (it: Item): number => (hasDurability(it) ? durPoints(it) / it.maxDur! : 1);

/** Worn down to 0: it scores nothing and gives no armor, stats or damage until the Forge repairs it. */
export const broken = (it: Item | null | undefined): boolean => !!it && hasDurability(it) && durPoints(it) <= 0;

/**
 * What the Forge asks to repair one item, in copper: Classic's Player::DurabilityRepair. The points it lost × the client's
 * DurabilityCosts multiplier of its item level and repair column (`dcost`) × its quality's DurabilityQuality, truncated, then
 * × `discount` (the reputation rank's price, rep.ts priceK) truncated, and at least 1 copper for an item that lost any.
 */
export function itemRepairCost(content: Content, it: Item, discount = 1): number {
  if (!hasDurability(it)) return 0;
  const lost = it.maxDur! - durPoints(it);
  if (lost <= 0) return 0;
  const row = content.durability.costs[it.level];
  if (!row || it.dcost === undefined) throw new Error(`repair cost of ${it.name}: no DurabilityCosts row for item level ${it.level} or no repair column`);
  const cost = Math.trunc(Math.trunc(lost * row[it.dcost] * content.durability.quality[it.quality]) * discount);
  return cost === 0 ? 1 : cost;
}

/** What the Forge asks to repair every worn item, at the base price (no discount). */
export function repairCost(content: Content, equipment: Player['equipment']): number {
  let sum = 0;
  for (const k of SLOTS) {
    const it = equipment[k];
    if (it) sum += itemRepairCost(content, it);
  }
  return sum;
}

/** The worn items' average durability (1 with none that wears). */
export function averageDur(equipment: Player['equipment']): number {
  const worn = SLOTS.map((k) => equipment[k]).filter((it): it is Item => !!it && hasDurability(it));
  return worn.length ? worn.reduce((s, it) => s + durOf(it), 0) / worn.length : 1;
}

/** The gear wants the Forge: its average durability under CONFIG.repair.warnBelow, or an item broken (the HUD's warning). */
export const wornOut = (equipment: Player['equipment']): boolean =>
  averageDur(equipment) < CONFIG.repair.warnBelow || SLOTS.some((k) => broken(equipment[k]));

/** A food, drink or potion tier's price, in copper: its own, else the genre's at its level. */
export const tierPrice = (t: SupplyTier): number => t.price ?? Math.round(curve(S.supplyPrice, t.level));

/**
 * What one food (life) or drink (mana) of a tier restores, in points: its own, else the genre's at its level. A potion's (life
 * or mana) is its least (`healMax` the most): the world always gives it.
 */
export const tierHeal = (kind: SupplyKind, t: SupplyTier): number => t.heal ?? (kind === 'potion' || kind === 'mana' ? 0 : Math.round(curve(S.supplyHeal[kind], t.level)));

/** Over how many seconds it restores them (the genre's 18 to 30): its own, else the genre's at its level. */
export const tierSeconds = (t: SupplyTier): number => t.seconds ?? curve(S.supplySeconds, t.level);

/* ---------- items ---------- */

const I = S.item;

/** A green one-hander's sell price at that level. */
const weaponPrice = (level: number): number => curve(I.price, level);

/** An item's sell price by its slot, grip, quality and level (procedural items). */
export function itemPrice(slot: SlotKey, twoHand: boolean, quality: Quality, level: number): number {
  const share = slot === 'weapon' ? (twoHand ? I.twoHandPrice : 1) : CONFIG.gear.slotWeight[slot] * I.slotPrice;
  return Math.max(1, Math.round(weaponPrice(level) * share * I.priceQ[quality]));
}

/** Armor of a procedural item: a chest of its type's armor × the slot's share, or a shield's; × its quality. */
export function itemArmor(type: string, share: number, quality: Quality, level: number, shield: boolean): number {
  const q = I.armorQ[quality];
  if (shield) return Math.round(curve(I.shield, level) * q);
  const ab = (I.armor as Record<string, readonly [number, number]>)[type] ?? I.armor.Tissu;
  return Math.max(1, Math.round((ab[0] + ab[1] * level) * share * q));
}

/** Stat points a procedural item carries: per level × level × slot weight × its quality's gear factor. */
export const statBudget = (slotWeight: number, quality: Quality, level: number): number =>
  I.statsPerLevel * level * slotWeight * (CONFIG.gear.quality[quality] || 0);
