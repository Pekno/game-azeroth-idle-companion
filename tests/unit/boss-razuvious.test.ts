import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import type { BossDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { startFight } from '../../src/sim/run.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';
import { inert } from './helpers/area.ts';

/*
 * Instructor Razuvious (boss_razuvious.cpp; src/sim/combat/boss-scripts/razuvious.ts): the raid's priests take turns Mind Controlling a Deathknight
 * Understudy, which taunts him (29060) and puts up Shield Wall (29061) and holds him with its threat while the raid's tanks stand off; a minute a control.
 */

const NAXX = 'raid:533';
const RAZUVIOUS = 'npc:16061';
const UNDERSTUDY = 'npc:16803';
const TAUNT = 29060;
const SHIELD_WALL = 29061;

const member = (name: string, role: Role): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

/** A raid of Naxxramas on Razuvious's node, the fight built (the script's onPull run), everyone's hands still. */
function razuviousFight(seed = 1): { f: Fight; boss: Unit } {
  const g = new Game({ seed, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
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
  const node = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === RAZUVIOUS)!;
  startFight(g, node);
  const f = g.run!.fight!.combat;
  for (const u of f.party) inert(u);
  const boss = f.encounter!.bosses[0];
  // (His casts and the foes' blows are held: the test is about who controls what.)
  for (const u of f.foes) f.hold(u, 1e9);
  return { f, boss };
}

const pets = (f: Fight): Unit[] => f.party.filter((u) => u.id.startsWith('understudy'));
const foeStudies = (f: Fight): Unit[] => f.foes.filter((u) => u.alive && u.creature?.id === UNDERSTUDY);
const has = (u: Unit, spell: number) => u.auras.some((a) => a.id === spell);

describe('Instructor Razuvious', () => {
  it('is an encounter of his own, with four Understudies beside him, and the spells the script plays are in the world', () => {
    const { f, boss } = razuviousFight();
    expect(f.encounter!.id).toBe('razuvious');
    expect(boss.creature!.id).toBe(RAZUVIOUS);
    expect(CONTENT.spells[TAUNT]).toBeDefined();
    expect(CONTENT.spells[SHIELD_WALL]).toBeDefined();
    // One of the four is already controlled at the pull (the raid's priests take it before the pull): three stand as foes.
    expect(pets(f)).toHaveLength(1);
    expect(foeStudies(f)).toHaveLength(3);
  });

  it("has a priest control an Understudy at the pull: a tank on the raid's side that taunts him and puts up Shield Wall", () => {
    const { f, boss } = razuviousFight();
    const pet = pets(f)[0];
    expect(pet.side).toBe('party');
    expect(pet.role).toBe('tank');
    expect(pet.creature!.id).toBe(UNDERSTUDY);
    const owner = f.units.get(pet.owner!)!;
    expect(owner.cls).toBe('Prêtre');
    expect(has(boss, TAUNT)).toBe(true);
    expect(has(pet, SHIELD_WALL)).toBe(true);
    expect(boss.target).toBe(pet.id);
    // The raid's tanks stand off him.
    expect(f.party.some((u) => u.role === 'tank' && u.kind !== 'pet' && u.holds === boss.id)).toBe(false);
  });

  it('keeps him on the Understudy while the raid deals its damage', () => {
    const { f, boss } = razuviousFight();
    for (const u of f.party) if (u.kind !== 'pet') u.autoMelee = false;
    f.advance(f.now + 20_000);
    expect(boss.target).toBe(pets(f)[0].id);
    expect(f.over).toBeNull();
  });

  it('releases it after a minute, back among the foes at its life, and the next priest controls another', () => {
    const { f } = razuviousFight();
    const first = pets(f)[0];
    first.hp = 50_000;
    f.advance(f.now + 61_000);
    expect(first.alive).toBe(false);
    expect(pets(f)).toHaveLength(2);
    const second = pets(f)[1];
    expect(second.alive).toBe(true);
    expect(second.owner).not.toBe(first.owner);
    // The first one stands again as a foe with the life it had; the raid never has more than one controlled.
    expect(foeStudies(f).some((u) => Math.abs(u.hp - 50_000) < 1_000)).toBe(true);
    expect(pets(f).filter((u) => u.alive)).toHaveLength(1);
  });

  it('replaces the Understudy at once when its priest falls', () => {
    const { f } = razuviousFight();
    const first = pets(f)[0];
    f.setLife(f.units.get(first.owner!)!, 0, null);
    f.advance(f.now + 1_000);
    expect(first.alive).toBe(false);
    expect(pets(f).filter((u) => u.alive)).toHaveLength(1);
    expect(pets(f).find((u) => u.alive)!.owner).not.toBe(first.owner);
  });

  it('is won when he falls: the Understudies left are no part of the fight', () => {
    const { f, boss } = razuviousFight();
    expect(foeStudies(f).length).toBeGreaterThan(0);
    f.setLife(boss, 0, null);
    expect(f.over).toBe('win');
    expect(foeStudies(f)).toHaveLength(0);
  });
});
