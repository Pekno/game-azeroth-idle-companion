import { describe, expect, it } from 'vitest';
import { creatureUnit, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { BOSS_SCRIPTS } from '../../src/sim/combat/boss-scripts/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { castTimes, fightIn, inert } from './helpers/area.ts';
import { mate } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * Nefarian (boss_nefarian.cpp; src/sim/combat/boss-scripts/nefarian.ts): the class calls, every 35-40 s from 35 s, the spell of the picked player's class
 * on every one of that class. The warriors' Berserk (+30 % damage taken) and the paladins' Siphon Blessing (Blessing of Protection on Nefarian, physical
 * immunity) are played; the other classes' calls are rolled and do nothing. Phase 1 (Lord Victor Nefarius, the drakonid waves, the landing) and phase 3 (Raise Drakonids: a Bone Construct for each drakonid fallen) are played when Nefarius is in the fight (below).
 */

const NEFARIAN = 'npc:11583';
const BERSERK = 23397;
const SIPHON = 23418;
const BLESSING = 23415;

/** A unit nothing in the fight can kill (a thousand million life) and that does nothing. */
function sturdy<T extends Unit>(u: T): T {
  inert(u);
  u.stats.hpMax = 1e9;
  u.base.hpMax = 1e9;
  u.hp = 1e9;
  return u;
}

function fight(party: Unit[], seed = 1): { f: Fight; boss: Unit } {
  const boss = creatureUnit(CONTENT, CONTENT.creatures[NEFARIAN], 63, { id: 'nef' });
  // (His own casts and swings are the boss list's: the units here are sturdy, and a silent copy is the one the tests play.)
  const f = fightIn(CONTENT, party, [boss], seed, { encounter: { script: 'nefarian', bosses: [boss.id] } });
  return { f, boss };
}

const has = (u: Unit, spell: number) => u.auras.some((a) => a.id === spell);
const warriors = (n: number) => Array.from({ length: n }, (_, i) => sturdy(mate('Guerrier', 60, 'dps', `W${i}`)));
const paladins = (n: number) => Array.from({ length: n }, (_, i) => sturdy(mate('Paladin', 60, 'heal', `P${i}`)));

describe('Nefarian', () => {
  it('is an encounter of the raid config with its script, and the spells the script plays are in the world', () => {
    expect(CONFIG.raid.encounters.find((e) => e.script === 'nefarian')).toMatchObject({ bosses: [NEFARIAN], loot: 'each' });
    expect(BOSS_SCRIPTS.nefarian).toBeDefined();
    expect(CONTENT.spells[BERSERK].effects.find((e) => e.kind === 'aura')).toMatchObject({ aura: 'damageTakenPct', min: 30 });
    expect(CONTENT.spells[SIPHON].effects[0]).toMatchObject({ kind: 'aura', aura: 'periodicTrigger', periodMs: 5000, spell: BLESSING });
    expect(CONTENT.spells[BLESSING].effects[0]).toMatchObject({ kind: 'aura', aura: 'immuneSchool', misc: 1 });
  });

  it('the first class call comes at 35 s, and a warrior picked puts Berserk on every warrior for 30 s', () => {
    const party = [...warriors(3), sturdy(mate('Mage', 60, 'dps', 'Mage'))];
    // (A party of warriors and one mage: whichever the pick, find a seed whose first pick is a warrior.)
    let hit = false;
    for (let seed = 1; seed <= 20 && !hit; seed++) {
      const { f } = fight([...warriors(3), sturdy(mate('Mage', 60, 'dps', 'Mage'))], seed);
      f.advance(34_900);
      expect(f.party.some((u) => has(u, BERSERK))).toBe(false);
      f.advance(35_100);
      const on = f.party.filter((u) => has(u, BERSERK));
      if (on.length) {
        hit = true;
        expect(on.map((u) => u.cls)).toEqual(['Guerrier', 'Guerrier', 'Guerrier']);
        expect(has(f.party[3], BERSERK)).toBe(false);
        f.advance(66_000);
        expect(f.party.some((u) => has(u, BERSERK))).toBe(false);
      }
    }
    expect(hit).toBe(true);
    expect(party).toHaveLength(4);
  });

  it('with only warriors to pick, a call comes every 35 to 40 s', () => {
    const { f } = fight(warriors(4));
    const seen: number[] = [];
    let before = false;
    for (let t = 100; t <= 160_000; t += 100) {
      f.advance(t);
      // (A call lays the aura anew: its end moves.)
      const until = f.party[0].auras.find((a) => a.id === BERSERK)?.until ?? 0;
      if (until && !before) seen.push(Math.round((until - 30_000) / 100) * 100);
      before = !!until && until > f.now;
    }
    expect(seen[0]).toBeGreaterThanOrEqual(35_000);
    expect(seen[0]).toBeLessThan(35_300);
    expect(seen.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < seen.length; i++) {
      expect(seen[i] - seen[i - 1]).toBeGreaterThanOrEqual(35_000);
      expect(seen[i] - seen[i - 1]).toBeLessThanOrEqual(40_300);
    }
  });

  it('a paladin picked: every 5 s for 30 s Blessing of Protection is on Nefarian (physical immunity), then no more', () => {
    const { f, boss } = fight(paladins(3));
    f.advance(35_100);
    expect(has(boss, BLESSING)).toBe(false);
    f.advance(40_200);
    expect(has(boss, BLESSING)).toBe(true);
    expect(boss.auras.find((a) => a.id === BLESSING)?.kind).toBe('immuneSchool');
    f.advance(55_000);
    expect(has(boss, BLESSING)).toBe(true);
    f.advance(66_000);
    expect(has(boss, BLESSING)).toBe(false);
  });

  it('with no paladin standing, the blessing is not cast', () => {
    const ps = paladins(2);
    const { f, boss } = fight(ps);
    f.advance(35_100);
    for (const p of ps) f.setLife(p, 0, boss);
    f.advance(60_000);
    expect(has(boss, BLESSING)).toBe(false);
  });

  it('the calls of the classes the fight cannot play do nothing, and a fight with no player in it plays none', () => {
    const { f, boss } = fight([sturdy(mate('Mage', 60, 'dps', 'Mage'))]);
    f.advance(120_000);
    expect(boss.auras.some((a) => a.id === BLESSING || a.id === BERSERK)).toBe(false);
    expect(f.party[0].auras.some((a) => a.id === BERSERK)).toBe(false);
  });
});


/* ---------- phases 1 and 3 ---------- */

const NEFARIUS = 'npc:10162';
const BARRIER = 22663;
const COLOUR_SPELLS = [22654, 22655, 22656, 22657, 22658];
const CHROMATIC = 'npc:14302';
const CONSTRUCT = 'npc:14605';
const summonOf = (spell: number): string => {
  const e = CONTENT.spells[spell].effects.find((x) => x.kind === 'summon');
  if (!e || e.kind !== 'summon') throw new Error(`spell ${spell} summons nothing`);
  return e.creature;
};
const COLOURS = COLOUR_SPELLS.map(summonOf);
const DRAKONIDS = [...COLOURS, CHROMATIC];

/** The raid's fight with Nefarius on his balcony: the party sturdy and idle (so nothing falls but what the test kills). */
function balcony(pickKey?: string, seed = 1): { f: Fight; boss: Unit; nefarius: Unit } {
  const boss = creatureUnit(CONTENT, CONTENT.creatures[NEFARIAN], 63, { id: 'nef' });
  const nefarius = creatureUnit(CONTENT, CONTENT.creatures[NEFARIUS], 63, { id: 'nefarius' });
  const party = [...warriors(2), ...paladins(1), sturdy(mate('Mage', 60, 'dps', 'Mage'))];
  const f = fightIn(CONTENT, party, [boss, nefarius], seed, { encounter: { script: 'nefarian', bosses: [boss.id] }, ...(pickKey ? { pickKey } : {}) });
  return { f, boss, nefarius };
}

const drakonids = (f: Fight, alive = true): Unit[] => f.foes.filter((u) => DRAKONIDS.includes(u.creature?.id ?? '') && (!alive || u.alive));
const dead = (f: Fight): number => (f.encounter!.state as { dead: number }).dead;

/** Kills every drakonid standing, at the clock's step, until `n` have fallen; the clock the last one fell at. */
function killDrakonids(f: Fight, n: number): number {
  for (let t = f.now + 100; dead(f) < n; t += 100) {
    f.advance(t);
    for (const u of drakonids(f)) {
      if (dead(f) >= n) break;
      f.setLife(u, 0, f.party[0]);
    }
    if (t > 600_000) throw new Error('the drakonids never came');
  }
  return f.now;
}

describe('Nefarian, phase 1: Lord Victor Nefarius and the drakonids', () => {
  it('the world has Nefarius, the drakonids and the Bone Construct, and the spells that bring them', () => {
    expect(CONTENT.creatures[NEFARIUS]).toMatchObject({ name: 'Lord Victor Nefarius', display: 9472 });
    expect(CONTENT.raids.find((r) => r.id === 'raid:469')!.bosses.find((b) => b.id === NEFARIAN)!.adds).toMatchObject([{ id: NEFARIUS, n: 1 }]);
    expect(COLOURS.map((id) => CONTENT.creatures[id].name)).toEqual(['Black Drakonid', 'Red Drakonid', 'Green Drakonid', 'Bronze Drakonid', 'Blue Drakonid']);
    expect(CONTENT.creatures[CHROMATIC].name).toBe('Chromatic Drakonid');
    expect(CONTENT.creatures[CONSTRUCT]).toMatchObject({ name: 'Bone Construct', display: 12073 });
    expect(summonOf(23361)).toBe(CONSTRUCT);
    expect(CONTENT.spells[BARRIER].effects[0]).toMatchObject({ kind: 'aura', aura: 'immuneSchool', misc: 127 });
    for (const id of [22677, 22678, 22665, 22666]) expect(CONTENT.spells[id]).toBeDefined();
  });

  it('Nefarian is away at the pull, Nefarius is immune and makes no white blow', () => {
    const { f, boss, nefarius } = balcony();
    f.advance(1);
    expect(boss.away).toBe(true);
    expect(has(nefarius, BARRIER)).toBe(true);
    expect(nefarius.autoMelee).toBe(false);
    f.advance(30_000);
    expect(boss.away).toBe(true);
    expect(f.log.some((r) => r.by === boss.id && (r.kind === 'cast' || r.kind === 'hit'))).toBe(false);
    expect(drakonids(f).length).toBeGreaterThan(0);
  });

  it('every spawner brings a drakonid of its colour each 5 s, and a chromatic one at 1 s then each minute', () => {
    const { f } = balcony('week-1');
    f.advance(1_100);
    expect(drakonids(f).map((u) => u.creature!.id)).toEqual([CHROMATIC, CHROMATIC]);
    f.advance(5_100);
    expect(drakonids(f)).toHaveLength(4);
    const colours = drakonids(f).slice(2).map((u) => u.creature!.id);
    expect(COLOURS).toContain(colours[0]);
    expect(COLOURS).toContain(colours[1]);
    expect(colours[0]).not.toBe(colours[1]);
    f.advance(10_100);
    expect(drakonids(f)).toHaveLength(6);
    expect(drakonids(f).slice(4).map((u) => u.creature!.id)).toEqual(colours);
    f.advance(60_500);
    expect(drakonids(f).filter((u) => u.creature!.id === CHROMATIC)).toHaveLength(2);
    f.advance(61_100);
    expect(drakonids(f).filter((u) => u.creature!.id === CHROMATIC)).toHaveLength(4);
    expect(drakonids(f).every((u) => u.level === 60)).toBe(true);
  });

  it("the two colours are the week's: the same for a key, two different ones, and not always the same pair", () => {
    const pairs = new Set<string>();
    const pair = (k: string): string[] => {
      const { f } = balcony(k);
      f.advance(5_100);
      return drakonids(f).slice(2).map((u) => u.creature!.id);
    };
    for (const key of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8']) {
      const a = pair(key);
      expect(pair(key)).toEqual(a);
      expect(a[0]).not.toBe(a[1]);
      pairs.add(a.join());
    }
    expect(pairs.size).toBeGreaterThan(1);
  });

  it('Nefarius casts Shadow Bolt from 3 s, Fear from 8 s, Shadow Bolt Volley from 13 s and Silence from 23 s (each waits for the cast under way), each again in its own delay', () => {
    const { f } = balcony();
    f.advance(120_000);
    const first = (spell: number): number => castTimes(f, 'nefarius', spell)[0];
    expect(first(22677)).toBeGreaterThanOrEqual(3_000);
    expect(first(22677)).toBeLessThan(3_300);
    expect(first(22678)).toBeGreaterThanOrEqual(8_000);
    expect(first(22678)).toBeLessThan(12_000);
    expect(first(22665)).toBeGreaterThanOrEqual(13_000);
    expect(first(22665)).toBeLessThan(18_000);
    expect(first(22666)).toBeGreaterThanOrEqual(23_000);
    expect(first(22666)).toBeLessThan(28_000);
    const gaps = (spell: number): number[] => castTimes(f, 'nefarius', spell).map((t, i, a) => (i ? t - a[i - 1] : 0)).slice(1);
    for (const g of gaps(22678)) expect(g).toBeGreaterThanOrEqual(10_000);
    for (const g of gaps(22665)) expect(g).toBeGreaterThanOrEqual(19_000);
    expect(castTimes(f, 'nefarius', 22677).length).toBeGreaterThan(15);
  });

  it('42 drakonids down end phase 1: the spawners stop, Nefarius leaves 7.5 s after, Nefarian attacks 28.2 s after the last one', () => {
    const { f, boss, nefarius } = balcony();
    const T = killDrakonids(f, 42);
    const standing = drakonids(f).length;
    f.advance(T + 4_900);
    expect(boss.away).toBe(true);
    expect(nefarius.alive).toBe(true);
    f.advance(T + 7_400);
    expect(nefarius.alive).toBe(true);
    f.advance(T + 7_600);
    expect(nefarius.alive).toBe(false);
    // (No drakonid came after the 42nd: the ones standing then are all that is left.)
    expect(drakonids(f, false).length).toBe(standing + 42);
    f.advance(T + 28_000);
    expect(boss.away).toBe(true);
    f.advance(T + 28_400);
    expect(boss.away).toBe(false);
    expect(f.over).toBe(null);
    // His casts start over from his attack (Shadow Flame at 12 s), not from the pull.
    f.advance(T + 28_155 + 11_500);
    expect(castTimes(f, boss.id, 22539)).toEqual([]);
    f.advance(T + 28_155 + 12_800);
    const flame = castTimes(f, boss.id, 22539)[0];
    expect(flame).toBeGreaterThanOrEqual(T + 28_155 + 12_000);
    expect(flame).toBeLessThan(T + 28_155 + 12_800);
    // The class calls: the first 35 s after the attack.
    expect(f.party.some((u) => has(u, BERSERK) || has(u, SIPHON))).toBe(false);
  });

  it('phase 3: under 20 % of his life Raise Drakonids brings a Bone Construct for each drakonid fallen, once', () => {
    const { f, boss } = balcony();
    const T = killDrakonids(f, 42);
    f.advance(T + 30_000);
    expect(boss.away).toBe(false);
    const fallen = dead(f);
    expect(fallen).toBeGreaterThanOrEqual(42);
    const constructs = (): Unit[] => f.foes.filter((u) => u.creature?.id === CONSTRUCT);
    // Down to 80 %: nothing; then under 20 %.
    f.scriptBlow(f.party[0], boss, boss.stats.hpMax * 0.2, 'physical', 1);
    f.scriptBlow(f.party[0], boss, boss.stats.hpMax * 0.55, 'physical', 1);
    expect(constructs()).toHaveLength(0);
    f.scriptBlow(f.party[0], boss, boss.stats.hpMax * 0.1, 'physical', 1);
    expect(constructs()).toHaveLength(fallen);
    expect(constructs().every((u) => u.level === 60 && u.alive)).toBe(true);
    // (Once: another blow raises nothing more.)
    f.scriptBlow(f.party[0], boss, boss.stats.hpMax * 0.05, 'physical', 1);
    expect(constructs()).toHaveLength(fallen);
  });

  it('with no drakonid fallen, phase 3 raises nothing (the fight with no balcony)', () => {
    const { f, boss } = fight(warriors(2));
    f.scriptBlow(f.party[0], boss, boss.stats.hpMax * 0.85, 'physical', 1);
    expect(f.foes.filter((u) => u.creature?.id === CONSTRUCT)).toHaveLength(0);
  });
});
