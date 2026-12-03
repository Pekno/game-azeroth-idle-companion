import type { Content } from '../content/types.ts';
import { CONFIG } from '../sim/config.ts';
import { raceById } from '../sim/hero.ts';
import { defaultSave } from '../sim/player.ts';
import type { ContactSave, MemberSave } from '../sim/types.ts';
import type { CharSave, RosterV5, SaveV4, SideSave } from './schema.ts';

/*
 * The roster: every hero of the browser, with the guild and the finder reputation shared by faction. Pure (no
 * DOM, no storage, no clock, no randomness): the sim keeps reading a SaveV4, which joinSave builds from a hero and their side
 * and splitSave takes apart again. Storage is storage.ts; sanitizing and migrating are migrate.ts.
 */

/** A roster with no hero: the first visit. */
export const emptyRoster = (): RosterV5 => ({ v: 5, chars: [], sides: {}, last: null, savedAt: 0, tipsSeen: [], tipsOff: false });

/**
 * The side a race plays on: its faction id in the content ('alliance', 'horde'). A race the content lacks (an old save's) takes
 * the side of the content's default race, as createPlayer gives it that race.
 */
export function sideKey(content: Content, race: string): string {
  return (raceById(content, race) ?? raceById(content, content.hero.defaultRace))?.faction ?? 'alliance';
}

/** What a side with no hero or guild yet holds: the default guild, the default reputation. */
function freshSide(content: Content): SideSave {
  const d = defaultSave(content);
  return { guild: d.guild, rep: d.rep, namesMet: d.namesMet };
}

const copyMember = (m: MemberSave): MemberSave => ({
  ...m, traits: [...m.traits], ...(m.got ? { got: [...m.got] } : {}), ...(m.gear ? { gear: { ...m.gear } } : {}),
  ...(m.known ? { known: [...m.known] } : {}), ...(m.train ? { train: { ...m.train } } : {}),
});
const copyContact = (c: ContactSave): ContactSave => ({ ...c, traits: [...c.traits], known: [...c.known], ...(c.met ? { met: { ...c.met } } : {}) });
const copySide = (s: SideSave): SideSave => ({
  guild: { ...s.guild, ...(s.guild.raidFirsts ? { raidFirsts: { ...s.guild.raidFirsts } } : {}), ...(s.guild.courtship ? { courtship: { ...s.guild.courtship } } : {}), members: s.guild.members.map(copyMember), contacts: s.guild.contacts.map(copyContact), applicants: s.guild.applicants.map(copyContact), former: (s.guild.former ?? []).map((f) => ({ ...copyContact(f), left: f.left, was: f.was })) },
  rep: s.rep, namesMet: s.namesMet,
});

/** The next free hero id of the roster ('h1', 'h2'…): stable once given, never reused while the hero is there. */
export function freeId(roster: RosterV5): string {
  const used = new Set(roster.chars.map((c) => c.id));
  for (let n = 1; ; n++) if (!used.has(`h${n}`)) return `h${n}`;
}

/** Is that name taken by a hero of the roster (case-insensitive: a realm's names are unique)? */
export const nameTaken = (roster: RosterV5, name: string): boolean => {
  const n = name.trim().toLowerCase();
  return roster.chars.some((c) => c.name.trim().toLowerCase() === n);
};

/**
 * The SaveV4 the sim plays: the hero `id` with the guild and finder reputation of their side (the defaults when the side
 * has none yet). The companion stays only if it names a member of that guild, else null. Throws on an unknown id.
 */
export function joinSave(roster: RosterV5, id: string, content: Content): SaveV4 {
  const char = roster.chars.find((c) => c.id === id);
  if (!char) throw new Error(`[roster] no hero "${id}"`);
  const side = copySide(roster.sides[sideKey(content, char.race)] ?? freshSide(content));
  const { id: _id, ...hero } = char;
  const known = side.guild.members.some((m) => m.name === hero.companion);
  return { ...hero, v: 4, companion: known ? hero.companion : null, guild: side.guild, rep: side.rep, namesMet: side.namesMet };
}

/**
 * The roster with the hero `id` replaced by `save` (appended when the roster lacks them) and the shared fields of `save` under
 * their side. Returns a new roster; `last` and `savedAt` are the caller's (storage.ts writeSave stamps them).
 */
export function splitSave(roster: RosterV5, id: string, save: SaveV4, content: Content): RosterV5 {
  const { v: _v, guild, rep, namesMet, ...rest } = save;
  const char: CharSave = { ...rest, id };
  const side = copySide({ guild, rep, namesMet });
  const at = roster.chars.findIndex((c) => c.id === id);
  const chars = at < 0 ? [...roster.chars, char] : roster.chars.map((c, i) => (i === at ? char : c));
  return { ...roster, chars, sides: { ...roster.sides, [sideKey(content, save.race)]: side } };
}

/**
 * The roster with a new hero `id` made of `save`. A side that already has a guild keeps it (a new hero joins their faction's
 * guild and reputation: the `save`'s own are ignored); a side without one takes the save's. Throws when the roster is
 * full or the id is taken.
 */
export function addHero(roster: RosterV5, save: SaveV4, id: string, content: Content): RosterV5 {
  if (roster.chars.length >= CONFIG.roster.max) throw new Error(`[roster] full (${CONFIG.roster.max} heroes)`);
  if (roster.chars.some((c) => c.id === id)) throw new Error(`[roster] hero "${id}" exists`);
  const key = sideKey(content, save.race);
  const added = splitSave(roster, id, save, content);
  return roster.sides[key] ? { ...added, sides: roster.sides } : added;
}

/** The roster without the hero `id`: their side keeps its guild, and `last` is cleared when it named them. */
export const deleteHero = (roster: RosterV5, id: string): RosterV5 => ({
  ...roster,
  chars: roster.chars.filter((c) => c.id !== id),
  last: roster.last === id ? null : roster.last,
});
