import { describe, expect, it } from 'vitest';
import { CONTENT, game, openDoors } from './helpers/content.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';
import { newMember, pickName } from '../../src/sim/members.ts';
import { Rng } from '../../src/sim/rng.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { buildCount, buildPoints, buildVariant, mateTalents, npcTalents, talentIdByName, variantHolding } from '../../src/sim/talents.ts';

/* A 40-man raid's Shadow priest (issue #247, CONFIG.raid.shadowPriest): the lookups of the build that holds Shadow Weaving. */

const S = CONFIG.raid.shadowPriest;

describe('the Shadow build lookup', () => {
  it('finds the dps build that holds Shadow Weaving', () => {
    expect(typeof variantHolding(CONTENT, S.cls, 'dps', S.talent)).toBe('number');
  });

  it('a dps priest whose name hashes to that build holds Shadow Weaving at rank 5 at 60', () => {
    const v = variantHolding(CONTENT, S.cls, 'dps', S.talent)!;
    const n = buildCount(CONTENT, S.cls, 'dps');
    let name = 'Priest0';
    for (let i = 0; buildVariant(name, n) !== v; i++) name = `Priest${i}`;
    const id = talentIdByName(CONTENT, S.cls, S.talent)!;
    expect(id).not.toBeNull();
    expect(npcTalents(CONTENT, S.cls, 'dps', name, 60)[id]).toBe(5);
  });

  it('returns null for an unknown talent', () => {
    expect(variantHolding(CONTENT, S.cls, 'dps', 'No Such Talent')).toBeNull();
    expect(talentIdByName(CONTENT, S.cls, 'No Such Talent')).toBeNull();
  });
});

describe('a stranger of a set class and build', () => {
  const v = () => variantHolding(CONTENT, S.cls, 'dps', S.talent)!;
  const n = () => buildCount(CONTENT, S.cls, 'dps');
  const fits = (name: string) => buildVariant(name, n()) === v();

  it('is a priest of a race that can play one, holding Shadow Weaving', () => {
    const g = game(11);
    const m = newMember(g, new Rng(5), 'dps', false, false, undefined, false, { cls: S.cls, fits });
    expect(m.cls).toBe(S.cls);
    expect(CONTENT.races.find((r) => r.id === m.race)!.classes).toContain(S.cls);
    expect(mateTalents(g, { ...m, role: 'dps', level: 60 })[talentIdByName(CONTENT, S.cls, S.talent)!]).toBeGreaterThan(0);
  });

  it('leaves the default path alone: pickName with no fits draws the same stranger', () => {
    const a = game(7);
    const b = game(7);
    pickName(b, new Set(), true, undefined);
    const ma = newMember(a, new Rng(3), 'dps');
    const mb = newMember(b, new Rng(3), 'dps');
    expect([mb.name, mb.cls]).toEqual([ma.name, ma.cls]);
  });
});

const MC = 'raid:409';
const member = (name: string, cls: string, role: Role): GuildMember => ({
  name, cls, race: 'humain', gender: 'm', role, level: 60, loyalty: 60, gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

/** The raid of `raidId` started on a guild of `sketch`; the hero optionally a priest of the given talents. */
function raid(raidId: string, sketch: Array<[string, Role, number]>, seed = 1, hero?: { cls: string; talents: Record<number, number> }) {
  const g = new Game({ seed, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60, race: 'humain', ...(hero ? { cls: hero.cls } : {}) } });
  const p = g.player;
  p.role = 'dps';
  if (hero) p.talents = hero.talents;
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  let n = 0;
  for (const [cls, role, count] of sketch) for (let i = 0; i < count; i++) p.guild.members.push(member(`R${String(n++).padStart(2, '0')}`, cls, role));
  g.settings.invitePolicy = 'none';
  openDoors(g);
  expect(g.dispatch({ type: 'startRaid', raidId, weekId: 'w1' })).toBe(true);
  return g;
}
const everyone = (g: Game) => [...g.run!.raid!.others, ...g.run!.mates];
const priests = (g: Game) => everyone(g).filter((m) => m.cls === S.cls && m.role === 'dps');
const SMALL: Array<[string, Role, number]> = [['Guerrier', 'tank', 3], ['Paladin', 'heal', 5], ['Mage', 'dps', 12]];

describe('a raid seats a Shadow priest', () => {
  it('a 40 has exactly one dps priest, a stranger who holds Shadow Weaving', () => {
    const g = raid(MC, SMALL);
    const ps = priests(g);
    expect(ps).toHaveLength(1);
    expect(ps[0].name.startsWith('R')).toBe(false);
    expect(mateTalents(g, { ...ps[0], level: 60 })[talentIdByName(CONTENT, S.cls, S.talent)!]).toBeGreaterThan(0);
  });

  it('a 20 has none', () => {
    const zg = CONTENT.raids.find((r) => r.size === 20)!;
    expect(priests(raid(zg.id, SMALL))).toHaveLength(0);
  });

  it('a Shadow priest hero gets no stranger priest', () => {
    const v = variantHolding(CONTENT, S.cls, 'dps', S.talent)!;
    const talents: Record<number, number> = {};
    for (const id of buildPoints(CONTENT, S.cls, 'dps', v)) talents[id] = (talents[id] ?? 0) + 1;
    const g = raid(MC, SMALL, 1, { cls: S.cls, talents });
    expect(priests(g).filter((m) => !m.me)).toHaveLength(0);
  });

  it('a guild that fills every damage seat gets none', () => {
    const g = raid(MC, [['Guerrier', 'tank', 6], ['Paladin', 'heal', 10], ['Mage', 'dps', 30]]);
    expect(priests(g)).toHaveLength(0);
  });

  it('sizes [] turns it off', () => {
    const was = S.sizes;
    (S as { sizes: readonly number[] }).sizes = [];
    try {
      expect(priests(raid(MC, SMALL))).toHaveLength(0);
    } finally {
      (S as { sizes: readonly number[] }).sizes = was;
    }
  });

  it('a talent no build holds seats no priest and does not loop', () => {
    const was = S.talent;
    (S as { talent: string }).talent = 'No Such Talent';
    try {
      const g = raid(MC, SMALL);
      expect(priests(g)).toHaveLength(0);
    } finally {
      (S as { talent: string }).talent = was;
    }
  });

  it('the same seed twice gives the same names', () => {
    const names = (g: Game) => everyone(g).map((m) => m.name);
    expect(names(raid(MC, SMALL, 3))).toEqual(names(raid(MC, SMALL, 3)));
  });
});
