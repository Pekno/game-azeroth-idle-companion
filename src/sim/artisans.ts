import type { Content, CraftId, CraftSkillId } from '../content/types.ts';
import { CRAFTS } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { craftDef, craftEnabled } from './crafting.ts';
import type { Game } from './game.ts';
import { levelCap, levelSkill, mateProfessions } from './professions.ts';
import { fnv1a, Rng } from './rng.ts';

/*
 * The guild's crafters (issue #2). Every person of the world has 0 to 2 crafts, from the hash of their name alone (`craft:<name>`: nothing is drawn on a stream,
 * nothing is saved for a contact or an applicant), taking only the profession slots the gathering draw (`mateProfessions`, untouched) leaves them. A member's
 * skill is saved (`MemberSave.crafts`), starts at what their level gives (`levelSkill`) and rises with the time they play online (`artisanTick`).
 */

const A = CONFIG.artisans;
const SKILL_CAP = 300;

/** The crafts that take a slot (every enabled one but Smelting, which rides Mining). */
const slotCrafts = (): CraftSkillId[] => CRAFTS.filter((c): c is CraftSkillId => c !== 'smelting' && craftEnabled(c));

/** A name's crafts: 0, 1 or 2 by CONFIG.artisans.crafts, cut to the slots their gathering professions leave. From its hash alone. */
export function personCrafts(name: string): CraftSkillId[] {
  const r = new Rng(fnv1a(`craft:${name}`));
  const x = r.next();
  const wanted = x < A.crafts.none ? 0 : x < A.crafts.one ? 1 : 2;
  const room = Math.max(0, CONFIG.professions.max - mateProfessions(name).length);
  return r.shuffle(slotCrafts()).slice(0, Math.min(wanted, room));
}

/**
 * A person's skill in a craft: 0 when it isn't theirs. Smelting is their Mining's, at their level's skill. Else the saved skill (floored), or the level's
 * when nothing is saved (a contact, an applicant, an old save's member).
 */
export function craftSkillOf(person: { name: string; level: number; crafts?: Partial<Record<CraftSkillId, number>> }, craft: CraftId): number {
  if (craft === 'smelting') return mateProfessions(person.name).includes('mining') ? levelSkill(person.level) : 0;
  if (!personCrafts(person.name).includes(craft)) return 0;
  const saved = person.crafts?.[craft];
  return saved !== undefined ? Math.floor(saved) : levelSkill(person.level);
}

/**
 * The specialization a person holds in a craft (the spell that learns it), or null: the name's hash picks one of the craft's first-tier choices, held once
 * the skill and the level CONFIG.crafting.specs asks are met; when the hash chose the Weaponsmith, a master one (the hash picks which) once its own gate is met.
 */
export function personSpec(content: Content, person: { name: string; level: number; crafts?: Partial<Record<CraftSkillId, number>> }, craft: CraftId): number | null {
  if (craft === 'smelting') return null;
  const skill = craftSkillOf(person, craft);
  if (skill <= 0) return null;
  const specs = craftDef(content, craft).specs;
  const first = specs.filter((s) => CONFIG.crafting.specs[s.spell]?.needs === undefined);
  if (!first.length) return null;
  const r = new Rng(fnv1a(`spec:${person.name}:${craft}`));
  const pick = r.pick(first).spell;
  const met = (spell: number): boolean => {
    const rule = CONFIG.crafting.specs[spell];
    return !!rule && skill >= rule.skill && person.level >= rule.level;
  };
  const masters = specs.filter((s) => CONFIG.crafting.specs[s.spell]?.needs === pick);
  if (masters.length) {
    const m = r.pick(masters).spell;
    if (met(m)) return m;
  }
  return met(pick) ? pick : null;
}

/** Gives a member the saved skill of each craft their name has and none else (the start is what their level gives today); drops saved ones that are not theirs. */
export function initCrafts(m: { name: string; level: number; crafts?: Partial<Record<CraftSkillId, number>> }): void {
  const mine = personCrafts(m.name);
  if (m.crafts) {
    for (const k of Object.keys(m.crafts) as CraftSkillId[]) if (!mine.includes(k)) delete m.crafts[k];
    if (!Object.keys(m.crafts).length) delete m.crafts;
  }
  for (const c of mine) {
    m.crafts ??= {};
    m.crafts[c] ??= levelSkill(m.level);
  }
}

/**
 * A stretch of `mins` game minutes: each member online and not in training raises each saved craft by skillPerHour × their pace, under the cap their level
 * allows (two decimals); every cooldown a member holds runs down, online or not. Draws nothing.
 */
export function artisanTick(g: Game, mins: number): void {
  let changed = false;
  for (const m of g.members) {
    if (m.craftCds) {
      for (const k of Object.keys(m.craftCds)) {
        const left = m.craftCds[k] - mins * 60_000;
        if (left > 0) m.craftCds[k] = left;
        else delete m.craftCds[k];
      }
      if (!Object.keys(m.craftCds).length) delete m.craftCds;
    }
    if (!m.online || m.train || !m.crafts) continue;
    const cap = Math.min(levelCap(m.level), SKILL_CAP);
    for (const c of Object.keys(m.crafts) as CraftSkillId[]) {
      const was = m.crafts[c]!;
      if (was >= cap) continue;
      const now = Math.min(cap, Math.round((was + (A.skillPerHour * (m.pace ?? 1) * mins) / 60) * 100) / 100);
      m.crafts[c] = now;
      if (Math.floor(now) !== Math.floor(was)) changed = true;
    }
  }
  if (changed) g.touch('guild', 'save');
}

/** How fast they learn, said as the word the window shows: null without a saved pace. */
export function paceWord(m: { pace?: number }): 'vite' | 'normalement' | 'lentement' | null {
  if (m.pace === undefined) return null;
  return m.pace >= A.paceWords.fast ? 'vite' : m.pace <= A.paceWords.slow ? 'lentement' : 'normalement';
}

