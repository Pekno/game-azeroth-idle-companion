import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { fallenLine, ghostLine } from './fight.ts';

const D = CONFIG.zone.death;

/** The hero lies dead: the popup's countdown starts after the lie (phase 'mourn'). */
export function startMourn(g: Game): void {
  const z = g.zone;
  z.phase = 'mourn';
  z.t = 0;
  g.touch('party', 'save');
}

/**
 * The hero lets go of their body (the « Libérer l'esprit » button, or the countdown's end): the ghost run starts. A wipe goes to
 * 'dead'; a won fight with the hero down and no healer goes to 'fallen'. False anywhere but the mourn.
 */
export function releaseSpirit(g: Game): boolean {
  const z = g.zone;
  if (z.phase !== 'mourn') return false;
  z.t = 0;
  if (!g.group.some((m) => m.hp > 0)) {
    z.phase = 'dead';
    ghostLine(g);
  } else {
    z.phase = 'fallen';
    fallenLine(g);
  }
  g.touch('party', 'tracker', 'save');
  return true;
}

/** What the popup and the pilot read while the hero mourns: the game time left before the release by itself. */
export function mourning(g: Game): { kind: 'release'; t: number; leftMs: number } | null {
  const z = g.zone;
  if (z.phase !== 'mourn') return null;
  return { kind: 'release', t: z.t, leftMs: Math.max(0, D.lieMs + D.releaseMs - z.t) };
}
