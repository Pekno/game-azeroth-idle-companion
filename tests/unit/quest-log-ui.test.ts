import { describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import type { Game } from '../../src/sim/game.ts';
import { questEntry } from '../../src/sim/quests.ts';
import { logWork, planQuest, questsEasy, questsPassed, type QuestPlan, type ZoneTask } from '../../src/sim/zone.ts';
import { nodeTitle, stepTip } from '../../src/ui/outing.ts';
import { trackedQuests, questsHTML, TRACKED_MAX } from '../../src/ui/quest-tracker.ts';
import { questListing } from '../../src/ui/quests.ts';
import { CONTENT, game } from './helpers/content.ts';
import type { Spot } from '../../src/content/types.ts';

// The pictures are drawn on canvases the node run has none of: every picture is named by its id, the layout is what is checked.
vi.mock('../../src/assets/index.ts', () => {
  const pic = (...a: unknown[]) => `pic:${String(a[0])}`;
  return new Proxy({}, { has: (_, k) => k !== 'then', get: (_, k) => (k === 'then' ? undefined : pic) });
});

/*
 * The quest log's interface (issue #24, ui/quest-tracker.ts, ui/quests.ts, ui/outing.ts): the tracker's quests (the worked one first, the zone's
 * before the others', five at most, « + n autres »), the log window's lists (a block a zone, the sections under them), the selectors it reads
 * (`questsPassed`, `questsEasy`) and the outing bar's words for a giver or an objective that is not bound to one quest.
 */

const ZONE = 'zone:14';
const hero = (level = 12): Game => game(1, { v: 4, name: 'Testeur', race: 'troll', gender: 'f', cls: 'Mage', level, xp: 0, zone: ZONE } as never);

/** The first `n` quests open to the hero, taken into the log as `planQuest` makes them (no frame played). */
function taken(g: Game, n: number): ZoneTask[] {
  const zd = g.zoneDef();
  const plans: QuestPlan[] = zd.quests.filter((q) => !q.prev?.length && (!q.side || q.side === 'horde') && q.goals?.length).slice(0, n).map((q) => planQuest(g, q, zd));
  g.zone.log = plans.map((plan): ZoneTask => ({ plan, zone: ZONE, got: plan.goals.map(() => 0), tries: 0, turns: 0, ready: false }));
  return g.zone.log;
}

/** Moves where a quest's steps stand (every goal and the hand-in) to a zone: the quest is listed where it was, its next step is worked there (issue #339 step 4). */
function awayTo(t: ZoneTask, zone: string): void {
  const spot: Spot = [100, 100, 10, 1];
  const def = t.plan.def;
  t.plan = { ...t.plan, def: { ...def, goals: (def.goals ?? []).map((goal) => ({ ...goal, at: [{ zone, at: [spot] }] })), at: { ...def.at, ender: [{ zone, at: [spot] }] } } as typeof def };
}

describe('the tracker’s quests', () => {
  it('lists the quest worked first, then the zone’s in the log’s order, then the other zones’, five at most', () => {
    const g = hero();
    const log = taken(g, 8);
    awayTo(log[5], 'zone:17');
    g.zone.task = log[3];
    const { shown, more } = trackedQuests(g);
    expect(shown).toHaveLength(TRACKED_MAX);
    expect(shown[0]).toBe(log[3]);
    expect(shown.slice(1)).toEqual([log[0], log[1], log[2], log[4]]);
    expect(more).toBe(3);
    // A smaller room (the outing bar under the box) keeps the head of the same list.
    expect(trackedQuests(g, 2).shown).toEqual([log[3], log[0]]);
    expect(trackedQuests(g, 2).more).toBe(6);
  });

  it('is empty for an empty log', () => {
    const g = hero();
    g.zone.log = [];
    expect(trackedQuests(g)).toEqual({ shown: [], more: 0 });
    expect(questsHTML(g)).toBe('');
  });

  it('marks the quest worked, says a met quest is to hand in, names the zone of a quest of another zone, and counts what is cut', () => {
    const g = hero();
    const log = taken(g, 5);
    g.zone.task = log[1];
    log[0].done = true;
    awayTo(log[2], 'zone:17');
    const html = questsHTML(g);
    expect(html.match(/class="tkq cur"/g)).toHaveLength(1);
    expect(html).toContain('Objectif atteint : à rendre');
    expect(html).toContain('The Barrens');
    expect(html).not.toContain('autre');
    // No quest worked: no gold bar.
    g.zone.task = null;
    expect(questsHTML(g)).not.toContain('tkq cur');
    // Two more than the box shows: told in one line.
    taken(g, 7);
    expect(questsHTML(g)).toContain('+ 2 autres quêtes · Journal (L)');
    taken(g, 6);
    expect(questsHTML(g)).toContain('+ 1 autre quête · Journal (L)');
  });

  it('shrinks the quests not worked to their titles in a short box', () => {
    const g = hero();
    const log = taken(g, 4);
    g.zone.task = log[0];
    const full = questsHTML(g, 4, false);
    const compact = questsHTML(g, 4, true);
    expect(compact.length).toBeLessThan(full.length);
    // The worked one keeps its lines (« Nom : 0/8 »), the others have a title each.
    expect((compact.match(/class="ti"/g) ?? []).length).toBe(4);
    const lines = (h: string) => (h.match(/class="ob"/g) ?? []).length;
    expect(lines(compact)).toBeLessThan(lines(full));
  });
});

describe('the quest log window’s lists', () => {
  it('groups the log by zone, the hero’s zone first, in the order taken, with the log’s size', () => {
    const g = hero();
    const log = taken(g, 6);
    awayTo(log[1], 'zone:17');
    awayTo(log[4], 'zone:17');
    const ls = questListing(g);
    expect(ls.zones.map((b) => b.zone.id)).toEqual([ZONE, 'zone:17']);
    expect(ls.zones[0].rows.map((r) => r.name)).toEqual([0, 2, 3, 5].map((i) => log[i].plan.name));
    expect(ls.zones[1].rows.map((r) => r.name)).toEqual([1, 4].map((i) => log[i].plan.name));
    expect(g.zone.log).toHaveLength(6);
  });

  it('tells the quest worked, the quests to hand in and the others', () => {
    const g = hero();
    const log = taken(g, 3);
    g.zone.task = log[1];
    log[2].done = true;
    expect(questListing(g).zones[0].rows.map((r) => r.state)).toEqual(['open', 'doing', 'ready']);
  });

  it('puts the hero’s zone first even with nothing of it in the log', () => {
    const g = hero();
    const log = taken(g, 2);
    for (const t of log) awayTo(t, 'zone:17');
    expect(questListing(g).zones.map((b) => b.zone.id)).toEqual([ZONE, 'zone:17']);
    expect(questListing(g).zones[0].rows).toEqual([]);
  });

  it('lists the quests passed under « Passées » (not the ones in the log) and the grey ones no giver offers by itself under « Trop faciles »', () => {
    const g = hero(40);
    const zd = g.zoneDef();
    const easy = questsEasy(g);
    expect(easy.length).toBeGreaterThan(0);
    // (Level 40 in Durotar: its quests are grey.)
    const grey = easy[0];
    expect(questListing(g).easy.map((r) => r.entry)).toContain(questEntry(grey));
    // Passed by hand: it leaves the grey list (the player has said it) and is under « Passées », zone and all.
    g.dispatch({ type: 'skipQuest', quest: questEntry(grey) });
    expect(questsPassed(g).map(({ def }) => def)).toContain(grey);
    const ls = questListing(g);
    expect(ls.passed.map((r) => r.entry)).toContain(questEntry(grey));
    expect(ls.passed.find((r) => r.entry === questEntry(grey))!.zone.id).toBe(zd.id);
    expect(ls.easy.map((r) => r.entry)).not.toContain(questEntry(grey));
    // Taken back: the choice is `take`, no longer « Passées », and not grey-and-silent either: the giver will offer it.
    g.dispatch({ type: 'takeQuestBack', quest: questEntry(grey) });
    expect(questListing(g).passed.map((r) => r.entry)).not.toContain(questEntry(grey));
    expect(questListing(g).easy.map((r) => r.entry)).not.toContain(questEntry(grey));
  });

  it('a quest handed in is under « Terminées », one given up is « Échec » in its zone’s block, neither is in the log', () => {
    const g = hero();
    const zd = g.zoneDef();
    g.zone.log = [];
    const [a, b] = zd.quests.filter((q) => !q.prev?.length && (!q.side || q.side === 'horde'));
    g.player.questsDone = [questEntry(a)];
    g.player.questsGiven = [questEntry(b)];
    const ls = questListing(g);
    expect(ls.done.map((r) => r.entry)).toEqual([questEntry(a)]);
    expect(ls.zones[0].rows.map((r) => [r.entry, r.state])).toEqual([[questEntry(b), 'failed']]);
  });
});

describe('the outing bar’s words for a giver and an objective', () => {
  const track = (g: Game, plan: QuestPlan) => {
    g.zone.track = [{ kind: 'quest', plan }, { kind: 'objective', plan }, { kind: 'fight' }];
  };

  it('an objective ahead is one quest of the log, not the plan it was drawn with; the one under way names its quest', () => {
    const g = hero();
    const log = taken(g, 2);
    track(g, log[0].plan);
    g.zone.outing = 0;
    expect(nodeTitle(g.zone.track[1], CONTENT, { ahead: true })).toBe('Un objectif de ton journal');
    expect(nodeTitle(g.zone.track[0], CONTENT, { ahead: true })).toBe('Un donneur de quête');
    // Under way: the quest the sim picked (the easiest of the log), whatever plan the step carries.
    g.zone.outing = 1;
    g.zone.task = log[1];
    expect(nodeTitle(g.zone.track[1], CONTENT, { worked: log[1].plan })).toBe(nodeTitle({ kind: 'objective', plan: log[1].plan }, CONTENT));
    expect(stepTip(g, 1)).toContain(log[1].plan.name);
    g.zone.outing = 0;
    g.zone.task = null;
    expect(stepTip(g, 1)).toContain('quête de ton journal');
    expect(stepTip(g, 1)).not.toContain(log[0].plan.name);
    expect(stepTip(g, 0)).toContain(`journal : ${g.zone.log.length}/${CONFIG.zone.quest.logMax}`);
  });

  it('logWork is what the bar shows as worked once the step is current', () => {
    const g = hero();
    const log = taken(g, 3);
    track(g, log[0].plan);
    g.zone.outing = 1;
    expect(logWork(g)).toBeTruthy();
    expect(log).toContain(logWork(g)!);
  });
});
