import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { Game } from '../../../src/sim/game.ts';
import { killPoint, zonePoints } from '../../../src/sim/zone/spawns.ts';
import { DEFAULTS } from './shared.ts';

const ELWYNN = 'zone:12';

describe('the spawn points down in the save (#499)', () => {
  it('round-trips through toSave and sanitizeV4, and a new hero has none down', () => {
    expect(DEFAULTS.spawnDown).toEqual({});
    const g = new Game({ content: CONTENT, seed: 3, save: { ...DEFAULTS, zone: ELWYNN } });
    killPoint(g, ELWYNN, 0);
    killPoint(g, ELWYNN, 2);
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved.spawnDown[ELWYNN].m.map((e: number[]) => e[0])).toEqual([0, 2]);
    expect(saved.spawnDown[ELWYNN].m[0][1]).toBeGreaterThanOrEqual(1);
    const back = sanitizeV4(saved, DEFAULTS, CONTENT);
    expect(back.spawnDown).toEqual(saved.spawnDown);
    const next = new Game({ content: CONTENT, seed: 4, save: back });
    expect(next.player.spawnBack[ELWYNN].m[0][0]).toBe(saved.spawnDown[ELWYNN].m[0][1]);
  });

  it('coerces junk and drops an index out of range', () => {
    const n = zonePoints(CONTENT.zones.find((z) => z.id === ELWYNN)!).length;
    const s = sanitizeV4(
      { spawnDown: { [ELWYNN]: { m: [[1, 5000, 0], [n + 50, 5000, 0], [-1, 5, 0], ['x', 1, 0], [2, 0, 0], [3, 1e12, 0], [1, 9, 0], 'junk'], n: 7, p: [] }, 'zone:nope': { m: [[0, 5, 0]] }, [`${ELWYNN}x`]: 4 } },
      DEFAULTS,
      CONTENT,
    );
    expect(s.spawnDown).toEqual({ [ELWYNN]: { m: [[1, 5000, 0], [3, 24 * 3_600_000, 0]] } });
    expect(sanitizeV4({ spawnDown: 'x' }, DEFAULTS, CONTENT).spawnDown).toEqual({});
  });
});
