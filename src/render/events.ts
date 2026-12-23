import { uiCanvas } from '../assets/index.ts';
import { NPC_VARIANTS } from '../assets/npc-sheets.ts';
import { classColor } from '../content/index.ts';
import type { Game } from '../sim/game.ts';
import { zoneRace } from '../sim/hero.ts';
import { fnv1a } from '../sim/rng.ts';
import { clamp } from '../sim/text.ts';
import { CONFIG } from '../sim/config.ts';
import type { Mate } from '../sim/types.ts';
import { roadK, stepWaitMs } from '../sim/mount.ts';
import { deliverOnly, foreseeStranger, logReady, nextLine, questDef, type QuestPlan, type ZoneEvent } from '../sim/zone.ts';
import { atHeroLevel, clockAt, drawActor, frameAt, guildPlate, headTop, mateSpec, npcSpec, type ActorSpec, type Plate } from './actor.ts';
import { frameByDistance, frameByTime } from './clock.ts';
import type { FxDirector } from './fx-director.ts';
import { fxRng, type Ctx2D } from './pixel.ts';
import { sight, sightAlpha } from './road-ahead.ts';
import { roadLeft } from './road-nodes.ts';
import { GZ } from './scene.ts';
import { EVENT_CHEST_X, EVENT_SPOT_X, EVENT_STOP_X, GATHER_X, W } from './stage.ts';
import { drawNode, drawObject, NODE_FRAMES, nodeClip, nodeSheetSprite, OBJECT_FRAMES, objectClip, objectSheetSprite, type ObjectPose } from './sheet.ts';
import { leaveBehind, MEET, ROAD_SPEED, STROLL_SPEED, strideOf, walkFrame, walking, type Visit, type VisitKind, type WalkView } from './walk.ts';

/*
 * What comes to the group on the road (phase 'event'): a quest giver, a chest, a stranger, things
 * to gather (the zone's own herbs or veins, picked in turn). Timing comes from the sim (z.t over the event's length);
 * only sparkles are random.
 * The quest giver stands on the ground, placed out of sight past the right edge as the walk to them begins (road-ahead.ts: the
 * `sight` rule), with the client's yellow « ! » over their head: the road brings them into view whole, and the group stops by
 * them (as by a resource node: walk.ts `stop`); they stand by it while their frame is open (`offer`: ui/giver.ts). The turn-in
 * (`turnin`) comes where the group stands after a fight: the ender, with its yellow « ? », walks in from the right edge toward
 * the group at a stranger's pace, and the group walks on to meet them while the reward frame is open (one already on the road
 * when it begins, a quest to hand in with nothing else to do, is met as a giver is). Once a frame closes they stay where they
 * are, with no mark, like the open chest, and the group walks past them (zone-scene.ts draws them left behind, walk.ts: they
 * go out past the left edge). A stranger (their look forecast by the sim, `foreseeStranger`) is placed past the right edge too and strolls the last
 * stretch to the group at half the road's pace on the ground; if nobody follows, they stroll off to the right, the same
 * pace, and are dropped once out of view (walk.ts `behind`), never faded. Nobody covers ground faster than the road: only whoever is already in view on the first
 * frame (a page opened mid-event) fades in.
 */

/** Where visitors stop (their middle), like monsters, and where they come from. */
export { EVENT_STOP_X as STOP };
/** Visitors' feet, on the path like the group's. */
export const FEET = GZ + 20;
/** Where the chest lands and the quest item pops (their left side). */
export { EVENT_SPOT_X as SPOT };
/** The chest's middle (on its spot) and its feet, on the path like the visitors'. */
export { EVENT_CHEST_X as CHEST_X };
export const CHEST_FEET = GZ + 21;
/** When the lid starts to lift, as a share of the event. */
const OPEN_AT = 0.42;
/** The share of the chest event when it has landed (its bounce ends): the hero kneels to it from then until the event ends (zone-scene.ts). */
export const CHEST_LANDED = 0.32;

/** How long a visitor takes to fade in on the road (game ms) when the ground did not bring them, and a stranger's stroll (px per game ms, on the ground): half the road's pace. */
export const VISIT_FADE_MS = 350;
export { STROLL_SPEED };
/** Of a stranger's event, the share when they have strolled up, and when they stroll off. */
const ARRIVED_AT = 0.35;
const LEAVES_AT = 0.8;
/** Half a visitor's frame (px): their middle this far past the right edge, they are out of sight. */
const VISIT_HALF_PX = 24;
/** A turn-in this young (game ms) is one that has just begun: its ender walks in; an older one is a page opened mid-event. */
const FRESH_MS = 1000;

/** A stranger's forecast not seen yet is made again at most this often when its inputs moved (game ms). */
const REFORECAST_MS = 500;

/** The events that bring someone to the group (render/walk.ts `visit`). */
const VISITS: ReadonlySet<ZoneEvent['kind']> = new Set(['quest', 'offer', 'turnin', 'adventurer', 'deliver']);

/** The phases of the walk to the next step, in which what its event will bring can be placed on the road ahead. */
const WALKING = new Set(['wait', 'loot', 'rest', 'cast']);

/** What the current step will bring to the group as an event the sim has not begun, or null (a fight, a node). */
function comingVisit(g: Game): { kind: VisitKind; step: Visit['step'] } | null {
  const z = g.zone;
  const step = z.track[z.outing];
  if (!step || step.failed || step.done) return null;
  if (step.kind === 'quest') return { kind: 'quest', step };
  if (step.kind === 'adventurer') return { kind: 'adventurer', step };
  const t = z.task;
  if (step.kind !== 'objective' || !t || t.plan !== step.plan || t.done || t.ambush || nextLine(g, t) >= 0) return null;
  return { kind: deliverOnly(t.plan) ? 'deliver' : 'turnin', step };
}

const visitKindOf = (ev: ZoneEvent): VisitKind => (ev.kind === 'offer' ? 'quest' : ev.kind === 'adventurer' ? 'adventurer' : ev.kind === 'turnin' ? 'turnin' : ev.kind === 'deliver' ? 'deliver' : 'quest');

/**
 * Where the visitor stands on the ground, from the walk to their event to the event's end (kept from the quest to its offer, from the
 * ender's walk-up to the turn-in): out of sight past the right edge the road brings them in (road-ahead.ts `sight`: the spot follows
 * the guess, `EVENT_STOP_X` plus the road still to walk, until they are seen); the group steers to stop by them (`stop`).
 * The turn-in comes where the group stands: its ender starts just past the right edge (unless the road held them already) and strolls up, and
 * the group walks to them.
 */
export function trackVisit(game: Game, w: WalkView): void {
  const z = game.zone;
  const ev = z.event;
  const inEvent = game.mode === 'zone' && z.phase === 'event' && !!ev && VISITS.has(ev.kind);
  let v = w.visit;
  if (game.mode !== 'zone' || (!inEvent && !WALKING.has(z.phase))) return void (w.visit = null);
  if (v && v.step !== z.track[z.outing]) v = w.visit = null;
  if (inEvent) {
    if (v && v.ev !== ev) {
      const chain = v.ev === null ? visitKindOf(ev!) === v.kind : (v.kind === 'quest' && ev!.kind === 'offer') || (v.kind === 'deliver' && ev!.kind === 'turnin');
      if (chain) v.ev = ev!;
      else v = w.visit = null;
    }
    // The event's stranger is the one they are (the forecast named the same one, bar a group that changed on the way).
    if (v && ev!.kind === 'adventurer') v.mate = ev!.mate;
    if (!v) {
      const kind = visitKindOf(ev!);
      v = w.visit = { ev: ev!, step: z.track[z.outing], kind, mate: ev!.mate, arrive: null, key: '', keyAt: -Infinity, gx: w.x + EVENT_STOP_X, seen: false, fade: false, born: game.time, stroll: null, pad: null };
      if (kind === 'turnin' || ev!.kind === 'offer') {
        // The turn-in just begun: the ender walks in from the edge; the offer was already there when the page opened.
        v.seen = true;
        if (kind === 'turnin' && z.t < FRESH_MS) {
          const walkV = ROAD_SPEED * roadK(game);
          const from = W + VISIT_HALF_PX;
          const tm = (from - EVENT_STOP_X) / (walkV + STROLL_SPEED);
          v.gx = w.x + from;
          v.stroll = { gx0: v.gx, t0: game.time, tm };
        } else v.fade = true;
      }
    }
  } else {
    const c = comingVisit(game);
    if (!c || (c.kind === 'turnin' && z.phase !== 'wait')) return void (w.visit = null);
    if (v && v.kind !== c.kind) v = w.visit = null;
    if (!v) v = w.visit = { ev: null, step: c.step, kind: c.kind, mate: null, arrive: null, key: '', keyAt: -Infinity, gx: 0, seen: false, fade: false, born: game.time, stroll: null, pad: null };
    if (c.kind === 'adventurer' && !v.seen && !foresee(game, v)) return void (w.visit = null);
  }
  // On the road ahead: the spot follows the guess until it is in sight.
  if (!v.seen && v.kind === 'adventurer') placeStranger(game, w, v, inEvent);
  else if (!v.seen) {
    const ahead = v.kind === 'turnin' ? Math.max(0, stepWaitMs(game) - z.t) * ROAD_SPEED * roadK(game) : roadLeft(game, w);
    let gx = w.x + EVENT_STOP_X + ahead;
    // Standing (a loot window, a meal, a cast) the walk's length is not known yet (the sim may skip part of it, a meal drops the skip): they wait out of sight at the edge.
    // The road to them may be shorter than the view is wide: on the first frame of the walk they are placed past the edge all the same and the group walks on to them.
    const edge = w.x + W + VISIT_HALF_PX;
    if (!inEvent && z.phase !== 'wait') gx = Math.max(gx, edge);
    else v.pad ??= z.phase === 'event' && z.t >= FRESH_MS ? 0 : Math.max(0, W + VISIT_HALF_PX - (Math.round(gx) - Math.round(w.x)));
    gx += v.pad ?? 0;
    // (The guess is the sim's walk, the ground the render's eased one: a frame's road at the road's pace is not a jump.)
    sight(v, gx, Math.round(gx) - Math.round(w.x), VISIT_HALF_PX, Math.max(w.moved, ROAD_SPEED * roadK(game) * w.dt), game.time);
  }
  if (v.stroll) {
    const s = v.stroll;
    v.gx = s.gx0 - STROLL_SPEED * clamp(game.time - s.t0, 0, s.tm);
  }
  if (v.kind === 'adventurer' && v.arrive) v.gx = strangerAt(v.arrive, game.time, leaveAt(game)).gx;
  if (inEvent) w.stop = v.kind === 'adventurer' && v.arrive ? v.arrive.gx - EVENT_STOP_X : v.stroll ? v.stroll.gx0 - STROLL_SPEED * v.stroll.tm - EVENT_STOP_X : v.gx - EVENT_STOP_X;
}

/** A visitor's ground spot on screen (snapped with the ground: it never slides against it); `EVENT_STOP_X` once the group has stopped by it. */
const spotX = (w: WalkView): number => (w.visit ? Math.round(w.visit.gx) - Math.round(w.x) : EVENT_STOP_X);

/**
 * The stranger forecast for the walk to their event (the sim's `foreseeStranger`, on a copy of its stream), made again at most every
 * `REFORECAST_MS` while they are not in sight and what it was made for changed: the outing's step, the stream, the group, the level.
 * False: there is no stranger to come.
 */
function foresee(game: Game, v: Visit): boolean {
  const z = game.zone;
  const key = `${z.outing}|${game.rng.zone.state}|${game.player.namesMet}|${game.group.map((m) => m.name).join(',')}|${game.player.level}`;
  if (v.mate && (v.key === key || game.time - v.keyAt < REFORECAST_MS)) return true;
  const m = foreseeStranger(game);
  if (!m) return false;
  v.mate = m;
  v.key = key;
  v.keyAt = game.time;
  return true;
}

/**
 * Where the stranger will stand on the ground, and when they arrive there (`arrive`), out of sight until the road and their own
 * stroll bring them in: both follow the guess until they are seen, then stay fixed. The walk to them may be shorter than the view
 * is wide: they are placed past the edge all the same (`pad`) and the group walks on to them.
 */
function placeStranger(game: Game, w: WalkView, v: Visit, inEvent: boolean): void {
  const z = game.zone;
  const dur = z.event && inEvent ? z.event.dur : CONFIG.zone.eventMs.adventurer;
  let stop: number;
  let at: number;
  if (inEvent) {
    stop = w.x + EVENT_STOP_X + Math.max(0, dur * MEET - z.t) * ROAD_SPEED;
    at = game.time + Math.max(0, ARRIVED_AT * dur - z.t);
  } else {
    stop = w.x + EVENT_STOP_X + roadLeft(game, w);
    at = game.time + Math.max(0, stepWaitMs(game) - z.t) + ARRIVED_AT * dur;
  }
  const strollPx = STROLL_SPEED * Math.max(0, at - game.time);
  if (!inEvent && z.phase !== 'wait') stop = Math.max(stop, w.x + W + VISIT_HALF_PX - strollPx);
  else v.pad ??= inEvent && z.t >= FRESH_MS ? 0 : Math.max(0, W + VISIT_HALF_PX - (Math.round(stop + strollPx) - Math.round(w.x)));
  stop += v.pad ?? 0;
  v.arrive = { gx: stop, at };
  const pos = stop + strollPx;
  sight(v, pos, Math.round(pos) - Math.round(w.x), VISIT_HALF_PX, Math.max(w.moved, ROAD_SPEED * roadK(game) * w.dt) + STROLL_SPEED * w.dt, game.time);
}

/**
 * A stranger's ground spot (their middle in the road's coordinates), `a` where they stand once strolled up and when: they stroll
 * in at `STROLL_SPEED`, stand, and from `leaveAt` (game time, null: not yet) stroll off the other way, the same pace.
 */
export function strangerAt(a: { gx: number; at: number }, now: number, leaveAt: number | null): { gx: number; moving: boolean; leaving: boolean } {
  const leaving = leaveAt !== null && now > leaveAt;
  const gx = a.gx + STROLL_SPEED * Math.max(0, a.at - now) + (leaving ? STROLL_SPEED * (now - leaveAt) : 0);
  return { gx, moving: now < a.at || leaving, leaving };
}

/** When the stranger of the event under way starts to stroll off (game time), or null before that. */
function leaveAt(game: Game): number | null {
  const z = game.zone;
  const ev = z.event;
  if (z.phase !== 'event' || ev?.kind !== 'adventurer' || z.t < LEAVES_AT * ev.dur) return null;
  return game.time - (z.t - LEAVES_AT * ev.dur);
}

/**
 * The stranger's event is over and nobody followed: they stay on the ground and stroll off to the right (walk.ts `behind`, dropped once out of view).
 * `ev`: the event that just ended.
 */
export function strangerLeaves(game: Game, w: WalkView, ev: ZoneEvent): void {
  const v = w.visit;
  const m = ev.mate;
  if (!v || !v.arrive || !m || game.group.includes(m)) return;
  leaveBehind(w, { kind: 'stranger', spec: mateSpec(game.content, atHeroLevel(game, m)), from: game.time - (1 - LEAVES_AT) * ev.dur }, v.arrive.gx - w.x, FEET);
}

/**
 * Where the quest giver stands (their middle) while they wait on the road for the group or by it, from the walk to them: the quest
 * (`quest`, then `offer`), and the ender of a quest handed in: the one who walks onto the road (`deliver`) then the turn-in (`turnin`); null when no giver is on the road.
 */
export function giverX(game: Game, w: WalkView): number | null {
  const v = w.visit;
  return game.mode === 'zone' && v && v.kind !== 'adventurer' ? spotX(w) : null;
}

/** How much of the quest giver shows: all, but for one already in view on the first frame (a page opened mid-event), who fades in. */
export const giverAlpha = (w: WalkView, now: number): number => (w.visit ? sightAlpha(w.visit, now, VISIT_FADE_MS) : 1);

/** Is the visitor of this kind the ender of a quest (their « ? », their own look), not its giver? */
const enderOf = (kind: VisitKind | undefined): boolean => kind === 'turnin' || kind === 'deliver';

/**
 * The quest giver of a plan: the real giver's race and sex when the dump says them (`QuestDef.giverLook`), else a face of
 * the zone's people drawn from the quest's name; one of the sheet's outfits by the same name's hash. Stable for a quest. When the
 * quest is handed in (`ender`: the `deliver` and `turnin` visits; by default the event under way's) it is the ender's, who is the giver's own when the dump names none.
 */
export function giverSpec(game: Game, plan: QuestPlan | undefined, ender = enderOf(game.zone.event?.kind as VisitKind | undefined)): ActorSpec {
  const zd = game.zoneDef();
  const name = plan?.name ?? '';
  const def = plan ? questDef(zd, plan) ?? plan.def : null;
  const named = ender && def?.ender ? def.enderLook : undefined;
  const look = named ?? (ender && def?.ender ? undefined : def?.giverLook) ?? zoneRace(game.content, zd, game.hero.race.id, `${zd.id}:giver:${name}${ender && def?.ender ? ':ender' : ''}`);
  return npcSpec('questGiver', look, 1 + (fnv1a(`${zd.id}:${name}${ender && def?.ender ? ':ender' : ''}`) % NPC_VARIANTS.questGiver));
}

/** The plan of the quest giver on the road now: the quest being offered, or (at the turn-in) the one just done. */
export function giverPlan(game: Game, _kind: VisitKind | undefined = game.zone.event?.kind as VisitKind | undefined): QuestPlan | undefined {
  const z = game.zone;
  // A giver's step opens with the giver walking up (`quest`): they are the first frame's, the first quest handed in, else the one the step was rolled with.
  return z.event?.plan ?? (z.event?.kind === 'quest' ? logReady(game)[0]?.plan : undefined) ?? z.track[z.outing]?.plan;
}

/** Who the visitor on the road is, as the scene draws them and leaves them behind. */
export const visitSpec = (game: Game, w: WalkView): ActorSpec | null => (w.visit && w.visit.kind !== 'adventurer' ? giverSpec(game, giverPlan(game, w.visit.kind), enderOf(w.visit.kind)) : null);

/**
 * The quest giver at `x`, standing on the road (idle, facing the group), with their mark over their head (the client's « ! »
 * or « ? »), `alpha` of them showing. Returns the mark's top: their name goes over it.
 */
function questGiver(g: Ctx2D, spec: ActorSpec, x: number, mark: HTMLCanvasElement, alpha: number, walked = 0): number {
  g.globalAlpha = alpha;
  if (walked > 0) drawActor(g, spec, 'walk', spec.sheet ? frameByDistance(walked, strideOf(spec.sheet)) : frameAt('walk', 0, 70), x, FEET, { left: true });
  else drawActor(g, spec, 'idle', 0, x, FEET, { left: true });
  const top = headTop(spec, FEET) - mark.height - 1;
  g.drawImage(mark, Math.round(x - mark.width / 2), top);
  g.globalAlpha = 1;
  return top;
}

/**
 * The client's chest (the baked TreasureChest01, base.json's `objectDisplays.chest`) with its feet's middle on (x, feet),
 * facing left, toward the group coming down the road (its lid lifts away from them). Returns its top.
 */
export const drawChest = (g: Ctx2D, game: Game, x: number, feet: number, pose: ObjectPose, frame = 0): number =>
  drawObject(g, game.content.objectDisplays.chest, pose, frame, x, feet, { left: true });

/** The top of the open chest standing on `feet`: what its loot purse hangs over. */
export const chestTop = (game: Game, feet: number): number => Math.round(feet - objectSheetSprite(game.content.objectDisplays.chest, 'opened', 0).ay);

/**
 * A resource node (a vein, an herb bush) standing on the road with its feet's middle on (x, feet), facing the group (left),
 * its frames at the clip's own pace (a bush sways). Returns its top.
 */
export const drawNodeAt = (g: Ctx2D, display: number, x: number, feet: number, now: number): number =>
  drawNode(g, display, x, feet, frameByTime(now, nodeClip(display).ms, 0, NODE_FRAMES.stand), { left: true });

function chest(g: Ctx2D, game: Game, p: number): void {
  // Drops onto the road shut with a little bounce, then the lid lifts at the clip's own pace (game time) and it shines.
  const z = game.zone;
  const display = game.content.objectDisplays.chest;
  const fall = clamp(p / 0.22, 0, 1);
  const bounce = p > 0.22 && p < 0.32 ? Math.sin(((p - 0.22) / 0.1) * Math.PI) * 3 : 0;
  const feet = (CHEST_FEET - (1 - fall) * 34 - bounce) | 0;
  const open = p >= OPEN_AT;
  const frame = open ? Math.floor((z.t - OPEN_AT * (z.event?.dur ?? 1)) / objectClip(display, 'open').ms) : 0;
  const top = open ? drawChest(g, game, EVENT_CHEST_X, feet, frame < OBJECT_FRAMES.open ? 'open' : 'opened', frame) : drawChest(g, game, EVENT_CHEST_X, feet, 'closed');
  if (open) {
    for (let i = 0; i < 6; i++) {
      const q = ((p - OPEN_AT) / 0.5 + i / 6) % 1;
      g.fillStyle = fxRng.pick(['#ffd36b', '#fff2b0', '#e8b84a']);
      g.fillRect(EVENT_CHEST_X - 5 + ((i * 37) % 9), (top + 2 - q * 18) | 0, 1, 1);
    }
  }
}

/** Where the stranger met on the road stands now (their middle), while `m` is that stranger; else null. */
export function strangerX(game: Game, w: WalkView, m: Mate): number | null {
  const z = game.zone;
  const ev = z.event;
  const v = w.visit;
  if (z.phase !== 'event' || ev?.kind !== 'adventurer' || ev.mate !== m || !v?.arrive) return null;
  return Math.round(strangerAt(v.arrive, game.time, leaveAt(game)).gx) - Math.round(w.x);
}

/** The stranger on the road, from the walk to their event to its end: whole from the right edge, strolling up, waving, strolling off (never faded). */
function adventurer(g: Ctx2D, game: Game, w: WalkView, now: number, plates: Plate[]): void {
  const v = w.visit;
  const m = v?.mate;
  // Once in the group, they are drawn with the party.
  if (!v || v.kind !== 'adventurer' || !m || !v.arrive || game.group.includes(m)) return;
  const at = strangerAt(v.arrive, game.time, leaveAt(game));
  const x = Math.round(at.gx) - Math.round(w.x);
  const alpha = sightAlpha(v, game.time, VISIT_FADE_MS);
  const spec = mateSpec(game.content, atHeroLevel(game, m));
  // They stroll up, wave, and stroll off if nobody follows (the legs by the ground they cover).
  const legs = spec.sheet ? frameByDistance(STROLL_SPEED * game.time, strideOf(spec.sheet)) : frameAt('walk', now, 70);
  g.globalAlpha = alpha;
  drawActor(g, spec, at.moving ? 'walk' : 'wave', at.moving ? legs : clockAt(spec, 'wave', now, 220), x, FEET, { left: !at.leaving });
  g.globalAlpha = 1;
  if (alpha > 0.6 && x < W) plates.push({ key: m.name, name: m.name, col: classColor(game.content, m.cls), kind: 'mate', x, y: headTop(spec, FEET), ...guildPlate(game, m) });
}

// The object of a gathering stands at GATHER_X (stage.ts: its left side, just clear of the hero's reach).

/**
 * A quest's gathering or use on the road: the object it opens (the client's model, `nodes/<display>.png` like a resource node's,
 * the event's `object`), ahead of the hero, who works it in the gathering pose (zone-scene.ts). It is picked in a burst of
 * leaflets (pixelfx's gather) as it fades away. A use on a creature draws nothing: a creature the client draws as nothing is never drawn,
 * and the others are monsters of the zone, not things to open.
 */
function gather(g: Ctx2D, game: Game, p: number, now: number, fx: FxDirector): void {
  const z = game.zone;
  const plan = z.task?.plan;
  const display = z.event?.object ? game.content.objects[z.event.object]?.display : undefined;
  if (!plan || display === undefined) return;
  const sp = nodeSheetSprite(display, 0);
  const h = sp.ay;
  const x = GATHER_X + Math.round(sp.c.width / 2);
  const at = 0.6;
  const a = p < at ? clamp(p / 0.08, 0, 1) : 1 - clamp((p - at) / 0.2, 0, 1);
  if (p >= at) fx.pick(`${z.outing}:${plan.name}:${z.task?.turns ?? 0}`, x, CHEST_FEET, h, false);
  if (a <= 0) return;
  g.globalAlpha = a;
  drawNodeAt(g, display, x, CHEST_FEET, now);
  g.globalAlpha = 1;
}

/** The visitor on the road, from the walk to their event: the quest giver and the ender (a stranger is `adventurer`'s). */
function drawGiver(g: Ctx2D, game: Game, w: WalkView, gx: number, plates: Plate[]): void {
  const v = w.visit!;
  const ender = enderOf(v.kind);
  const plan = giverPlan(game, v.kind);
  const alpha = giverAlpha(w, game.time);
  const s = v.stroll;
  const walked = s && game.time - s.t0 < s.tm ? STROLL_SPEED * (game.time - s.t0) : 0;
  // The « ! » until « Accepter », the « ? » until « Terminer la quête » (their frames: ui/giver.ts).
  const top = questGiver(g, giverSpec(game, plan, ender), gx, ender ? uiCanvas('questComplete') : uiCanvas('questAvailable'), alpha, walked);
  // The giver has a name (the frame's title): over their mark, as the escorted NPC's is over their head.
  const def = plan ? (questDef(game.zoneDef(), plan) ?? plan.def) : undefined;
  const name = ender ? (def?.ender ?? def?.giver) : def?.giver;
  if (name && alpha > 0.6 && gx < W) plates.push({ key: 'giver', name, col: '#7ad06a', kind: 'npc', x: gx, y: top });
}

/** The current event, drawn over the zone scene (the quest giver from the walk to them). */
export function drawEvent(g: Ctx2D, game: Game, w: WalkView, now: number, plates: Plate[], fx: FxDirector): void {
  const z = game.zone;
  const gx = giverX(game, w);
  if (gx !== null) drawGiver(g, game, w, gx, plates);
  adventurer(g, game, w, now, plates);
  const ev = z.event;
  if (z.phase !== 'event' || !ev) return;
  const p = clamp(z.t / ev.dur, 0, 1);
  if (gx !== null) return;
  if (ev.kind === 'chest') chest(g, game, p);
  else if (ev.kind === 'gather') gather(g, game, p, now, fx);
}

/** Is someone being escorted right now (the escort's step of the outing)? */
export function escorting(game: Game): boolean {
  const z = game.zone;
  const t = z.task;
  return !!t && z.track[z.outing]?.kind === 'objective' && !t.done && t.plan.goals.some((goal, i) => goal.kind === 'escort' && nextLine(game, t) === i);
}

/**
 * The escorted NPC walks with the group (the lantern is on the sheet), while the escort lasts, and crouches
 * once the group stops for a fight (`x` its middle, `feet` its feet).
 */
export function drawEscortee(g: Ctx2D, game: Game, w: WalkView, x: number, feet: number, plates: Plate[]): void {
  const z = game.zone;
  if (!escorting(game)) return;
  const hiding = (z.phase === 'come' && !walking(w)) || z.phase === 'fight' || z.phase === 'die';
  const zd = game.zoneDef();
  const t = z.task;
  const name = t ? t.plan.names[t.plan.goals.findIndex((goal) => goal.kind === 'escort')] : undefined;
  const spec = npcSpec('escortee', zoneRace(game.content, zd, game.hero.race.id, `${zd.id}:escortee:${name ?? ''}`));
  const go = !hiding && walking(w);
  drawActor(g, spec, hiding ? 'sit' : go ? 'walk' : 'idle', go ? walkFrame(w, 3, strideOf(spec.sheet)) : 0, x, feet);
  if (name) plates.push({ key: 'escortee', name: name.charAt(0).toUpperCase() + name.slice(1), col: '#7ad06a', kind: 'npc', x, y: headTop(spec, feet) + (hiding ? 3 : 0) });
}

/** A quest item popping up from the fight (`pop`: remaining ms of the effect, out of `POP_MS`). */
export const POP_MS = 700;
export function drawItemPop(g: Ctx2D, pop: number): void {
  if (pop <= 0) return;
  const q = 1 - pop / POP_MS;
  const x = EVENT_SPOT_X + 4;
  const y = (GZ + 4 - q * 16) | 0;
  g.globalAlpha = q > 0.7 ? (1 - q) / 0.3 : 1;
  g.fillStyle = '#5a3a1e';
  g.fillRect(x, y + 1, 5, 4);
  g.fillStyle = '#e8b84a';
  g.fillRect(x + 1, y, 3, 1);
  g.fillRect(x + 2, y + 2, 1, 1);
  g.fillStyle = '#fff2b0';
  g.fillRect(x - 2, y - 1, 1, 1);
  g.fillRect(x + 6, y + 1, 1, 1);
  g.globalAlpha = 1;
}
