import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import type { BossDef } from '../../src/content/types.ts';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { startFight } from '../../src/sim/run.ts';
import { focusFoe, pickTarget } from '../../src/sim/combat/index.ts';
import { reactMs } from '../../src/sim/combat/lock.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';

/*
 * Majordomo Executus (boss_majordomo_executus.cpp, molten_core.cpp SpawnMajordomo; src/sim/combat/boss-scripts/majordomo.ts): he comes with four Flamewaker
 * Elites and four Flamewaker Healers, never dies (SetDeathPrevention), buffs the adds as they fall (Encouragement on every one left, Immunity on the Healers
 * once four are down, Champion on the last one) and surrenders when the eighth falls: that is the win, and the loot is his table, the Cache of the Firelord.
 */

const MC = 'raid:409';
const MAJORDOMO = 'npc:12018';
const ELITE = 'npc:11664';
const HEALER = 'npc:11663';
const ENCOURAGEMENT = 21086;
const IMMUNITY = 21087;
const CHAMPION = 21090;

const member = (name: string, role: Role): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

/** A raid of Molten Core on Majordomo's node, his fight built (the script's onPull run). */
function majordomoFight(seed = 1): { g: Game; f: Fight; boss: Unit; adds: Unit[]; node: BossDef } {
  const g = new Game({ seed, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 39; i++) p.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps'));
  p.guild.lootRule = 'dkp';
  g.settings.invitePolicy = 'none';
  openDoors(g);
  expect(g.dispatch({ type: 'startRaid', raidId: MC, weekId: 'w1' })).toBe(true);
  const node = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === MAJORDOMO)!;
  startFight(g, node);
  const f = g.run!.fight!.combat;
  const adds = f.foes.filter((u) => u.creature && [ELITE, HEALER].includes(u.creature.id));
  return { g, f, boss: f.encounter!.bosses[0], adds, node: node.def as BossDef };
}

const has = (u: Unit, spell: number) => u.auras.some((a) => a.id === spell);
const mage = (f: Fight) => f.party.find((u) => u.cls === 'Mage')!;

describe('Majordomo Executus', () => {
  it('is an encounter of his own, with four Flamewaker Elites and four Flamewaker Healers and the Cache of the Firelord for his loot', () => {
    const b = CONTENT.raids.find((r) => r.id === MC)!.bosses.find((x) => x.id === MAJORDOMO)!;
    expect(b.adds).toEqual([{ id: ELITE, loot: 'creature:11664', n: 4 }, { id: HEALER, loot: 'creature:11663', n: 4 }]);
    expect(b.loot).toBe('gobject:16719');
    expect(CONTENT.lootTables['gobject:16719']).toBeDefined();
    // The spells the script lays are in the world, with the aura each does.
    expect(CONTENT.spells[ENCOURAGEMENT].effects[0]).toMatchObject({ kind: 'aura', aura: 'damageDonePct', min: 8 });
    expect(CONTENT.spells[CHAMPION].effects.map((e) => e.kind)).toEqual(['aura', 'heal']);
    expect(CONTENT.spells[IMMUNITY].effects[0]).toMatchObject({ kind: 'aura', aura: 'immuneMechanic' });
  });

  it('pulls with the eight adds on the field', () => {
    const { adds, f, boss } = majordomoFight();
    expect(adds).toHaveLength(8);
    expect(adds.filter((u) => u.creature!.id === ELITE)).toHaveLength(4);
    expect(adds.filter((u) => u.creature!.id === HEALER)).toHaveLength(4);
    expect(f.encounter!.id).toBe('majordomo');
    expect(boss.creature!.id).toBe(MAJORDOMO);
  });

  it('cannot die while the adds live: a blow that would kill him leaves him at 1 life', () => {
    const { f, boss } = majordomoFight();
    boss.hp = 3;
    const fb = Object.values(CONTENT.spells).filter((s) => s.name === 'Fireball').sort((a, b) => b.rank - a.rank)[0];
    for (let i = 0; i < 30; i++) f.trigger(mage(f), fb, boss);
    expect(boss.alive).toBe(true);
    expect(boss.hp).toBe(1);
    expect(f.over).toBeNull();
  });

  it('encourages the adds left each time one falls, makes the Healers immune to polymorph at the fourth, and champions the last one', () => {
    const { f, adds } = majordomoFight();
    const by = mage(f);
    const order = [...adds.filter((u) => u.creature!.id === ELITE), ...adds.filter((u) => u.creature!.id === HEALER)];
    // The first to fall: the others (seven) are encouraged once; no Healer is immune yet.
    f.setLife(order[0], 0, by);
    for (const a of order.slice(1)) expect(a.auras.find((x) => x.id === ENCOURAGEMENT)?.stacks, a.id).toBe(1);
    expect(order.some((a) => has(a, IMMUNITY))).toBe(false);
    f.setLife(order[1], 0, by);
    f.setLife(order[2], 0, by);
    for (const a of order.slice(3)) expect(a.auras.find((x) => x.id === ENCOURAGEMENT)?.stacks, a.id).toBe(3);
    expect(order.some((a) => has(a, IMMUNITY))).toBe(false);
    // The fourth: the Healers left turn immune (the Elites do not get it), and every add left is encouraged again.
    f.setLife(order[3], 0, by);
    const left = order.slice(4);
    for (const a of left) expect(a.auras.find((x) => x.id === ENCOURAGEMENT)?.stacks, a.id).toBe(4);
    for (const a of left) expect(has(a, IMMUNITY), a.id).toBe(true);
    // The seventh: the one left is hurt, healed to full and hasted, and still encouraged.
    f.setLife(order[4], 0, by);
    f.setLife(order[5], 0, by);
    const last = order[7];
    last.hp = 10;
    f.setLife(order[6], 0, by);
    expect(last.alive).toBe(true);
    expect(has(last, CHAMPION)).toBe(true);
    expect(last.hp).toBe(last.stats.hpMax);
    expect(last.auras.find((x) => x.id === ENCOURAGEMENT)?.stacks).toBe(7);
    // No buff reaches an add that fell.
    expect(has(order[0], CHAMPION)).toBe(false);
  });

  it('the raid focuses the adds, the Healers first, and him only when none is left (he cannot die: he is not a target of the win)', () => {
    const { f, boss, adds } = majordomoFight();
    const by = mage(f);
    expect(boss).toBe(f.foes[0]);
    expect(focusFoe(f)?.creature?.id).toBe(HEALER);
    for (const a of adds.filter((u) => u.creature!.id === HEALER)) f.setLife(a, 0, by);
    expect(focusFoe(f)?.creature?.id).toBe(ELITE);
    for (const a of adds.filter((u) => u.creature!.id === ELITE).slice(0, 3)) f.setLife(a, 0, by);
    expect(focusFoe(f)?.creature?.id).toBe(ELITE);
  });

  it('lays Damage Shield and Magic Reflection on his Flamewakers, not on the raid', () => {
    for (const id of [21075, 20619]) {
      const sp = CONTENT.spells[id];
      expect(sp.scriptTargets).toEqual(expect.arrayContaining([ELITE]));
      for (const e of sp.effects) if (e.kind === 'aura') expect(e.target).toBe('party');
    }
    const { adds } = majordomoFight();
    expect(CONTENT.spells[20619].effects[0]).toMatchObject({ aura: 'reflect', min: 50, misc: 127 });
    expect(adds.length).toBe(8);
  });

  it('a caster holds its spell on a reflecting add once it has noticed it, and casts at another foe', () => {
    const { f, boss, adds } = majordomoFight();
    const m = mage(f);
    const fb = Object.values(CONTENT.spells).filter((s) => s.name === 'Fireball' && s.rank > 0).sort((a, b) => b.rank - a.rank)[0];
    m.rotation = [{ line: 'Fireball', spell: fb, cond: 'always' }];
    const a = focusFoe(f)!;
    expect(adds).toContain(a);
    f.layAuras(boss, CONTENT.spells[20619], a);
    const r = m.rotation[0];
    // Not yet noticed: it would still cast at it.
    expect(pickTarget(m, r, f)).toBe(a);
    f.run(f.now + 1500);
    expect(f.now).toBeGreaterThan(reactMs(m));
    const t = pickTarget(m, r, f);
    expect(t).not.toBe(a);
  });

  it('is won when the eighth add falls: he surrenders, the fight is a win, and nothing was cast on the way', () => {
    const { f, boss, adds } = majordomoFight();
    const by = mage(f);
    for (const a of adds.slice(0, 7)) f.setLife(a, 0, by);
    expect(f.over).toBeNull();
    expect(boss.alive).toBe(true);
    f.setLife(adds[7], 0, by);
    expect(f.over).toBe('win');
    expect(boss.alive).toBe(false);
  });

  it('a run through his node ends with his chest: the Cache of the Firelord is rolled and he is down for the week', () => {
    const { g, f, adds, boss } = majordomoFight(3);
    const by = mage(f);
    for (const a of adds) f.setLife(a, 0, by);
    expect(f.over).toBe('win');
    // The run takes the win at its next step: his node is cleared, with his table.
    for (let t = 0; t < 60_000 && !g.run!.raid!.down.length; t += 100) g.advance(100);
    expect(g.run!.raid!.down.length).toBeGreaterThan(0);
    const node = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === MAJORDOMO)!;
    expect(node.cleared).toBe(true);
    expect((node.def as BossDef).loot).toBe('gobject:16719');
    expect(boss.alive).toBe(false);
  });
});
