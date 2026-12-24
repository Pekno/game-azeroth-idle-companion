import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import type { BossDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { startFight } from '../../src/sim/run.ts';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { foeOf } from '../../src/sim/combat/rotation.ts';
import { BOSS_SCRIPTS } from '../../src/sim/combat/boss-scripts/index.ts';
import {
  engaged, ENRAGE_AT_MS, WATCH_MS, HORSEMEN_MARKS, MARK_DAMAGE_SPELL, MARK_LASTS_MS, MARK_MAX_STACKS, marksOn, markDamage,
} from '../../src/sim/combat/boss-scripts/horsemen.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';

/*
 * The Four Horsemen's script (boss_four_horsemen.cpp): the Marks' cadence, whom each reaches, the damage by stack, one stack per Horseman and
 * the 20-minute list. The fights are Naxxramas's, the raid's forty against the four (src/sim/run.ts); the 20-minute cadence is played on a stub
 * of the fight, since a raid fight is cut at 20 minutes (CONFIG.raid.maxFightMs).
 */

const NAXX = 'raid:533';
const KORTHAZZ = 'npc:16064';
const BLAUMEUX = 'npc:16065';
const MOGRAINE = 'npc:16062';
const ZELIEK = 'npc:16063';
const MARK: Record<string, number> = { [KORTHAZZ]: 28832, [BLAUMEUX]: 28833, [MOGRAINE]: 28834, [ZELIEK]: 28835 };

const member = (name: string, role: Role, cls?: string): GuildMember => ({
  name, cls: (cls ?? (role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage')) as GuildMember['cls'], race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

function raidGame(): Game {
  const g = new Game({ seed: 1, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 39; i++) p.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps', i >= 14 && i < 18 ? 'Guerrier' : undefined));
  p.guild.lootRule = 'dkp';
  g.settings.invitePolicy = 'none';
  for (const [raidId, door] of Object.entries(CONFIG.reputation.attune)) {
    p.reputations[door.faction] = Math.max(p.reputations[door.faction] ?? 0, CONFIG.reputation.ranks.find((x) => x.id === door.rank)!.min);
    if (!p.attuned.includes(raidId)) p.attuned.push(raidId);
  }
  openDoors(g);
  expect(g.dispatch({ type: 'startRaid', raidId: NAXX, weekId: 'w1' })).toBe(true);
  return g;
}

interface Pull {
  f: Fight;
  boss: Record<string, Unit>;
  /** The tank that holds each Horseman. */
  tank: Record<string, Unit>;
}

/** The Four Horsemen pulled in Naxxramas, everyone with a life no blow of the fight can take: nobody falls to anything but the script. */
function pull(fixed = true): Pull {
  const g = raidGame();
  const ids = CONFIG.raid.encounters.find((e) => e.script === 'horsemen')!.bosses;
  const node = g.run!.map.route.find((n) => n.t === 'boss' && ids.includes((n.def as BossDef).id))!;
  startFight(g, node);
  const f = g.run!.fight!.combat;
  if (fixed) (f.encounter!.state as { fixed?: boolean }).fixed = true;
  f.logOn = true;
  f.logMax = 1e9;
  for (const u of [...f.party, ...f.foes]) u.base.hpMax = u.stats.hpMax = u.hp = 1e9;
  const boss: Record<string, Unit> = {};
  const tank: Record<string, Unit> = {};
  for (const id of ids) {
    boss[id] = f.foes.find((u) => u.creature?.id === id)!;
    tank[id] = f.party.find((u) => u.holds === boss[id].id)!;
    expect(boss[id], id).toBeTruthy();
    expect(tank[id], id).toBeTruthy();
  }
  return { f, boss, tank };
}

/** Plays the fight up to `ms` (the clock reaches it exactly). */
function advanceTo(f: Fight, ms: number): void {
  f.advance(ms);
}

/** What each blow of the Mark's damage spell took off `to`, from `by`, at what time, and what its record says it would have been without a resist or an absorb. */
function markBlows(f: Fight, to: Unit, by?: Unit): Array<{ t: number; amount: number; partial: number; absorbed: number }> {
  return f.log
    .filter((r) => r.spell === MARK_DAMAGE_SPELL && r.to === to.id && (r.kind === 'hit' || r.kind === 'crit') && (!by || r.by === by.id))
    .map((r) => ({
      t: r.t,
      amount: r.amount ?? 0,
      partial: f.log.find((x) => x.kind === 'resist' && x.spell === MARK_DAMAGE_SPELL && x.to === to.id && x.t === r.t)?.partial ?? 0,
      absorbed: f.log.find((x) => x.kind === 'absorb' && x.spell === MARK_DAMAGE_SPELL && x.to === to.id && x.t === r.t)?.amount ?? 0,
    }));
}

/** A blow's amount matches `base` after what the victim's own damage taken (a percent of its buffs), the resist and the absorb its records name make of it (the record's amount is rounded). */
const expectBlow = (b: { amount: number; partial: number; absorbed: number }, base: number, to: Unit): void => {
  const taken = 1 + ((to.stats.damageTaken.all ?? 0) + (to.stats.damageTaken.shadow ?? 0)) / 100;
  expect(Math.abs(b.amount - Math.round(base * taken * (1 - b.partial) - b.absorbed))).toBeLessThanOrEqual(2);
};

describe('the Four Horsemen: the Marks', () => {
  it('the script is registered, its four Marks are the creatures’', () => {
    expect(BOSS_SCRIPTS.horsemen.onTimer).toBeTypeOf('function');
    expect(HORSEMEN_MARKS).toEqual({ [KORTHAZZ]: 28832, [BLAUMEUX]: 28833, [MOGRAINE]: 28834, [ZELIEK]: 28835 });
    expect(CONTENT.spells[MARK_DAMAGE_SPELL].name).toBe('Mark');
  });

  it('the damage of a new stack: none, 250, 1000, 3000, then 1000 a stack', () => {
    expect([1, 2, 3, 4, 5, 6, 10, 99].map(markDamage)).toEqual([0, 250, 1000, 3000, 5000, 6000, 10000, 99000]);
  });

  it('the first Mark comes at 20 s, then every 12 s, and each Horseman marks with its own', () => {
    const { f, boss, tank } = pull();
    expect(f.encounter!.bosses.length).toBe(4);
    advanceTo(f, 19_999);
    for (const id of Object.keys(MARK)) expect(marksOn(f, tank[id])).toEqual({});
    advanceTo(f, 20_000);
    for (const id of Object.keys(MARK)) expect(marksOn(f, tank[id])[MARK[id]], id).toBe(1);
    // The tank of one Horseman carries that Horseman's Mark, not another's, and a first stack hurts nobody.
    expect(Object.keys(marksOn(f, tank[KORTHAZZ]))).toContain('28832');
    expect(markBlows(f, tank[KORTHAZZ], boss[KORTHAZZ])).toEqual([]);
    advanceTo(f, 31_999);
    expect(marksOn(f, tank[KORTHAZZ])[28832]).toBe(1);
    advanceTo(f, 32_000);
    expect(marksOn(f, tank[KORTHAZZ])[28832]).toBe(2);
    advanceTo(f, 43_999);
    expect(marksOn(f, tank[KORTHAZZ])[28832]).toBe(2);
    advanceTo(f, 44_000);
    expect(marksOn(f, tank[KORTHAZZ])[28832]).toBe(3);
  });

  it('a new stack hurts as the Horseman’s hit: 250, 1000, 3000, then 5000 for the fifth', () => {
    const { f, boss, tank } = pull();
    const t = tank[KORTHAZZ];
    advanceTo(f, 20_000 + 12_000 * 4);
    expect(marksOn(f, t)[28832]).toBe(5);
    const blows = markBlows(f, t, boss[KORTHAZZ]);
    expect(blows.map((b) => b.t)).toEqual([32_000, 44_000, 56_000, 68_000]);
    [250, 1000, 3000, 5000].forEach((base, i) => expectBlow(blows[i], base, t));
    // (The spell is the world's Mark, a shadow hit; the blow is the Horseman's.)
    expect(f.log.filter((r) => r.spell === MARK_DAMAGE_SPELL).every((r) => r.school === 'shadow' && f.units.get(r.by)?.side === 'foe')).toBe(true);
  });

  it('the damage goes through the victim’s resistance and absorbs', () => {
    const { f, boss, tank } = pull();
    const t = tank[BLAUMEUX];
    // A shield on the tank: the second stack’s 250 is taken by it, whole or what a partial resist left of it.
    advanceTo(f, 31_999);
    const shield = { id: 17, kind: 'absorb', key: 'test', by: t.id, target: t.id, until: Infinity, amount: 600, school: 'shadow', stacks: 1, misc: 127, spell: CONTENT.spells[17], effect: 0 } as Unit['auras'][number];
    t.auras.push(shield);
    advanceTo(f, 32_000);
    const first = markBlows(f, t, boss[BLAUMEUX])[0];
    expect(first.t).toBe(32_000);
    expect(first.absorbed).toBeGreaterThan(0);
    expectBlow(first, 250, t);
    expect(first.amount).toBe(0);
    expect(Math.abs(shield.amount - (600 - first.absorbed))).toBeLessThanOrEqual(1);
  });

  it('a Mark is its script’s final amount: no critical hit, whatever the Horseman’s spell crit', () => {
    const { f, boss, tank } = pull();
    const t = tank[ZELIEK];
    boss[ZELIEK].stats.spellCrit = 100;
    advanceTo(f, 20_000 + 12_000 * 3);
    const blows = markBlows(f, t, boss[ZELIEK]);
    expect(blows.length).toBe(3);
    [250, 1000, 3000].forEach((base, i) => expectBlow(blows[i], base, t));
  });

  it('whom a Mark reaches: the tank that holds the Horseman, those that fight it, and the healers of that tank’s group', () => {
    const { f, boss, tank } = pull();
    // The DPS fight Mograine; Korth’azz is held by his tank alone, with that tank’s group’s healers.
    f.focus = boss[MOGRAINE].id;
    advanceTo(f, 20_000);
    const people = f.party.filter((u) => u.kind !== 'pet');
    const dps = people.filter((u) => u.role === 'dps' && u.holds === undefined);
    const healers = people.filter((u) => u.role === 'heal');
    expect(dps.length).toBeGreaterThan(10);
    expect(healers.length).toBeGreaterThan(5);
    for (const u of dps) {
      expect(marksOn(f, u)[28834], u.name).toBe(1);
      for (const id of [KORTHAZZ, BLAUMEUX, ZELIEK]) expect(marksOn(f, u)[MARK[id]], `${u.name} ${id}`).toBeUndefined();
    }
    // Each tank has its Horseman’s Mark and no other.
    for (const id of Object.keys(MARK)) expect(Object.keys(marksOn(f, tank[id])), id).toEqual([String(MARK[id])]);
    // A healer has the Mark of each Horseman held by a tank of its group of five, and no other (it fights none of them).
    for (const id of Object.keys(MARK)) expect(tank[id].group, id).toBeDefined();
    for (const h of healers) {
      expect(h.group, h.name).toBeDefined();
      for (const id of Object.keys(MARK)) expect(marksOn(f, h)[MARK[id]] === 1, `${h.name} ${id}`).toBe(h.group === tank[id].group);
    }
    const korthazzHealers = healers.filter((h) => h.group === tank[KORTHAZZ].group);
    expect(korthazzHealers.length).toBeGreaterThan(0);
    for (const h of korthazzHealers) expect(marksOn(f, h)[28832]).toBe(1);
    // A healer of a group with no tank is marked by nobody.
    const tankGroups = new Set(Object.values(tank).map((t) => t.group));
    const lone = healers.filter((h) => !tankGroups.has(h.group));
    expect(lone.length).toBeGreaterThan(0);
    for (const h of lone) expect(marksOn(f, h)).toEqual({});
    // What `engaged` names is who is marked: nobody more, nobody less.
    for (const id of Object.keys(MARK)) {
      const names = engaged(f, boss[id]).map((u) => u.id);
      for (const u of f.party) expect(marksOn(f, u)[MARK[id]] !== undefined, `${u.name} ${id}`).toBe(names.includes(u.id));
    }
  });

  it('a unit engaged with another Horseman is not marked by this one, and a stack per Horseman counts apart', () => {
    const { f, boss, tank } = pull();
    const dps = f.party.find((u) => u.kind !== 'pet' && u.role === 'dps' && u.holds === undefined)!;
    f.focus = boss[KORTHAZZ].id;
    advanceTo(f, 20_000);
    expect(marksOn(f, dps)).toEqual({ 28832: 1 });
    // The party turns on Mograine: Korth’azz's next Mark passes it by, Mograine's is its first.
    f.focus = boss[MOGRAINE].id;
    advanceTo(f, 32_000);
    expect(marksOn(f, dps)).toEqual({ 28832: 1, 28834: 1 });
    // Back on Korth’azz: his is the second stack (250), Mograine's stays at one.
    f.focus = boss[KORTHAZZ].id;
    advanceTo(f, 44_000);
    expect(marksOn(f, dps)).toEqual({ 28832: 2, 28834: 1 });
    const blows = markBlows(f, dps, boss[KORTHAZZ]);
    expect(blows.map((b) => b.t)).toEqual([44_000]);
    expectBlow(blows[0], 250, dps);
    expect(markBlows(f, dps, boss[MOGRAINE])).toEqual([]);
    // The tank's own stacks are one Horseman's each.
    expect(marksOn(f, tank[KORTHAZZ])[28832]).toBe(3);
  });

  it('a stack lasts 75 s from the last Mark, and a new one refreshes it', () => {
    const { f, boss } = pull();
    const dps = f.party.find((u) => u.kind !== 'pet' && u.role === 'dps' && u.holds === undefined)!;
    f.focus = boss[MOGRAINE].id;
    advanceTo(f, 20_000);
    expect(marksOn(f, dps)[28834]).toBe(1);
    // Off Mograine from now on: his Mark at 32 s does not reach it, its stack runs out 75 s after the one at 20 s.
    f.focus = boss[BLAUMEUX].id;
    advanceTo(f, 20_000 + MARK_LASTS_MS - 1);
    expect(marksOn(f, dps)[28834]).toBe(1);
    advanceTo(f, 20_000 + MARK_LASTS_MS);
    expect(marksOn(f, dps)[28834]).toBeUndefined();
    expect(marksOn(f, dps)[28833]).toBeGreaterThan(1);
  });

  it('a dead Horseman marks nobody, the others go on', () => {
    const { f, boss, tank } = pull();
    advanceTo(f, 10_000);
    f.setLife(boss[KORTHAZZ], 0, f.party[0]);
    expect(boss[KORTHAZZ].alive).toBe(false);
    advanceTo(f, 20_000 + 12_000);
    expect(marksOn(f, tank[KORTHAZZ])[28832]).toBeUndefined();
    for (const u of f.party) expect(marksOn(f, u)[28832]).toBeUndefined();
    expect(marksOn(f, tank[MOGRAINE])[28834]).toBe(2);
    expect(markBlows(f, tank[KORTHAZZ], boss[KORTHAZZ])).toEqual([]);
  });

  it('a Horseman that falls between two Marks stops them for good', () => {
    const { f, boss, tank } = pull();
    advanceTo(f, 33_000);
    expect(marksOn(f, tank[ZELIEK])[28835]).toBe(2);
    f.setLife(boss[ZELIEK], 0, f.party[0]);
    advanceTo(f, 20_000 + 12_000 * 5);
    expect(marksOn(f, tank[ZELIEK])[28835]).toBe(2);
    expect(markBlows(f, tank[ZELIEK], boss[ZELIEK]).length).toBe(1);
  });

  it('a unit that falls loses its stacks, and is marked by nobody while it lies', () => {
    const { f, boss, tank } = pull();
    advanceTo(f, 25_000);
    expect(marksOn(f, tank[MOGRAINE])[28834]).toBe(1);
    f.setLife(tank[MOGRAINE], 0, boss[MOGRAINE]);
    expect(tank[MOGRAINE].alive).toBe(false);
    // Within a second its stack is gone, with the body that lay under it.
    advanceTo(f, 26_000);
    expect(marksOn(f, tank[MOGRAINE])).toEqual({});
    // (The raid may stand it again before the next Mark: then it starts over at one, which hurts nobody; it is never at two.)
    advanceTo(f, 33_000);
    expect(marksOn(f, tank[MOGRAINE])[28834] ?? 1).toBe(1);
    expect(markBlows(f, tank[MOGRAINE])).toEqual([]);
  });

  it('a Mark through `trigger` with points is the blow’s own amount (the engine’s guarded change)', () => {
    const { f, boss, tank } = pull();
    const spell = CONTENT.spells[MARK_DAMAGE_SPELL];
    boss[ZELIEK].stats.spellCrit = 100;
    const t = tank[ZELIEK];
    const n = f.log.length;
    for (let k = 0; k < 20; k++) f.trigger(boss[ZELIEK], spell, t, 4321);
    const blows = f.log.slice(n).filter((r) => r.spell === spell.id && r.to === t.id && r.kind !== 'resist' && r.kind !== 'absorb');
    expect(blows.length).toBe(20);
    for (const r of blows) {
      expect(r.kind).toBe('hit');
      expect(r.amount!).toBeLessThanOrEqual(4321);
      // (At most the resistance's three quarters off, and the tank's own damage taken: a druid's armor in its form, a paladin's.)
      expect(r.amount!).toBeGreaterThanOrEqual(Math.round(4321 * 0.2));
    }
    // (The spell's own roll is 1: with no points the same cast is the engine's, a hit of one point.)
    const m = f.log.length;
    f.castNow(boss[ZELIEK], spell, t);
    expect(f.log.slice(m).some((r) => r.spell === spell.id && (r.amount ?? 0) > 100)).toBe(false);
  });
});

/** A stub of the fight for the script's own timeline: its clock, its timers and its hits, with a tank, a healer and a DPS to mark. */
function stub(): { fight: Fight; marks: Array<{ at: number; by: string; to: string; points: number }>; run(until: number): void; unit(id: string): Unit } {
  const mk = (o: Partial<Unit>): Unit => ({ alive: true, auras: [], form: 'none', away: false, kind: 'hero', hp: 1, ...o }) as unknown as Unit;
  const bosses = Object.keys(MARK).map((id, k) => mk({ id: `foe${k}`, side: 'foe', kind: 'mob', creature: { id } as Unit['creature'] }));
  // (One tank a Horseman, p0 to p3; the DPS, p4, fights the focus, Korth’azz.)
  const tanks = bosses.map((b, k) => mk({ id: `p${k}`, name: `tank${k}`, side: 'party', role: 'tank', holds: b.id }));
  const dps = mk({ id: 'p4', name: 'dps', side: 'party', role: 'dps' });
  const units = new Map<string, Unit>([...bosses, ...tanks, dps].map((u) => [u.id, u]));
  const timers: Array<{ at: number; key: number; unit: Unit }> = [];
  const marks: Array<{ at: number; by: string; to: string; points: number }> = [];
  const fight = {
    now: 0,
    over: null,
    focus: 'foe0',
    units,
    foes: bosses,
    party: [...tanks, dps],
    content: { spells: { [MARK_DAMAGE_SPELL]: { id: MARK_DAMAGE_SPELL } } },
    encounter: { id: 'horsemen', script: BOSS_SCRIPTS.horsemen, bosses, state: {} },
    encounterAt(at: number, key: number, unit: Unit) { timers.push({ at, key, unit }); },
    trigger(by: Unit, _spell: unknown, to: Unit, points?: number) { marks.push({ at: fight.now, by: by.id, to: to.id, points: points! }); },
  } as unknown as Fight;
  BOSS_SCRIPTS.horsemen.onPull!(fight);
  (fight.encounter!.state as { fixed?: boolean }).fixed = true;
  return {
    fight,
    marks,
    unit: (id) => units.get(id)!,
    run(until) {
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        const next = timers[0];
        if (!next || next.at > until) break;
        timers.shift();
        (fight as { now: number }).now = next.at;
        BOSS_SCRIPTS.horsemen.onTimer!(fight, next.key, next.unit);
      }
      (fight as { now: number }).now = until;
    },
  };
}

describe('the Four Horsemen: the cadence, the cap and the 20-minute list', () => {
  it('Korth’azz marks at 20 s and every 12 s, then every second from 20 minutes', () => {
    const s = stub();
    s.run(ENRAGE_AT_MS + 3_000);
    const at = s.marks.filter((m) => m.by === 'foe0' && m.to === 'p0').map((m) => m.at);
    // (The first stack hurts nobody, so the hits start at the second Mark.)
    expect(at[0]).toBe(32_000);
    const before = at.filter((t) => t < ENRAGE_AT_MS);
    expect(before.every((t, i) => t === 32_000 + 12_000 * i)).toBe(true);
    expect(before.length).toBe(98);
    expect(before[before.length - 1]).toBe(20_000 + 12_000 * 98);
    expect(at.filter((t) => t >= ENRAGE_AT_MS)).toEqual([ENRAGE_AT_MS, ENRAGE_AT_MS + 1_000, ENRAGE_AT_MS + 2_000, ENRAGE_AT_MS + 3_000]);
  });

  it('the four follow the 20 minutes (Zeliek too), each marking its own tank every second', () => {
    const s = stub();
    s.run(ENRAGE_AT_MS + 2_000);
    for (const k of [0, 1, 2, 3]) {
      const own = s.marks.filter((m) => m.by === `foe${k}` && m.to === `p${k}` && m.at >= ENRAGE_AT_MS);
      expect(own.map((m) => m.at), `foe${k}`).toEqual([ENRAGE_AT_MS, ENRAGE_AT_MS + 1_000, ENRAGE_AT_MS + 2_000]);
    }
    // (Before it, the same four marked every 12 s from 20 s.)
    for (const k of [0, 1, 2, 3]) expect(s.marks.find((m) => m.by === `foe${k}` && m.to === `p${k}`)!.at, `foe${k}`).toBe(32_000);
  });

  it('a stack stops at 99: 99 000 a Mark', () => {
    const s = stub();
    s.run(ENRAGE_AT_MS + 5_000);
    const mine = s.marks.filter((m) => m.by === 'foe0' && m.to === 'p0');
    expect(Math.max(...mine.map((m) => m.points))).toBe(1000 * MARK_MAX_STACKS);
    // The 99th Mark is the one at 20 s + 98 × 12 s; every one after it, the 20-minute list's too, is the cap.
    expect(mine.filter((m) => m.at >= 20_000 + 12_000 * 98).every((m) => m.points === 99_000)).toBe(true);
    expect(mine.filter((m) => m.at < 20_000 + 12_000 * 98).every((m) => m.points < 99_000)).toBe(true);
  });

  it('a Horseman that dies stops its timers; one that is dead at 20 minutes does not enrage', () => {
    const s = stub();
    s.run(100_000);
    const n = s.marks.filter((m) => m.by === 'foe0').length;
    expect(n).toBeGreaterThan(0);
    s.unit('foe0').alive = false;
    s.run(ENRAGE_AT_MS + 10_000);
    expect(s.marks.filter((m) => m.by === 'foe0').length).toBe(n);
  });

  it('a stack that is not refreshed runs out 75 s after the last Mark', () => {
    const s = stub();
    s.run(20_000);
    // The tank no longer holds Korth’azz after the first Mark (nobody he fights is left): the stack of the 20 s one is gone at 95 s.
    s.unit('p0').holds = 'foe1';
    s.unit('p0').alive = true;
    s.run(20_000 + MARK_LASTS_MS - 1);
    expect(marksOn(s.fight, s.unit('p0'))[28832]).toBe(1);
    s.run(20_000 + MARK_LASTS_MS);
    expect(marksOn(s.fight, s.unit('p0'))[28832]).toBeUndefined();
  });

  it('a unit that falls and is stood again loses its stacks: its next Mark is a first one', () => {
    const s = stub();
    s.run(32_000);
    expect(marksOn(s.fight, s.unit('p0'))[28832]).toBe(2);
    expect(s.marks.filter((m) => m.by === 'foe0' && m.to === 'p0').map((m) => m.points)).toEqual([250]);
    // It falls just after the Mark and stands again (a battle rez) before the next one.
    s.unit('p0').alive = false;
    s.run(33_000 + WATCH_MS);
    expect(marksOn(s.fight, s.unit('p0'))).toEqual({});
    s.unit('p0').alive = true;
    s.run(44_000);
    expect(marksOn(s.fight, s.unit('p0'))[28832]).toBe(1);
    // (No hit for a first stack: still the one of 32 s.)
    expect(s.marks.filter((m) => m.by === 'foe0' && m.to === 'p0').map((m) => m.points)).toEqual([250]);
  });
});

describe('the Four Horsemen: the 8-tank rotation (issue #194)', () => {
  it('the raid seats eight tanks for them: its own, then the best-geared damage warriors, paladins and druids', () => {
    expect(CONFIG.raid.encounters.find((e) => e.script === 'horsemen')!.tanks).toBe(8);
    const { f } = pull(false);
    const tanks = f.party.filter((u) => u.role === 'tank' && u.kind !== 'pet');
    expect(tanks.length).toBe(8);
    // Four hold a Horseman each, four wait their turn (they strike nobody and stand in no area).
    expect(tanks.filter((u) => u.holds && !u.rests).length).toBe(4);
    expect(tanks.filter((u) => u.rests && !u.holds).length).toBe(4);
    // The four taken from the damage seats are warriors in a tank's stance, on a tank's bar.
    const promoted = tanks.filter((u) => u.name.startsWith('M') && Number(u.name.slice(1)) >= 14);
    // (The roster has four tanks: two strangers sit in the raid's other two tank seats, so two warriors of the damage seats are the eight.)
    expect(promoted.length).toBe(2);
    expect(promoted.every((u) => u.cls === 'Guerrier' && u.posture !== undefined)).toBe(true);
    // (Only the encounter's seats change: the raid's pulls elsewhere keep its six.)
    expect(CONFIG.raid.roles[40].tank).toBe(6);
  });

  it('a tank at 3 stacks hands its Horseman to the spare with the fewest, by taunt, and waits', () => {
    const { f, boss } = pull(false);
    const holders = () => Object.fromEntries(Object.keys(MARK).map((id) => [id, f.party.find((u) => u.holds === boss[id].id && !u.rests)!]));
    const first = holders();
    advanceTo(f, 20_000 + 12_000 * 2 - 1);
    expect(Object.keys(MARK).every((id) => holders()[id] === first[id])).toBe(true);
    advanceTo(f, 20_000 + 12_000 * 2);
    const second = holders();
    for (const id of Object.keys(MARK)) {
      expect(second[id], id).not.toBe(first[id]);
      expect(first[id].rests, id).toBe(true);
      expect(first[id].holds ?? null).toBeNull();
      expect(marksOn(f, first[id])[MARK[id]]).toBe(3);
      // The taunt: the Horseman is on the new tank, whose threat tops every tank's. (A damage dealer's hit of the same tick can
      // land after the taunt and pass it, without reaching the 130 % that would pull the Horseman.)
      expect(boss[id].target, id).toBe(second[id].id);
      const mine = boss[id].threat.get(second[id].id)!;
      for (const u of f.party) if (u.role === 'tank') expect(boss[id].threat.get(u.id) ?? 0).toBeLessThanOrEqual(mine);
      expect(Math.max(...boss[id].threat.values())).toBeLessThan(mine * 1.1);
    }
    const st = f.encounter!.state as unknown as { handovers: unknown[] };
    expect(st.handovers.length).toBe(4);
  });

  it('nobody reaches a fourth stack of one Mark in the first two minutes, and a fallen holder is replaced at once', () => {
    const { f, boss } = pull(false);
    for (const u of [...f.party, ...f.foes]) u.base.hpMax = u.stats.hpMax = u.hp = 1e9;
    let worst = 0;
    for (let t = 1_000; t <= 120_000; t += 1_000) {
      advanceTo(f, t);
      if (t === 50_000) {
        const h = f.party.find((u) => u.holds === boss[BLAUMEUX].id && !u.rests)!;
        f.setLife(h, 0, boss[BLAUMEUX]);
        advanceTo(f, t + WATCH_MS);
        const next = f.party.find((u) => u.holds === boss[BLAUMEUX].id && !u.rests && u.alive);
        expect(next, 'a fallen holder').toBeTruthy();
        expect(next).not.toBe(h);
        expect(h.holds ?? null).toBeNull();
      }
      for (const u of f.party) for (const n of Object.values(marksOn(f, u))) worst = Math.max(worst, n);
    }
    expect(worst).toBeLessThanOrEqual(3);
  });

  it('a damage dealer goes to the next corner at 3 stacks of the Mark it strikes', () => {
    const { f, boss } = pull(false);
    for (const u of [...f.party, ...f.foes]) u.base.hpMax = u.stats.hpMax = u.hp = 1e9;
    f.focus = boss[BLAUMEUX].id;
    const dps = f.party.find((u) => u.kind !== 'pet' && u.role === 'dps' && u.holds === undefined)!;
    advanceTo(f, 20_000 + 12_000 * 2);
    expect(marksOn(f, dps)[28833]).toBe(3);
    // (Blaumeux's own Mark is at 3 on it: it strikes another Horseman now, whose Mark it has none of.)
    expect(foeOf(dps, f)).not.toBe(boss[BLAUMEUX]);
    advanceTo(f, 20_000 + 12_000 * 3);
    expect(marksOn(f, dps)[28833]).toBe(3);
  });
});
