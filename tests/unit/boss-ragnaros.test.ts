import { describe, expect, it } from 'vitest';
import { CONTENT, cloneContent, openDoors } from './helpers/content.ts';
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
function ragnarosFight(seed = 1, content = CONTENT): { f: Fight; boss: Unit; players: Unit[] } {
  const g = new Game({ seed, content, save: { ...defaultSave(CONTENT), level: 60 }, combatLog: true });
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

const SON = 'npc:12143';
/** The world with a Son of Flame, a copy of a creature of Molten Core with its id and name replaced (the real one comes with the re-import). */
function withSon(): typeof CONTENT {
  const c = cloneContent();
  const model = c.creatures['npc:12118'] ?? Object.values(c.creatures).find((x) => x.id !== RAGNAROS)!;
  c.creatures[SON] = { ...model, id: SON, name: 'Son of Flame', level: [model.level[0], model.level[0]] } as typeof model;
  return c;
}
const run = (f: Fight, to: number) => { while (f.now < to && !f.over) f.advance(Math.min(to, f.now + 500)); };
const sons = (f: Fight) => f.foes.filter((u) => u.creature?.id === SON);

describe('Ragnaros', () => {
  it('is a scripted encounter', () => {
    const { f } = ragnarosFight(1, withSon());
    expect(f.encounter!.id).toBe('ragnaros');
    expect(CONFIG.raid.encounters.some((e) => e.script === 'ragnaros')).toBe(true);
  });

  it('Might drops the threat of the unit with the most mana, the hero included', () => {
    for (const hero of [false, true]) {
      const { f, boss, players } = ragnarosFight(1, withSon());
      if (hero) f.party[0].power = 'mana';
      const casters = players.filter((u) => u.power === 'mana');
      expect(casters.length).toBeGreaterThan(1);
      for (const u of casters) { u.mana = 100; boss.threat.set(u.id, 400); }
      const heroCaster = casters.find((u) => u.id === f.party[0].id);
      if (hero) expect(heroCaster).toBeDefined();
      const top = hero ? heroCaster! : casters[casters.length - 1];
      top.mana = 5_000;
      run(f, 11_100);
      expect(boss.threat.get(top.id) ?? 0).toBe(0);
      for (const u of casters.filter((x) => x !== top)) expect(boss.threat.get(u.id)).toBeGreaterThanOrEqual(400);
    }
  });

  it('submerges at 180 s with eight Sons, immune, and no Might under the lava', () => {
    const { f, boss, players } = ragnarosFight(1, withSon());
    run(f, 180_100);
    expect(boss.away).toBe(true);
    expect(sons(f).length).toBe(8);
    f.log.length = 0;
    f.scriptBlow(players[0], boss, 1, 'physical', 0);
    expect(f.log.some((r) => r.kind === 'immune' && r.to === boss.id)).toBe(true);
    const a = players.find((u) => u.power === 'mana')!;
    a.mana = 1e6;
    boss.threat.set(a.id, 400);
    run(f, 260_000);
    expect(boss.threat.get(a.id)).toBe(400);
  });

  it('is back at 270 s with the Sons alive', () => {
    const { f, boss } = ragnarosFight(1, withSon());
    run(f, 269_000);
    expect(boss.away).toBe(true);
    run(f, 270_500);
    expect(boss.away).toBe(false);
    expect(sons(f).filter((u) => u.alive).length).toBe(8);
  });

  it('is back 1 s after the last Son falls, not before', () => {
    const { f, boss } = ragnarosFight(1, withSon());
    run(f, 200_000);
    const all = sons(f);
    all.forEach((u, i) => { if (i < all.length - 1) f.setLife(u, 0, null); });
    run(f, 210_000);
    expect(boss.away).toBe(true);
    f.setLife(all[all.length - 1], 0, null);
    const t = f.now;
    run(f, t + 500);
    expect(boss.away).toBe(true);
    run(f, t + 1_100);
    expect(boss.away).toBe(false);
  });

  it('submerges again 180 s after he emerges, with eight more Sons', () => {
    const { f, boss } = ragnarosFight(1, withSon());
    run(f, 270_500);
    expect(boss.away).toBe(false);
    run(f, 449_000);
    expect(boss.away).toBe(false);
    run(f, 450_800);
    expect(boss.away).toBe(true);
    expect(sons(f).length).toBe(16);
  });

  it('never submerges in a world with no Son of Flame', () => {
    const { f, boss } = ragnarosFight(1);
    run(f, 400_000);
    expect(boss.away).toBeFalsy();
  });
});
