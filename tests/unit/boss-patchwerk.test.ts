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
 * Patchwerk (boss_patchwerk.cpp; src/sim/combat/boss-scripts/patchwerk.ts): Hateful Strike goes to the most life among the top four on his threat in
 * melee; the raid's off-tanks keep their threat in that top four, above every damage dealer's, so the strike falls on them.
 */

const NAXX = 'raid:533';
const PATCHWERK = 'npc:16028';

const member = (name: string, role: Role): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

/** A raid of Naxxramas on Patchwerk's node, the fight built, everyone's hands still. */
function patchwerkFight(seed = 1): { f: Fight; boss: Unit } {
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
  const node = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === PATCHWERK)!;
  startFight(g, node);
  const f = g.run!.fight!.combat;
  for (const u of f.party) inert(u);
  return { f, boss: f.encounter!.bosses[0] };
}

const tanksOf = (f: Fight): Unit[] => f.party.filter((u) => u.role === 'tank' && u.kind !== 'pet');

describe('Patchwerk', () => {
  it('is an encounter of his own', () => {
    const { f, boss } = patchwerkFight();
    expect(f.encounter!.id).toBe('patchwerk');
    expect(boss.creature!.id).toBe(PATCHWERK);
  });

  it("lifts the off-tanks' threat over every damage dealer's, never over the main tank's by the switch", () => {
    const { f, boss } = patchwerkFight();
    const tanks = tanksOf(f);
    expect(tanks.length).toBeGreaterThanOrEqual(4);
    const [main, ...off] = tanks;
    boss.target = main.id;
    boss.threat.set(main.id, 10_000);
    for (const u of f.party) if (!tanks.includes(u)) boss.threat.set(u.id, 8_000);
    for (const u of off) boss.threat.set(u.id, 500);
    f.advance(f.now + 1_000);
    for (const u of off) {
      expect(boss.threat.get(u.id)!).toBeGreaterThan(8_000);
      expect(boss.threat.get(u.id)!).toBeLessThanOrEqual(10_000 * 1.05 + 1);
    }
    expect(boss.target).toBe(main.id);
  });

  it('puts the main tank and the off-tanks in his top four on threat', () => {
    const { f, boss } = patchwerkFight();
    const tanks = tanksOf(f);
    const [main, ...off] = tanks;
    boss.target = main.id;
    boss.threat.set(main.id, 10_000);
    for (const u of f.party) if (!tanks.includes(u)) boss.threat.set(u.id, 9_000);
    f.advance(f.now + 1_000);
    const top = f.party.filter((u) => u.alive).sort((a, b) => (boss.threat.get(b.id) ?? 0) - (boss.threat.get(a.id) ?? 0)).slice(0, 4);
    expect(top).toContain(main);
    for (const u of off.slice(0, 3)) expect(top).toContain(u);
  });
});
