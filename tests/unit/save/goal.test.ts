import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeV4 } from '../../../src/save/migrate.ts';
import { DEFAULTS } from './shared.ts';

const RARE = CONTENT.zones.flatMap((z) => z.mobs).find((m) => m.rank === 'rare')!.id;

describe('the outing goal in the save', () => {
  it('garbage in gives the defaults out', () => {
    const s = sanitizeV4({ outingGoal: { kind: 'dance', target: 7, count: 'x' }, wornBelow: 'a lot', rareSeen: [1, 2] }, DEFAULTS, CONTENT);
    expect(s.outingGoal).toEqual({ kind: 'quests' });
    expect(s.wornBelow).toBe(DEFAULTS.wornBelow);
    expect(s.rareSeen).toEqual({});
  });

  it('keeps a known rare and drops an unknown one; snaps the wear and bounds the count', () => {
    const s = sanitizeV4({ outingGoal: { kind: 'hunt', target: RARE, count: 500 }, wornBelow: 0.3, rareSeen: { [RARE]: 1234.4, 'npc:nowhere': 50, [`${RARE}x`]: -3 } }, DEFAULTS, CONTENT);
    expect(s.outingGoal).toEqual({ kind: 'hunt', target: RARE });
    expect(s.wornBelow).toBe(0.25);
    expect(s.rareSeen).toEqual({ [RARE]: 1234 });
    const node = CONTENT.zones.flatMap((z) => z.nodes)[0].id;
    expect(sanitizeV4({ outingGoal: { kind: 'gather', target: node, count: 500 } }, DEFAULTS, CONTENT).outingGoal).toEqual({ kind: 'gather', target: node, count: 99 });
    expect(sanitizeV4({ outingGoal: { kind: 'hunt', target: 'npc:nowhere' } }, DEFAULTS, CONTENT).outingGoal).toEqual({ kind: 'hunt' });
  });

  it('an old save with none of the fields gets the defaults', () => {
    const s = sanitizeV4({ name: 'Old' }, DEFAULTS, CONTENT);
    expect(s).toMatchObject({ outingGoal: { kind: 'quests' }, wornBelow: 0.25, rareSeen: {} });
  });
});
