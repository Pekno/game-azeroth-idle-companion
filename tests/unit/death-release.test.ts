import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { hurt } from './helpers/fight.ts';
import { dollOf } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { mourning, releaseSpirit } from '../../src/sim/zone.ts';

const D = CONFIG.zone.death;

/** A level-18 mage in a zone, dead in its first fight (no pilot: nobody releases). */
function wiped(seed = 5): Game {
  const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Mage' });
  const g = new Game({ seed, content: CONTENT, save: { ...save, zone: 'zone:40', level: 18, equipment: dollOf(CONTENT, 'Mage', 18, 'blue') } });
  g.settings.invitePolicy = 'none';
  for (let i = 0; g.zone.phase !== 'fight'; i++) {
    if (i > 20000) throw new Error('no fight');
    g.step();
  }
  hurt(g, g.group[0], 0.001);
  for (let i = 0; !mourning(g); i++) {
    if (i > 5000) throw new Error(`no mourn (${g.zone.phase})`);
    g.step();
  }
  return g;
}

describe('the zone mourn and the release', () => {
  it('a wipe holds in mourn through the countdown, then the ghost run starts', () => {
    const g = wiped();
    expect(g.group.every((m) => m.hp <= 0)).toBe(true);
    const total = D.lieMs + D.releaseMs;
    while (g.zone.t < total - CONFIG.tickMs * 2) g.step();
    expect(g.zone.phase).toBe('mourn');
    expect(mourning(g)!.leftMs).toBeGreaterThan(0);
    while (g.zone.phase === 'mourn') g.step();
    expect(g.zone.phase).toBe('dead');
    expect(g.zone.t).toBeLessThan(CONFIG.tickMs * 3);
  });

  it('the command releases at once, and only in mourn', () => {
    const g = wiped();
    expect(releaseSpirit(g)).toBe(true);
    expect(g.zone.phase).toBe('dead');
    expect(releaseSpirit(g)).toBe(false);
    expect(mourning(g)).toBeNull();
    const h = wiped(6);
    h.dispatch({ type: 'releaseSpirit' });
    expect(h.zone.phase).toBe('dead');
    const fresh = new Game({ seed: 1, content: CONTENT });
    expect(releaseSpirit(fresh)).toBe(false);
  });

  it('the autopilot leaves the mourn on the first tick', () => {
    const g = wiped();
    simulate(g, CONFIG.tickMs, {});
    expect(g.zone.phase).not.toBe('mourn');
    expect(g.journal.some((j) => j.cmd.type === 'releaseSpirit')).toBe(true);
  });

  it('a session with deaths replays to the same state', () => {
    const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Mage' });
    const init = { seed: 7, content: CONTENT, save: { ...save, zone: 'zone:40', level: 10 } };
    const live = simulate(new Game(init), 10 * 60_000, {});
    expect(live.player.stats?.deaths ?? 0).toBeGreaterThan(0);
    expect(fingerprint(replay(init, live.journal, live.tick))).toBe(fingerprint(live));
  }, 30_000);
});
