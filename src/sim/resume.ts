import { lang } from '../i18n/index.ts';
import { enOf } from '../content/names.ts';
import { zoneById } from '../content/index.ts';
import { cloneRoute } from './zone/route.ts';
import { routeStops } from './zone/stops.ts';
import { applyOrder } from './zone/order.ts';
import type { MobDef, ZoneDef } from '../content/types.ts';
import type { OutingNodeSave, OutingSave, OutingState, QuestLogSave, QuestPlanSave } from '../save/schema.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { canPlay } from './hero.ts';
import { lootFromSave, lootSave, type LootPile } from './loot-window.ts';
import { knownSpell } from './known.ts';
import { petsOf } from './pet.ts';
import { demonOf, postureChanged, postureDef, queuePostureCast, wantedPosture } from './posture.ts';
import { questById, questOfEntry, questZone } from './quests.ts';
import { clamp } from './text.ts';
import { townById } from './towns.ts';
import type { Mate } from './types.ts';
import { planQuest, rezzer, travelRoute, type OutingNode, type QuestPlan, type ZoneState, type ZoneTask } from './zone.ts';

/*
 * The outing under way, in the save: a reload goes on from where the group stood (the step reached, the quest in hand,
 * a meal, a ghost run, a resurrection under way, the way to the inn, the flight to another zone or its landing) with everyone's life and mana. Before, it started a new
 * outing from the inn at full life while the XP stayed: a free heal, and the road's risks undone.
 */

/**
 * Where the group stands, as the save keeps it: anything else on the road (a fight, a visitor, a cast out of a fight: the cast is
 * dropped, the posture in effect is the wanted one at load, free) starts its step over. At a
 * corpse, the loot window's pile is saved with it (a dungeon's isn't: the run isn't saved).
 */
const stateOf = (z: ZoneState): OutingState => (z.travel?.paused !== undefined ? 'travel' : z.phase === 'rest' || z.phase === 'dead' || z.phase === 'inn' || z.phase === 'travel' || z.phase === 'loot' || z.phase === 'fallen' || z.phase === 'mourn' ? z.phase : 'road');

/** The road's loot window open, if any (not a dungeon's). */
const roadPile = (g: Game): LootPile | null => (g.mode === 'zone' && g.loot && g.loot.src !== 'run' ? g.loot : null);

const round2 = (v: number): number => Math.round(v * 100) / 100;

/** A plan is its def's entry and name: the rest is the world's (planQuest). */
const planSave = (p: QuestPlan): QuestPlanSave => ({ name: enOf(p.def), quest: p.quest });

/** The hero in the save's `life`, whatever the language in play calls them (player.ts `ME`). */
const HERO = 'Toi';

/** The outing as the save keeps it (toSave's second argument). */
export function outingSave(g: Game): OutingSave {
  const z = g.zone;
  // A giver and its objective share their plan, and so does the quest in hand: one entry, by index.
  const plans: QuestPlan[] = [];
  const planIndex = (p: QuestPlan): number => {
    const i = plans.indexOf(p);
    return i >= 0 ? i : plans.push(p) - 1;
  };
  // An order's nodes are runtime (the order is saved on the player and put back on load): the track keeps the route's alone.
  const kept0 = z.track.filter((n) => !n.order);
  const at0 = z.track.slice(0, z.outing).filter((n) => !n.order).length;
  const track = kept0.map((n): OutingNodeSave => {
    const s: OutingNodeSave = { kind: n.kind };
    if (n.plan) s.plan = planIndex(n.plan);
    if (n.mob) s.mob = n.mob.id;
    if (n.at) s.at = [Math.round(n.at[0]), Math.round(n.at[1])];
    if (n.grind) s.grind = true;
    if (n.met) s.met = true;
    if (n.point !== undefined) s.point = n.point;
    if (n.pvp) s.pvp = n.pvp.map((e) => ({ ...e }));
    if (n.revealed) s.revealed = true;
    if (n.node) s.node = n.node.id;
    if (n.chest) s.chest = n.chest.id;
    if (n.ready) s.ready = true;
    if (n.meals) s.meals = n.meals;
    if (n.done) s.done = true;
    if (n.failed) s.failed = true;
    return s;
  });
  // The log: every quest the hero holds, by its dump entry (a quest with none, a hand-made one, is not saved), and which is being worked.
  const kept = z.log.filter((t) => t.plan.quest >= 1);
  const log = kept.map((t): QuestLogSave => ({ quest: t.plan.quest, name: enOf(t.plan.def), got: [...t.got], tries: t.tries, turns: t.turns, ready: t.ready, ...(t.done ? { done: true as const } : {}) }));
  const active = z.task ? kept.indexOf(z.task) : -1;
  const state = stateOf(z);
  const pile = state === 'loot' || state === 'fallen' || state === 'mourn' ? roadPile(g) : null;
  return {
    zone: g.player.zone,
    route: true,
    plans: plans.map(planSave),
    track,
    at: at0,
    log,
    ...(active >= 0 ? { active } : {}),
    state,
    // At a corpse, the time its loot window has been open (and the group stood there); fallen: the time waited (the held pile doesn't tick).
    t: state === 'road' ? 0 : state === 'loot' && pile ? pile.t : z.travel?.paused ?? z.t,
    // What the meal under way still has to give back (none unless at a meal).
    meal: {
      food: state === 'rest' ? { left: round2(z.meal.food.left), rate: round2(z.meal.food.rate) } : { left: 0, rate: 0 },
      drink: state === 'rest' ? { left: round2(z.meal.drink.left), rate: round2(z.meal.drink.rate) } : { left: 0, rate: 0 },
    },
    hearth: z.hearth,
    // The posture in effect and a demon fallen and waiting: a cast pending at the save is lost, what is in effect is not (resumeOuting).
    posture: z.posture,
    ...(z.demonGone ? { demonGone: true as const } : {}),
    // The hero let go of their body during a resurrection wait, and the death's recap (the last blows taken).
    ...(z.released && state === 'fallen' ? { released: true as const } : {}),
    ...(g.deathRecap ? { recap: { max: round2(g.deathRecap.max), hits: g.deathRecap.hits.map((h) => ({ ...h })) } } : {}),
    ...(z.walk > 0 ? { walk: Math.round(z.walk) } : {}),
    ...(z.trainMs > 0 && state === 'inn' ? { train: Math.round(z.trainMs) } : {}),
    ...(z.walked > 0 ? { walked: Math.round(z.walked) } : {}),
    // Where the group stands in the zone, yards (real walks, #285).
    ...(z.at && z.atZone === g.player.zone ? { pos: [Math.round(z.at[0]), Math.round(z.at[1])] as [number, number] } : {}),
    // The Town window open: its errands run again on load (nothing left to sell or buy), and it opens again.
    ...(z.town && state === 'inn' ? { town: z.town } : {}),
    shopDone: z.shopDone && !z.shop,
    travel: z.travel ? { to: z.travel.to, ...(z.travel.auto ? { auto: true as const } : {}), ...(z.travel.route ? { route: cloneRoute(z.travel.route), lang: lang() } : {}) } : null,
    // The non-temporary members and their pets (a stranger's pet, like the stranger, doesn't stay).
    life: lifeRoster(g).map((m) => ({ name: m.me ? HERO : m.name, hp: round2(m.hp), mana: round2(m.mana) })),
    loot: pile ? lootSave(pile) : null,
  };
}

/** Who the outing's save keeps the life of: the group's non-temporary members, each followed by their pet. */
const lifeRoster = (g: Game): Mate[] => {
  const pets = petsOf(g);
  return g.group.filter((m) => !m.temp).flatMap((m) => [m, ...pets.filter((p) => p.owner === m.name)]);
};

/** The saved track in this zone, its monsters found again by id; null when one is gone (another world, the zone changed). */
function trackOf(g: Game, zd: ZoneDef, s: OutingSave): { track: OutingNode[] } | null {
  const content = g.content;
  const mob = (id: string): MobDef | undefined => zd.mobs.find((m) => m.id === id);
  const plans: QuestPlan[] = [];
  for (const q of s.plans) {
    // Its def by quest entry, when it is still the one of that name: the plan is made from it again (a quest the world lost makes it a new outing).
    const def = questOfEntry(zd, q.quest);
    if (!def || enOf(def) !== q.name) return null;
    plans.push(planQuest(g, def));
  }
  const track: OutingNode[] = [];
  for (const n of s.track) {
    const node: OutingNode = { kind: n.kind };
    if (n.plan !== undefined) {
      if (!plans[n.plan]) return null;
      node.plan = plans[n.plan];
    }
    if (n.mob !== undefined) {
      const m = mob(n.mob);
      if (!m) return null;
      node.mob = m;
    }
    // A node step finds its node again in the zone's: one the zone lost makes it a new outing.
    if (n.kind === 'node') {
      const def = zd.nodes.find((x) => x.id === n.node);
      if (!def) return null;
      node.node = def;
    }
    // A chest step finds its chest again in the zone's: a rolled one of an old save (none) or one the zone lost makes it a new outing.
    if (n.kind === 'chest') {
      const def = zd.chests?.find((x) => x.id === n.chest);
      if (!def) return null;
      node.chest = def;
    }
    // A PvP step finds its enemies' race and class in the world: an old save's pair the world lost makes it a new outing.
    if (n.kind === 'pvp') {
      if (!n.pvp?.length || n.pvp.some((e) => !canPlay(content, e.race, e.cls))) return null;
      node.pvp = n.pvp.map((e) => ({ ...e }));
    }
    if (n.at) node.at = [n.at[0], n.at[1]];
    if (n.grind) node.grind = true;
    if (n.met) node.met = true;
    if (n.point !== undefined) node.point = n.point;
    if (n.revealed) node.revealed = true;
    if (n.ready) node.ready = true;
    if (n.meals) node.meals = n.meals;
    if (n.done) node.done = true;
    if (n.failed) node.failed = true;
    track.push(node);
  }
  return { track };
}

/**
 * The saved quest log, in the world again: each quest by its entry, in its own zone, when it is still the one of that name (one the world
 * lost is dropped). Its counts are shared with the player's (kept from one outing to the next). A log never read with the outing's track: it
 * outlives the zone's, a flight, a dungeon.
 */
function logOf(g: Game, s: OutingSave): { log: ZoneTask[]; active: ZoneTask | null } {
  const log: ZoneTask[] = [];
  let active: ZoneTask | null = null;
  (s.log ?? []).forEach((e, k) => {
    if (log.length >= CONFIG.zone.quest.logMax || log.some((t) => t.plan.quest === e.quest)) return;
    const def = questById(g.content, `quest:${e.quest}`);
    const zd = questZone(g.content, e.quest);
    if (!def || !zd || enOf(def) !== e.name) return;
    const plan = planQuest(g, def, zd);
    const got = plan.goals.map((_, i) => e.got[i] ?? 0);
    g.player.questGot[e.quest] = got;
    const t: ZoneTask = { plan, zone: zd.id, got, tries: e.tries, turns: e.turns ?? 0, ready: e.ready, ...(e.done ? { done: true } : {}) };
    log.push(t);
    if (s.active === k) active = t;
  });
  return { log, active };
}

/**
 * The posture in effect when the game was saved is in effect again (a line the hero knows, or none when their class allows it; a missing or bad
 * one leaves the wanted one, in effect at once, as before). The wanted posture is then resolved again: when it differs (a pick made, a rank
 * learned, a group joined since), its cast is queued as the pick's, with no line in the chat. A demon that had fallen (`demonGone`) waits to be
 * summoned again: its cast is queued again (the pets' life is restored after, resumeDemon).
 */
function resumePosture(g: Game, s: OutingSave): void {
  const z = g.zone;
  const def = postureDef(g.content, g.player.cls);
  const line = s.posture;
  if (def && line !== undefined && (line === null ? !def.required : def.lines.includes(line) && !!knownSpell(g, line))) z.posture = line;
  postureChanged(g, true);
}

/** A saved fallen demon of the posture in effect: no demon stands, and its summon is cast anew when the group walks (pet.ts revivePet's cast, quiet). */
function resumeDemon(g: Game, s: OutingSave): void {
  const z = g.zone;
  if (!s.demonGone || !z.posture || z.cast || !demonOf(knownSpell(g, z.posture)) || wantedPosture(g) !== z.posture) return;
  z.demonGone = true;
  petsOf(g);
  queuePostureCast(g, z.posture, 'resummon', true);
}

/**
 * Puts the saved outing back (Game's constructor, after the zone group): everyone's life first, then the track when it
 * still reads in this zone, then where the group stood. On the road, the group walks on to the step reached: the one
 * being played starts over, at the life it had.
 */
export function resumeOuting(g: Game, s: OutingSave | null | undefined): void {
  if (!s) return;
  const z = g.zone;
  resumePosture(g, s);
  for (const l of s.life ?? []) {
    const m = g.group.find((x) => (x.me ? HERO : x.name) === l.name) ?? petsOf(g).find((p) => p.name === l.name);
    if (!m) continue;
    m.hp = clamp(l.hp, 0, 100);
    m.mana = clamp(l.mana, 0, 100);
  }
  resumeDemon(g, s);
  const zd = g.zoneDef();
  const read = s.zone === zd.id && s.route === true && s.track.length ? trackOf(g, zd, s) : null;
  // A member saved at 0 outside the fallen wait or the ghost run (a save after a fall mid-fight, a pagehide) stands again at
  // rezAt: the fight starts over anyway, and a meal could never end with someone down.
  const fallen = s.state === 'fallen' && !!read && g.group.some((m) => m.hp <= 0);
  // In the mourn (the hero lying dead, the release to come) the hero stays at 0 too.
  const mourn = s.state === 'mourn' && !!read && g.group.some((m) => m.hp <= 0);
  if (s.state !== 'dead' && !fallen && !mourn) {
    for (const m of [...g.group, ...petsOf(g)]) {
      if (m.hp > 0) continue;
      m.hp = CONFIG.zone.death.rezAt;
      m.mana = CONFIG.zone.death.rezAt;
    }
  }
  // The log comes back whatever the track did (the hero may be in another zone than the one the outing was rolled in).
  const { log, active } = logOf(g, s);
  z.log = log;
  if (read) {
    z.track = z.routeTrack = read.track;
    // The points already met on this outing are not met again before they respawn (a runtime set, read back from the fights met on the way).
    for (const n of read.track) if (n.met && n.point !== undefined) z.metPts.add(n.point);
    // (A giver or an objective step of a quest in the log shares its plan, as before the reload.)
    for (const n of z.track) if (n.plan) n.plan = log.find((t) => t.plan.quest === n.plan!.quest && n.plan!.quest >= 1)?.plan ?? n.plan;
    z.outing = clamp(Math.round(s.at), 0, read.track.length);
    z.task = active && active.zone === g.player.zone && !active.done ? active : null;
    z.hearth = s.hearth;
    z.walked = s.walked ?? 0;
    // The place the group stood (an old save has none: its inn or flight master, heroAt).
    if (s.pos) {
      z.at = [s.pos[0], s.pos[1]];
      z.atZone = zd.id;
    }
  }
  // An outing saved before routes (no `route`, no track): the group stood at `pos`, and the route starts from there.
  else if (s.zone === zd.id && !s.route && s.pos) {
    z.at = [s.pos[0], s.pos[1]];
    z.atZone = zd.id;
    z.track = z.routeTrack = routeStops(g);
    z.outing = 0;
  }
  // A trip to a zone of the world; to the hero's own zone, only a flight landed there (at its Town, or walking in): a
  // trip asked to where the hero already is has nothing left to do.
  const known = s.travel && zoneById(g.content, s.travel.to) ? s.travel : null;
  const to = known && (known.to !== zd.id || s.state === 'travel') ? known : null;
  if (to) z.travel = { to: to.to, ...(to.auto ? { auto: true } : {}), ...(to.route && to.lang === lang() ? { route: cloneRoute(to.route) } : {}) };
  z.phase = 'wait';
  z.t = 0;
  switch (s.state) {
    case 'rest':
      z.phase = 'rest';
      z.meal = { food: { ...(s.meal?.food ?? { left: 0, rate: 0 }) }, drink: { ...(s.meal?.drink ?? { left: 0, rate: 0 }) } };
      break;
    case 'dead':
      // The ghost run goes on (the death's price was paid when it came).
      z.phase = 'dead';
      z.t = s.t;
      g.group.forEach((m) => (m.hp = 0));
      break;
    case 'inn':
      z.phase = 'inn';
      z.t = s.t;
      z.walk = s.walk ?? 0;
      z.shopDone = s.shopDone;
      // (A town the world no longer holds is none: the night is the home town's.)
      z.town = s.town && townById(g.content, s.town) ? s.town : null;
      z.trainMs = z.town ? (s.train ?? 0) : 0;
      break;
    case 'travel':
      // The flight goes on from its leg; landed, the Town's errands done or not (its window opens again: zone.ts travelStep).
      if (!to) break;
      z.phase = 'travel';
      z.t = s.t;
      z.walk = s.walk ?? 0;
      z.shopDone = s.shopDone;
      // (Its route dropped for its language: planned again in this one, the fare it paid still paid.)
      if (to.route?.paid && !z.travel!.route) {
        const again = travelRoute(g);
        if (again) again.paid = true;
      }
      break;
    case 'fallen': {
      // A resurrection or a ghost run under way, the pile still held on the corpse; the road when nobody is down any more.
      if (!fallen) break;
      z.phase = 'fallen';
      z.t = s.t;
      // Released during the wait (saved), or down with nobody to raise them (an old save's ghost run).
      z.released = g.group[0].hp <= 0 && (s.released === true || !rezzer(g));
      const pile = s.loot ? lootFromSave(g, s.loot, 0) : null;
      if (pile) {
        pile.held = true;
        g.loot = pile;
        g.touch('loot');
      }
      break;
    }
    case 'mourn': {
      // The hero lying dead or the popup's countdown (t is game time: past its end, the first tick releases); the pile still held on the corpse.
      if (!mourn) break;
      z.phase = 'mourn';
      z.t = s.t;
      const pile = s.loot ? lootFromSave(g, s.loot, 0) : null;
      if (pile) {
        pile.held = true;
        g.loot = pile;
        g.touch('loot');
      }
      break;
    }
    case 'loot': {
      // At a corpse (the step already counted): its loot window open again where it was; without one, the road.
      const pile = read && s.loot ? lootFromSave(g, s.loot, s.t) : null;
      if (!pile) break;
      g.loot = pile;
      z.phase = 'loot';
      z.t = pile.t;
      g.touch('loot');
      break;
    }
  }
  g.deathRecap = s.recap ? { max: s.recap.max, hits: s.recap.hits.map((h) => ({ ...h })) } : null;
  // The order kept in the save goes back on the track (its nodes are runtime).
  applyOrder(g);
  g.touch('party', 'tracker');
}
