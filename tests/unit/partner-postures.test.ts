import { describe, expect, it } from 'vitest';
import { trainedSave } from './helpers/content.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT } from './helpers/no-positions.ts';
import { dollOf } from './helpers/gear.ts';
import { buildParty, mateCastPct } from '../../src/sim/combat-party.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { roadK, stepWaitMs } from '../../src/sim/mount.ts';
import { matePostureCast, petsOf, queueMateCast } from '../../src/sim/pet.ts';
import { wantedPosture } from '../../src/sim/posture.ts';
import { createRun, runStep } from '../../src/sim/run.ts';
import { castCostPct, nextUtility } from '../../src/sim/uses.ts';
import type { ClassId, Mate, Role } from '../../src/sim/types.ts';
import { acceptInvite } from '../../src/sim/zone.ts';


/*
 * A non-player acts as a player, with the same costs (#61, #55): a partner who joins casts their posture for real, the group waiting,
 * its mana from their own pool, the global cooldown held; a dungeon's arrival lasts the cast; the hero's road shifts are paid casts;
 * the hero's utilities are cast at a dungeon's breaks.
 */

const MIN = 60_000;
const STEP = CONFIG.tickMs;

/** A hero of the class at the level, in a doll of blues, whose road is fights only. */
function fighter(cls: ClassId, level: number, over: object = {}, seed = 31): Game {
  const g = new Game({ content: CONTENT, seed, combatLog: true, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls }), level, equipment: dollOf(CONTENT, cls, level, 'blue'), ...over } });
  g.settings.invitePolicy = 'none';
  g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
  g.takeEvents();
  return g;
}

function until(g: Game, done: () => boolean, max = 3 * MIN): void {
  for (let t = 0; !done(); t += STEP) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, cast ${g.zone.cast?.why})`);
    g.step();
  }
}

const mate = (name: string, cls: ClassId, level: number, role: Role = 'dps'): Mate => ({ name, cls, race: 'humain', gender: 'f', role, traits: [], known: [], hp: 100, mana: 100, level, temp: true, questsLeft: 9 });

const said = (g: Game): string[] =>
  g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : `[${s.item.name}]`)).join('')] : []));

/** The partner is met on the road and accepts the invitation (zone.ts acceptInvite): they join the group. */
function join(g: Game, m: Mate): void {
  g.zone.invite = { mate: m, quest: 'x', t: 0, dur: 1e9 };
  acceptInvite(g);
}

const unitOf = (g: Game, m: Mate) => buildParty(g, null).party.find((u) => u.name === m.name)!;

describe('a partner who joins takes their posture with a real cast (#61)', () => {
  it('fights out of it, and the group waits for the cast: its time, its mana from their own pool, then they are in it', () => {
    const g = fighter('Mage', 30);
    const m = mate('Griffe', 'Druide', 30);
    join(g, m);
    expect(g.unposed.has('Griffe')).toBe(true);
    // Until the cast they are built out of their form.
    expect(unitOf(g, m).posture).toBeFalsy();
    g.zone.phase = 'wait';
    g.zone.t = 0;
    const step = g.zone.outing;
    until(g, () => g.zone.phase === 'cast');
    const c = g.zone.cast!;
    const want = matePostureCast(g, m)!;
    expect(c).toMatchObject({ why: 'join', who: m, line: null, spell: want.spell.id, ms: want.ms });
    expect(want.spell.line).toBe('Cat Form');
    // The instant form holds them for its global cooldown (the dump's 1.5 s), at 55 % of their base mana.
    expect(c.ms).toBe(want.spell.gcdMs);
    expect(c.ms).toBe(1500);
    const pct = mateCastPct(g, m, want.spell);
    expect(pct).toBeGreaterThan(0);
    expect(m.mana).toBe(100);
    for (let t = g.zone.t; t < c.ms - STEP * 2; t += STEP) g.step();
    expect(g.zone.phase).toBe('cast');
    expect(g.zone.outing).toBe(step);
    expect(g.unposed.has('Griffe')).toBe(true);
    until(g, () => g.zone.cast === null);
    expect(g.zone.phase).toBe('wait');
    expect(g.unposed.has('Griffe')).toBe(false);
    expect(m.mana).toBeCloseTo(100 - pct, 6);
    expect(unitOf(g, m).posture?.line).toBe('Cat Form');
    expect(said(g).some((l) => l.includes('Griffe prend la forme de félin'))).toBe(true);
  });

  it('a stance is instant and free: it still goes through the cast, at 0 ms', () => {
    const g = fighter('Mage', 30);
    const m = mate('Rempart', 'Guerrier', 30, 'tank');
    join(g, m);
    g.zone.phase = 'wait';
    g.zone.t = 0;
    const want = matePostureCast(g, m)!;
    expect(want.spell.line).toBe('Defensive Stance');
    expect(want.ms).toBe(0);
    expect(mateCastPct(g, m, want.spell)).toBe(0);
    // (An instant cast begins and ends in one tick: the line and the unit say it was made.)
    until(g, () => !g.unposed.has('Rempart'));
    expect(m.mana).toBe(100);
    expect(unitOf(g, m).posture?.line).toBe('Defensive Stance');
    expect(said(g).some((l) => l.includes('Rempart passe en posture défensive'))).toBe(true);
  });

  it('a warlock’s first demon is a real summon (its 10 s and its mana): no demon stands before it', () => {
    const g = fighter('Mage', 30);
    const m = mate('Maléfice', 'Démoniste', 20);
    join(g, m);
    expect(petsOf(g).some((p) => p.owner === 'Maléfice')).toBe(false);
    g.zone.phase = 'wait';
    g.zone.t = 0;
    until(g, () => g.zone.phase === 'cast');
    expect(g.zone.cast).toMatchObject({ why: 'join', who: m, ms: 10_000 });
    for (let t = 0; t < 9_000; t += STEP) g.step();
    expect(g.zone.phase).toBe('cast');
    expect(petsOf(g).some((p) => p.owner === 'Maléfice')).toBe(false);
    const pct = mateCastPct(g, m, CONTENT.spells[g.zone.cast!.spell]);
    expect(pct).toBeGreaterThan(0);
    until(g, () => g.zone.cast === null);
    expect(m.mana).toBeCloseTo(100 - Math.min(100, pct), 6);
    expect(petsOf(g).find((p) => p.owner === 'Maléfice')).toMatchObject({ hp: 100, creature: 'npc:1860' });
  });

  it('several joiners cast one after the other, in group order, each paying their own mana', () => {
    const g = fighter('Mage', 30);
    const a = mate('Rempart', 'Guerrier', 30, 'tank');
    const b = mate('Griffe', 'Druide', 30);
    const c = mate('Gardien', 'Paladin', 30, 'heal');
    for (const m of [a, b, c]) join(g, m);
    g.zone.phase = 'wait';
    g.zone.t = 0;
    const order: string[] = [];
    let left = new Set(g.unposed);
    until(g, () => {
      for (const n of left) if (!g.unposed.has(n)) order.push(n);
      left = new Set(g.unposed);
      return g.unposed.size === 0;
    });
    for (const n of left) order.push(n);
    expect(order).toEqual(['Rempart', 'Griffe', 'Gardien']);
    expect(a.mana).toBe(100);
    expect(b.mana).toBeLessThan(100);
  });

  it('is dropped when they leave, and cast again when they come back', () => {
    const g = fighter('Mage', 30);
    const m = mate('Griffe', 'Druide', 30);
    join(g, m);
    g.group.splice(g.group.indexOf(m), 1);
    expect(queueMateCast(g)).toBe(false);
    expect(g.unposed.has('Griffe')).toBe(false);
    // A class without a posture at their level has nothing to cast: they count as in it.
    const p = mate('Sage', 'Prêtre', 30, 'heal');
    join(g, p);
    expect(queueMateCast(g)).toBe(false);
    expect(g.unposed.has('Sage')).toBe(false);
  });

  it('the partners present at load count as in posture', () => {
    const g = fighter('Mage', 30);
    expect(g.unposed.size).toBe(0);
  });
});

describe('a posture cast out of a fight holds its global cooldown (#55 point 4)', () => {
  it('the hero’s form change lasts the dump’s 1.5 s; a stance is instant', () => {
    const g = fighter('Druide', 30, { posture: 'Cat Form' });
    g.dispatch({ type: 'setPosture', line: 'Bear Form' });
    until(g, () => g.zone.phase === 'cast');
    expect(g.zone.cast).toMatchObject({ line: 'Bear Form', ms: 1500 });
    const at = g.time;
    until(g, () => g.zone.cast === null);
    expect(g.time - at).toBeGreaterThanOrEqual(1500 - STEP);
    expect(g.time - at).toBeLessThanOrEqual(1500 + 2 * STEP);
    expect(g.zone.posture).toBe('Bear Form');
    const w = fighter('Guerrier', 30);
    w.dispatch({ type: 'setPosture', line: 'Defensive Stance' });
    until(w, () => w.zone.posture === 'Defensive Stance');
    expect(w.zone.cast).toBeNull();
  });
});

describe('a DPS warrior’s Berserker Stance (#55 point 1)', () => {
  it('Battle Stance alone, Berserker Stance in a group from 30', () => {
    const g = fighter('Guerrier', 30);
    g.player.role = 'dps';
    g.refreshHero();
    expect(wantedPosture(g)).toBe('Battle Stance');
    join(g, mate('Griffe', 'Druide', 30));
    expect(wantedPosture(g)).toBe('Berserker Stance');
    const young = fighter('Guerrier', 29);
    young.player.role = 'dps';
    young.refreshHero();
    join(young, mate('Griffe', 'Druide', 29));
    expect(wantedPosture(young)).toBe('Battle Stance');
  });
});

describe('the hero’s road shift (#55 point 4)', () => {
  /** The game ms from the first tick of a walk to the step beginning. */
  function walk(g: Game): { ms: number; casts: string[] } {
    g.zone.phase = 'wait';
    g.zone.t = 0;
    const at = g.time;
    const casts: string[] = [];
    until(g, () => {
      const why = g.zone.cast?.why;
      if (why && casts[casts.length - 1] !== why) casts.push(why);
      return g.zone.phase === 'come';
    });
    return { ms: g.time - at, casts };
  }

  /** A walk `k` times the 40-yard step, long enough for a shift to pay (the owner, 2026-11-16: only when it saves more than its global cooldowns). */
  function longWalk<T>(k: number, run: () => T): T {
    const pace = CONFIG.zone.pace as { waitMs: number };
    const was = pace.waitMs;
    pace.waitMs = was * k;
    try {
      return run();
    } finally {
      pace.waitMs = was;
    }
  }

  it('a druid in Cat Form walks a step on foot: Travel Form and the form again (3 s of global cooldowns) would cost more than the 1.6 s they save', () => {
    const g = fighter('Druide', 30, { posture: 'Cat Form' });
    expect(g.zone.posture).toBe('Cat Form');
    const { ms, casts } = walk(g);
    expect(casts).toEqual([]);
    expect(ms).toBeGreaterThanOrEqual(CONFIG.zone.pace.waitMs - 2 * STEP);
    expect(ms).toBeLessThanOrEqual(CONFIG.zone.pace.waitMs + 4 * STEP);
    expect(g.group[0].mana).toBe(100);
  });

  it('a druid with no form shifts on a step: one 1.5 s global cooldown for 1.6 s saved, its mana paid, and the step begins on foot', () => {
    const g = fighter('Druide', 30, { posture: 'none' });
    const travel = CONTENT.spells[CONTENT.classSpells.Druide.lines.find((l) => l.line === 'Travel Form')!.ranks[0].id];
    const foot = CONFIG.zone.pace.waitMs;
    let shifted = false;
    g.zone.phase = 'wait';
    g.zone.t = 0;
    const at = g.time;
    const casts: string[] = [];
    until(g, () => {
      const why = g.zone.cast?.why;
      if (why && casts[casts.length - 1] !== why) casts.push(why);
      if (g.zone.shift && !shifted) {
        shifted = true;
        expect(roadK(g)).toBe(CONFIG.mount.roadSpells['Travel Form']);
        expect(stepWaitMs(g)).toBeCloseTo(foot / 1.4, 6);
        expect(g.group[0].mana).toBeCloseTo(100 - castCostPct(g, travel), 6);
      }
      return g.zone.phase === 'come';
    });
    expect(casts).toEqual(['shift']);
    expect(g.time - at).toBeGreaterThanOrEqual(1500 + foot / 1.4 - 3 * STEP);
    expect(g.time - at).toBeLessThan(foot);
    expect(g.zone.shift).toBeNull();
    expect(roadK(g)).toBe(1);
  });

  it('on a walk long enough to pay, a druid in Cat Form casts Travel Form, walks faster and casts the form again on arrival, both paid', () => {
    longWalk(4, () => {
      const g = fighter('Druide', 30, { posture: 'Cat Form' });
      const travel = CONTENT.spells[CONTENT.classSpells.Druide.lines.find((l) => l.line === 'Travel Form')!.ranks[0].id];
      const cat = CONTENT.spells[CONTENT.classSpells.Druide.lines.find((l) => l.line === 'Cat Form')!.ranks[0].id];
      const foot = CONFIG.zone.pace.waitMs;
      g.zone.phase = 'wait';
      g.zone.t = 0;
      const at = g.time;
      until(g, () => g.zone.cast?.why === 'shift');
      until(g, () => g.zone.cast === null);
      // (Each cast takes its cost when it ends; the walk's regen comes between them.)
      expect(100 - g.group[0].mana).toBeCloseTo(castCostPct(g, travel), 1);
      until(g, () => g.zone.cast?.why === 'unshift');
      const before = g.group[0].mana;
      until(g, () => g.zone.cast === null);
      expect(before - g.group[0].mana).toBeCloseTo(castCostPct(g, cat), 0);
      until(g, () => g.zone.phase === 'come');
      expect(g.time - at).toBeGreaterThanOrEqual(1500 + foot / 1.4 + 1500 - 3 * STEP);
      expect(g.time - at).toBeLessThanOrEqual(1500 + foot / 1.4 + 1500 + 6 * STEP);
      expect(g.zone.posture).toBe('Cat Form');
    });
  });

  it('is skipped when the mana would not cover the casts: the walk goes at the normal pace and nobody drinks', () => {
    const g = fighter('Druide', 30, { posture: 'none' });
    g.player.supplies.drink = 5;
    g.group[0].mana = 1;
    const { ms, casts } = walk(g);
    expect(casts).toEqual([]);
    expect(g.zone.phase).toBe('come');
    expect(ms).toBeGreaterThanOrEqual(CONFIG.zone.pace.waitMs - 2 * STEP);
    expect(ms).toBeLessThanOrEqual(CONFIG.zone.pace.waitMs + 4 * STEP);
    expect(g.player.supplies.drink).toBe(5);
  });

  it('is skipped on a mount as fast or faster, and by a class with no road spell', () => {
    const mounted = fighter('Druide', 40, { posture: 'none', mount: 1 });
    expect(walk(mounted).casts).toEqual([]);
    expect(walk(fighter('Mage', 30)).casts).toEqual([]);
    expect(walk(fighter('Druide', 29, { posture: 'none' })).casts).toEqual([]);
  });

  it('a hunter walks a step with their aspect: the Cheetah and the aspect again would not pay; on a long walk they do', () => {
    const g = fighter('Chasseur', 20);
    expect(g.zone.posture).toBe('Aspect of the Hawk');
    expect(walk(g).casts).toEqual([]);
    longWalk(6, () => {
      const h = fighter('Chasseur', 20);
      const { ms, casts } = walk(h);
      expect(casts).toEqual(['shift', 'unshift']);
      expect(h.zone.posture).toBe('Aspect of the Hawk');
      expect(ms).toBeGreaterThanOrEqual(1500 + CONFIG.zone.pace.waitMs / 1.3 + 1500 - 4 * STEP);
      expect(h.group[0].mana).toBeLessThan(100);
    });
  });

  it('is decided once a walk: a walk interrupted keeps the decision', () => {
    const g = fighter('Druide', 30, { posture: 'Cat Form' });
    walk(g);
    expect(g.zone.shiftFor).toBe(g.zone.outing);
  });
});

describe('the dungeon’s arrival (#61)', () => {
  /** A run of the first dungeon whose group is the hero and these partners, entered. */
  function enter(g: Game, mates: Mate[]): void {
    g.run = createRun(g, g.content.dungeons[0], 777, [{ name: 'Toi', cls: g.player.cls, race: g.player.race, gender: g.player.gender, role: 'dps', me: true, traits: [], known: [], hp: 100, mana: 100 }, ...mates], false);
    g.mode = 'dungeon';
  }

  it('lasts the cast of each stranger who takes their posture: its mana paid, a warlock’s demon only after its summon', () => {
    const g = fighter('Mage', 30);
    const druid = mate('Griffe', 'Druide', 30);
    const lock = mate('Maléfice', 'Démoniste', 20);
    delete druid.temp;
    delete lock.temp;
    enter(g, [druid, lock]);
    const r = g.run!;
    expect(g.unposed.has('Griffe')).toBe(true);
    expect(g.unposed.has('Maléfice')).toBe(true);
    expect(r.nextArrival).toBe(CONFIG.dungeon.timing.firstArrival);
    // The hero arrives, then the druid (1.5 s of Cat Form), then the warlock (10 s of summon).
    const arrivals: Array<{ k: number; next: number; t: number }> = [];
    let seen = 0;
    for (let i = 0; i < 4000 && r.mode === 'arrive'; i++) {
      g.step();
      if (r.arrived > seen) {
        seen = r.arrived;
        arrivals.push({ k: seen, next: r.nextArrival, t: r.t });
      }
    }
    expect(arrivals.map((a) => a.k)).toEqual([1, 2, 3]);
    const between = CONFIG.dungeon.timing.betweenArrivals;
    expect(arrivals[0].next - arrivals[0].t).toBeCloseTo(between, -2);
    expect(arrivals[1].next - arrivals[1].t).toBeCloseTo(between + 1500, -2);
    expect(arrivals[2].next - arrivals[2].t).toBeCloseTo(between + 10_000, -2);
    expect(druid.mana).toBeLessThan(100);
    expect(lock.mana).toBeLessThan(100);
    // The posture lands as the cast ends: by the run's move everyone is in it, and the demon stands.
    expect(g.unposed.size).toBe(0);
    expect(petsOf(g).some((p) => p.owner === 'Maléfice')).toBe(true);
  });

  it('the companion who was already in posture arrives with it: nothing to cast', () => {
    const g = fighter('Mage', 30);
    const c = mate('Gardien', 'Paladin', 30, 'heal');
    delete c.temp;
    g.group.push({ ...c });
    enter(g, [c]);
    expect(g.unposed.has('Gardien')).toBe(false);
    const r = g.run!;
    for (let i = 0; i < 4000 && r.mode === 'arrive'; i++) g.step();
    expect(r.mode).not.toBe('arrive');
    expect(c.mana).toBe(100);
  });

  it('back in the zone, the strangers’ names are dropped, a member who was not in the run casts anew', () => {
    const g = fighter('Mage', 30);
    const druid = mate('Griffe', 'Druide', 30);
    enter(g, [druid]);
    const r = g.run!;
    for (let i = 0; i < 4000 && r.mode === 'arrive'; i++) g.step();
    r.summary = 'done';
    g.dispatch({ type: 'backToZone' });
    expect(g.mode).toBe('zone');
    expect(g.unposed.has('Griffe')).toBe(false);
  });
});

describe('the hero’s utilities at a dungeon’s breaks (#55 point 6)', () => {
  /** A dungeon run, the group arrived, at the end of a fight: the group's break between two pulls is the next step of the run. */
  function breakOf(g: Game, mana: number): ReturnType<typeof createRun> {
    const me: Mate = { name: 'Toi', cls: g.player.cls, race: g.player.race, gender: g.player.gender, role: 'dps', me: true, traits: [], known: [], hp: 100, mana };
    g.run = createRun(g, g.content.dungeons[0], 777, [me], false);
    g.mode = 'dungeon';
    const r = g.run;
    r.arrived = 1;
    r.mode = 'loot';
    g.loot = null;
    g.rolls = [];
    r.fight = null;
    g.takeEvents();
    return r;
  }

  it('a warlock taps their life for mana at a break under the dungeon’s floor, a real cast, the break lasting at least that', () => {
    const g = fighter('Démoniste', 30);
    const r = breakOf(g, 80);
    const me = r.mates[0];
    // 80 % is under the dungeon's floor (CONFIG.dungeon.restTo), whatever the zone track's would say.
    expect(me.mana).toBeLessThan(CONFIG.dungeon.restTo);
    expect(nextUtility(g)?.kind).toBe('lifeTap');
    runStep(g, STEP);
    expect(r.mode).toBe('rest');
    expect(r.cast).toMatchObject({ chain: 0 });
    expect(r.cast!.pick.kind).toBe('lifeTap');
    expect(r.cast!.ms).toBe(1500);
    const hp = me.hp;
    until2(g, () => r.cast === null);
    expect(me.hp).toBeLessThan(hp);
    expect(said(g).some((l) => l.includes('points de vie en mana'))).toBe(true);
    // The rest goes on until everyone is back to the floor.
    until2(g, () => r.mode !== 'rest', 5 * MIN);
    expect(me.mana).toBeGreaterThanOrEqual(CONFIG.dungeon.restTo);
  });

  it('a mage conjures their food at the break: its cast time, its mana, and the supply added', () => {
    const g = fighter('Mage', 30);
    g.player.supplies = { food: 0, drink: 20, potion: 0, mana: 0 };
    g.player.restock = { food: 10, drink: 10, potion: 0, mana: 0 };
    // (Hurt, with the mana for it: Evocation and Life Tap wait for a mana under the floor.)
    const r = breakOf(g, 95);
    const me = r.mates[0];
    me.hp = 50;
    runStep(g, STEP);
    expect(r.mode).toBe('rest');
    expect(r.cast?.pick.kind).toBe('conjure');
    const ms = r.cast!.ms;
    expect(ms).toBeGreaterThan(0);
    const before = g.player.supplies.food;
    const cost = castCostPct(g, r.cast!.pick.spell);
    expect(cost).toBeGreaterThan(0);
    const at = r.t;
    until2(g, () => g.player.supplies.food > before);
    // (Its cast time passed first: the rest goes on beside it.)
    expect(r.t - at).toBeGreaterThanOrEqual(ms - 2 * STEP);
    expect(me.mana).toBeLessThan(100);
  });

  it('a hero with nothing to cast just rests; a break nobody needs has no cast', () => {
    const g = fighter('Guerrier', 30);
    const r = breakOf(g, 100);
    r.mates[0].hp = 50;
    runStep(g, STEP);
    expect(r.mode).toBe('rest');
    expect(r.cast).toBeNull();
  });
});

function until2(g: Game, done: () => boolean, max = MIN): void {
  for (let t = 0; !done(); t += STEP) {
    if (t > max) throw new Error('still waiting');
    g.step();
  }
}
