import { isEliteRank, type MobDef } from '../../content/types.ts';
import type { ZoneFight } from './types.ts';

/*
 * A zone fight's monsters (#499, step 4). An ordinary fight is one monster, `ZoneFight.mob`, as many times as it has foes; a pack
 * (`ZoneFight.pack`: monsters that stand together) has its own monster and level for each foe, kept in `foeMob` and `foeLevel`.
 * Everything that reads "the monster" of a fight for one foe (a kill's XP and loot, the quest credit, the skinning, a name, a picture) goes through here.
 */

/** The monster a foe of the fight is (its unit id, `foe0`…): the pack's, else the fight's. */
export function mobOf(f: Pick<ZoneFight, 'mob' | 'foeMob'>, unitId: string): MobDef | null {
  return f.foeMob?.get(unitId) ?? f.mob;
}

/** The monster of the foe in slot `i` of the pull (the order of `foeIds`; a slot past them takes the fight's own monster). */
export function mobAt(f: Pick<ZoneFight, 'mob' | 'foeMob' | 'foeIds'>, i: number): MobDef | null {
  const id = f.foeIds[i];
  return id === undefined ? f.mob : mobOf(f, id);
}

export interface FoeKill {
  mob: MobDef;
  level: number;
  elite: boolean;
}

/** Every foe the fight put down, one entry each: a pack's own monsters (reinforcements included), else the fight's monster `mobs` times at its level. */
export function killsOf(f: ZoneFight): FoeKill[] {
  const mob = f.mob!;
  if (!f.foeMob) return Array.from({ length: f.mobs }, () => ({ mob, level: f.level, elite: f.elite }));
  return f.foeIds.map((id) => {
    const m = f.foeMob!.get(id) ?? mob;
    return { mob: m, level: f.foeLevel?.get(id) ?? f.level, elite: isEliteRank(m.rank) };
  });
}

/** What the corpses of a won fight offer a skinner: the first monster that has a skin, its level and how many of its kind fell (null: none). A pack skins one kind a visit. */
export function skinnable(f: ZoneFight): { mob: MobDef; level: number; n: number } | null {
  if (!f.foeMob) return f.mob?.skin ? { mob: f.mob, level: f.level, n: f.mobs } : null;
  const ks = killsOf(f);
  const first = ks.find((k) => k.mob.skin);
  return first ? { mob: first.mob, level: first.level, n: ks.filter((k) => k.mob.id === first.mob.id).length } : null;
}
