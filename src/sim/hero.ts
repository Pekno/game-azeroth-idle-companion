import { lang, low, tr } from '../i18n/index.ts';
import type { Content, FactionDef, HeroClassDef, RaceDef, ZoneDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { fnv1a, Rng } from './rng.ts';
import type { ClassId, Gender, Item, Role } from './types.ts';
import { ROLES } from './types.ts';

/* The hero's identity (character creation) and what it changes in the simulation. */

/** What the creation screen sends. */
export interface HeroChoice {
  name: string;
  race: string;
  /** 'm' when missing (headless runs, tests). */
  gender?: Gender;
  cls: ClassId;
  /** The spec: one of the class's roles. Missing: the default spec, the damage role (soloStyle). */
  role?: Role;
}

/** Resolved with the game (and again on a respec: Game.refreshHero): the hero's race and class data, the roles it can queue for, its spec. */
export interface HeroKit {
  race: RaceDef;
  def: HeroClassDef;
  roles: Role[];
  /** The hero's spec, one of `roles` (Player.role): it values the items, takes the zone seat and the raid's first pick. */
  role: Role;
  /** How it fights alone in the zone (CONFIG.solo): the spec. */
  style: Role;
  gender: Gender;
  /** Class and race names as they read for this hero ("Druidesse", "Naine"). */
  clsName: string;
  raceName: string;
}

/** The class name for that gender: the base's feminine form for a heroine, else the class id. */
export const className = (content: Content, cls: ClassId, gender: Gender): string =>
  (gender === 'f' && content.classes[cls]?.hero?.nameF) || tr(cls);

export const raceName = (race: RaceDef, gender: Gender): string => (gender === 'f' && race.nameF) || race.name;

/** « Guerrier humain », « Human Warrior »; `cls` may be HTML. */
export const classAndRace = (cls: string, race: string): string => (lang() === 'fr' ? `${cls} ${low(race)}` : `${race} ${cls}`);

/** « un » or « une », to agree with the hero. */
export const article = (gender: Gender): string => (gender === 'f' ? tr('une') : tr('un'));

export const factionOf = (content: Content, race: RaceDef): FactionDef | undefined => content.factions.find((f) => f.id === race.faction);

export const playableClasses = (content: Content): ClassId[] => Object.keys(content.classes).filter((c) => content.classes[c].hero);

/** Roles the class can queue for, in finder order (tank, heal, dps). */
export const classRoles = (content: Content, cls: ClassId): Role[] => ROLES.filter((r) => content.classes[cls]?.hero?.roles.includes(r));

/**
 * A class's default spec is its damage role, with that tree's suggested build, as Classic players level (the owner, 2026-11-14).
 * Tank or heal is a free pick at creation and at the trainer.
 */
export const soloStyle = (roles: readonly Role[]): Role => (roles.includes('dps') ? 'dps' : roles.includes('tank') ? 'tank' : 'heal');

export const raceById = (content: Content, id: string): RaceDef | undefined => content.races.find((r) => r.id === id);

/** The classes a race can play, the genre's pairs: every playable class when the base doesn't say. */
export const raceClasses = (content: Content, race: RaceDef): ClassId[] => race.classes ?? playableClasses(content);

/**
 * What a new hero of that race and class wears, Classic's (the world's startOutfits), as items the game can own. A pair Classic
 * lacks (an old save's) wears the first race's that plays the class.
 */
export function startOutfit(content: Content, cls: ClassId, race: string): Item[] {
  const ids = content.startOutfits[race]?.[cls] ?? Object.values(content.startOutfits).find((by) => by[cls])?.[cls] ?? [];
  return ids.map((id) => ({ ...(JSON.parse(JSON.stringify(content.items[id])) as Item), id }));
}

export const canPlay = (content: Content, race: string, cls: ClassId): boolean => {
  const r = raceById(content, race);
  return !!r && raceClasses(content, r).includes(cls);
};

/** The races that can play a class, in the base's order. */
export const racesFor = (content: Content, cls: ClassId): RaceDef[] => content.races.filter((r) => raceClasses(content, r).includes(cls));

/** The races of a faction (its id). */
export const racesOfSide = (content: Content, faction: string | undefined): RaceDef[] => content.races.filter((r) => r.faction === faction);

/** The races of the hero's faction. */
const sideOf = (content: Content, heroRace: string): RaceDef[] => racesOfSide(content, raceById(content, heroRace)?.faction);

/** The other faction's id than the hero race's (the content has two): the side a PvP enemy fights for. */
export const otherSide = (content: Content, heroRace: string): string => {
  const mine = raceById(content, heroRace)?.faction;
  return content.factions.find((f) => f.id !== mine)!.id;
};

/**
 * Of `list` (a role's classes, CONFIG roleClasses), the classes a race of the hero's faction can play: no paladin in
 * the Horde, no shaman in the Alliance. The validation gives each side a class for every role.
 */
export function sideClasses(content: Content, heroRace: string, list: readonly ClassId[]): ClassId[] {
  const side = sideOf(content, heroRace);
  return list.filter((c) => side.some((r) => raceClasses(content, r).includes(c)));
}

/** Like `sideClasses`, for the other faction's races (an enemy player's class): no paladin for the Horde's foes. */
export function enemyClasses(content: Content, heroRace: string, list: readonly ClassId[]): ClassId[] {
  const side = racesOfSide(content, otherSide(content, heroRace));
  return list.filter((c) => side.some((r) => raceClasses(content, r).includes(c)));
}

/**
 * How a teammate looks: a race of the hero's faction that can play their class (any race of the
 * faction for a class it can't: an old save's paladin with a Horde hero) and a gender, both drawn
 * from the name's hash. A name always shows the same face, as names are unique on a realm, and the
 * draw takes nothing from the sim's random streams.
 */
export function mateLook(content: Content, heroRace: string, name: string, cls: ClassId): { race: string; gender: Gender } {
  const side = sideOf(content, heroRace);
  const plays = side.filter((r) => raceClasses(content, r).includes(cls));
  const pool = plays.length ? plays : side;
  const r = new Rng(fnv1a(name));
  return { race: r.pick(pool).id, gender: r.chance(0.5) ? 'f' : 'm' };
}

/**
 * Someone of the hero's side that a key names (a Town's innkeeper, « <zone id>:innkeeper »): a race of the hero's
 * faction and a gender, from the key's hash like a teammate's look, so
 * every Town has its own faces, the same from one session to the next, and no sim stream is touched.
 */
export function sideRace(content: Content, heroRace: string, key: string): { race: string; gender: Gender } {
  const r = new Rng(fnv1a(key));
  return { race: r.pick(sideOf(content, heroRace)).id, gender: r.chance(0.5) ? 'f' : 'm' };
}

/**
 * Someone of a zone's own people that a key names (« <zone id>:innkeeper »): a race of the hero's side drawn by the
 * spawn counts of the zone's real service NPCs (`ZoneDef.townRaces`: a goblin in Tanaris for both sides), a gender
 * by a coin flip. A side with nobody in the zone falls back to `sideRace`. Seeded by the key's hash, so every Town
 * has its own faces, the same from one session to the next, and no sim stream is touched.
 */
export function zoneRace(content: Content, zone: Pick<ZoneDef, 'townRaces'>, heroRace: string, key: string): { race: string; gender: Gender } {
  const side = raceById(content, heroRace)?.faction;
  const counts = side ? Object.entries(zone.townRaces[side as 'alliance' | 'horde'] ?? {}).filter(([, n]) => n > 0) : [];
  if (!counts.length) return sideRace(content, heroRace, key);
  const r = new Rng(fnv1a(key));
  return { race: r.weighted(counts, ([, n]) => n)[0], gender: r.chance(0.5) ? 'f' : 'm' };
}

/** The hero's kit; `role` is their spec, the class's default (soloStyle) when it isn't one of the class's roles. */
export function heroKit(content: Content, cls: ClassId, race: string, gender: Gender = 'm', role?: Role): HeroKit {
  const def = content.classes[cls]?.hero ?? content.classes[content.hero.defaultClass].hero!;
  const roles = classRoles(content, cls);
  const r = raceById(content, race) ?? raceById(content, content.hero.defaultRace)!;
  const spec = role && roles.includes(role) ? role : soloStyle(roles);
  return { race: r, def, roles, role: spec, style: spec, gender, clsName: className(content, cls, gender), raceName: raceName(r, gender) };
}


/** "  brudin " → "Brudin". Null unless it is 2-12 letters (accents allowed, no spaces, digits or signs). */
export function validName(raw: string): string | null {
  const t = raw.normalize('NFC').trim();
  const N = CONFIG.heroName;
  if (t.length < N.min || t.length > N.max || !/^\p{L}+$/u.test(t)) return null;
  return t[0].toLocaleUpperCase('fr') + t.slice(1).toLocaleLowerCase('fr');
}

/** A name glued from the base's syllables. `rand` returns [0, 1): the UI passes Math.random, tests a seeded stream. */
export function randomName(content: Content, rand: () => number): string {
  const { first, second } = content.hero.nameParts;
  for (let i = 0; i < 20; i++) {
    const n = validName(first[Math.floor(rand() * first.length)] + second[Math.floor(rand() * second.length)]);
    if (n) return n;
  }
  return content.hero.defaultName;
}
