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
 * Grand Widow Faerlina (boss_faerlina.cpp; src/sim/combat/boss-scripts/faerlina.ts): when she enrages, a priest of the raid sacrifices a Naxxramas Worshipper
 * (Widow's Embrace: the Worshipper falls, her Enrage drops, Enrage is barred for the cooldown 28797's 30 s): one Worshipper an Enrage, the priests in turn.
 */

const NAXX = 'raid:533';
const FAERLINA = 'npc:15953';
const WORSHIPPER = 'npc:16506';
const EMBRACE = 28732;
const ENRAGE = 28798;

const member = (name: string, role: Role): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

/** A raid of Naxxramas on Faerlina's node, the fight built (the script's onPull run), everyone's hands still. */
function faerlinaFight(seed = 1): { f: Fight; boss: Unit; worshippers: Unit[] } {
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
  const node = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === FAERLINA)!;
  startFight(g, node);
  const f = g.run!.fight!.combat;
  for (const u of f.party) inert(u);
  const boss = f.encounter!.bosses[0];
  f.hold(boss, 1e9);
  for (const u of f.foes) if (u !== boss) f.hold(u, 1e9);
  return { f, boss, worshippers: f.foes.filter((u) => u.creature?.id === WORSHIPPER) };
}

const has = (u: Unit, spell: number) => u.auras.some((a) => a.id === spell);
const enrage = (f: Fight, boss: Unit) => f.layAuras(boss, CONTENT.spells[ENRAGE], boss);

describe('Grand Widow Faerlina', () => {
  it('is an encounter of her own, with four Worshippers beside her', () => {
    const { f, boss, worshippers } = faerlinaFight();
    expect(f.encounter!.id).toBe('faerlina');
    expect(boss.creature!.id).toBe(FAERLINA);
    expect(worshippers).toHaveLength(4);
    // The spells the script uses are in the world.
    expect(CONTENT.spells[EMBRACE]).toBeDefined();
    expect(CONTENT.spells[ENRAGE]).toBeDefined();
  });

  it("has a priest sacrifice a Worshipper when she enrages: it falls, Enrage drops, Widow's Embrace lands", () => {
    const { f, boss, worshippers } = faerlinaFight();
    f.advance(f.now + 2_000);
    expect(worshippers.every((w) => w.alive)).toBe(true);
    enrage(f, boss);
    expect(has(boss, ENRAGE)).toBe(true);
    f.advance(f.now + 700);
    expect(has(boss, ENRAGE)).toBe(false);
    expect(has(boss, EMBRACE)).toBe(true);
    expect(worshippers.filter((w) => !w.alive)).toHaveLength(1);
    expect(f.over).toBeNull();
  });

  it('takes one Worshipper an Enrage, and the fifth Enrage stays: four Embraces at most', () => {
    const { f, boss, worshippers } = faerlinaFight();
    for (let k = 1; k <= 4; k++) {
      enrage(f, boss);
      f.advance(f.now + 700);
      expect(has(boss, ENRAGE)).toBe(false);
      expect(worshippers.filter((w) => !w.alive)).toHaveLength(k);
    }
    enrage(f, boss);
    f.advance(f.now + 5_000);
    expect(has(boss, ENRAGE)).toBe(true);
  });

  it('bars her own Enrage for 30 s after the Embrace (the cooldown 28797)', () => {
    const { f, boss } = faerlinaFight();
    const spell = CONTENT.spells[ENRAGE];
    const canCast = BOSS_SCRIPTS.faerlina.canCast!;
    expect(canCast(f, boss, spell)).toBe(true);
    enrage(f, boss);
    f.advance(f.now + 700);
    expect(canCast(f, boss, spell)).toBe(false);
    f.advance(f.now + 29_000);
    expect(canCast(f, boss, spell)).toBe(false);
    f.advance(f.now + 1_500);
    expect(canCast(f, boss, spell)).toBe(true);
  });

  it('has no Embrace without a priest: the Enrage stays', () => {
    const { f, boss, worshippers } = faerlinaFight();
    for (const u of f.party) if (u.cls === 'Prêtre') u.cls = 'Mage';
    enrage(f, boss);
    f.advance(f.now + 3_000);
    expect(has(boss, ENRAGE)).toBe(true);
    expect(worshippers.every((w) => w.alive)).toBe(true);
  });
});
