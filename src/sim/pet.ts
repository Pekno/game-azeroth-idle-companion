import { tr } from '../i18n/index.ts';
import type { Content, SpellDef } from '../content/types.ts';
import { holderOf, talentSetOf } from './combat/mods.ts';
import { castMsOf, highestKnown } from './combat/spells.ts';
export { isCasterPet } from './combat/stats.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { raceById } from './hero.ts';
import { familyOf, heroBeast, raceBeast, strangerBeast } from './hunter-pet.ts';
import { ofOwner } from './text.ts';
import { npcTalents } from './talents.ts';
import { activePosture, demonOf, holdMsOf, postureSpell, queuePostureCast, resolvePosture } from './posture.ts';
import type { ClassId, Mate, Role } from './types.ts';

const P = CONFIG.pet;

// (`ofOwner` lives in text.ts: the engine's totems name themselves with it too.)
export { ofOwner };

/** A pet's name, as Classic's « X's pet »: « Familier de X » (« Familier d’X » before a vowel). */
export const petName = (owner: string): string => tr`Familier ${ofOwner(owner)}`;

/** Who can have a pet: a member of the group, or an enemy player (who has only what a partner has). */
type PetOwner = Pick<Mate, 'name' | 'cls' | 'race' | 'role' | 'level' | 'me' | 'pet' | 'demonGone'>;

/** The owner's name as the players read it: the player's own for the hero (whose Mate is named « Toi »), else the Mate's. */
const ownerLabel = (g: Game, m: PetOwner): string => (m.me ? g.player.name : m.name);

/** Who has a pet: the roster of the moment (a dungeon run's mates in a run, else the zone group). */
const rosterOf = (g: Game): readonly Mate[] => (g.run ? g.run.mates.filter((m) => !m.gone) : g.group);

/** The creature a hunter's pet is by default: its race's beast (sim/hunter-pet.ts, where the rest of a hunter's pet is built). */
export { raceBeast as beastId };

/** What a member's pet is: the creature (a warlock's demon; a hunter's beast is its race's), its name, its role, its owner's class. */
interface PetDef {
  creature?: string;
  /** A hunter's beast (`npc:<entry>`, a creature with `tame`), at `level`. */
  beast?: string;
  level?: number;
  name: string;
  role: Role;
  cls: ClassId;
}

/** The French name of a demon, « Diablotin » (the base's `minionNames`). */
const minionName = (content: Content, creature: string): string => content.minionNames[creature] ?? content.creatures[creature]?.name ?? creature;

/**
 * The pet a member has now, or null. A hunter at or above the taming level: their race's beast, « Familier de X », a tank. A
 * warlock: the demon of their posture, unless it fell and waits to be summoned again (the hero's in effect; a partner's the
 * default of their role at their level), named « <Démon> de X », a tank only for the Voidwalker (CONFIG.pet.demonTanks).
 */
function petDefOf(g: Game, m: PetOwner): PetDef | null {
  const level = m.me ? g.player.level : (m.level ?? g.player.level);
  if (m.pet) return null;
  if (m.cls === 'Chasseur') {
    if (level < P.level || !raceById(g.content, m.race)?.pet) return null;
    const b = m.me ? heroBeast(g) : strangerBeast(g.content, m.name, m.race, g.player.zone, level);
    return b ? { name: petName(ownerLabel(g, m)), role: 'tank', cls: 'Chasseur', beast: b.creature, level: b.level } : null;
  }
  if (m.cls !== 'Démoniste') return null;
  let creature: string | null;
  if (m.me) {
    if ((g.zone as Game['zone'] | undefined)?.demonGone) return null;
    const line = activePosture(g);
    creature = line ? demonOf(postureSpell(g, line)) : null;
  } else {
    if (m.demonGone) return null;
    const talents = npcTalents(g.content, m.cls, m.role, m.name, level);
    const line = resolvePosture(g.content, m.cls, m.role, null, level, true, talents);
    creature = line ? demonOf(highestKnown(g.content, m.cls, line, null, level, talents)) : null;
  }
  if (!creature) return null;
  return { creature, name: `${minionName(g.content, creature)} ${ofOwner(ownerLabel(g, m))}`, role: P.demonTanks.includes(creature) ? 'tank' : 'dps', cls: 'Démoniste' };
}

/** The pet of an enemy player: the same as a partner's in that class, role and level. */
export interface StrangerPet {
  creature: string;
  name: string;
  role: Role;
  /** Its picture: a hunter's race's beast, a warlock's demon. */
  display: number;
  /** Its level: a hunter's beast's, else its owner's. */
  level?: number;
}

/** The pet an enemy player fights beside, or null. */
export function strangerPet(g: Game, e: Pick<Mate, 'name' | 'cls' | 'race' | 'role' | 'level'>): StrangerPet | null {
  const def = petDefOf(g, e);
  const creature = def && (def.creature ?? def.beast);
  if (!def || !creature) return null;
  const display = g.content.creatures[creature]?.display;
  if (!display) throw new Error(`The pet ${creature} of ${e.cls} ${e.name} has no display`);
  return { creature, name: def.name, role: def.role, display, ...(def.level !== undefined ? { level: def.level } : {}) };
}

/** What a pet definition was resolved from: the memo of petDefOf (the same inputs give the same definition). */
interface PetKey {
  content: Content;
  cls: ClassId;
  race: string;
  role: Role;
  level: number;
  label: string;
  /** The hero's posture in effect (null for a partner, whose posture is their role's default). */
  line: string | null;
  gone: boolean;
  /** The hero's known spells (the demon's rank), 0 for a partner. */
  spells: number;
  pet: boolean;
  /** The hunter's beast the pet is built from (the hero's tamed one, a stranger's by name hash), '' for any other. */
  beast: string;
}

const petDefs = new WeakMap<Mate, { key: PetKey; def: PetDef | null }>();

/** petDefOf, kept per member while what it depends on holds (the common call looks up no spell). */
function petDefCached(g: Game, m: Mate): PetDef | null {
  const me = !!m.me;
  const p = g.player;
  // A partner who joined and has not cast their posture yet has no demon: it is the cast's (queueMateCast), a real summon.
  if (!me && m.cls === 'Démoniste' && g.unposed.has(m.name)) return null;
  // (While the zone is being made the hero's posture is the wanted one, not a field: nothing is kept.)
  if (me && !(g.zone as Game['zone'] | undefined)) return petDefOf(g, m);
  const key: PetKey = {
    content: g.content, cls: m.cls, race: m.race, role: m.role, level: me ? p.level : (m.level ?? p.level), label: ownerLabel(g, m),
    line: me ? ((g.zone as Game['zone'] | undefined)?.posture ?? null) : null,
    gone: me ? !!(g.zone as Game['zone'] | undefined)?.demonGone : !!m.demonGone,
    spells: me ? p.spells.length : 0, pet: !!m.pet, beast: '',
  };
  // (A hunter's beast follows the zone for a stranger and the tamed one for the hero: asked once, it is part of the key.)
  if (m.cls === 'Chasseur' && !m.pet) key.beast = me ? `${p.hunterPet?.creature ?? ''}:${p.hunterPet?.level ?? 0}` : `${g.player.zone}`;
  const hit = petDefs.get(m);
  if (hit) {
    const k = hit.key;
    if (k.content === key.content && k.cls === key.cls && k.race === key.race && k.role === key.role && k.level === key.level && k.label === key.label
      && k.line === key.line && k.gone === key.gone && k.spells === key.spells && k.pet === key.pet && k.beast === key.beast) return hit.def;
  }
  const def = petDefOf(g, m);
  petDefs.set(m, { key, def });
  return def;
}

/**
 * The pets: a hunter tames their race's basic beast at CONFIG.pet.level (Tame Beast), a warlock has the demon of their
 * posture; they fight beside their owner and take the blows (zone.ts nextTarget, applyDamage). A pet is a Mate-shaped object
 * kept on `g.pets` by its owner's name, never in `g.group` (the group, the finder, the loot rolls and the guild don't see it);
 * its life is in %, like a member's, and its name « Familier de <owner> » or « Diablotin de <owner> ». The hero's pet comes
 * first, then the partners' in roster order. Pets are made when asked for (a new demon, at full life) and dropped with their
 * owner (a leaver's pet leaves with them), or when the owner's posture changes to another demon.
 */
export function petsOf(g: Game): Mate[] {
  const out: Mate[] = [];
  const keep = new Set<string>();
  for (const m of [...rosterOf(g)].sort((a, b) => Number(!!b.me) - Number(!!a.me))) {
    const def = petDefCached(g, m);
    if (!def) continue;
    keep.add(m.name);
    let pet = g.pets.get(m.name);
    if (!pet || pet.race !== m.race || pet.name !== def.name || pet.creature !== def.creature || pet.beast !== def.beast) {
      pet = { name: def.name, cls: def.cls, race: m.race, gender: 'm', role: def.role, traits: [], known: [], hp: 100, mana: 100, pet: true, owner: m.name };
      if (def.creature) pet.creature = def.creature;
      if (def.beast) pet.beast = def.beast;
      g.pets.set(m.name, pet);
    }
    out.push(pet);
  }
  for (const k of [...g.pets.keys()]) if (!keep.has(k)) g.pets.delete(k);
  return out;
}

/** The hero's pet: null below the level, for any other class, or for a race without a pet in the base. */
export function petOf(g: Game): Mate | null {
  return petsOf(g).find((p) => isHeroPet(g, p)) ?? null;
}

/** The creature a pet is: a hunter's is its beast (the tamed one, the race's, a stranger's), a warlock's the demon (its French name, « Démon », its display). */
export function creatureOf(g: Game, pet: Mate): { name: string; family: string; display: number } | undefined {
  if (pet.beast) {
    const c = g.content.creatures[pet.beast];
    const family = familyOf(g.content, pet.beast);
    return c && family ? { name: c.name, family: family.fr, display: c.display } : raceById(g.content, pet.race)?.pet;
  }
  if (!pet.creature) return raceById(g.content, pet.race)?.pet;
  const c = g.content.creatures[pet.creature];
  return c ? { name: minionName(g.content, pet.creature), family: tr('Démon'), display: c.display } : undefined;
}

/** Whether a pet is the hero's. */
export const isHeroPet = (g: Game, pet: Mate): boolean => pet.owner === g.group[0].name;

/** The hero's pet is down (false when it stands, or when there is none). */
export const petDown = (g: Game): boolean => (petOf(g)?.hp ?? 1) <= 0;

/** The lowest life, in %, of the hero and their pet: what the meal is judged on (Feed Pet: the pet eats from the hero's food). */
export const lowestHp = (g: Game): number => Math.min(g.group[0].hp, petOf(g)?.hp ?? 100);

/** Someone in the group, or any pet, is under `hp` % life. */
export function anyBelow(g: Game, hp: number): boolean {
  return g.group.some((m) => m.hp < hp) || petsOf(g).some((p) => p.hp < hp);
}

/** Every pet is back to full life (the rest's end). */
export const petsFull = (g: Game): boolean => petsOf(g).every((p) => p.hp >= 99.5 && p.mana >= 99.5);

/**
 * The pets' life comes back by `pct` points (the hero's own recovery, rest and flight alike); a partner's pet by `partner`
 * (their owner's rate; `pct` when omitted).
 */
export function petHeal(g: Game, pct: number, partner = pct): void {
  for (const p of petsOf(g)) {
    if (p.hp <= 0) continue;
    const n = isHeroPet(g, p) ? pct : partner;
    p.hp = Math.min(100, p.hp + n);
    // (Mana comes back by the same points: Feed Pet restores both, a simplification: a pet's mana regen out of a fight is its own.)
    p.mana = Math.min(100, p.mana + n);
  }
}

/**
 * Every pet at full life (the inn's dawn, a dungeon's return): a fallen one is revived too, a warlock's demon that waited to be
 * summoned again stands (the night, or the dungeon, did it: no cast).
 */
export function petFull(g: Game): void {
  g.zone.demonGone = false;
  for (const m of g.group) delete m.demonGone;
  if (g.zone.cast?.why === 'resummon') g.zone.cast = null;
  for (const p of petsOf(g)) { p.hp = 100; p.mana = 100; }
}

/** Every pet down (the wipe) or standing again at `hp` (the ghost run). */
export function petsSet(g: Game, hp: number): void {
  for (const p of petsOf(g)) p.hp = hp;
}

/**
 * Revive Pet, after a won fight with pets down: they stand again at CONFIG.pet.reviveHp, before the rest decision. A line
 * for the hero's alone. Nothing happens when they stand. A warlock's demon is not revived: it is summoned anew, a real cast of
 * its spell (zone.ts: the cast phase, the mana, ten seconds), the group waiting, the hero's queued here, a partner's by
 * queueMateDemon when the group next walks; in a dungeon the run revives it like the others (a documented simplification).
 */
export function revivePet(g: Game): void {
  for (const p of petsOf(g)) {
    if (p.hp > 0) continue;
    if (p.creature && g.mode === 'zone') {
      g.pets.delete(p.owner!);
      if (isHeroPet(g, p)) {
        const line = activePosture(g);
        g.zone.demonGone = true;
        g.say(tr('Ton démon est tombé : tu devras l’invoquer de nouveau.'), 'faint');
        if (line && !g.zone.cast) queuePostureCast(g, line, 'resummon');
      } else {
        const owner = g.group.find((m) => m.name === p.owner);
        if (owner) owner.demonGone = true;
        g.say(tr`Le démon ${ofOwner(p.owner!)} est tombé.`, 'faint');
      }
      g.touch('party');
      continue;
    }
    p.hp = P.reviveHp;
    if (isHeroPet(g, p)) g.say(tr('Tu ranimes ton familier.'), 'faint');
    g.touch('party');
  }
}

/** The posture spell a partner takes when they join: their role's automatic line at their level (what combat-party.ts builds them in), with the cast time it holds them; null when they have none. */
export function matePostureCast(g: Game, m: Pick<Mate, 'cls' | 'role' | 'name' | 'level'>): { spell: SpellDef; ms: number } | null {
  const level = m.level ?? g.player.level;
  const talents = npcTalents(g.content, m.cls, m.role, m.name, level);
  const line = resolvePosture(g.content, m.cls, m.role, null, level, true, talents);
  const spell = line ? highestKnown(g.content, m.cls, line, null, level, talents) : null;
  return spell ? { spell, ms: holdMsOf(castMsOf(holderOf(talentSetOf(g.content, m.cls, talents)), spell), spell) } : null;
}

/**
 * A partner's cast out of a fight, the hero's: the partner who joined takes their posture (a warlock's first demon is a real summon, no demon stands
 * before it), a partner warlock's fallen demon is summoned anew (the hero's own comes first, queued by revivePet). The group waits, one cast at a time
 * (several joiners queue one after the other: the first in group order); the cast time, the partner's mana and the global cooldown are the hero's
 * (zone.ts beginCast, finishCast). True when one was queued. Its `line` is null: it is no line of the hero's. The names of those who left the group are dropped.
 */
export function queueMateCast(g: Game): boolean {
  if (g.unposed.size) {
    const here = new Set(g.group.map((x) => x.name));
    for (const name of g.unposed) if (!here.has(name)) g.unposed.delete(name);
  }
  for (const m of g.group) {
    if (m.me || m.hp <= 0) continue;
    const joining = g.unposed.has(m.name);
    if (!joining && !m.demonGone) continue;
    const cast = matePostureCast(g, m);
    if (!cast) {
      // (No posture at their level, or a class without one: nothing to cast.)
      g.unposed.delete(m.name);
      delete m.demonGone;
      continue;
    }
    g.zone.cast = { line: null, spell: cast.spell.id, ms: cast.ms, why: joining ? 'join' : 'resummon', from: 0, who: m };
    return true;
  }
  return false;
}

/** Level 10: the hunter tames the pet of their race (a line in the chat). */
export function tameLine(g: Game): void {
  const pet = g.player.level === P.level ? petOf(g) : null;
  if (!pet) return;
  g.say(tr`Tu apprivoises ${creatureOf(g, pet)!.name} : il se bat désormais à tes côtés. Ouvre « Familier » (clic sur son cadre) pour en apprivoiser un autre.`, 'gold');
  g.touch('party');
}
