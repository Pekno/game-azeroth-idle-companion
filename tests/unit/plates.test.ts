import { describe, expect, it } from 'vitest';
import { plateDragon } from '../../src/render/actor.ts';

describe('plateDragon', () => {
  it('wears no dragon on a normal plate', () => expect(plateDragon({})).toBeNull());
  it("wears the elite's gold dragon", () => expect(plateDragon({ elite: true })).toBe('eliteNameplate'));
  it("wears the rare's silver dragon", () => expect(plateDragon({ rare: true })).toBe('rareNameplate'));
  it('wears silver, not gold, on a rare elite', () => expect(plateDragon({ elite: true, rare: true })).toBe('rareNameplate'));
});
