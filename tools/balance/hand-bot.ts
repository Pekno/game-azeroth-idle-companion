import { emergencyView, interruptView } from '../../src/sim/hand.ts';
import { fightNow } from '../../src/sim/potion.ts';
import type { Game } from '../../src/sim/game.ts';

/**
 * A player who clicks at once (issue #483): the interrupt the moment a cast it could cut is on the target frame and the hero's
 * kick is ready, every emergency line the moment it glows. A zero reaction time, so what it measures is an upper bound of what hands
 * can add, not a typical player. It sends nothing out of a fight, and `autopilot()` never sends these commands: only this bot does.
 */
export interface HandTick {
  /** The hero is in a fight (its zone's, a dungeon's or a raid's). */
  inFight: boolean;
  /** An emergency line glows now. */
  glow: boolean;
  /** The interrupts that landed and the emergency commands sent this call. */
  interrupts: number;
  emergencies: number;
}

export function handBot(g: Game): HandTick {
  const out: HandTick = { inFight: false, glow: false, interrupts: 0, emergencies: 0 };
  if (!fightNow(g)) return out;
  out.inFight = true;
  const cast = interruptView(g);
  if (cast && cast.readyInMs === 0) {
    g.dispatch({ type: 'interruptNow' });
    // (Landed when that cast is gone from the target frame: a refusal, out of range or out of energy, leaves it there.)
    const left = interruptView(g);
    if (!left || left.foe !== cast.foe || left.start !== cast.start) out.interrupts++;
  }
  for (const e of emergencyView(g)) {
    if (!e.glow) continue;
    out.glow = true;
    g.dispatch({ type: 'emergency', line: e.line });
    out.emergencies++;
  }
  return out;
}
