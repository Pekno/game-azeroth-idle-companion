import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { autopilot } from '../../src/sim/headless.ts';
import { foreseePack, foreseeStranger, type PackLook } from '../../src/sim/zone.ts';

/*
 * foreseePack (sim/zone.ts): the pack the walk leads to, known before the `come`, drawn on a copy of the zone stream:
 * asking for it moves nothing, and the pull that follows is the one it named.
 */

const MINUTES = 20;
const heroGame = (seed: number) => new Game({ content: CONTENT, seed, save: trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Druide' }) });

/** Plays `MINUTES` of game time with the autopilot; `look` runs on each tick before it steps (the forecast asked for or not). */
function play(seed: number, look: ((g: Game) => void) | null): Game {
  const g = heroGame(seed);
  const ticks = Math.round((MINUTES * 60_000) / CONFIG.tickMs);
  for (let i = 0; i < ticks; i++) {
    autopilot(g);
    look?.(g);
    g.step(CONFIG.tickMs);
  }
  return g;
}

describe('foreseePack', () => {
  it('draws nothing: the same seed ends on the same stream, XP, gold and journal with and without the forecast', () => {
    const plain = play(21, null);
    const asked = play(21, (g) => void foreseePack(g));
    expect(asked.rng.zone.state).toBe(plain.rng.zone.state);
    expect(asked.player.xp).toBe(plain.player.xp);
    expect(asked.player.gold).toBe(plain.player.gold);
    expect(asked.journal).toEqual(plain.journal);
    // (the partners' gear too: buildParty makes it when missing, and the forecast must give it back)
    expect(asked.group.map((m) => m.gear ?? null)).toEqual(plain.group.map((m) => m.gear ?? null));
  }, 300_000);

  it('names the pack the next pull is (the mob in every pull, its level and count when the group kept still)', () => {
    const g = heroGame(22);
    const ticks = Math.round((MINUTES * 60_000) / CONFIG.tickMs);
    let last: { look: PackLook | null; group: string } | null = null;
    let pulls = 0;
    let sameMob = 0;
    let sameCount = 0;
    let steady = 0;
    let steadyMob = 0;
    for (let i = 0; i < ticks; i++) {
      autopilot(g);
      const before = g.zone.phase;
      const group = g.group.map((m) => m.name).join(',');
      const look = foreseePack(g);
      g.step(CONFIG.tickMs);
      const f = g.zone.fight;
      if (g.zone.phase === 'come' && before !== 'come' && f && last?.look?.kind === 'mob' && f.mob) {
        pulls++;
        const mobOk = last.look.mob === f.mob.id;
        if (mobOk) sameMob++;
        if (mobOk && last.look.mobs === f.mobs) sameCount++;
        if (last.group === g.group.map((m) => m.name).join(',')) {
          steady++;
          if (mobOk) steadyMob++;
        }
      }
      last = { look, group };
    }
    expect(pulls, 'pulls met').toBeGreaterThan(10);
    expect(steadyMob, 'the same mob in every pull the group did not change for').toBe(steady);
    expect(sameCount / pulls).toBeGreaterThanOrEqual(0.9);
    expect(sameMob).toBeGreaterThanOrEqual(sameCount);
  }, 300_000);

  it('foreseeStranger draws nothing and names the stranger met', () => {
    const run = (ask: boolean) => {
      const g = heroGame(23);
      const ticks = Math.round((40 * 60_000) / CONFIG.tickMs);
      let met = 0;
      let named = 0;
      let seen: string | null = null;
      let flagged = 0;
      for (let i = 0; i < ticks; i++) {
        autopilot(g);
        g.takeChanges();
        if (ask) {
          const mate = foreseeStranger(g);
          seen = mate?.name ?? seen;
          // A forecast writes nothing: no change flag, whether it named someone or not.
          if (g.takeChanges().size > 0) flagged++;
        }
        const was = g.zone.event;
        g.step(CONFIG.tickMs);
        const ev = g.zone.event;
        if (ev && ev !== was && ev.kind === 'adventurer' && ev.mate) {
          met++;
          if (seen === ev.mate.name) named++;
          seen = null;
        }
      }
      return { g, met, named, flagged };
    };
    const plain = run(false);
    const asked = run(true);
    expect(asked.g.rng.zone.state).toBe(plain.g.rng.zone.state);
    expect(asked.g.player.xp).toBe(plain.g.player.xp);
    expect(asked.g.journal).toEqual(plain.g.journal);
    expect(asked.g.player.namesMet).toBe(plain.g.player.namesMet);
    expect(asked.flagged, 'forecasts that raised a change flag').toBe(0);
    expect(asked.met, 'strangers met').toBeGreaterThan(0);
    expect(asked.named).toBe(asked.met);
  }, 300_000);
});
