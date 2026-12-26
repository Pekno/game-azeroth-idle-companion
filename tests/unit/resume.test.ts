import { describe, expect, it, vi } from 'vitest';
import { trainedSave } from './helpers/content.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT } from './helpers/no-positions.ts';
import { fell, hurt } from './helpers/fight.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import type { OutingSave, SaveV4 } from '../../src/save/schema.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { outingSave } from '../../src/sim/resume.ts';
import type { QuestDef } from '../../src/content/types.ts';
import { questById } from '../../src/sim/quests.ts';
import { onlyQuest, questNamed } from './helpers/quests.ts';
import { createRun } from '../../src/sim/run.ts';
import type { ClassId } from '../../src/sim/types.ts';
import { fallenMs, ghostRunMs, landed, planQuest, townErrands, travelLegOf, type OutingNode, type QuestPlan } from '../../src/sim/zone.ts';


const off = vi.hoisted(() => ({ on: false }));
vi.mock('../../src/sim/regen.ts', async (orig) => {
  const m = await orig<typeof import('../../src/sim/regen.ts')>();
  return { ...m, walkRegen: (g: Parameters<typeof m.walkRegen>[0], ms: number) => { if (!off.on) m.walkRegen(g, ms); } };
});

/*
 * The outing goes on: back from a dungeon, the group takes up its road where it left it; a reload (the save) goes on
 * from where the group stood, with everyone's life, instead of a new outing at full life from the inn.
 */

const MIN = 60_000;
const I = CONFIG.zone.inn;

const heroGame = (seed: number, cls: ClassId = 'Druide', over: Partial<SaveV4> = {}): Game => {
  const g = new Game({ content: CONTENT, seed, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls }), ...over } });
  g.settings.invitePolicy = 'none';
  return g;
};

/** A track of `n` fights set by hand (a route has no fixed length: these tests count steps). */
const fights = (g: Game, n: number): void => {
  g.zone.track = Array.from({ length: n }, () => ({ kind: 'fight' as const }));
};

function runUntil(g: Game, done: () => boolean, max = 3 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, step ${g.zone.outing})`);
    g.step();
  }
}

/**
 * A real quest of the zone that asks kills (Elwynn's Kobold Camp Cleanup: ten Kobold Vermin), its chain done before, as the objective of a
 * track of 10: the giver at step 1, the objective at step 2, the giver again at step 3 (where the quest is handed in); it is the zone's only quest on offer (`onlyQuest`). The plan a reload makes again is the world's own.
 */
function questTrack(g: Game): QuestPlan {
  const zd = g.zoneDef();
  const def = questNamed(CONTENT, zd.id, 'Kobold Camp Cleanup');
  // (A one-kill version of it, in this file's own copy of the world: the dump's ten would send a level-1 group home for want of food before the test's point, and a reload makes the plan again from this same def.)
  def.goals = [{ kind: 'kill', target: 'npc:6@12', count: 1 }];
  const done = new Set<number>(g.player.questsDone);
  const before = (q: QuestDef): void => {
    for (const id of q.prev ?? []) {
      const e = Number(id.slice(6));
      if (done.has(e)) continue;
      done.add(e);
      const p = questById(g.content, id);
      if (p) before(p);
    }
  };
  before(def);
  g.player.questsDone = [...done].sort((a, b) => a - b);
  onlyQuest(g, def);
  const plan: QuestPlan = planQuest(g, def);
  const fights = (n: number): OutingNode[] => Array.from({ length: n }, () => ({ kind: 'fight' }));
  g.zone.track = [{ kind: 'fight' }, { kind: 'quest', plan }, { kind: 'objective', plan }, { kind: 'quest', plan }, ...fights(6)];
  return plan;
}

/** Called into a dungeon (what enterDungeon does: the Town's errands first), then out of it by the summary. */
function dungeonTrip(g: Game): void {
  townErrands(g);
  const roles = ['tank', 'heal', 'dps', 'dps'] as const;
  g.run = createRun(g, g.content.dungeons[0], 777, [meMate(g, 'heal'), ...roles.map((role) => newMember(g, g.rng.queue, role, true))], false);
  g.mode = 'dungeon';
  for (let i = 0; i < 200; i++) g.step();
  g.run.summary = 'done';
  g.dispatch({ type: 'backToZone' });
}

/** What the page does: the save written, read back (sanitized), and a new session started from it. */
const saveOf = (g: Game): SaveV4 => sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player, outingSave(g)))), defaultSave(CONTENT), CONTENT);
const reload = (g: Game, seed = 99): Game => new Game({ content: CONTENT, seed, save: saveOf(g) });

/** The track as it reads: kinds, quests by name and target, rares, flags. */
const shape = (track: OutingNode[]) => track.map((n) => [n.kind, n.plan?.name, n.plan?.quest, n.mob?.id, !!n.done, !!n.failed, !!n.ready]);

describe('back from a dungeon', () => {
  it('the same road, from the step reached, with the quest in hand; the fight under way starts over', () => {
    const g = heroGame(4);
    const plan = questTrack(g);
    runUntil(g, () => g.zone.phase === 'fight' && g.zone.outing === 2 && g.zone.fight!.t > 500);
    const { track, task } = g.zone;
    expect(task?.plan).toBe(plan);
    const quests = g.player.questsDone.length;
    dungeonTrip(g);
    expect(g.mode).toBe('zone');
    expect(g.zone).toMatchObject({ phase: 'wait', outing: 2, fight: null });
    expect(g.zone.track).toBe(track);
    expect(g.zone.task).toBe(task);
    expect(g.group[0].hp).toBe(100);
    // The objective is fought again, and the quest is done there.
    runUntil(g, () => g.zone.outing === 4);
    expect(track[2].done).toBe(true);
    expect(g.player.questsDone).toHaveLength(quests + 1);
  });

  it('the hearthstone asked before the run still takes the group home, from that step', () => {
    const g = heroGame(5);
    fights(g, 10);
    runUntil(g, () => g.zone.phase === 'fight' && g.zone.outing > 0);
    const at = g.zone.outing;
    g.dispatch({ type: 'hearth' });
    dungeonTrip(g);
    expect(g.zone).toMatchObject({ hearth: true, outing: at });
    runUntil(g, () => g.zone.phase === 'inn');
    expect(g.zone.outing).toBe(at);
  });

  it('called in on the way to the Town: its errands done then, the night is over, a new outing', () => {
    const g = heroGame(6);
    runUntil(g, () => g.zone.outing === 2 && g.zone.phase === 'wait');
    g.dispatch({ type: 'hearth' });
    runUntil(g, () => g.zone.phase === 'inn');
    const track = g.zone.track;
    dungeonTrip(g);
    expect(g.zone).toMatchObject({ phase: 'wait', outing: 0, task: null, hearth: false });
    expect(g.zone.track).not.toBe(track);
  });
});

/** Runs `body` with the walks' regeneration off: a test that needs a hurt group at a step. */
function withoutRegen(body: () => void): void {
  off.on = true;
  try {
    body();
  } finally {
    off.on = false;
  }
}

describe('a reload', () => {
  it('goes on with the same road, the step reached and the quest in hand, at the life the group had', () => withoutRegen(() => {
    const g = heroGame(4);
    const plan = questTrack(g);
    runUntil(g, () => g.zone.phase === 'fight' && g.zone.outing === 2 && g.group[0].hp < 100);
    const hp = g.group[0].hp;
    const mana = g.group[0].mana;
    const again = reload(g);
    const z = again.zone;
    expect(z).toMatchObject({ phase: 'wait', outing: 2, fight: null });
    expect(shape(z.track)).toEqual(shape(g.zone.track));
    // A giver, its objective and the quest in hand are one plan again.
    expect(z.track[1].plan).toBe(z.track[2].plan);
    expect(z.task?.plan).toBe(z.track[2].plan);
    expect(z.task?.plan).toMatchObject({ name: plan.name, quest: plan.quest, goals: plan.goals, names: plan.names });
    expect(again.group[0].hp).toBeCloseTo(hp, 1);
    expect(again.group[0].mana).toBeCloseTo(mana, 1);
    // The objective is fought again from there, and the quest is done.
    const quests = again.player.questsDone.length;
    runUntil(again, () => again.zone.outing === 4);
    expect(again.player.questsDone).toHaveLength(quests + 1);
  }));

  it('heals no one: a hurt hero comes back hurt, and the far steps stay far', () => {
    const g = heroGame(7, 'Guerrier', {});
    fights(g, 20);
    runUntil(g, () => g.zone.outing === 6 && g.zone.phase === 'wait');
    g.group[0].hp = 31;
    const again = reload(g);
    expect(again.group[0].hp).toBe(31);
    expect(again.zone.outing).toBe(6);
    expect(again.zone.track).toHaveLength(20);
  });

  it('at a meal: it goes on, with what was eaten, no second food', () => withoutRegen(() => {
    const g = heroGame(8);
    runUntil(g, () => g.zone.phase === 'wait' && g.zone.outing === 1);
    const meals = (x: Game) => x.zone.track.map((n) => n.meals ?? 0);
    const before = meals(g).reduce((a, b) => a + b);
    g.group[0].hp = 20;
    runUntil(g, () => g.zone.phase === 'rest');
    // (A healing druid mends itself in the fight: the meal is the drink's, when the mana is what is short.)
    expect(g.zone.meal.food.left + g.zone.meal.drink.left).toBeGreaterThan(0);
    // The meal counts on the step the group is heading to (the outing bar's mark), once.
    expect(meals(g).reduce((a, b) => a + b)).toBe(before + 1);
    expect(g.zone.track[g.zone.outing].meals).toBeGreaterThan(0);
    const food = g.player.supplies.food;
    const again = reload(g);
    expect(meals(again)).toEqual(meals(g));
    // What the food still has to give back, and how fast.
    expect(again.zone.phase).toBe('rest');
    expect(again.zone.meal.food.left).toBeCloseTo(g.zone.meal.food.left, 1);
    expect(again.zone.meal.food.rate).toBeCloseTo(g.zone.meal.food.rate, 1);
    expect(again.player.supplies.food).toBe(food);
    expect(again.group[0].hp).toBeLessThan(100);
    runUntil(again, () => again.zone.phase !== 'rest');
    expect(again.player.supplies.food).toBe(food);
  }));

  it('as a ghost: the run back to the body goes on, the death already paid', () => {
    const g = heroGame(9);
    questTrack(g);
    runUntil(g, () => g.zone.phase === 'fight' && g.zone.outing === 2);
    hurt(g, g.group[0], 0.01);
    runUntil(g, () => g.zone.phase === 'dead');
    for (let i = 0; i < 100; i++) g.step();
    const t = g.zone.t;
    const dur = g.player.equipment.weapon!.dur;
    const again = reload(g);
    expect(again.zone).toMatchObject({ phase: 'dead', outing: 2 });
    expect(again.zone.t).toBe(t);
    expect(again.group[0].hp).toBe(0);
    expect(again.player.equipment.weapon!.dur).toBe(dur);
    runUntil(again, () => again.zone.phase !== 'dead', ghostRunMs(again) - t + 1000);
    expect(again.group[0].hp).toBeGreaterThan(0);
  });

  it('a fallen member: the wait goes on with the pile still held, then the loot opens', () => {
    const g = heroGame(9, 'Druide');
    const tank = { ...newMember(g, g.rng.zone, 'tank', true), temp: true, questsLeft: 9, traits: [] };
    g.group.push(tank);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    runUntil(g, () => g.zone.phase === 'fight' && g.zone.outing === 2);
    const f = g.zone.fight!;
    f.mob = { ...f.mob!, gold: [50, 50] };
    // The hero (a healer, but down: nobody to resurrect them) falls in a fight the tank wins.
    fell(g, g.group[0]);
    // The hero lies in the popup's mourn first; they let go of the body, and the ghost run is the wait.
    runUntil(g, () => g.zone.phase === 'mourn');
    expect(g.dispatch({ type: 'releaseSpirit' })).toBe(true);
    for (let i = 0; i < 20; i++) g.step();
    expect(g.zone.phase).toBe('fallen');
    expect(g.loot?.held).toBe(true);
    const t = g.zone.t;
    const again = reload(g);
    expect(again.zone).toMatchObject({ phase: 'fallen', outing: 3 });
    expect(again.zone.t).toBe(t);
    expect(again.group[0].hp).toBe(0);
    expect(again.loot).toMatchObject({ held: true, name: f.name });
    for (let i = 0; i < 20; i++) again.step();
    expect(again.loot!.t).toBe(0);
    // With the hero down and no partner healer, the ghost run is the wait.
    expect(fallenMs(again)).toBe(ghostRunMs(again));
    runUntil(again, () => again.zone.phase !== 'fallen', ghostRunMs(again));
    expect(again.zone.phase).toBe('loot');
    expect(again.loot!.held).toBe(false);
    expect(again.group[0].hp).toBe(CONFIG.zone.death.rezAt);
  });

  it('in the mourn: the countdown goes on from where it was, with the recap; past its end, the first tick releases', () => {
    const g = heroGame(9);
    questTrack(g);
    runUntil(g, () => g.zone.phase === 'fight' && g.zone.outing === 2);
    hurt(g, g.group[0], 0.01);
    runUntil(g, () => g.zone.phase === 'mourn');
    g.deathRecap = { max: 100, hits: [{ ago: 0, by: 'Loup', spell: '', amount: 30, over: 5, left: 0 }] };
    g.zone.t = 5000;
    const again = reload(g);
    expect(again.zone).toMatchObject({ phase: 'mourn', outing: 2, t: 5000 });
    expect(again.group[0].hp).toBe(0);
    expect(again.deathRecap).toEqual(g.deathRecap);
    // The countdown's end is game time: a save taken past it releases on the first tick.
    g.zone.t = CONFIG.zone.death.lieMs + CONFIG.zone.death.releaseMs;
    const late = reload(g);
    expect(late.zone.phase).toBe('mourn');
    late.step();
    expect(late.zone.phase).toBe('dead');
  });

  it('a fallen hero who let go of the body keeps out of the rez across a reload', () => {
    const g = heroGame(9, 'Druide');
    const heal = { ...newMember(g, g.rng.zone, 'heal', true), cls: 'Prêtre' as const, level: 12, temp: true, questsLeft: 9, traits: [] };
    const tank = { ...newMember(g, g.rng.zone, 'tank', true), temp: true, questsLeft: 9, traits: [] };
    g.group.push(heal, tank);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    runUntil(g, () => g.zone.phase === 'fight' && g.zone.outing === 2);
    fell(g, g.group[0]);
    runUntil(g, () => g.zone.phase === 'fallen');
    expect(g.dispatch({ type: 'releaseSpirit' })).toBe(true);
    expect(g.zone.released).toBe(true);
    const saved = outingSave(g);
    expect(saved.released).toBe(true);
    const again = reload(g);
    expect(again.zone).toMatchObject({ phase: 'fallen', released: true });
  });

  it('a companion saved at 0 life (a save after a fall mid-fight) comes back at rezAt on the road', () => {
    const g = heroGame(9, 'Mage');
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    runUntil(g, () => g.zone.phase === 'fight');
    g.group[0].hp = 0;
    g.group[0].mana = 0;
    expect(outingSave(g).state).toBe('road');
    const again = reload(g);
    expect(again.group[0].hp).toBe(CONFIG.zone.death.rezAt);
    expect(again.group[0].mana).toBe(CONFIG.zone.death.rezAt);
    runUntil(again, () => again.zone.phase !== 'wait');
  });

  it('on the way home: the night goes on, then a new outing at full life', () => {
    const g = heroGame(10);
    runUntil(g, () => g.zone.outing === 2 && g.zone.phase === 'wait');
    g.dispatch({ type: 'hearth' });
    runUntil(g, () => g.zone.phase === 'inn' && g.zone.t > I.hearthMs);
    const again = reload(g);
    expect(again.zone.phase).toBe('inn');
    expect(again.zone.t).toBe(g.zone.t);
    runUntil(again, () => again.zone.phase === 'wait');
    expect(again.zone.outing).toBe(0);
    expect(again.group[0].hp).toBe(100);
  });

  it('on the road to another zone: the trip goes on', () => {
    const g = heroGame(11);
    g.dispatch({ type: 'travel', zoneId: 'zone:40' });
    runUntil(g, () => g.zone.phase === 'travel');
    for (let i = 0; i < 100; i++) g.step();
    const again = reload(g);
    expect(again.zone).toMatchObject({ phase: 'travel', travel: { to: 'zone:40' } });
    runUntil(again, () => again.zone.phase !== 'travel');
    expect(again.player.zone).toBe('zone:40');
  });

  it('the trip is saved as it is asked and as it sets off, not only at the landing', () => {
    const g = heroGame(11);
    runUntil(g, () => g.zone.phase === 'fight');
    g.takeChanges();
    // Asked during a fight: it waits, saved.
    g.dispatch({ type: 'travel', zoneId: 'zone:40' });
    expect(g.takeChanges().has('save')).toBe(true);
    expect(saveOf(g).outing).toMatchObject({ state: 'road', travel: { to: 'zone:40' } });
    // Sets off: saved on that tick, the flight from its start (the page's last save would be the road before it).
    for (let t = 0; g.zone.phase !== 'travel'; t += CONFIG.tickMs) {
      if (t > 3 * MIN) throw new Error('never set off');
      g.takeChanges();
      g.step();
    }
    expect(g.takeChanges().has('save')).toBe(true);
    const again = reload(g);
    expect(again.zone).toMatchObject({ phase: 'travel', travel: { to: 'zone:40' } });
    runUntil(again, () => again.zone.phase !== 'travel');
    expect(again.player.zone).toBe('zone:40');
    // « Rester ici » before it sets off: saved too.
    const h = heroGame(11);
    runUntil(h, () => h.zone.phase === 'fight');
    h.dispatch({ type: 'travel', zoneId: 'zone:40' });
    h.takeChanges();
    h.dispatch({ type: 'travel', zoneId: h.player.zone });
    expect(h.takeChanges().has('save')).toBe(true);
    expect(saveOf(h).outing?.travel).toBeNull();
  });

  it('a reload during the landing goes on: at the destination’s Town, the new outing kept, then the walk in', () => {
    const g = heroGame(11);
    g.dispatch({ type: 'travel', zoneId: 'zone:40' });
    runUntil(g, () => landed(g));
    for (let i = 0; i < 20; i++) g.step();
    expect(g.zone.shop).toBeNull();
    const again = reload(g);
    expect(again.player.zone).toBe('zone:40');
    expect(again.zone).toMatchObject({ phase: 'travel', travel: { to: 'zone:40' }, t: g.zone.t, shopDone: false });
    expect(landed(again)).toBe(true);
    expect(travelLegOf(again).leg).toBe('land');
    // The landing rolled the new zone's outing: the save has it.
    expect(shape(again.zone.track)).toEqual(shape(g.zone.track));
    runUntil(again, () => again.zone.phase === 'wait');
    expect(again.zone).toMatchObject({ outing: 0, travel: null });
    expect(again.player.zone).toBe('zone:40');
    // A trip asked to the zone the hero is in, on the road, has nothing left to do.
    const out = saveOf(again);
    const stay = new Game({ content: CONTENT, seed: 3, save: { ...out, outing: { ...out.outing!, travel: { to: 'zone:40' } } } });
    expect(stay.zone).toMatchObject({ phase: 'wait', travel: null });
  });

  it('a reload with the arrival window open opens it again, the flight waiting for it', () => {
    const g = heroGame(11);
    g.dispatch({ type: 'travel', zoneId: 'zone:40' });
    runUntil(g, () => !!g.zone.shop);
    const t = g.zone.t;
    const again = reload(g);
    expect(again.zone).toMatchObject({ phase: 'travel', travel: { to: 'zone:40' }, t, shopDone: false, shop: null });
    again.takeEvents();
    again.step();
    expect(again.zone.shop).not.toBeNull();
    expect(again.zone.shopDone).toBe(true);
    expect(again.takeEvents().map((e) => e.type)).toEqual(expect.arrayContaining(['errands', 'shop']));
    const frozen = again.zone.t;
    expect(frozen - t).toBeLessThanOrEqual(CONFIG.tickMs);
    for (let i = 0; i < 50; i++) again.step();
    expect(again.zone.t).toBe(frozen);
    expect(again.zone.shop).not.toBeNull();
    // Left: the walk into the zone, then the road.
    again.dispatch({ type: 'closeShop' });
    runUntil(again, () => again.zone.phase === 'wait');
    expect(again.zone).toMatchObject({ travel: null, outing: 0 });
  });

  it('a track whose quests the zone no longer has: a new outing, the life still kept', () => {
    const g = heroGame(4);
    questTrack(g);
    runUntil(g, () => g.zone.outing === 2 && g.zone.phase === 'fight');
    g.group[0].hp = 44;
    const save = saveOf(g);
    const out = save.outing!;
    const again = new Game({ content: CONTENT, seed: 3, save: { ...save, outing: { ...out, plans: out.plans.map((p) => ({ ...p, quest: 99_998 })) } } });
    expect(again.zone).toMatchObject({ outing: 0, task: null, phase: 'wait' });
    expect(again.group[0].hp).toBe(44);
  });

  it('at a node step: the track keeps its node, the step starts over', () => {
    const g = heroGame(5, 'Druide', { zone: 'zone:12', professions: { mining: { skill: 1, max: 75 } } });
    const copper = g.zoneDef().nodes.find((n) => n.id === 'node:1731@12')!;
    g.zone.track = [{ kind: 'fight' }, { kind: 'node', node: copper }, { kind: 'fight' }];
    g.zone.outing = 1;
    runUntil(g, () => g.zone.phase === 'cast');
    expect(g.zone.cast?.why).toBe('gather');
    const save = saveOf(g);
    expect(save.outing!.track[1]).toMatchObject({ kind: 'node', node: 'node:1731@12' });
    const again = reload(g);
    expect(again.zone.track[1].node).toBe(copper);
    // The gathering under way is dropped: the step is not counted, and starts over.
    expect(again.zone).toMatchObject({ outing: 1, phase: 'wait', cast: null });
    runUntil(again, () => again.zone.phase === 'cast');
    expect(again.zone.cast).toMatchObject({ why: 'gather', spell: 2575 });
  });

  it('with a node pile open: the pile comes back, named after the node, and the step stays counted', () => {
    const g = heroGame(5, 'Druide', { zone: 'zone:12', professions: { mining: { skill: 1, max: 75 } } });
    const copper = g.zoneDef().nodes.find((n) => n.id === 'node:1731@12')!;
    g.zone.track = [{ kind: 'node', node: copper }, { kind: 'fight' }, { kind: 'fight' }];
    g.zone.outing = 0;
    runUntil(g, () => g.zone.phase === 'loot');
    expect(g.loot).toMatchObject({ src: 'node', name: 'Copper Vein' });
    const again = reload(g);
    expect(again.zone).toMatchObject({ phase: 'loot', outing: 1 });
    expect(again.loot).toMatchObject({ src: 'node', name: 'Copper Vein' });
    const names = (rows: NonNullable<typeof g.loot>['rows']) => rows.map((r) => (r.kind === 'coins' ? r.copper : `${r.it.name}×${r.count}`));
    expect(names(again.loot!.rows)).toEqual(names(g.loot!.rows));
  });

  it('a node the zone lost: a new outing', () => {
    const g = heroGame(5, 'Druide', { zone: 'zone:12' });
    const copper = g.zoneDef().nodes.find((n) => n.id === 'node:1731@12')!;
    g.zone.track = [{ kind: 'fight' }, { kind: 'node', node: copper }, { kind: 'fight' }];
    g.zone.outing = 1;
    const save = saveOf(g);
    const out = save.outing!;
    const again = new Game({ content: CONTENT, seed: 3, save: { ...save, outing: { ...out, track: out.track.map((n) => (n.kind === 'node' ? { ...n, node: 'node:gone@12' } : n)) } } });
    expect(again.zone).toMatchObject({ outing: 0, phase: 'wait' });
  });

  it('a session started from a save with an outing replays', () => {
    const g = heroGame(12);
    fights(g, 10);
    // The first fight from the 4th step on.
    const at = g.zone.track.findIndex((n, i) => i >= 3 && n.kind === 'fight');
    runUntil(g, () => g.zone.outing === at && g.zone.phase === 'fight');
    const save = saveOf(g);
    const live = new Game({ content: CONTENT, seed: 21, save });
    live.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    simulate(live, MIN);
    live.dispatch({ type: 'hearth' });
    simulate(live, MIN);
    expect(fingerprint(replay({ seed: 21, content: CONTENT, save }, live.journal, live.tick))).toBe(fingerprint(live));
  });
});

describe('the outing in the save', () => {
  it('none in an older save, garbage or a broken track: a new outing', () => {
    const base = toSave(heroGame(1).player);
    expect(base.outing).toBeNull();
    const d = defaultSave(CONTENT);
    for (const outing of [undefined, 3, 'x', {}, { zone: 'zone:12', route: true, track: [] }, { zone: 'zone:12', route: true, plans: [], track: [{ kind: 'quest', plan: 0 }] }, { zone: 'zone:12', route: true, track: [{ kind: 'boss' }] }]) {
      expect(sanitizeV4({ ...base, outing }, d).outing).toBeNull();
    }
  });

  it('keeps its shape: nodes at most 64, the step on the track, life 0..100, a known state', () => {
    const g = heroGame(2);
    const out: OutingSave = outingSave(g);
    const raw = { ...out, track: Array.from({ length: 99 }, () => ({ kind: 'fight', done: 'yes' })), plans: [], at: 500, state: 'asleep', t: -5, task: { plan: 0 }, life: [{ name: 'Toi', hp: 900, mana: -3 }, { hp: 5 }] };
    const s = sanitizeV4({ ...toSave(g.player), outing: raw }, defaultSave(CONTENT)).outing!;
    expect(s.track).toHaveLength(64);
    expect(s.track[0]).toEqual({ kind: 'fight' });
    expect(s).toMatchObject({ at: 64, state: 'road', t: 0, log: [], life: [{ name: 'Toi', hp: 100, mana: 0 }], loot: null });
    // At a corpse (the loot window's state, 2026-10-24): its pile, sanitized (sim/loot-window.ts; loot-window.test.ts).
    expect(out.loot).toBeNull();
    const pile = { name: 'Loup', src: 'kill', rows: [{ kind: 'coins', copper: 12 }, { kind: 'item', it: { name: 'Croc', quality: 'gray', kind: 'junk', use: [], level: 0, price: 3, stats: [] }, count: 2 }] };
    const at = sanitizeV4({ ...toSave(g.player), outing: { ...out, state: 'loot', t: 900, loot: pile } }, defaultSave(CONTENT)).outing!;
    expect(at).toMatchObject({ state: 'loot', t: 900, loot: { name: 'Loup', src: 'kill', rows: [{ kind: 'coins', copper: 12 }, { kind: 'item', count: 2 }] } });
    // A fallen member's wait (a resurrection or a ghost run) is a state of its own, with the pile held on the corpse.
    const fallen = sanitizeV4({ ...toSave(g.player), outing: { ...out, state: 'fallen', t: 700, loot: pile } }, defaultSave(CONTENT)).outing!;
    expect(fallen).toMatchObject({ state: 'fallen', t: 700, loot: { name: 'Loup' } });
  });
});
