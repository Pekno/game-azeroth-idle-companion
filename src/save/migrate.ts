import { CONFIG } from '../sim/config.ts';
import type { Content } from '../content/types.ts';
import type { ContactSave, FormerSave, Item, MemberSave, Player, SlotKey } from '../sim/types.ts';
import { defaultSave } from '../sim/player.ts';
import { rareLeftAll } from '../sim/rares.ts';
import { spawnLeftAll } from '../sim/spawn-state.ts';
import { ROLES, SLOTS } from '../sim/types.ts';
import type { ItemV2, MemberV2, OutingSave, RosterV5, SaveSource, SaveV1, SaveV2, SaveV3, SaveV4, SideSave } from './schema.ts';
import { LEGACY_KEYS, SAVE_KEY } from './schema.ts';
import { addHero, emptyRoster, freeId, sideKey } from './roster.ts';
import { KINDS, QUALITIES, isObj, list, masteryValue, pvpMasteryValue, nonNull, num, oneOf, str, strList, type Obj } from './sanitize/shared.ts';
import { sanitizeV4 } from './sanitize/index.ts';
import { sanitizeTips } from './sanitize/tips.ts';
import { normalizeVersion } from '../version.ts';

export { sanitizeV4 };

/* Pure save migrations and sanitizing. No storage access here: see storage.ts. */


/* ---------- v1 → v2 (same rules as the prototype) ---------- */

export function migrateV1(o: SaveV1): SaveV2 {
  const out: SaveV2 = {};
  if (o.lvl != null) out.lvl = o.lvl;
  if (o.xp != null) out.xp = o.xp;
  if (o.gold != null) out.gold = o.gold;
  if (o.rep != null) out.rep = o.rep;
  if (o.runs != null) out.runs = o.runs;
  out.guild = {
    members: list(o.recruits).filter(isObj).map((m) => ({
      n: m.n as string, cls: m.cls as string, col: m.col as string, r: m.r as string, lv: o.lvl || 18, loy: 55,
    })),
  };
  if (o.comp?.n) out.compName = o.comp.n;
  return out;
}

/* ---------- v2 → v4 ---------- */

/** Parses the prototype's preformatted stat lines back into structured data. */
export function itemFromV2(raw: unknown): Item | null {
  if (!isObj(raw)) return null;
  const o = raw as ItemV2;
  if (typeof o.n !== 'string' || !o.n) return null;
  const it: Item = {
    name: o.n,
    quality: oneOf(o.q, QUALITIES, 'white'),
    kind: oneOf(o.k, KINDS, 'ring'),
    use: strList(o.use),
    level: num(o.lv, 0, 0),
    price: num(o.pr, 0, 0),
    stats: [],
  };
  if (SLOTS.includes(o.sk as SlotKey)) it.slot = o.sk as SlotKey;
  if (typeof o.eq === 'string' && o.eq) it.effect = o.eq;
  for (const line of strList(o.st)) {
    let m: RegExpExecArray | null;
    if ((m = /^(\d+) - (\d+) Dégâts\|Vitesse (\d+(?:,\d+)?)$/.exec(line))) {
      it.dmg = { min: +m[1], max: +m[2], speed: parseFloat(m[3].replace(',', '.')) };
    } else if (/dégâts par seconde\)$/.test(line)) {
      // derived from dmg, recomputed by the tooltip
    } else if ((m = /^(\d+) Armure$/.exec(line))) {
      it.armor = +m[1];
    } else if ((m = /^\+(\d+) (.+)$/.exec(line))) {
      it.stats.push({ stat: m[2], v: +m[1] });
    } else {
      (it.extra ??= []).push(line);
    }
  }
  return it;
}

/** A prototype member: what it knew of one (sanitizeV4 fills in the rest: memberV3). */
function memberFromV2(raw: unknown, level: number): Pick<MemberSave, 'name' | 'cls' | 'role' | 'level' | 'loyalty'> | null {
  if (!isObj(raw)) return null;
  const m = raw as MemberV2;
  if (typeof m.n !== 'string' || !m.n || typeof m.cls !== 'string') return null;
  return {
    name: m.n,
    cls: m.cls,
    role: oneOf(m.r, ROLES, 'dps'),
    level: num(m.lv, level, 1),
    loyalty: num(m.loy, CONFIG.guild.defaultLoyalty, 0, 100),
  };
}

/** The prototype had no character creation: the hero gets the defaults (the content's default class, the druid). */
export function migrateV2(o: SaveV2, nowMs: number, defaults: SaveV4): SaveV4 {
  const level = num(o.lvl, defaults.level, 1);
  const eq: Obj = isObj(o.eq) ? o.eq : {};
  const equipment: Obj = {};
  for (const k of SLOTS) {
    const it = itemFromV2(eq[k]);
    if (it) equipment[k] = it;
  }
  return sanitizeV4(
    {
      v: 4,
      level,
      xp: o.xp,
      gold: o.gold,
      rep: o.rep,
      runs: o.runs,
      autoEquip: o.autoEq,
      deserterMs: typeof o.desUntil === 'number' ? o.desUntil - nowMs : 0,
      companion: o.compName ?? null,
      bag: list(o.bag).map(itemFromV2).filter(nonNull),
      equipment,
      // The prototype's guild predates the charter: with members, it is a founded one.
      guild: (() => {
        const members = list(o.guild?.members).map((m) => memberFromV2(m, level)).filter(nonNull);
        return { name: o.guild?.name, founded: members.length > 0, members };
      })(),
    },
    defaults,
  );
}

/* ---------- v3 → v4 ---------- */

/** Same fields, no hero yet: v3 heroes were all the content's default class, with no name and no race. */
export function migrateV3(o: SaveV3, defaults: SaveV4): SaveV4 {
  // A v3 guild with members and no `founded` flag predates the charter: it is a founded one.
  const g: Obj = isObj(o.guild) ? o.guild : {};
  const guild = { ...g, founded: typeof g.founded === 'boolean' ? g.founded : list(g.members).length > 0 };
  return sanitizeV4({ ...o, guild, v: 4, name: defaults.name, race: defaults.race, gender: defaults.gender, cls: defaults.cls, zone: defaults.zone }, defaults);
}


/* ---------- loading ---------- */

/**
 * Reads the newest single-hero save available (v4 and older: the roster's predecessors), migrating older formats.
 * `read` is a key → string lookup (localStorage.getItem in the browser). loadRoster is the entry point since v5.
 */
export function loadSave(
  read: (key: string) => string | null,
  nowMs: number,
  defaults: SaveV4,
  /** The content the save is for: the wishlist, the tabards, the rares… keep what it knows. */
  content?: Content,
): { save: SaveV4 | null; from: SaveSource } {
  const parse = (key: string): Obj | null => {
    try {
      const t = read(key);
      const v: unknown = t ? JSON.parse(t) : null;
      return isObj(v) ? v : null;
    } catch {
      return null;
    }
  };
  const v4 = parse(LEGACY_KEYS.v4);
  if (v4) return { save: sanitizeV4(v4, defaults, content), from: 'v4' };
  const v3 = parse(LEGACY_KEYS.v3);
  if (v3) return { save: migrateV3(v3 as SaveV3, defaults), from: 'v3' };
  const v2 = parse(LEGACY_KEYS.v2);
  if (v2) return { save: migrateV2(v2 as SaveV2, nowMs, defaults), from: 'v2' };
  const v1 = parse(LEGACY_KEYS.v1);
  if (v1) return { save: migrateV2(migrateV1(v1 as SaveV1), nowMs, defaults), from: 'v1' };
  return { save: null, from: null };
}

/* ---------- the roster (v5) ---------- */

/** More sides than the content has factions is garbage. */
const SIDE_KEYS_MAX = 10;

/**
 * Coerces anything into a valid RosterV5, reusing sanitizeV4 for every field of the hero and of the shared ones:
 * - each side (only those of a faction the content's races have) goes through sanitizeV4 as the guild and finder
 *   reputation of a hero with the default everything else, and keeps those;
 * - each hero goes through sanitizeV4 joined with the (sanitized) fields of their side, so the companion check
 *   rules and every other field are the single hero's, then is split back (a hero whose side is missing gets the defaults);
 * - ids are unique (a missing or taken one: the next free `hN`), names are unique case-insensitively (a later duplicate is
 *   dropped), at most CONFIG.roster.max heroes, `last` names a kept hero else null, `savedAt` a whole number ≥ 0.
 */
export function sanitizeRoster(raw: unknown, content: Content): RosterV5 {
  const o: Obj = isObj(raw) ? raw : {};
  const d = defaultSave(content);
  const factions = new Set(content.races.map((r) => r.faction));
  const sides: Partial<Record<string, SideSave>> = {};
  if (isObj(o.sides)) {
    for (const [key, v] of Object.entries(o.sides).slice(0, SIDE_KEYS_MAX)) {
      if (!factions.has(key) || !isObj(v)) continue;
      const s = sanitizeV4({ guild: v.guild, rep: v.rep, namesMet: v.namesMet }, d, content);
      sides[key] = { guild: s.guild, rep: s.rep, namesMet: s.namesMet };
    }
  }
  const out: RosterV5 = { ...emptyRoster(), sides };
  const names = new Set<string>();
  for (const c of list(o.chars)) {
    if (out.chars.length >= CONFIG.roster.max) break;
    if (!isObj(c)) continue;
    const rawId = typeof c.id === 'string' ? c.id.trim().slice(0, 40) : '';
    const id = rawId && !out.chars.some((x) => x.id === rawId) ? rawId : freeId(out);
    // The side the hero's race plays on (an unknown race falls back like createPlayer's) and its fields, joined for sanitizeV4.
    const side = sides[sideKey(content, str(c.race, d.race))];
    const s = sanitizeV4({ ...c, guild: side?.guild, rep: side?.rep, namesMet: side?.namesMet }, d, content);
    const key = s.name.trim().toLowerCase();
    if (names.has(key)) continue;
    names.add(key);
    const { v: _v, guild: _g, rep: _r, namesMet: _n, ...hero } = s;
    out.chars.push({ ...hero, id });
  }
  // The version read last: `X.Y.Z`, or what a build before v0.177.0 wrote (a number, or its text): 117 is 0.117.0.
  const notesSeen = normalizeVersion(o.notesSeen) ?? undefined;
  const tips = sanitizeTips(o, out.chars, content);
  return {
    ...out,
    ...tips,
    last: typeof o.last === 'string' && out.chars.some((c) => c.id === o.last) ? o.last : null,
    savedAt: Math.round(num(o.savedAt, 0, 0)),
    ...(notesSeen ? { notesSeen } : {}),
  };
}

/**
 * Reads the roster: the v5 key first, then the v5 roster under the working name's key (LEGACY_KEYS.v5, issue #89: the next write moves it
 * to SAVE_KEY), else the newest single-hero save (loadSave: v4 and older) as a roster of one, whose guild and
 * reputation go to the hero's side, who is `last`, and whose `savedAt` is the save's. No save at all: an empty
 * roster (the first visit: the creation screen). A v5 key that does not parse falls through to the older ones.
 */
export function loadRoster(read: (key: string) => string | null, nowMs: number, content: Content): { roster: RosterV5; from: SaveSource } {
  for (const key of [SAVE_KEY, LEGACY_KEYS.v5]) {
    try {
      const t = read(key);
      const v: unknown = t ? JSON.parse(t) : null;
      if (isObj(v)) return { roster: sanitizeRoster(v, content), from: 'v5' };
    } catch {
      // unreadable: the older keys
    }
  }
  const { save, from } = loadSave(read, nowMs, defaultSave(content), content);
  if (!save) return { roster: emptyRoster(), from: null };
  const roster = addHero(emptyRoster(), save, 'h1', content);
  // A save from before the roster has never recorded a tip: what the hero's record proves they met is seen (a returning player is not taught again).
  return { roster: { ...roster, ...sanitizeTips({}, roster.chars, content), last: 'h1', savedAt: save.savedAt }, from };
}

/** A member as saved: no presence, no own run under way, no warning said, no looks (they come from the name). */
const memberSave = ({ name, cls, role, level, loyalty, gear, xp, traits, dkp, pace, got, mastery, pvpMastery, insightPvp, known, train, sulk, since, runs, raids, bosses, trained, trial, audit, insight, note, crafts, recipes, craftCds }: MemberSave): MemberSave => ({
  name, cls, role, level, loyalty, ...(gear && Object.keys(gear).length ? { gear: { ...gear } } : {}), xp, traits: [...traits], dkp, pace: pace ?? 1, ...(got?.length ? { got: [...got] } : {}),
  ...(mastery !== undefined ? { mastery: masteryValue(mastery, CONFIG.mastery.start) } : {}),
  ...(pvpMastery !== undefined ? { pvpMastery: pvpMasteryValue(pvpMastery, CONFIG.mastery.start) } : {}),
  ...(insightPvp ? { insightPvp } : {}),
  // An empty list of tags seen is kept when they have tags (it says none seen, where a missing one says all).
  ...(known && (known.length || traits.length) ? { known: [...known] } : {}),
  ...(train ? { train: { ...train } } : {}),
  ...(sulk ? { sulk } : {}),
  ...(since !== undefined ? { since } : {}), ...(runs !== undefined ? { runs } : {}), ...(raids !== undefined ? { raids } : {}),
  ...(bosses !== undefined ? { bosses } : {}), ...(trained !== undefined ? { trained } : {}),
  ...(trial ? { trial } : {}), ...(audit ? { audit } : {}), ...(insight ? { insight } : {}),
  ...(note ? { note } : {}),
  ...(crafts && Object.keys(crafts).length ? { crafts: { ...crafts } } : {}),
  ...(recipes?.length ? { recipes: [...recipes] } : {}),
  ...(craftCds && Object.keys(craftCds).length ? { craftCds: { ...craftCds } } : {}),
});

/** A contact or an applicant as saved: a copy, the optional fields only when set. */
const contactSave = (c: ContactSave): ContactSave => ({
  name: c.name, cls: c.cls, role: c.role, level: c.level, traits: [...c.traits], known: [...c.known],
  ...(c.aff !== undefined ? { aff: c.aff } : {}), ...(c.bosses !== undefined ? { bosses: c.bosses } : {}), ...(c.why ? { why: c.why } : {}),
  ...(c.met ? { met: { ...c.met } } : {}), ...(c.times !== undefined ? { times: c.times } : {}),
});

/** A former member as saved: a contact, plus the note, the insight and when and how they left. */
const formerSave = (f: FormerSave): FormerSave => ({
  ...contactSave(f), ...(f.note ? { note: f.note } : {}), ...(f.insight ? { insight: f.insight } : {}), ...(f.insightPvp ? { insightPvp: f.insightPvp } : {}), left: f.left, was: f.was,
});

/**
 * Runtime player → save (drops presence and other session-only fields), with the outing under way (sim/resume.ts
 * outingSave) and when it is written (wall-clock ms: storage.ts writeSave passes the clock; 0 unknown).
 */
export function toSave(p: Player, outing: OutingSave | null = null, savedAt = 0): SaveV4 {
  return {
    v: 4,
    name: p.name,
    race: p.race,
    gender: p.gender,
    cls: p.cls,
    level: p.level,
    mastery: p.mastery,
    pvpMastery: p.pvpMastery,
    xp: p.xp,
    gold: p.gold,
    rep: p.rep,
    namesMet: p.namesMet,
    runs: p.runs,
    autoEquip: p.autoEquip,
    deserterMs: p.deserterMs,
    companion: p.companion,
    bag: p.bag,
    bags: p.bags.map((b) => (b ? { ...b } : null)),
    equipment: p.equipment,
    guild: {
      name: p.guild.name,
      founded: p.guild.founded,
      tier: p.guild.tier,
      places: p.guild.places,
      members: p.guild.members.map(memberSave),
      lootRule: p.guild.lootRule,
      renown: p.guild.renown,
      contacts: p.guild.contacts.map(contactSave),
      applicants: p.guild.applicants.map(contactSave),
      applicantsIn: p.guild.applicantsIn,
      ...(p.guild.foundedWeek ? { foundedWeek: p.guild.foundedWeek } : {}),
      ...(Object.keys(p.guild.raidFirsts).length ? { raidFirsts: { ...p.guild.raidFirsts } } : {}),
      poachIn: p.guild.poachIn,
      ...(p.guild.courtship ? { courtship: { ...p.guild.courtship } } : {}),
      ...(p.guild.kickHeat ? { kickHeat: p.guild.kickHeat } : {}),
      former: p.guild.former.map(formerSave),
    },
    zone: p.zone,
    questsDone: [...p.questsDone],
    questsGiven: [...p.questsGiven],
    questsLater: [...p.questsLater],
    questGot: Object.fromEntries(Object.entries(p.questGot).map(([k, v]) => [k, [...v]])),
    questsGaveAt: { ...p.questsGaveAt },
    questChoice: { ...p.questChoice },
    outingGoal: { ...p.outingGoal },
    wornBelow: p.wornBelow,
    rareSeen: { ...p.rareSeen },
    supplies: { ...p.supplies },
    restock: { ...p.restock },
    supplyLevel: { ...p.supplyLevel },
    supplyPick: { ...p.supplyPick },
    hearthWhenOut: p.hearthWhenOut,
    hearthWhenFull: p.hearthWhenFull,
    autoRepair: p.autoRepair,
    autoBag: p.autoBag,
    settings: { ...p.settings },
    wishlist: [...p.wishlist],
    reputations: { ...p.reputations },
    tabards: [...p.tabards],
    tabard: p.tabard,
    potions: { ...p.potions },
    factionItems: [...p.factionItems],
    attuned: [...p.attuned],
    mount: p.mount,
    raidLocks: Object.fromEntries(Object.entries(p.raidLocks).map(([id, l]) => [id, { ...l, down: [...l.down] }])),
    calendar: { nextId: p.calendar.nextId, events: p.calendar.events.map((e) => ({ ...e })) },
    dkp: p.dkp,
    lootLog: p.lootLog.map(({ item, who, how, trip, kind, place }) => ({ item, who, how, trip, kind, place })),
    trips: p.trips,
    achievements: { ...p.achievements },
    stats: { ...p.stats },
    explored: Object.fromEntries(Object.entries(p.explored).map(([id, seen]) => [id, [...seen]])),
    bossKills: Object.fromEntries(Object.entries(p.bossKills).map(([id, kills]) => [id, [...kills]])),
    role: p.role,
    respecs: p.respecs,
    professions: Object.fromEntries(Object.entries(p.professions).map(([id, v]) => [id, { ...v }])),
    crafts: Object.fromEntries(Object.entries(p.crafts).map(([id, v]) => [id, { ...v }])),
    recipes: [...p.recipes],
    craftCds: Object.fromEntries(Object.entries(p.craftCds).filter(([, ms]) => ms >= 0.5).map(([id, ms]) => [id, Math.round(ms)])),
    craftQueue: p.craftQueue.map((e) => ({ ...e })),
    craftOrders: p.craftOrders.map((o) => ({ ...o, reagents: o.reagents.map((r) => ({ ...r })) })),
    orderWants: [...p.orderWants],
    orderSeq: p.orderSeq,
    spells: [...p.spells],
    bar: p.bar ? [...p.bar] : null,
    formBars: Object.fromEntries(Object.entries(p.formBars).map(([form, bar]) => [form, [...bar]])),
    rares: { ...p.rares },
    rareDown: Object.fromEntries(Object.entries(rareLeftAll(p)).map(([id, ms]) => [id, Math.max(1, Math.round(ms))])),
    spawnDown: spawnLeftAll(p),
    posture: p.posture,
    totems: { ...p.totems },
    poisons: { ...p.poisons },
    spellCds: Object.fromEntries(Object.entries(p.spellCds).filter(([, ms]) => ms >= 0.5).map(([id, ms]) => [id, Math.round(ms)])),
    potionCd: p.potionCd >= 0.5 ? Math.round(p.potionCd) : 0,
    hearthCd: p.hearthCd >= 0.5 ? Math.round(p.hearthCd) : 0,
    ...(p.startBind ? { startBind: [p.startBind[0], p.startBind[1]] as [number, number] } : {}),
    buffs: p.buffs.filter((b) => b.left >= 0.5).map((b) => ({ spell: b.spell, left: Math.round(b.left) })),
    autoBuffs: p.autoBuffs,
    keepFor: [...p.keepFor],
    collections: [...p.collections],
    dummyTries: p.dummyTries.map((t) => ({ ...t })),
    awayHabit: { playMs: Math.round(p.awayHabit.playMs), dungeonMs: Math.round(p.awayHabit.dungeonMs) },
    honor: { ...p.honor, last: p.honor.last ? { ...p.honor.last } : null },
    hunterPet: p.hunterPet ? { ...p.hunterPet } : null,
    mapOrder: p.mapOrder ? { ...p.mapOrder, at: [...p.mapOrder.at] } : null,
    stable: { slots: p.stable.slots, pets: p.stable.pets.map((x) => ({ ...x })) },
    bg: { deserterMs: Math.round(p.bg.deserterMs) },
    marksDone: [...p.marksDone],
    taxi: [...p.taxi],
    talents: { ...p.talents },
    outing,
    savedAt: Math.max(0, Math.round(savedAt)),
  };
}
