import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import type { BossDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { BOSS_SCRIPTS } from '../../src/sim/combat/boss-scripts/index.ts';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { startFight } from '../../src/sim/run.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';
import { inert } from './helpers/area.ts';

/*
 * Thaddius (boss_thaddius.cpp; src/sim/combat/boss-scripts/thaddius.ts): Stalagg and Feugen, who fake death and stand up again unless both fall within 10 s, the Teslas'
 * overload 14 s later, then Thaddius's Polarity Shift (a charge for each player, the damage buff of the same charge, the blows of the other, the wrong side by Maitrise).
 */

const NAXX = 'raid:533';
const THADDIUS = 'npc:15928';
const STALAGG = 'npc:15929';
const FEUGEN = 'npc:15930';
const POSITIVE_BUFF = 29659;
const NEGATIVE_BUFF = 29660;

const member = (name: string, role: Role): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

interface TState {
  phase: 1 | 2;
  down: Record<string, boolean>;
  charge: Record<string, 1 | -1>;
  side: Record<string, 1 | -1>;
  wrongUntil: Record<string, number>;
  released: boolean;
}
const state = (f: Fight) => f.encounter!.state as unknown as TState;

/** A raid of Naxxramas on Thaddius's node, the fight built (the script's onPull run), the raid's hands still and its life out of reach. */
function thaddiusFight(mastery?: number, seed = 1): { f: Fight; boss: Unit; stalagg: Unit; feugen: Unit; players: Unit[] } {
  const g = new Game({ seed, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 }, combatLog: true });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 39; i++) p.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps'));
  p.guild.lootRule = 'dkp';
  g.settings.invitePolicy = 'none';
  for (const [raidId, door] of Object.entries(CONFIG.reputation.attune)) {
    p.reputations[door.faction] = Math.max(p.reputations[door.faction] ?? 0, CONFIG.reputation.ranks.find((x) => x.id === door.rank)!.min);
    if (!p.attuned.includes(raidId)) p.attuned.push(raidId);
  }
  openDoors(g);
  expect(g.dispatch({ type: 'startRaid', raidId: NAXX, weekId: 'w1' })).toBe(true);
  const node = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === THADDIUS)!;
  startFight(g, node);
  const f = g.run!.fight!.combat;
  for (const u of f.party) {
    inert(u);
    if (u.kind !== 'pet') {
      u.stats.hpMax = u.hp = 1e9;
      if (mastery !== undefined) u.mastery = mastery;
    }
  }
  const boss = f.encounter!.bosses[0];
  // The adds keep their casts (they are the point of some tests) but their blows are for nobody.
  const stalagg = f.foes.find((u) => u.creature?.id === STALAGG)!;
  const feugen = f.foes.find((u) => u.creature?.id === FEUGEN)!;
  f.meleeOff(stalagg);
  f.meleeOff(feugen);
  return { f, boss, stalagg, feugen, players: f.party.filter((u) => u.alive && u.kind !== 'pet' && u.kind !== 'totem') };
}

const has = (u: Unit, spell: number) => u.auras.some((a) => a.id === spell);
const blow = (f: Fight, by: Unit, to: Unit): void => f.scriptBlow(by, to, 1e9, 'physical', 0);

/** Both adds fall, the Teslas overload and Thaddius is up (the party's hands still). */
function wake(f: Fight, players: Unit[], stalagg: Unit, feugen: Unit): void {
  blow(f, players[0], stalagg);
  blow(f, players[0], feugen);
  f.advance(f.now + 14_100);
}

describe('Thaddius', () => {
  it('is an encounter of his own, kept away, with Stalagg and Feugen beside him and their spells in the world', () => {
    const { f, boss, stalagg, feugen } = thaddiusFight();
    expect(f.encounter!.id).toBe('thaddius');
    expect(boss.creature!.id).toBe(THADDIUS);
    expect(boss.away).toBe(true);
    expect(stalagg.alive && feugen.alive).toBe(true);
    for (const id of [28134, 28135, 28125, 28062, 28085, 29659, 29660]) expect(CONTENT.spells[id], `spell ${id}`).toBeDefined();
    expect(CONTENT.spells[29659].effects[0]).toMatchObject({ kind: 'aura', aura: 'damageDonePct', min: 10 });
  });

  it('cannot kill an add with a blow: it is left at 1 life, fakes death (out of the fight) and stands up at full life 10 s later if the other stands', () => {
    const { f, stalagg, feugen, players } = thaddiusFight();
    blow(f, players[0], stalagg);
    expect(stalagg.alive).toBe(true);
    expect(stalagg.hp).toBe(1);
    expect(stalagg.away).toBe(true);
    expect(state(f).down[stalagg.id]).toBe(true);
    f.advance(f.now + 9_000);
    expect(stalagg.hp).toBe(1);
    f.advance(f.now + 1_500);
    expect(stalagg.away).toBe(false);
    expect(stalagg.hp).toBeGreaterThan(stalagg.stats.hpMax * 0.99);
    expect(state(f).down[stalagg.id]).toBe(false);
    expect(feugen.alive).toBe(true);
  });

  it('has both adds fall for good when the second fakes death within 10 s of the first, and Thaddius joins 14 s later', () => {
    const { f, boss, stalagg, feugen, players } = thaddiusFight();
    blow(f, players[0], stalagg);
    f.advance(f.now + 6_000);
    blow(f, players[0], feugen);
    expect(stalagg.alive).toBe(false);
    expect(feugen.alive).toBe(false);
    expect(f.over).toBeFalsy();
    f.advance(f.now + 13_000);
    expect(boss.away).toBe(true);
    f.advance(f.now + 1_500);
    expect(boss.away).toBe(false);
    expect(state(f).phase).toBe(2);
  });

  it('does not wake Thaddius when the second add comes too late: the first one has stood up again', () => {
    const { f, boss, stalagg, feugen, players } = thaddiusFight();
    blow(f, players[0], stalagg);
    f.advance(f.now + 10_500);
    blow(f, players[0], feugen);
    expect(stalagg.alive && feugen.alive).toBe(true);
    expect(stalagg.hp).toBeGreaterThan(stalagg.stats.hpMax * 0.99);
    f.advance(f.now + 20_000);
    expect(boss.away).toBe(true);
  });

  it('casts the adds spells on their lists: War Stomp on both, Power Surge on Stalagg, Static Field on Feugen', () => {
    const { f, stalagg, feugen } = thaddiusFight();
    f.advance(f.now + 31_000);
    const cast = (by: Unit, spell: number) => f.log.filter((r) => r.kind === 'cast' && r.by === by.id && r.spell === spell).length;
    expect(cast(stalagg, 28125)).toBeGreaterThanOrEqual(2);
    expect(cast(feugen, 28125)).toBeGreaterThanOrEqual(2);
    expect(cast(stalagg, 28134)).toBeGreaterThanOrEqual(1);
    expect(cast(feugen, 28135)).toBeGreaterThanOrEqual(1);
    expect(cast(stalagg, 28135)).toBe(0);
    expect(cast(feugen, 28134)).toBe(0);
  });

  it('holds the adds for a moment at each Magnetic Pull: the tanks are taken across', () => {
    const { f, stalagg, feugen } = thaddiusFight();
    f.advance(f.now + 20_100);
    expect(stalagg.stunnedUntil).toBeGreaterThan(f.now);
    expect(feugen.stunnedUntil).toBeGreaterThan(f.now);
  });

  it('has the party hit the add with the most life first, so the two fall together', () => {
    const { f, stalagg, feugen } = thaddiusFight();
    const rank = BOSS_SCRIPTS.thaddius.focusRank!;
    stalagg.hp *= 0.5;
    expect(rank(f, feugen)).toBeLessThan(rank(f, stalagg));
    feugen.hp *= 0.2;
    expect(rank(f, stalagg)).toBeLessThan(rank(f, feugen));
  });

  it('plays Polarity Shift at 15 s: a charge for each player, the first two opposed, and nobody off their platform at Maitrise 100', () => {
    const { f, stalagg, feugen, players } = thaddiusFight(100);
    wake(f, players, stalagg, feugen);
    expect(Object.keys(state(f).charge)).toHaveLength(0);
    f.advance(f.now + 15_100);
    const s = state(f);
    expect(Object.keys(s.charge)).toHaveLength(players.length);
    expect(s.charge[players[0].id]).toBe(-s.charge[players[1].id]);
    expect(Object.keys(s.wrongUntil)).toHaveLength(0);
    for (const u of players) expect(s.side[u.id]).toBe(s.charge[u.id]);
  });

  it('leaves a share of the players who had to cross on the wrong platform at Maitrise 0, and none of them are at 100', () => {
    const wrong = (m: number): number => {
      const { f, stalagg, feugen, players } = thaddiusFight(m);
      wake(f, players, stalagg, feugen);
      f.advance(f.now + 15_100);
      return Object.keys(state(f).wrongUntil).length;
    };
    expect(wrong(100)).toBe(0);
    expect(wrong(0)).toBeGreaterThan(0);
    // About a quarter of the half who changed platform: a few of the forty, never most.
    expect(wrong(0)).toBeLessThan(20);
  });

  it('buffs each player with +10 % damage for each neighbour of the same charge, and hurts the neighbours of the other', () => {
    const { f, boss, stalagg, feugen, players } = thaddiusFight(100);
    wake(f, players, stalagg, feugen);
    f.advance(f.now + 15_100);
    const s = state(f);
    const mine = players[0];
    const same = players.filter((u) => u !== mine && s.charge[u.id] === s.charge[mine.id] && s.side[u.id] === s.side[mine.id]).length;
    const buff = s.charge[mine.id] === 1 ? POSITIVE_BUFF : NEGATIVE_BUFF;
    expect(same).toBeGreaterThan(0);
    expect(has(mine, buff)).toBe(true);
    expect(mine.auras.find((a) => a.id === buff)!.amount).toBe(10 * same);
    // Make one of them stand among the other charge: it takes a blow of 2000 from each of them at the tick, which no life of a player stands.
    const wrongOne = players[2];
    s.side[wrongOne.id] = (-s.side[wrongOne.id]) as 1 | -1;
    s.wrongUntil[wrongOne.id] = f.now + 60_000;
    const others = players.filter((u) => u !== wrongOne && s.side[u.id] === s.side[wrongOne.id] && s.charge[u.id] !== s.charge[wrongOne.id]).length;
    expect(others).toBeGreaterThan(0);
    wrongOne.hp = wrongOne.stats.hpMax;
    const before = wrongOne.meter.taken;
    f.advance(f.now + 5_100);
    expect(boss.alive).toBe(true);
    expect(wrongOne.meter.taken - before).toBeGreaterThanOrEqual(2000);
    expect(wrongOne.alive).toBe(false);
  });
});
