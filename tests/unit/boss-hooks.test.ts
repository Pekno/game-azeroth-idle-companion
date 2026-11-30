import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import type { BossDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { foeOf } from '../../src/sim/combat/rotation.ts';
import { atRange } from '../../src/sim/combat/range.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { startFight } from '../../src/sim/run.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';
import { inert } from './helpers/area.ts';

/* The engine's generic hooks for a script: `reachable` (whom a party unit can act on) and `Fight.meleeOn` (undoes `meleeOff`). Built on Sapphiron's raid. */

const member = (name: string, role: Role, cls = role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage'): GuildMember => ({
  name, cls, race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

function raidFight(): { f: Fight; boss: Unit; players: Unit[] } {
  const g = new Game({ seed: 1, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 }, combatLog: true });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 39; i++) p.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps', i >= 14 && i < 24 ? 'Voleur' : undefined));
  p.guild.lootRule = 'dkp';
  g.settings.invitePolicy = 'none';
  for (const [raidId, door] of Object.entries(CONFIG.reputation.attune)) {
    p.reputations[door.faction] = Math.max(p.reputations[door.faction] ?? 0, CONFIG.reputation.ranks.find((x) => x.id === door.rank)!.min);
    if (!p.attuned.includes(raidId)) p.attuned.push(raidId);
  }
  openDoors(g);
  expect(g.dispatch({ type: 'startRaid', raidId: 'raid:533', weekId: 'w1' })).toBe(true);
  const node = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === 'npc:15989')!;
  startFight(g, node);
  const f = g.run!.fight!.combat;
  const players: Unit[] = [];
  for (const u of f.party) {
    inert(u);
    if (u.kind === 'pet' || u.kind === 'totem') continue;
    u.base.hpMax = u.stats.hpMax = u.hp = 1e9;
    players.push(u);
  }
  return { f, boss: f.encounter!.bosses[0], players };
}

const blows = (f: Fight, boss: Unit) => f.log.filter((r) => r.by === boss.id && r.spell === 0).length;

describe('the reachable hook', () => {
  it('changes nothing when the script has none', () => {
    const { f, boss, players } = raidFight();
    expect(f.encounter!.script.reachable).toBeUndefined();
    for (const u of players) expect(foeOf(u, f)).not.toBeNull();
    expect(players.some((u) => foeOf(u, f) === boss)).toBe(true);
  });

  it('keeps the melee and the tanks off a foe, and leaves the ranged on it', () => {
    const { f, boss, players } = raidFight();
    const e = f.encounter!;
    e.script = { ...e.script, reachable: (_f, u, foe) => foe !== boss || atRange(f, u) };
    const ranged = players.filter((u) => atRange(f, u) && u.role !== 'heal');
    const near = players.filter((u) => !atRange(f, u));
    expect(ranged.length).toBeGreaterThan(0);
    expect(near.some((u) => u.holds !== undefined)).toBe(true);
    for (const u of ranged) expect(foeOf(u, f)).toBe(boss);
    for (const u of near) expect(foeOf(u, f)).toBeNull();
  });

  it('sends a unit to another foe it can reach', () => {
    const { f, boss, players } = raidFight();
    const e = f.encounter!;
    const other = { ...boss } as Unit;
    f.foes.push(other);
    e.script = { ...e.script, reachable: (_f, _u, foe) => foe !== boss };
    for (const u of players) expect(foeOf(u, f)).toBe(other);
    f.foes.pop();
  });
});

describe('meleeOn', () => {
  it('gives a creature its white blows back', () => {
    const { f, boss } = raidFight();
    f.meleeOff(boss);
    f.advance(5_000);
    expect(blows(f, boss)).toBe(0);
    f.meleeOn(boss);
    f.advance(8_000);
    expect(blows(f, boss)).toBeGreaterThan(0);
  });

  it('never swings from two chains when it is off then on in the same tick', () => {
    const base = raidFight();
    base.f.advance(20_000);
    const single = blows(base.f, base.boss);
    const { f, boss } = raidFight();
    f.meleeOff(boss);
    f.meleeOn(boss);
    f.advance(20_000);
    expect(single).toBeGreaterThan(0);
    expect(blows(f, boss)).toBeLessThanOrEqual(single + 2);
  });

  it('keeps the main hand going when only it had ended and the off hand swing is still queued', () => {
    const { f, boss } = raidFight();
    boss.stats.offHand = boss.base.offHand = { ...boss.stats.mainHand! };
    const inner = f as unknown as { sched(at: number, kind: string, u: Unit): void; heap: { a: { kind: string; unit: Unit }[] } };
    // The off hand's swing is queued late (after the main hand's): the main hand's chain ends first.
    inner.sched(f.now + 6_000, 'offSwing', boss);
    f.meleeOff(boss);
    f.advance(5_000);
    f.meleeOn(boss);
    const queued = (kind: string) => inner.heap.a.filter((e) => e.unit === boss && e.kind === kind).length;
    expect(queued('swing')).toBe(1);
    expect(queued('offSwing')).toBe(1);
  });

  it('does nothing for a creature whose melee is on', () => {
    const { f, boss } = raidFight();
    expect(boss.autoMelee).toBe(true);
    f.meleeOn(boss);
    expect(boss.autoMelee).toBe(true);
  });
});
