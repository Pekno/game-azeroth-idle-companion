import { CONFIG } from '../../sim/config.ts';
import { renownStep } from '../../sim/guild.ts';
import type { ContactSave, FormerSave, Gear, MemberSave, Role, Trait } from '../../sim/types.ts';
import { KEPT_TRAITS, LOOT_RULES, ROLES, DOLL_SLOTS, TRAITS } from '../../sim/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { memberCraftsV4 } from './artisans.ts';
import { guildRivalsV4 } from './rivals.ts';
import { isObj, list, masteryValue, pvpMasteryValue, num, oneOf, str, strList } from './shared.ts';

/* The guild, its members (the recruits of the guild-to-be too) and the contacts. */

/**
 * A guild member (a recruit of the guild-to-be before the charter). `xp` and `traits` came with Phase E (no version bump): a member without them gets no progress,
 * no trait; `gs` stays an input only (a number kept as a hint for the gear made when `gear` is missing; never written);
 * `gear` came with the saved, tracked members: slot → item id, only the known slots, a string id of at most 40 characters,
 * whatever the world has is checked at hydration (player.ts runtimeMember), none: missing; `dkp`
 * came with the weekly raid (none: 0), `pace` with the guild's own life (1 when missing, 0.5..1.5, two decimals), `got`
 * with the loot's memory (the item ids they won, once each, the latest CONFIG.loot.gotMax; none: missing). Their level is
 * the game's at most (CONFIG.levels.max): they climb on their own, past the hero.
 */
export function memberV3(raw: unknown, level: number): MemberSave | null {
  if (!isObj(raw) || typeof raw.name !== 'string' || !raw.name || typeof raw.cls !== 'string') return null;
  const lv = Math.round(num(raw.level, Math.min(level, CONFIG.levels.max), 1, CONFIG.levels.max));
  const traits = strList(raw.traits).filter((t): t is Trait => KEPT_TRAITS.includes(t as Trait));
  const mates = traits.filter((t, i) => traits.indexOf(t) === i);
  // The tags of theirs the hero has seen: a unique subset of their traits (missing: absent, hydration says all of them).
  const known = Array.isArray(raw.known) ? strList(raw.known).filter((t, i, all): t is Trait => mates.includes(t as Trait) && all.indexOf(t) === i) : null;
  // A training under way: whole game ms left (1 ms to 8 h) and the points it will give (0..10, two decimals).
  const train = isObj(raw.train) && typeof raw.train.left === 'number' && Number.isFinite(raw.train.left) && typeof raw.train.gain === 'number' && Number.isFinite(raw.train.gain)
    ? { left: Math.round(raw.train.left), gain: Math.round(Math.min(10, Math.max(0, raw.train.gain)) * 100) / 100, ...(raw.train.kind === 'pvp' ? { kind: 'pvp' as const } : {}) }
    : null;
  const got = strList(raw.got).filter((id, i, all) => id && id.length <= 40 && all.lastIndexOf(id) === i).slice(-CONFIG.loot.gotMax);
  const gear: Gear = {};
  if (isObj(raw.gear)) {
    for (const k of DOLL_SLOTS) {
      const id = raw.gear[k];
      if (typeof id === 'string' && id && id.length <= 40) gear[k] = id;
    }
  }
  return {
    name: raw.name,
    cls: raw.cls,
    role: oneOf(raw.role, ROLES, 'dps' as Role),
    level: lv,
    loyalty: num(raw.loyalty, CONFIG.guild.defaultLoyalty, 0, 100),
    ...(typeof raw.gs === 'number' && Number.isFinite(raw.gs) ? { gs: Math.round(num(raw.gs, 0, 0, 1e7)) } : {}),
    ...(Object.keys(gear).length ? { gear } : {}),
    xp: num(raw.xp, 0, 0, 0.9999),
    traits: mates,
    dkp: Math.round(num(raw.dkp, 0, 0, 1e6)),
    pace: Math.round(num(raw.pace, 1, 0.5, 1.5) * 100) / 100,
    ...(got.length ? { got } : {}),
    ...(typeof raw.mastery === 'number' && Number.isFinite(raw.mastery) ? { mastery: masteryValue(raw.mastery, 0) } : {}),
    ...(typeof raw.pvpMastery === 'number' && Number.isFinite(raw.pvpMastery) ? { pvpMastery: pvpMasteryValue(raw.pvpMastery, 0) } : {}),
    ...(known ? { known } : {}),
    ...(train && train.left >= 1 && train.left <= 8 * 3_600_000 ? { train } : {}),
    // A sulk (issue #33): whole game ms left, 1..roadSulkMs, absent for none.
    ...(typeof raw.sulk === 'number' && Number.isFinite(raw.sulk) && Math.round(raw.sulk) >= 1 && Math.round(raw.sulk) <= CONFIG.guild.roadSulkMs ? { sulk: Math.round(raw.sulk) } : {}),
    ...tallies(raw, ['since', 'runs', 'raids', 'bosses', 'trained']),
    // The trial and the evaluation (2026-11-07, no bump): a flag is `true` or absent, the insight 0..100 (absent for 0).
    ...(raw.trial === true ? { trial: true as const } : {}),
    ...(raw.audit === true ? { audit: true as const } : {}),
    ...(typeof raw.insight === 'number' && Number.isFinite(raw.insight) && raw.insight > 0 ? { insight: Math.round(num(raw.insight, 0, 0, 100) * 100) / 100 } : {}),
    ...(typeof raw.insightPvp === 'number' && Number.isFinite(raw.insightPvp) && raw.insightPvp > 0 ? { insightPvp: Math.round(num(raw.insightPvp, 0, 0, 100) * 100) / 100 } : {}),
    ...noteV4(raw.note),
    ...memberCraftsV4(raw),
  };
}

/** A note on a member or a former member (2026-11-15, no bump): trimmed, CONFIG.guild.noteMax characters at most, dropped when empty. */
export function noteV4(raw: unknown): { note?: string } {
  const note = typeof raw === 'string' ? raw.trim().slice(0, CONFIG.guild.noteMax).trim() : '';
  return note ? { note } : {};
}

/** The whole non-negative counts a record names among `keys` (a number that is finite; anything else is dropped). */
export function tallies<K extends string>(raw: Record<string, unknown>, keys: readonly K[]): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  for (const k of keys) if (typeof raw[k] === 'number' && Number.isFinite(raw[k])) out[k] = Math.round(num(raw[k], 0, 0, 1e14));
  return out;
}

/** A contact's last meeting: how, where (a non-empty name of 60 characters at most) and when; null when malformed. */
export function metV4(raw: unknown): ContactSave['met'] | null {
  if (!isObj(raw) || (raw.how !== 'dungeon' && raw.how !== 'raid' && raw.how !== 'road')) return null;
  if (typeof raw.where !== 'string' || !raw.where || raw.where.length > 60) return null;
  if (typeof raw.at !== 'number' || !Number.isFinite(raw.at)) return null;
  return { how: raw.how, where: raw.where, at: Math.round(num(raw.at, 0, 0, 1e14)) };
}

/**
 * A guildless person (a contact, an applicant): a non-empty name of 24 characters at most, a class, a role, a level (1 to the cap),
 * their valid tags and the subset of them the hero has seen, `aff` 0..100 and `bosses` a whole 0..9999 when present, `why` one of
 * the two reasons. Null when it is not one.
 */
export function contactV4(raw: unknown): ContactSave | null {
  if (!isObj(raw) || typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 24 || typeof raw.cls !== 'string' || !raw.cls) return null;
  const traits = strList(raw.traits).filter((t, i, all): t is Trait => (TRAITS as readonly string[]).includes(t) && all.indexOf(t) === i);
  const known = strList(raw.known).filter((t, i, all): t is Trait => traits.includes(t as Trait) && all.indexOf(t) === i);
  return {
    name: raw.name,
    cls: raw.cls,
    role: oneOf(raw.role, ROLES, 'dps' as Role),
    level: Math.round(num(raw.level, 1, 1, CONFIG.levels.max)),
    traits,
    known,
    ...(typeof raw.aff === 'number' && Number.isFinite(raw.aff) ? { aff: Math.round(num(raw.aff, 0, 0, 100) * 100) / 100 } : {}),
    ...(typeof raw.bosses === 'number' && Number.isFinite(raw.bosses) ? { bosses: Math.round(num(raw.bosses, 0, 0, 9999)) } : {}),
    ...(raw.why === 'renown' || raw.why === 'declined' ? { why: raw.why } : {}),
    ...(metV4(raw.met) ? { met: metV4(raw.met)! } : {}),
    ...tallies(raw, ['times']),
  };
}

/** A list of contacts: unique names, none a member's, at most `max`. */
export function contactsV4(raw: unknown, max: number, taken: readonly string[]): ContactSave[] {
  const out: ContactSave[] = [];
  for (const c of list(raw).map(contactV4)) {
    if (out.length >= max) break;
    if (c && !taken.includes(c.name) && !out.some((x) => x.name === c.name)) out.push(c);
  }
  return out;
}

/**
 * A former member (Guild.former, 2026-11-15, no bump): a contact's fields, plus `note`, `insight` 0..100 (absent for 0), `left` a whole
 * stamp of 0 or more and `was` (`trial` or `recruit`; null when it is neither). Unique names, none a member's, at most `max`.
 */
export function formerV4(raw: unknown, max: number, taken: readonly string[]): FormerSave[] {
  const out: FormerSave[] = [];
  for (const r of list(raw)) {
    if (out.length >= max) break;
    const c = contactV4(r);
    if (!c || !isObj(r) || (r.was !== 'trial' && r.was !== 'recruit')) continue;
    if (taken.includes(c.name) || out.some((x) => x.name === c.name)) continue;
    const insight = typeof r.insight === 'number' && Number.isFinite(r.insight) && r.insight > 0 ? { insight: Math.round(num(r.insight, 0, 0, 100) * 100) / 100 } : {};
    const insightPvp = typeof r.insightPvp === 'number' && Number.isFinite(r.insightPvp) && r.insightPvp > 0 ? { insightPvp: Math.round(num(r.insightPvp, 0, 0, 100) * 100) / 100 } : {};
    out.push({ ...c, ...noteV4(r.note), ...insight, ...insightPvp, left: Math.round(num(r.left, 0, 0, 1e14)), was: r.was });
  }
  return out;
}

/** The smallest roster tier that holds `n` members (an older save had no cap). */
export const tierFor = (n: number): number => {
  const T = CONFIG.guild.tiers;
  const i = T.findIndex((t) => t.size >= n);
  return i < 0 ? T.length - 1 : i;
};

/** The companion: a member's name. */
export const sanitizeCompanion = ({ o, unique }: Ctx): Pick<SaveV4, 'companion'> => ({
  companion: typeof o.companion === 'string' && unique.some((m) => m.name === o.companion) ? o.companion : null,
});

export const sanitizeGuild = ({ d, g, unique, founded, tier, places, content }: Ctx): Pick<SaveV4, 'guild'> => {
  const former = formerV4(g.former, CONFIG.guild.former.max, unique.map((m) => m.name));
  const taken = [...unique.map((m) => m.name), ...former.map((f) => f.name)];
  return {
  guild: {
    name: str(g.name, d.guild.name).slice(0, 24), founded, tier, places, members: unique, lootRule: oneOf(g.lootRule, LOOT_RULES, d.guild.lootRule ?? 'dkp'),
    renown: renownStep(num(g.renown, 0, 0, CONFIG.guild.renown.max)),
    contacts: contactsV4(g.contacts, CONFIG.guild.contacts.max, taken),
    applicants: contactsV4(g.applicants, CONFIG.guild.applicants.max, taken),
    applicantsIn: Math.round(num(g.applicantsIn, 0, 0, CONFIG.guild.applicants.everyMs)),
    ...(typeof g.kickHeat === 'number' && Number.isFinite(g.kickHeat) && g.kickHeat > 0 ? { kickHeat: Math.round(num(g.kickHeat, 0, 0, 1e4) * 1000) / 1000 } : {}),
    former,
    // Not an entry of the ordered sanitizers: a second one returning `guild` would overwrite this one.
    ...guildRivalsV4(g, unique.map((m) => m.name), content),
  },
  };
};
