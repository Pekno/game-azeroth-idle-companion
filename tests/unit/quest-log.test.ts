import { describe, expect, it } from 'vitest';
import { trainedSave } from './helpers/content.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT } from './helpers/no-positions.ts';
import { dollOf } from './helpers/gear.ts';
import { holdTask, killDef, killPlan, normalMob, onlyQuest, questNamed, taskOf } from './helpers/quests.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { questChoiceV4 } from '../../src/save/sanitize/quests.ts';
import type { SaveV4 } from '../../src/save/schema.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { autopilot, fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { bagFull, bagPut, defaultSave } from '../../src/sim/player.ts';
import { takeBlock } from '../../src/sim/quest-items.ts';
import { questEntry, questGrey, questWanted, questsAnyReady, questsReady } from '../../src/sim/quests.ts';
import { outingSave } from '../../src/sim/resume.ts';
import type { ClassId } from '../../src/sim/types.ts';
import { eliteMob } from './helpers/quests.ts';
import { logExpire, logWork, logWorkable, skulled } from '../../src/sim/zone/log.ts';
import { suggestZone } from '../../src/sim/zone.ts';
import { giveUp, logFull, logReady, nextOffer, planQuest, type OutingNode, type ZoneTask } from '../../src/sim/zone.ts';


/*
 * The quest log (issue #24, 2026-12-06): up to CONFIG.zone.quest.logMax quests held across outings, nights, dungeons and reloads; a giver offers every
 * open quest the log doesn't hold, an objective step works the first quest of the zone not met, kills and drops count for all of them, the ready
 * ones are handed in together at the next giver (or the outing's end), and the player can skip a quest or take one back (two journaled commands).
 */

const MIN = 60_000;
const ELWYNN = 'zone:12';
const WESTFALL = 'zone:40';
const MAX = CONFIG.zone.quest.logMax;

/** A hero of `cls` at `level` in `zone`, in a doll of blues (the engine's fights are the monsters' own), alone. */
function hero(seed: number, level: number, zone = ELWYNN, cls: ClassId = 'Guerrier', over: Partial<SaveV4> = {}): Game {
  const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls }), zone, level, equipment: dollOf(CONTENT, cls, level, 'blue'), ...over };
  const g = new Game({ seed, content: CONTENT, save });
  g.settings.invitePolicy = 'none';
  return g;
}

const fights = (n: number): OutingNode[] => Array.from({ length: n }, () => ({ kind: 'fight' as const }));
const lay = (g: Game, track: OutingNode[], outing = 0): void => void Object.assign(g.zone, { track, outing, task: null, phase: 'wait', t: 0, event: null });

function runUntil(g: Game, done: () => boolean, max = 10 * MIN, pilot = { quests: 'now' as const, loot: 'take' as const }): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, step ${g.zone.outing}/${g.zone.track.length}, event ${g.zone.event?.kind}, log ${g.zone.log.length})`);
    autopilot(g, pilot);
    g.step();
  }
}

/** A task of a made-up kill quest of the zone, in the log (as a test that sets the log by hand does). */
const killTask = (g: Game, name: string, count = 1, over: Partial<ZoneTask> = {}): ZoneTask =>
  holdTask(g, taskOf(killPlan(g, normalMob(g.zoneDef()), count, name), [], { ready: false, ...over }), false);

const saveOf = (g: Game): SaveV4 => sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player, outingSave(g)))), defaultSave(CONTENT), CONTENT);
const reload = (g: Game, seed = 99): Game => {
  const back = new Game({ seed, content: CONTENT, save: saveOf(g) });
  back.settings.invitePolicy = 'none';
  return back;
};

describe('rule 2: a giver offers every open quest the log does not hold', () => {
  it('one giver step fills the log with the zone\'s open quests, each through an offer frame, in the zone\'s order', () => {
    const g = hero(1, 8);
    const open = questsReady(g, g.zoneDef());
    expect(open.length).toBeGreaterThan(3);
    lay(g, [{ kind: 'quest' }, ...fights(3)]);
    runUntil(g, () => g.zone.outing >= 1 && g.zone.phase !== 'event', 3 * MIN);
    // (Each quest of the zone is in the log, or put off for want of a cell or the gold of its cost: the frames offered the whole list, in its order.)
    const taken = g.zone.log.map((t) => t.plan.quest);
    const off = g.player.questsLater;
    expect(taken.length + off.length).toBe(Math.min(open.length, MAX));
    expect([...taken, ...off].sort((x, y) => x - y)).toEqual(open.slice(0, MAX).map(questEntry).sort((x, y) => x - y));
    expect(taken).toEqual(open.map(questEntry).filter((e) => taken.includes(e)));
    expect(g.zone.tally.hubs).toBe(1);
  });

  it('plays an offer frame for each quest (questOffer), and the frame\'s plan is the quest offered', () => {
    const g = hero(2, 8);
    lay(g, [{ kind: 'quest' }, ...fights(3)]);
    const offered: number[] = [];
    let frame: unknown = null;
    for (let t = 0; t < 2 * MIN && g.zone.outing < 1; t += CONFIG.tickMs) {
      autopilot(g, { quests: 'now' });
      g.step();
      const ev = g.zone.event;
      if (ev && ev !== frame && ev.kind === 'offer') offered.push(ev.plan!.quest);
      frame = ev;
    }
    expect(offered.length).toBeGreaterThan(1);
    expect(new Set(offered).size).toBe(offered.length);
    expect(offered).toEqual(questsReady(hero(2, 8), g.zoneDef()).map(questEntry).slice(0, offered.length));
    expect(g.zone.log.map((t) => t.plan.quest)).toEqual(offered.filter((e) => !g.player.questsLater.includes(e)));
  });

  it("stops when the log is full of the zone's own quests", () => {
    const g = hero(3, 8);
    for (let i = 0; i < MAX; i++) killTask(g, `Essai ${i}`);
    expect(logFull(g)).toBe(true);
    expect(nextOffer(g, { kind: 'quest' })).toBeNull();
    lay(g, [{ kind: 'quest' }, ...fights(2)]);
    runUntil(g, () => g.zone.outing >= 1, 3 * MIN);
    expect(g.zone.log).toHaveLength(MAX);
    expect(g.zone.tally.hubs).toBe(0);
  });

  it('takeBlock still puts a quest off: a full bag leaves it out of the log, and it waits (questsLater)', () => {
    const g = hero(4, 8);
    const def = questNamed(CONTENT, ELWYNN, 'Wolves Across the Border');
    onlyQuest(g, def);
    while (!bagFull(g)) bagPut(g, { name: `Anneau ${g.player.bag.length}`, quality: 'green', kind: 'ring', slot: 'ring', use: ['Guerrier'], level: 40, req: 40, price: 1, stats: [{ stat: 'Force', v: 9 }] }, 1, true);
    expect(takeBlock(g, def)).toMatch(/sac est plein/);
    lay(g, [{ kind: 'quest' }, ...fights(2)]);
    runUntil(g, () => g.zone.outing >= 1, 3 * MIN);
    expect(g.player.questsLater).toContain(questEntry(def));
    expect(g.zone.log).toEqual([]);
  });
});

describe('rule 3: open-ness is judged per quest', () => {
  it('questsAnyReady is questsReady non-empty, for every level of several zones', () => {
    for (const zoneId of [ELWYNN, WESTFALL, 'zone:14', 'zone:16']) {
      for (let level = 1; level <= 60; level += 3) {
        const g = hero(5, level, zoneId, 'Guerrier', { zone: zoneId });
        const zd = g.zoneDef();
        if (zd.id !== zoneId) continue;
        expect(questsAnyReady(g, zd), `${zoneId} at ${level}`).toBe(questsReady(g, zd).length > 0);
      }
    }
  });

  it('a quest after a chain\'s next part is open while that part is not: no prefix of the list cuts the others', () => {
    const g = hero(6, 12);
    const zd = g.zoneDef();
    const all = zd.quests;
    const chained = all.find((q) => q.prev?.length && !all.some((x) => x.id === q.prev![0] && x === q));
    expect(chained).toBeDefined();
    const ready = questsReady(g, zd);
    expect(ready).not.toContain(chained!);
    // A later quest of the list is on offer though a quest before it in the list is not.
    const firstShut = all.findIndex((q) => !ready.includes(q) && !g.player.questsDone.includes(questEntry(q)));
    expect(all.slice(firstShut + 1).some((q) => ready.includes(q))).toBe(true);
  });
});

describe('rule 4: a grey quest is not taken by itself, and can be taken by hand', () => {
  it('at level 60 no quest of Elwynn is offered; « Reprendre » (takeQuestBack) puts one back on offer', () => {
    const g = hero(7, 60);
    const zd = g.zoneDef();
    expect(questsReady(g, zd)).toEqual([]);
    expect(questsAnyReady(g, zd)).toBe(false);
    const q = zd.quests.find((x) => !x.prev?.length && !x.minRep && questGrey(g, x, zd))!;
    const entry = questEntry(q);
    expect(questWanted(g, q, zd)).toBe(false);
    expect(g.dispatch({ type: 'takeQuestBack', quest: entry })).toBe(true);
    expect(g.player.questChoice[entry]).toBe('take');
    expect(questWanted(g, q, zd)).toBe(true);
    expect(questsReady(g, zd)).toContain(q);
    // Asked twice, or for a quest that is not grey, nothing.
    expect(g.dispatch({ type: 'takeQuestBack', quest: entry })).toBe(false);
    const g2 = hero(7, 3);
    const fair = questsReady(g2, g2.zoneDef())[0];
    expect(g2.dispatch({ type: 'takeQuestBack', quest: questEntry(fair) })).toBe(false);
  });

  it('a quest turns grey with the hero\'s level, the quest in the log stays held (it is taken, not wanted again)', () => {
    const g = hero(8, 8);
    const zd = g.zoneDef();
    const q = questsReady(g, zd)[0];
    const t = holdTask(g, taskOf(planQuest(g, q, zd)), false);
    g.player.level = 60;
    expect(questGrey(g, q, zd)).toBe(true);
    expect(questWanted(g, q, zd)).toBe(true);
    expect(g.zone.log).toContain(t);
  });
});

describe('rule 5: an objective step works the first unfinished quest of the zone; kills count for all', () => {
  it('two quests that hunt the same monster are both counted by one kill, and the shared kill is tallied', () => {
    const g = hero(9, 8);
    const zd = g.zoneDef();
    const mob = normalMob(zd);
    const a = holdTask(g, taskOf(killPlan(g, mob, 3, 'Premiere'), [], { ready: false }), false);
    const b = holdTask(g, taskOf(killPlan(g, mob, 3, 'Seconde'), [], { ready: false }), false);
    lay(g, [{ kind: 'objective', plan: a.plan }, ...fights(2)]);
    runUntil(g, () => a.got[0] >= 1, 5 * MIN);
    expect(b.got[0]).toBe(a.got[0]);
    expect(g.zone.tally.shared).toBeGreaterThan(0);
    expect(g.zone.tally.credited).toBeGreaterThanOrEqual(g.zone.tally.shared);
  });

  it('the step works the first quest of the zone not met, in log order; one of another zone is left alone', () => {
    const g = hero(10, 8);
    // (A quest of Westfall, hunting Westfall's monsters: this zone's kills never count for it.)
    const far = holdTask(g, taskOf(killPlan(g, normalMob(CONTENT.zones.find((z) => z.id === WESTFALL)!), 1, 'Loin'), [], { ready: false, zone: WESTFALL }), false);
    const first = killTask(g, 'Premiere', 1);
    const second = killTask(g, 'Seconde', 1);
    lay(g, [{ kind: 'objective' }, { kind: 'objective' }, ...fights(2)]);
    runUntil(g, () => g.zone.task !== null, MIN);
    expect(g.zone.task).toBe(first);
    expect(g.zone.track[0].plan).toBe(first.plan);
    runUntil(g, () => g.zone.outing === 1 && g.zone.task === second || g.zone.outing > 1, 5 * MIN);
    expect(first.done).toBe(true);
    expect(far.done).toBeFalsy();
    expect(far.got[0]).toBe(0);
  });

  it('an objective step with nothing to work is passed at once', () => {
    const g = hero(11, 8);
    lay(g, [{ kind: 'objective' }, ...fights(2)]);
    runUntil(g, () => g.zone.outing >= 1, MIN);
    expect(g.zone.log).toEqual([]);
    expect(g.zone.task).toBeNull();
  });
});

describe('rule 6: ready quests are handed in together at the next giver, before the new offers', () => {
  it('two ready quests: two reward frames in a row, then the follow-up offers; the log is emptied of them', () => {
    const g = hero(12, 8);
    const a = holdTask(g, taskOf(killPlan(g, normalMob(g.zoneDef()), 1, 'Premiere'), [], { done: true }), false);
    const b = holdTask(g, taskOf(killPlan(g, normalMob(g.zoneDef()), 1, 'Seconde'), [], { done: true }), false);
    expect(logReady(g)).toEqual([a, b]);
    // (Nothing else on offer: the point is the hand-ins.)
    for (const q of g.zoneDef().quests) if (q.id) g.player.questChoice[questEntry(q)] = 'skip';
    lay(g, [{ kind: 'quest' }, ...fights(2)]);
    const frames: string[] = [];
    let frame: unknown = null;
    for (let t = 0; t < MIN && g.zone.outing < 1; t += CONFIG.tickMs) {
      autopilot(g, { quests: 'now' });
      g.step();
      const ev = g.zone.event;
      if (ev && ev !== frame && (ev.kind === 'turnin' || ev.kind === 'offer')) frames.push(ev.kind);
      frame = ev;
    }
    expect(frames).toEqual(['turnin', 'turnin']);
    expect(g.zone.log).toEqual([]);
    expect(g.zone.tally.handedIn).toBe(2);
    expect(g.zone.quests).toBe(2);
  });

  it('at the outing\'s end, the ready quests are handed in before the group goes home', () => {
    const g = hero(13, 8);
    holdTask(g, taskOf(killPlan(g, normalMob(g.zoneDef()), 1, 'Premiere'), [], { done: true }), false);
    lay(g, fights(1));
    let sawTurnIn = false;
    runUntil(g, () => {
      if (g.zone.phase === 'event' && g.zone.event?.kind === 'turnin') sawTurnIn = true;
      return g.zone.phase === 'inn';
    }, 5 * MIN);
    expect(sawTurnIn).toBe(true);
    expect(g.zone.quests).toBe(1);
    expect(g.zone.log).toEqual([]);
  });

  it('a quest of another zone, ready, waits for a giver of its own zone', () => {
    const g = hero(14, 8);
    const far = holdTask(g, taskOf(killPlan(g, normalMob(g.zoneDef()), 1, 'Loin'), [], { done: true, zone: WESTFALL }), false);
    for (const q of g.zoneDef().quests) if (q.id) g.player.questChoice[questEntry(q)] = 'skip';
    lay(g, [{ kind: 'quest' }, ...fights(1)]);
    runUntil(g, () => g.zone.phase === 'inn', 5 * MIN);
    expect(g.zone.log).toContain(far);
    expect(g.zone.quests).toBe(0);
  });
});

describe('rule 7: death, give-up and put-off are per quest', () => {
  it('giving up one quest leaves the others in the log, and marks only an objective step it was working', () => {
    const g = hero(15, 8);
    const a = killTask(g, 'Premiere');
    const b = killTask(g, 'Seconde');
    lay(g, [{ kind: 'objective' }, ...fights(2)]);
    runUntil(g, () => g.zone.task === a, MIN);
    giveUp(g, a, 'test');
    expect(g.zone.log).toEqual([b]);
    expect(g.zone.track[0].failed).toBe(true);
    expect(g.player.stats.questsGivenUp).toBe(1);
  });
});

describe('rule 8: the two commands', () => {
  it('skipQuest on a quest of the log: it leaves, is never offered again by itself, and what needs it stays shut', () => {
    const g = hero(16, 8);
    const zd = g.zoneDef();
    const chain = zd.quests.find((q) => zd.quests.some((x) => x.prev?.includes(q.id!)) && questsReady(g, zd).includes(q))!;
    const next = zd.quests.find((x) => x.prev?.includes(chain.id!))!;
    const entry = questEntry(chain);
    const t = holdTask(g, taskOf(planQuest(g, chain, zd)), false);
    expect(g.dispatch({ type: 'skipQuest', quest: entry })).toBe(true);
    expect(g.zone.log).not.toContain(t);
    expect(g.player.questChoice[entry]).toBe('skip');
    expect(g.player.questGot[entry]).toBeUndefined();
    expect(questsReady(g, zd)).not.toContain(chain);
    expect(questsReady(g, zd)).not.toContain(next);
    expect(questsAnyReady(g, zd)).toBe(questsReady(g, zd).length > 0);
    // Skipped twice: nothing; a quest the world does not have: nothing.
    expect(g.dispatch({ type: 'skipQuest', quest: entry })).toBe(false);
    expect(g.dispatch({ type: 'skipQuest', quest: 99999999 })).toBe(false);
    // A giver's step no longer offers it.
    lay(g, [{ kind: 'quest' }, ...fights(2)]);
    runUntil(g, () => g.zone.outing >= 1, 3 * MIN);
    expect(g.zone.log.some((x) => x.plan.quest === entry)).toBe(false);
    // Taken back: on offer again, by hand.
    expect(g.dispatch({ type: 'takeQuestBack', quest: entry })).toBe(true);
    expect(questsReady(g, zd)).toContain(chain);
  });

  it('skipQuest on the giver\'s frame refuses the quest on offer and goes on to the next', () => {
    const g = hero(17, 8);
    lay(g, [{ kind: 'quest' }, ...fights(2)]);
    runUntil(g, () => g.zone.phase === 'event' && g.zone.event?.kind === 'offer', MIN, { quests: 'wait' as never, loot: 'take' });
    const first = g.zone.event!.plan!.quest;
    expect(g.dispatch({ type: 'skipQuest', quest: first })).toBe(true);
    expect(g.player.questChoice[first]).toBe('skip');
    expect(g.zone.log.some((t) => t.plan.quest === first)).toBe(false);
    // Another frame follows (or the step is done): never the same quest again.
    if (g.zone.phase === 'event' && g.zone.event?.kind === 'offer') expect(g.zone.event.plan!.quest).not.toBe(first);
  });

  it('the commands are journaled and replay exactly', () => {
    const live = new Game({ seed: 18, content: CONTENT, save: trainedSaveOf('Guerrier') });
    const zd = live.zoneDef();
    simulate(live, 4 * MIN, { quests: 'now', acceptInvites: true });
    const entry = live.zone.log[0]?.plan.quest ?? questEntry(questsReady(live, zd)[0]);
    live.dispatch({ type: 'skipQuest', quest: entry });
    simulate(live, 2 * MIN, { quests: 'now', acceptInvites: true });
    live.dispatch({ type: 'takeQuestBack', quest: entry });
    simulate(live, MIN, { quests: 'now', acceptInvites: true });
    const sent = live.journal.map((j) => j.cmd.type);
    expect(sent).toContain('skipQuest');
    expect(sent).toContain('takeQuestBack');
    const again = replay({ seed: 18, content: CONTENT, save: trainedSaveOf('Guerrier') }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
  });

  it('the pilot sends neither command', () => {
    const g = hero(19, 8);
    simulate(g, 10 * MIN, { quests: 'now', acceptInvites: true });
    expect(g.journal.some((j) => j.cmd.type === 'skipQuest' || j.cmd.type === 'takeQuestBack')).toBe(false);
  });
});

/** The save the hero() of a seed starts from (the replay's start). */
function trainedSaveOf(cls: ClassId): SaveV4 {
  return { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls }), zone: ELWYNN, level: 8, equipment: dollOf(CONTENT, cls, 8, 'blue') };
}

describe('rule 1: the log outlives the outing, the night, a dungeon and a reload', () => {
  it('a new outing keeps the quests held, those of other zones included', () => {
    const g = hero(20, 8);
    const near = killTask(g, 'Ici');
    const far = killTask(g, 'Loin', 1, { zone: WESTFALL });
    lay(g, fights(1));
    runUntil(g, () => g.zone.phase === 'inn', 5 * MIN);
    runUntil(g, () => g.zone.phase !== 'inn', 5 * MIN);
    expect(g.zone.log).toEqual(expect.arrayContaining([near, far]));
  });

  it('a reload gives back the same log: quests, counts, ready ones and the quest being worked', () => {
    const g = hero(21, 8);
    const zd = g.zoneDef();
    const open = questsReady(g, zd).slice(0, 3);
    const tasks = open.map((q) => holdTask(g, taskOf(planQuest(g, q, zd), [], { ready: false }), false));
    tasks[1].got = tasks[1].got.map(() => 1);
    g.player.questGot[tasks[1].plan.quest] = tasks[1].got;
    tasks[2].done = true;
    g.zone.task = tasks[0];
    const back = reload(g);
    expect(back.zone.log.map((t) => t.plan.quest)).toEqual(tasks.map((t) => t.plan.quest));
    expect(back.zone.log.map((t) => t.done === true)).toEqual([false, false, true]);
    expect(back.zone.log[1].got).toEqual(tasks[1].got);
    expect(back.player.questGot[tasks[1].plan.quest]).toEqual(tasks[1].got);
  });

  it('a reload in another zone than the outing\'s keeps the log of the quests too', () => {
    const g = hero(22, 8);
    const zd = g.zoneDef();
    const q = questsReady(g, zd)[0];
    holdTask(g, taskOf(planQuest(g, q, zd), [], { ready: false }), false);
    const s = saveOf(g);
    const moved = new Game({ seed: 5, content: CONTENT, save: { ...s, zone: WESTFALL, level: 12 } });
    expect(moved.zone.log.map((t) => t.plan.quest)).toEqual([questEntry(q)]);
    expect(moved.zone.log[0].zone).toBe(ELWYNN);
    expect(moved.zone.task).toBeNull();
  });

  it('a dungeon called in the middle leaves the log as it was', () => {
    const g = hero(23, 8);
    const t = killTask(g, 'Ici');
    const far = killTask(g, 'Loin', 1, { zone: WESTFALL });
    expect(g.zone.log).toEqual([t, far]);
    const mode = g.mode;
    g.mode = 'dungeon';
    g.mode = mode;
    expect(g.zone.log).toEqual([t, far]);
  });
});

describe('rule 9: the zone logic counts the log', () => {
  it('a zone with only grey quests and one held quest is not dry, and the hero does not leave while the quest is not met', () => {
    const g = hero(24, 40, ELWYNN);
    expect(questsAnyReady(g, g.zoneDef())).toBe(false);
    const t = killTask(g, 'Ici');
    expect(g.zone.log).toEqual([t]);
  });

  it('leaving the zone keeps the quests in hand in the log', () => {
    const g = hero(25, 8);
    const t = killTask(g, 'Ici');
    expect(g.dispatch({ type: 'travel', zoneId: WESTFALL })).toBe(true);
    runUntil(g, () => g.player.zone === WESTFALL, 20 * MIN, { quests: 'now', loot: 'take', travel: true } as never);
    expect(g.zone.log).toContain(t);
    expect(g.zone.task).toBeNull();
  });
});

describe('the save', () => {
  it('questChoice keeps skip and take for open quests, drops junk and the done', () => {
    const done = new Set([5]);
    expect(questChoiceV4({ 3: 'skip', 4: 'take', 5: 'skip', 6: 'maybe', x: 'skip', 0: 'take', '-2': 'skip' }, done)).toEqual({ 3: 'skip', 4: 'take' });
    expect(questChoiceV4(null, done)).toEqual({});
    expect(questChoiceV4([1, 2], done)).toEqual({});
  });

  it('questChoice round-trips through the save, and a quest done forgets its choice', () => {
    const g = hero(26, 8);
    const q = questsReady(g, g.zoneDef())[0];
    g.dispatch({ type: 'skipQuest', quest: questEntry(q) });
    const back = reload(g);
    expect(back.player.questChoice[questEntry(q)]).toBe('skip');
    const s = saveOf(g);
    s.questsDone = [...s.questsDone, questEntry(q)];
    expect(sanitizeV4(JSON.parse(JSON.stringify(s)), defaultSave(CONTENT), CONTENT).questChoice[questEntry(q)]).toBeUndefined();
  });

  it('the outing\'s log is capped at the log\'s size, once each, in order', () => {
    const g = hero(27, 8);
    const out = outingSave(g);
    const raw = { ...out, log: Array.from({ length: MAX + 5 }, (_, i) => ({ quest: 100 + (i % (MAX + 2)), name: `Q${i}`, got: [0], tries: 0, ready: false })), active: 2 };
    const s = sanitizeV4({ ...toSave(g.player), outing: raw }, defaultSave(CONTENT)).outing!;
    expect(s.log).toHaveLength(MAX);
    expect(new Set(s.log.map((e) => e.quest)).size).toBe(MAX);
    expect(s.active).toBe(2);
    // An active index out of the log is none.
    const bad = sanitizeV4({ ...toSave(g.player), outing: { ...raw, active: 99 } }, defaultSave(CONTENT)).outing!;
    expect(bad.active).toBeUndefined();
  });

  it('an older save with a single `task` loads as a log of one, the quest being worked', () => {
    const g = hero(28, 8);
    const zd = g.zoneDef();
    const q = questsReady(g, zd)[0];
    const plan = planQuest(g, q, zd);
    const out = outingSave(g);
    const old = { ...out, plans: [{ name: plan.name, quest: plan.quest }], track: [{ kind: 'quest', plan: 0 }, { kind: 'objective', plan: 0 }, { kind: 'fight' }], at: 2, task: { plan: 0, got: [1], tries: 1, ready: true } } as Record<string, unknown>;
    delete old.log;
    const s = sanitizeV4({ ...toSave(g.player), outing: old }, defaultSave(CONTENT)).outing!;
    expect(s.log).toEqual([expect.objectContaining({ quest: plan.quest, name: plan.name, got: [1], tries: 1, ready: true })]);
    expect(s.active).toBe(0);
  });
});

describe('the order an objective step works the log in (2026-12-06, the fix of the first run)', () => {
  /** A made-up kill quest at `level`, in the log (not the one being worked), of the zone's normal mob or its elite. */
  const leveled = (g: Game, name: string, level: number, mob = normalMob(g.zoneDef())): ZoneTask => holdTask(g, taskOf(planQuest(g, { ...killDef(mob, 3, name), level }), [], { ready: false }), false);
  /** A mage of `level` in a green doll: the Elwynn elite is a skull for them at 2. */
  const mage = (seed: number, level: number): Game => hero(seed, level, ELWYNN, 'Mage', { equipment: dollOf(CONTENT, 'Mage', level, 'green') });

  it('works the quest of the lowest level first, the log order breaking a tie', () => {
    const g = hero(11, 8);
    const a = leveled(g, 'Neuf', 9);
    const b = leveled(g, 'Trois', 3);
    const c = leveled(g, 'Trois bis', 3);
    expect(logWork(g)).toBe(b);
    g.zone.log.splice(g.zone.log.indexOf(b), 1);
    expect(logWork(g)).toBe(c);
    g.zone.log.splice(g.zone.log.indexOf(c), 1);
    expect(logWork(g)).toBe(a);
  });

  it('keeps the quest being worked while it is valid, even if an easier one comes', () => {
    const g = hero(12, 8);
    const hard = leveled(g, 'Dur', 11);
    g.zone.task = hard;
    leveled(g, 'Facile', 2);
    expect(logWork(g)).toBe(hard);
    g.zone.task = null;
    expect(logWork(g)!.plan.name).toBe('Facile');
  });

  it('passes over a quest whose every target is a skull while another can be worked, and works it when nothing else is left', () => {
    const g = mage(13, 2);
    const elite = leveled(g, 'Elite', 1, eliteMob(g.zoneDef()));
    const fair = leveled(g, 'Juste', 6);
    expect(skulled(g, elite)).toBe(true);
    expect(skulled(g, fair)).toBe(false);
    expect(logWorkable(g, elite)).toBe(false);
    expect(logWorkable(g, fair)).toBe(true);
    expect(logWork(g)).toBe(fair);
    g.zone.task = elite;
    expect(logWork(g)).toBe(fair);
    g.zone.log.splice(g.zone.log.indexOf(fair), 1);
    g.zone.task = null;
    expect(logWork(g)).toBe(elite);
  });

  it('an objective step with a skull quest first and a fair one after works the fair one and does not put the skull off', () => {
    const g = mage(14, 2);
    const elite = leveled(g, 'Elite', 1, eliteMob(g.zoneDef()));
    const fair = leveled(g, 'Juste', 6);
    lay(g, [{ kind: 'objective' }, ...fights(3)]);
    runUntil(g, () => g.zone.task !== null || g.zone.outing >= 1, MIN, { quests: 'now', loot: 'take' });
    expect(g.zone.task).toBe(fair);
    expect(g.zone.log).toContain(elite);
    expect(g.player.questsLater).toEqual([]);
  });

  it('a quest past its turns leaves the log when the next objective step begins, given up, whichever quest the step works', () => {
    const g = hero(15, 8);
    const worn = leveled(g, 'Usée', 9);
    worn.turns = CONFIG.zone.quest.maxTurns;
    const easy = leveled(g, 'Facile', 2);
    const before = g.zone.quests;
    logExpire(g);
    expect(g.zone.log).toEqual([easy]);
    expect(g.player.questsGiven).toEqual([]); // (a made-up quest has no entry: nothing to remember)
    expect(g.zone.quests).toBe(before);
    // ... and through the step itself.
    const g2 = hero(16, 8);
    const w2 = leveled(g2, 'Usée', 9);
    w2.turns = CONFIG.zone.quest.maxTurns;
    const e2 = leveled(g2, 'Facile', 2);
    lay(g2, [{ kind: 'objective' }, ...fights(2)]);
    runUntil(g2, () => g2.zone.task !== null || g2.zone.outing >= 1, MIN);
    expect(g2.zone.log).not.toContain(w2);
    expect(g2.zone.log).toContain(e2);
  });

  it('a full log of the other zones quests does not shut out a workable one: the oldest is put off to make room', () => {
    const g = hero(17, 8);
    const first = killTask(g, 'Essai 0', 1, { zone: WESTFALL });
    for (let i = 1; i < MAX; i++) killTask(g, `Essai ${i}`, 1, { zone: WESTFALL });
    expect(logFull(g)).toBe(true);
    const plan = nextOffer(g, { kind: 'quest' });
    expect(plan).not.toBeNull();
    expect(g.zone.log).toHaveLength(MAX - 1);
    expect(g.zone.log).not.toContain(first);
    lay(g, [{ kind: 'quest' }, ...fights(2)]);
    runUntil(g, () => g.zone.outing >= 1 && g.zone.phase !== 'event', 3 * MIN);
    expect(g.zone.log.length).toBeLessThanOrEqual(MAX);
    expect(g.zone.log.some((t) => t.zone === ELWYNN)).toBe(true);
    expect(g.zone.log.some((t) => t.zone === WESTFALL)).toBe(true);
  });

  it('a log full of the zones own quests is never emptied to make room; a met quest of another zone, whose ender is not here, is (step 5a, 2026-12-12)', () => {
    const g = hero(18, 8);
    for (let i = 0; i < MAX; i++) killTask(g, `Essai ${i}`, 1);
    expect(nextOffer(g, { kind: 'quest' })).toBeNull();
    expect(g.zone.log).toHaveLength(MAX);
    // Met ones of another zone filled the log in trace after trace (grey XP, no hand-in worth the trip): the least worth goes, its progress kept.
    const h = hero(18, 8);
    for (let i = 0; i < MAX; i++) killTask(h, `Essai ${i}`, 1, { zone: WESTFALL, done: true });
    expect(logFull(h)).toBe(true);
    expect(nextOffer(h, { kind: 'quest' })).not.toBeNull();
    expect(h.zone.log).toHaveLength(MAX - 1);
  });
});

describe('the zone logic with a dry zone (2026-12-06, the stuck seed of the first fix)', () => {
  it('a geared zone with no quest left is not where suggestZone keeps the hero while another zone of the band has quests', () => {
    // An empty doll: only the lower bands (middle at or under 20) are within the gear's reach, so the one the hero is in is the only geared zone.
    const g = hero(23, 22, 'zone:44', 'Guerrier', { equipment: {} });
    const zd = g.zoneDef();
    expect(questsReady(g, zd).length).toBeGreaterThan(0);
    expect(suggestZone(g).id).toBe('zone:44');
    // Its quests all done: dry; the hero is sent where a quest waits, the easier ground first.
    g.player.questsDone = [...g.player.questsDone, ...zd.quests.map(questEntry)].sort((x, y) => x - y);
    expect(questsReady(g, zd)).toEqual([]);
    const next = suggestZone(g);
    expect(next.id).not.toBe('zone:44');
    expect(questsReady(g, next).length).toBeGreaterThan(0);
  });
});
