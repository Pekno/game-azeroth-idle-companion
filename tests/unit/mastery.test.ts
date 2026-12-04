import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { baseMastery, bossGain, learnFromBoss, masteryMind, masteryOf, masteryRange, pvpMasteryOf } from '../../src/sim/mastery.ts';
import { guildMate, meMate, newMember } from '../../src/sim/members.ts';
import { playerName } from '../../src/sim/names.ts';
import { TRAITS, type Mate, type Trait } from '../../src/sim/types.ts';
import { CONTENT, game } from './helpers/content.ts';

/* Mastery (sim/mastery.ts): a person's skill value, from their name and tags alone. */

const NAMES = Array.from({ length: 4000 }, (_, i) => playerName(CONTENT, i, 'alliance'));
const BASES = NAMES.map(baseMastery);

describe('the base mastery of a name', () => {
  it('is the same every time for the same name, and not the same for every name', () => {
    expect(NAMES.map(baseMastery)).toEqual(BASES);
    expect(baseMastery('Ferblanc')).toBe(baseMastery('Ferblanc'));
    expect(new Set(BASES).size).toBeGreaterThan(30);
  });

  it('is a bell around the config’s mean, with its spread', () => {
    const mean = BASES.reduce((s, v) => s + v, 0) / BASES.length;
    const sd = Math.sqrt(BASES.reduce((s, v) => s + (v - mean) ** 2, 0) / BASES.length);
    expect(mean).toBeGreaterThan(49);
    expect(mean).toBeLessThan(51);
    expect(sd).toBeGreaterThan(10.5);
    expect(sd).toBeLessThan(13.5);
  });

  it('is a whole number held to the config’s clamps', () => {
    const B = CONFIG.mastery.base;
    for (const v of BASES) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(B.min);
      expect(v).toBeLessThanOrEqual(B.max);
    }
  });
});

describe('the mastery of a person', () => {
  it('adds each tag’s offset to the base: a pro 20 more, a noob 20 less', () => {
    // A name whose base leaves room both ways.
    const name = NAMES.find((n) => baseMastery(n) >= 30 && baseMastery(n) <= 70)!;
    const base = baseMastery(name);
    expect(masteryOf(name, [])).toBe(base);
    expect(masteryOf(name, ['pro'])).toBe(base + 20);
    expect(masteryOf(name, ['noob'])).toBe(base - 20);
    expect(masteryOf(name, ['boosted', 'noob'])).toBe(Math.max(1, base - 35));
    // The tags with no offset change nothing.
    expect(masteryOf(name, ['ninja', 'steady', 'laggy'])).toBe(base);
  });

  it('stays within 1..99 whatever the tags', () => {
    for (const name of NAMES.slice(0, 500)) {
      for (const traits of [['pro', 'reroll'], ['noob', 'boosted'], [...TRAITS]] as const) {
        const m = masteryOf(name, traits);
        expect(m).toBeGreaterThanOrEqual(1);
        expect(m).toBeLessThanOrEqual(99);
      }
    }
  });

  it('draws on no game stream', () => {
    const a = game(7);
    const b = game(7);
    for (const n of NAMES.slice(0, 200)) masteryOf(n, ['pro']);
    for (const k of Object.keys(a.rng) as Array<keyof typeof a.rng>) expect(a.rng[k].state).toBe(b.rng[k].state);
    expect(a.rng.social.next()).toBe(b.rng.social.next());
  });
});

describe('learning from bosses', () => {
  const G = CONFIG.mastery.growth;

  it('a boss teaches by its kind, three times on a first kill, half on a wipe, less as the mastery rises', () => {
    expect(bossGain(50, 'dungeon')).toBeCloseTo(G.dungeonBoss, 9);
    expect(bossGain(50, 'raid')).toBeCloseTo(G.raidBoss, 9);
    expect(bossGain(50, 'dungeon', { first: true })).toBeCloseTo(G.dungeonBoss * G.firstKill, 9);
    expect(bossGain(50, 'raid', { wipe: true })).toBeCloseTo(G.raidBoss * G.wipe, 9);
    expect(bossGain(90, 'dungeon')).toBeCloseTo(G.dungeonBoss * 0.2, 9);
    expect(bossGain(100, 'dungeon')).toBe(0);
  });

  /** A game whose guild holds one member with the given tags and mastery, and the seats of a boss fight: the hero, that member, a stranger. */
  const fight = (traits: Trait[], mastery = 50, stranger: Trait[] = []) => {
    const g = game(5, {
      guild: { name: 'Test', founded: true, tier: 0, places: 1, lootRule: 'dkp', renown: 0, contacts: [], applicants: [], applicantsIn: 0,
        members: [{ name: 'Bouclidur', cls: 'Guerrier', role: 'tank', level: 18, loyalty: 60, xp: 0, traits, dkp: 0, pace: 1, mastery, known: [] }] },
    });
    const gm = g.members[0];
    const other = { ...newMember(g, g.rng.queue, 'dps'), traits: stranger, mastery: 50 };
    const seats: Mate[] = [meMate(g, 'dps'), guildMate(gm, false), other];
    return { g, gm, other, seats };
  };

  it('the hero and the members in the fight learn; a stranger does not', () => {
    const { g, gm, other, seats } = fight(['tryhard']);
    const before = g.player.mastery;
    learnFromBoss(g, seats, 'dungeon');
    expect(g.player.mastery).toBeCloseTo(before + bossGain(before, 'dungeon'), 6);
    // A tryhard learns 1.5 times faster (CONFIG.tags.rules.tryhard.growth).
    // (A member's mastery is kept to two decimals.)
    expect(gm.mastery).toBeCloseTo(50 + bossGain(50, 'dungeon') * CONFIG.tags.rules.tryhard.growth!, 1);
    expect(other.mastery).toBe(50);
  });

  it('a slacker learns slower, a mentor teaches the others and not themselves', () => {
    const slow = fight(['slacker']);
    learnFromBoss(slow.g, slow.seats, 'raid');
    expect(slow.gm.mastery).toBeCloseTo(50 + bossGain(50, 'raid') * CONFIG.tags.rules.slacker.growth!, 1);
    const taught = fight(['mentor']);
    const before = taught.g.player.mastery;
    learnFromBoss(taught.g, taught.seats, 'raid');
    expect(taught.g.player.mastery).toBeCloseTo(before + bossGain(before, 'raid') * CONFIG.tags.rules.mentor.groupGrowth!, 6);
    expect(taught.gm.mastery).toBeCloseTo(50 + bossGain(50, 'raid'), 1);
  });

  it('the hero stops at 100, a member at 99, and the chat says when the hero’s whole number changes', () => {
    const { g, gm, seats } = fight([], 99);
    g.player.mastery = 100;
    learnFromBoss(g, seats, 'raid', { first: true });
    expect(g.player.mastery).toBe(100);
    expect(gm.mastery).toBe(99);
    g.player.mastery = 50.95;
    g.takeEvents();
    learnFromBoss(g, seats, 'dungeon');
    const lines = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : '')).join('')] : []));
    expect(lines).toContain('Ta maîtrise JcE passe à 51.');
  });
});

describe('the JcJ mastery of a name (issue #238)', () => {
  const PVP = NAMES.map(pvpMasteryOf);

  it('is in the base’s bounds and a bell around its mean', () => {
    for (const v of PVP) expect(v).toBeGreaterThanOrEqual(CONFIG.mastery.base.min);
    for (const v of PVP) expect(v).toBeLessThanOrEqual(CONFIG.mastery.base.max);
    const mean = PVP.reduce((a, b) => a + b, 0) / PVP.length;
    expect(Math.abs(mean - CONFIG.mastery.base.mean)).toBeLessThan(1);
  });

  it('is drawn apart from the JcE one: it differs for most names and the two are uncorrelated', () => {
    expect(NAMES.slice(0, 200).filter((n) => pvpMasteryOf(n) !== baseMastery(n)).length).toBeGreaterThan(180);
    const n = NAMES.length;
    const ma = BASES.reduce((a, b) => a + b, 0) / n;
    const mb = PVP.reduce((a, b) => a + b, 0) / n;
    let cov = 0;
    let va = 0;
    let vb = 0;
    for (let i = 0; i < n; i++) {
      cov += (BASES[i] - ma) * (PVP[i] - mb);
      va += (BASES[i] - ma) ** 2;
      vb += (PVP[i] - mb) ** 2;
    }
    expect(Math.abs(cov / Math.sqrt(va * vb))).toBeLessThan(0.1);
  });

  it('the JcJ range always holds the value and is the JcE salt’s apart', () => {
    for (const nm of NAMES.slice(0, 300)) {
      const v = pvpMasteryOf(nm);
      const [lo, hi] = masteryRange(nm, v, 'pvp');
      expect(lo).toBeLessThanOrEqual(v);
      expect(hi).toBeGreaterThanOrEqual(v);
      expect(hi - lo).toBe(CONFIG.guild.audit.rangeWidth);
    }
    expect(NAMES.slice(0, 100).some((nm) => masteryRange(nm, 50, 'pvp')[0] !== masteryRange(nm, 50)[0])).toBe(true);
  });
});

describe('what a person is by their two Maîtrises', () => {
  it('hybrid when both are « bon » (65+), else the higher, a tie reading JcE', () => {
    expect(masteryMind(70, 66)).toBe('hybrid');
    expect(masteryMind(90, 64)).toBe('pve');
    expect(masteryMind(40, 64)).toBe('pvp');
    expect(masteryMind(30, 30)).toBe('pve');
    expect(masteryMind(65, 65)).toBe('hybrid');
  });
});
