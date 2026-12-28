import { tr } from '../i18n/index.ts';
import { savedName } from './loot-table.ts';
import { initCrafts } from './artisans.ts';
import { DISENCHANT_ID, plainEnchant, recipeUsable } from '../content/enchants.ts';
import { spawnBackOf } from './spawn-state.ts';
import { startAtFor, startZoneFor, zoneById } from '../content/index.ts';
import { learned, nodeById } from './flights.ts';
import { PROFESSIONS, STAT_KEYS, TOTEM_ELEMENTS, type Content, type CraftSkillId } from '../content/types.ts';
import type { SaveV4 } from '../save/schema.ts';
import { CONFIG } from './config.ts';
import { bagLayout, freeCell, pinBag } from './bag-cells.ts';
import { bagUp, isBag, wearBag } from './bags.ts';
import { mantleOf } from './enchant.ts';
import type { Game } from './game.ts';
import { classRoles, mateLook, raceById, soloStyle, startOutfit, type HeroChoice } from './hero.ts';
import { armorRank, bestSlot, canWear, fillsSlot, fitSlots, gearScore, isCosmetic, isUpgrade, valueFit, wants, wearLevel } from './items.ts';
import { dressed, heroShown, memberGear, peekGear, refreshGs, wearIfBetter } from './mate-gear.ts';
import { inFight } from './potion.ts';
import { bagRoom, bestTier, betterPotion, stackPotion, tierAt } from './road.ts';
import { heroSheet, STAT_NAME, xpToLevel } from './scale.ts';
import { listSegs, msg, money, type ChatCat, type Seg, type Tone } from './text.ts';
import { keptPiece } from './sets.ts';
import { keptMaterial } from './turnin.ts';
import { keptCraft } from './crafting.ts';
import { buffItemOfAura, keptBuff } from './buffs.ts';
import { keptForQuest } from './quest-items.ts';
import { carriedCommission, commissionPlace, wornCommission } from './commission.ts';
import { heldByConditions } from './loot-conditions.ts';
import { isMark, itemRank, rankAllows, rankTitle } from './honor.ts';
import { masteryOf } from './mastery.ts';
import { achIndex, checkAch } from './achievements.ts';
import { STAT_IDS, stat } from './stats.ts';
import type { Gear, GuildMember, Item, Mate, MemberSave, Player, SlotKey, SupplyKind, TripKind } from './types.ts';
import type { LevelGains } from './events.ts';
import type { Sheet } from './scale.ts';
import { tameLine } from './pet.ts';
import { NO_POSTURE, postureDef } from './posture.ts';
import { NO_POISON, POISON_HANDS, poisonsDef } from './poisons.ts';
import { NO_TOTEM, totemsDef } from './totems.ts';
import { legal, mateTalents, npcTalents } from './talents.ts';
import { onBar } from './uses.ts';
import { trainerNews } from './trainer.ts';
import { gotItem } from './wishlist.ts';
import { BAR_FORMS, DEFAULT_SETTINGS, DOLL_SLOTS, SUPPLY_KINDS } from './types.ts';

export interface LootEntry {
  item: Item;
  who: string;
  how: string;
  /** The session's game time; -1 for an entry read from the save (the game clock restarts at 09:00 each session). */
  time: number;
  /** The outing or run it was won on (Player.trips when it was won). */
  trip: number;
  kind: TripKind;
  /** The zone, dungeon or raid id. */
  place: string;
}

/** The loot log's entries of one outing or run, in the log's order (newest first); `i` is the entry's index in the log. */
export interface LootTrip {
  trip: number;
  kind: TripKind;
  place: string;
  rows: Array<{ e: LootEntry; i: number }>;
}

/** The loot log grouped by outing or run: consecutive entries of the same `(trip, kind, place)` make one group. */
export function lootTrips(log: readonly LootEntry[]): LootTrip[] {
  const out: LootTrip[] = [];
  log.forEach((e, i) => {
    const last = out[out.length - 1];
    if (last && last.trip === e.trip && last.kind === e.kind && last.place === e.place) last.rows.push({ e, i });
    else out.push({ trip: e.trip, kind: e.kind, place: e.place, rows: [{ e, i }] });
  });
  return out;
}

/** The hero's name in groups, rolls and the loot log. */
export const ME = tr('Toi');

/** A fresh character with the content's default hero (headless runs, and the fallback of every save field). */
export function defaultSave(content: Content): SaveV4 {
  const P = CONFIG.player;
  const H = content.hero;
  return {
    v: 4,
    name: H.defaultName,
    race: H.defaultRace,
    gender: 'm',
    cls: H.defaultClass,
    level: H.startLevel ?? P.startLevel,
    mastery: CONFIG.mastery.start,
    pvpMastery: CONFIG.mastery.start,
    xp: P.startXp,
    gold: P.startGold,
    rep: P.startRep,
    namesMet: 0,
    runs: 0,
    lootLog: [],
    trips: 0,
    achievements: {},
    stats: {},
    explored: {},
    bossKills: {},
    autoEquip: true,
    deserterMs: 0,
    companion: null,
    bag: [],
    bags: Array.from({ length: CONFIG.bags.slots }, () => null),
    equipment: {},
    // No guild at first (Phase E): the recruits are its future members until the charter.
    guild: { name: content.guildDefaultName, founded: false, tier: 0, places: 1, members: [], lootRule: 'dkp', renown: 0, contacts: [], applicants: [], applicantsIn: 0, former: [], poachIn: 0 },
    zone: startZoneFor(content, H.defaultRace),
    questsDone: [],
    questsGiven: [],
    questsLater: [],
    questGot: {},
    questsGaveAt: {},
    questChoice: {},
    outingGoal: { kind: 'quests' },
    wornBelow: CONFIG.zone.route.wornBelow,
    rareSeen: {},
    supplies: { ...CONFIG.supplies.restock },
    restock: { ...CONFIG.supplies.restock },
    // 0: the tier of the hero's level (createPlayer resolves it), so a save made at one level fits any other; the pick 0
    // is « Toujours la meilleure ».
    supplyLevel: { food: 0, drink: 0, potion: 0, mana: 0 },
    supplyPick: { food: 0, drink: 0, potion: 0, mana: 0 },
    hearthWhenOut: true,
    // On by default since the route (#481, plan choice 2): a route's outing has no length to end it, a full bag with junk to sell does.
    hearthWhenFull: true,
    autoRepair: true,
    // « Acheter chaque nuit un plus grand sac »: off by default (the owner, 2026-11-16, measured: on, it spent the teens' cushion).
    autoBag: false,
    settings: { ...DEFAULT_SETTINGS },
    wishlist: [],
    reputations: {},
    tabards: [],
    tabard: null,
    potions: {},
    factionItems: [],
    attuned: [],
    mount: 0,
    raidLocks: {},
    calendar: { nextId: 1, events: [] },
    dkp: 0,
    role: soloStyle(classRoles(content, H.defaultClass)),
    respecs: 0,
    talents: {},
    professions: {},
    crafts: {},
    recipes: [],
    craftCds: {},
    craftQueue: [],
    craftOrders: [],
    orderWants: [],
    orderSeq: 0,
    // No spells listed: createPlayer teaches the ranks of the level (a test's or a headless run's hero is fully trained).
    spells: null,
    bar: null,
    formBars: {},
    rares: {},
    rareDown: {},
    spawnDown: {},
    collections: [],
    posture: null,
    totems: {},
    poisons: {},
    spellCds: {},
    potionCd: 0,
    hearthCd: 0,
    buffs: [],
    autoBuffs: true,
    keepFor: [],
    dummyTries: [],
    awayHabit: { playMs: 0, dungeonMs: 0 },
    honor: { week: '', kills: 0, points: 0, rp: 0, best: 0, last: null },
    hunterPet: null,
    mapOrder: null,
    stable: { slots: 0, pets: [] },
    bg: { deserterMs: 0 },
    marksDone: [],
    taxi: [],
    outing: null,
    savedAt: 0,
  };
}

/**
 * The save of a character just made on the creation screen: they start in their race's zone, in the spec they chose (else
 * the class's default: createPlayer falls back to it when the role isn't one of the class's).
 */
export const newSave = (content: Content, { role, ...hero }: HeroChoice): SaveV4 => ({
  ...defaultSave(content),
  ...hero,
  ...(role ? { role } : {}),
  zone: startZoneFor(content, hero.race),
  // A new hero stands where its race starts (the dump's playercreateinfo), and that is its home until it first reaches an inn.
  ...(startAtFor(content, hero.race, hero.cls) ? { startBind: [...startAtFor(content, hero.race, hero.cls)!] as [number, number] } : {}),
  // A new hero knows what the class starts with; the rest is for the trainer.
  spells: [...(content.classSpells[hero.cls]?.start ?? [])],
});

/**
 * The spells a saved hero knows: the ids of their class's lines among the save's; a save that lists none of them (an old
 * save, a test's default one) is taught the class's start and every rank up to its level, for free (`granted`).
 */
export function knownSpells(content: Content, cls: string, level: number, saved: readonly number[] | null | undefined, talents?: Readonly<Record<number, number>>): { spells: number[]; granted: boolean } {
  const cs = content.classSpells[cls];
  if (!cs) return { spells: [], granted: false };
  // A talent's line is the hero's only with its talent (never granted, nor kept, without it).
  const lines = cs.lines.filter((l) => l.talent === undefined || !!talents?.[l.talent]);
  const own = new Set(lines.flatMap((l) => l.ranks.map((r) => r.id)));
  const kept = [...new Set(saved ?? [])].filter((id) => own.has(id));
  if (kept.length) return { spells: kept, granted: false };
  const upTo = lines.flatMap((l) => l.ranks.filter((r) => r.level <= level).map((r) => r.id));
  return { spells: [...new Set([...cs.start, ...upTo])], granted: true };
}

/**
 * The talents a save names: the class's own (a foreign or unknown id is dropped), and, when the set is not a legal spending for the
 * level (some order in which every point was legal: sim/talents.ts legal), none at all.
 */
function savedTalents(content: Content, cls: string, level: number, saved: SaveV4['talents'] | undefined): Player['talents'] {
  const out: Record<number, number> = {};
  for (const [k, r] of Object.entries(saved ?? {})) {
    const def = content.talents[Number(k)];
    if (def && content.talentTabs.some((t) => t.id === def.tab && t.cls === cls) && Number.isInteger(r) && r >= 1 && r <= def.ranks.length) out[Number(k)] = r;
  }
  return legal(content, cls, level, out) ? out : {};
}

/**
 * The bar a save names, of the class's lines the bar plays (a line the class lacks, or one that is a posture, a road spell or a
 * utility alone: sim/uses.ts onBar, becomes an empty slot), at most ten; null: the spec's default.
 */
function savedBar(content: Content, cls: string, saved: SaveV4['bar'] | undefined): Player['bar'] {
  if (!saved) return null;
  const own = new Set((content.classSpells[cls]?.lines ?? []).map((l) => l.line));
  return saved.slice(0, 10).map((l) => (l && own.has(l) && onBar(content, cls, l) ? l : null));
}

/** The bars of the forms a save names, each read like `savedBar`. */
function savedFormBars(content: Content, cls: string, saved: SaveV4['formBars'] | undefined): Player['formBars'] {
  const out: Player['formBars'] = {};
  for (const form of BAR_FORMS) {
    const bar = savedBar(content, cls, saved?.[form]);
    if (bar) out[form] = bar;
  }
  return out;
}

/**
 * The posture a save names: a line of the class's posture, or none (when the posture isn't required); anything else is automatic
 * (null). A class with no posture has none.
 */
function savedPosture(content: Content, cls: string, saved: SaveV4['posture'] | undefined): Player['posture'] {
  const def = postureDef(content, cls);
  if (!def || typeof saved !== 'string') return null;
  if (saved === NO_POSTURE) return def.required ? null : NO_POSTURE;
  return def.lines.includes(saved) ? saved : null;
}

/**
 * The totems a save names: per element, 'none' or a line the class lists under that element; anything else is automatic (no
 * entry). A class with no totems has none.
 */
function savedTotems(content: Content, cls: string, saved: SaveV4['totems'] | undefined): Player['totems'] {
  const out: Player['totems'] = {};
  const def = totemsDef(content, cls);
  if (!def || !saved) return out;
  for (const el of TOTEM_ELEMENTS) {
    const v = saved[el];
    if (v === NO_TOTEM || (typeof v === 'string' && def.elements[el]?.includes(v))) out[el] = v;
  }
  return out;
}

/**
 * The poisons a save names: per hand, 'none' or a line the class lists as a poison; anything else is automatic (no entry). A
 * class with no poisons has none.
 */
function savedPoisons(content: Content, cls: string, saved: SaveV4['poisons'] | undefined): Player['poisons'] {
  const out: Player['poisons'] = {};
  const def = poisonsDef(content, cls);
  if (!def || !saved) return out;
  for (const hand of POISON_HANDS) {
    const v = saved[hand];
    if (v === NO_POISON || (typeof v === 'string' && def.lines.includes(v))) out[hand] = v;
  }
  return out;
}

/** The cooldowns a save names that belong to the world: its spells' ids, whole ms > 0. */
function savedCds(content: Content, saved: SaveV4['spellCds'] | undefined): Player['spellCds'] {
  return Object.fromEntries(Object.entries(saved ?? {}).filter(([id, ms]) => !!content.spells[Number(id)] && ms > 0).map(([id, ms]) => [Number(id), Math.round(ms)]));
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** A saved member (a recruit too) at runtime: their looks from the name, presence rolled later (initPresence). */
function runtimeMember(content: Content, race: string, m: MemberSave): GuildMember {
  // What they wear: the saved ids the content has; a member with none (a dev save, a hand-made one) gets some made, at the
  // gear share their saved `gs` stands for, else the par stranger's (mate-gear.ts memberGear).
  const gear = Object.fromEntries(Object.entries(m.gear ?? {}).filter(([slot, id]) => (DOLL_SLOTS as readonly string[]).includes(slot) && !!content.items[id as string])) as Gear;
  // A piece they can't wear goes (a re-import took a talent's weapon skill, or the item's `use`): what they wear is what their build allows.
  const talents = npcTalents(content, m.cls, m.role, m.name, m.level);
  for (const [slot, id] of Object.entries(gear)) {
    const it = content.items[id as string];
    // (An off-hand blade saved before the level its class learns Dual Wield goes too.)
    if (!canWear(it, content, m.cls, m.level, talents) || (slot === 'offhand' && !fitSlots(it, content, m.cls, m.level).includes(slot))) delete gear[slot as SlotKey];
  }
  const out: GuildMember = {
    ...m,
    gs: m.gs ?? Number.NaN,
    gear,
    xp: m.xp ?? 0,
    traits: [...(m.traits ?? [])],
    dkp: m.dkp ?? 0,
    // A hand-made save may lack it (sanitizeV4 fills it in for a loaded one): they play like anyone else.
    pace: m.pace ?? 1,
    // A save from before the mastery has none: it comes from their name and their tags, and the next save writes it. They know
    // all their tags until the hero has seen only some (`known`).
    mastery: m.mastery ?? masteryOf(m.name, m.traits ?? []),
    known: [...(m.known ?? m.traits ?? [])],
    ...(m.train ? { train: { ...m.train } } : {}),
    ...(m.crafts ? { crafts: { ...m.crafts } } : {}),
    ...(m.recipes ? { recipes: [...m.recipes] } : {}),
    ...(m.craftCds ? { craftCds: { ...m.craftCds } } : {}),
    ...mateLook(content, race, m.name, m.cls),
    online: false,
    nextToggle: 0,
  };
  if (Object.keys(gear).length) refreshGs(content, out);
  else memberGear(content, out);
  initCrafts(out);
  return out;
}

/** The save's rares, timers and collections that belong to the world: its zones' rares (rank rare or rare elite) and zones. */
function ownRares(content: Content, s: SaveV4): Pick<Player, 'rares' | 'rareBack' | 'collections'> {
  const ids = new Set(content.zones.flatMap((z) => z.mobs.filter((m) => m.rank === 'rare' || m.rank === 'rareElite').map((m) => m.id)));
  const mine = (o: Record<string, number> | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([id, n]) => ids.has(id) && n > 0));
  return { rares: mine(s.rares), rareBack: mine(s.rareDown), collections: [...new Set(s.collections ?? [])].filter((id) => !!zoneById(content, id)) };
}

/**
 * The supplies' tiers as the runtime player has them: the carried one a tier of the content at or under the hero's level,
 * else the best of their level (0, a save from before or from an older world); the pick a tier of the content, else 0 (the best).
 */
function supplyTiers(content: Content, s: SaveV4): Pick<Player, 'supplyLevel' | 'supplyPick'> {
  const carried = (k: SupplyKind): number => {
    const t = tierAt(content, k, s.supplyLevel?.[k] ?? 0);
    return t && t.level <= s.level ? t.level : bestTier(content, k, s.level).level;
  };
  const pick = (k: SupplyKind): number => (tierAt(content, k, s.supplyPick?.[k] ?? 0)?.level ?? 0);
  return {
    supplyLevel: Object.fromEntries(SUPPLY_KINDS.map((k) => [k, carried(k)])) as Record<SupplyKind, number>,
    supplyPick: Object.fromEntries(SUPPLY_KINDS.map((k) => [k, pick(k)])) as Record<SupplyKind, number>,
  };
}

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * An item as the world knows it: one whose id the world lacks (a save of an older world, or a re-import that dropped
 * it) keeps its name and stats without the id, so nothing looks up a template (an icon, a set) that isn't there. A bag
 * takes its kind and its cells from its template (one saved before the bags were a kind of their own was junk, with no cells).
 */
export function worldItem(content: Content, it: Item): Item {
  const out = worldItemBase(content, it);
  // Its enchantment stays only if the world applies it, on a piece of gear (an id the world lacks, or an unsupported one, is dropped).
  if (out.enchant === undefined) return out;
  if (plainEnchant(content, out.enchant) && out.slot && !out.count) return out;
  const bare = { ...out };
  delete bare.enchant;
  return bare;
}

function worldItemBase(content: Content, it: Item): Item {
  if (it.id === undefined) return it;
  const t = content.items[it.id];
  if (t) {
    let out = t.kind === 'bag' && (it.kind !== 'bag' || it.slots !== t.slots) ? { ...it, kind: 'bag' as const, slots: t.slots } : it;
    // What the template says an item is and who may use it (the world is the truth: a re-import moves a shirt to its slot, makes a
    // thrown weapon `thrown`, takes a shaman's two-hander out of their class's `use`): the saved copy takes them.
    if (out.kind !== t.kind || out.slot !== t.slot || (out.type ?? '') !== (t.type ?? '') || !sameJson(out.use, t.use) || !sameJson(out.only, t.only)) {
      out = { ...out, kind: t.kind, use: [...t.use] };
      if (t.slot === undefined) delete out.slot;
      else out.slot = t.slot;
      if (t.type === undefined) delete out.type;
      else out.type = t.type;
      if (t.only === undefined) delete out.only;
      else out.only = [...t.only];
    }
    // Its name in the game's language: the template's, with the rolled suffix the saved copy bears.
    const name = savedName(content, it, t);
    if (name !== out.name) out = { ...out, name };
    // Its durability is the template's (the world is the truth): the points it had stay, within the template's.
    if (out.maxDur !== t.maxDur || out.dcost !== t.dcost || (out.dur !== undefined && (t.maxDur === undefined || out.dur >= t.maxDur))) {
      out = { ...out };
      if (t.maxDur === undefined) delete out.maxDur;
      else out.maxDur = t.maxDur;
      if (t.dcost === undefined) delete out.dcost;
      else out.dcost = t.dcost;
      if (out.dur !== undefined && (t.maxDur === undefined || out.dur >= t.maxDur)) delete out.dur;
    }
    // The numbers the template owns and the save's allowlist drops or may have lost: the equip spells' (`combat`), a shield's
    // block value. The template is the truth (a re-import changes them).
    if (!sameJson(out.combat, t.combat) || out.block !== t.block) {
      out = { ...out };
      if (t.combat === undefined) delete out.combat;
      else out.combat = JSON.parse(JSON.stringify(t.combat)) as typeof t.combat;
      if (t.block === undefined) delete out.block;
      else out.block = t.block;
    }
    // A conjured stone's use and held proc are the template's too; the use keeps the percent its maker's talent gave it (Improved
    // Healthstone, sim/stones.ts), which is the saved copy's own.
    const pct = out.cast?.pct;
    const cast = t.cast ? { ...t.cast, ...(pct ? { pct } : {}) } : undefined;
    if (!sameJson(out.cast, cast) || !sameJson(out.heldProc, t.heldProc)) {
      out = { ...out };
      if (cast === undefined) delete out.cast;
      else out.cast = cast;
      if (t.heldProc === undefined) delete out.heldProc;
      else out.heldProc = { ...t.heldProc };
    }
    return out;
  }
  const own: Item = { ...it };
  delete own.id;
  return own;
}

/** Whether a loot entry's place is the world's own: a zone, a dungeon or a raid. */
export function placeKnown(content: Content, kind: TripKind, place: string): boolean {
  if (kind === 'zone') return !!zoneById(content, place);
  return (kind === 'raid' ? content.raids : content.dungeons).some((d) => d.id === place);
}

/** The subzones discovered, kept to the world's zones and their own areas, once each (a hand-made save may name others). */
export function exploredOf(content: Content, raw: Record<string, string[]> | undefined): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [id, seen] of Object.entries(raw ?? {})) {
    const zone = zoneById(content, id);
    const ids = (seen ?? []).filter((a, i, all) => all.indexOf(a) === i && zone?.areas.some((x) => x.id === a));
    if (ids.length) out[id] = ids;
  }
  return out;
}

/** The boss kills, kept to the world's dungeons and raids, one whole count ≥ 0 per boss (at most the instance's). */
export function bossKillsOf(content: Content, raw: Record<string, number[]> | undefined): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [id, counts] of Object.entries(raw ?? {})) {
    const inst = [...content.dungeons, ...content.raids].find((d) => d.id === id);
    const list = (counts ?? []).slice(0, inst?.bosses.length ?? 0).map((n) => Math.max(0, Math.floor(n) || 0));
    if (inst && list.some((n) => n > 0)) out[id] = list;
  }
  return out;
}

/**
 * The professions of a save the world has (a hand-made save may name others): known ids, a whole skill 1..300 and the
 * rank's cap (one of CONFIG.professions.ranks, at least the skill), CONFIG.professions.max of them at most.
 */
function knownProfessions(content: Content, raw: Player['professions'] | undefined): Player['professions'] {
  const out: Player['professions'] = {};
  const ranks = CONFIG.professions.ranks;
  const top = ranks[ranks.length - 1].max;
  for (const id of PROFESSIONS) {
    const v = raw?.[id];
    if (!v || !content.professions.some((p) => p.id === id) || Object.keys(out).length >= CONFIG.professions.max) continue;
    const skill = Math.min(top, Math.max(1, Math.floor(v.skill) || 1));
    out[id] = { skill, max: ranks.find((r) => r.max === v.max && r.max >= skill)?.max ?? ranks.find((r) => r.max >= skill)!.max };
  }
  return out;
}

/**
 * The crafting fields of a save the world has: the crafts known (the gatherers and the crafts together at most CONFIG.professions.max, the gatherers first), a whole skill
 * 1..300, the rank's cap (one of CONFIG.professions.ranks, at least the skill), the specialization when the craft lists it; the recipes the world has, of a craft the hero
 * holds (a craft of its own or Smelting with Mining), once each; the cooldowns and the queue of the recipes kept.
 */
function knownCrafts(content: Content, s: SaveV4): Pick<Player, 'crafts' | 'recipes' | 'craftCds' | 'craftQueue'> {
  const ranks = CONFIG.professions.ranks;
  const top = ranks[ranks.length - 1].max;
  const crafts: Player['crafts'] = {};
  let room = CONFIG.professions.max - Object.keys(knownProfessions(content, s.professions)).length;
  for (const def of content.crafting.professions) {
    const v = s.crafts?.[def.id as CraftSkillId];
    if (def.with || !v || room <= 0) continue;
    const skill = Math.min(top, Math.max(1, Math.floor(v.skill) || 1));
    const max = ranks.find((r) => r.max === v.max && r.max >= skill)?.max ?? ranks.find((r) => r.max >= skill)!.max;
    crafts[def.id as CraftSkillId] = { skill, max, spec: def.specs.some((x) => x.spell === v.spec) ? v.spec : null };
    room--;
  }
  const held = new Set<string>(Object.keys(crafts));
  if (knownProfessions(content, s.professions).mining) held.add('smelting');
  const byId = new Map(content.crafting.recipes.map((r) => [r.id, r]));
  const mine = (id: string): boolean => {
    const r = byId.get(id);
    return !!r && held.has(r.craft) && recipeUsable(content, r);
  };
  // (Disenchanting is the sim's own queue entry of the Enchanting craft.)
  const queued = (id: string): boolean => (id === DISENCHANT_ID ? held.has('enchanting') : mine(id));
  return {
    crafts,
    recipes: [...new Set(s.recipes ?? [])].filter(mine),
    craftCds: Object.fromEntries(Object.entries(s.craftCds ?? {}).filter(([id, ms]) => mine(id) && ms > 0).map(([id, ms]) => [id, Math.round(ms)])),
    craftQueue: (s.craftQueue ?? []).filter((e) => queued(e.recipe)).slice(0, CONFIG.crafting.queue.entries).map((e) => ({ ...e, n: Math.max(1, Math.min(CONFIG.crafting.queue.copies, Math.floor(e.n) || 1)) })),
  };
}

/** Builds the runtime player. Presence of guild members is rolled later (initPresence). */
/** The flight masters a hero knows at load: the saved ones the world has for the hero's side, and the zone's own (a hero is at one's master the moment he is in the zone). */
function knownMasters(content: Content, race: string, zone: string, saved: readonly string[] | undefined): string[] {
  const r = raceById(content, race);
  const side = r?.faction === 'alliance' ? 'alliance' : 'horde';
  const keep = [...new Set(saved ?? [])].filter((id) => !!nodeById(content, id)?.sides.includes(side)).slice(0, 80);
  const zd = zoneById(content, zone);
  return zd ? learned(content, side, zd, keep) : keep;
}

export function createPlayer(content: Content, save: SaveV4 | null): Player {
  const s = clone(save ?? defaultSave(content));
  // Ids the content doesn't know (a save of an older world) fall back to the defaults; so does its zone (the race's start zone).
  const cls = content.classes[s.cls]?.hero ? s.cls : content.hero.defaultClass;
  const race = raceById(content, s.race) ? s.race : content.hero.defaultRace;
  const talents = savedTalents(content, cls, s.level, s.talents);
  const p: Player = {
    name: s.name,
    race,
    gender: s.gender === 'f' ? 'f' : 'm',
    cls,
    level: s.level,
    // A hand-made save may lack it (sanitizeV4 fills it in for a loaded one).
    mastery: s.mastery ?? CONFIG.mastery.start,
    pvpMastery: s.pvpMastery ?? CONFIG.mastery.start,
    xp: s.xp,
    gold: s.gold,
    rep: s.rep,
    namesMet: s.namesMet ?? 0,
    runs: s.runs,
    autoEquip: s.autoEquip,
    deserterMs: s.deserterMs,
    companion: s.companion,
    // The items without the ids the world doesn't know (worldItem).
    bag: s.bag.map((it) => worldItem(content, it)),
    // The bags worn (a hand-made save may lack them; sanitizeV4 checks a loaded one's): CONFIG.bags.slots places, a bag of the world each or none.
    bags: Array.from({ length: CONFIG.bags.slots }, (_, k) => {
      const it = s.bags?.[k] && worldItem(content, s.bags[k]!);
      return it && isBag(it) ? it : null;
    }),
    equipment: Object.fromEntries(Object.entries(s.equipment).map(([k, it]) => [k, it && worldItem(content, it)])),
    // A hand-made save may lack the guild's later fields (sanitizeV4 fills them in for a loaded one).
    guild: {
      name: s.guild.name,
      founded: s.guild.founded ?? false,
      tier: s.guild.tier ?? 0,
      places: s.guild.places ?? 1,
      members: s.guild.members.map((m) => runtimeMember(content, race, m)),
      lootRule: s.guild.lootRule === 'master' ? 'master' : 'dkp',
      renown: s.guild.renown ?? 0,
      contacts: (s.guild.contacts ?? []).map((c) => ({ ...c, traits: [...c.traits], known: [...c.known] })),
      applicants: (s.guild.applicants ?? []).map((c) => ({ ...c, traits: [...c.traits], known: [...c.known] })),
      applicantsIn: s.guild.applicantsIn ?? 0,
      ...(s.guild.foundedWeek ? { foundedWeek: s.guild.foundedWeek } : {}),
      raidFirsts: { ...(s.guild.raidFirsts ?? {}) },
      poachIn: s.guild.poachIn ?? 0,
      courtship: s.guild.courtship ? { ...s.guild.courtship } : null,
      former: (s.guild.former ?? []).map((f) => ({ ...f, traits: [...f.traits], known: [...f.known] })),
      ...(s.guild.kickHeat ? { kickHeat: s.guild.kickHeat } : {}),
    },
    zone: zoneById(content, s.zone) ? s.zone : startZoneFor(content, race),
    // (A hand-made save may lack them; sanitizeV4 does as much for a loaded one.)
    questsDone: [...(s.questsDone ?? [])],
    questsGiven: [...(s.questsGiven ?? [])],
    questsLater: [...(s.questsLater ?? [])],
    questGot: Object.fromEntries(Object.entries(s.questGot ?? {}).map(([k, v]) => [k, [...v]])),
    questsGaveAt: { ...(s.questsGaveAt ?? {}) },
    questChoice: { ...(s.questChoice ?? {}) },
    outingGoal: { ...s.outingGoal },
    wornBelow: s.wornBelow,
    rareSeen: { ...s.rareSeen },
    // (A hand-made save may lack the potion's key, like a save from before it: none carried, the default restock; sanitizeV4 does as much for a loaded one.)
    supplies: { ...s.supplies, potion: s.supplies.potion ?? 0, mana: s.supplies.mana ?? 0 },
    restock: { ...s.restock, potion: s.restock.potion ?? CONFIG.supplies.restock.potion, mana: s.restock.mana ?? CONFIG.supplies.restock.mana },
    ...supplyTiers(content, s),
    hearthWhenOut: s.hearthWhenOut,
    hearthWhenFull: s.hearthWhenFull,
    autoRepair: s.autoRepair !== false,
    autoBag: s.autoBag === true,
    settings: { ...DEFAULT_SETTINGS, ...s.settings },
    // Items the world knows (a save of an older world, or a hand-made one, may name others), once each, CONFIG.wishlist.max at most.
    wishlist: [...new Set(s.wishlist ?? [])].filter((id) => !!content.items[id]).slice(0, CONFIG.wishlist.max),
    // The reputation factions' fields (a hand-made save may lack them; sanitizeV4 checks a loaded one's). Points of a
    // faction the world lacks stay (they are the save's), but the goods only count for the world's own factions.
    reputations: { ...(s.reputations ?? {}) },
    tabards: [...new Set(s.tabards ?? [])].filter((id) => !!content.reputations[id]),
    tabard: null,
    potions: Object.fromEntries(Object.entries(s.potions ?? {}).filter(([id, n]) => !!content.reputations[id] && n > 0)),
    factionItems: [...new Set(s.factionItems ?? [])],
    // The raids the hero is attuned to (sim/attunement.ts): the world's own raids, once each.
    attuned: [...new Set(s.attuned ?? [])].filter((id) => content.raids.some((r) => r.id === id)),
    mount: s.mount === 1 || s.mount === 2 ? s.mount : 0,
    // The raids' lockouts and the hero's DKP (a hand-made save may lack them; sanitizeV4 checks a loaded one's).
    raidLocks: Object.fromEntries(Object.entries(s.raidLocks ?? {}).map(([id, l]) => [id, { ...l, down: [...l.down] }])),
    calendar: { nextId: s.calendar?.nextId ?? 1, events: (s.calendar?.events ?? []).map((e) => ({ ...e })) },
    dkp: s.dkp ?? 0,
    // The loot history: the items as the world knows them, the places the world has (a hand-made save may name others),
    // CONFIG.loot.logMax at most. Its times are the session's: an entry of the save has none (-1).
    lootLog: (s.lootLog ?? []).filter((e) => placeKnown(content, e.kind, e.place)).slice(0, CONFIG.loot.logMax).map((e) => ({ ...e, item: worldItem(content, e.item), time: -1 })),
    trips: Math.max(0, Math.floor(s.trips ?? 0)),
    // The achievements, statistics, discoveries and boss kills: the world's own ids (a hand-made save may name others).
    achievements: Object.fromEntries(Object.entries(s.achievements ?? {}).filter(([id]) => achIndex(content).byId.has(id)).map(([id, at]) => [id, Math.max(0, Math.floor(at))])),
    stats: Object.fromEntries(Object.entries(s.stats ?? {}).filter(([id]) => STAT_IDS.includes(id)).map(([id, n]) => [id, Math.max(0, Math.floor(n))])),
    explored: exploredOf(content, s.explored),
    bossKills: bossKillsOf(content, s.bossKills),
    // The spec is one of the class's roles, else the class's default (a save from before, or another class's).
    role: classRoles(content, cls).includes(s.role) ? s.role : soloStyle(classRoles(content, cls)),
    respecs: Math.max(0, Math.floor(s.respecs ?? 0)),
    talents,
    professions: knownProfessions(content, s.professions),
    ...knownCrafts(content, s),
    // The spells known and the rotation bar (a hand-made save may lack them; sanitizeV4 checks a loaded one's).
    spells: knownSpells(content, cls, s.level, s.spells, talents).spells,
    bar: savedBar(content, cls, s.bar),
    formBars: savedFormBars(content, cls, s.formBars),
    // The class's posture and the cooldowns out of fights (a hand-made save may lack them; sanitizeV4 checks a loaded one's).
    posture: savedPosture(content, cls, s.posture),
    totems: savedTotems(content, cls, s.totems),
    poisons: savedPoisons(content, cls, s.poisons),
    spellCds: savedCds(content, s.spellCds),
    potionCd: Math.max(0, Math.round(s.potionCd ?? 0)),
    hearthCd: Math.max(0, Math.round(s.hearthCd ?? 0)),
    startBind: s.startBind ? [s.startBind[0], s.startBind[1]] : null,
    // The timed buffs and their rule (a hand-made save may lack them; sanitizeV4 checks a loaded one's): only the world's auras stay.
    buffs: (s.buffs ?? []).filter((b) => buffItemOfAura(content, b.spell)).map((b) => ({ spell: b.spell, left: Math.max(1, Math.round(b.left)) })),
    autoBuffs: s.autoBuffs !== false,
    keepFor: [...new Set((s.keepFor ?? []).filter((f) => !!content.reputations[f]))],
    // The rares and their collections (a hand-made save may lack them; sanitizeV4 checks a loaded one's): the world's own.
    ...ownRares(content, s),
    spawnBack: spawnBackOf(content, s.spawnDown),
    // The habit of random dungeons while online (a hand-made save may lack it; sanitizeV4 checks a loaded one's).
    awayHabit: { playMs: s.awayHabit?.playMs ?? 0, dungeonMs: s.awayHabit?.dungeonMs ?? 0 },
    honor: s.honor ? { ...s.honor, last: s.honor.last ? { ...s.honor.last } : null } : { week: '', kills: 0, points: 0, rp: 0, best: 0, last: null },
    hunterPet: s.hunterPet ? { ...s.hunterPet } : null,
    mapOrder: s.mapOrder ? { ...s.mapOrder, at: [...s.mapOrder.at] } : null,
    stable: s.stable ? { slots: s.stable.slots, pets: s.stable.pets.map((x) => ({ ...x })) } : { slots: 0, pets: [] },
    // The battlegrounds' deserter wait (a hand-made save may lack it; sanitizeV4 checks a loaded one's).
    bg: { deserterMs: Math.min(CONFIG.bg.deserterMs, Math.max(0, s.bg?.deserterMs ?? 0)) },
    // The Marks' turn-ins done (a hand-made save may lack them; sanitizeV4 checks a loaded one's).
    marksDone: [...new Set(s.marksDone ?? [])],
    // The flight masters discovered (a hand-made save may lack them; sanitizeV4 checks a loaded one's): the world's, of the hero's side, and the zone's own.
    taxi: knownMasters(content, race, zoneById(content, s.zone) ? s.zone : startZoneFor(content, race), s.taxi),
    // The training dummy's tries (a hand-made save may lack them; sanitizeV4 checks a loaded one's).
    // The orders with guild crafters (a hand-made save may lack them; sanitizeV4 checks a loaded one's).
    craftOrders: (s.craftOrders ?? []).map((o) => ({ ...o, reagents: o.reagents.map((r) => ({ ...r })) })),
    orderWants: [...(s.orderWants ?? [])],
    orderSeq: s.orderSeq ?? 0,
    dummyTries: (s.dummyTries ?? []).slice(0, CONFIG.dummy.tries).map((t) => ({ ...t })),
  };
  // The tabard worn is one bought.
  p.tabard = s.tabard && p.tabards.includes(s.tabard) ? s.tabard : null;
  // A one-hander in the off hand needs dual wield, learned at the class's level (the save can't know the class's rules).
  // (A piece the class can't wear at all goes too: a weapon skill a talent grants counts.)
  for (const k of DOLL_SLOTS) {
    const it = p.equipment[k];
    if (it && (!fitSlots(it, content, cls, p.level).includes(k) || !canWear(it, content, cls, p.level, talents))) {
      delete p.equipment[k];
      // (The room is the backpack's and the worn bags' cells; fitBag, once the Game stands, makes it the road's.)
      // An off hand that waits for Dual Wield goes past the room: fitBag sells the cheapest with its chat line, so it never goes untold.
      const waits = k === 'offhand' && p.level < (content.classes[cls]?.dualWield ?? 0);
      if (waits || p.bag.length < CONFIG.player.bagSize + p.bags.reduce((n, b) => n + (b?.slots ?? 0), 0)) p.bag.push(it);
    }
  }
  // The race and class's starting outfit: nothing worn and nothing in the bag means a fresh character (a hero may take their
  // weapon off: no weapon alone says nothing).
  if (!Object.values(p.equipment).some(Boolean) && !p.bag.length) {
    for (const it of startOutfit(content, cls, race)) if (it.slot && !p.equipment[it.slot]) p.equipment[it.slot] = it;
  }
  return p;
}

/** The hero's spec wants it, at the level it becomes wearable (items.ts valueFit against CONFIG.gear.fit.need). */
export function usable(g: Game, it: Item): boolean {
  const p = g.player;
  const wl = wearLevel(it, g.content, p.cls, p.talents);
  return wl !== null && valueFit(it, g.content, p.cls, p.role, Math.max(p.level, wl), undefined, false) >= CONFIG.gear.fit.needValue;
}
type MateKey = Pick<Mate, 'name' | 'cls' | 'role' | 'level' | 'guild' | 'got'>;
/** The member's saved self behind a teammate (a stranger has none). */
const savedSelf = (g: Game, m: MateKey): GuildMember | undefined => (m.guild ? g.member(m.name) : undefined);
/**
 * A teammate already has it: they won this item (its template) with the hero, in this run or outing (Mate.got) or, a
 * member, before (MemberSave.got). Nobody wants a second one, nor gives it to them (a ninja Needs it anyway).
 */
export const mateHas = (g: Game, m: MateKey, it: Item): boolean => !!it.id && (!!m.got?.includes(it.id) || !!savedSelf(g, m)?.got?.includes(it.id));
/** The items (ids) a teammate is known to have: Mate.got and, a member, MemberSave.got. */
export const mateOwned = (g: Game, m: MateKey): string[] => [...new Set([...(m.got ?? []), ...(savedSelf(g, m)?.got ?? [])])];
/** It suits a teammate (stranger or member): their own class and role, at their level (a stranger without one at the hero's). */
export const mateSuits = (g: Game, m: MateKey, it: Item): boolean => wants(it, g.content, m.cls, m.role, m.level ?? g.player.level, mateTalents(g, m));
/** A teammate wants it: it suits them (mateSuits) and they don't have it yet (mateHas). */
export const mateWants = (g: Game, m: MateKey, it: Item): boolean => mateSuits(g, m, it) && !mateHas(g, m, it);
/**
 * It is a better piece than what a teammate wears: items.ts isUpgrade on their own gear (Classic's item level times the fit, in
 * the slot where it gains most; an empty slot is a gain too). The same rule as the hero's, except that nothing is « better than
 * nothing » for them: a piece their spec weighs little (fillsSlot) is not an upgrade (issue #8).
 */
export function mateUpgrades(g: Game, m: Mate, it: Item): boolean {
  if (!it.slot) return false;
  const who = { name: m.name, cls: m.cls, role: m.role, level: m.level ?? g.player.level };
  return isUpgrade(dressed(g.content, who, peekGear(g, m)), it, g.content);
}
/** A teammate needs it: it suits them and they lack it (mateWants) and it is an upgrade for what they wear (mateUpgrades): the Need a person who plays well makes. */
export const mateNeeds = (g: Game, m: Mate, it: Item): boolean => mateWants(g, m, it) && mateUpgrades(g, m, it);
/** A teammate won it (a roll, the raid's rule, a pick-up): they have it now, a member for good (the latest CONFIG.loot.gotMax). */
export function mateGot(g: Game, m: Mate, it: Item): void {
  if (!it.id || m.me) return;
  m.got = [...(m.got ?? []), it.id];
  const s = savedSelf(g, m);
  // A stranger wears it from the next fight when it is an upgrade (a member's gear is rebuilt from their score).
  if (!s) { if (!m.guild) wearIfBetter(g, m, it); return; }
  s.got = [...(s.got ?? []).filter((x) => x !== it.id), it.id].slice(-CONFIG.loot.gotMax);
  g.touch('save');
}
/** The hero's class can wear it at some level (items.ts wearLevel), even if their spec has no use for it; a bag, when it adds cells (bags.ts). */
export const wearable = (g: Game, it: Item): boolean => (isBag(it) ? bagUp(g, it) : wearLevel(it, g.content, g.player.cls, g.player.talents) !== null);
/** Worth wearing: a better piece for the spec (items.ts isUpgrade), one for a slot with nothing in it (fillsSlot), or a bag that adds cells (bags.ts bagUp). */
/** The slots auto-equip leaves alone: the worn commission, where the loot wants it (#34), so a new trinket doesn't push it out. upGain and isJunk stay unlocked. */
const autoLocked = (g: Game): readonly SlotKey[] => {
  const slot = commissionPlace(g) ? wornCommission(g) : null;
  return slot ? [slot] : [];
};

export const isUp = (g: Game, it: Item): boolean => (!rankAllows(g, it) ? false : isBag(it) ? bagUp(g, it) : isUpgrade(g.player, it, g.content, undefined, autoLocked(g)) || fillsSlot(g.player, it, g.content));
/** Fit score gained by equipping it where it fits best (negative if worse), or null if the spec has no use for it or it can't be worn yet. */
export const upGain = (g: Game, it: Item): number | null => (usable(g, it) || fillsSlot(g.player, it, g.content) ? (bestSlot(g.player, it, g.content)?.gain ?? null) : null);

/** The hero's XP in the current level, in points (the save keeps the fraction of the level). */
export const xpPoints = (p: Player): number => Math.round(p.xp * xpToLevel(p.level));

/** The sheet as the character window shows it, the talents' passives in it (`heroShown`): life, mana (null without) and the five stats. */
function shownSheet(g: Game): Pick<Sheet, 'life' | 'mana' | 'stats'> {
  const p = g.player;
  const u = heroShown(g.content, p);
  const stats = heroSheet(g.content, p).stats;
  for (const k of STAT_KEYS) stats[k] = Math.round(u.stats[k]);
  return { life: Math.round(u.stats.hpMax), mana: heroSheet(g.content, p).mana === null ? null : Math.round(u.manaMax), stats };
}

/** What a level brought, the sheet's before and after: life, mana (null without), each base stat that went up. */
function levelGains(was: Pick<Sheet, 'life' | 'mana' | 'stats'>, now: Pick<Sheet, 'life' | 'mana' | 'stats'>): LevelGains {
  const stats: LevelGains['stats'] = [];
  for (const k of STAT_KEYS) if (now.stats[k] > was.stats[k]) stats.push([k, now.stats[k] - was.stats[k]]);
  return { life: now.life - was.life, mana: now.mana === null || was.mana === null ? null : now.mana - was.mana, stats };
}

/** The client's level-up lines, under « Tu as atteint le niveau N ! »: the life and mana gained, then a line a stat. */
function gainLines(x: LevelGains): string[] {
  const out = [x.mana ? tr`Tu gagnes ${x.life} points de vie et ${x.mana} points de mana.` : tr`Tu gagnes ${x.life} points de vie.`];
  for (const [k, n] of x.stats) out.push(tr`${k === 'spi' ? tr('Ton') : tr('Ta')} ${STAT_NAME[k]} augmente de ${n}.`);
  return out;
}

/**
 * `points` of XP (the genre's): they fill the bar of the hero's level, and what is left over goes to
 * the next. `g.xpLog` keeps the fraction of a level each gain was worth (the « % niv/min » rate).
 */
export function gainXP(g: Game, points: number, text?: string | Seg[], tone: Tone = 'faint', cat?: ChatCat): void {
  const p = g.player;
  if (text) g.say(text, tone, cat);
  let left = Math.max(0, points);
  let frac = 0;
  if (left > 0 && g.zone) g.zone.lastGainAt = g.time;
  while (left > 0 && p.level < CONFIG.levels.max) {
    const need = xpToLevel(p.level);
    const room = (1 - p.xp) * need;
    if (left < room) {
      p.xp += left / need;
      frac += left / need;
      break;
    }
    left -= room;
    frac += 1 - p.xp;
    p.xp = 0;
    const was = shownSheet(g);
    p.level++;
    // Friends and members level on their own (guild.ts): their own climb, and the kills and quests they share (sharedXp).
    g.say(tr`Tu as atteint le niveau ${p.level} !`, 'gold', undefined, 'level');
    const gains = levelGains(was, shownSheet(g));
    for (const line of gainLines(gains)) g.say(line);
    g.emit({ type: 'levelUp', level: p.level, gains });
    g.zone.decide = true;
    trainerNews(g);
    tameLine(g);
    checkAch(g, 'level');
  }
  if (p.level >= CONFIG.levels.max) p.xp = 0;
  g.xpLog.push([g.time, frac]);
  g.touch('hud', 'save', 'guild');
}

/* ---------- armor waits for the fight's end (the owner, 2026-11-13, issue #67) ---------- */

/** The slots a fight leaves free, as in Classic: the hands and the ranged slot. Every other slot (a ring, a trinket, the neck, the back, a shirt, a tabard) is armor. */
const FIGHT_SLOTS: readonly SlotKey[] = ['weapon', 'offhand', 'ranged'];

/** Whether a slot holds armor, which only changes out of a fight (weapons and bags change in one). */
export const armorSlot = (slot: SlotKey): boolean => !FIGHT_SLOTS.includes(slot);

/** The red line a refused armor change says. */
export const NO_ARMOR_IN_FIGHT = tr('Impossible de changer d’armure en combat.');

/** A hand change of any of these slots is refused while a fight is on: said in red, nothing changes. True when refused. */
function armorLocked(g: Game, ...slots: SlotKey[]): boolean {
  if (!slots.some(armorSlot) || !inFight(g)) return false;
  g.say(NO_ARMOR_IN_FIGHT, 'red');
  return true;
}

/**
 * The upgrades of armor that came in the bag during a fight, in the order they came: worn when the fight ends (wearWaiting). Not
 * saved (a fight isn't either): a reload leaves them in the bag, where « Amélioration » marks them. Keyed by the game so a replay starts clean.
 */
const waiting = new WeakMap<Game, Item[]>();

/** The auto-equip's own line and move: the one rule of a pick-up and of the end of a fight. */
function autoWear(g: Game, it: Item): void {
  const locked = autoLocked(g);
  equip(g, it, true, locked.length && !isBag(it) ? bestSlot(g.player, it, g.content, undefined, locked)?.slot : undefined);
  g.say(msg`Tu équipes automatiquement ${it} (score ${gearScore(g.player, g.content)}).`, 'dim', 'loot');
}

/**
 * The fight is over: wears the armor upgrades that waited in the bag (addBag), by the rule of the auto-equip (still in the bag,
 * the option on, still an upgrade over what was put on meanwhile). Read each tick by the zone's and the run's steps, a few
 * instructions when nothing waits; no draw, so a replay wears them at the same tick.
 */
export function wearWaiting(g: Game): void {
  const list = waiting.get(g);
  if (!list || inFight(g)) return;
  waiting.delete(g);
  for (const it of list) if (g.player.autoEquip && g.player.bag.includes(it) && isUp(g, it)) autoWear(g, it);
}

/**
 * The Argent Dawn Commission (#34): a trinket with no stats whose aura Scourgestones need worn, in the places whose loot tables ask for it
 * (commission.ts). The automatic gear manager (the « Équiper les améliorations » option) wears it there, in the trinket slot that loses
 * the least (bestSlot's pick, an empty one first), giving up that trinket's stats as Classic players did, and puts the best trinket of
 * the bag back anywhere else (the commission goes to the bag, or is taken off when none is better and the bag has room).
 * Stateless and with no draw: a save loaded in the Plaguelands, the offline catch-up and a replay all dress the same way at the same tick.
 * With the option on, a commission taken off by hand in such a place is put back on the next tick. Armor waits for a fight's end (#67).
 */
export function dressCommission(g: Game): void {
  const p = g.player;
  if (!p.autoEquip || inFight(g)) return;
  const worn = wornCommission(g);
  if (commissionPlace(g)) {
    if (worn !== null) return;
    const it = carriedCommission(g);
    if (!it || !equip(g, it, true)) return;
    g.say(msg`Tu portes ${it} : les Scourgestones peuvent tomber ici.`, 'dim', 'loot');
    return;
  }
  if (worn === null) return;
  const commission = p.equipment[worn]!;
  let back: Item | null = null;
  let top = 0;
  for (const x of p.bag) {
    if (!fitSlots(x, g.content, p.cls, p.level).includes(worn)) continue;
    const gain = bestSlot(p, x, g.content)?.gain ?? 0;
    if (gain > top) {
      top = gain;
      back = x;
    }
  }
  if (back) {
    if (equip(g, back, true, worn)) g.say(msg`Tu remets ${back} à la place de ${commission}.`, 'dim', 'loot');
  } else if (!bagFull(g)) unequip(g, worn);
}

/**
 * Puts an item on: in the slot that suits the hero best, or in `into` (the slot the player dropped it on) when it goes there.
 * What it pushes out goes to the bag, the first piece into the cell the item came from. Armor stays as it is while a fight is on.
 */
export function equip(g: Game, it: Item, silent = false, into?: SlotKey): boolean {
  const p = g.player;
  // A bag goes to a bag slot (bags.ts), when it adds cells.
  if (isBag(it)) {
    if (!bagUp(g, it)) {
      g.say(tr('Tes sacs sont déjà aussi grands.'), 'red');
      return false;
    }
    wearBag(g, it, silent);
    return true;
  }
  if (!rankAllows(g, it)) {
    const side = raceById(g.content, p.race)?.faction === 'horde' ? 'horde' : 'alliance';
    g.say(tr`Grade ${itemRank(g.content, it.id)} requis (${rankTitle(side, itemRank(g.content, it.id))}).`, 'red');
    return false;
  }
  const at = bestSlot(p, it, g.content);
  if (!at) {
    const from = wearLevel(it, g.content, p.cls, p.talents);
    // A weapon carries a type too (`Épée`): only an armor type is worn.
    const armor = armorRank(it.type) >= 0 ? tr(it.type!).toLowerCase() : null;
    g.say(
      from === null
        ? tr('Ta classe ne peut pas utiliser cet objet.')
        : from > (it.req ?? 0) && p.level < from
          ? armor
            ? tr`Tu porteras les ${armor} au niveau ${from}.`
            : tr`Tu manieras une arme en main gauche au niveau ${from}.`
          : tr`Il faut être niveau ${it.req} pour porter cet objet.`,
      'red',
    );
    return false;
  }
  // The slot the player dropped it on (a ring on the second finger, a one-hander in the off hand), when the item goes there.
  if (into) {
    if (!fitSlots(it, g.content, p.cls, p.level).includes(into)) {
      g.say(tr('Cet objet ne va pas dans cet emplacement.'), 'red');
      return false;
    }
    at.slot = into;
  }
  if (armorLocked(g, at.slot)) return false;
  const eq = p.equipment;
  // A two-hander frees the off hand; an off-hand item frees a two-hander.
  const out = [eq[at.slot]];
  const free = (k: 'weapon' | 'offhand') => {
    out.push(eq[k]);
    delete eq[k];
  };
  if (at.slot === 'weapon' && it.hand === 'two') free('offhand');
  if (at.slot === 'offhand' && eq.weapon?.hand === 'two') free('weapon');
  eq[at.slot] = it;
  const i = p.bag.indexOf(it);
  if (i >= 0) p.bag.splice(i, 1);
  // The piece it replaces takes its cell in the bag, as in the game (a second piece freed, the first free cell); a worn item has none.
  const cell = it.cell;
  delete it.cell;
  let first = true;
  for (const old of out) {
    if (!old) continue;
    bagPut(g, old, countOf(old), false, first ? cell : undefined);
    first = false;
  }
  if (!silent) g.say(msg`Tu équipes ${it}. Score d’équipement : ${gearScore(p, g.content)}.`, 'dim');
  g.touch('inventory', 'save');
  return true;
}

/**
 * Takes a worn piece off into the bag (the `unequip` command: the player drags it out of the character window), as in the
 * game: into `cell` when it is empty (else the first free cell); onto a bag item that goes in that slot, the two swap (that
 * item is put on there, the piece takes its cell). False, and said, when the bag is full or the item under it doesn't go there.
 */
export function unequip(g: Game, slot: SlotKey, cell?: number): boolean {
  const p = g.player;
  const it = DOLL_SLOTS.includes(slot) ? p.equipment[slot] : undefined;
  if (!it) return false;
  if (armorLocked(g, slot)) return false;
  const room = bagRoom(g);
  if (cell !== undefined) {
    if (!Number.isInteger(cell) || cell < 0 || cell >= room) return false;
    pinBag(p.bag, room);
    const under = bagLayout(p.bag, room)[cell];
    if (under !== null) return equip(g, p.bag[under], false, slot);
  }
  if (bagFull(g)) {
    g.say(tr('Ton sac est plein.'), 'red');
    return false;
  }
  delete p.equipment[slot];
  bagPut(g, it, countOf(it), false, cell);
  g.say(msg`Tu retires ${it}. Score d’équipement : ${gearScore(p, g.content)}.`, 'dim');
  g.touch('inventory', 'save');
  return true;
}

/**
 * A worn piece dragged onto another slot of the doll (the `moveWorn` command): a ring to the other finger, a trinket to the
 * other slot, a one-hander between the hands of a class that wields two. The two slots swap what they hold; false when
 * either piece doesn't go where it would land.
 */
export function moveWorn(g: Game, from: SlotKey, to: SlotKey): boolean {
  const p = g.player;
  const eq = p.equipment;
  if (!DOLL_SLOTS.includes(from) || !DOLL_SLOTS.includes(to) || from === to) return false;
  const a = eq[from];
  const b = eq[to];
  if (!a) return false;
  if (armorLocked(g, from, to)) return false;
  if (!fitSlots(a, g.content, p.cls, p.level).includes(to) || (b && !fitSlots(b, g.content, p.cls, p.level).includes(from))) {
    g.say(tr('Cet objet ne va pas dans cet emplacement.'), 'red');
    return false;
  }
  eq[to] = a;
  if (b) eq[from] = b;
  else delete eq[from];
  g.touch('inventory', 'save');
  return true;
}

/* ---------- the bag: stacks, room, and what waits for the innkeeper ---------- */

/** How many of it a stack holds. */
export const countOf = (it: Item): number => it.count ?? 1;

/** What a stack sells for. */
export const worth = (it: Item): number => it.price * countOf(it);

/** « Croc ébréché ×3 »: the count after a stack's name, for the chat. */
export const times = (it: Item, n: number = countOf(it)): string => (n > 1 ? ` ×${n}` : '');

/**
 * How many of an item a bag slot holds: its template's stack (the world's, so a saved item needn't carry it), else
 * one (gear, and a procedural item, which has no template).
 */
export function stackSize(g: Game, it: Item): number {
  return it.id ? Math.max(1, g.content.items[it.id]?.stack ?? it.stack ?? 1) : 1;
}

/** The same thing, for a stack: one template. */
const sameStack = (a: Item, b: Item): boolean => !!a.id && a.id === b.id;

const setCount = (it: Item, n: number): void => {
  if (n > 1) it.count = n;
  else delete it.count;
};

/** How many of an item (by template id) the bag holds, all its stacks together. */
export const itemCount = (p: { bag: readonly Item[] }, id: string): number => p.bag.reduce((s, it) => s + (it.id === id ? countOf(it) : 0), 0);

/**
 * Takes `n` of an item (by template id) out of the bag, walking every stack of it, the first stacks first (a stack emptied leaves the
 * bag). Returns how many came out: fewer than `n` when the bag held fewer.
 */
export function removeItems(p: { bag: Item[] }, id: string, n: number): number {
  let left = Math.max(0, Math.floor(n));
  for (let i = 0; i < p.bag.length && left > 0; ) {
    const s = p.bag[i];
    if (s.id !== id) {
      i++;
      continue;
    }
    const take = Math.min(left, countOf(s));
    left -= take;
    if (take >= countOf(s)) p.bag.splice(i, 1);
    else {
      setCount(s, countOf(s) - take);
      i++;
    }
  }
  return Math.max(0, Math.floor(n)) - left;
}

/**
 * What the hero has no use for, and the innkeeper buys back each night: what the class can't use and what is
 * no better than the worn items (vendor trash, trade goods, gear outgrown). Items for a near later level stay, and so does
 * a piece of the hero's Dungeon Set (its first copy, while none is worn: sets.ts keptPiece), which the set counts, and, at the
 * level cap, the materials an emissary takes for reputation (turnin.ts keptMaterial). A bag
 * stays while it would add cells (bags.ts bagUp: waiting to be worn), else it is junk like the rest. An item a loot condition of the world
 * asks the hero to hold (the Argent Dawn Commission: loot-conditions.ts heldByConditions) is never junk: selling it closes the drops that ask for it (#168).
 */
export function isJunk(g: Game, it: Item): boolean {
  // The copies its quests still ask are for them: the inn doesn't buy them, a full bag doesn't throw them away, « Seulement l'utile » picks
  // them up (quest-items.ts keptForQuest); a copy past the count is judged below like any item (#164).
  if (keptForQuest(g, it)) return false;
  if (it.id && heldByConditions(g.content).has(it.id)) return false;
  if (isMark(g.content, it.id)) return false; // a Mark of Honor waits for the quartermaster's quests (#243)
  if (!rankAllows(g, it)) return false; // a rank piece waits for the rank, never sold (#243)
  if (isBag(it)) return !bagUp(g, it);
  // A potion of a better tier than the one carried waits in the bag to take over the stack at the night (road.ts adoptPotions): never junk.
  if (it.kind === 'potion' && betterPotion(g, it)) return false;
  const wl = wearLevel(it, g.content, g.player.cls, g.player.talents) ?? 0;
  // Kept for a level not far off (a hunter keeps a req-36 mail piece for 40, not a req-22 one).
  const later = usable(g, it) && g.player.level < wl && wl - (it.req ?? 0) <= CONFIG.gear.fit.laterGap;
  // A shirt or a tabard that dresses an empty cosmetic slot waits to be worn, whatever it scores (nothing).
  if (isCosmetic(it) && fillsSlot(g.player, it, g.content)) return false;
  // A conjured stone is kept, worn or not (a Healthstone, a Spellstone to use, a Firestone the off hand doesn't take): selling it for nothing
  // would only have the warlock conjure it again on the next outing (sim/stones.ts).
  if (it.cast || it.heldProc) return false;
  return !later && !keptPiece(g, it) && !keptMaterial(g, it) && !keptCraft(g, it) && !keptBuff(g, it) && !mantleOf(g.content, it.id) && (upGain(g, it) ?? 0) <= 0;
}

/** No slot left for a new stack. */
export const bagFull = (g: Game): boolean => g.player.bag.length >= bagRoom(g);

/**
 * A full bag: the cheapest junk stack is thrown away for `it`, if `it` is worth more (anything that isn't
 * junk is). False when nothing can go.
 */
function makeRoom(g: Game, it: Item): boolean {
  const bag = g.player.bag;
  let low = -1;
  bag.forEach((s, k) => {
    if (isJunk(g, s) && (low < 0 || worth(s) < worth(bag[low]))) low = k;
  });
  if (low < 0 || (isJunk(g, it) && worth(bag[low]) >= worth(it))) return false;
  const [out] = bag.splice(low, 1);
  g.say(msg`Sac plein : tu jettes ${out}${times(out)} pour prendre ${it}${times(it)}.`, 'faint', 'loot');
  return true;
}

/**
 * `count` of an item into the bag: a potion of the line the hero carries (or none is) first into the potion stack
 * (road.ts stackPotion; a better tier than the one carried waits in the bag, road.ts betterPotion), then onto the stacks of the same item, then into free slots, a full bag making
 * room. A bag that adds cells goes on instead of taking a cell, one at a time, with « Équiper les améliorations » (bags.ts),
 * even into a full bag. Returns how many were left behind, said in the chat (`quiet`: not said, the loot window's click
 * keeps them on the corpse: sim/loot-window.ts). A new stack takes the first free cell of the bag (bag-cells.ts), or `cell`
 * when that one is free (the cell of the piece it replaces), and stays there.
 */
export function bagPut(g: Game, it: Item, count: number = countOf(it), quiet = false, cell?: number): number {
  const bag = g.player.bag;
  const max = stackSize(g, it);
  let left = count - stackPotion(g, it, count);
  if (left <= 0) return 0;
  while (left > 0 && g.player.autoEquip && bagUp(g, it)) {
    const one: Item = { ...it };
    delete one.count;
    wearBag(g, one);
    left--;
  }
  if (left <= 0) return 0;
  for (const s of bag) {
    if (!left || max <= 1) break;
    const n = sameStack(s, it) ? Math.min(left, max - countOf(s)) : 0;
    if (n <= 0) continue;
    setCount(s, countOf(s) + n);
    left -= n;
  }
  while (left > 0) {
    const n = Math.min(left, max);
    const piece: Item = { ...it };
    setCount(piece, n);
    delete piece.cell;
    if (bagFull(g) && !makeRoom(g, piece)) break;
    // Every item already in keeps its cell; the new one takes a free one.
    const room = bagRoom(g);
    pinBag(bag, room);
    const at = freeCell(bag, room, cell);
    if (at >= 0) piece.cell = at;
    bag.push(piece);
    left -= n;
  }
  if (left && !quiet) g.say(msg`Sac plein : tu laisses ${it}${times(it, left)}.`, 'orange', 'loot');
  g.touch('inventory', 'save');
  return left;
}

/**
 * A save with more items than the bag has room for (from before the stone and the supplies took their
 * slots): the cheapest go, sold on load. Then every item gets its cell (a save from before the cells: in the bag's order).
 */
export function fitBag(g: Game): void {
  const p = g.player;
  while (p.bag.length > bagRoom(g)) {
    const i = p.bag.reduce((low, it, k) => (worth(it) < worth(p.bag[low]) ? k : low), 0);
    const [it] = p.bag.splice(i, 1);
    p.gold += worth(it);
    g.say(msg`Sac plein : ${it}${times(it)} vendu ${money(worth(it))}.`, 'faint');
  }
  pinBag(p.bag, bagRoom(g));
}

/**
 * The player drags an item of the bag from a cell to another (the `moveBagItem` command; cells as bag-cells.ts counts them).
 * As in the game: onto an empty cell it moves there; onto a stack of the same item with room it tops that stack up (what
 * doesn't fit stays where it was); onto anything else the two swap cells. The bag's own order, which the rules read, doesn't
 * change. False when there is nothing to move.
 */
export function moveBag(g: Game, from: number, to: number): boolean {
  const p = g.player;
  const room = bagRoom(g);
  const inRoom = (c: number): boolean => Number.isInteger(c) && c >= 0 && c < room;
  if (!inRoom(from) || !inRoom(to) || from === to) return false;
  pinBag(p.bag, room);
  const cells = bagLayout(p.bag, room);
  const a = cells[from];
  if (a === null) return false;
  const src = p.bag[a];
  const b = cells[to];
  const dst = b === null ? null : p.bag[b];
  const max = dst ? stackSize(g, dst) : 1;
  if (dst && sameStack(src, dst) && max > 1 && countOf(dst) < max) {
    const n = Math.min(countOf(src), max - countOf(dst));
    setCount(dst, countOf(dst) + n);
    if (n >= countOf(src)) p.bag.splice(a, 1);
    else setCount(src, countOf(src) - n);
  } else {
    if (dst) dst.cell = from;
    src.cell = to;
  }
  g.touch('inventory', 'save');
  return true;
}

/**
 * A won or picked-up item: auto-equips upgrades when the option is on; a wished one leaves the wishlist. `quiet`: a full
 * bag that can't take it says nothing and keeps it out (false: the loot window's click leaves it on the corpse).
 */
export function addBag(g: Game, it: Item, quiet = false): boolean {
  const p = g.player;
  // (A bag is worn by bagPut.)
  const up = p.autoEquip && !isBag(it) && isUp(g, it);
  // An upgrade of armor won in a fight stays in the bag and is worn when the fight ends (wearWaiting); a weapon is worn at once.
  const slot = up && inFight(g) ? bestSlot(p, it, g.content, undefined, autoLocked(g))?.slot : undefined;
  if (up && !(slot && armorSlot(slot))) {
    p.bag.push(it);
    autoWear(g, it);
  } else {
    const left = bagPut(g, it, countOf(it), quiet);
    if (left && quiet) return false;
    if (up && !left) waiting.set(g, [...(waiting.get(g) ?? []), p.bag[p.bag.length - 1]]);
  }
  g.emit({ type: 'item', item: it });
  if (it.id) g.zone?.sum?.loot.push(it.id);
  gotItem(g, it);
  g.touch('inventory', 'save');
  return true;
}

export function addLoot(g: Game, item: Item, who: string, how: string): void {
  // Tagged with where it was won, so the history groups by outing or run (the callers know nothing of it).
  const run = g.mode === 'dungeon' ? g.run : null;
  const kind: TripKind = run ? (run.raid ? 'raid' : 'dungeon') : 'zone';
  g.lootLog.unshift({ item, who, how, time: g.time, trip: g.player.trips, kind, place: run ? run.dungeon.id : g.player.zone });
  if (g.lootLog.length > CONFIG.loot.logMax) g.lootLog.length = CONFIG.loot.logMax;
  g.touch('lootLog', 'save');
}

/** « Vendre » in the bag: the whole stack, and only to the innkeeper, while their window is open. */
export function sellAt(g: Game, index: number): boolean {
  const p = g.player;
  const it = p.bag[index];
  if (!it) return false;
  if (!g.zone.shop) {
    g.say(tr('L’aubergiste n’est pas là : on lui vend son butin à l’auberge.'), 'red');
    return false;
  }
  p.bag.splice(index, 1);
  p.gold += worth(it);
  stat(g, 'goldSold', worth(it));
  g.say(msg`Tu vends ${it}${times(it)} pour ${money(worth(it))}.`, 'faint', 'loot');
  g.touch('inventory', 'hud', 'save', 'shop');
  return true;
}

/** « Équiper » an item of the bag, or the drag that drops it on a slot of the doll (`into`). */
export function equipAt(g: Game, index: number, into?: SlotKey): void {
  const it = g.player.bag[index];
  if (it) equip(g, it, false, into);
}

/** What the innkeeper bought back on a night: how many items, for how much copper. */
export interface InnSale {
  n: number;
  copper: number;
}

/**
 * At the inn, before the restock (so it pays for the supplies): the innkeeper buys back all the junk in the
 * bag, in one chat line naming each item sold (two stacks of one item as one), so the chat keeps the trace.
 */
export function innSale(g: Game): InnSale {
  const p = g.player;
  const sale: InnSale = { n: 0, copper: 0 };
  const sold: Array<{ it: Item; n: number }> = [];
  for (let i = p.bag.length - 1; i >= 0; i--) {
    const it = p.bag[i];
    if (!isJunk(g, it)) continue;
    sale.n += countOf(it);
    sale.copper += worth(it);
    p.bag.splice(i, 1);
    sold.unshift({ it, n: countOf(it) });
  }
  if (!sale.n) return sale;
  p.gold += sale.copper;
  stat(g, 'goldSold', sale.copper);
  // Two stacks of one item read as one, where the first stood; its link's tooltip prices the whole count.
  const list: Array<{ it: Item; n: number }> = [];
  for (const s of sold) {
    const same = s.it.id != null ? list.find((x) => x.it.id === s.it.id) : undefined;
    if (same) same.n += s.n;
    else list.push({ ...s });
  }
  const segs = listSegs(list.map(({ it, n }) => ({ it: n === countOf(it) ? it : { ...it, count: n }, n })));
  g.say([tr('L’aubergiste te rachète ton butin : '), ...segs, ` (${money(sale.copper)}).`], 'dim', 'loot');
  g.touch('inventory', 'hud', 'save');
  return sale;
}
