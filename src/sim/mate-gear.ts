import type { Content } from '../content/types.ts';
import { talentSetOf, type TalentSet } from './combat/mods.ts';
import { applyForm, heroUnit, passivesFor } from './combat/stats.ts';
import type { Form, Resolved, Unit } from './combat/types.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { canWear, bestSlot, dualWields, fitSlots, gearScore, isCosmetic, isUpgrade, valueFit, type Dressed, wearKey, wearLevel } from './items.ts';
import { hasNumbers, type ValueContext } from './item-value.ts';
import { fullGreenGs } from './levels.ts';
import { instantiate } from './loot-table.ts';
import { mateMastery, tagProduct } from './mastery.ts';
import { fnv1a, Rng } from './rng.ts';
import { curve } from './scale.ts';
import { npcTalents, type Talents } from './talents.ts';
import type { ClassId, Gear, GuildMember, Item, Mate, Player, Role, SlotKey, Trait } from './types.ts';
import { SLOTS } from './types.ts';

/*
 * The gear of the people who aren't the hero: a stranger, a guild member, an enemy player wears real items of the
 * world, picked from what a person of their class and role can get (the loot tables and the quest rewards), and goes through the
 * same computation as the hero (combat/stats.ts heroUnit). Pure and deterministic: a person's gear comes from their name,
 * class, role, level and gear share `k` alone (fnv1a and a private Rng, like hero.ts mateLook), never from a game stream, so
 * a replay gives the same people. Stored as item ids only: a random suffix is rolled from the name and the id, so it comes
 * back the same.
 */

const G = CONFIG.gear;
const M = G.mate;
const FITN = G.fit.needValue;
const GREEN = G.quality.green;

export type { Gear };

/** Who wears it: the name (their ID), class and role (their spec) and level. */
export interface Who {
  name: string;
  cls: ClassId;
  role: Role;
  level: number;
  /**
   * Their mastery (sim/mastery.ts) and tags: with a mastery, the per-person gear factor follows it (generateGear), and a member's
   * item-level target scales with it (standing). Absent, the factor is the name's own hash alone.
   */
  mastery?: number;
  traits?: readonly Trait[];
}

/** The ranged weapons a hunter's sheet uses (combat/stats.ts RANGED_KINDS): only the hunter shoots, so a thrown weapon (kind `thrown`) is not one. */
const SHOOTERS: ReadonlySet<string> = new Set(['bow', 'gun', 'crossbow']);

/** The places an item can be picked for: a slot, or a way to hold: a main hand (`one`), a two-hander (`two`), a second weapon (`off`), a shield or a held item. */
type Group = 'head' | 'neck' | 'shoulders' | 'back' | 'chest' | 'wrist' | 'hands' | 'waist' | 'legs' | 'feet' | 'ring' | 'trinket' | 'one' | 'two' | 'off' | 'shield' | 'held' | 'ranged';
const GROUPS: readonly Group[] = ['head', 'neck', 'shoulders', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet', 'ring', 'trinket', 'one', 'two', 'off', 'shield', 'held', 'ranged'];

/** An item a person can get, as the pick reads it. */
interface Entry {
  id: string;
  /** The level it is worn from: its wear level, else its item level (many low items have no `req`). */
  e: number;
  /** Item level × quality: what is compared to the person's target. */
  raw: number;
  /** ln(spec share) × fitPower: the pick leans to the items whose stats the spec weighs. */
  lfit: number;
}

type Pools = Record<Group, Entry[]>;

/**
 * The items a person can actually get: dropped by a table of the world or given by a quest. Once per content. A row's loot condition
 * (#168) is not read: the pools are one per content, class and role, while a side condition would make them one per side, and a person
 * (a stranger, a guild member, a PvP enemy) carries no side in `Who`; an item only the other side's rows drop stays in the pool
 * (it was there before the conditions, when every row counted). Left as it was, not guessed.
 */
const reachables = new WeakMap<Content, Set<string>>();

function reachable(content: Content): Set<string> {
  let out = reachables.get(content);
  if (out) return out;
  out = new Set<string>();
  for (const t of Object.values(content.lootTables)) {
    for (const r of t.rows ?? []) if (r.item && !r.quest) out.add(r.item);
    for (const grp of t.groups ?? []) for (const r of grp) if (r.item && !r.quest) out.add(r.item);
  }
  for (const z of content.zones) for (const q of z.quests) for (const id of [...(q.reward?.items ?? []), ...(q.reward?.choices ?? [])]) out.add(id);
  // The pieces a class's quest at an emissary gives for tokens (tier 3): a raider's tokens turn into them, so a person of the class can get them.
  for (const x of content.exchanges) out.add(x.reward);
  reachables.set(content, out);
  return out;
}

/** What a person wears: a piece that adds something to a sheet. */
const gear = (it: Item): boolean => !!it.slot && it.quality !== 'gray' && it.kind !== 'bag' && (it.stats.length > 0 || !!it.armor || !!it.dmg || !!it.combat || !!it.block);

function groupOf(it: Item, content: Content, cls: ClassId): Group | Group[] | null {
  switch (it.slot) {
    case 'ring': case 'ring2': return 'ring';
    case 'trinket': case 'trinket2': return 'trinket';
    case 'ranged': return 'ranged';
    case 'weapon':
      if (it.hand === 'two') return 'two';
      return it.hand === 'main' || !fitSlots(it, content, cls, CONFIG.levels.max).includes('offhand') ? 'one' : ['one', 'off'];
    case 'offhand':
      if (it.kind === 'shield') return 'shield';
      return it.hand === 'off' ? 'off' : 'held';
    case undefined: return null;
    // A person's cosmetic slots (a shirt, a tabard) are no pool: nothing is picked for them.
    case 'shirt': case 'tabard': return null;
    default: return it.slot;
  }
}

/** What an armor type under the class's heaviest costs the spec, as items.ts valueFit weighs it with everything a spec could weigh left out (1 for the heaviest). */
function armorFit(it: Item, content: Content, cls: ClassId, role: Role, level: number): number {
  return valueFit({ ...it, stats: [], combat: undefined, dmg: undefined, block: undefined }, content, cls, role, level);
}

/**
 * How well the piece suits the person's spec for the pool: its fit (items.ts valueFit: its worth, the stats and the equip effects times the spec's
 * weights, over a very good peer's) at the level it is worn from; a piece with nothing to weigh counts `statless` (a player takes the piece with
 * stats over plain armor of the same level).
 */
function poolFit(it: Item, content: Content, cls: ClassId, role: Role, level: number, wearAt: number): number {
  return hasNumbers(it) ? valueFit(it, content, cls, role, level, wearAt, false) : M.statless * armorFit(it, content, cls, role, level);
}

const pools = new WeakMap<Content, Map<string, Pools>>();

/**
 * The pools of a class in a role, by group, each sorted by the level it is worn from. Armor types follow the class's level (a
 * hunter's mail from 40), so there is one index a side of its `armorUp`. Built once per content and kept.
 */
function poolsOf(content: Content, cls: ClassId, role: Role, level: number, talents?: Talents): Pools {
  const up = content.classes[cls]?.hero?.armorUp?.level;
  const late = !!up && level >= up;
  // A talent that grants a weapon skill (Two-Handed Axes and Maces) widens the pools of those who hold it: one index a grant set.
  const key = `${cls}:${role}:${late ? 1 : 0}:${wearKey(content, talents)}`;
  let all = pools.get(content);
  if (!all) pools.set(content, (all = new Map()));
  let p = all.get(key);
  if (p) return p;
  p = Object.fromEntries(GROUPS.map((g) => [g, [] as Entry[]])) as unknown as Pools;
  // The level the index stands for: the armor type the class wears there (its heaviest from `armorUp`).
  const at = late ? up! : 1;
  // Off-hand weapons are drawn into the pools from the level Dual Wield is learned (their `wearLevel` keeps a younger person off them).
  // (It lifts `canWear`'s level for every item: an `armorUp` step below this level would be drawn too early or cut.)
  const dw = content.classes[cls]?.dualWield ?? 1;
  const seen = reachable(content);
  for (const [id, it] of Object.entries(content.items)) {
    if (!gear(it) || isCosmetic(it) || !seen.has(id) || !canWear(it, content, cls, Math.max(at, dw), talents)) continue;
    if (cls === 'Chasseur' && it.slot === 'ranged' && !SHOOTERS.has(it.kind)) continue;
    const g = groupOf(it, content, cls);
    if (!g) continue;
    const wl = wearLevel(it, content, cls, talents) ?? 0;
    const e = Math.max(1, wl, it.req ?? it.level);
    // (Wanted: a sensible Need's fit, weighed at the level the piece is worn from.)
    const fit = poolFit(it, content, cls, role, at, e);
    if ((hasNumbers(it) ? fit : armorFit(it, content, cls, role, at)) < FITN) continue;
    const entry: Entry = { id, e, raw: it.level * (G.quality[it.quality] || 0), lfit: M.fitPower * Math.log(Math.max(0.05, fit)) };
    for (const x of Array.isArray(g) ? g : [g]) p[x].push(entry);
  }
  for (const g of GROUPS) p[g].sort((a, b) => a.e - b.e || (a.id < b.id ? -1 : 1));
  all.set(key, p);
  return p;
}

/** The first index of `list` (sorted by `e`) whose `e` is above `level`. */
function upTo(list: readonly Entry[], level: number): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].e <= level) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** A person's gear share: the stranger's curve, kept in the bounds. */
export const clampK = (k: number): number => Math.min(M.kMax, Math.max(M.kMin, k));

/** The gear share of a stranger who has none of his own at that level (CONFIG.gear.mate.par). */
export const parK = (level: number): number => curve(M.par, level);

/**
 * One item for a slot: among the pool's items worn from a level in the band under the person's (wider while it holds none),
 * by closeness of their level × quality to the `target`, leaning to the fit. `not`: an id the other of a pair has.
 */
function choose(list: readonly Entry[], level: number, target: number, share: number, rng: Rng, not?: string): string | null {
  const hi = upTo(list, level);
  if (!hi) return null;
  // (Under a full doll the band widens: a person behind wears older items, not lesser ones of their level.)
  let width = Math.max(M.bandMin, Math.round((level * M.band) / Math.min(1, share) ** 2));
  let lo = 0;
  for (; ; width *= 2) {
    lo = level - width;
    let n = 0;
    for (let i = hi - 1; i >= 0 && list[i].e >= lo; i--) if (list[i].id !== not) n++;
    if (n || lo <= 0) break;
  }
  let first = hi;
  while (first > 0 && list[first - 1].e >= lo) first--;
  const sd = Math.max(1, M.sigma * target);
  let best = -Infinity;
  const logs: number[] = [];
  for (let i = first; i < hi; i++) {
    const z = (list[i].raw - target) / sd;
    const l = list[i].id === not ? -Infinity : -0.5 * z * z + list[i].lfit;
    logs.push(l);
    if (l > best) best = l;
  }
  if (best === -Infinity) return null;
  let total = 0;
  const w = logs.map((l) => {
    const x = Math.exp(l - best);
    total += x;
    return x;
  });
  let r = rng.next() * total;
  for (let i = 0; i < w.length; i++) {
    r -= w[i];
    if (r < 0) return list[first + i].id;
  }
  return list[hi - 1].id;
}

type Setup = 'two' | 'shield' | 'held' | 'dual';
const SETUPS: readonly Setup[] = ['two', 'shield', 'held', 'dual'];

const handsOf = (cls: ClassId, role: Role): ReadonlyArray<readonly [string, number]> => M.setups[cls]?.[role] ?? [['held', 1], ['two', 1]];

/**
 * What a person of this class and role wears, deterministic from their name and level: each slot aims at an item whose level
 * × quality is `k` × their own spread × their level, so `k` 1 is a full doll of greens of their level and 1.5 one of blues.
 * Hands by CONFIG.gear.mate.setups (a tank holds a shield, a hunter shoots, a rogue wields two); a slot nothing fits stays
 * empty (no trinket at level 10), a set always has a weapon.
 */
export function generateGear(content: Content, who: Who, k: number): Gear {
  const { cls, role } = who;
  const level = Math.max(1, Math.min(CONFIG.levels.max, Math.round(who.level)));
  const rng = new Rng(fnv1a(`${who.name}|${level}|${cls}|${role}`));
  // The name's own draw is always taken (the later picks of this Rng stay where they were); with a mastery, the skill takes a share
  // of it (CONFIG.mastery.gear), so a skilled stranger arrives better geared and the population's average stays put (the bell is
  // symmetric); a boosted tag then lifts the gear above what the skill earns, a reroll lowers it.
  const u = rng.next();
  let person = 1 + M.spread * (u * 2 - 1);
  if (who.mastery !== undefined) {
    const W = CONFIG.mastery.gear;
    const own = u * 2 - 1;
    const skill = Math.min(1, Math.max(-1, (who.mastery - 50) / W.span));
    person = (1 + M.spread * ((1 - W.weight) * own + W.weight * skill)) * tagProduct(who.traits ?? [], 'gear');
  }
  const share = clampK(k) * person * curve(M.mix[role], level);
  const target = share * level * GREEN;
  const p = poolsOf(content, cls, role, level, npcTalents(content, cls, role, who.name, level));
  const out: Gear = {};
  const put = (slot: SlotKey, group: Group, not?: string): void => {
    const id = choose(p[group], level, target, share, rng, not);
    if (id) out[slot] = id;
  };
  // The hands: the setup drawn by class and role, else the first of the others whose pools hold a weapon and a second hand.
  const drawn = rng.weighted(handsOf(cls, role), (x) => x[1])[0] as Setup;
  // (Two blades wait for Dual Wield: the draw stays, the setup falls to the next one.)
  const order = [drawn, ...SETUPS.filter((x) => x !== drawn)].filter((x) => x !== 'dual' || dualWields(content, cls, level));
  const hands = (s: Setup): [Group, Group | null] => [s === 'two' ? 'two' : 'one', s === 'shield' ? 'shield' : s === 'held' ? 'held' : s === 'dual' ? 'off' : null] as [Group, Group | null];
  const has = (g: Group | null): boolean => g === null || upTo(p[g], level) > 0;
  const setup = order.find((s) => hands(s).every(has)) ?? order.find((s) => has(hands(s)[0]));
  if (setup) {
    const [weapon, second] = hands(setup);
    put('weapon', weapon);
    if (second && has(second)) put('offhand', second);
  }
  if (!out.weapon) {
    const anyone = [...p.one, ...p.two].filter((e) => e.e <= level).sort((a, b) => a.e - b.e)[0];
    if (anyone) out.weapon = anyone.id;
  }
  if (p.ranged.length && upTo(p.ranged, level)) put('ranged', 'ranged');
  for (const slot of ['head', 'neck', 'shoulders', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet'] as const) put(slot, slot);
  put('ring', 'ring');
  put('ring2', 'ring', out.ring);
  put('trinket', 'trinket');
  put('trinket2', 'trinket', out.trinket);
  return out;
}

/** The worn items already made: a raid builds forty people a fight. */
const worn = new WeakMap<Content, Map<string, Item | null>>();

/** The item a person wears for an id: the world's, with the suffix their name and the id roll (the same every time). */
export function itemOf(content: Content, name: string, id: string): Item | null {
  let cache = worn.get(content);
  if (!cache) worn.set(content, (cache = new Map()));
  if (cache.size > 20_000) cache.clear();
  const key = `${name}|${id}`;
  let it = cache.get(key);
  if (it === undefined) {
    it = instantiate(content, id, new Rng(fnv1a(`${name}:${id}`)));
    cache.set(key, it);
  }
  return it;
}

/** A person's worn items from their gear: the world's items, each with the suffix its name and id roll (the same every time). */
export function wornItems(content: Content, who: Pick<Who, 'name'>, gear: Gear): Player['equipment'] {
  const out: Player['equipment'] = {};
  for (const slot of SLOTS) {
    const id = gear[slot];
    const it = id ? itemOf(content, who.name, id) : null;
    if (it) out[slot] = it;
  }
  return out;
}

/** A guild member's saved gear score (a stranger has none). */
export function gsOf(g: Game, m: Mate): number | null {
  if (!(m.guild || m.comp)) return null;
  return g.member(m.name)?.gs ?? null;
}

/** The gear share of a teammate: a member's score against a full green doll's at their level, a raid's stranger the raid's, else the par stranger's. */
export function kOf(g: Game, m: Mate, level: number): number {
  const gs = gsOf(g, m);
  if (gs != null) return gs / Math.max(1, fullGreenGs(level));
  return g.run?.raid ? CONFIG.raid.strangerGs : parK(level);
}

/**
 * A teammate's gear, made the first time a fight needs it (a dungeon stranger's level is only final by then). `k`: their gear
 * share when the caller knows it, else kOf.
 */
export function ensureGear(g: Game, m: Mate, k?: number): Gear {
  if (!m.gear) {
    // A member's gear is their own (saved, worn for good): a copy of it, never made again.
    const gm = m.guild || m.comp ? g.member(m.name) : undefined;
    if (gm) m.gear = { ...memberGear(g.content, gm) };
    else {
      const level = m.level ?? g.player.level;
      m.gear = generateGear(g.content, { name: m.name, cls: m.cls, role: m.role, level, mastery: mateMastery(g, m), traits: m.traits }, k ?? kOf(g, m, level));
    }
  }
  return m.gear;
}

/**
 * What a member's gear is, read without making it: the saved one, else what memberGear would generate, left unstored (the
 * member's `gear` and `gs` stay as they are). For a window that looks at a person and must leave the simulation alone.
 */
export function peekMemberGear(content: Content, m: GuildMember): Gear {
  if (m.gear && Object.keys(m.gear).length) return m.gear;
  return generateGear(content, whoOf(m), Number.isFinite(m.gs) ? m.gs / Math.max(1, fullGreenGs(m.level)) : parK(m.level));
}

/**
 * A teammate's gear as ensureGear would make it, read without storing it: their `gear` when set, a member's
 * own, else generated from the same inputs (their level now, `k`). Pure: nothing of the game or the mate changes, so an
 * inspect window can look at anyone whenever it likes. The result is not to be changed in place.
 */
export function peekGear(g: Game, m: Mate, k?: number): Gear {
  if (m.gear) return m.gear;
  const gm = m.guild || m.comp ? g.member(m.name) : undefined;
  if (gm) return peekMemberGear(g.content, gm);
  const level = m.level ?? g.player.level;
  return generateGear(g.content, { name: m.name, cls: m.cls, role: m.role, level, mastery: mateMastery(g, m), traits: m.traits }, k ?? kOf(g, m, level));
}

/**
 * The average item level of a gear: the mean of the worn items' levels over the slots filled, a two-hander counting for both
 * hands as the client's does. 0 for a person who wears nothing.
 */
export function averageItemLevel(content: Content, gear: Gear): number {
  let sum = 0;
  let n = 0;
  for (const slot of SLOTS) {
    const it = gear[slot] ? content.items[gear[slot]!] : undefined;
    if (!it) continue;
    sum += it.level;
    n++;
    if (slot === 'weapon' && it.hand === 'two' && !gear.offhand) {
      sum += it.level;
      n++;
    }
  }
  return n ? sum / n : 0;
}

/** Someone as the sheet sees them: their worn items on a Dressed. */
export const dressed = (content: Content, who: Who, gear: Gear): Dressed => ({ cls: who.cls, role: who.role, level: who.level, equipment: wornItems(content, who, gear), talents: whoTalents(content, who) });

/** The talents a person holds (`npcTalents`: the build their name, class, role and level give): what grants them a weapon skill. */
export const whoTalents = (content: Content, who: Who): Talents => npcTalents(content, who.cls, who.role, who.name, who.level);

/**
 * A stranger who won an item wears it from the next fight when it is made for their spec and better than what is in its
 * slot (items.ts bestSlot): their gear changes, nothing else. A procedural item (no id) is not a world item.
 */
export function wearIfBetter(g: Game, m: Mate, it: Item): boolean {
  if (!it.id || m.me || m.pet) return false;
  const level = m.level ?? g.player.level;
  return wearOn(g.content, { name: m.name, cls: m.cls, role: m.role, level }, ensureGear(g, m), it) !== null;
}

/**
 * Puts a world item on a person's gear (changed in place) when it is an upgrade for their spec at their level (items.ts
 * isUpgrade), in the slot where it gains the most (the weaker of a pair of rings or trinkets). A two-hander pushes the off hand
 * out, and an off hand pushes a two-hander out. Returns the slot, or null when nothing changed.
 */
export function wearOn(content: Content, who: Who, gear: Gear, it: Item, resist?: ValueContext['resist']): SlotKey | null {
  if (!it.id) return null;
  const person = dressed(content, who, gear);
  if (!isUpgrade(person, it, content, resist)) return null;
  const best = bestSlot(person, it, content, resist);
  if (!best) return null;
  gear[best.slot] = it.id;
  if (best.slot === 'weapon' && it.hand === 'two') delete gear.offhand;
  if (best.slot === 'offhand' && person.equipment.weapon?.hand === 'two') delete gear.weapon;
  return best.slot;
}

/* ---------- a member's gear: kept, scored, and kept on the curve ---------- */

const GG = CONFIG.guild.gear;

/** Who a member is for the gear's functions. */
const whoOf = (m: Pick<GuildMember, 'name' | 'cls' | 'role' | 'level' | 'mastery' | 'traits'>): Who => ({ name: m.name, cls: m.cls, role: m.role, level: m.level, mastery: m.mastery, traits: m.traits });

/** What a member's gear is worth now: the hero's scale (items.ts gearScore) at the member's level, in their spec. */
export const gearScoreOf = (content: Content, who: Who, gear: Gear): number => gearScore(dressed(content, who, gear), content);

/** A member's `gs` from what they wear and their level: call it whenever either changes. */
export function refreshGs(content: Content, m: GuildMember): void {
  if (m.gear) m.gs = gearScoreOf(content, whoOf(m), m.gear);
}

/**
 * A member's gear. One saved is kept (the ids the content lacks were dropped at hydration, player.ts runtimeMember); one without
 * (a hand-made save, a test's fixture) is generated from their name, class, role and level, at the share of the recommended score
 * their `gs` stands for, else the par stranger's of their level (parK); `gs` then follows it.
 */
export function memberGear(content: Content, m: GuildMember): Gear {
  if (!m.gear || !Object.keys(m.gear).length) {
    m.gear = generateGear(content, whoOf(m), Number.isFinite(m.gs) ? m.gs / Math.max(1, fullGreenGs(m.level)) : parK(m.level));
    refreshGs(content, m);
  }
  return m.gear;
}

/** The gear share a member's curve aims at, at a level: the par stranger's (parK), × CONFIG.guild.gear.ahead. */
export const targetK = (level: number): number => clampK(parK(level) * GG.ahead);

/** Where a member stands on the curve, in the units generateGear aims at (an item's level × quality). */
export interface Standing {
  /** The average level × quality over the slots they could fill (an empty one counts 0). */
  avg: number;
  /** What the curve asks at their level, for their role (a person with no spread). */
  target: number;
  /** The gear share behind the target (k × mix), what the picks widen their band by. */
  share: number;
  /** The slots they could fill, the lowest first (an empty one first): the first is the one to improve. */
  slots: Array<{ slot: SlotKey; group: Group; raw: number }>;
}

/** The slots a find can fill, in the order a tie goes by. */
const FIND_SLOTS: readonly SlotKey[] = ['head', 'neck', 'shoulders', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet', 'ring', 'ring2', 'trinket', 'trinket2', 'weapon', 'offhand', 'ranged'];

const rawOf = (content: Content, id: string | undefined): number => {
  const it = id ? content.items[id] : undefined;
  return it ? it.level * (G.quality[it.quality] || 0) : 0;
};

/** The pool a slot is picked from, given what is worn there. */
function groupOfSlot(content: Content, gear: Gear, slot: SlotKey): Group | null {
  const worn = gear[slot] ? content.items[gear[slot]!] : undefined;
  switch (slot) {
    case 'ring2': return 'ring';
    case 'trinket2': return 'trinket';
    case 'weapon': return worn?.hand === 'two' ? 'two' : 'one';
    case 'offhand':
      if (!worn) return null;
      return worn.kind === 'shield' ? 'shield' : worn.slot === 'weapon' || worn.hand === 'off' ? 'off' : 'held';
    case 'shirt': case 'tabard': return null;
    default: return slot;
  }
}

/** Where a member stands against their curve (CONFIG.guild.gear) and which slot to improve. */
export function standing(content: Content, who: Who, gear: Gear): Standing {
  const level = Math.max(1, Math.min(CONFIG.levels.max, Math.round(who.level)));
  const p = poolsOf(content, who.cls, who.role, level, whoTalents(content, who));
  // A skilled member aims higher (CONFIG.mastery.find.target), a poor one lower.
  const aim = who.mastery === undefined ? 1 : 1 + (CONFIG.mastery.find.target * (who.mastery - 50)) / 50;
  const share = targetK(level) * aim * curve(M.mix[who.role], level);
  let sum = 0;
  let n = 0;
  const slots: Standing['slots'] = [];
  for (const slot of FIND_SLOTS) {
    const group = groupOfSlot(content, gear, slot);
    if (!group) continue;
    const raw = rawOf(content, gear[slot]);
    // Counts when worn, or when the pool holds something for their level (an empty one is a slot to fill).
    if (!gear[slot] && !upTo(p[group], level)) continue;
    sum += raw;
    n++;
    slots.push({ slot, group, raw });
  }
  slots.sort((a, b) => a.raw - b.raw);
  return { avg: n ? sum / n : 0, target: share * level * GREEN, share, slots };
}

/** The pools without their purples (the road gives blues at best; the epics are the raid's), once per pool. */
const unpurple = new WeakMap<readonly Entry[], Entry[]>();

function noPurple(content: Content, list: Entry[]): Entry[] {
  let out = unpurple.get(list);
  if (!out) unpurple.set(list, (out = list.filter((e) => content.items[e.id]?.quality !== 'purple')));
  return out;
}

/**
 * An item a member finds on the road: from the pool of their class, role and level, no purple, aimed at the curve's target, for
 * their weakest slot, else the next weakest where the pool holds an upgrade (a slot whose pool has nothing better than what is
 * worn never holds the finds back); one number of `rng` a slot tried. Null when no slot has one. They wear it (wearOn).
 */
export function findGear(content: Content, who: Who, gear: Gear, rng: Rng): Item | null {
  const st = standing(content, who, gear);
  const level = Math.max(1, Math.min(CONFIG.levels.max, Math.round(who.level)));
  const p = poolsOf(content, who.cls, who.role, level, whoTalents(content, who));
  const person = dressed(content, who, gear);
  for (const { slot, group } of st.slots) {
    const other = slot === 'ring2' ? gear.ring : slot === 'ring' ? gear.ring2 : slot === 'trinket2' ? gear.trinket : slot === 'trinket' ? gear.trinket2 : undefined;
    const id = choose(noPurple(content, p[group]), level, st.target, st.share, rng, other);
    const it = id ? itemOf(content, who.name, id) : null;
    if (it && isUpgrade(person, it, content)) return it;
  }
  return null;
}

/** A member's place against the curve, from their saved gear. */
export const memberStanding = (content: Content, m: GuildMember): Standing => standing(content, whoOf(m), memberGear(content, m));

/** The fields of a person the unit builder reads. */
export interface PersonInit extends Who {
  race: string;
  rotation: Resolved[];
  /** The unit's id (default: the name). */
  id?: string;
  side?: 'party' | 'foe';
  hp?: number;
  mana?: number;
  /** The compiled talents of the person (default: the build their name gives, `npcTalents`); null: none at all (the engine's formula tests). */
  talentSet?: TalentSet | null;
}

/** A person's unit: the hero's own build (combat/stats.ts heroUnit) from the items they wear, as a teammate or an enemy player. */
export function personUnit(content: Content, p: PersonInit, gear: Gear): Unit {
  // The person holds the build their name gives; their pet, totems and spells follow through the unit.
  const set = p.talentSet === null ? undefined : p.talentSet ?? talentSetOf(content, p.cls, npcTalents(content, p.cls, p.role, p.name, p.level));
  return heroUnit(content, { name: p.name, cls: p.cls, race: p.race, level: p.level, equipment: wornItems(content, p, gear) }, { role: p.role }, p.rotation, {
    id: p.id ?? p.name, side: p.side ?? 'party', kind: 'mate', hp: p.hp, mana: p.mana, ...(set ? { talentSet: set } : {}),
  });
}

/** A person's life at a level, from their real sheet: the HUD's estimate of a teammate's life, which agrees with the fight. */
export function mateLife(content: Content, m: Pick<Mate, 'name' | 'cls' | 'race' | 'role'> & { gear?: Gear }, level: number): number {
  const who: Who = { name: m.name, cls: m.cls, role: m.role, level };
  const gear = m.gear ?? generateGear(content, who, parK(level));
  return personUnit(content, { ...who, race: m.race, rotation: [] }, gear).stats.hpMax;
}

/**
 * The hero as their sheet and their talents make them, out of any posture or form: what the character sheet and the player frame read (the
 * life, the mana, the armor and the five stats, a talent's passives in them), the same build as the fight's unit. `talents` false: the same
 * without a talent, to say what they add. `form`: the form the fight's unit is in (a druid's bear: its passives, a talent's `forms`, count in the
 * life), for the player frame during a fight; the sheet keeps the default, none.
 */
export function heroShown(content: Content, p: Player, talents = true, form: Form = 'none'): Unit {
  const u = heroUnit(content, p, { role: p.role }, [], talents ? { talentSet: talentSetOf(content, p.cls, p.talents) } : {});
  if (form !== 'none') applyForm(u, form, passivesFor(content, form, p.level));
  return u;
}

/** Anyone's life in the hero's group: the hero's own, a pet's, a teammate's at their own level (a carry's, a member's) or the hero's. */
export function lifeOf(content: Content, p: Player, m: Mate, form: Form = 'none'): number {
  // The hero's life is their fight unit's (the sheet's, then their talents' passives, then the form they fight in), as a teammate's is.
  if (m.me || m.pet) {
    const life = heroShown(content, p, true, m.me ? form : 'none').stats.hpMax;
    return m.me ? life : Math.round(life * CONFIG.pet.life);
  }
  return mateLife(content, m, m.level ?? p.level);
}
