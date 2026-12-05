import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import { arathi } from '../../../src/sim/bg/arathi.ts';
import { createMatch } from '../../../src/sim/bg/engine.ts';
import { bgEnd } from '../../../src/sim/bg/hero.ts';
import { captureRep, marksPaid, repPaid } from '../../../src/sim/bg/rewards.ts';
import { rollTeams } from '../../../src/sim/bg/roster.ts';
import type { Match } from '../../../src/sim/bg/types.ts';
import type { Game } from '../../../src/sim/game.ts';
import { countOf, innSale, isJunk } from '../../../src/sim/player.ts';
import { diplomacyK } from '../../../src/sim/racial-world.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { plainText } from '../../../src/sim/text.ts';
import type { Item } from '../../../src/sim/types.ts';
import { CONTENT, game } from '../helpers/content.ts';

const DEF = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:3')!;
const B = CONFIG.bg;

const enter = (seed: number): { g: Game; match: Match } => {
  const g = game(seed);
  g.player.level = 60;
  const match = createMatch(g, DEF, arathi, seed, rollTeams(g, new Rng(seed), DEF));
  g.match = match;
  g.mode = 'bg';
  return { g, match };
};
const marksIn = (g: Game): number => g.player.bag.filter((it) => it.id === DEF.mark).reduce((a, it) => a + countOf(it), 0);
const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [plainText(e.segs)] : []));
/** A ring no hero can wear (a mage's): junk. */
const ring = (name: string): Item => ({ name, quality: 'white', kind: 'ring', slot: 'ring', use: ['Mage'], level: 1, price: 1, stats: [] });
/** A ring the hero keeps for a later level: never junk. */
const keeper = (name: string): Item => ({ name, quality: 'purple', kind: 'ring', slot: 'ring', use: ['Guerrier'], level: 60, req: 60, price: 1, stats: [{ stat: 'Force', v: 50 }] });

describe('what a match pays', () => {
  it('a won match ends with 3 Marks in the bag and says so', () => {
    const { g, match } = enter(3);
    g.takeEvents();
    match.winner = match.hero;
    bgEnd(g, match, false);
    expect(marksIn(g)).toBe(B.marks.win);
    expect(chat(g).some((l) => l === `Tu reçois : [${CONTENT.items[DEF.mark]!.name}] ×3.`)).toBe(true);
  });

  it('a lost match ends with 1 Mark', () => {
    const { g, match } = enter(3);
    match.winner = match.hero === 'alliance' ? 'horde' : 'alliance';
    bgEnd(g, match, false);
    expect(marksIn(g)).toBe(B.marks.loss);
  });

  it('a quit gives no Mark and keeps the reputation paid', () => {
    const { g, match } = enter(3);
    match.score[match.hero] = 400;
    repPaid(g, match);
    const rep = g.player.reputations[DEF.factions[match.hero]] ?? 0;
    expect(rep).toBeGreaterThan(0);
    bgEnd(g, match, true);
    expect(marksIn(g)).toBe(0);
    expect(g.player.reputations[DEF.factions[match.hero]]).toBe(rep);
  });

  it('a side at 2,000 resources was paid 10 × 10 points, times Diplomacy', () => {
    const { g, match } = enter(4);
    match.score[match.hero] = 2000;
    repPaid(g, match);
    repPaid(g, match);
    expect(match.repTicks).toBe(10);
    expect(g.player.reputations[DEF.factions[match.hero]]).toBe(Math.round(100 * diplomacyK(g)));
    // nothing for the other side
    expect(g.player.reputations[DEF.factions[match.hero === 'alliance' ? 'horde' : 'alliance']] ?? 0).toBe(0);
  });

  it('a full bag of items worth keeping leaves the Marks behind with the orange line', () => {
    const { g, match } = enter(5);
    const room = CONFIG.player.bagSize;
    g.player.cls = 'Guerrier';
    g.player.bag = Array.from({ length: room }, (_, i) => keeper(`Bague ${i}`));
    g.takeEvents();
    marksPaid(g, match, true);
    expect(marksIn(g)).toBe(0);
    expect(chat(g).some((l) => l.startsWith('Sac plein : tu laisses ['))).toBe(true);
  });

  it('a bag with junk throws the cheapest junk for the Marks', () => {
    const { g, match } = enter(5);
    const room = CONFIG.player.bagSize;
    g.player.bag = Array.from({ length: room }, (_, i) => ring(`Débris ${i}`));
    g.takeEvents();
    marksPaid(g, match, true);
    expect(marksIn(g)).toBe(B.marks.win);
    expect(chat(g).some((l) => l.startsWith('Sac plein : tu jettes [Débris'))).toBe(true);
  });

  it('the innkeeper does not buy a Mark back', () => {
    const { g, match } = enter(5);
    g.player.bag = [];
    marksPaid(g, match, true);
    const mark = g.player.bag.find((m) => m.id === DEF.mark)!;
    expect(isJunk(g, mark)).toBe(false);
    innSale(g);
    expect(marksIn(g)).toBe(B.marks.win);
  });

  it('a flag captured pays 35 to the faction of the hero’s side', () => {
    const { g, match } = enter(6);
    // A hand-made match of another battleground (Warsong Gulch, whose rules #242 writes): the faction is the def's.
    const ws = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:2')!;
    const m2 = { ...match, def: ws, rules: { ...arathi } } as Match;
    captureRep(g, m2);
    expect(g.player.reputations[ws.factions[m2.hero]]).toBe(Math.round(B.rep.capture * diplomacyK(g)));
    // repPaid pays nothing for rules that are not Arathi's
    m2.score[m2.hero] = 2000;
    repPaid(g, m2);
    expect(m2.repTicks).toBe(0);
  });
});
