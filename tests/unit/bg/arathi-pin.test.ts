import { describe, expect, it } from 'vitest';
import { createMatch } from '../../../src/sim/bg/engine.ts';
import { arathi } from '../../../src/sim/bg/arathi.ts';
import { rollTeams } from '../../../src/sim/bg/roster.ts';
import type { Match } from '../../../src/sim/bg/types.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { CONTENT, game } from '../helpers/content.ts';

const DEF = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:3')!;

/** A small string hash (FNV-1a, 32 bits), hex. */
const hash = (s: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
};

/** Arathi Basin played to its end: its `bg*` events (but the end's), its final state and every player's counters, as one hash. */
const pin = (seed: number, level: number): string => {
  const g = game(seed);
  g.player.level = level;
  const match: Match = createMatch(g, DEF, arathi, seed, rollTeams(g, new Rng(seed), DEF));
  g.match = match;
  g.mode = 'bg';
  const parts: unknown[] = [];
  for (let i = 0; i < 100_000 && g.match; i++) {
    g.advance(10_000);
    for (const e of g.takeEvents() as Array<Record<string, unknown>>) {
      const t = String(e.type);
      if (t.startsWith('bg') && t !== 'bgEnd') parts.push([t, e.place, e.side, e.name]);
    }
  }
  expect(g.match).toBeNull();
  parts.push(match.time, match.score, match.winner, match.stalemates);
  for (const p of match.players) parts.push([p.name, p.kills, p.deaths, p.feats[0], p.feats[1]]);
  return hash(JSON.stringify(parts));
};

// Re-recorded on 2026-12-28, all six (a monster and an enemy player walk to a victim at range at their own run in place of the flat 2 s; the old six return with the 2 s back in `walkInMs`).
// Re-recorded on 2026-12-21, the level 60 seeds and those of level 25 that moved (issue #549: a player raised while the fight he fell in goes on keeps the fight he joined next).
// Re-recorded on 2026-12-18 but seed 1 at level 25, which did not move (issue #492: a DPS shaman pulls with Lightning Bolt, cast at each enemy no blow has reached, so the Horde's fights move). Seed 1 at level 60 was re-recorded on 2026-12-14 (issue #345: a fight the hero fell in is no longer his once he is seated in another, so it is no longer stepped every tick). The level-60 pins were re-recorded with the Alterac Valley import (#236: its 44 goods join the gear a level-60 person is weighed against). Re-recorded on 2026-12-12 (issue #275, the last one at an own base stays; before that 2026-12-08, #225, the hunter's pet): a hunter on a team has a tameable beast of the zone, not the race's, so the match's counters move.
// Re-recorded on 2026-12-24, every seed (issue #604: the casts' pushback takes CMaNGOS's numbers, 1000 ms then less, not 500).
describe('Arathi Basin, pinned before the engine changes', () => {
  it('seed 1, level 25', () => { expect(pin(1, 25)).toMatchInlineSnapshot(`"153728f8"`); }, 600_000);
  it('seed 2, level 25', () => { expect(pin(2, 25)).toMatchInlineSnapshot(`"69a960a2"`); }, 600_000);
  it('seed 3, level 25', () => { expect(pin(3, 25)).toMatchInlineSnapshot(`"60e6dcec"`); }, 600_000);
  it('seed 1, level 60', () => { expect(pin(1, 60)).toMatchInlineSnapshot(`"1aa028de"`); }, 600_000);
  it('seed 2, level 60', () => { expect(pin(2, 60)).toMatchInlineSnapshot(`"0fa2cd15"`); }, 600_000);
  it('seed 3, level 60', () => { expect(pin(3, 60)).toMatchInlineSnapshot(`"28284e81"`); }, 600_000);
});
