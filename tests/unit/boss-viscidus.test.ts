import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import type { BossDef } from '../../src/content/types.ts';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { startFight } from '../../src/sim/run.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';
import { inert } from './helpers/area.ts';

/*
 * Viscidus (boss_viscidus.cpp; src/sim/combat/boss-scripts/viscidus.ts): his Membrane, the frost hits that slow (100, 150) and freeze (200) him, the melee blows
 * that shatter him (150) into Globs of Viscidus (one per 5 % of his life), the survivors that rejoin 30 s later and the death prevention.
 */

const AQ40 = 'raid:531';
const VISCIDUS = 'npc:15299';
const GLOB = 'npc:15667';
const MEMBRANE = 25994;
const SLOWED = 26034;
const SLOWED_MORE = 26036;
const FREEZE = 25937;

const member = (name: string, role: Role): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

/** A raid of Temple of Ahn'Qiraj on Viscidus's node, the fight built (onPull run), the raid's hands still. */
function viscidusFight(seed = 1): { f: Fight; boss: Unit; mage: Unit } {
  const g = new Game({ seed, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 39; i++) p.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps'));
  p.guild.lootRule = 'dkp';
  g.settings.invitePolicy = 'none';
  openDoors(g);
  expect(g.dispatch({ type: 'startRaid', raidId: AQ40, weekId: 'w1' })).toBe(true);
  const node = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === VISCIDUS)!;
  startFight(g, node);
  const f = g.run!.fight!.combat;
  for (const u of f.party) inert(u);
  const boss = f.encounter!.bosses[0];
  return { f, boss, mage: f.party.find((u) => u.cls === 'Mage')! };
}

const has = (u: Unit, spell: number) => u.auras.some((a) => a.id === spell);
const state = (f: Fight) => f.encounter!.state as unknown as { phase: string; hits: number; globs: Unit[] };

/** A spell's blow of `school` (a spell, not a white blow: its id is Fireball's), final, with no resist roll: the counts are of blows that landed. */
const FIREBALL = Object.values(CONTENT.spells).filter((s) => s.name === 'Fireball').sort((a, b) => b.rank - a.rank)[0].id;
function spellBlows(f: Fight, mage: Unit, boss: Unit, school: 'frost' | 'fire', n: number): void {
  for (let i = 0; i < n; i++) f.scriptBlow(mage, boss, 100, school, FIREBALL);
}

/** `n` frost spells of the mage on the boss. */
const frost = (f: Fight, mage: Unit, boss: Unit, n: number): void => spellBlows(f, mage, boss, 'frost', n);

/** `n` white blows of the mage on the boss (physical, no spell). */
function melee(f: Fight, mage: Unit, boss: Unit, n: number): void {
  for (let i = 0; i < n; i++) f.scriptBlow(mage, boss, 5, 'physical', 0);
}

describe('Viscidus', () => {
  it('is an encounter of his own, with his Membrane from the pull, and the glob and its spells in the world', () => {
    const { f, boss } = viscidusFight();
    expect(f.encounter!.id).toBe('viscidus');
    expect(boss.creature!.id).toBe(VISCIDUS);
    expect(has(boss, MEMBRANE)).toBe(true);
    expect(CONTENT.creatures[GLOB].name).toBe('Glob of Viscidus');
    expect(CONTENT.spells[FREEZE].effects[0]).toMatchObject({ kind: 'aura', aura: 'stun' });
    expect(CONTENT.spells[25865].effects[0]).toMatchObject({ kind: 'summon', creature: GLOB });
  });

  it('cannot die from a blow: it leaves him at 1 life', () => {
    const { f, boss, mage } = viscidusFight();
    boss.hp = 3;
    spellBlows(f, mage, boss, 'fire', 1);
    expect(boss.alive).toBe(true);
    expect(boss.hp).toBe(1);
  });

  it('is slowed by 100 frost hits, slowed more by 150 and frozen by 200; other schools count for nothing', () => {
    const { f, boss, mage } = viscidusFight();
    spellBlows(f, mage, boss, 'fire', 120);
    expect(state(f)).toMatchObject({ phase: 'normal', hits: 0 });
    frost(f, mage, boss, 99);
    expect(has(boss, SLOWED)).toBe(false);
    frost(f, mage, boss, 1);
    expect(has(boss, SLOWED)).toBe(true);
    frost(f, mage, boss, 49);
    expect(has(boss, SLOWED)).toBe(true);
    frost(f, mage, boss, 1);
    expect(has(boss, SLOWED)).toBe(false);
    expect(has(boss, SLOWED_MORE)).toBe(true);
    frost(f, mage, boss, 49);
    expect(has(boss, FREEZE)).toBe(false);
    frost(f, mage, boss, 1);
    expect(has(boss, SLOWED_MORE)).toBe(false);
    expect(has(boss, FREEZE)).toBe(true);
    expect(state(f)).toMatchObject({ phase: 'frozen', hits: 0 });
  });

  it('puts him back to normal when the freeze lapses before the shatter, the count at 0', () => {
    const { f, boss, mage } = viscidusFight();
    frost(f, mage, boss, 200);
    melee(f, mage, boss, 40);
    expect(state(f).hits).toBe(40);
    f.advance(f.now + 15_100);
    expect(state(f)).toMatchObject({ phase: 'normal', hits: 0 });
    expect(has(boss, FREEZE)).toBe(false);
    expect(has(boss, MEMBRANE)).toBe(true);
  });

  it('shatters at 150 melee blows into one glob per 5 % of his life, each 5 % of his life, and goes out of the fight without his Membrane', () => {
    const { f, boss, mage } = viscidusFight();
    frost(f, mage, boss, 200);
    boss.hp = boss.stats.hpMax * 0.52;
    melee(f, mage, boss, 149);
    expect(state(f).phase).toBe('frozen');
    melee(f, mage, boss, 1);
    expect(state(f).phase).toBe('shattered');
    const globs = state(f).globs;
    expect(globs).toHaveLength(10);
    expect(f.foes.filter((u) => u.creature?.id === GLOB)).toHaveLength(10);
    for (const g of globs) expect(g.stats.hpMax).toBe(Math.round(boss.stats.hpMax * 0.05));
    expect(boss.away).toBe(true);
    expect(has(boss, MEMBRANE)).toBe(false);
    expect(has(boss, FREEZE)).toBe(false);
    // Each glob took 5 % of his maximum life off his own (never to the last point).
    expect(boss.hp / boss.stats.hpMax).toBeCloseTo(0.02, 2);
  });

  it('dies of the shatter under 10 % of his life', () => {
    const { f, boss, mage } = viscidusFight();
    frost(f, mage, boss, 200);
    boss.hp = boss.stats.hpMax * 0.09;
    melee(f, mage, boss, 150);
    expect(boss.alive).toBe(false);
    expect(f.over).toBe('win');
  });

  it('dies when every glob is killed', () => {
    const { f, boss, mage } = viscidusFight();
    frost(f, mage, boss, 200);
    boss.hp = boss.stats.hpMax * 0.31;
    melee(f, mage, boss, 150);
    const globs = state(f).globs;
    expect(globs).toHaveLength(6);
    for (const g of globs.slice(0, 5)) f.setLife(g, 0, mage);
    expect(boss.alive).toBe(true);
    f.setLife(globs[5], 0, mage);
    expect(boss.alive).toBe(false);
    expect(f.over).toBe('win');
  });

  it('is back to normal 30 s later with a glob left alive: it heals him 5 %, and the Membrane and a clean count are back', () => {
    const { f, boss, mage } = viscidusFight();
    frost(f, mage, boss, 200);
    boss.hp = boss.stats.hpMax * 0.31;
    melee(f, mage, boss, 150);
    const globs = state(f).globs;
    for (const g of globs.slice(0, 5)) f.setLife(g, 0, mage);
    const before = boss.hp;
    f.advance(f.now + 29_000);
    expect(boss.away).toBe(true);
    expect(globs[5].alive).toBe(true);
    f.advance(f.now + 1_500);
    expect(globs[5].alive).toBe(false);
    expect(boss.alive).toBe(true);
    expect(boss.away).toBe(false);
    expect(Math.abs(boss.hp - (before + boss.stats.hpMax * 0.05))).toBeLessThan(1000);
    expect(has(boss, MEMBRANE)).toBe(true);
    // (The raid's mages are casting frost at him again: a few hits since the rejoin, the count started over.)
    expect(state(f).phase).toBe('normal');
    expect(state(f).hits).toBeLessThan(20);
  });

  it('the raid freezes him on purpose: a dps mage casts the lowest Frostbolt until he is frozen, the others keep their bars', () => {
    const { f, boss, mage } = viscidusFight();
    const prefer = (u: Unit) => f.encounter!.script.preferCast!(f, u);
    const rank1 = Object.values(CONTENT.spells).filter((x) => x.name === 'Frostbolt').sort((a, b) => a.rank - b.rank)[0];
    expect(prefer(mage)?.name).toBe('Frostbolt');
    expect(prefer(mage)!.rank).toBe(rank1.rank);
    for (const u of f.party.filter((x) => x.cls !== 'Mage' && x.cls !== 'Chaman')) expect(prefer(u)).toBeNull();
    frost(f, mage, boss, 100);
    expect(prefer(mage)).not.toBeNull();
    frost(f, mage, boss, 100);
    expect(state(f).phase).toBe('frozen');
    expect(prefer(mage)).toBeNull();
    melee(f, mage, boss, 150);
    expect(state(f).phase).toBe('shattered');
    expect(prefer(mage)).toBeNull();
  });
});
