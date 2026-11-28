import { describe, expect, it } from 'vitest';
import { creatureUnit, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { BOSS_SCRIPTS } from '../../src/sim/combat/boss-scripts/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { fightIn, inert } from './helpers/area.ts';
import { mate } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * Gothik the Harvester's waves (boss_gothik.cpp; src/sim/combat/boss-scripts/gothik.ts): on his balcony for 274 s (the boss list's `awayMs`) while Unrelenting
 * Trainees, Death Knights and Riders come in waves, and what falls rises on the dead side as a Spectral one.
 */

const GOTHIK = 'npc:16060';
const TRAINEE = 'npc:16124';
const KNIGHT = 'npc:16125';
const RIDER = 'npc:16126';
const S_TRAINEE = 'npc:16127';
const S_KNIGHT = 'npc:16148';
const S_HORSE = 'npc:16149';
const S_RIDER = 'npc:16150';
const LIVING = [TRAINEE, KNIGHT, RIDER];

/** A unit nothing in the fight can kill and that does nothing. */
function sturdy<T extends Unit>(u: T): T {
  inert(u);
  u.stats.hpMax = 1e9;
  u.base.hpMax = 1e9;
  u.hp = 1e9;
  return u;
}

function fight(seed = 1): { f: Fight; boss: Unit } {
  const boss = creatureUnit(CONTENT, CONTENT.creatures[GOTHIK], 63, { id: 'gothik' });
  boss.awayMs = 274_000;
  const party = [sturdy(mate('Guerrier', 60, 'tank', 'Tank')), sturdy(mate('Mage', 60, 'dps', 'Mage')), sturdy(mate('Prêtre', 60, 'heal', 'Priest'))];
  const f = fightIn(CONTENT, party, [boss], seed, { encounter: { script: 'gothik', bosses: [boss.id] } });
  return { f, boss };
}

const count = (f: Fight, id: string): number => f.foes.filter((u) => u.creature?.id === id).length;
const standing = (f: Fight, id: string): Unit[] => f.foes.filter((u) => u.creature?.id === id && u.alive);

describe("Gothik's waves", () => {
  it('is an encounter of the raid config with its script; the world has the six adds and the spells that bring them', () => {
    expect(CONFIG.raid.encounters.find((e) => e.script === 'gothik')).toMatchObject({ bosses: [GOTHIK], loot: 'each' });
    expect(BOSS_SCRIPTS.gothik).toBeDefined();
    expect(CONTENT.creatures[TRAINEE]).toMatchObject({ name: 'Unrelenting Trainee', display: 16608 });
    expect(CONTENT.creatures[KNIGHT]).toMatchObject({ name: 'Unrelenting Deathknight', display: 16612 });
    expect(CONTENT.creatures[RIDER]).toMatchObject({ name: 'Unrelenting Rider', display: 10729 });
    expect(CONTENT.creatures[S_TRAINEE]).toMatchObject({ name: 'Spectral Trainee', display: 3942 });
    expect(CONTENT.creatures[S_KNIGHT]).toMatchObject({ name: 'Spectral Deathknight', display: 16611 });
    expect(CONTENT.creatures[S_HORSE]).toMatchObject({ name: 'Spectral Horse', display: 10719 });
    expect(CONTENT.creatures[S_RIDER]).toMatchObject({ name: 'Spectral Rider', display: 16614 });
    const summons = (spell: number) => CONTENT.spells[spell].effects.map((e) => (e.kind === 'summon' ? e.creature : null));
    expect(summons(27884)).toEqual([TRAINEE]);
    expect(summons(28008)).toEqual([KNIGHT]);
    expect(summons(28010)).toEqual([RIDER]);
    const n = (spell: number) => CONTENT.spells[spell].effects.map((e) => (e.kind === 'summon' ? e.n : null));
    expect(n(27884)).toEqual([3]);
    expect(n(28008)).toEqual([2]);
    expect(n(28010)).toEqual([1]);
    expect(summons(27921)).toEqual([S_TRAINEE]);
    expect(summons(27932)).toEqual([S_KNIGHT]);
    expect(summons(27939)).toEqual([S_HORSE, S_RIDER]);
    expect(CONTENT.raids.find((r) => r.id === 'raid:533')!.bosses.find((b) => b.id === GOTHIK)!.awayMs).toBe(274_000);
  });

  it('he is away until 274 s and casts nothing before', () => {
    const { f, boss } = fight();
    f.advance(273_000);
    expect(boss.away).toBe(true);
    expect(f.log.some((r) => r.by === boss.id && (r.kind === 'cast' || r.kind === 'hit'))).toBe(false);
    f.advance(274_500);
    expect(boss.away).toBe(false);
  });

  it('Trainees come from 24 s, three every 20 s, eleven waves; Death Knights from 74 s, two every 25 s, seven waves; Riders from 134 s, one every 30 s, four waves', () => {
    const { f } = fight();
    f.advance(23_900);
    expect(f.foes).toHaveLength(1);
    f.advance(24_100);
    expect(count(f, TRAINEE)).toBe(3);
    f.advance(44_100);
    expect(count(f, TRAINEE)).toBe(6);
    f.advance(73_900);
    expect(count(f, KNIGHT)).toBe(0);
    f.advance(74_100);
    expect(count(f, KNIGHT)).toBe(2);
    f.advance(133_900);
    expect(count(f, RIDER)).toBe(0);
    f.advance(134_100);
    expect(count(f, RIDER)).toBe(1);
    f.advance(260_000);
    expect(count(f, TRAINEE)).toBe(33);
    expect(count(f, KNIGHT)).toBe(14);
    expect(count(f, RIDER)).toBe(4);
    expect(count(f, S_TRAINEE) + count(f, S_KNIGHT) + count(f, S_RIDER)).toBe(0);
    expect(f.foes.filter((u) => LIVING.includes(u.creature?.id ?? '')).map((u) => u.level).sort()).toEqual([...Array(33).fill(60), ...Array(14).fill(61), ...Array(4).fill(62)]);
  });

  it('what falls rises on the dead side: a Trainee a Spectral Trainee, a Death Knight a Spectral Death Knight, a Rider a Spectral Horse and Rider', () => {
    const { f } = fight();
    f.advance(135_000);
    f.setLife(standing(f, TRAINEE)[0], 0, f.party[0]);
    expect(count(f, S_TRAINEE)).toBe(1);
    f.setLife(standing(f, KNIGHT)[0], 0, f.party[0]);
    expect(count(f, S_KNIGHT)).toBe(1);
    f.setLife(standing(f, RIDER)[0], 0, f.party[0]);
    expect([count(f, S_HORSE), count(f, S_RIDER)]).toEqual([1, 1]);
    // (The spectral ones do not rise again.)
    f.setLife(standing(f, S_TRAINEE)[0], 0, f.party[0]);
    expect(count(f, S_TRAINEE)).toBe(1);
    expect(standing(f, S_TRAINEE)).toHaveLength(0);
  });

  it('Gothik falling ends the event: the adds still standing are gone with him', () => {
    const { f, boss } = fight();
    f.advance(280_000);
    expect(standing(f, TRAINEE).length).toBeGreaterThan(0);
    f.setLife(boss, 0, f.party[0]);
    f.advance(280_200);
    expect(f.foes.filter((u) => u.alive)).toHaveLength(0);
    expect(f.over).toBe('win');
  });
});
