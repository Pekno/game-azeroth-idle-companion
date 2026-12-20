import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { sideNodes } from '../../src/sim/flights.ts';
import { landing } from '../../src/sim/zone/travel.ts';
import { ensureLeg, finishLeg } from '../../src/sim/zone/walk.ts';
import { metresText } from '../../src/render/zone-marks.ts';
import { UNKNOWN_MASTER } from '../../src/ui/map-travel.ts';

/* #500: a flight master is learned when a walk passes within `flight.discoverYd` of him, no longer on landing. */

const hero = (): Game => {
  const g = new Game({ seed: 6, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Voleur' }), taxi: [], gold: 100_000 } });
  g.settings.invitePolicy = 'none';
  g.player.taxi = [];
  return g;
};
const masterOf = (g: Game) => sideNodes(CONTENT, 'alliance', g.zoneDef().extent!.map).find((n) => n.zone === g.player.zone)!;

const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : 'text' in s ? String(s.text) : '')).join('')] : []));

describe('flight masters are learned on a walk', () => {
  it('is 60 yards, and the map says it in metres', () => {
    expect(CONFIG.zone.flight.discoverYd).toBe(60);
    expect(UNKNOWN_MASTER).toContain(metresText(60));
  });

  it('a landing teaches nothing', () => {
    const g = hero();
    g.zone.travel = { to: g.player.zone };
    landing(g);
    expect(g.player.taxi).toEqual([]);
  });

  const walkPast = (offset: number, said?: string[]): string[] => {
    const g = hero();
    const m = masterOf(g);
    const leg = ensureLeg(g);
    leg.flat = undefined;
    leg.route = undefined;
    leg.from = [m.at[0] - 300, m.at[1] + offset];
    leg.to = [m.at[0] + 300, m.at[1] + offset];
    finishLeg(g);
    if (said) said.push(...chat(g));
    return g.player.taxi.includes(m.id) ? [m.id] : [];
  };

  it('a leg passing 50 yards from a master teaches him, with the chat line', () => {
    const said: string[] = [];
    expect(walkPast(50, said)).toHaveLength(1);
    expect(said.some((l) => l.includes('Nouveau trajet aérien découvert !'))).toBe(true);
  });

  it('a leg passing 70 yards from him does not', () => {
    expect(walkPast(70)).toEqual([]);
  });
});
