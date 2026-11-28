import type { Content, CreatureCast, CreatureDef, SpellArea, SpellDef, SpellEffectDef } from '../../../src/content/types.ts';
import { creatureUnit, newFight, type Fight, type FightOptions, type Unit } from '../../../src/sim/combat/index.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { CONTENT } from './content.ts';
import { mate } from './combat.ts';

/* Builders for the area and the timed-cast tests: synthetic spells and bosses on the real world's content (nothing of it is mutated). */

let nextSpell = 9_100_000;

/** A creature's spell, made up: instant, no cost, on the physical school unless told; `over` is laid on it. */
export function spell(effects: SpellEffectDef[], over: Partial<SpellDef> = {}): SpellDef {
  const id = nextSpell++;
  return {
    id, name: `Test spell ${id}`, rank: 1, line: '', level: 0, spellLevel: 0, maxLevel: 0, school: 'fire', power: 'mana', cost: 0, costPct: 0, costPerLevel: 0,
    castMs: 0, cooldownMs: 0, gcdMs: 0, durationMs: 0, range: 0, minRange: 0, stances: 0, dmgClass: 'magic', family: 0, familyFlags: '0', multiplier: [1, 1, 1],
    effects, ...over,
  };
}

/** A damage effect that does no damage (the tests count who it reaches, not what it does), with its area. */
export const strike = (area?: SpellArea, dmg: [number, number] = [0, 0]): SpellEffectDef => ({
  kind: 'damage', school: 'fire', min: dmg[0], max: dmg[1], perLevel: 0, ...(area ? { area } : {}),
});

/** The real content with these spells added (a shallow copy: the shared content is never mutated). */
export const contentWith = (...spells: SpellDef[]): Content => ({ ...CONTENT, spells: { ...CONTENT.spells, ...Object.fromEntries(spells.map((s) => [s.id, s])) } });

const BASE = Object.values(CONTENT.creatures)[0];

/** A cast of a creature's list: its spell, with the defaults of a weight-1 cast on the victim. */
export const cast = (s: SpellDef, over: Partial<CreatureCast> = {}): CreatureCast => ({ spell: s.id, initial: [1000, 1000], repeat: [100_000, 100_000], weight: 1, target: 'victim', ...over });

/** A boss that does nothing of its own: huge life, no melee damage, only these casts (or `over`'s fields). */
export function boss(casts: CreatureCast[] | null, over: Partial<CreatureDef> = {}, id = 'boss'): Unit {
  const c: CreatureDef = {
    ...BASE, id: 'npc:9100000', name: 'Test Boss', level: [60, 60], hp: [1e12, 1e12], mana: [0, 0], armor: 0, dmg: [0, 0], ap: 0, speedMs: 2000, dmgK: 1,
    resist: {}, casts, ...over,
  };
  return creatureUnit(CONTENT, c, 60, { id });
}

/** A person who does nothing: no rotation, no swing, no wand (so no threat: the boss never turns on them). */
export function inert<T extends Unit>(u: T): T {
  u.rotation = [];
  u.autoMelee = false;
  u.base.ranged = null;
  u.stats.ranged = null;
  u.healer = false;
  return u;
}

/** A tank (the victim), a rogue (melee), a mage and a priest (at range), and a pet (melee): a party in the order of their ids. */
export function party5(): { tank: Unit; mage: Unit; rogue: Unit; priest: Unit; pet: Unit; all: Unit[] } {
  const tank = mate('Guerrier', 60, 'tank', 'Tank');
  const mage = inert(mate('Mage', 60, 'dps', 'Mage'));
  const rogue = inert(mate('Voleur', 60, 'dps', 'Rogue'));
  const priest = inert(mate('Prêtre', 60, 'heal', 'Priest'));
  const pet = inert(mate('Guerrier', 60, 'dps', 'Pet'));
  pet.kind = 'pet';
  pet.owner = tank.id;
  return { tank, mage, rogue, priest, pet, all: [tank, mage, rogue, priest, pet] };
}

export function fightIn(content: Content, party: Unit[], foes: Unit[], seed = 1, extra: Partial<FightOptions> = {}): Fight {
  return newFight({ content, rng: new Rng(seed), party, foes, log: true, logMax: 5_000_000, ...extra });
}

const LANDED = new Set(['hit', 'crit', 'resist', 'periodic', 'gain', 'absorb', 'miss', 'dodge', 'parry', 'block', 'glance', 'crush']);

/** The ids a spell touched (a blow, a resist, a tick, an aura put on), in the order of the records. */
export const landed = (f: Fight, spellId: number): string[] => f.log.filter((r) => r.spell === spellId && LANDED.has(r.kind) && r.partial === undefined).map((r) => r.to);

/** The ids that moved out of a spell. */
export const avoided = (f: Fight, spellId: number): string[] => f.log.filter((r) => r.spell === spellId && r.kind === 'avoid').map((r) => r.to);

/** The times a creature cast a spell (the `cast` records). */
export const castTimes = (f: Fight, byId: string, spellId: number): number[] => f.log.filter((r) => r.kind === 'cast' && r.by === byId && r.spell === spellId).map((r) => r.t);

/** Plays until the fight's clock reaches `ms`, in steps of `step`. */
export function playTo(f: Fight, ms: number, step = ms): void {
  for (let t = step; t < ms; t += step) f.advance(t);
  f.advance(ms);
}
