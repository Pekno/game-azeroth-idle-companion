import { describe, expect, it } from 'vitest';
import { CONTENT, dj, openDoors } from './helpers/content.ts';
import { easyDungeon } from './helpers/fight.ts';
import { dollOf } from './helpers/gear.ts';
import { assertContent, dungeonById, validateContent } from '../../src/content/index.ts';
import type { BossDef, PackDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { createRun, startFight } from '../../src/sim/run.ts';
import { statOf } from '../../src/sim/stats.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';

/*
 * A boss with adds (BossDef.adds, issue #231): the boss and every add on the field at once, the adds counting for XP, loot and kills like a pack's,
 * the fight won when all of them are down; a raid encounter keeps its bosses at the head of the list with each boss's adds after them.
 */

const MIN = 60_000;

/** A level-18 paladin in an easy Deadmines run; its first boss gets `n` adds of the first pack's first kind (none: the boss alone). */
function fightWith(n: number) {
  const content = assertContent(easyDungeon(CONTENT, 'dungeon:36'));
  const save = { ...defaultSave(content), level: 18, zone: 'zone:40', cls: 'Paladin' as const, role: 'dps' as const, equipment: dollOf(content, 'Paladin', 18, 'green', 'dps') };
  const g = new Game({ content, seed: 5, save });
  const mates = [meMate(g, 'dps'), ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => newMember(g, g.rng.queue, role, true))];
  for (const m of mates) {
    m.traits = [];
    m.level = 18;
  }
  g.run = createRun(g, dungeonById(content, dj('dungeon:36').id), 778, mates, false);
  g.run.incidents = [];
  g.mode = 'dungeon';
  const r = g.run;
  const node = r.map.route.find((x) => x.t === 'boss')!;
  const mob = (r.map.route.find((x) => x.t === 'pack')!.def as PackDef).mobs[0];
  if (n) node.def = { ...(node.def as BossDef), adds: [{ id: mob.id, loot: mob.loot, n }] };
  return { g, r, node, mob };
}

function play(g: Game, node: ReturnType<typeof fightWith>['node']): void {
  const r = g.run!;
  for (let t = 0; t < 10 * MIN && !node.cleared && !r.gaveUp; t += CONFIG.tickMs) {
    g.step();
    if (g.loot) g.dispatch({ type: 'lootAll' });
    for (const roll of g.rolls) if (!roll.choices.Toi) g.dispatch({ type: 'roll', rollId: roll.id, choice: 'pass' });
  }
}

describe('a boss fight with adds', () => {
  it('puts the boss and all its adds on the field at once, the boss first', () => {
    const { g, r, node, mob } = fightWith(2);
    startFight(g, node);
    const f = r.fight!;
    expect(f.foeIds).toHaveLength(3);
    expect(f.pulled).toBe(3);
    expect(f.combat.foes.map((u) => u.creature?.id)).toEqual([(node.def as BossDef).id, mob.id, mob.id]);
  });

  it('is won when the boss and every add are down; each add counts as a kill and pays XP, the boss’s own kill still counts', () => {
    const alone = fightWith(0);
    startFight(alone.g, alone.node);
    play(alone.g, alone.node);
    const withAdds = fightWith(2);
    startFight(withAdds.g, withAdds.node);
    play(withAdds.g, withAdds.node);
    expect(alone.node.cleared).toBe(true);
    expect(withAdds.node.cleared).toBe(true);
    expect(statOf(alone.g, 'kills')).toBe(1);
    expect(statOf(withAdds.g, 'kills')).toBe(3);
    expect(withAdds.r.xp).toBeGreaterThan(alone.r.xp);
    expect(withAdds.g.player.bossKills['dungeon:36']?.[0]).toBe(alone.g.player.bossKills['dungeon:36']?.[0]);
  });
});

describe('a raid encounter with adds', () => {
  const member = (name: string, role: Role): GuildMember => ({
    name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
    gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
  });

  it('keeps the three bugs at the head of the foes and the adds after them, ids in order', () => {
    const g = new Game({ seed: 1, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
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
    expect(g.dispatch({ type: 'startRaid', raidId: 'raid:531', weekId: 'w1' })).toBe(true);
    const route = g.run!.map.route;
    const mob = (route.find((n) => n.t === 'pack')!.def as PackDef).mobs[0];
    const yauj = route.find((n) => n.t === 'boss' && (n.def as BossDef).id === 'npc:15543')!;
    const kri = route.find((n) => n.t === 'boss' && (n.def as BossDef).id === 'npc:15511')!;
    yauj.def = { ...(yauj.def as BossDef), adds: [{ id: mob.id, loot: mob.loot, n: 2 }] };
    kri.def = { ...(kri.def as BossDef), adds: [{ id: mob.id, loot: mob.loot, n: 1 }] };
    startFight(g, yauj);
    const f = g.run!.fight!;
    expect(f.foeIds).toEqual(f.foeIds.map((_, i) => `foe${i}`));
    const ids = f.combat.foes.map((u) => u.creature?.id);
    expect(ids.slice(0, 3).sort()).toEqual(['npc:15511', 'npc:15543', 'npc:15544']);
    expect(ids.slice(3)).toEqual([mob.id, mob.id, mob.id]);
    expect(f.encounter!.byUnit.size).toBe(3);
  });
});

describe('a boss’s adds in the content', () => {
  it('are validated like a pack’s monsters', () => {
    const world = structuredClone(CONTENT) as unknown as { dungeons: Array<{ bosses: BossDef[] }> };
    world.dungeons[0].bosses[0].adds = [{ id: 'npc:nowhere', loot: 'nulle-part', n: 0 }];
    const errors = validateContent(world as never).join('\n');
    expect(errors).toMatch(/dungeons\[0\]\.bosses\[0\]\.adds\[0\]\.id: unknown creature "npc:nowhere"/);
    expect(errors).toMatch(/dungeons\[0\]\.bosses\[0\]\.adds\[0\]\.loot: unknown loot table "nulle-part"/);
    expect(errors).toMatch(/dungeons\[0\]\.bosses\[0\]\.adds\[0\]\.n: expected a whole count of 1 or more/);
  });
});
