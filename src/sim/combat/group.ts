import type { Fight, Unit } from './types.ts';

/*
 * A raid's groups of five. The engine fights as one party, but a party effect (a buff, a shout, an aura, a totem, Prayer of Healing: the effect
 * target `party`) reaches the caster's group of five (CMaNGOS Group / subgroup: Spell::FillAreaTargets takes the caster's subgroup), the groups
 * being the raid's own (raid.ts raidGroups, set on each unit when the raid's fight is built: run.ts startFight). A pet or a totem is in its
 * owner's. Outside a raid no unit has a group and nothing is cut: the whole party is the one group.
 */

/** The group a unit stands in: its own, or its owner's (a pet, a totem); undefined when the fight has no groups. */
export function groupOf(fight: Pick<Fight, 'units'>, u: Unit): number | undefined {
  if (u.group !== undefined) return u.group;
  const o = u.owner ? fight.units.get(u.owner) : undefined;
  return o?.group;
}

/** Whether two units are in the same group; true when either has none (no groups in this fight). */
export function sameGroup(fight: Pick<Fight, 'units'>, a: Unit, b: Unit): boolean {
  const g = groupOf(fight, a);
  const h = groupOf(fight, b);
  return g === undefined || h === undefined || g === h;
}
