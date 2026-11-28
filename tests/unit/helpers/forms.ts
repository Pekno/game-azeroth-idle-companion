import type { Content, SpellDef, SpellEffectDef } from '../../../src/content/types.ts';
import { CONTENT } from './content.ts';

/*
 * Form passives for the engine's tests. The world's shapeshift spells name the passive spells the form casts on its holder (`passives`,
 * CMaNGOS Aura::HandleShapeshiftBoosts) once the importer fills them in; these fixtures put synthetic ones on a shallow copy of the real
 * content, with the numbers of the dump's Defensive Stance (Passive), Berserker Stance (Passive), Bear Form (Passive) and Dire Bear Form
 * (Passive), so the engine's rule is tested whatever the committed world holds.
 */

const passive = (id: number, name: string, effects: SpellEffectDef[]): SpellDef => ({
  id, name, rank: 1, line: '', level: 0, spellLevel: 0, maxLevel: 0, school: 'physical', power: 'mana', cost: 0, costPct: 0, costPerLevel: 0,
  castMs: 0, cooldownMs: 0, gcdMs: 0, durationMs: 0, range: 0, minRange: 0, stances: 0, dmgClass: 'none', family: 0, familyFlags: '0', multiplier: [1, 1, 1],
  effects, permanent: true,
});

const aura = (a: Extract<SpellEffectDef, { kind: 'aura' }>['aura'], n: number, misc?: number): SpellEffectDef =>
  ({ kind: 'aura', aura: a, target: 'self', min: n, max: n, perLevel: 0, ...(misc !== undefined ? { misc } : {}) });

export const PASSIVES = {
  defensive: passive(9_200_001, 'Defensive Stance (Passive)', [aura('damageDonePct', -10, 127), aura('damageTakenPct', -10, 127), aura('threatPct', 30, 127)]),
  berserker: passive(9_200_002, 'Berserker Stance (Passive)', [aura('crit', 3), aura('damageTakenPct', 10, 127)]),
  battle: passive(9_200_003, 'Battle Stance (Passive)', []),
  bear: passive(9_200_004, 'Bear Form (Passive)', [aura('armorBasePct', 180, 1), aura('threatPct', 30, 127)]),
  direBear: passive(9_200_005, 'Dire Bear Form (Passive)', [aura('armorBasePct', 360, 1), aura('hp', 1240), aura('ap', 180), aura('threatPct', 30, 127)]),
  cat: passive(9_200_006, 'Cat Form (Passive)', [aura('ap', 40)]),
} as const;

/** The real content with each form's shapeshift spells naming a passive (Dire Bear Form from level 40, Bear Form under it). */
export function withFormPassives(base: Content = CONTENT): Content {
  const spells: Record<number, SpellDef> = { ...base.spells };
  for (const p of Object.values(PASSIVES)) spells[p.id] = p;
  const pick = (s: SpellDef): number[] | null => {
    const e = s.effects.find((x) => x.kind === 'shapeshift');
    if (!e || e.kind !== 'shapeshift') return null;
    switch (e.form) {
      case 'defensive': return [PASSIVES.defensive.id];
      case 'berserker': return [PASSIVES.berserker.id];
      case 'battle': return [PASSIVES.battle.id];
      case 'cat': return [PASSIVES.cat.id];
      case 'bear': return [s.level >= 40 ? PASSIVES.direBear.id : PASSIVES.bear.id];
      default: return null;
    }
  };
  for (const s of Object.values(base.spells)) {
    const ids = pick(s);
    if (!ids) continue;
    spells[s.id] = { ...s, effects: s.effects.map((x) => (x.kind === 'shapeshift' ? { ...x, passives: ids } : x)) };
  }
  return { ...base, spells };
}
