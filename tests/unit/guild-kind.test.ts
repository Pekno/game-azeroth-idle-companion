import { describe, expect, it } from 'vitest';
import { game } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import type { Game } from '../../src/sim/game.ts';
import { admissionMastery, changeRenown, renownEvent, guildKind, guildLean, missingRoles, refreshApplicants, renownFactor, renownPay, renownRank, renownRefusal } from '../../src/sim/guild.ts';
import { hashTags, masteryOf, pvpMasteryOf } from '../../src/sim/mastery.ts';
import { renownCard } from '../../src/ui/profile.ts';
import { guildRenownHead } from '../../src/ui/guild.ts';
import type { ContactSave, GuildMember } from '../../src/sim/types.ts';

/* The guild's lean (0 all JcE, 1 all JcJ), its word and the pay factors it gives the Renommée. */

const R = CONFIG.guild.renown;
const MINDS = { pve: [90, 20], pvp: [20, 90], hybrid: [90, 90] } as const;

const member = (name: string, mind: keyof typeof MINDS, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls: 'Guerrier', race: 'humain', gender: 'm', role: 'dps', level: 18, loyalty: 60, gs: 150, xp: 0, traits: [],
  online: true, nextToggle: 1e12, dkp: 0, pace: 1, insight: 100, mastery: MINDS[mind][0], pvpMastery: MINDS[mind][1], ...over,
});

/** A guild whose hero is JcE and whose members are of the minds given. */
function guildOf(...minds: (keyof typeof MINDS)[]): Game {
  const g = game(1);
  g.player.mastery = 90;
  g.player.pvpMastery = 20;
  g.player.guild.founded = true;
  minds.forEach((k, i) => g.player.guild.members.push(member(`M${i}`, k)));
  return g;
}

describe('the lean', () => {
  it('is 0 for an all-JcE guild and 1 for an all-JcJ one', () => {
    expect(guildLean(guildOf('pve', 'pve', 'pve'))).toBe(0);
    const g = guildOf('pvp', 'pvp', 'pvp');
    g.player.mastery = 20;
    g.player.pvpMastery = 90;
    expect(guildLean(g)).toBe(1);
  });
  it('is the mean of the minds, a hybrid counting half', () => {
    expect(guildLean(guildOf('pvp'))).toBe(0.5);
    expect(guildLean(guildOf('hybrid'))).toBe(0.25);
    expect(guildLean(guildOf('pvp', 'pvp', 'pve'))).toBe(0.5);
  });
  it('does not count a member on trial, and counts a recruit before the charter', () => {
    const g = guildOf('pvp');
    g.player.guild.members.push(member('T', 'pvp', { trial: true }));
    expect(guildLean(g)).toBe(0.5);
    g.player.guild.founded = false;
    g.player.guild.members.push(member('R', 'pvp'));
    expect(guildLean(g)).toBeCloseTo(2 / 3, 5);
  });
  it('reads as a word at the two cuts', () => {
    expect(guildKind(0)).toBe('pve');
    expect(guildKind(R.kind.words[0] - 0.01)).toBe('pve');
    expect(guildKind(R.kind.words[0])).toBe('hybrid');
    expect(guildKind(R.kind.words[1])).toBe('hybrid');
    expect(guildKind(R.kind.words[1] + 0.01)).toBe('pvp');
  });
});

describe('the pay', () => {
  const guildAt = (s: number): Game => {
    // the hero is JcE (0): `k` JcJ members of `n` + 1 seats give s = k / (n + 1)
    const g = guildOf();
    const total = 4;
    const k = Math.round(s * total);
    if (s === 1) { g.player.mastery = 20; g.player.pvpMastery = 90; }
    for (let i = 0; i < total - 1; i++) g.player.guild.members.push(member(`P${i}`, s === 1 || i < k ? 'pvp' : 'pve'));
    return g;
  };
  it('pays every gain unrounded, under its base, at every lean', () => {
    for (const s of [0, 0.5, 0.75, 1]) {
      const g = guildAt(s);
      for (const base of [R.dungeonPer, R.raidBossPer, R.raidClearPer, R.bgWinPer]) for (const n of [1, 4, 5, 10, 25, 40]) for (const kind of ['pve', 'pvp'] as const) {
        const v = renownPay(g, base * n, kind);
        expect(v).toBeGreaterThan(0);
        expect(v).toBeCloseTo(base * n * renownFactor(g, kind), 9);
        expect(v).toBeLessThanOrEqual(base * n + 1e-9);
      }
    }
  });
  it('pays a JcE gain in full up to an even guild and half at all-JcJ', () => {
    const even = guildOf('pvp');
    expect(guildLean(even)).toBe(0.5);
    expect(renownFactor(even, 'pve')).toBe(1);
    expect(renownPay(even, R.dungeonPer * 4, 'pve')).toBe(10);
    const pve = guildOf('pve');
    expect(renownFactor(pve, 'pve')).toBe(1);
    expect(renownPay(pve, R.bgWinPer * 5, 'pvp')).toBeCloseTo(R.bgWinPer * 5 * 0.5, 9);
    const pvp = guildOf('pvp', 'pvp', 'pvp');
    pvp.player.mastery = 20;
    pvp.player.pvpMastery = 90;
    expect(renownPay(pvp, R.raidClearPer * 20, 'pve')).toBe(20);
    expect(renownPay(pvp, R.raidBossPer * 20, 'pve')).toBe(4);
    expect(renownPay(pvp, R.bgWinPer * 20, 'pvp')).toBe(3);
  });
  it('pays the same count of members the same in a dungeon and a battleground at an even guild (factor 1), by the same rate', () => {
    const even = guildOf('pvp');
    expect(renownFactor(even, 'pve')).toBe(renownFactor(even, 'pvp'));
    const a = renownEvent(even, 2.5, 5, 'donjon de guilde', 'pve');
    const b = renownEvent(even, 2.5, 5, 'champ de bataille gagné', 'pvp');
    expect(a).toBe(12);
    expect(b).toBe(13);
    expect(even.player.guild.renown).toBe(25);
  });
  it('lets a loss ignore the lean, and a call without a kind too', () => {
    const g = guildOf('pvp', 'pvp', 'pvp');
    g.player.guild.renown = 100;
    changeRenown(g, R.raidLost, 'perdu', 'pve');
    expect(g.player.guild.renown).toBe(100 + R.raidLost);
    changeRenown(g, 8, 'sans genre');
    expect(g.player.guild.renown).toBe(100 + R.raidLost + 8);
  });
  it('says +10 for a dungeon at an even lean or under', () => {
    const g = guildOf('pve');
    g.player.guild.renown = 0;
    changeRenown(g, R.dungeonPer * 4, 'donjon de guilde', 'pve');
    expect(g.player.guild.renown).toBe(10);
  });
});

describe('the ceiling on the Maîtrise the guild leans to', () => {
  const ceiling = (g: Game): number => renownRank(g).mastery;
  const streams = (g: Game): Record<string, number> => Object.fromEntries(Object.entries(g.rng).map(([k, r]) => [k, r.state]));

  /** A name whose JcE is under the ceiling and JcJ over it (over = 'pvp'), or the reverse (over = 'pve'). */
  const findName = (c: number, over: 'pve' | 'pvp'): string => {
    for (let i = 0; i < 20000; i++) {
      const n = `Nom${i}`;
      const e = masteryOf(n, []);
      const j = pvpMasteryOf(n);
      if (over === 'pvp' ? e <= c && j > c : j <= c && e > c) return n;
    }
    throw new Error('no name');
  };
  const who = (name: string): ContactSave => ({ name, cls: 'Guerrier', role: 'dps', level: 18, traits: [], known: [] });
  const jcjHero = (g: Game): Game => (g.player.mastery = 20, g.player.pvpMastery = 90, g);

  it('a hero-only guild reads the hero\'s lean', () => {
    const c = ceiling(guildOf());
    const jcjOver = who(findName(c, 'pvp'));
    const jceOver = who(findName(c, 'pve'));
    const pve = guildOf();
    expect(renownRefusal(pve, jcjOver)).toBeNull();
    expect(renownRefusal(pve, jceOver)).not.toBeNull();
    const pvp = jcjHero(guildOf());
    expect(guildKind(guildLean(pvp))).toBe('pvp');
    expect(renownRefusal(pvp, jcjOver)).not.toBeNull();
    expect(renownRefusal(pvp, jceOver)).toBeNull();
    const hyb = guildOf();
    hyb.player.pvpMastery = 90;
    expect(guildKind(guildLean(hyb))).toBe('hybrid');
    expect(renownRefusal(hyb, jcjOver)).not.toBeNull();
    expect(renownRefusal(hyb, jceOver)).not.toBeNull();
    // A higher rank admits the refused one.
    pve.player.guild.renown = 1e6;
    pvp.player.guild.renown = 1e6;
    expect(renownRefusal(pvp, jcjOver)).toBeNull();
  });

  it('a JcE guild, a JcJ guild and a hybrid guild', () => {
    const c = ceiling(guildOf('pve', 'pve'));
    const jcjOver = who(findName(c, 'pvp'));
    const jceOver = who(findName(c, 'pve'));
    const pve = guildOf('pve', 'pve');
    expect(renownRefusal(pve, jcjOver)).toBeNull();
    expect(renownRefusal(pve, jceOver)).not.toBeNull();
    const pvp = jcjHero(guildOf('pvp', 'pvp'));
    expect(guildKind(guildLean(pvp))).toBe('pvp');
    expect(renownRefusal(pvp, jcjOver)).not.toBeNull();
    expect(renownRefusal(pvp, jceOver)).toBeNull();
    const hyb = guildOf('pvp');
    expect(guildKind(guildLean(hyb))).toBe('hybrid');
    expect(renownRefusal(hyb, jcjOver)).not.toBeNull();
    expect(renownRefusal(hyb, jceOver)).not.toBeNull();
  });

  it('does not let members on trial move the lean', () => {
    const g = guildOf();
    for (let i = 0; i < 4; i++) g.player.guild.members.push(member(`T${i}`, 'pvp', { trial: true }));
    expect(guildLean(g)).toBe(0);
    expect(renownRefusal(g, who(findName(ceiling(g), 'pvp')))).toBeNull();
  });

  it('reads hybrid at exactly 1/3 and 2/3', () => {
    const c = ceiling(guildOf());
    const jcjOver = who(findName(c, 'pvp'));
    const jceOver = who(findName(c, 'pve'));
    for (const minds of [['pve', 'pvp'], ['pvp', 'pvp']] as const) {
      const g = guildOf(...minds);
      const lean = guildLean(g);
      expect(lean).toBeCloseTo(minds[0] === 'pve' ? 1 / 3 : 2 / 3, 10);
      expect(guildKind(lean)).toBe('hybrid');
      expect(renownRefusal(g, jcjOver)).not.toBeNull();
      expect(renownRefusal(g, jceOver)).not.toBeNull();
    }
  });

  it('answers the same contact differently once the lean crosses an edge', () => {
    const g = guildOf('pve');
    const jcjOver = who(findName(ceiling(g), 'pvp'));
    expect(renownRefusal(g, jcjOver)).toBeNull();
    for (let i = 0; i < 5 && guildKind(guildLean(g)) === 'pve'; i++) g.player.guild.members.push(member(`P${i}`, 'pvp'));
    expect(guildKind(guildLean(g))).toBe('hybrid');
    expect(renownRefusal(g, jcjOver)).not.toBeNull();
  });

  it('draws the same social numbers whatever the lean, and moves no other stream', () => {
    const run = (mind: keyof typeof MINDS): Record<string, number> => {
      const g = guildOf(mind, mind);
      if (mind === 'pvp') g.player.mastery = 20, g.player.pvpMastery = 90;
      g.player.guild.renown = 1e6;
      const before = streams(g);
      refreshApplicants(g);
      const after = streams(g);
      for (const k of Object.keys(before)) if (k !== 'social') expect(after[k], k).toBe(before[k]);
      return { social: after.social - before.social };
    };
    expect(run('pvp')).toEqual(run('pve'));
  });

  it('leaves the social stream where the pre-lean code left it for the same seed (same 12 draws)', () => {
    const g = game(1);
    g.player.guild.founded = true;
    g.player.guild.renown = 1e6;
    refreshApplicants(g);
    // Pinned from the code before #244 (the draws did not change).
    expect(g.rng.social.state).toBe(-778680996);
  });

  it('keeps the best admitted candidates on the lean score: JcE at lean 0 (today\'s order), JcJ at lean 1', () => {
    const A = CONFIG.guild.applicants as { max: number; window: number };
    const names = (g: Game): string[] => g.player.guild.applicants.map((a) => a.name);
    const apps = (g: Game): Array<{ name: string; role: string }> => g.player.guild.applicants;
    const check = (mind: 'pve' | 'pvp'): void => {
      const setup = (): Game => {
        const g = guildOf(mind);
        if (mind === 'pvp') g.player.mastery = 20, g.player.pvpMastery = 90;
        g.player.guild.renown = 1e6;
        return g;
      };
      const lean = mind === 'pvp' ? 1 : 0;
      const ref = setup();
      expect(guildLean(ref)).toBe(lean);
      const ceil = ceiling(ref);
      // Every admitted candidate of the same draws: the same game with room for all of them.
      const keep = A.max;
      A.max = 1000;
      const all = setup();
      refreshApplicants(all);
      A.max = keep;
      const pool = names(all);
      const poolApps = apps(all);
      expect(pool.length).toBeGreaterThan(keep);
      const mastery = (n: string): number => masteryOf(n, hashTags(n, []));
      const score = (n: string): number => (mind === 'pvp' ? pvpMasteryOf(n) : mastery(n));
      for (const n of pool) expect(admissionMastery(ref, mastery(n), pvpMasteryOf(n))).toBeLessThanOrEqual(ceil);
      const near = (n: string): number => Number(score(n) >= ceil - A.window);
      const expected = [...pool].sort((a, b) => near(b) - near(a) || score(b) - score(a)).slice(0, keep);
      const g = setup();
      const missing: string[] = missingRoles(g);
      refreshApplicants(g);
      // The same order as the code's: the best first, then the roles the roster lacks lead (a stable sort).
      const roleOf = (n: string): string => poolApps.find((a) => a.name === n)?.role ?? '';
      const inOrder = [...expected].sort((a, b) => Number(missing.includes(roleOf(b))) - Number(missing.includes(roleOf(a))));
      if (mind === 'pve') expect(names(g)).toEqual(inOrder);
      expect([...names(g)].sort()).toEqual([...expected].sort());
      // A sort that ignored the lean would keep other names: the kept ones are no worse than any left out.
      const left = pool.filter((n) => !names(g).includes(n));
      for (const n of left) expect(Math.max(...names(g).map((k) => near(n) - near(k) || score(n) - score(k)))).toBeLessThanOrEqual(0);
    };
    check('pve');
    check('pvp');
  });
});

describe('the guild card', () => {
  it('reads the orientation and the pay of an all-JcE guild', () => {
    const html = renownCard(guildOf('pve', 'pve'));
    expect(html).toContain('Orientation : <b>JcE</b>');
    expect(html).toContain('+0,08 par guildé présent dans une bataille');
    expect(html).not.toMatch(/\d %/);
  });
  it('reads « hybride » and the full dungeon pay of an even guild', () => {
    const html = renownCard(guildOf('hybrid', 'hybrid'));
    expect(html).toContain('hybride');
    expect(html).toContain('+2,5 par guildé présent dans un donjon');
    expect(html).not.toMatch(/\d %/);
  });
  it('shows whole points only, never a fraction or a rounded-up count', () => {
    const g = guildOf('pve', 'pve');
    g.player.guild.renown = 99.75;
    for (const raw of [renownCard(g), guildRenownHead(g)]) {
      const html = raw.replace(/ style="[^"]*"/g, '');
      expect(html).toContain('99 / 100');
      expect(html).not.toContain('99.75');
      expect(html).not.toContain('99,75');
      expect(html).not.toContain('100 / ');
    }
  });
});
