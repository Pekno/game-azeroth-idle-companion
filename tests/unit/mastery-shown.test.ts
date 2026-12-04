import { describe, expect, it } from 'vitest';
import { masteryBand } from '../../src/sim/mastery.ts';
import type { GuildMember } from '../../src/sim/types.ts';
import { masteryShown } from '../../src/ui/kit.ts';
import { mindBlock } from '../../src/ui/profile.ts';

/* The guild pane's two Maîtrise rows (2026-12-04, #238): the JcJ one is shown by its own insight, and the mind line waits for both words. */

const person = { name: 'Ysolde', traits: [], mastery: 62, pvpMastery: 83 };

describe('masteryShown, JcJ', () => {
  it('never returns the number under 100, whatever the JcE insight is', () => {
    for (const insight of [0, 10, 25, 59, 60, 99.9]) {
      const s = masteryShown(person, insight, 'pvp');
      expect(s.value).toBeNull();
      expect(s.text).not.toContain('83');
      expect(s.cell).not.toBe('83');
    }
    expect(masteryShown(person, 100, 'pvp').value).toBe(83);
  });
  it('reads the JcJ value, not the JcE one', () => {
    expect(masteryShown(person, 100, 'pvp').text).toBe('83');
    expect(masteryShown(person, 100).text).toBe('62');
    expect(masteryShown(person, 30, 'pvp').cell).toBe(masteryShown(person, 30, 'pvp').text);
    expect(masteryBand(83)).toBe(4);
  });
});

describe('the pane’s mind line', () => {
  const member = (over: Partial<GuildMember>): GuildMember => ({
    name: 'Ysolde', cls: 'Chasseur', race: 'elfe-de-la-nuit', gender: 'f', role: 'dps', level: 18, loyalty: 60, gs: 150, xp: 0, traits: [],
    online: true, nextToggle: 1e12, dkp: 0, pace: 1, mastery: 40, pvpMastery: 80, ...over,
  });
  const pane = (m: GuildMember): string => mindBlock(m);
  it('is absent while either insight is under the word', () => {
    for (const [a, b] of [[0, 0], [100, 10], [10, 100], [24, 100]]) {
      const html = pane(member({ insight: a, insightPvp: b }));
      expect(html).toContain('Profil à découvrir');
      expect(html).not.toContain('<b>Profil</b>');
    }
  });
  it('shows once both reach the word', () => {
    const html = pane(member({ insight: 25, insightPvp: 25 }));
    expect(html).toContain('<b>Profil</b>');
    expect(html).not.toContain('Profil à découvrir');
    expect(html).toContain('JcJ —');
  });
});
