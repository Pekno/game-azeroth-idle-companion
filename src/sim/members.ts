import type { DungeonDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { mateLook, raceById, sideClasses } from './hero.ts';
import { hashTags, masteryOf } from './mastery.ts';
import { playerName } from './names.ts';
import { ME } from './player.ts';
import { rivalGuild } from './rivals.ts';
import { heroRank } from './rep.ts';
import type { Rng } from './rng.ts';
import { clamp } from './text.ts';
import type { ClassId, GuildMember, Mate, Role, Trait } from './types.ts';

export const meMate = (g: Game, role: Role): Mate => ({
  name: ME, cls: g.player.cls, race: g.player.race, gender: g.player.gender, role, me: true, traits: [], known: [], hp: 100, mana: 100,
  mastery: g.player.mastery,
});

/**
 * A guild member (a recruit of the guild-to-be too) walking with the hero: a fresh copy, so zone damage never touches the roster. They bring
 * their good traits, known (their play is no secret), and their own level and gear, by value (guild.ts syncLevels keeps
 * them current).
 */
export const companionMate = (m: GuildMember): Mate => ({
  name: m.name, cls: m.cls, race: m.race, gender: m.gender, role: m.role, traits: [...m.traits], known: [...(m.known ?? m.traits)], comp: true,
  guild: true, level: m.level, hp: 100, mana: 100, mastery: m.mastery ?? masteryOf(m.name, m.traits), ...(m.gear ? { gear: { ...m.gear } } : {}),
});

export const guildMate = (m: GuildMember, isCompanion: boolean): Mate => ({
  name: m.name, cls: m.cls, race: m.race, gender: m.gender, role: m.role, traits: [...m.traits], known: [...(m.known ?? m.traits)], guild: true, comp: isCompanion, level: m.level, hp: 100, mana: 100, mastery: m.mastery ?? masteryOf(m.name, m.traits), ...(m.gear ? { gear: { ...m.gear } } : {}),
});

/** The good traits a stranger may bring: a carry only on a zone partner the hero can still look up to. */
function goodTraits(g: Game, zone: boolean): Trait[] {
  const out: Trait[] = ['pro', 'generous', 'steady'];
  if (zone && g.player.level + CONFIG.traits.carry.levels <= CONFIG.levels.max) out.push('carry');
  return out;
}

/**
 * The name of someone met for the first time, which is their id from now on: the next one of the faction's count
 * (Player.namesMet, sim/names.ts), passed over when a hero or a roster member already has it. No draw of a stream.
 * `fits`: names that don't fit (a raid's Shadow priest wants the name of a given build) are passed over like used ones,
 * and `namesMet` advances past them.
 */
export function pickName(g: Game, used: ReadonlySet<string>, dry = false, fits?: (name: string) => boolean): string {
  const p = g.player;
  const side = raceById(g.content, p.race)?.faction ?? 'alliance';
  let name: string;
  let n = p.namesMet;
  do name = playerName(g.content, n++, side);
  while (used.has(name) || (fits && !fits(name)));
  // `dry`: a forecast reads the next name without taking it (no count, no change flag).
  if (!dry) {
    p.namesMet = n;
    g.touch('save');
  }
  return name;
}

/**
 * A random stranger for a role. A good trait first, at the hero's rank's chance (CONFIG.rep.ranks[].goodTraits): a pro,
 * a generous one, a steady one, or (`zone`: a partner met on the road) a carry; with one, no bad trait. Else the bad
 * ones by role, depending on reputation (bad rep, more ninjas). `clean` strangers (replacements) have no traits.
 * `taken`: more names nobody else may have (a raid's seats, drawn one after the other).
 * `as`: a stranger of a set class (no draw of the class: a raid's template, a kicked seat's replacement), and, with `fits`, whose name fits
 * (a build is a hash of the name); never Leroï then.
 */
export function newMember(
  g: Game, rng: Rng, role: Role, clean = false, zone = false, taken?: Iterable<string>, dry = false,
  as?: { cls: ClassId; fits?: (name: string) => boolean },
): Mate {
  // The hero's chosen name stays theirs.
  const used = new Set<string>([ME, g.player.name, ...(taken ?? [])]);
  g.run?.mates.forEach((m) => used.add(m.name));
  (g.run?.raid?.others ?? g.run?.others)?.forEach((m) => used.add(m.name));
  g.queue?.slots.forEach((s) => s.who && used.add(s.who.name));
  g.group.forEach((m) => used.add(m.name));
  g.members.forEach((m) => used.add(m.name));
  g.player.guild.former.forEach((f) => used.add(f.name));
  // The enemy players on the road's track (PvP steps) are real names too: a stranger joining later is not one of them.
  g.zone?.track.forEach((n) => n.pvp?.forEach((e) => used.add(e.name)));

  const T = CONFIG.traits;
  const traits: Trait[] = [];
  // Classes the hero's faction can play: a Horde group never has a paladin.
  const cls = as ? as.cls : rng.pick(sideClasses(g.content, g.player.race, g.content.roleClasses[role]));
  if (!clean) {
    if (rng.chance(heroRank(g).goodTraits)) traits.push(rng.pick(goodTraits(g, zone)));
    else {
      const nc = clamp(T.ninja.base - g.player.rep / 100, T.ninja.min, T.ninja.max);
      if (role === 'dps' && rng.chance(nc * (cls === g.content.ninjaClass ? 1 : T.ninja.nonHunter))) traits.push('ninja');
      if (role === 'dps' && rng.chance(T.leeroy)) traits.push('leeroy');
      if (role === 'tank' && rng.chance(T.gear)) traits.push('gear');
      if (role === 'tank' && rng.chance(T.quitter)) traits.push('quitter');
      if (role === 'heal' && rng.chance(T.afk)) traits.push('afk');
    }
  }
  // The one name that isn't new each time: Leroï is one person, whom the hero may well run into again.
  const name = !as?.fits && traits.includes('leeroy') && !used.has(g.content.leeroyName) ? g.content.leeroyName : pickName(g, used, dry, as?.fits);
  // The new tags come from the name alone (mastery.ts hashTags): no draw, and a replacement stays without any.
  if (!clean) traits.push(...hashTags(name, traits));
  const m: Mate = { name, cls, ...mateLook(g.content, g.player.race, name, cls), role, traits, known: [], hp: 100, mana: 100, mastery: masteryOf(name, traits) };
  const guild = rivalGuild(g.content, name, raceById(g.content, g.player.race)?.faction ?? 'alliance', g.player.level);
  if (guild) m.rivalGuild = guild;
  if (traits.includes('carry')) m.level = Math.min(CONFIG.levels.max, g.player.level + T.carry.levels);
  return m;
}

/**
 * A stranger's level in a dungeon: within its range, as the finder groups them. The hero's when it is in the range,
 * the range's bottom under it, and, over it, a draw across the range (a 60 in the Deadmines gets 17-26s): the only case
 * with a draw, so the seeds of a hero of the dungeon's level hold.
 */
export function strangerLevel(g: Game, rng: Rng, d: DungeonDef): number {
  const L = g.player.level;
  if (L > d.maxLevel) return d.minLevel + rng.int(d.maxLevel - d.minLevel + 1);
  return clamp(L, d.minLevel, d.maxLevel);
}

/** The player discovers a trait (shown on the party frame). */
export function know(g: Game, m: Mate, t: Trait): void {
  if (!m.known.includes(t)) {
    m.known.push(t);
    g.touch('party');
  }
}

/** How many of the group have that trait (and aren't gone). */
export const countTrait = (ms: readonly Mate[], t: Trait): number => ms.filter((m) => !m.gone && m.traits.includes(t)).length;
