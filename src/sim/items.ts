import { ARMOR_TYPES, type Content, type SpecDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { itemValue, hasNumbers, wornHit, type ValueContext } from './item-value.ts';
import { zoneGs, type Band } from './levels.ts';
import { fnv1a, type Rng } from './rng.ts';
import { broken, itemArmor, itemPrice, STAT_OF, statBudget } from './scale.ts';
import type { Talents } from './talents.ts';
import type { ClassId, Hand, Item, ItemKind, Player, Quality, Role, SlotKey } from './types.ts';
import { COSMETIC_SLOTS, SLOTS } from './types.ts';

const Q = CONFIG.gear.quality;
const W = CONFIG.gear.slotWeight;
const FIT = CONFIG.gear.fit;

/** Where an item drops: its level range and the name suffixes. */
export interface ItemSource {
  minLevel: number;
  maxLevel: number;
  itemSuffixes: readonly string[];
}

/** A shirt or a tabard: worn and drawn on the doll, never scored (no stats, no gear score, never an upgrade, never Needed). */
export const isCosmetic = (it: Item | null | undefined): boolean => !!it?.slot && COSMETIC_SLOTS.includes(it.slot);

const twoHanded = (it: Item | null | undefined): boolean => !!it && it.slot === 'weapon' && it.hand === 'two';

/**
 * Item score = level × quality × slot weight (a two-hander weighs `twoHand`), the item whole. Grays and slotless items
 * score 0. What it is worth to wear: the upgrades compare it (a broken item is repaired, not thrown away).
 */
export function itemScore(it: Item | null | undefined): number {
  if (!it || it.quality === 'gray' || !it.slot || isCosmetic(it)) return 0;
  const m = Q[it.quality] || 1;
  return Math.round(it.level * m * (twoHanded(it) ? CONFIG.gear.twoHand : W[it.slot]));
}

/**
 * Classic's item level: the number the client's tooltip and the addons that average a character's gear read (the dump's
 * `ItemLevel`, which already carries the quality: a blue is worth more than a green of the same level). A two-hander counts
 * for both hands, as the client's average counts it. Grays and slotless items count 0.
 */
export function itemLevelOf(it: Item | null | undefined): number {
  if (!it || it.quality === 'gray' || !it.slot || isCosmetic(it)) return 0;
  return it.level * (twoHanded(it) ? 2 : 1);
}

/** What an item adds to the gear score now: its score, 0 once broken (dead weight until the Forge repairs it). */
export const score = (it: Item | null | undefined): number => (broken(it) ? 0 : itemScore(it));

/** What the gear rules need of someone: the hero, or a person wearing generated gear (sim/mate-gear.ts). */
export type Dressed = Pick<Player, 'cls' | 'level' | 'equipment'> & {
  role: Role;
  /** Their talents (the hero's own, a person's `npcTalents`): a talent may grant a weapon skill (`wearGrants`). Absent: none. */
  talents?: Talents;
};

/* ---------- weapon skills the talents grant ---------- */

/** A talent that grants a weapon skill (a `wear` effect): the talent's id, the item kinds and the grip. */
interface WearTalent {
  id: number;
  kinds: readonly string[];
  hand: Hand;
}

const wearTalents = new WeakMap<Content, readonly WearTalent[]>();

/** The world's talents that grant a weapon skill, once per content (one in Classic's data: Two-Handed Axes and Maces). */
function wearTalentsOf(content: Content): readonly WearTalent[] {
  let out = wearTalents.get(content);
  if (!out) {
    out = Object.values(content.talents ?? {}).flatMap((t) => t.fx.flatMap((f) => (f.k === 'wear' ? [{ id: t.id, kinds: f.kinds, hand: f.hand }] : [])));
    wearTalents.set(content, out);
  }
  return out;
}

/** The talent that lets its owner wield this item though its class isn't one it is made for, or null: none held, or it grants nothing for it. */
export function wearGrant(it: Item, content: Content, talents: Talents | undefined): number | null {
  if (!talents) return null;
  for (const w of wearTalentsOf(content)) if ((talents[w.id] ?? 0) > 0 && w.hand === it.hand && w.kinds.includes(it.kind)) return w.id;
  return null;
}

/**
 * The talent of the class's tree that would let it wield this item (it grants its kind and grip), or null: for the tooltip to say
 * « Requiert le talent … » on a piece the class lacks only the skill for.
 */
export function wearTalentFor(it: Item, content: Content, cls: ClassId): { id: number; name: string } | null {
  for (const w of wearTalentsOf(content)) {
    const def = content.talents[w.id];
    if (def && w.hand === it.hand && w.kinds.includes(it.kind) && content.talentTabs.find((t) => t.id === def.tab)?.cls === cls) return { id: w.id, name: def.name };
  }
  return null;
}

/** A key naming which weapon-skill talents a set holds (empty for none): what a cache keyed by class and role adds to stay right. */
export const wearKey = (content: Content, talents: Talents | undefined): string => (talents ? wearTalentsOf(content).filter((w) => (talents[w.id] ?? 0) > 0).map((w) => w.id).join(',') : '');

/**
 * The gear score for a role (default: the hero's spec): the worn items' fit scores at the hero's level (a broken one counts 0).
 * What the fights, the wipes and the refusals read, so the same gear is worth more to the spec it suits.
 */
export const gearScore = (p: Dressed, content: Content, role: Role = p.role): number =>
  SLOTS.reduce((s, k) => s + (broken(p.equipment[k]) ? 0 : fitScore(p.equipment[k], content, p.cls, role, p.level)), 0);
/** What a gear score is worth to a hero of that level: 1 + GS / (perLevel × level). */
export const gearKOf = (gs: number, level: number): number => 1 + gs / (CONFIG.gear.perLevel * Math.max(1, level));
export const gearK = (p: Dressed, content: Content, role: Role = p.role): number => gearKOf(gearScore(p, content, role), p.level);

/**
 * How much harder the monsters of a band hit the hero than they would with its recommended gear: the ratio of the
 * two gearK, less 1 (« les monstres frapperont +33 % »; negative when the hero is better geared).
 */
export const gearDamageVs = (p: Dressed, z: Band, content: Content): number => gearKOf(zoneGs(z), p.level) / gearK(p, content) - 1;

/** Made for the class (`use`): a sensible Need, an upgrade that counts. canWear says whether it can be worn at all. */
export const usableBy = (it: Item, cls: ClassId): boolean => it.use.includes(cls);

export const armorRank = (type: string | undefined): number => (ARMOR_TYPES as readonly string[]).indexOf(type ?? '');

/** The rank (ARMOR_TYPES) of the heaviest armor a class wears at that level, its `armorUp` included from its level; -1 for none. */
export function armorCap(content: Content, cls: ClassId, level: number): number {
  const def = content.classes[cls]?.hero;
  const up = def?.armorUp && level >= def.armorUp.level ? armorRank(def.armorUp.armor) : -1;
  return Math.max(armorRank(def?.armor), up);
}

/**
 * Whether a class of that level can wear it, the genre's rule (the item's `req` aside): never past a class lock (`only`);
 * armor of the class's type or a lighter one (cloth < leather < mail < plate: a druid wears leather and cloth, a hunter
 * mail from 40, `armorUp`); a held-in-off-hand item, anyone; the rest (weapons, shields, relics, jewelry), the classes
 * it is made for, which follow Classic's weapon skills, and the ones a talent grants (`talents`: Two-Handed Axes and Maces). It
 * must fit a slot too: an off-hand weapon needs dual wield.
 */
export function canWear(it: Item, content: Content, cls: ClassId, level: number, talents?: Talents): boolean {
  if (!it.slot || (it.only && !it.only.includes(cls)) || !fitSlots(it, content, cls).length) return false;
  const rank = armorRank(it.type);
  if (rank >= 0) {
    return rank <= armorCap(content, cls, level);
  }
  return it.kind === 'offhand' || it.use.includes(cls) || wearGrant(it, content, talents) !== null;
}

/**
 * The hero level from which a class can wear it: its `req`, or the level the class learns its armor (a hunter's mail at
 * 40). Null when the class never can.
 */
export function wearLevel(it: Item, content: Content, cls: ClassId, talents?: Talents): number | null {
  if (!canWear(it, content, cls, CONFIG.levels.max, talents)) return null;
  const up = content.classes[cls]?.hero?.armorUp;
  return Math.max(it.req ?? 0, up && !canWear(it, content, cls, up.level - 1, talents) ? up.level : 0);
}

/** What an item is worth to a class in a role at a level, the sum of its stats and equip effects times the spec's weights (item-value.ts itemValue). */
export const worth = (it: Item | null | undefined, cls: ClassId, role: Role, level: number, ctx?: ValueContext): number =>
  it && !isCosmetic(it) ? itemValue(it, cls, role, level, ctx) : 0;

/** The slots of the doll that count in the group an item's worth is compared in (a ring is a ring, a two-hander is its own): the key of its peers. */
function peerGroup(it: Item): string {
  const slot = it.slot === 'ring2' ? 'ring' : it.slot === 'trinket2' ? 'trinket' : it.slot;
  return `${slot}${it.hand === 'two' ? ':2h' : ''}${it.kind === 'shield' ? ':shield' : ''}`;
}

const peerIndex = new WeakMap<Content, Map<string, Item[]>>();
const peerRefs = new Map<string, number>();
/** A peer group's items a class can wear (at the top level), by item level: built once per content, class and group. */
const wearablePeers = new WeakMap<Content, Map<string, Item[]>>();
/** Each wearable peer's worth over its item level, to a class in a role, by the level weighed at, in the order of `wearablePeers` (NaN: not valued yet). */
const peerRatios = new WeakMap<Content, Map<string, Map<number, Float64Array>>>();

/** The world's wearable items by peer group (every slot of the doll), each group by item level. */
function peersOf(content: Content): Map<string, Item[]> {
  let idx = peerIndex.get(content);
  if (idx) return idx;
  idx = new Map();
  // The PvP gear (the world's `pvp` section, issue #237) is in `items` and nobody can get it yet: it stays out of the peers,
  // or a piece's worth would be read against gear no source gives. Issue #243 decides when it joins them.
  const pvp = new Set<string>();
  for (const g of content.pvp?.rankGoods ?? []) pvp.add(g.item);
  for (const f of Object.values(content.pvp?.factions ?? {})) for (const g of f.goods) pvp.add(g.item);
  for (const [id, it] of Object.entries(content.items)) {
    if (pvp.has(id)) continue;
    if (!it.slot || isCosmetic(it) || it.quality === 'gray' || it.quality === 'white' && !it.stats.length) continue;
    const k = peerGroup(it);
    if (!idx.has(k)) idx.set(k, []);
    idx.get(k)!.push(it);
  }
  for (const l of idx.values()) l.sort((a, b) => a.level - b.level);
  peerIndex.set(content, idx);
  return idx;
}

/**
 * What a very good piece of its kind is worth to the spec: the 85th percentile of the worth of the world's items of the same slot, within
 * three item levels of it, that the class can wear, each scaled to the item's level (a budget grows with it). An item's fit is its worth over this (the reference moves with the level, as the budgets do).
 */
function peerRef(it: Item, content: Content, cls: ClassId, role: Role, level: number): number {
  const key = `${cls}:${role}:${peerGroup(it)}:${it.level}:${Math.round(level)}`;
  const known = peerRefs.get(key);
  if (known !== undefined) return known;
  if (peerRefs.size > 50_000) peerRefs.clear();
  // (The same items and values as filtering the whole group each time: the class's wearable peers are kept by item level, the window found by halving,
  // and each peer's worth kept by class, role and level; peerRef runs for every new item level a person's gear meets, and was most of making a person.)
  let byCls = wearablePeers.get(content);
  if (!byCls) wearablePeers.set(content, (byCls = new Map()));
  const gk = `${cls}:${peerGroup(it)}`;
  let wearable = byCls.get(gk);
  if (!wearable) byCls.set(gk, (wearable = (peersOf(content).get(peerGroup(it)) ?? []).filter((x) => canWear(x, content, cls, CONFIG.levels.max))));
  let lo = 0;
  let hi = wearable.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (wearable[mid].level < it.level - 3) lo = mid + 1;
    else hi = mid;
  }
  let byRole = peerRatios.get(content);
  if (!byRole) peerRatios.set(content, (byRole = new Map()));
  const rk = `${gk}:${role}`;
  let byLevel = byRole.get(rk);
  if (!byLevel) byRole.set(rk, (byLevel = new Map()));
  let ratios = byLevel.get(Math.round(level));
  if (!ratios) byLevel.set(Math.round(level), (ratios = new Float64Array(wearable.length).fill(NaN)));
  const vals: number[] = [];
  for (let i = lo; i < wearable.length && wearable[i].level <= it.level + 3; i++) {
    if (Number.isNaN(ratios[i])) ratios[i] = itemValue(wearable[i], cls, role, level) / Math.max(1, wearable[i].level);
    vals.push(ratios[i] * it.level);
  }
  vals.sort((a, b) => a - b);
  const ref = vals.length ? vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.85))] : 0;
  peerRefs.set(key, ref);
  return ref;
}

/**
 * How well an item suits a class playing a role, in about [0.35, 1] (CONFIG.gear.fit): the share of its stat points the
 * spec weighs (base.json `specs`), whole from `full`, times what an armor type lighter than the class's heaviest costs the
 * spec. A stat-less piece is whole, `bare` when it is of a lighter armor type (a robe isn't a warrior's). 1 without a spec.
 */
export function roleFit(it: Item, content: Content, cls: ClassId, role: Role, level: number): number {
  const spec: SpecDef | undefined = content.classes[cls]?.hero?.specs?.[role];
  if (!spec) return 1;
  const rank = armorRank(it.type);
  const steps = rank >= 0 ? Math.max(0, armorCap(content, cls, level) - rank) : 0;
  const total = it.stats.reduce((n, s) => n + s.v, 0);
  let fit = steps > 0 ? FIT.bare : 1;
  if (total > 0) {
    const share = it.stats.reduce((n, s) => n + s.v * (spec.stats[STAT_OF[s.stat]] ?? 0), 0) / total;
    fit = Math.min(1, Math.max(FIT.min, share / FIT.full));
  }
  return fit * (1 - spec.armor * FIT.armorStep * steps);
}

/**
 * How well an item suits a class playing a role by what it is WORTH, in [0, 1] (the upgrade rule's, `wants`, the people's pools; the gear score
 * keeps `roleFit`'s stat share): its worth (itemValue: the stats and the equip effects times the spec's weights,
 * `worth`) over a very good peer's (peerRef), times what an armor type lighter than the class's heaviest costs the spec. The weights are the level's
 * (the wearer's, or the one the item is worn from when higher: `weighAt`); `whole` false lets a piece better than a very good peer pass 1 (the pools
 * of mate-gear.ts weigh them so). A piece with nothing a spec could weigh (a plain white armor) is
 * whole, `bare` when it is of a lighter armor type (a robe isn't a warrior's). 1 without a spec.
 */
export function valueFit(it: Item, content: Content, cls: ClassId, role: Role, level: number, weighAt: number = Math.max(level, it.req ?? 0), whole = true): number {
  const spec: SpecDef | undefined = content.classes[cls]?.hero?.specs?.[role];
  if (!spec) return 1;
  const rank = armorRank(it.type);
  const steps = rank >= 0 ? Math.max(0, armorCap(content, cls, level) - rank) : 0;
  let fit = steps > 0 ? FIT.bare : 1;
  if (hasNumbers(it)) {
    const ref = peerRef(it, content, cls, role, weighAt);
    const ratio = ref > 0 ? Math.max(0, worth(it, cls, role, weighAt) / ref) : 1;
    fit = whole ? Math.min(1, ratio) : ratio;
  }
  return fit * (1 - spec.armor * FIT.armorStep * steps);
}

/** What an item is worth to a class in a role in the score the fights read: its item score times its stat-share fit (roleFit). */
export const fitScore = (it: Item | null | undefined, content: Content, cls: ClassId, role: Role, level: number): number =>
  it ? Math.round(itemScore(it) * roleFit(it, content, cls, role, level)) : 0;

/** Whether a class in a role wants it: it can wear it at that level and its worth fit (valueFit) is a sensible Need's (CONFIG.gear.fit.need). */
export const wants = (it: Item, content: Content, cls: ClassId, role: Role, level: number, talents?: Talents, weighAt?: number): boolean =>
  canWear(it, content, cls, level, talents) && valueFit(it, content, cls, role, level, weighAt, false) >= FIT.needValue;

/** The slots an item can go in, for a class: pairs of rings and trinkets, the off hand with dual wield. */
export function fitSlots(it: Item, content: Content, cls: ClassId): SlotKey[] {
  const dual = !!content.classes[cls]?.dualWield;
  switch (it.slot) {
    case undefined:
      return [];
    case 'ring':
    case 'ring2':
      return ['ring', 'ring2'];
    case 'trinket':
    case 'trinket2':
      return ['trinket', 'trinket2'];
    case 'weapon':
      return it.hand === 'two' || it.hand === 'main' || !dual ? ['weapon'] : ['weapon', 'offhand'];
    case 'offhand':
      return it.hand === 'off' && !dual ? [] : ['offhand'];
    default:
      return [it.slot];
  }
}

/** What the hero's spec loses by putting `it` in `slot`: the worth of what is there, plus what a two-hander pushes out (whole: worn items get repaired). `ctx`: the hit of the gear that stays. */
function displaced(p: Dressed, it: Item, slot: SlotKey, ctx: ValueContext): number {
  const eq = p.equipment;
  const own = (w: Item | undefined) => worth(w, p.cls, p.role, p.level, ctx);
  let lost = own(eq[slot]);
  if (slot === 'weapon' && it.hand === 'two') lost += own(eq.offhand);
  if (slot === 'offhand' && twoHanded(eq.weapon)) lost += own(eq.weapon);
  return lost;
}

/**
 * A tank of a class that holds a shield (a warrior or a paladin: `CONFIG.gear.mate.setups`, a tank whose hands are a shield and nothing
 * else) keeps it, as Classic's tanks do: a one-hander and a shield. The tank's weights count threat (`wdps`) and not survival, so a
 * two-hander's damage would beat the shield's armor and block on paper; the pair is what is compared, and the shield's side wins by
 * rule: a two-hander is never worn by such a tank (a druid tank, whose setup has no shield, holds a staff in Bear Form and is not concerned).
 */
export function holdsShield(cls: ClassId, role: Role): boolean {
  const hands = CONFIG.gear.mate.setups[cls]?.[role];
  return role === 'tank' && !!hands?.length && hands.every(([h]) => h === 'shield');
}

/**
 * The slot where `it` gains the most worth (itemValue: Pawn's sum) for the hero's spec, and that gain (negative when it is worse), the hit
 * of the gear that stays counted under the cap. Null when the class can't wear it (canWear: armor type, class lock, weapon skills), it has no slot,
 * or the hero's level is too low.
 */
export function bestSlot(p: Dressed, it: Item, content: Content, resist?: ValueContext['resist'], locked?: readonly SlotKey[]): { slot: SlotKey; gain: number } | null {
  if (!canWear(it, content, p.cls, p.level, p.talents) || p.level < (it.req ?? 0)) return null;
  if (it.hand === 'two' && holdsShield(p.cls, p.role)) return null;
  let best: { slot: SlotKey; gain: number } | null = null;
  for (const slot of fitSlots(it, content, p.cls)) {
    if (locked?.includes(slot)) continue;
    const out: string[] = [slot];
    if (slot === 'weapon' && it.hand === 'two') out.push('offhand');
    const ctx = resist ? { ...wornHit(p.equipment, out), resist } : wornHit(p.equipment, out);
    const gain = worth(it, p.cls, p.role, p.level, ctx) - displaced(p, it, slot, ctx);
    if (!best || gain > best.gain) best = { slot, gain };
  }
  return best;
}

/**
 * Wanted by the hero's spec at their level (`wants`) and a better fit score than what it would replace. A piece the hero
 * can wear but that doesn't suit the spec (a Holy paladin's Strength plate) is never an upgrade; they can still put it on.
 * Nor is an off-hand piece that would take a two-hander's place: however good its score, it leaves the main hand empty and the hero
 * fighting with their fists. `locked`: slots the pick leaves alone (the worn commission, player.ts autoLocked).
 */
export function isUpgrade(p: Dressed, it: Item, content: Content, resist?: ValueContext['resist'], locked?: readonly SlotKey[]): boolean {
  const at = bestSlot(p, it, content, resist, locked);
  return wants(it, content, p.cls, p.role, p.level, p.talents) && (at?.gain ?? 0) > 0 && !(at?.slot === 'offhand' && twoHanded(p.equipment.weapon));
}

/**
 * It goes in an empty slot without pushing anything out: better than nothing, whatever the spec thinks of it, as a player does
 * at level 10. A gray piece isn't: those go to the innkeeper. A shirt or a tabard dresses an empty cosmetic slot too, and
 * never replaces what is worn there.
 */
export function fillsSlot(p: Dressed, it: Item, content: Content): boolean {
  if ((it.quality === 'gray' && !isCosmetic(it)) || !canWear(it, content, p.cls, p.level, p.talents) || p.level < (it.req ?? 0)) return false;
  const eq = p.equipment;
  return fitSlots(it, content, p.cls).some((slot) => !eq[slot] && !(slot === 'offhand' && twoHanded(eq.weapon)) && !(slot === 'weapon' && it.hand === 'two' && (eq.offhand || holdsShield(p.cls, p.role))));
}

/** How a stat budget splits over 1, 2 or 3 stats. */
const SPLIT: Record<number, readonly number[]> = { 1: [1], 2: [0.6, 0.4], 3: [0.45, 0.3, 0.25] };

/** The qualities a procedural item can have (vendor trash is always the world's own). */
export type GearQuality = Exclude<Quality, 'gray'>;

/** What a procedural item's durability is looked up by in the world's `durability.proc`: its quality, slot, kind, type (« Mailles », « Épée »…) and grip. */
export const durabilityKey = (quality: Quality, slot: SlotKey, kind: ItemKind, type?: string, hand?: Hand): string => `${quality}:${slot}:${kind}:${type ?? ''}:${hand ?? ''}`;

/**
 * Gives a procedural item the durability the world's items of its kind have (`durability.proc`: the median points and the most common repair column); a kind the world has none of is an error.
 */
export function giveDurability(content: Content, it: Item): Item {
  const key = durabilityKey(it.quality, it.slot!, it.kind, it.type, it.hand);
  const d = content.durability.proc[key];
  if (!d) throw new Error(`the world has no durability for ${key} (${it.name})`);
  if (d.maxDur > 0) {
    it.maxDur = d.maxDur;
    it.dcost = d.dcost;
  }
  return it;
}

/**
 * A procedural item of a source's level, on the genre's curves (scale.ts): a weapon's damage by level and quality at its
 * base's speed, armor by type and slot, a stat budget by slot and quality, a sell price by slot, quality and level. The
 * group's bonus (run.ts primeItem) and the faction's item (reputation.ts factionItem) make them when the loot tables
 * give nothing fitting; given a `spec`, the stats it weighs most are the ones drawn.
 */
export function makeItem(rng: Rng, content: Content, quality: GearQuality, src: ItemSource, spec?: SpecDef): Item {
  const lv = src.maxLevel;
  const b = rng.pick(content.itemBases);
  const m = Q[quality];
  const two = b.slot === 'weapon' && b.hand === 'two';
  const it: Item = {
    name: '',
    quality,
    kind: b.kind,
    slot: b.slot,
    use: [...b.use],
    level: Math.min(src.maxLevel, src.minLevel + 2),
    price: itemPrice(b.slot, two, quality, lv),
    stats: [],
  };
  if (b.hand) it.hand = b.hand;
  if (b.typeLabel) it.type = b.typeLabel;
  giveDurability(content, it);
  if (b.weapon) {
    // The damage follows the speed, so the DPS stays the level's and quality's.
    const ref = b.weapon > 1 ? 3.2 : 2.4;
    const speed = b.speed ?? ref;
    const min = Math.max(1, Math.round(((lv * 1.05 * m * b.weapon) * speed) / ref));
    it.dmg = { min, max: Math.max(min + 1, Math.round(min * 1.6)), speed };
  }
  if (b.armor) it.armor = itemArmor(b.typeLabel, b.armor, quality, lv, b.kind === 'shield');
  const count = quality === 'green' || quality === 'white' ? 1 + (rng.chance(0.4) ? 1 : 0) : 2 + (rng.chance(0.5) ? 1 : 0);
  const pool = rng.shuffle(b.stats);
  // Made for a spec: the stats it weighs most come first (the shuffle keeps the ties and the draws the same).
  if (spec) pool.sort((a, c) => (spec.stats[STAT_OF[c]] ?? 0) - (spec.stats[STAT_OF[a]] ?? 0));
  const n = Math.min(count, pool.length);
  const budget = statBudget(two ? CONFIG.gear.twoHand : W[b.slot], quality, lv);
  for (let i = 0; i < n; i++) it.stats.push({ stat: pool[i], v: Math.max(1, Math.round(budget * SPLIT[n][i] + rng.next() - 0.5)) });
  it.name = `${b.name} ${rng.pick(src.itemSuffixes)}`;
  // A wand's school comes from its name's hash: no draw, so the streams stay as they were, and the saved name keeps it.
  if (b.schools?.length && it.dmg) it.dmg.school = b.schools[fnv1a(`school:${it.name}`) % b.schools.length];
  if (quality === 'purple') it.effect = rng.pick(content.equipEffects);
  return it;
}
