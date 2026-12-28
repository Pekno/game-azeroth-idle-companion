import { tr } from '../../i18n/index.ts';
import { type MobDef, type QuestDef, type QuestGoal, type QuestReward, type SupplyTier, type ZoneDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { checkAch } from '../achievements.ts';
import { stat } from '../stats.ts';
import type { Game } from '../game.ts';
import { sharedXp } from '../guild.ts';
import { bestSlot } from '../items.ts';
import { zoneLevel } from '../levels.ts';
import { questEntry, questOfEntry, questOver, questZone, zoneProgress } from '../quests.ts';
import { giveUpItems, takeBlock, takeItems, turnInItems } from '../quest-items.ts';
import { questGroupEnd } from '../quest-group.ts';
import { factionById, gainReputation, ofName, questReps } from '../reputation.ts';
import { instantiate } from '../loot-table.ts';
import { atUniqueLimit } from '../loot-conditions.ts';
import { addBag, addLoot, gainXP, isJunk, itemCount, ME, usable, worth } from '../player.ts';
import { carriedTier, pickedTier, tierRef, supplyKinds } from '../road.ts';
import { questLevelK, questXpBase, roundQuestXp } from '../scale.ts';
import { money, msg, thousands } from '../text.ts';
import { type Item, type MealKind } from '../types.ts';
import { type OutingNode, type QuestPlan, type ZoneTask } from './types.ts';
import { zoneLeave, partnerQuest } from './invite.ts';
import { startEvent, eventEnd } from './events.ts';
import { skipWalk, tallyOf } from './walk.ts';
import { enderZones } from './where.ts';
import { endOrder } from './order.ts';
import { finishObjective, logDrop, logTask, logWork, refreshLog } from './log.ts';

const O = CONFIG.zone.objectives;

/** A monster or quest monster of a zone by id (`npc:<entry>@<zone>`). */
export const zoneMob = (zd: ZoneDef, id: string): MobDef | undefined => zd.mobs.find((m) => m.id === id) ?? zd.questMobs?.find((m) => m.id === id);

/** A creature's name: the zone's monster, else the world's creature (`npc:<entry>`, the zone suffix off). */
export const creatureName = (g: Game, zd: ZoneDef, id: string): string => zoneMob(zd, id)?.name ?? g.content.creatures[id.replace(/@.*$/, '')]?.name ?? id;

/**
 * A quest planned against the zone as it is for this hero (v121): its def's goals in order and the names the lines show.
 * Nothing is rolled: the dump decides what is asked. Creatures, objects and items are named in English, as Classic's dump has
 * them (the dump's ObjectiveText names a kill or a use when it has one: « Peons Awoken »).
 */
export function planQuest(g: Game, def: QuestDef, zd: ZoneDef = g.zoneDef()): QuestPlan {
  const goals = def.goals ?? [];
  // ObjectiveText1-4 go with the creature-or-object slots, in order (kill and use lines), when there is one for each.
  const slots = goals.filter((x) => x.kind === 'kill' || (x.kind === 'use' && (x.object || x.target)));
  const labels = def.lines && def.lines.length === slots.length ? def.lines : [];
  const names = goals.map((goal) => {
    const label = labels[slots.indexOf(goal)];
    switch (goal.kind) {
      case 'kill': return label ?? creatureName(g, zd, goal.target);
      case 'loot': case 'gather': case 'bring': return g.content.items[goal.item]?.name ?? goal.item;
      case 'use': return label ?? (goal.object ? (g.content.objects[goal.object]?.name ?? goal.object) : goal.target ? creatureName(g, zd, goal.target) : (def.lines?.[0] ?? def.name));
      case 'explore': return goal.name;
      case 'escort': return creatureName(g, zd, goal.npc);
      case 'standing': return factionById(g, goal.faction)?.name ?? goal.faction;
    }
  });
  const plan: QuestPlan = { name: def.name, quest: questEntry(def), reward: def.reward ?? {}, level: def.level, def, goals, names, ender: def.ender ?? def.giver ?? tr('un voyageur') };
  if (def.xp != null) plan.xp = def.xp;
  if (def.money != null) plan.money = def.money;
  if (def.rep != null) plan.rep = def.rep;
  return plan;
}

/** The def a plan was made from (its giver, its texts), when it is still the zone's at that entry; else null. */
export function questDef(zd: ZoneDef, plan: QuestPlan): QuestDef | null {
  const d = questOfEntry(zd, plan.quest);
  return d && d.name === plan.name ? d : null;
}

/** What a line asks for, in whole: kills, uses, items; one place; the ambushes of an escort. */
export function goalNeed(goal: QuestGoal): number {
  switch (goal.kind) {
    case 'kill': case 'loot': case 'gather': case 'use': case 'bring': return goal.count;
    case 'escort': return O.escort.ambushes;
    default: return 1;
  }
}

/** How much of a line is done: an item line reads what the bag holds (Classic's rule: what a given-up attempt kept counts), the others the task's count. */
export function goalGot(g: Game, t: ZoneTask, i: number): number {
  const goal = t.plan.goals[i];
  switch (goal.kind) {
    case 'loot': case 'gather': case 'bring': return Math.min(goal.count, itemCount(g.player, goal.item));
    case 'standing': return 1;
    default: return Math.min(goalNeed(goal), t.got[i] ?? 0);
  }
}

/**
 * A line is done. A `bring` line is the items the quest gave (or its chain, its spell or the vendor made): they are in the bag
 * when it is taken, and the hand-in is the ender's; a `standing` line was met for the quest to open.
 */
export const lineMet = (g: Game, t: ZoneTask, i: number): boolean => t.plan.goals[i].kind === 'bring' || t.plan.goals[i].kind === 'standing' || goalGot(g, t, i) >= goalNeed(t.plan.goals[i]);

/** The first line still to do, or −1: the objective is met. */
export const nextLine = (g: Game, t: ZoneTask): number => t.plan.goals.findIndex((_, i) => !lineMet(g, t, i));

/** A quest with nothing to do but be handed in: no goal, or only the items it gave (its ender walks onto the road: the `deliver` event). */
export const deliverOnly = (plan: QuestPlan): boolean => plan.goals.every((x) => x.kind === 'bring');

/**
 * What the quest asks, as the giver says it (lower case, no final period): « abattre 10 × Kobold Vermin », « rapporter 8 × Tough Wolf
 * Meat », « porter [Item] à Marshal Dughan »; a quest with no goal: « parler à X ».
 */
export function objectiveText(p: QuestPlan): string {
  const parts = p.goals.map((goal, i) => {
    const n = p.names[i];
    switch (goal.kind) {
      case 'kill': return tr`abattre ${goal.count} × ${n}`;
      case 'loot': return tr`rapporter ${goal.count} × ${n}`;
      case 'gather': return tr`ramasser ${goal.count} × ${n}`;
      case 'use': return tr`utiliser ${n}${goal.count > 1 ? tr` (${goal.count} fois)` : ''}`;
      case 'bring': return tr`porter [${n}] à ${p.ender}`;
      case 'explore': return tr`explorer ${n}`;
      case 'escort': return tr`escorter ${n} à travers ${O.escort.ambushes} embuscades`;
      case 'standing': return tr`gagner la confiance de ${n}`;
    }
  });
  return parts.length ? parts.join(', ') : tr`parler à ${p.ender}`;
}

/** One line of the tracker and the quest log: « Kobold Vermin : 7/10 », « Utiliser : X 0/1 », « Porter [X] à Y », « Escorter X : embuscade 1/2 ». */
export function goalLine(g: Game, t: ZoneTask, i: number): string {
  const goal = t.plan.goals[i];
  const n = t.plan.names[i];
  const got = goalGot(g, t, i);
  switch (goal.kind) {
    case 'kill': case 'loot': case 'gather': return tr`${n} : ${got}/${goal.count}`;
    case 'use': return tr`Utiliser : ${n} ${got}/${goal.count}`;
    case 'bring': return tr`Porter [${n}] à ${t.plan.ender}`;
    case 'explore': return tr`Explorer : ${n}`;
    case 'escort': return tr`Escorter ${n} : embuscade ${Math.min(got + 1, goalNeed(goal))}/${goalNeed(goal)}`;
    case 'standing': return tr`Réputation : ${n}`;
  }
}

/** The lines of the quest in hand (a quest with no goal: go and see the ender). */
export function objectiveLines(g: Game, t: ZoneTask): string[] {
  return t.plan.goals.length ? t.plan.goals.map((_, i) => goalLine(g, t, i)) : [tr`Parler à ${t.plan.ender}`];
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The quest in hand is given up: said, put behind the zone's others (questOver), what was collected kept in the bag and its given item
 * gone (quest-items.ts giveUpItems), it leaves the log, its objective step lost.
 */
export function giveUp(g: Game, t: ZoneTask, why: string): void {
  const z = g.zone;
  g.say(tr`Tu renonces à la quête « ${t.plan.name} » : ${why}.`, 'faint');
  questOver(g, t.plan.quest, true);
  giveUpItems(g, t.plan.def);
  questGroupEnd(g, t.plan.quest);
  const node = z.track[z.outing];
  if (node?.kind === 'objective') node.failed = true;
  logDrop(g, t);
  if (g.player.mapOrder?.kind === 'objective' && g.player.mapOrder.quest === t.plan.quest) endOrder(g, 'failed');
  g.touch('save', 'tracker', 'inventory');
}

/** The level a quest counts at: its own, else the zone's band held to the hero. */
const questLevel = (g: Game, plan: QuestPlan): number => plan.level ?? zoneLevel(g.player.level, questZone(g.content, plan.quest) ?? g.zoneDef());

/**
 * A quest's XP: its own (Classic's) or the genre's for its level, what it is still worth over its level (Classic's decay);
 * rounded like the game's. Nothing else: no distance, no share. Quest XP isn't shared, and a group adds nothing to it
 * (Classic's): a member along gets their own, at their level `L` (guild.ts sharedXp). `_at` (the step) is unused since
 * v121 (the distance pays no XP); it stays so the callers' argument order does.
 */
export function questXp(g: Game, plan: QuestPlan, _at: number = g.zone.outing, L: number = g.player.level): number {
  const ql = questLevel(g, plan);
  const full = plan.xp ?? questXpBase(ql);
  return roundQuestXp(full * questLevelK(L, ql));
}

/** What a quest of the world would pay the hero in XP now (the plan's questXp, for a def not taken yet; `listed` is the zone that lists it). */
export function questXpOf(g: Game, def: QuestDef, listed: ZoneDef): number {
  const ql = def.level ?? zoneLevel(g.player.level, listed);
  return roundQuestXp((def.xp ?? questXpBase(ql)) * questLevelK(g.player.level, ql));
}

/**
 * A quest's money: the dump's own (Classic's) and nothing else (issue #43, 2026-11-16): a quest the dump pays nothing
 * (about 71 % of them) pays no gold, there is no genre's table to fall back on (scale.ts `questMoney` stays for the
 * rares and the dashboard).
 */
export const questGold = (_g: Game, plan: QuestPlan): number => Math.round(plan.money ?? 0);

/**
 * Of a choice of rewards (a quest's, Classic's), the hero's pick: the biggest upgrade (items.ts bestSlot's gain), else
 * the one worth the most to sell, the first on a tie. Null when none of the ids is the world's. The template, unrolled (the reward then rolls its suffix: questReward).
 */
export function questPick(g: Game, ids: readonly string[]): Item | null {
  const items = ids.flatMap((id) => instantiate(g.content, id) ?? []);
  const gain = (it: Item) => (usable(g, it) ? (bestSlot(g.player, it, g.content)?.gain ?? 0) : 0);
  const up = items.filter((it) => gain(it) > 0);
  const by = (k: (it: Item) => number) => (a: Item | null, b: Item) => (!a || k(b) > k(a) ? b : a);
  return up.length ? up.reduce(by(gain), null) : items.reduce(by((it) => it.price), null);
}

/**
 * The food and drink a reward brings, as the hero gets them: by kind (a hero who doesn't drink gets food for the drink),
 * of the tier carried (none carried: the tier the innkeeper would sell them, Player.supplyPick's). For the frames, and
 * what questReward adds (up to CONFIG.supplies.max).
 */
export function rewardSupplies(g: Game, R: QuestReward): Array<{ kind: MealKind; n: number; tier: SupplyTier }> {
  const p = g.player;
  const n: Record<MealKind, number> = { food: 0, drink: 0 };
  n.food += Math.max(0, R.food ?? 0);
  n[supplyKinds(g).includes('drink') ? 'drink' : 'food'] += Math.max(0, R.drink ?? 0);
  return (['food', 'drink'] as const).filter((k) => n[k] > 0).map((kind) => ({ kind, n: n[kind], tier: p.supplies[kind] ? carriedTier(g, kind) : pickedTier(g, kind) }));
}

/**
 * A quest's own reward (QuestDef.reward: Classic's), the hero's alone: the items given and the pick of
 * a choice, straight to them like a purchase (an upgrade worn, else the bag; what the class can't use is junk the
 * innkeeper buys at night); food and drink to the supplies, up to CONFIG.supplies.max (rewardSupplies).
 */
function questReward(g: Game, plan: QuestPlan): void {
  const R = plan.reward;
  const p = g.player;
  const tally = g.zone.rewards;
  const give = (it: Item | null): void => {
    if (!it) return;
    g.say(msg`Récompense : ${it}.`, 'gold', 'loot');
    addBag(g, it);
    addLoot(g, it, ME, tr('Quête'));
    tally.items[it.quality]++;
  };
  for (const id of R.items ?? []) give(instantiate(g.content, id, g.rng.loot));
  // The pick is among unrolled templates; only the chosen reward rolls its suffix.
  // (A Unique choice the hero holds can't be picked: the turn-in is refused when all of them are held, quest-items.ts rewardBlock.)
  const open = R.choices?.filter((id) => !atUniqueLimit(g, id));
  const chosen = open?.length ? questPick(g, open) : null;
  if (chosen) give(instantiate(g.content, chosen.id!, g.rng.loot));
  let more = false;
  for (const { kind, n, tier } of rewardSupplies(g, R)) {
    const add = Math.min(n, CONFIG.supplies.max - p.supplies[kind]);
    if (add <= 0) continue;
    p.supplyLevel[kind] = tier.level;
    p.supplies[kind] += add;
    tally[kind] += add;
    more = true;
    g.say(msg`Récompense : ${add} × ${tierRef(g.content, tier)}.`, 'gold', 'loot');
  }
  if (more || R.items?.length || R.choices?.length) g.touch('inventory', 'hud', 'save', 'tracker', 'shop');
}

/** The quest's reward, then the quest list moves on and partners count it. */
export function questDone(g: Game, plan: QuestPlan): void {
  const z = g.zone;
  const p = g.player;
  const zd = g.zoneDef();
  // The ender takes the quest's items (and its cost) first: their cells are free for the reward.
  turnInItems(g, plan.def);
  z.decide = true;
  const xp = questXp(g, plan);
  // At the level cap a quest pays its RewMoneyMaxLevel in place of the XP (CMaNGOS Player::RewardQuest), on top of its own money.
  const cash = questGold(g, plan) + (p.level >= CONFIG.levels.max ? (plan.def.moneyMax ?? 0) : 0);
  // Its reputation with each faction it rewards, said with the reward (at the level cap, in place of the XP).
  const repText = questReps(g, plan)
    .flatMap(({ faction, points }) => {
      const rep = gainReputation(g, faction.id, points);
      return rep ? [tr`+${thousands(rep)} réputation auprès ${ofName(faction.name)}`] : [];
    })
    .join(', ');
  if (p.level >= CONFIG.levels.max) {
    const reward = [repText, cash ? money(cash) : ''].filter(Boolean).join(tr(' et '));
    g.say(tr`Quête terminée : ${plan.name}.${reward ? ` ${reward}.` : ''}`, 'gold');
  } else {
    gainXP(g, xp, tr`Quête terminée : ${plan.name}. +${thousands(xp)} XP${cash ? tr` et ${money(cash)}` : ''}.`, 'gold');
    if (repText) g.say(`${repText}.`, 'faint');
  }
  // Its own reward (Classic's): after the XP, so an item for the level just reached is worn at once.
  questReward(g, plan);
  p.gold += cash;
  stat(g, 'goldQuests', cash);
  stat(g, 'questsDone');
  z.quests++;
  const wasDone = zoneProgress(g, zd)[0];
  questOver(g, plan.quest, false);
  const [done, all] = zoneProgress(g, zd);
  if (done === all && wasDone < all) g.say(tr`Tu as terminé toutes les quêtes ${ofName(zd.name)} !`, 'gold', undefined, 'zone');
  checkAch(g, 'quests');
  checkAch(g, 'lore', zd.id);
  for (const m of g.group) if (m.temp && m.forQuest == null) partnerQuest(m);
  // The companion did it too: its XP at their level.
  sharedXp(g, g.group, (level) => questXp(g, plan, z.outing, level));
  g.touch('party', 'tracker', 'save', 'hud');
  g.group.filter((m) => m.temp && m.forQuest == null && (m.questsLeft ?? 0) <= 0).forEach((m) => zoneLeave(g, m, g.content.barks.partnerLeaves));
  questGroupEnd(g, plan.quest);
}

/**
 * The kills of a fight count on a quest: every monster of the pull is a kill of its target or a credit (a kill line's count, capped).
 * Returns whether any line of the quest moved.
 */
export function questKills(g: Game, t: ZoneTask, mobId: string, n: number): boolean {
  let moved = false;
  t.plan.goals.forEach((goal, i) => {
    if (goal.kind !== 'kill' || !(goal.target === mobId || goal.credit?.includes(mobId))) return;
    const before = t.got[i] ?? 0;
    t.got[i] = Math.min(goal.count, before + n);
    if (t.got[i] === before) return;
    moved = true;
    g.say(tr`${t.plan.names[i]} : ${t.got[i]}/${goal.count}`, 'dim', 'loot');
    g.emit({ type: 'questItem', by: 'kill' });
    g.touch('tracker');
  });
  return moved;
}

/** A fight's kills count for every quest of the log that hunts the monster, not only the one being worked (the quest log's tally counts the kills that paid two or more). */
export function creditKills(g: Game, mobId: string, n: number): void {
  const z = g.zone;
  let paid = 0;
  for (const t of [...z.log]) if (!t.done && questKills(g, t, mobId, n)) paid++;
  if (paid >= 1) z.tally.credited++;
  if (paid >= 2) z.tally.shared++;
}

/** What the bag holds of the quest's item lines is said when it grows (« Tough Wolf Meat : 5/8 »), once the loot is in. */
export function questItemsSaid(g: Game, t: ZoneTask): void {
  t.plan.goals.forEach((goal, i) => {
    if (goal.kind !== 'loot' && goal.kind !== 'gather') return;
    const now = goalGot(g, t, i);
    if (now <= (t.got[i] ?? 0)) return t.got[i] = now;
    t.got[i] = now;
    g.say(tr`${t.plan.names[i]} : ${now}/${goal.count}`, 'dim', 'loot');
    g.emit({ type: 'questItem', by: goal.kind === 'gather' ? 'object' : 'kill' });
    g.touch('tracker');
  });
}

/**
 * What the objective step `n` (the current one) plays as an event instead of a fight, from the quest's next line: a gathering or a use
 * (`gather`, with its goal), a place to discover (`explore`), the ender walking onto the road for a quest with nothing else to do
 * (`deliver`); null for a fight, a met objective (its turn-in), or any other step. The road reads it (render/walk.ts, road-nodes.ts).
 */
export function objectiveEvent(g: Game, n: OutingNode | undefined): { kind: 'gather' | 'explore' | 'deliver'; goal: number } | null {
  const z = g.zone;
  if (!n || n.kind !== 'objective') return null;
  // The quest being worked when the step is the current one (the log's next, before the step has begun); else the plan the step was rolled with, its first line.
  const t = n === z.track[z.outing] ? logWork(g) : null;
  const plan = t?.plan ?? n.plan;
  if (!plan) return null;
  if (t && (t.done || t.ambush)) return null;
  const i = t ? nextLine(g, t) : plan.goals.findIndex((x) => x.kind !== 'bring' && x.kind !== 'standing');
  if (i < 0) return deliverOnly(plan) ? { kind: 'deliver', goal: -1 } : null;
  const goal = plan.goals[i];
  return goal.kind === 'gather' || goal.kind === 'use' ? { kind: 'gather', goal: i } : goal.kind === 'explore' ? { kind: 'explore', goal: i } : null;
}

/**
 * The quest is taken: it enters the log (the end of it), its given item in the bag (and the vendor's bought), it leaves the put-off list. The
 * caller checked the room in the log, the bag and the gold (takeBlock). A quest already in the log is returned as it is.
 */
export function takeQuest(g: Game, plan: QuestPlan): ZoneTask {
  const z = g.zone;
  const held = logTask(g, plan);
  if (held) return held;
  takeItems(g, plan.def);
  g.player.questsLater = g.player.questsLater.filter((e) => e !== plan.quest);
  // What the quest counted on an earlier outing is still counted (Player.questGot: the task shares its array, so it is kept as it grows).
  const before = plan.quest >= 0 ? g.player.questGot[plan.quest] : undefined;
  const got = plan.goals.map((_, i) => before?.[i] ?? 0);
  if (plan.quest >= 0) g.player.questGot[plan.quest] = got;
  const zone = questZone(g.content, plan.quest)?.id ?? g.player.zone;
  const t: ZoneTask = { plan, zone, got, tries: 0, turns: 0, ready: false };
  z.log.push(t);
  // A quest with nothing to do but be handed in, whose ender stands in another zone than the one that lists it, is met as it is taken: it is worked nowhere, the planner takes the hero to its ender (a held one
  // counted as work here looked like two minutes of it, for ever: a trace of a hero 22 hours in Alterac Mountains with a delivery for Dun Morogh).
  if (deliverOnly(plan) && !enderZones(g, plan.def, zone).includes(zone)) t.done = true;
  // (What the bag already holds of its items is said as it is.)
  t.plan.goals.forEach((goal, i) => {
    if (goal.kind === 'loot' || goal.kind === 'gather') t.got[i] = goalGot(g, t, i);
  });
  g.say(before?.some((n) => n > 0) ? tr`Tu reprends la quête « ${plan.name} » : ${objectiveText(plan)}.` : tr`Nouvelle quête : « ${plan.name} » : ${objectiveText(plan)}.`, 'gold');
  g.touch('tracker', 'save', 'inventory');
  return t;
}

/**
 * The quest is put off: the bag has no room for it or the purse can't pay (quest-items.ts takeBlock). It goes behind the others in the
 * zone's list (Player.questsLater) and comes back once the hero can take it.
 */
export function putOff(g: Game, plan: QuestPlan, why: string): void {
  const later = g.player.questsLater;
  if (plan.quest >= 0 && !later.includes(plan.quest)) later.push(plan.quest);
  stat(g, 'questsPutOff');
  g.say(tr`« ${plan.name} » attendra : ${why}`, 'orange');
  questGroupEnd(g, plan.quest);
  g.touch('tracker', 'save');
}

/** A quest of the log is put off (its progress kept in Player.questGot): it leaves the log, goes behind the zone's others and comes back once the hero can take it (quest-items.ts takeBlock). The caller moves on. */
export function putOffTask(g: Game, t: ZoneTask, why: string): void {
  if (t.done) {
    const tl = tallyOf(g).travel;
    tl.putOffMet++;
    tl.putOffXp += questXp(g, t.plan);
  }
  putOff(g, t.plan, why);
  logDrop(g, t);
  g.touch('save', 'tracker', 'inventory');
}

/** A ready quest's reward frame at a giver (or at the inn): the quest is done when it ends (« Terminer la quête », or its time). */
export function startTurnIn(g: Game, plan: QuestPlan): void {
  startEvent(g, 'turnin');
  g.zone.event!.plan = plan;
  g.emit({ type: 'questTurnIn' });
}

/** « Accepter » on the giver's frame (its × and Escape too): the quest is taken at once. Outside that frame, nothing. */
export function acceptQuest(g: Game): boolean {
  const z = g.zone;
  if (g.mode !== 'zone' || z.phase !== 'event' || z.event?.kind !== 'offer') return false;
  // No room in the bag, or no gold for it: the frame stays up (« Accepter » is greyed), and the quest is put off when its time runs out.
  const plan = z.event.plan;
  const why = plan ? takeBlock(g, plan.def) : null;
  if (why) {
    g.say(why, 'red');
    return false;
  }
  eventEnd(g);
  return true;
}

/** « Terminer la quête » on the reward frame (its × and Escape too): the reward at once. Outside that frame, nothing. */
export function completeQuest(g: Game): boolean {
  const z = g.zone;
  if (g.mode !== 'zone' || z.phase !== 'event' || z.event?.kind !== 'turnin') return false;
  eventEnd(g);
  return true;
}

/** An event of the objective is over (no loot window open): the quest is ready if every line is met (the step is over), else the next turn at once (the walk is skipped). */
export function objectDone(g: Game, t: ZoneTask): void {
  const z = g.zone;
  refreshLog(g);
  if (t.done && !t.ambush) return finishObjective(g, t);
  z.phase = 'wait';
  // The walk to the next turn is skipped: the event was played where the group stands.
  skipWalk(g);
}

/** What the hero could pay the Forge with at the inn now: their gold and the junk the innkeeper buys (innSale), in copper. */
export const purse = (g: Game): number => g.player.gold + g.player.bag.reduce((s, it) => s + (isJunk(g, it) ? worth(it) : 0), 0);
