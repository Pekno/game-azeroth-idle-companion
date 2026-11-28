import { lineOf } from '../content/index.ts';
import { TOTEM_ELEMENTS } from '../content/types.ts';
import type { Content, SpellDef } from '../content/types.ts';
import { highestRankOf } from './combat/spells.ts';
import { resolveRotation } from './combat/rotation.ts';
import type { Resolved, Unit } from './combat/types.ts';
import { CONFIG } from './config.ts';
import { resistSchoolOf } from './resist-gear.ts';
import { npcTalents } from './talents.ts';
import { totemDrops } from './totems.ts';
import type { MagicSchool, Mate } from './types.ts';

/*
 * A raid's utility (the owner, 2026-11-25, docs/design/decisions/combat.md « A raid brings Classic's raid utility »): what a raid leader assigned, one
 * per raid. Pure and deterministic: a walk of the party's order (the hero first, then the seats), no stream, so a replay brings the same raid.
 * It changes the rotations of a raid's partners and strangers before the pull (the hero keeps their own bar and is left out of the assignment):
 * - the warlocks each lay one curse on the boss in place of Curse of Agony (CONFIG.raid.utility.curses, the first warlock the first line);
 * - the paladins each take one blessing (`blessings`), laid on the seats it suits;
 * - the priests of a race that has Fear Ward ward the tanks, and the first shaman of each group of five plants Tremor Totem, when a foe of the fight casts a fear;
 * - against a boss whose damage is mostly of one school (CONFIG.raid.resist.bosses), the resistance answers: the first paladin of each group of five lays the school's Resistance Aura
 *   in place of their own, the first shaman of each group plants its Resistance Totem in place of that element's usual one, and the first priest of each group casts Shadow Protection on their group (Mark of the Wild's resistance is the druids' own).
 * The talents' debuffs (Shadow Weaving, Improved Scorch) are the talents' own (data), played where a unit holds them.
 * A 40's damage seats bring one Shadow priest, so Shadow Weaving reaches the boss (raid.ts shadowSeatWanted).
 */

const U = CONFIG.raid.utility;

/** The class of a party unit (a creature has none). */
const cl = (u: Unit): string => u.cls ?? '';
/** The talents a person of that seat holds (sim/talents.ts npcTalents). */
const tal = (content: Content, u: Unit) => npcTalents(content, cl(u), u.role ?? 'dps', u.name, u.level);

/** A raid's partners and strangers, in the party's order: the units the assignment dresses. */
const seats = (party: readonly Unit[], cls: string): Unit[] => party.filter((u) => u.kind === 'mate' && u.cls === cls && u.alive);

/** The spell of `line` the unit would cast (its highest rank at its level, a talent's line only with the talent), or null. */
function spellOf(content: Content, u: Unit, line: string): SpellDef | null {
  const l = lineOf(content, cl(u), line);
  return highestRankOf(content, l, null, u.level, tal(content, u));
}

/** A rotation entry for a line at the unit's level, or null. */
function entry(content: Content, u: Unit, line: string): Resolved | null {
  return resolveRotation(content, cl(u), [line], null, u.level, tal(content, u))[0];
}

/** Whether a foe of the fight casts a fear (a spell of its sheet's casts with a fear aura, or one its spell triggers; the engine's AI is built after). */
export function foeFears(content: Content, foes: readonly Unit[]): boolean {
  const fears = (s: SpellDef | undefined, depth: number): boolean =>
    !!s && (s.effects.some((e) => e.kind === 'aura' && e.aura === 'fear') || (depth < 2 && (s.triggers ?? []).some((id) => fears(content.spells[id], depth + 1))));
  return foes.some((f) => f.creature?.casts?.some((c) => fears(content.spells[c.spell], 0)));
}

/** Whom a blessing is laid on (CONFIG.raid.utility.suits). */
function suits(kind: 'all' | 'melee' | 'mana' | 'tank'): ((u: Unit) => boolean) | undefined {
  switch (kind) {
    case 'melee': return (u) => u.autoMelee || u.cls === 'Chasseur';
    case 'mana': return (u) => u.manaMax > 0 && u.role !== 'tank';
    case 'tank': return (u) => u.role === 'tank';
    default: return undefined;
  }
}

/** The warlocks' curses: one line each from `curses`, in place of Curse of Agony; the lines assigned, by unit id. */
function assignCurses(content: Content, party: readonly Unit[]): Map<string, string> {
  const out = new Map<string, string>();
  const locks = seats(party, 'Démoniste');
  U.curses.forEach((line, k) => {
    const u = locks[k];
    if (!u) return;
    const at = u.rotation.findIndex((r) => r.line === U.agony);
    const e = entry(content, u, line);
    if (at < 0 || !e) return;
    u.rotation[at] = e;
    out.set(u.id, line);
  });
  return out;
}

/** The paladins' blessings: each line of `blessings` to the paladin who can cast it and whose seat it prefers, the others untouched. */
function assignBlessings(content: Content, party: readonly Unit[]): Map<string, string> {
  const out = new Map<string, string>();
  const left = seats(party, 'Paladin');
  for (const line of U.blessings) {
    const prefers = U.blessingRoles[line] ?? [];
    const can = left.filter((u) => spellOf(content, u, line));
    can.sort((a, b) => prefers.indexOf(a.role ?? 'dps') - prefers.indexOf(b.role ?? 'dps') || party.indexOf(a) - party.indexOf(b));
    const u = can[0];
    if (!u) continue;
    left.splice(left.indexOf(u), 1);
    const e = entry(content, u, line);
    if (!e) continue;
    const only = suits(U.suits[line] ?? 'all');
    const mine = U.blessings;
    const first = u.rotation.findIndex((r) => mine.includes(r.line));
    u.rotation = u.rotation.filter((r) => !mine.includes(r.line));
    u.rotation.splice(Math.max(0, first), 0, only ? { ...e, only } : e);
    out.set(u.id, line);
  }
  return out;
}

/** Fear Ward on the tanks (a priest of a race that has the line, one tank each in turn), against a fearing foe. */
function assignFearWard(content: Content, party: readonly Unit[], mates: ReadonlyMap<string, Mate>): Map<string, string> {
  const out = new Map<string, string>();
  const races = lineOf(content, 'Prêtre', U.fearWard).races ?? [];
  const priests = seats(party, 'Prêtre').filter((u) => races.includes(mates.get(u.id)?.race ?? ''));
  const tanks = party.filter((u) => u.role === 'tank' && u.kind !== 'pet' && u.kind !== 'totem');
  if (!priests.length || !tanks.length) return out;
  const wards = new Map<Unit, Set<string>>();
  tanks.forEach((t, k) => {
    const p = priests[k % priests.length];
    wards.set(p, (wards.get(p) ?? new Set()).add(t.id));
  });
  for (const [p, ids] of wards) {
    const e = entry(content, p, U.fearWard);
    if (!e) continue;
    p.rotation.unshift({ ...e, only: (u) => ids.has(u.id) });
    out.set(p.id, U.fearWard);
  }
  return out;
}

/** Tremor Totem (its party aura reaches the caster's group of five): the first shaman of each group plants it as their earth totem. Their ids. */
function assignTremor(content: Content, party: readonly Unit[]): string[] {
  const out: string[] = [];
  const groups = new Set<number | undefined>();
  for (const u of seats(party, 'Chaman')) {
    if (groups.has(u.group)) continue;
    const talents = tal(content, u);
    const drop = totemDrops(content, cl(u), u.role ?? 'dps', null, u.level, true, { [U.tremor.element]: U.tremor.line }, talents).find((d) => d.element === U.tremor.element && !d.reserve);
    if (!drop || drop.spell.line !== U.tremor.line) continue;
    groups.add(u.group);
    u.totemDrops = [...(u.totemDrops ?? []).filter((d) => d.element !== U.tremor.element), drop].sort((x, y) => TOTEM_ELEMENTS.indexOf(x.element) - TOTEM_ELEMENTS.indexOf(y.element));
    out.push(u.id);
  }
  return out;
}

/** The first living unit of the class in each group of five (a raid with no groups has one), in the party's order. */
function firstPerGroup(party: readonly Unit[], cls: string): Unit[] {
  const seen = new Set<number | undefined>();
  const out: Unit[] = [];
  for (const u of seats(party, cls)) {
    if (seen.has(u.group)) continue;
    seen.add(u.group);
    out.push(u);
  }
  return out;
}

/** What the resistance answers laid: the unit ids of the paladins' auras, the shamans' totems and the priests' wards. */
export interface ResistAssignment {
  school: MagicSchool | null;
  auras: string[];
  totems: string[];
  wards: string[];
}

/** The resistance answers to a boss of `school`: the paladins' Resistance Aura, the shamans' Resistance Totem, the priests' Shadow Protection, one of each in every group of five. */
function assignResist(content: Content, party: readonly Unit[], school: MagicSchool | null): ResistAssignment {
  const out: ResistAssignment = { school, auras: [], totems: [], wards: [] };
  if (!school) return out;
  const aura = U.resistLines.auras[school];
  if (aura) {
    for (const u of firstPerGroup(party, 'Paladin')) {
      const spell = spellOf(content, u, aura);
      if (!spell) continue;
      u.posture = spell;
      out.auras.push(u.id);
    }
  }
  const totem = U.resistLines.totems[school];
  if (totem) {
    for (const u of firstPerGroup(party, 'Chaman')) {
      const drop = totemDrops(content, cl(u), u.role ?? 'dps', null, u.level, true, { [totem.element]: totem.line }, tal(content, u)).find((d) => d.element === totem.element && !d.reserve);
      if (!drop || drop.spell.line !== totem.line) continue;
      u.totemDrops = [...(u.totemDrops ?? []).filter((d) => d.element !== totem.element), drop].sort((x, y) => TOTEM_ELEMENTS.indexOf(x.element) - TOTEM_ELEMENTS.indexOf(y.element));
      out.totems.push(u.id);
    }
  }
  const ward = U.resistLines.wards[school];
  if (ward) {
    for (const p of firstPerGroup(party, 'Prêtre')) {
      const e = entry(content, p, ward);
      if (!e) continue;
      const group = p.group;
      p.rotation.unshift({ ...e, only: (x) => x.group === group && x.kind !== 'pet' && x.kind !== 'totem' });
      out.wards.push(p.id);
    }
  }
  return out;
}

/** What was assigned: the unit ids by what they bring (the tests and the probes read it). */
export interface RaidAssignment {
  resist: ResistAssignment;
  curses: Map<string, string>;
  blessings: Map<string, string>;
  fearWard: Map<string, string>;
  tremor: string[];
}

/** Dresses the raid's party for a pull against `foes`; returns what it assigned. */
export function raidUtility(content: Content, party: readonly Unit[], mates: ReadonlyMap<string, Mate>, foes: readonly Unit[]): RaidAssignment {
  if (!U.on) return { curses: new Map(), blessings: new Map(), fearWard: new Map(), tremor: [], resist: { school: null, auras: [], totems: [], wards: [] } };
  const fear = foeFears(content, foes);
  return {
    curses: assignCurses(content, party),
    blessings: assignBlessings(content, party),
    fearWard: fear ? assignFearWard(content, party, mates) : new Map(),
    tremor: fear ? assignTremor(content, party) : [],
    resist: assignResist(content, party, resistSchoolOf(foes.flatMap((f) => (f.creature?.id ? [f.creature.id] : [])))),
  };
}
