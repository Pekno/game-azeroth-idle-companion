import { describe, expect, it } from 'vitest';
import committed from '../../tools/import-cmangos/config.json' with { type: 'json' };
import { scriptSummonEntries } from '../../tools/import-cmangos/script-summons.ts';

describe('scriptSummonEntries', () => {
  const bosses = new Set([11502, 10184]);
  it('lists the creatures of the bosses the world holds, and skips the others', () => {
    const cfg = { '11502': [12143], '10184': [11262], '999': [1] };
    expect(scriptSummonEntries(cfg, new Set([11502]), () => true)).toEqual([12143]);
    expect(scriptSummonEntries(cfg, bosses, () => true)).toEqual([11262, 12143]);
    expect(scriptSummonEntries(undefined, bosses, () => true)).toEqual([]);
  });
  it('throws on a creature of a held boss with no template or model', () => {
    expect(() => scriptSummonEntries({ '11502': [12143] }, bosses, () => false)).toThrow('config scriptSummons 11502: creature 12143 has no template or no model in the dump');
  });
  it('does not check the creatures of a boss that is not in the world', () => {
    expect(scriptSummonEntries({ '11502': [12143] }, new Set(), () => false)).toEqual([]);
  });
});

describe('the committed config', () => {
  it('brings the Sons of Flame and the Onyxian Whelp', () => {
    const { '//': _doc, ...rest } = (committed as unknown as { scriptSummons: Record<string, unknown> }).scriptSummons;
    expect(rest).toEqual({ '10184': [11262], '11502': [12143] });
  });
});
