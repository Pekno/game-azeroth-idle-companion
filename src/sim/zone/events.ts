import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { chestCoins } from '../scale.ts';
import { instantiate, rollLoot } from '../loot-table.ts';
import { heroLooter, lootRound, noteDrop } from '../loot-conditions.ts';
import { openLoot } from '../loot-window.ts';
import { newMember } from '../members.ts';
import { questsFor } from '../quests.ts';
import { rewardBlock, takeBlock, wantsQuestItem } from '../quest-items.ts';
import { Rng } from '../rng.ts';
import type { Mate } from '../types.ts';
import { late } from './late.ts';
import { acceptInvite } from './invite.ts';
import { eligibleMobs, encounterWeight } from './mobs.ts';
import { putOff, putOffTask, questDone, startTurnIn, objectDone, takeQuest } from './quests.ts';
import { corpseLoot, coinShare, heroDrop, mobDrops } from './loot.ts';
import type { EventKind, Pickup } from './types.ts';

const Z = CONFIG.zone;
const O = Z.objectives;
const stepDone: typeof late.stepDone = (...a) => late.stepDone(...a);
const markStep: typeof late.markStep = (...a) => late.markStep(...a);
const afterStep: typeof late.afterStep = (...a) => late.afterStep(...a);

/** The stranger rolled: who they are and how many quests they would stay for (the draws startEvent makes, in their order). Writes nothing to the game. */
function strangerRoll(g: Game, r: Rng, dry = false): { mate: Mate; questsLeft: number } {
  const E = Z.encounter;
  const mate = newMember(g, r, r.pick(E.roles), false, true, undefined, dry);
  return { mate, questsLeft: E.quests.min + r.int(E.quests.spread) };
}

/**
 * The stranger the walk now under way leads to (null: the step is no stranger's, or no walk is under way). It draws nothing from the
 * game and writes nothing (no change flag): the roll runs on a copy of the zone stream's state, and the event draws the same numbers (the render places them on the road before they come).
 */
export function foreseeStranger(g: Game): Mate | null {
  const z = g.zone;
  if (z.phase !== 'wait' && z.phase !== 'loot' && z.phase !== 'rest' && z.phase !== 'cast') return null;
  const node = z.track[z.outing];
  if (!node || node.failed || node.kind !== 'adventurer') return null;
  // `dry`: the name is read without being taken (no `namesMet` count, no change flag): the event takes the same one.
  return strangerRoll(g, new Rng(g.rng.zone.state), true).mate;
}

/**
 * Something comes to the group on the road, or a frame waits for the player (the giver's offer, the reward at the turn-in):
 * phase 'event' until its time is up (CONFIG.zone.eventMs) or the player's command ends it (acceptQuest, completeQuest).
 * Like every step under way, an event starts over on a reload or a dungeon's return (sim/resume.ts, zoneReset): the giver
 * walks up again; an objective met keeps its counters (ZoneTask.done) and its turn-in comes again.
 */
export function startEvent(g: Game, kind: EventKind, goal?: number): void {
  const z = g.zone;
  z.phase = 'event';
  z.t = 0;
  let mate: Mate | null = null;
  if (kind === 'adventurer') {
    const { mate: m, questsLeft } = strangerRoll(g, g.rng.zone);
    mate = m;
    Object.assign(mate, { hp: 100, mana: 100, questsLeft, affinity: Z.affinity.start, temp: true, known: [] });
    // A carry only stays for a quest.
    if (mate.traits.includes('carry')) mate.questsLeft = CONFIG.traits.carry.quests;
  }
  z.event = { kind, dur: Z.eventMs[kind], mate };
  if (goal !== undefined) {
    z.event.goal = goal;
    // A gathering opens one of the objects its line lists, by their chances (a single one: no draw); a use, its own object or creature.
    const line = z.task?.plan.goals[goal];
    if (line?.kind === 'gather') z.event.object = line.from.length > 1 ? g.rng.zone.weighted(line.from, (f) => Math.max(f.chance, 0.01)).object : line.from[0].object;
    else if (line?.kind === 'use') z.event.object = line.object ?? line.target;
  }
  g.touch('tracker');
}

/** Halfway through: the stranger speaks. The invitation then waits for its answer while the group goes on. */
export function meetAdventurer(g: Game, m: Mate): void {
  const z = g.zone;
  const pol = g.settings.invitePolicy;
  // (The quest they ask for is one of the hero's own in the zone: none in a zone with no quest for them, no invitation.)
  const mine = questsFor(g, g.zoneDef());
  if (!mine.length || g.group.length >= Z.party.max || z.invite || z.offer || g.queue?.phase === 'go' || pol === 'none' || (pol === 'support' && m.role === 'dps')) {
    g.say(`${m.name} (${m.cls}) te salue et poursuit sa route.`, 'faint');
    return;
  }
  z.invite = { mate: m, quest: g.rng.zone.pick(mine).name, t: 0, dur: Z.encounter.answerMs };
  g.touch('pops');
  if (pol !== 'manual') acceptInvite(g);
  else g.say(`${m.name} t’invite dans son groupe pour « ${z.invite.quest} ».`, 'gold');
}

export function eventEnd(g: Game): void {
  const z = g.zone;
  const ev = z.event!;
  z.event = null;
  const node = z.track[z.outing];
  switch (ev.kind) {
    // The giver walked up: their frame (the quest's text and reward) waits for « Accepter », or its time.
    case 'quest':
      startEvent(g, 'offer');
      g.emit({ type: 'questOffer' });
      return;
    case 'offer': {
      const plan = node.plan!;
      const why = takeBlock(g, plan.def);
      if (!why) takeQuest(g, plan);
      else {
        // Its time ran out with no room or no gold: put off, its objective step skipped.
        putOff(g, plan, why);
        const next = z.track[z.outing + 1];
        if (next?.kind === 'objective' && next.plan === plan) next.failed = true;
      }
      return stepDone(g);
    }
    // « Terminer la quête », or its time: XP, money, reputation and the quest's own reward; the objective's step is done.
    case 'turnin': {
      const t = z.task;
      // A Unique reward the hero holds is refused (Classic's client): the quest is put off with its progress, as for a full bag.
      const why = t && rewardBlock(g, t.plan.def);
      if (t && why) return putOffTask(g, t, why), stepDone(g);
      if (t) questDone(g, t.plan);
      z.task = null;
      return stepDone(g);
    }
    case 'chest': {
      const C = Z.chest;
      const L = g.player.level;
      const lr = g.rng.loot;
      // The zone's chest: at the hero's level, never over the zone's top (a 60 back in Elwynn finds Elwynn's chests).
      const at = Math.min(L, g.zoneDef().maxLevel);
      const copper = coinShare(g, Math.max(1, Math.round(chestCoins(at) * (1 - C.spread / 2 + lr.next() * C.spread))));
      g.say('Tu ouvres un coffre au bord du chemin.', 'gold', 'loot');
      const pickup: Pickup = [];
      if (lr.chance(C.item)) {
        // One kill's worth of the table of a monster of the zone the hero could meet.
        const mob = lr.weighted(eligibleMobs(g.zoneDef(), L, false), (m) => encounterWeight(m, L));
        corpseLoot(g, mobDrops(g, { mob }), pickup);
      }
      g.touch('hud');
      markStep(g);
      // Its coins and its item wait in the loot window, the open chest left on the road.
      if (openLoot(g, 'Coffre', 'chest', copper, pickup)) {
        z.phase = 'loot';
        z.t = 0;
        return;
      }
      return afterStep(g);
    }
    case 'adventurer':
      return stepDone(g);
    // A gathering or a use of the quest: the object is opened (its own loot table rolls the quest item, while the quest asks for it), and
    // the owners of the place may come for the gatherer.
    case 'gather': {
      const t = z.task!;
      const i = ev.goal ?? -1;
      const goal = t.plan.goals[i];
      t.turns++;
      const pickup: Pickup = [];
      let from = t.plan.names[i] ?? '';
      if (goal?.kind === 'use') {
        t.got[i] = (t.got[i] ?? 0) + 1;
        g.say(`${t.plan.names[i]} ${Math.min(t.got[i], goal.count)}/${goal.count}`, 'dim', 'loot');
        g.emit({ type: 'questItem', by: 'object' });
      } else if (goal?.kind === 'gather') {
        const obj = ev.object ? g.content.objects[ev.object] : undefined;
        from = obj?.name ?? from;
        const round = lootRound();
        const wants = (item: string, pending: number): boolean => wantsQuestItem(g, item, pending + (round.rolled.get(item) ?? 0));
        for (const d of obj?.loot ? rollLoot(g.rng.loot, g.content, obj.loot, heroLooter(g, round, wants)) : []) {
          const it = instantiate(g.content, d.id, g.rng.loot);
          if (!it) continue;
          if (it.kind === 'quest' || g.content.items[d.id]?.unique) noteDrop(round, d.id, d.count);
          heroDrop(g, it, d.count, pickup);
        }
      }
      // Sometimes the owners of the place disagree.
      if (g.rng.zone.chance(O.gather.ambush)) t.ambush = true;
      // The loot window of the object (its items wait for the rule or the click), then on: the bag's count decides (lootDone).
      if (pickup.length && openLoot(g, from, 'node', 0, pickup)) {
        z.phase = 'loot';
        z.t = 0;
        return;
      }
      return objectDone(g, t);
    }
    // A place discovered: the quest's line is done.
    case 'explore': {
      const t = z.task!;
      const i = ev.goal ?? -1;
      t.turns++;
      if (i >= 0) t.got[i] = 1;
      g.say(`Découverte : ${t.plan.names[i] ?? ''}`, 'gold');
      g.emit({ type: 'questItem', by: 'object' });
      return objectDone(g, t);
    }
    // The ender walked onto the road: the quest is handed in to them (the reward frame names them).
    case 'deliver': {
      const t = z.task!;
      t.done = true;
      return startTurnIn(g);
    }
  }
}
