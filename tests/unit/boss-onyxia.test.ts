import { describe, expect, it } from 'vitest';
import { CONTENT, cloneContent, openDoors } from './helpers/content.ts';
import type { BossDef } from '../../src/content/types.ts';
import { foeOf } from '../../src/sim/combat/rotation.ts';
import { atRange } from '../../src/sim/combat/range.ts';
import { CONFIG } from '../../src/sim/config.ts';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { startFight } from '../../src/sim/run.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';
import { inert } from './helpers/area.ts';

/* Onyxia (boss_onyxia.cpp; src/sim/combat/boss-scripts/onyxia.ts): lift-off at 65 %, landing at 40 %. */

const LAIR = 'raid:249';
const ONYXIA = 'npc:10184';

const member = (name: string, role: Role): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

/** A raid of Onyxia's Lair on her node, the fight built (the script's onPull run), the raid's hands still and its life out of reach. */
function onyxiaFight(mastery?: number, seed = 1, live = false, content: typeof CONTENT = CONTENT): { f: Fight; boss: Unit; players: Unit[] } {
  const g = new Game({ seed, content, save: { ...defaultSave(content), level: 60 }, combatLog: true });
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
  expect(g.dispatch({ type: 'startRaid', raidId: LAIR, weekId: 'w1' })).toBe(true);
  const node = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === ONYXIA)!;
  startFight(g, node);
  const f = g.run!.fight!.combat;
  const players: Unit[] = [];
  for (const u of f.party) {
    if (!live) inert(u);
    if (u.kind === 'pet' || u.kind === 'totem') continue;
    u.base.hpMax = u.stats.hpMax = u.hp = 1e9;
    if (mastery !== undefined) u.mastery = mastery;
    players.push(u);
  }
  const boss = f.encounter!.bosses[0];
  // A live raid keeps its rotations: the boss's life is vast, so no blow of theirs moves a phase.
  if (live) boss.base.hpMax = boss.stats.hpMax = boss.hp = 1e13;
  return { f, boss, players };
}

const ONY = CONFIG.raid.onyxia as { -readonly [K in keyof typeof CONFIG.raid.onyxia]: number };
const FIREBALL = 18392;
const at = (f: Fight, boss: Unit, share: number) => {
  boss.hp = boss.stats.hpMax * share;
  f.scriptBlow(f.party[0], boss, 1, 'physical', 0);
};
const whites = (f: Fight, boss: Unit) => f.log.filter((r) => r.by === boss.id && r.spell === 0 && r.kind === 'hit').length;

describe('Onyxia', () => {
  it('is an encounter of her own, in phase 1 at 66 %', () => {
    const { f, boss, players } = onyxiaFight();
    expect(f.encounter!.id).toBe('onyxia');
    expect(f.encounter!.state.phase).toBe(1);
    at(f, boss, 0.66);
    expect(f.encounter!.state.phase).toBe(1);
    for (const u of players.filter((p) => !atRange(f, p))) expect(foeOf(u, f)).toBe(boss);
  });

  it('lifts off at 65 %: no melee, only the ranged and the healers reach her, Fireballs fall', () => {
    const { f, boss, players } = onyxiaFight();
    at(f, boss, 0.64);
    expect(f.encounter!.state.phase).toBe(2);
    f.log.length = 0;
    const from = f.now;
    while (f.now < from + 10_000 && !f.over) f.advance(Math.min(from + 10_000, f.now + 1_000));
    expect(whites(f, boss)).toBe(0);
    expect(f.log.some((r) => r.spell === FIREBALL)).toBe(true);
    const near = players.filter((u) => !atRange(f, u) && u.alive);
    const far = players.filter((u) => atRange(f, u) && u.alive);
    expect(near.length).toBeGreaterThan(0);
    expect(far.length).toBeGreaterThan(0);
    // The melee cannot reach her: they fight her whelps (in the world since the re-import of #225) or nothing, never her.
    for (const u of near) { const foe = foeOf(u, f); expect(foe === null || foe.creature?.id === WHELP, u.id).toBe(true); }
    for (const u of far) expect(foeOf(u, f)).toBe(boss);
  });

  it('lets the ranged casters act on her in the air', () => {
    const { f, boss, players } = onyxiaFight(undefined, 1, true);
    at(f, boss, 0.64);
    expect(f.encounter!.state.phase).toBe(2);
    const far = players.filter((u) => atRange(f, u) && u.alive && u.kind !== 'pet');
    expect(far.length).toBeGreaterThan(0);
    f.log.length = 0;
    const from = f.now;
    while (f.now < from + 10_000 && !f.over) f.advance(Math.min(from + 10_000, f.now + 1_000));
    const ids = new Set(far.map((u) => u.id));
    expect(f.log.some((r) => ids.has(r.by) && (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'cast') && r.to === boss.id)).toBe(true);
    expect(whites(f, boss)).toBe(0);
  });

  it('lands at 40 %: her melee is back and the melee reach her again', () => {
    const { f, boss, players } = onyxiaFight();
    at(f, boss, 0.64);
    at(f, boss, 0.39);
    expect(f.encounter!.state.phase).toBe(3);
    for (const u of players.filter((p) => !atRange(f, p))) expect(foeOf(u, f)).toBe(boss);
    f.log.length = 0;
    const from = f.now;
    while (f.now < from + 15_000 && !f.over) f.advance(Math.min(from + 15_000, f.now + 1_000));
    expect(whites(f, boss)).toBeGreaterThan(0);
  });

  it('goes straight to phase 3 when one blow crosses both thresholds', () => {
    const { f, boss } = onyxiaFight();
    at(f, boss, 0.3);
    expect(f.encounter!.state.phase).toBe(3);
  });

  const CHAINS = [[18351, 18352, 18353], [18564, 18565, 18566]];
  const breathHits = (f: Fight, to: number, seen: Map<string, Set<number>>) => {
    while (f.now < to && !f.over) {
      f.advance(Math.min(to, f.now + 1_000));
      for (const r of f.log) if (r.kind === 'hit' && CHAINS.flat().includes(r.spell)) (seen.get(r.to) ?? seen.set(r.to, new Set()).get(r.to)!).add(r.spell);
    }
  };

  it('breathes on nobody at Maitrise 100', () => {
    const { f, boss } = onyxiaFight(100);
    at(f, boss, 0.64);
    const seen = new Map<string, Set<number>>();
    breathHits(f, f.now + 120_000, seen);
    expect(seen.size).toBe(0);
  });

  it('breathes a whole chain on a player who fails the roll, and no more after landing', () => {
    const was = CONFIG.raid.onyxia.breathFail;
    ONY.breathFail = 1;
    try {
      const { f, boss, players } = onyxiaFight(0);
      at(f, boss, 0.64);
      const seen = new Map<string, Set<number>>();
      const first = f.now + 300_000;
      while (!seen.size && f.now < first && !f.over) breathHits(f, Math.min(first, f.now + 1_000), seen);
      expect(seen.size).toBeGreaterThan(0);
      // Every living player of the party failed the roll: each has the three blows of one chain.
      for (const u of players) {
        const ids = seen.get(u.id);
        expect(ids && CHAINS.some((c) => c.every((id) => ids.has(id)))).toBe(true);
      }
      at(f, boss, 0.39);
      const after = new Map<string, Set<number>>();
      f.log.length = 0;
      breathHits(f, f.now + 120_000, after);
      expect(after.size).toBe(0);
    } finally {
      ONY.breathFail = was;
    }
  });

  it('is in the raid encounters', () => {
    expect(CONFIG.raid.encounters.some((e) => e.script === 'onyxia' && e.bosses.includes(ONYXIA))).toBe(true);
  });
});

const WHELP = 'npc:11262';
/** The world with a whelp, a copy of a dragonkin of the world with its id and name replaced (the tests below keep it: they ran before the re-import brought the real one). */
function withWhelp(): typeof CONTENT {
  const c = cloneContent();
  const model = Object.values(c.creatures).find((x) => /drak|dragon/i.test(x.name)) ?? Object.values(c.creatures)[0];
  c.creatures[WHELP] = { ...model, id: WHELP, name: 'Onyxian Whelp', level: [model.level[0], model.level[0]] } as typeof model;
  return c;
}
const whelps = (f: Fight) => f.foes.filter((u) => u.creature?.id === WHELP);
const runTo = (f: Fight, to: number, each?: () => void) => { while (f.now < to && !f.over) { f.advance(Math.min(to, f.now + 250)); each?.(); } };

describe('Onyxia\'s whelps', () => {
  it('none come in phase 1', () => {
    const { f } = onyxiaFight(undefined, 1, false, withWhelp());
    runTo(f, 60_000);
    expect(whelps(f).length).toBe(0);
  });

  it('the first 20 come in pairs, then a wave of 4-10 after 90 - 3n s', () => {
    const { f, boss } = onyxiaFight(undefined, 3, false, withWhelp());
    at(f, boss, 0.64);
    const lift = f.now;
    const times: number[] = [];
    let seen = 0;
    runTo(f, lift + 60_000, () => { const n = whelps(f).length; if (n > seen) { times.push(f.now - lift); seen = n; } });
    expect(seen).toBe(20);
    expect(whelps(f).every((u) => u.creature?.id === WHELP)).toBe(true);
    const last = times[times.length - 1];
    const gaps = times.slice(1).map((t, i) => t - times[i]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(1_000);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(2_750);
    // The next wave.
    let next = 0;
    let first = 0;
    runTo(f, lift + last + 100_000, () => { const n = whelps(f).length; if (n > 20 && !first) first = f.now - lift; next = n - 20; });
    expect(next).toBeGreaterThanOrEqual(4);
    expect(next).toBeLessThanOrEqual(10);
    expect(first - last).toBeGreaterThanOrEqual(90_000 - 3_000 * 10 - 250);
    expect(first - last).toBeLessThanOrEqual(90_000 - 3_000 * 4 + 250);
  });

  it('none come after landing, nor when one blow goes straight to phase 3', () => {
    const a = onyxiaFight(undefined, 3, false, withWhelp());
    at(a.f, a.boss, 0.64);
    runTo(a.f, a.f.now + 5_000);
    at(a.f, a.boss, 0.39);
    const n = whelps(a.f).length;
    runTo(a.f, a.f.now + 120_000);
    expect(whelps(a.f).length).toBe(n);
    const b = onyxiaFight(undefined, 3, false, withWhelp());
    at(b.f, b.boss, 0.3);
    runTo(b.f, b.f.now + 120_000);
    expect(whelps(b.f).length).toBe(0);
  });
});
