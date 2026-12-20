import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import { sanitizeV4 } from '../../../src/save/migrate.ts';
import { buildTowns } from '../../../src/sim/towns.ts';
import { questEntry } from '../../../src/sim/quests.ts';
import { CONTENT } from '../helpers/content.ts';
import { DEFAULTS } from './shared.ts';

const zone = CONTENT.zones.find((z) => z.quests.length > 0 && z.mobs.length > 0)!;
const quest = questEntry(zone.quests[0]!);
const base = { kind: 'giver', zone: zone.id, at: [100.4, 200.6], quest, deaths: 1 };
const run = (mapOrder: unknown) => sanitizeV4({ mapOrder }, DEFAULTS, CONTENT).mapOrder;

describe('sanitizeMapOrder (issue #500)', () => {
  it('garbage is no order', () => {
    expect(DEFAULTS.mapOrder).toBeNull();
    for (const v of [undefined, null, 'x', 4, [], {}, { ...base, kind: 'dock' }, { ...base, zone: 'nowhere' }, { ...base, at: [1] }, { ...base, at: [NaN, 2] }]) expect(run(v)).toBeNull();
  });

  it('a valid order round-trips, its place rounded and its deaths capped', () => {
    expect(run(base)).toEqual({ kind: 'giver', zone: zone.id, at: [100, 201], quest, deaths: 1 });
    expect(run({ ...base, deaths: 99 })!.deaths).toBe(CONFIG.zone.death.outingMax);
    expect(run({ ...base, deaths: -4 })!.deaths).toBe(0);
    expect(run({ ...base, deaths: 'x' })!.deaths).toBe(0);
  });

  it('a quest, a monster or a town the content lacks is no order', () => {
    expect(run({ ...base, quest: 999999999 })).toBeNull();
    expect(run({ ...base, kind: 'camp', quest: undefined, mob: 'mob:nope' })).toBeNull();
    expect(run({ ...base, kind: 'town', quest: undefined, town: 'town:nope' })).toBeNull();
    const mob = zone.mobs[0].id;
    expect(run({ ...base, kind: 'camp', quest: undefined, mob, point: 3 })).toMatchObject({ mob, point: 3 });
    const town = buildTowns(CONTENT)[0].id;
    expect(run({ ...base, kind: 'town', quest: undefined, town })).toMatchObject({ town });
  });
});
