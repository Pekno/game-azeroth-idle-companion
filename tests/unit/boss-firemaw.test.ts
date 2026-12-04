import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import type { BossDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { startFight } from '../../src/sim/run.ts';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { BOSS_SCRIPTS } from '../../src/sim/combat/boss-scripts/index.ts';
import { buffetStacks } from '../../src/sim/combat/boss-scripts/firemaw.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';

/* Firemaw's tank swap (issue #76): the holder hands him over at `swapAt` Flame Buffet stacks, the waiting tank is out of the areas and off the threat. */

const BWL = 'raid:469';
const FIREMAW = 'npc:11983';
const R = CONFIG.raid.firemaw;

const member = (name: string, role: Role): GuildMember => ({
  name, cls: (role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage') as GuildMember['cls'], race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

function pull(): { f: Fight; boss: Unit; pool: Unit[] } {
  const g = new Game({ seed: 1, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 39; i++) p.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 6 ? 'tank' : i < 16 ? 'heal' : 'dps'));
  p.guild.lootRule = 'dkp';
  g.settings.invitePolicy = 'none';
  for (const [, door] of Object.entries(CONFIG.reputation.attune)) {
    p.reputations[door.faction] = Math.max(p.reputations[door.faction] ?? 0, CONFIG.reputation.ranks.find((x) => x.id === door.rank)!.min);
  }
  for (const id of Object.keys(CONFIG.reputation.attune)) if (!p.attuned.includes(id)) p.attuned.push(id);
  openDoors(g);
  expect(g.dispatch({ type: 'startRaid', raidId: BWL, weekId: 'w1' })).toBe(true);
  const node = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === FIREMAW)!;
  expect(node).toBeTruthy();
  startFight(g, node);
  const f = g.run!.fight!.combat;
  f.logOn = true;
  f.logMax = 1e9;
  for (const u of [...f.party, ...f.foes]) u.base.hpMax = u.stats.hpMax = u.hp = 1e9;
  const boss = f.foes.find((u) => u.creature?.id === FIREMAW)!;
  const st = f.encounter!.state as { pool: string[] };
  return { f, boss, pool: st.pool.map((id) => f.units.get(id)!) };
}

const holders = (_f: Fight, boss: Unit, pool: Unit[]): Unit[] => pool.filter((u) => u.holds === boss.id && !u.rests);

describe('Firemaw: the tanks swap against Flame Buffet', () => {
  it('registered, with its encounter', () => {
    expect(BOSS_SCRIPTS.firemaw.onTimer).toBeTypeOf('function');
    expect(CONFIG.raid.encounters.find((e) => e.script === 'firemaw')!.bosses).toEqual([FIREMAW]);
  });

  it('(a) after the pull the spares rest, one tank holds him and he is on it', () => {
    const { f, boss, pool } = pull();
    expect(pool.length).toBe(R.tanks);
    const h = holders(f, boss, pool);
    expect(h.length).toBe(1);
    expect(pool.filter((u) => u.rests).length).toBe(R.tanks - 1);
    expect(boss.target).toBe(h[0].id);
  });

  it('(b)-(e) over four minutes: stacks stay at the threshold, swaps happen, the waiting never draw him nor a stack', () => {
    const { f, boss, pool } = pull();
    const st = f.encounter!.state as { swaps: Array<[number, string, string, number, number]> };
    const stacksAt = new Map<string, number>();
    const restedAt = new Set<string>();
    for (let s = 1; s <= 240; s++) {
      f.advance(s * 1000);
      for (const u of pool) {
        const n = buffetStacks(f, u);
        if (u.holds === boss.id && !u.rests) expect(n).toBeLessThanOrEqual(R.swapAt);
        // (e) no new stack while it rests (judged from the second sample of a rest: the swap may land between two samples)
        if (u.rests && restedAt.has(u.id)) expect(n).toBeLessThanOrEqual(stacksAt.get(u.id) ?? n);
        if (u.rests) restedAt.add(u.id); else restedAt.delete(u.id);
        stacksAt.set(u.id, n);
      }
      if (!boss.alive || f.over) break;
      const tgt = f.units.get(boss.target ?? '');
      if (tgt) expect(tgt.rests).toBeFalsy(); // (d)
    }
    expect(st.swaps.length).toBeGreaterThanOrEqual(2);
    for (const [, , , from, to] of st.swaps) expect(to).toBeLessThan(from); // (c) the spare carries fewer stacks than the holder it replaces
    expect(holders(f, boss, pool).length).toBe(1);
  });

  it('(f) the numbers let the stacks drop', () => {
    expect((R.tanks - 1) * R.swapAt * 5_000) // FlameBuffetRepeat, 5 s (tools/import-cmangos/bosses/blackwing-lair.json)
      .toBeGreaterThanOrEqual(CONTENT.spells[23341].durationMs);
  });

  it('(g) with one tank only nothing swaps and the fight runs', () => {
    const { f, boss, pool } = pull();
    const st = f.encounter!.state as { swaps: unknown[] };
    for (const u of pool.slice(1)) u.idle = true;
    f.advance(60_000);
    expect(st.swaps.length).toBe(0);
    expect(f.now).toBeGreaterThanOrEqual(60_000);
    expect(boss.alive).toBe(true);
    expect(holders(f, boss, pool).length).toBe(1);
    expect(buffetStacks(f, holders(f, boss, pool)[0])).toBeGreaterThan(0);
  });
});
