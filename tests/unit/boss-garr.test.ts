import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import type { BossDef } from '../../src/content/types.ts';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { startFight } from '../../src/sim/run.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';

/*
 * Garr (boss_garr.cpp; src/sim/combat/boss-scripts/garr.ts): he comes with eight Firesworn; each one's death casts Eruption on the raid around it
 * (unless it killed itself) and stacks Enrage on Garr; he casts Antimagic Pulse (a dispel of magic on the raid) and the Firesworn wear Thrash and Immolate.
 */

const MC = 'raid:409';
const GARR = 'npc:12057';
const FIRESWORN = 'npc:12099';
const ERUPTION = 19497;
const ENRAGE = 19516;
const PULSE = 19492;
const THRASH = 8876;
const IMMOLATE = 15733;

const member = (name: string, role: Role): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

/** A raid of Molten Core on Garr's node, his fight built (the script's onPull run). */
function garrFight(seed = 1): { g: Game; f: Fight; boss: Unit; adds: Unit[]; node: BossDef } {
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
  const node = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === GARR)!;
  startFight(g, node);
  const f = g.run!.fight!.combat;
  const adds = f.foes.filter((u) => u.creature && u.creature.id === FIRESWORN);
  return { g, f, boss: f.encounter!.bosses[0], adds, node: node.def as BossDef };
}

const has = (u: Unit, spell: number) => u.auras.some((a) => a.id === spell);
const mage = (f: Fight) => f.party.find((u) => u.cls === 'Mage')!;

describe('Garr', () => {
  it('pulls with his eight Firesworn, and the spells his script plays are in the world', () => {
    const { adds, f, boss } = garrFight();
    expect(adds).toHaveLength(8);
    expect(f.encounter!.id).toBe('garr');
    expect(boss.creature!.id).toBe(GARR);
    expect(CONTENT.spells[ERUPTION].effects[0]).toMatchObject({ kind: 'damage', school: 'fire', min: 1850, max: 2150 });
    expect(CONTENT.spells[ENRAGE].effects[0]).toMatchObject({ kind: 'aura', aura: 'haste', min: 9, stacks: 10 });
    expect(CONTENT.spells[PULSE].effects[0]).toMatchObject({ kind: 'dispel', type: 'magic' });
  });

  it('the Firesworn wear Thrash and Immolate from the pull', () => {
    const { adds } = garrFight();
    for (const a of adds) { expect(has(a, THRASH)).toBe(true); expect(has(a, IMMOLATE)).toBe(true); }
  });

  it('a Firesworn’s death burns the raid with Eruption and stacks Enrage on Garr', () => {
    const { f, boss, adds } = garrFight();
    const by = mage(f);
    const before = f.party.map((u) => u.hp);
    f.setLife(adds[0], 0, by);
    expect(boss.auras.find((a) => a.id === ENRAGE)?.stacks).toBe(1);
    expect(f.party.some((u, i) => u.hp < before[i])).toBe(true);
    f.setLife(adds[1], 0, by);
    f.setLife(adds[2], 0, by);
    expect(boss.auras.find((a) => a.id === ENRAGE)?.stacks).toBe(3);
    expect(adds.slice(3).some((a) => has(a, ENRAGE))).toBe(false);
  });

  it('a Firesworn that killed itself casts no Eruption, but still enrages Garr', () => {
    const { f, boss, adds } = garrFight();
    const before = f.party.map((u) => u.hp);
    f.setLife(adds[0], 0, adds[0]);
    expect(f.party.every((u, i) => u.hp === before[i])).toBe(true);
    expect(boss.auras.find((a) => a.id === ENRAGE)?.stacks).toBe(1);
  });

  it('Antimagic Pulse takes one magic buff off each member of the raid around him', () => {
    const { f, boss } = garrFight();
    const m = mage(f);
    f.layAuras(m, CONTENT.spells[10157], m);
    const magic = (u: Unit) => u.auras.filter((a) => a.spell.dispel === 'magic').length;
    const before = f.party.map(magic);
    expect(before[f.party.indexOf(m)]).toBeGreaterThan(0);
    f.trigger(boss, CONTENT.spells[PULSE], null);
    f.party.forEach((u, i) => { if (before[i] > 0) expect(magic(u), u.id).toBeLessThan(before[i]); });
  });
});
