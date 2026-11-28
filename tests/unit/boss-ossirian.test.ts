import { afterEach, describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import type { BossDef, School, SpellDef } from '../../src/content/types.ts';
import { recompute } from '../../src/sim/combat/auras.ts';
import { resistFraction } from '../../src/sim/combat/table.ts';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { startFight } from '../../src/sim/run.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';

/*
 * Ossirian the Unscarred (boss_ossirian.cpp; src/sim/combat/boss-scripts/ossirian.ts): Strength of Ossirian from the pull, a crystal used at 10 s
 * and as each weakness ends (45 s), which takes Strength off and lays one of the five weaknesses (resistance -100 %, damage taken +100 % of its
 * school); and the resistance percent aura itself (MOD_BASE_RESISTANCE_PCT) that the weaknesses lean on.
 */

const AQ20 = 'raid:509';
const OSSIRIAN = 'npc:15339';
const SUPREME = 25176;
const WEAKNESS: Record<number, School> = { 25177: 'fire', 25178: 'frost', 25180: 'nature', 25181: 'arcane', 25183: 'shadow' };
const SCHOOLS_HIT: School[] = ['fire', 'frost', 'nature', 'arcane', 'shadow'];

afterEach(() => { (CONFIG.raid.utility as { on: boolean }).on = true; });

const member = (name: string, role: Role): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

/** A raid of Ruins of Ahn'Qiraj on Ossirian's node, its fight built (onPull run), the boss alone (its authored adds left out: the tests measure his auras). */
function ossirianFight(seed = 1): { g: Game; f: Fight; boss: Unit } {
  const g = new Game({ seed, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 19; i++) p.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 2 ? 'tank' : i < 6 ? 'heal' : 'dps'));
  p.guild.lootRule = 'dkp';
  g.settings.invitePolicy = 'none';
  expect(g.dispatch({ type: 'startRaid', raidId: AQ20, weekId: 'w1' })).toBe(true);
  const node = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === OSSIRIAN)!;
  node.def = { ...(node.def as BossDef), adds: undefined };
  startFight(g, node);
  const f = g.run!.fight!.combat;
  return { g, f, boss: f.encounter!.bosses[0] };
}

/** Plays the fight to `toMs`, keeping the boss alive and its hands still (the test measures the aura, not the raid's fight). */
function playTo(f: Fight, boss: Unit, toMs: number): void {
  for (let t = f.now + 500; t <= toMs; t += 500) {
    f.setLife(boss, boss.stats.hpMax, null);
    f.hold(boss, t + 1000);
    f.advance(t);
  }
}

const weaknessOn = (boss: Unit) => boss.auras.find((a) => a.id in WEAKNESS);
const hasSupreme = (boss: Unit) => boss.auras.some((a) => a.id === SUPREME);

/** Fireball's damage part as a spell of `school`. */
function boltOf(school: School): SpellDef {
  const fb = Object.values(CONTENT.spells).filter((s) => s.name === 'Fireball').sort((a, b) => b.rank - a.rank)[0];
  return { ...fb, school, effects: fb.effects.filter((e) => e.kind === 'damage').map((e) => (e.kind === 'damage' ? { ...e, school } : e)) };
}

/** The mean of the plain (non-critical) hits of a bolt of `school` on the boss over `n` casts of a mage of the raid. */
function meanHit(f: Fight, boss: Unit, school: School, n: number): number {
  const mage = f.party.find((u) => u.cls === 'Mage')!;
  const spell = boltOf(school);
  f.logOn = true;
  f.logMax = 1e7;
  f.log.length = 0;
  for (let i = 0; i < n; i++) {
    f.setLife(boss, boss.stats.hpMax, null);
    f.trigger(mage, spell, boss);
  }
  const hits = f.log.filter((r) => r.kind === 'hit' && r.spell === spell.id && r.to === boss.id && r.by === mage.id);
  expect(hits.length).toBeGreaterThan(n / 2);
  return hits.reduce((s, r) => s + (r.amount ?? 0), 0) / hits.length;
}

describe('Ossirian the Unscarred', () => {
  it('has Strength of Ossirian on from the pull, and no timed cast of it', () => {
    const { boss } = ossirianFight();
    expect(hasSupreme(boss)).toBe(true);
    expect(weaknessOn(boss)).toBeUndefined();
    expect(CONTENT.creatures[OSSIRIAN].casts?.some((c) => c.spell === SUPREME)).toBe(false);
  });

  it('takes Supreme off and lays one weakness at 10 s, the next as it ends at 55 s, and again at 100 s', () => {
    const { f, boss } = ossirianFight();
    playTo(f, boss, 9500);
    expect(hasSupreme(boss)).toBe(true);
    expect(weaknessOn(boss)).toBeUndefined();
    playTo(f, boss, 10_500);
    expect(hasSupreme(boss)).toBe(false);
    const first = weaknessOn(boss)!;
    expect(first).toBeTruthy();
    // Both of its effects (the resistance and the damage taken) are on, 45 s long.
    expect(boss.auras.filter((a) => a.id === first.id).map((a) => a.kind).sort()).toEqual(['damageTakenPct', 'resistPct']);
    expect(first.until).toBe(10_000 + 45_000);
    // It stays through the 45 s, and never a second school beside it.
    playTo(f, boss, 54_500);
    expect(weaknessOn(boss)!.id).toBe(first.id);
    expect(new Set(boss.auras.filter((a) => a.id in WEAKNESS).map((a) => a.id)).size).toBe(1);
    // As it ends the raid uses the next crystal: another weakness, 45 s from 55 s, and Supreme stays off through the gap.
    playTo(f, boss, 55_500);
    const second = weaknessOn(boss)!;
    expect(second).toBeTruthy();
    expect(second.until).toBe(55_000 + 45_000);
    expect(hasSupreme(boss)).toBe(false);
    playTo(f, boss, 100_500);
    expect(weaknessOn(boss)!.until).toBe(145_000);
    expect(hasSupreme(boss)).toBe(false);
  });

  it('draws the weakness on the fight\'s proc stream, every school over some seeds', () => {
    const seen = new Set<School>();
    for (let seed = 1; seed <= 24 && seen.size < 5; seed++) {
      const { f, boss } = ossirianFight(seed);
      playTo(f, boss, 10_500);
      seen.add(WEAKNESS[weaknessOn(boss)!.id]);
    }
    expect([...seen].sort()).toEqual([...SCHOOLS_HIT].sort());
  });

  it('a spell of the weakened school does about eight times what it did, and the other schools are unchanged', () => {
    // (Without the raid's curses: Curse of the Elements and of Shadow raise the damage the other schools do, 10 % each: tests/unit/raid-roles.test.ts.)
    (CONFIG.raid.utility as { on: boolean }).on = false;
    const { f, boss } = ossirianFight();
    // (And without the talents' procs: a fire mage's Improved Scorch lays Fire Vulnerability, +15 % fire damage taken.)
    for (const u of f.party) u.procs = undefined;
    // Before the crystal: every school at the resistance cap (1000 is far past 5 × the level's 75 %), no damage taken bonus.
    const mage = f.party.find((u) => u.cls === 'Mage')!;
    for (const sc of SCHOOLS_HIT) expect(resistFraction(mage, boss, sc)).toBeCloseTo(CONFIG.combat.resist.cap / 100, 6);
    const N = 600;
    const before = Object.fromEntries(SCHOOLS_HIT.map((sc) => [sc, meanHit(f, boss, sc, N)])) as Record<School, number>;
    playTo(f, boss, 10_500);
    const weak = WEAKNESS[weaknessOn(boss)!.id];
    expect(boss.stats.resist[weak]).toBe(0);
    // (No resistance left, but a creature three levels over its attacker resists 6 % all the same: CMaNGOS's level bonus.)
    expect(resistFraction(mage, boss, weak)).toBeCloseTo(0.06, 6);
    for (const sc of SCHOOLS_HIT) if (sc !== weak) expect(boss.stats.resist[sc]).toBe(1000);
    const after = Object.fromEntries(SCHOOLS_HIT.map((sc) => [sc, meanHit(f, boss, sc, N)])) as Record<School, number>;
    const ratio = after[weak] / before[weak];
    // Resistance from the 75 % cap to the level bonus's 6 % (x3.76), damage taken +100 % (x2): about x7.5.
    // (Was x8 with the old curve, which had no level bonus.) (The two samples differ in the bolt's own roll and the spell power's, not in the crits: only plain hits count.)
    expect(ratio).toBeGreaterThan(7);
    expect(ratio).toBeLessThan(9);
    for (const sc of SCHOOLS_HIT) if (sc !== weak) expect(after[sc] / before[sc]).toBeGreaterThan(0.9), expect(after[sc] / before[sc]).toBeLessThan(1.1);
  });
});

describe('the resistance percent aura (MOD_BASE_RESISTANCE_PCT on a magic school)', () => {
  it('scales the holder\'s own resistance of the masked schools, for any unit, and leaves the others', () => {
    const { f } = ossirianFight();
    const hero = f.party.find((u) => u.cls === 'Mage')!;
    hero.base.resist.fire = 80;
    hero.base.resist.frost = 60;
    recompute(hero);
    // (What the unit's own auras and talents add flat to a school stays whatever the percent.)
    const flat = (hero.stats.resist.fire ?? 0) - 80;
    const frost = hero.stats.resist.frost;
    const spell = Object.values(CONTENT.spells).find((s) => s.id === 25177)!;
    const aura = {
      id: spell.id, kind: 'resistPct' as const, key: 'k', by: 'x', target: hero.id, until: Infinity, amount: -100, school: 'fire' as School, stacks: 1, misc: 4, spell, effect: 0,
    };
    hero.auras.push(aura);
    recompute(hero);
    expect(hero.stats.resist.fire).toBe(flat);
    expect(hero.stats.resist.frost).toBe(frost);
    // -50 % halves it; a flat buff's points stay (the percent is of the unit's own).
    aura.amount = -50;
    hero.auras.push({ ...aura, kind: 'resist' as const, key: 'k2', amount: 30, misc: 4 });
    recompute(hero);
    expect(hero.stats.resist.fire).toBe(40 + 30 + flat);
    // Never under 0 whatever the percent (a -150 % is a -100 %).
    aura.amount = -150;
    recompute(hero);
    expect(hero.stats.resist.fire).toBe(30 + flat);
  });

  it('no unit of the world holds one but Ossirian\'s five weaknesses (so no other fight changes)', () => {
    const holders: number[] = [];
    for (const s of Object.values(CONTENT.spells)) if (s.effects.some((e) => e.kind === 'aura' && e.aura === 'resistPct')) holders.push(s.id);
    expect(holders.sort()).toEqual(Object.keys(WEAKNESS).map(Number).sort());
  });
});
