import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { fallenLine, ghostLine } from './fight.ts';
import { fallenMs, rezzer, zoneRez } from './trip.ts';

const D = CONFIG.zone.death;

/** The hero lies dead: the popup's countdown starts after the lie (phase 'mourn'). */
export function startMourn(g: Game): void {
  const z = g.zone;
  z.phase = 'mourn';
  z.t = 0;
  z.released = false;
  g.touch('party', 'save');
}

/**
 * The hero lets go of their body (the « Libérer l'esprit » button, or the countdown's end): the ghost run starts. A wipe goes to
 * 'dead'; a won fight with the hero down and no healer goes to 'fallen'. False anywhere but the mourn.
 */
export function releaseSpirit(g: Game): boolean {
  const z = g.zone;
  // A resurrection under way on the hero: they let go of the body, and the ghost run starts beside the cast on the others.
  if (z.phase === 'fallen' && g.group[0].hp <= 0 && !z.released && rezzer(g)) {
    z.released = true;
    z.t = 0;
    ghostLine(g);
    g.touch('party', 'tracker', 'save');
    return true;
  }
  if (z.phase !== 'mourn') return false;
  z.t = 0;
  if (!g.group.some((m) => m.hp > 0)) {
    z.phase = 'dead';
    ghostLine(g);
  } else {
    z.phase = 'fallen';
    z.released = true;
    fallenLine(g);
  }
  g.touch('party', 'tracker', 'save');
  return true;
}

/** What the popup and the pilot read while the hero mourns: the game time left before the release by itself. */
export function mourning(g: Game): { kind: 'release'; t: number; leftMs: number } | { kind: 'rez'; who: string; t: number; castMs: number; drinking: boolean } | null {
  const z = g.zone;
  if (z.phase === 'fallen' && g.group[0].hp <= 0 && !z.released) {
    const who = rezzer(g);
    const rez = zoneRez(g);
    if (who) return { kind: 'rez', who: who.name, t: z.t, castMs: fallenMs(g), drinking: !!rez && rez.by.mana < rez.costPct };
  }
  // A dungeon or raid wipe: the run's 'dead' beat is the same mourn.
  if (g.mode !== 'zone' && g.run?.mode === 'dead') return { kind: 'release', t: g.run.t, leftMs: Math.max(0, D.lieMs + D.releaseMs - g.run.t) };
  if (z.phase !== 'mourn') return null;
  return { kind: 'release', t: z.t, leftMs: Math.max(0, D.lieMs + D.releaseMs - z.t) };
}
