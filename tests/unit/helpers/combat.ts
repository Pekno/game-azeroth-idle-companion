import { buildLines, npcTalents, npcVariant } from '../../../src/sim/talents.ts';
import type { Content, CreatureDef, SpellDef } from '../../../src/content/types.ts';
import { applyForm, passivesFor, creatureUnit, heroUnit, highestKnown, newFight, resolveRotation, compact, type Fight, type TalentSet, type Unit } from '../../../src/sim/combat/index.ts';
import { fullGreenGs } from '../../../src/sim/levels.ts';
import { generateGear, parK, personUnit } from '../../../src/sim/mate-gear.ts';
import { formOfSpell, resolvePosture } from '../../../src/sim/posture.ts';
import { Rng } from '../../../src/sim/rng.ts';
import type { Role } from '../../../src/sim/types.ts';
import { CONTENT, game } from './content.ts';

/* Builders for the fight engine's tests: heroes and mates of the real classes, dummies and creatures of the real world. */

export const RACE_OF: Record<string, string> = { Guerrier: 'humain', Paladin: 'humain', Voleur: 'humain', 'Prêtre': 'humain', Mage: 'humain', 'Démoniste': 'humain', Chasseur: 'orc', Chaman: 'orc', Druide: 'tauren' };

/** The spell of a class's line at a rank (the last when omitted). */
export function rankOf(cls: string, line: string, rank?: number): SpellDef {
  const l = CONTENT.classSpells[cls].lines.find((x) => x.line === line);
  if (!l) throw new Error(`no line ${line}`);
  const r = rank === undefined ? l.ranks[l.ranks.length - 1] : l.ranks.find((x) => x.rank === rank);
  if (!r) throw new Error(`no rank ${rank} of ${line}`);
  return CONTENT.spells[r.id];
}

/** The class's default rotation for a role at a level, every rank allowed. */
export function rotationFor(cls: string, role: Role, level: number, lines?: string[], content: Content = CONTENT) {
  const def = content.classes[cls].hero!;
  return compact(resolveRotation(content, cls, lines ?? def.rotations?.[role] ?? [], null, level));
}

/**
 * A unit in the class's automatic posture for its role at its level, as the game builds one (combat-party.ts): the stance or the
 * form (applyForm; the grouped pick by default: a tank warrior is in Defensive Stance), and the spell itself as `posture` for the pull's buffs. Stealth is left out unless asked (a rogue opens at once).
 */
export function inPosture(u: Unit, cls: string, role: Role, level: number, stealth = false, grouped = true, content: Content = CONTENT): Unit {
  const line = resolvePosture(content, cls, role, null, level, grouped);
  const spell = line ? highestKnown(content, cls, line, null, level) : null;
  const form = formOfSpell(spell);
  if (!spell || (form === 'stealth' && !stealth)) return u;
  u.posture = spell;
  if (form) { const f = form === 'prowl' && !stealth ? 'cat' : form; applyForm(u, f, passivesFor(content, f, level, f === form ? spell : null)); }
  return u;
}

/**
 * A hero of a class at a level with no gear, in the class's automatic posture. `o.talentSet`: the compiled talents to put on them (mods.ts), and
 * `o.content` the content they and their rotation come from (the talent fixture's clone: helpers/talents.ts `withTalents`).
 */
export function hero(cls: string, level: number, role: Role = 'dps', lines?: string[], id = 'hero', o: { talentSet?: TalentSet; content?: Content } = {}): Unit {
  const g = game(1, { cls, race: RACE_OF[cls], level });
  const content = o.content ?? CONTENT;
  return inPosture(heroUnit(content, g.player, { role }, rotationFor(cls, role, level, lines, content), { id, ...(o.talentSet ? { talentSet: o.talentSet } : {}) }), cls, role, level, false, true, content);
}

/**
 * A person of a class at a level wearing generated gear (sim/mate-gear.ts), from their name: the gear score `gs` is a share of a
 * full green doll's at their level (null: the par stranger's), in the class's automatic posture. `over`: as personUnit's fields
 * (a foe, an id; `talentSet`: the compiled talents to put on them, helpers/talents.ts `talentSetByName`; `talents: true`: the build their
 * name gives, as in the game; by default they hold no talent, so the engine's formulas are read bare).
 */
export function mate(cls: string, level: number, role: Role, name: string, gs: number | null = null, lines?: string[], over: { side?: 'party' | 'foe'; talents?: boolean; id?: string; talentSet?: TalentSet; forms?: Content } = {}): Unit {
  const who = { name, cls, role, level };
  const k = gs == null ? parK(level) : gs / Math.max(1, fullGreenGs(level));
  // (With the build of their name they play its bar, as the game's partners do: combat-party.ts mateRotation.)
  const held = over.talents ? npcTalents(CONTENT, cls, role, name, level) : undefined;
  const rotation = held && !lines ? compact(resolveRotation(CONTENT, cls, [...buildLines(CONTENT, cls, role, held, npcVariant(CONTENT, cls, role, name))], null, level, held)) : rotationFor(cls, role, level, lines);
  const u = personUnit(CONTENT, { ...who, race: RACE_OF[cls], rotation, id: over.id, side: over.side, talentSet: over.talentSet ?? (over.talents ? undefined : null) }, generateGear(CONTENT, who, k));
  // (`forms`: a content whose shapeshift spells name passives, helpers/forms.ts: the stance's threat and damage for a test that reads them.)
  return inPosture(u, cls, role, level, false, true, over.forms ?? CONTENT);
}

export const creatureNamed = (name: string): CreatureDef => {
  const c = Object.values(CONTENT.creatures).find((x) => x.name === name);
  if (!c) throw new Error(`no creature ${name}`);
  return c;
};

/** A target that does nothing: lots of life, the given armor, no blows and no spells. */
export function dummy(level: number, o: { hp?: number; armor?: number; dmg?: [number, number]; id?: string } = {}): Unit {
  const base = Object.values(CONTENT.creatures)[0];
  const c: CreatureDef = { ...base, level: [level, level], hp: [o.hp ?? 1e9, o.hp ?? 1e9], mana: [0, 0], armor: o.armor ?? 0, dmg: o.dmg ?? [0, 0], ap: 0, speedMs: 2000, dmgK: 1, resist: {}, casts: [] };
  return creatureUnit(CONTENT, c, level, { id: o.id ?? 'dummy', name: 'Dummy' });
}

export const fightOf = (party: Unit[], foes: Unit[], seed = 1, log = true, content: Content = CONTENT): Fight => newFight({ content, rng: new Rng(seed), party, foes, log, logMax: 1_000_000 });

/** Puts `n` combo points on a foe, as Classic keeps them (on the target they were built on). */
export function giveCombo(u: Unit, foe: Unit, n: number): void {
  u.combo = n;
  u.comboOn = foe.id;
}

/** A same-level normal creature with plain melee, for solo fights. */
export function plainCreature(level: number): CreatureDef {
  const c = Object.values(CONTENT.creatures).find((x) => x.rank === 'normal' && x.level[0] <= level && x.level[1] >= level && x.dmg[1] > 0 && !x.casts?.length && x.cls === 'warrior' && x.hp[1] > 20);
  if (!c) throw new Error(`no plain creature at ${level}`);
  return c;
}
