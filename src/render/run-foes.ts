import type { Run } from '../sim/run.ts';
import type { FoeSpec } from './monsters.ts';
import { runFoeSpec } from './foe-looks.ts';

/*
 * The monsters of a run's fight as the side view (render/arena.ts) and the target frame draw them. No DOM: the tests read it.
 */

/** A pack's or a boss's look: the client's display of its definition (the importer gives every one; a missing look is an error). */
export function foeLook(r: Run): { spec: FoeSpec; boss: boolean; name: string } {
  const f = r.fight!;
  const boss = f.node.t === 'boss';
  const name = f.node.name ?? '';
  const look = f.node.def?.look;
  if (!look) throw new Error(`${r.dungeon.id}: the ${boss ? 'boss' : 'pack'} "${name}" has no look`);
  return { spec: runFoeSpec(r, look, 0), boss, name };
}

/** The look of the run fight's monster `i` (its place in `foeIds`): a boss its own, any other its creature's display (a pack's kinds, a leeroy's pack, a patrol). */
export function foeSpecAt(r: Run, i: number): FoeSpec {
  const f = r.fight!;
  if (f.boss && i === 0) return foeLook(r).spec;
  const c = f.combat.units.get(f.foeIds[i])?.creature;
  if (!c) throw new Error(`${r.dungeon.id}: the monster ${f.foeIds[i]} of "${f.node.name ?? ''}" is not a creature`);
  return runFoeSpec(r, c, i);
}

/** The name of the run fight's monster `i`: its unit's (a boss's is its node's, any other its creature's). */
export const foeNameAt = (r: Run, i: number): string => r.fight!.combat.units.get(r.fight!.foeIds[i])?.name ?? '';
