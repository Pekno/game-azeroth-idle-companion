import { tr } from '../../i18n/index.ts';
import { isEliteRank, type MobDef, type NodeDef, type QuestDef, type Spot } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { roadK } from '../mount.ts';
import { mourning } from './mourn.ts';
import { afterStep, markStep } from './step.ts';
import { xpTotal } from './summary.ts';
import { carriedTier, foeCost, foeSeconds, supplyKinds, supplyRate, usesMana } from '../road.ts';
import { restK } from '../racial-world.ts';
import { startMeal } from './cast.ts';
import { mobXp } from '../scale.ts';
import { meetLevel, pullPool } from './mobs.ts';
import { isRareRank } from '../rares.ts';
import { wouldPull } from './fight.ts';
import { legMs } from './path.ts';
import { logFull, giverSpots, roomMaker } from './log.ts';
import { workable } from './danger.ts';
import { listedZone, offersAt } from './where.ts';
import { questXpOf } from './quests.ts';
import { takeBlock } from '../quest-items.ts';
import { questEntry, questLogged } from '../quests.ts';
import { aggroYd } from './spawns.ts';
import { rollLoot } from '../loot-table.ts';
import { fnv1a, Rng } from '../rng.ts';
import { routeAhead, routed } from './stops.ts';
import { questWorkMs } from './plan.ts';
import type { OutingNode, RoadKind, RoadMoment, RoadOption, RoadPick, WalkLeg } from './types.ts';
import { heroAt, homeSpot, nearestSpot, realWalks, type Pt } from './walk.ts';

const M = CONFIG.zone.roadMoments;
const O = CONFIG.zone.objectives;
const Z = CONFIG.zone;

/** The player's answer to the open « Sur la route » frame (issue #482): ignored unless it names the open moment and one of its options; « Attendre » closes the frame. */
export function roadChoice(g: Game, id: number, pick: RoadPick): void {
  const m = g.zone.moment;
  if (!m || m.id !== id || m.waitUntil !== undefined || !m.options.some((o) => o.pick === pick) || gone(g)) return;
  resolve(g, pick);
}

/**
 * The open moment is void once its node is no longer the step under way of a walk: an order went ahead of it (#500), the hero was sent elsewhere. The frame
 * closes and nothing is skipped: the node, already asked, plays as it does without moments when its turn comes. True when it was void.
 */
function gone(g: Game): boolean {
  const z = g.zone;
  const node = z.track[z.outing];
  if (z.phase === 'wait' && node?.asked && !node.done) return false;
  z.moment = null;
  g.touch('pops', 'tracker');
  return true;
}

/** The words the chat says the moment's subject with. */
const subject = (m: RoadMoment): string => (m.kind === 'camp' ? tr('les joueurs ennemis') : m.name);

/**
 * Raises the moment the node at `z.outing` makes on the walk just planned to it (called from the zone step's `wait` phase). One timed frame at a time: not
 * while an invite, an offer, a loot window, the night's shop, a trip, the release popup or a finder proposal is open, and not with no budget left: the node then
 * plays as it does without moments. Marks the node asked, nothing is drawn.
 */
export function raiseMoment(g: Game): boolean {
  const z = g.zone;
  if (g.mode !== 'zone' || z.moment || z.travel || z.hearth || z.shop || z.invite || z.offer || g.loot || mourning(g)) return false;
  if (g.queue?.phase === 'prop' || g.bgQueue?.phase === 'prop') return false;
  const node = z.track[z.outing];
  const leg = z.leg;
  if (!node || !leg || leg.done || leg.step !== z.outing || !roadKindOf(g, node) || budgetLeft(g) <= 0) return false;
  const m = priceMoment(g, node, leg);
  if (!m) return false;
  node.asked = true;
  z.moment = m;
  if (m.quest) z.roads.givers.add(m.quest);
  z.roads.raised++;
  z.roads.lastAt = g.time;
  z.roads.seq++;
  g.emit({ type: 'roadMoment' });
  g.touch('pops');
  return true;
}

/** The time, in ms, a way around a monster's aggro range adds: half its circle walked in place of its diameter, at the hero's pace on the road. */
const aroundMsOf = (g: Game, mob: MobDef): number => ((Math.PI - 2) * aggroYd(mob, g.player.level) / (CONFIG.zone.pace.runYps * roadK(g))) * 1000;

/**
 * A pack met on the way (#499) that the group would not pull (fight.ts `wouldPull`: the pull's own rule) is gone around when no moment asked about it, at the time
 * a « Contourner » costs: he sees monsters that stand together before they see him. A pack he was asked about is his answer; one within his reach is fought.
 * Asked by `nextStep` (step.ts) before the fight, which then passes the step: the time is added to the next walk (`aroundMs`).
 */
export function shunPack(g: Game, node: OutingNode): boolean {
  if (node.kind !== 'fight' || !node.met || node.asked || !node.pack || !node.mob || wouldPull(g, node.pack)) return false;
  g.zone.aroundMs = sec(aroundMsOf(g, node.mob));
  node.around = true;
  g.say(tr`Tu contournes ${packName(node)} (+${Math.round(g.zone.aroundMs / 1000)} s).`, 'faint');
  return true;
}

/** A pack's names, each kind once with its count (« 2 × Bloodsail Raider, Bloodsail Mage »); a monster alone, its name. */
function packName(node: OutingNode): string {
  const n = new Map<string, number>();
  for (const m of node.pack ?? []) n.set(m.mob.name, (n.get(m.mob.name) ?? 0) + 1);
  return n.size ? [...n].map(([name, k]) => (k > 1 ? `${k} × ${name}` : name)).join(', ') : node.mob?.name ?? '';
}

/** An open moment's tick: the walk stands still. The timer runs to its default; « Attendre » runs to its end, then the players are gone or still there. */
export function momentStep(g: Game, dt: number): void {
  const m = g.zone.moment;
  if (!m || gone(g)) return;
  if (m.waitUntil !== undefined) {
    if (g.time < m.waitUntil) return;
    if (g.rng.pvp.chance(M.pvpLeave)) {
      if (g.zone.sum) g.zone.sum.roads.n++;
      return resolve(g, 'skip', tr('Les joueurs sont partis.'));
    }
    return resolve(g, 'fight');
  }
  m.t += dt;
  if (m.t >= m.dur) resolve(g, m.defaultPick);
}

function resolve(g: Game, pick: RoadPick, line?: string): void {
  const z = g.zone;
  const m = z.moment;
  if (!m) return;
  const opt = m.options.find((o) => o.pick === pick);
  if (pick === 'wait') {
    m.waitUntil = g.time + M.pvpWaitMs;
    g.say(tr`Tu attends : ${subject(m)}.`, 'faint');
    g.touch('pops');
    return;
  }
  const node = z.track[z.outing];
  z.moment = null;
  g.touch('pops', 'tracker');
  // A giver passed by: « Continuer » closes the frame and skips nothing; « Prendre la quête » puts the giver's stop ahead of the node (the hub plays it).
  if (pick === 'on') return;
  if (pick === 'take') return takeGiver(g, m);
  if (pick === 'help') return helpStranger(g, m);
  // Arriving hurt: « Se reposer » sits down now (the walk goes on from where it stopped, the node already asked); « Continuer » pushes on and fights hurt.
  if (pick === 'rest' || pick === 'push') {
    if (pick === 'push') {
      if (node && z.sum) node.roadPick = { xp0: xpTotal(g.player.level, g.player.xp), gathers0: z.sum.gathers };
      g.say(tr('Tu continues, blessé.'), 'faint');
    } else startMeal(g, Z.rest.eatBelow, tr('Tu te reposes avant le combat'));
    return;
  }
  if (pick === 'go' || pick === 'fight') {
    if (node && z.sum) node.roadPick = { xp0: xpTotal(g.player.level, g.player.xp), gathers0: z.sum.gathers };
    g.say(pick === 'go' ? tr`Tu vas vers ${subject(m)}.` : tr`Tu engages ${subject(m)}.`, 'faint');
    return;
  }
  // skip, around: the node is passed unplayed.
  if (pick === 'around') {
    z.aroundMs = opt?.addMs ?? 0;
    if (node) node.around = true;
    g.say(tr`Tu contournes ${subject(m)} (+${Math.round(z.aroundMs / 1000)} s).`, 'faint');
  } else g.say(line ?? tr('Tu continues ta route.'), 'faint');
  markStep(g);
  z.leg = null;
  afterStep(g);
}

/** « Aider »: the stranger's attacker is fought where they stand, before the stranger's own node, which greets after as it does without moments. */
function helpStranger(g: Game, m: RoadMoment): void {
  const z = g.zone;
  const mob = m.mob ? g.zoneDef().mobs.find((x) => x.id === m.mob) : undefined;
  const node = z.track[z.outing];
  if (!mob || !node || !z.sum) return;
  z.track.splice(z.outing, 0, { kind: 'fight', mob, met: true, help: true, ...(node.at ? { at: [node.at[0], node.at[1]] as [number, number] } : {}), roadPick: { xp0: xpTotal(g.player.level, g.player.xp), gathers0: z.sum.gathers } });
  g.say(tr`Tu viens en aide à un aventurier : ${mob.name}.`, 'faint');
  z.leg = null;
  z.t = 0;
}

/** « Prendre la quête »: the giver's stop is spliced at the step under way, as an order's is (order.ts `applyOrder`), and the walk to the node is dropped. */
function takeGiver(g: Game, m: RoadMoment): void {
  const z = g.zone;
  const found = m.quest !== undefined && z.leg ? passingGiver(g, z.leg, m.quest) : null;
  const at = found?.at;
  if (!at || !z.sum) return;
  const here = heroAt(g);
  z.at = [here[0], here[1]];
  z.atZone = g.player.zone;
  z.track.splice(z.outing, 0, { kind: 'quest', at: [at[0], at[1]], passing: true, roadPick: { xp0: xpTotal(g.player.level, g.player.xp), gathers0: z.sum.gathers } });
  g.say(tr`Tu t’arrêtes voir ${found.def.giver ?? m.name}.`, 'faint');
  z.leg = null;
  z.t = 0;
}

/** A quest's key in the outing's offered givers: its dump id, else its name. */
const giverKey = (def: QuestDef): string => def.id ?? def.name;

/** The distance from `p` to the segment a → b. */
function toSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  return dist(p, [a[0] + t * dx, a[1] + t * dy]);
}

/**
 * The quest giver the walk `leg` passes within `giverYd` of, that the hero does not hold and the planner has not put on the track near its giver: the nearest
 * one, with where he stands and what the quest pays in XP. Read-only, no draw. Null: none (or a giver this outing already offered).
 */
export function passingGiver(g: Game, leg: WalkLeg, again?: string): { def: QuestDef; at: Spot; xp: number; d: number } | null {
  const z = g.zone;
  const zd = g.zoneDef();
  const full = logFull(g);
  if (full && !roomMaker(g)) return null;
  const hubs = z.track.slice(z.outing).filter((n) => n.kind === 'quest' && n.at);
  let best: { def: QuestDef; at: Spot; xp: number; d: number } | null = null;
  for (const def of offersAt(g, zd)) {
    const entry = questEntry(def);
    if (questLogged(g, entry) || z.log.some((t) => t.plan.def === def) || (z.roads.givers.has(giverKey(def)) && giverKey(def) !== again)) continue;
    if (!workable(g, def, zd) || takeBlock(g, def)) continue;
    const spots = giverSpots(g, def, listedZone(g, def)?.id);
    let hit: { at: Spot; d: number } | null = null;
    for (const s of spots) {
      const d = toSegment([s[0], s[1]], leg.from, leg.to);
      if (d <= M.giverYd && (!hit || d < hit.d)) hit = { at: s, d };
    }
    if (!hit) continue;
    const spot = hit.at;
    if (hubs.some((n) => dist(n.at!, [spot[0], spot[1]]) <= CONFIG.zone.walk.hubRadius)) continue;
    if (!best || hit.d < best.d) best = { def, at: spot, xp: questXpOf(g, def, listedZone(g, def) ?? zd), d: hit.d };
  }
  return best;
}

/**
 * The monster that attacks the stranger of a `help` moment (wave 2, issue #532): one of the zone's ordinary pull monsters, with no elite and no rare, by the
 * moment's id. Read-only, no draw. Null: the zone has none.
 */
export function attackerOf(g: Game, id: number): MobDef | null {
  const pool = pullPool(g).filter((m) => !isEliteRank(m.rank) && !isRareRank(m.rank));
  return pool.length ? pool[id % pool.length] : null;
}

/** The life (or mana) points a second the hero's rest gives back: the meal of the tier he carries, if any, plus the natural rest, times Regeneration's factor. */
function restRate(g: Game, kind: 'food' | 'drink', have: number): number {
  return ((have > 0 ? supplyRate(g, kind, carriedTier(g, kind)) : 0) + Z.rest.natural) * restK(g);
}

/** True when the hero arrives hurt or low on mana (below `hurt.life` / `hurt.mana`) with no healer in the group to mend him: wave 2's `hurt` (issue #532). */
export function hurtNow(g: Game): boolean {
  const me = g.group[0];
  if (g.mode !== 'zone' || !me || me.hp <= 0) return false;
  if (g.hero.style === 'heal' || g.group.some((m) => !m.me && m.role === 'heal')) return false;
  return me.hp < M.hurt.life * 100 || (usesMana(g) && me.mana < M.hurt.mana * 100);
}

/** What the hero's state is, for the frame: the cause a `hurt` moment names (the life first). */
export const hurtCause = (g: Game): 'life' | 'mana' => (g.group[0].hp < M.hurt.life * 100 ? 'life' : 'mana');

/**
 * The game ms a meal of the tier the hero carries takes to bring his life and mana to full, from where they stand now: each kind's meal rate plus the natural
 * rest, times Regeneration's factor (`restK`); the natural rest alone with nothing to eat or drink. The slower of the two (they go together). Read-only.
 */
export function restMs(g: Game): number {
  const me = g.group[0];
  const left = (kind: 'food' | 'drink', have: number, now: number): number => (Math.max(0, 100 - now) / restRate(g, kind, have)) * 1000;
  const food = left('food', g.player.supplies.food, me.hp);
  const drink = usesMana(g) && supplyKinds(g).includes('drink') ? left('drink', g.player.supplies.drink, me.mana) : usesMana(g) ? left('drink', 0, me.mana) : 0;
  return Math.max(food, drink);
}

/**
 * What kind of moment a node of the route can raise, else null: the one predicate of the rule (#482). A rare or a node the player's goal did not make, a camp of
 * enemy players, an elite or a pack the group would not pull (fight.ts `wouldPull`) met on the path. Never a goal's stop, a node an order placed (#500: an order is already a choice, and the default would skip what
 * the player asked for), a failed or done one, one already asked, or a track that is not the route's.
 */
export function roadKindOf(g: Game, node: OutingNode): RoadKind | null {
  if (node.failed || node.done || node.asked || node.order || !routed(g)) return null;
  const first = ((): RoadKind | null => {
    switch (node.kind) {
      case 'rare': return node.goal ? null : 'rare';
      case 'node': return node.goal ? null : 'node';
      case 'pvp': return node.pvp?.length ? 'camp' : null;
      case 'adventurer': return attackerOf(g, g.zone.roads.seq + 1) ? 'help' : null;
      case 'fight': return node.met && node.mob && (isEliteRank(node.mob.rank) || (node.pack && !wouldPull(g, node.pack))) ? 'pack' : null;
      default: return null;
    }
  })();
  if (first) return first;
  // Wave 2 (issue #532): a pack the group would pull, reached hurt (a rare, a camp and an objective eat first: the other kinds above).
  if (node.kind === 'fight' && node.met && !node.help && (node.mob ?? g.zone.leg?.mob) && hurtNow(g)) return 'hurt';
  // Wave 2: a quest giver near the walk to the node under way.
  const z = g.zone;
  const leg = z.leg;
  if (node.kind === 'quest' || node.kind === 'town' || node !== z.track[z.outing] || !leg || leg.done || leg.step !== z.outing || !realWalks(g)) return null;
  return passingGiver(g, leg) ? 'giver' : null;
}

/**
 * The moments this outing can still raise: what its length has earned (none before `leadMs`, then one more every `everyMs`, at most `max`) less those raised,
 * and none within `gapMs` of the last. An outing with no summary (resumed from a save) raises none. Read-only, no draw.
 */
export function budgetLeft(g: Game): number {
  const z = g.zone;
  if (!z.sum) return 0;
  const elapsed = g.time - z.sum.t;
  if (elapsed < M.leadMs) return 0;
  const allowed = Math.min(M.max, 1 + Math.floor((elapsed - M.leadMs) / M.everyMs));
  if (g.time - z.roads.lastAt < M.gapMs) return 0;
  return Math.max(0, allowed - z.roads.raised);
}

const sec = (ms: number): number => Math.round(ms / 1000) * 1000;
const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Risk pips of a fight that costs `cost` of the hero's life: up to `low` of the objectives' cost cap is 1, up to `mid` is 2, above is 3. */
function pips(cost: number): 1 | 2 | 3 {
  return cost <= M.risk.low * O.maxCost ? 1 : cost <= M.risk.mid * O.maxCost ? 2 : 3;
}

/** The stop after the one at `z.outing` that has a place, else where the hero's way home starts (the inn). */
function nextStop(g: Game): Pt {
  const z = g.zone;
  for (let i = z.outing + 1; i < z.track.length; i++) {
    const at = z.track[i].at;
    if (at) return [at[0], at[1]];
  }
  return homeSpot(g).at;
}

/**
 * The time, in ms, a stop off the path costs on top of the walk it replaces: here → the place → the next stop, less here → the next stop straight, at the
 * leg's own pace. The way here → the place is the leg's own time (`legMs`, the path the walk follows), the other two are straight lines.
 */
function detourMs(g: Game, leg: WalkLeg): number {
  const k = roadK(g);
  const there = legMs(leg, k);
  if (!(there > 0) || leg.flat) return 0;
  const ypms = leg.yd > 0 ? leg.yd / there : CONFIG.zone.pace.runYps / 1000 / k;
  const next = nextStop(g);
  return Math.max(0, there + dist(leg.to, next) / ypms - dist(leg.from, next) / ypms);
}

/** The rolls a node's worth averages over (#562). */
const WORTH_ROLLS = 8;

/**
 * One gathering of a node, in copper at the vendor's price (#562): the mean of `WORTH_ROLLS` rolls of its loot table on a stream of its own, seeded by
 * its id, so no game stream is drawn and the same node is always worth the same. No looter: quest and conditioned rows count for nothing.
 */
export function nodeWorth(g: Game, node: NodeDef): number {
  const rng = new Rng(fnv1a(node.id));
  let copper = 0;
  for (let i = 0; i < WORTH_ROLLS; i++) for (const d of rollLoot(rng, g.content, node.loot)) copper += (g.content.items[d.id]?.price ?? 0) * d.count;
  return copper / WORTH_ROLLS;
}

/**
 * A road fight against `n` of `mob`, priced (#565): the level the hero meets it at, the XP of its kill, its time and its risk. The time is what the code plays
 * around the kill too: the engine's time to kill, the loot window of each corpse, and the rest that gives back the life the fight costs (an outing rests below
 * `rest.hpBelow`, so each fight owes its share). The risk reads that cost against the life the hero has now, as « arriving hurt » does.
 */
function foe(g: Game, mob: MobDef, n = 1): { level: number; xp: number; ms: number; risk: 1 | 2 | 3 } {
  const L = g.player.level;
  const level = meetLevel(mob, L);
  const xp = mobXp(L, level, isEliteRank(mob.rank), g.content.creatures[mob.id]?.xpK ?? 1) * n;
  const cost = foeCost(g, mob.id, level, n);
  const rest = ((cost * 100) / restRate(g, 'food', g.player.supplies.food)) * 1000;
  const life = Math.max(0.01, (g.group[0]?.hp ?? 100) / 100);
  return { level, xp, ms: foeSeconds(g, mob.id, level) * 1000 * n + CONFIG.loot.window.ms * n + rest, risk: pips(cost / life) };
}

const bits = (n: number, one: string, many: string): string => `${n} ${n > 1 ? many : one}`;

/**
 * The moment the node at `z.outing` raises on the walk `leg` planned to it, with its options priced (the default first, at no risk), or null when the node
 * raises none or cannot be priced. Every number is read from the code that plays the node: the leg's time, the aggro radius, the fight's estimate, the kill's
 * XP. Read-only: it marks nothing and draws nothing; `raiseMoment` does.
 */
export function priceMoment(g: Game, node: OutingNode, leg: WalkLeg): RoadMoment | null {
  const m = price(g, node, leg);
  // A fight the engine cannot finish (an unbeatable rare) has no time to show: no moment.
  return m && m.options.every((o) => Number.isFinite(o.addMs) && Number.isFinite(o.xp)) ? m : null;
}

function price(g: Game, node: OutingNode, leg: WalkLeg): RoadMoment | null {
  const kind = roadKindOf(g, node);
  if (!kind) return null;
  // Wave 2's kinds are priced by the steps that raise them (issue #532).
  const z = g.zone;
  const L = g.player.level;
  const base = { id: z.roads.seq + 1, kind, step: z.outing, t: 0, dur: M.timerMs[kind] };
  const skip = (label: string, addMs = 0): RoadOption => ({ pick: 'skip', label, addMs, risk: 0, xp: 0, reward: '' });
  if (kind === 'giver') {
    const f = passingGiver(g, leg);
    if (!f) return null;
    const there = legMs(leg, roadK(g));
    const ypms = there > 0 && leg.yd > 0 ? leg.yd / there : CONFIG.zone.pace.runYps / 1000 / roadK(g);
    const xp = Math.round(f.xp);
    const name = f.def.giver ?? f.def.name;
    return {
      ...base, name, quest: giverKey(f.def), defaultPick: 'on',
      options: [
        { pick: 'on', label: tr('Continuer'), addMs: 0, risk: 0, xp: 0, reward: '' },
        // The quest's XP comes at its hand-in, after its work (#564): the time is the detour and the work the planner prices for it.
        { pick: 'take', label: tr('Prendre la quête'), addMs: sec(2 * f.d / ypms + CONFIG.zone.eventMs.quest + CONFIG.zone.eventMs.offer + questWorkMs(g, f.def)), risk: 0, xp, reward: tr`${xp} XP à la remise, « ${f.def.name} »` },
      ],
    };
  }
  if (kind === 'hurt') {
    const mob = node.mob ?? leg.mob;
    if (!mob) return null;
    const me = g.group[0];
    const rest = sec(restMs(g));
    const cost = foeCost(g, mob.id, meetLevel(mob, L));
    return {
      ...base, name: hurtCause(g) === 'life' ? tr('blessé') : tr('à court de mana'), defaultPick: 'rest',
      options: [
        { pick: 'rest', label: tr('Se reposer'), addMs: rest, risk: 0, xp: 0, reward: '' },
        { pick: 'push', label: tr('Continuer'), addMs: 0, risk: pips(cost / Math.max(1, me.hp / 100)), xp: 0, reward: tr`évite ~${Math.round(rest / 1000)} s de repos` },
      ],
    };
  }
  if (kind === 'help') {
    const mob = attackerOf(g, base.id);
    if (!mob) return null;
    const f = foe(g, mob);
    const xp = Math.round(f.xp);
    return {
      ...base, name: mob.name, mob: mob.id, defaultPick: 'on',
      options: [
        { pick: 'on', label: tr('Continuer'), addMs: 0, risk: 0, xp: 0, reward: '' },
        { pick: 'help', label: tr('Aider'), addMs: sec(f.ms), risk: f.risk, xp, reward: tr`${mob.name}, ${xp} XP` },
      ],
    };
  }
  if (kind === 'rare' && node.mob) {
    const f = foe(g, node.mob);
    const xp = Math.round(f.xp);
    return {
      ...base, name: node.mob.name, defaultPick: 'skip',
      options: [skip(tr('Continuer')), { pick: 'go', label: tr('Y aller'), addMs: sec(detourMs(g, leg) + f.ms), risk: f.risk, xp, reward: tr`rare, ${xp} XP` }],
    };
  }
  if (kind === 'node' && node.node) {
    return {
      ...base, name: node.node.name, defaultPick: 'skip',
      options: [skip(tr('Continuer')), { pick: 'go', label: tr('Détour'), addMs: sec(detourMs(g, leg) + CONFIG.zone.route.gatherMs), risk: 0, xp: 0, reward: tr`1 récolte : ${node.node.name}`, copper: nodeWorth(g, node.node) }],
    };
  }
  if (kind === 'pack' && node.mob) {
    // An elite alone, or the monsters that come together (#499): each priced, the pack beyond the pull's cap by the rule that raised it.
    const many = (node.pack?.length ?? 0) > 1;
    const foes = many ? node.pack!.map((m) => foe(g, m.mob)) : [foe(g, node.mob)];
    const xp = Math.round(foes.reduce((s, f) => s + f.xp, 0));
    return {
      ...base, name: packName(node), defaultPick: 'around',
      options: [
        { pick: 'around', label: tr('Contourner'), addMs: sec(aroundMsOf(g, node.mob)), risk: 0, xp: 0, reward: '' },
        { pick: 'fight', label: tr('Combattre'), addMs: sec(foes.reduce((s, f) => s + f.ms, 0)), risk: many ? 3 : foes[0].risk, xp, reward: many ? tr`${foes.length} monstres, ${xp} XP` : tr`élite, ${xp} XP` },
      ],
    };
  }
  if (kind === 'camp' && node.pvp?.length) {
    const n = node.pvp.length;
    const top = Math.max(...node.pvp.map((e) => e.level));
    const risk = Math.max(1, Math.min(3, n + (top - L >= 3 ? 1 : 0))) as 1 | 2 | 3;
    const options: RoadOption[] = [{ pick: 'around', label: tr('Contourner'), addMs: M.pvpAroundMs, risk: 0, xp: 0, reward: '' }];
    // The PvP fight has no estimate of its own: one typical monster of the zone, once for each enemy.
    const typical = pullPool(g)[0];
    if (typical) options.push({ pick: 'fight', label: tr('Combattre'), addMs: sec(foeSeconds(g, typical.id, meetLevel(typical, L)) * 1000 * n), risk, xp: 0, reward: tr`honneur, ${bits(n, tr('ennemi'), tr('ennemis'))}` });
    options.push({ pick: 'wait', label: tr('Attendre'), addMs: M.pvpWaitMs, risk: 1, xp: 0, reward: '' });
    return { ...base, name: tr('Joueurs ennemis'), defaultPick: 'around', options };
  }
  return null;
}

/**
 * The pick of the bot that answers well (the climb's moments arm, #482), by the frame's own numbers: the first option that is not the default, no riskier than
 * `bot.maxRisk`, and that pays (#562): a monster when its XP per second of time added is at least `bot.ratio` times the hero's XP per second this outing,
 * a node when its worth in copper per second added is at least `bot.ratio` times the hero's copper per second this outing (either: any reward when the
 * hero's rate is not above 0), and never a fight with enemy players (it pays honor, which neither rate counts). Else the default.
 */
export function answerWell(g: Game, m: RoadMoment): RoadPick {
  const z = g.zone;
  const B = M.bot;
  const elapsed = z.sum ? (g.time - z.sum.t) / 1000 : 0;
  const per = (now: number, then: number): number => (z.sum && elapsed > 0 ? (now - then) / elapsed : 0);
  const pays = (got: number, rate: number, addMs: number): boolean => got > 0 && (rate <= 0 || got / Math.max(1, addMs / 1000) >= B.ratio * rate);
  if (m.kind === 'hurt' || m.kind === 'camp') return m.defaultPick;
  for (const o of m.options) {
    if (o.pick === m.defaultPick || o.pick === 'wait' || o.risk > B.maxRisk) continue;
    if (m.kind === 'node' ? pays(o.copper ?? 0, per(g.player.gold, z.sum?.gold ?? 0), o.addMs) : pays(o.xp, per(xpTotal(g.player.level, g.player.xp), z.sum?.xp ?? 0), o.addMs)) return o.pick;
  }
  return m.defaultPick;
}

/**
 * The moments the zone map marks with a ★ (read-only, no draw): the rares and the resource nodes of the route ahead (from `z.outing` up to the `route.ahead`-th
 * stop) that could still raise one. Empty out of a zone, with no positions, or once this outing's budget is spent (the gap between two moments counts as
 * passable: the budget still left). A pack's and a camp's place is not known ahead, they are not marked.
 */
export function momentsAhead(g: Game): Array<{ at: Pt; kind: RoadKind; name: string }> {
  if (g.mode !== 'zone' || !realWalks(g)) return [];
  const z = g.zone;
  if (!z.sum) return [];
  const elapsed = g.time - z.sum.t;
  if (elapsed < M.leadMs || Math.min(M.max, 1 + Math.floor((elapsed - M.leadMs) / M.everyMs)) <= z.roads.raised) return [];
  const here = heroAt(g);
  const out: Array<{ at: Pt; kind: RoadKind; name: string }> = [];
  for (const n of routeAhead(g).nodes) {
    const kind = roadKindOf(g, n);
    if (kind !== 'rare' && kind !== 'node') continue;
    const spots = kind === 'rare' ? n.mob?.at : n.node?.at;
    const at: Pt | null = n.at ?? (spots?.length ? nearestSpot(here, spots)?.at ?? null : null);
    if (!at) continue;
    out.push({ at: [at[0], at[1]], kind, name: kind === 'rare' ? n.mob?.name ?? '' : n.node?.name ?? '' });
  }
  return out;
}
