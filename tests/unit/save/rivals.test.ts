import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { type SaveV4 } from '../../../src/save/schema.ts';
import { addHero, emptyRoster, joinSave } from '../../../src/save/roster.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { createPlayer } from '../../../src/sim/player.ts';
import { Game } from '../../../src/sim/game.ts';
import { DEFAULTS } from './shared.ts';

const member = (name: string) => ({ name, cls: 'Prêtre', role: 'heal' as const, level: 12, loyalty: 30, gs: 99, xp: 0, traits: [], dkp: 0, pace: 1 });
const guilded = (g: Record<string, unknown>): SaveV4 =>
  ({ ...DEFAULTS, guild: { ...DEFAULTS.guild, founded: true, members: [member('Lumifoi')], ...g } }) as SaveV4;
const raidId = CONTENT.raids[0].id;

describe('the rivals’ fields of the guild (no version bump)', () => {
  it('default to nothing and round-trip through the sim and the save', () => {
    const d = sanitizeV4(guilded({}), DEFAULTS, CONTENT);
    expect(d.guild).toMatchObject({ poachIn: 0 });
    expect(d.guild).not.toHaveProperty('raidFirsts');
    expect(d.guild).not.toHaveProperty('courtship');
    expect(d.guild.foundedWeek).toBeUndefined();
    const s = sanitizeV4(guilded({
      foundedWeek: '2026-W40', raidFirsts: { [`${raidId}:0`]: '2026-W41' }, poachIn: 5000,
      courtship: { name: 'Lumifoi', by: 'Les Rivaux', left: 60_000, talked: true },
    }), DEFAULTS, CONTENT);
    const game = new Game({ content: CONTENT, seed: 1, save: s });
    expect(game.player.guild).toMatchObject({ foundedWeek: '2026-W40', raidFirsts: { [`${raidId}:0`]: '2026-W41' }, poachIn: 5000, courtship: { name: 'Lumifoi', by: 'Les Rivaux', left: 60_000, talked: true } });
    const back = toSave(game.player);
    expect(back.guild).toMatchObject({ foundedWeek: '2026-W40', raidFirsts: s.guild.raidFirsts, poachIn: 5000, courtship: s.guild.courtship });
    expect(sanitizeV4(back, DEFAULTS, CONTENT).guild).toEqual(back.guild);
  });

  it('junk is coerced or dropped field by field', () => {
    const s = sanitizeV4(guilded({
      foundedWeek: 'x'.repeat(41), raidFirsts: { [`${raidId}:2`]: '2026-W41', 'raid:nope:1': '2026-W41', [`${raidId}:3`]: 7, bad: '2026-W41' },
      poachIn: 1e12, courtship: { name: 'Inconnu', by: 'Les Rivaux', left: 100 },
    }), DEFAULTS, CONTENT);
    expect(s.guild.foundedWeek).toBeUndefined();
    expect(s.guild.raidFirsts).toEqual({ [`${raidId}:2`]: '2026-W41' });
    expect(s.guild.poachIn).toBe(CONFIG.rivals.poach.everyMs);
    expect(s.guild.courtship).toBeUndefined();
    const c = (x: Record<string, unknown>) => sanitizeV4(guilded({ courtship: { name: 'Lumifoi', by: 'G', left: 100, ...x } }), DEFAULTS, CONTENT).guild.courtship ?? null;
    expect(c({})).toEqual({ name: 'Lumifoi', by: 'G', left: 100 });
    expect(c({ left: 0 })).toBeNull();
    expect(c({ left: CONFIG.rivals.poach.decideMs + 1 })).toBeNull();
    expect(c({ by: '' })).toBeNull();
    expect(c({ by: 'x'.repeat(25) })).toBeNull();
    expect(c({ talked: 'yes' })).toEqual({ name: 'Lumifoi', by: 'G', left: 100 });
  });

  it('a side shared by two heroes gets a copy, not the same object', () => {
    const s = sanitizeV4(guilded({ raidFirsts: { [`${raidId}:0`]: '2026-W41' }, courtship: { name: 'Lumifoi', by: 'G', left: 100 } }), DEFAULTS, CONTENT);
    const roster = addHero(emptyRoster(), s, 'a', CONTENT);
    const one = joinSave(roster, 'a', CONTENT);
    const two = joinSave(roster, 'a', CONTENT);
    expect(one.guild.raidFirsts).toEqual(s.guild.raidFirsts);
    expect(one.guild.raidFirsts).not.toBe(two.guild.raidFirsts);
    expect(one.guild.courtship).not.toBe(two.guild.courtship);
    expect(createPlayer(CONTENT, one).guild.raidFirsts).not.toBe(one.guild.raidFirsts);
  });
});
