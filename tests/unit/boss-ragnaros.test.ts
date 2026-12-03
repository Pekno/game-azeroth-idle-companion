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

/* Ragnaros (boss_ragnaros.cpp; src/sim/combat/boss-scripts/ragnaros.ts). */

const CORE = 'raid:409';
const RAGNAROS = 'npc:11502';

const member = (name: string, role: Role): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

/** A raid of Molten Core on Ragnaros's node, the fight built, the raid's hands still and its life out of reach. */
function ragnarosFight(seed = 1): { f: Fight; boss: Unit; players: Unit[] } {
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
  expect(g.dispatch({ type: 'startRaid', raidId: CORE, weekId: 'w1' })).toBe(true);
  const node = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === RAGNAROS)!;
  startFight(g, node);
  const f = g.run!.fight!.combat;
  const players: Unit[] = [];
  for (const u of f.party) {
    inert(u);
    if (u.kind === 'pet' || u.kind === 'totem') continue;
    u.base.hpMax = u.stats.hpMax = u.hp = 1e9;
    players.push(u);
  }
  return { f, boss: f.foes.find((u) => u.creature?.id === RAGNAROS)!, players };
}

describe('scaleThreat', () => {
  it('clears one unit\'s threat at -100 and leaves the others', () => {
    const { f, boss, players } = ragnarosFight();
    const [a, b] = players;
    boss.threat.set(a.id, 500);
    boss.threat.set(b.id, 300);
    f.scaleThreat(boss, a, -100);
    expect(boss.threat.get(a.id)).toBe(0);
    expect(boss.threat.get(b.id)).toBe(300);
  });

  it('halves it at -50, and does nothing for a unit with no threat', () => {
    const { f, boss, players } = ragnarosFight();
    const [a, b] = players;
    boss.threat.set(a.id, 500);
    boss.threat.delete(b.id);
    f.scaleThreat(boss, a, -50);
    expect(boss.threat.get(a.id)).toBe(250);
    f.scaleThreat(boss, b, -50);
    expect(boss.threat.has(b.id)).toBe(false);
  });
});
