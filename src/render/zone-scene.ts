import { achSparkle } from './ach-fx.ts';
import { dingWhite } from './ding-fx.ts';
import { sceneOf } from '../assets/index.ts';
import { zoneMapNative } from '../assets/zone-maps.ts';
import { classColor, spellById, zoneById } from '../content/index.ts';
import { closed, foeMode, shooter, walksOf } from '../sim/combat/index.ts';
import { isInstant } from '../sim/combat/spells.ts';
import type { ZoneDef } from '../content/types.ts';
import { recordsSince } from '../sim/combat-log.ts';
import { isRareRank } from '../sim/rares.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { Rng } from '../sim/rng.ts';
import { barViewOf } from '../sim/bar-cells.ts';
import { resolvePosture, startsHidden } from '../sim/posture.ts';
import { highestKnown } from '../sim/combat/spells.ts';
import { npcTalents } from '../sim/talents.ts';
import { memberHidden } from '../sim/trainer.ts';
import type { Mate } from '../sim/types.ts';
import { raceById } from '../sim/hero.ts';
import { flyerOf } from '../sim/mount.ts';
import { personRank, rankTitle } from '../sim/honor.ts';
import { heroSide } from '../sim/loot-conditions.ts';
import { enemyGuild, isSkull } from '../sim/pvp.ts';
import { enemyPets } from '../sim/combat-party.ts';
import type { PvpEnemy } from '../sim/pvp.ts';
import { fallenMs, ghostRoadMs, HEARTH_JUMP, heroGhost, takesOff, glidesIn, legOf, nightTown, rezBody, routeNow, rezzer, type PackLook, type ZoneFight, type ZoneState } from '../sim/zone.ts';
import { sceneSpans, wetAt } from './road-shore.ts';
import { bodyRows, CAR_GROUND, carCentre, carDy, carFloor, carSqueeze, deckRise, deckWidth, dockEn, doorwayDx, drawCar, drawDoorway, drawLanding, drawLiftStops, drawPier, drawRail, drawShip, drawShipRail, drawTower, liftCover, pierPosts, pierWaterY, shipHull, shipWaterY, drawTransport, hoverPx, landingRise, topDrop, transportW, SURFACE, swimFeet, towerOf, towerRise } from './road-water.ts';
import { crossingRise, DOOR_LEAD_PX, gateWalk } from './dock-tower.ts';
import { FAR_PIER_PX, PIER_PAST_PX, PIER_PX } from './dock-pier.ts';
import { WaterFx, type WaterSpot } from './water-fx.ts';
import { actFrame, actorSprite, clockAt, tradePose, drawActor, enemyFormOf, fightSpec, formOf, frameAt, guildPlate, HIDDEN_ALPHA, headTop, lyingFrame, mateSpec, poseTop, roadShapeOf, specOf, travelFormOf, type ActorSpec, type Plate, type Tint } from './actor.ts';
import { mealPose } from './rest-pose.ts';
import { LYING_HELD, POSE_FRAMES, type Pose } from './body.ts';
import { Choreo, pvpMode, retreatProgress, type Act, type FightFrame, type FightIn, type Fighter, type FoeAct, type Impact } from './combat.ts';
import type { Aspect, Stance } from './spell-fx.ts';
import { CHEST_FEET, CHEST_LANDED, chestTop, drawChest, drawNodeAt, drawEscortee, drawEvent, escorting, FEET as VISITOR_FEET, giverX, SPOT, STOP, strangerLeaves, strangerX, trackVisit, visitSpec } from './events.ts';
import { flightScale, flightSlots, flyerShadow } from './flight.ts';
import { drawInnStay, type TownSpot, type TownView } from './inn-scene.ts';
import type { FxDirector } from './fx-director.ts';
import { frameByDistance, frameByTime } from './clock.ts';
import { meleeReach } from '../sim/combat/range.ts';
import { mobAt } from '../sim/zone/pack.ts';
import { aheadFoeSpec, aheadMob, zoneFoeSpec } from './foe-looks.ts';
import { corpseAlpha, CORPSE_MS, drawFoe, foeBox, foeDeadFrame, foeDress, foeHeight, foeIdleFrame, foePose, foeKey, foeSprite, type FoeSpec, type MonsterPose } from './monsters.ts';
import { goodbye, resetMoves, slotFrame, stepMoves, type PartyMoves, type Spot } from './party-moves.ts';
import { canvas, dither, H, heroArrow, W, type Ctx2D } from './pixel.ts';
import { ditherOver, drawNear, drawScene, drawSceneDrop, drawSceneWater, GZ, nearDrawables } from './scene.ts';
import { drawWater, intoWater, SHORE_PX, shoresAt, type Shore } from './water.ts';
import type { LiquidKind } from '../assets/types.ts';
import { drawMixed, mixedNear, sceneZoneOf, stepSceneZone, underHero, type SceneZoneView } from './scene-zone.ts';
import { BANDS, CHAT_EDGE_X, GHOST_FROM_X, GHOST_STEP, groundK, JOIN_EDGE_X, LEEROY_X, OX, onViewWidth } from './stage.ts';
import type { TotemField } from './totem-field.ts';
import { drawPlanted } from './totem-fx.ts';
import { fightTotems, groupOrder, HOME, handOf, partyOrder, slotAt, slotsOf } from './slots.ts';
import { comingPack, foeSpots, packAlpha, packX, pvpOrder, trackPack } from './road-pack.ts';
import { gatheredNode, nodeAlpha, NODE_VANISH_MS, nodeX, trackNodes } from './road-nodes.ts';
import { drawSteed, MONSTER_FRAMES, monsterClip, nodeSheetSprite, riderClip, riderSheetSprite, steedClip, steedSheetSprite, steedWidth } from './sheet.ts';
import { drawFlightTown } from './town-flight.ts';
import { GhostWisps, isWispGhost } from './ghost-wisp.ts';
import { YARD } from './dummy-yard.ts';
import { SWIM_EASE_MS, waitK, DOCK_ARRIVE_MS, ghostBackPx, behindX, FLED_MS, FLED_SPEED, foeFrame, pvpPose, foeGround, leaveBehind, leaverPx, GHOST_REACH_PX, ROAD_SPEED, STROLL_SPEED, stepWalk, STRIDE_PX, strideOf, walkFrame, walking, type BehindWhat, type WalkView } from './walk.ts';
import { zoneCenters } from './world-map.ts';

/** How far the group walks west (left, into the dark) on its way to the inn, and back. */
const WALK = 70;
const NIGHT = '#05060a';
/** The water under a pier comes to its posts' pace over this many px of the pier coming into sight (and goes back over as many going out of it). */
const PIER_HOLD_PX = 40;

/** What the zone scene keeps between frames, and hands back to the UI each frame. */
export interface ZoneView {
  /** Remaining level-up round the hero (ms on the effects' clock: render/ding-fx.ts). */
  ding: number;
  /** The pixelfx effects of the spells, the level-up and the hearthstone (render/fx-director.ts). */
  fx: FxDirector;
  /** Remaining flash of the hero's shift into (or out of) a form (ms): the posture's cast landing. */
  shift: number;
  /** The warrior stance the hero just took on the road: its icon pops over them as the shift lands, once. */
  stance: Stance | null;
  /** The hunter's aspect the hero just took on the road: its animal pops over their head as the shift lands, once. */
  aspect: Aspect | null;
  /** Remaining achievement sparkle round the hero (ms). */
  achFx: number;
  choreo: Choreo;
  /** The hovered character (their name in the group), lit in the scene. */
  hover: string | null;
  /** The road walked, and what was left behind on it. */
  walk: WalkView;
  /** The zone the road draws, from the hero's place in the world, and the blend into the next (render/scene-zone.ts). */
  scene: SceneZoneView;
  /** The shamans' planted totems: where they stand on the road (or in the arena), how they fall and fade (render/totem-field.ts). */
  totems: TotemField;
  /** Who just left the group (their hearthstone) or joined it (the walk to their slot). */
  moves: PartyMoves;
  /** The Town window's open tab (null: shut): at night, the hero walks to that one's front (render/inn-scene.ts). */
  townTab: TownSpot | null;
  /** The Town's street at night: its view's offset and the hero's place on it. */
  town: TownView;
  /** Out: the names over heads this frame, and the blows that landed. */
  plates: Plate[];
  impacts: Impact[];
  /** The hero's action bar slots pressed since the last frame (the fight's records: ui/app.ts flashes them). */
  presses: number[];
}

/** Stone wall shown behind the dungeon map, as wide as the view (painted again when the view's width changes). */
let backdrop: HTMLCanvasElement | null = null;
onViewWidth(() => {
  backdrop = null;
});
export function dungeonBackdrop(): HTMLCanvasElement {
  if (backdrop) return backdrop;
  const [c, b] = canvas();
  const r = new Rng(1021);
  b.fillStyle = '#0b0a10';
  b.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 6) {
    for (let x = 0; x < W; x += 10) {
      b.fillStyle = r.pick(['#15131c', '#18151f', '#121018']);
      b.fillRect(x + ((y / 6) % 2 ? 5 : 0), y, 9, 5);
    }
  }
  for (let i = 0; i < 300; i++) {
    b.fillStyle = '#0b0a10';
    b.fillRect((r.next() * W) | 0, (r.next() * H) | 0, 2, 1);
  }
  return (backdrop = c);
}

/** What a character's pose is for a beast's body. */
export const FORM_POSE: Partial<Record<Pose, MonsterPose>> = { walk: 'walk', strike: 'attack', cast: 'cast', shoot: 'attack', hit: 'hit', lying: 'dead' };

/**
 * A fight's frame for a character in a form: the beast's walk row follows the ground the run covered (`Act.trod`), the
 * other rows keep the choreography's frame.
 */
export const formFrame = (form: FoeSpec, act: Act | undefined, fr: number, k = 0): number => {
  const px = monsterClip(form.display, 'walk').px;
  return act?.trod !== undefined && act.pose === 'walk' && px > 0 ? frameByDistance(act.trod, px, k, MONSTER_FRAMES) : fr;
};

/** A form's plate height over its feet: its head's height and a little air (14 while its sheet loads). */
export const formTop = (form: FoeSpec, feet: number): number => feet - (foeBox(form)?.ay ?? 14) - 2;

/** A pet's plate height over its feet: a form's, or, lying dead, over its body. */
export const petTop = (form: FoeSpec, feet: number, down: boolean): number => (down ? feet - (foeSprite(form, 'dead', MONSTER_FRAMES - 1)?.ay ?? 8) - 2 : formTop(form, feet));

/**
 * The frame of the hero's pet in a pose of the group: a fight's run follows the ground covered (formFrame), a bite plays
 * its attack row over the clock, standing breathes in its idle row (a druid's form keeps the choreography's own frame).
 */
export function petFrame(form: FoeSpec, act: Act | undefined, now: number, k = 0): number {
  const row = (act && FORM_POSE[act.pose]) ?? 'idle';
  if (row === 'walk') return formFrame(form, act, frameByTime(now, monsterClip(form.display, 'walk').ms, k), k);
  if (row === 'attack' || row === 'cast') return frameByTime(now, monsterClip(form.display, row).ms, k);
  return row === 'hit' ? 0 : foeIdleFrame(form, now, k);
}

/** The hero's pet standing, or lying `since` ms after its fall, at `p`'s place, for the frames that draw a wipe or a fallen group. */
function drawPetStill(g: Ctx2D, form: FoeSpec, p: Fighter, since: number | null, now: number, k: number, lit = false): void {
  if (!foeBox(form)) return;
  shadow(g, p.home, p.feet, foeShadow(form));
  drawFoe(g, form, since !== null ? 'dead' : 'idle', since !== null ? foeDeadFrame(form, since) : foeIdleFrame(form, now, k), p.home, p.feet, { right: true, lit });
}

/** Where a member of a fallen group is: the spot they fell on (their slot when the screen never saw them), and how long ago. */
function bodyOf(game: Game, v: ZoneView, p: Fighter): { x: number; feet: number; since: number; dir: -1 | 0 | 1; spot: Spot | undefined } {
  const spot = v.moves.spots.get(p.mate.name);
  return { x: Math.round(spot?.x ?? p.home), feet: Math.round(spot?.feet ?? p.feet), since: game.time - (spot?.fell ?? -Infinity), dir: spot?.dir ?? 0, spot };
}

/** A monster walking off `since` ms after the wipe: it stands a moment, then walks by the ground it covers (`i` offsets a pack's frames). */
export function leaverPose(spec: FoeSpec, since: number, now: number, i: number): [MonsterPose, number] {
  const px = leaverPx(since);
  if (!px) return ['idle', foeIdleFrame(spec, now, i)];
  const clip = monsterClip(foeKey(spec), 'walk');
  return ['walk', clip.px > 0 ? frameByDistance(px, clip.px, i, MONSTER_FRAMES) : frameByTime(now, clip.ms, i)];
}

export function drawLeaver(g: Ctx2D, it: Extract<BehindWhat, { kind: 'leaver' }>, x: number, feet: number, time: number, now: number): void {
  if (!foeBox(it.spec)) return;
  const since = time - it.from;
  const at = Math.round(x + leaverPx(since));
  const [pose, fr] = leaverPose(it.spec, since, now, it.i);
  shadow(g, at, feet, foeShadow(it.spec));
  drawFoe(g, it.spec, pose, fr, at, feet, { right: true });
}

/**
 * Where one who joins the group comes from: the stranger from where they stand on the road, one whose invitation was
 * answered late from the right edge (where they went their way), anyone else from the left, from town: the companion, and those
 * called in for a group quest (« Chercher un groupe », Mate.forQuest).
 */
function joinFrom(game: Game, w: WalkView, m: Mate, k: number): readonly [number, number] {
  const x = strangerX(game, w, m);
  if (x !== null) return [Math.min(x, JOIN_EDGE_X), VISITOR_FEET];
  return [m.temp && m.forQuest == null ? JOIN_EDGE_X : -10, slotAt(k)[1]];
}

/**
 * Each member as the choreography needs them: look, slot, and their class's spells (the pet has none). In a beast's form,
 * they fight in melee, and so does a hunter the monsters have closed on (the sim's `closed`: render/actor.ts fightSpec).
 */
function fighters(game: Game, order: readonly Mate[], F: ZoneFight | null): Fighter[] {
  const slot = slotsOf(game, order);
  const unitOf = new Map<Mate, string>();
  if (F) for (const [id, m] of F.units) unitOf.set(m, id);
  return order.map((m, k) => {
    const id = unitOf.get(m);
    const u = id ? F?.combat.units.get(id) : undefined;
    const close = !!F && !!u && shooter(u) && closed(F.combat, u);
    return { mate: m, spec: fightSpec(game, m, close), home: slot(k)[0], feet: slot(k)[1], spells: [], hand: handOf(game, m) };
  });
}

/** How long the hero holds the cast pose for an instant spell cast on the road (game ms): a flicker, like a fight's instant. */
const INSTANT_POSE_MS = 150;

/** The stretch of the sim's approach (px of `mobX`, about 0.35 s at the monsters' pace) over which an incoming pack fades in. */
export const COME_FADE_PX = 24;

/**
 * How much of the incoming pack shows when the road did not hold it (1 once it has walked in). The pack the walk leads to
 * stands on the road past the right edge before the pull (render/road-pack.ts, the sim's foreseePack): it comes in whole with
 * the ground, and this fade is for the rest: an ambush on a group standing still, a pack the forecast did not name (the group
 * changed during the walk), a pack first in sight in a view the page just opened on. The sim starts such a pack at stage x
 * mobStartX, inside the canvas at every view width: it fades in over its first `COME_FADE_PX` of approach.
 */
export function comeFade(z: ZoneState): number {
  if (z.phase !== 'come') return 1;
  return Math.max(0, Math.min(1, (CONFIG.zone.pace.mobStartX - z.mobX) / COME_FADE_PX));
}

/** Where each enemy player stands by unit id, for the totems they plant (none in a monster's fight). */
const foeHomes = (mobX: number, f: ZoneFight): ReadonlyMap<string, readonly [number, number]> | undefined => {
  if (!f.pvp) return undefined;
  const spots = foeSpots(mobX, f);
  return new Map(f.foeIds.map((id, i) => [id, spots[i]] as const));
};

/**
 * What the choreography needs to dress a transform: the display of the creature a spell turns its victim into, and how tall it stands.
 * A spell whose creature the world lacks is an error (the content check already holds it).
 */
export const morphLook = (game: Game): NonNullable<FightIn['morph']> => ({
  display: (s) => {
    const c = game.content.creatures[s.morph ?? ''];
    if (!c) throw new Error(`The spell ${s.id} turns its victim into ${s.morph}, which is no creature of the world`);
    return c.display;
  },
  height: (display) => foeHeight({ display }),
});

/** How far in front of a creature the melee stop: its front's reach (14 while its sheet loads). */
export function reachOf(f: FoeSpec): number {
  const box = foeBox(f);
  return box ? Math.min(34, Math.max(8, Math.round(box.front) + 3)) : 14;
}

/** A shadow wide enough for a creature (its width, within reason). */
export const foeShadow = (f: FoeSpec): number => Math.min(60, Math.max(10, foeBox(f)?.w ?? 16));

/** When each won fight's fall ended on screen (game ms), for the tail its last missiles are drawn in. */
const drained = new WeakMap<ZoneFight, number>();
/** The longest the screen draws a fight past its fall, waiting for what is still in the air (ms). */
const TAIL_MAX_MS = 1500;

/**
 * How long a won fight has been drawn past its fall (ms), while a missile, a blow or its kill is still on its way to the screen
 * (render/combat.ts flies a missile its distance: a killing Frostbolt can still be in the air when the sim's fall ends); null
 * once all has landed, or for a fight not won or not followed. The sim walks on meanwhile: only the screen waits.
 */
function drainTail(game: Game, choreo: Choreo): number | null {
  const z = game.zone;
  const F = z.fight;
  if (!F || F.combat.over !== 'win' || F.pvp || z.phase === 'come' || z.phase === 'fight' || z.phase === 'die' || z.phase === 'dead' || z.phase === 'fallen' || z.phase === 'mourn') return null;
  if (!choreo.follows(F)) return null;
  let from = drained.get(F);
  if (from === undefined) {
    if (!choreo.busy()) return null;
    drained.set(F, (from = game.time));
  }
  const tail = game.time - from;
  return tail <= TAIL_MAX_MS && choreo.busy() ? tail : null;
}

/**
 * The zone fight as the choreography reads it: the engine's records since the last frame (read from the game's ring where
 * the choreography left off, or from where this fight's began), its units' life and the places of the monsters.
 */
function fightIn(game: Game, f: ZoneFight, party: readonly Fighter[], mobX: number, c: Choreo, tail: number | null = null): FightIn {
  const z = game.zone;
  const comb = game.combat;
  const from = c.follows(f) ? c.seq : comb.seq - f.seq;
  // The hero's bar: a spell belongs to the slot its line sits on.
  const cells = barViewOf(game).cells;
  const spells = game.content.spells;
  const die = CONFIG.zone.pace.dieMs;
  return {
    id: f,
    // The fight's clock stops with the win; the screen's runs on through the fall, to play the blows still on their way, and
    // past it (`tail`, ms since the fall ended) while a missile is still in the air.
    t: f.t + (tail !== null ? die + tail : z.phase === 'die' ? z.t : 0),
    after: tail !== null ? 1 : z.phase === 'die' ? Math.min(1, z.t / die) : 0,
    party,
    foes: foeSpots(mobX, f),
    records: recordsSince(comb, from),
    seq: comb.seq,
    units: f.units,
    totems: fightTotems(f.combat, f.units, party, foeHomes(mobX, f)).spots,
    lurks: (i) => enemyLurks(f, i),
    foeUnits: new Map(f.foeIds.map((id, i) => [id, i] as const)),
    hp: (id) => {
      const u = f.combat.units.get(id);
      // (One who ran off is out of the fight alive: not lying.)
      return u ? { hp: u.alive || u.left ? u.hp : 0, max: u.stats.hpMax } : null;
    },
    casting: (id) => f.combat.units.get(id)?.casting ?? null,
    spell: (id) => spells[id],
    slotOf: (id) => {
      const line = spells[id]?.line;
      const i = line ? cells.findIndex((c) => c.line.line === line) : -1;
      return i >= 0 ? i : null;
    },
    leeroy: f.inc === 'leeroy' && f.who ? { who: f.who, x: LEEROY_X, until: f.ttkMs * 0.4 } : null,
    afk: f.inc === 'afk' ? f.who : null,
    big: f.elite,
    // Enemy players are characters: the melee's reach and the height of an actor, not of a display.
    reach: f.mob ? reachOf(zoneFoeSpec(game, mobAt(f, 0)!, 0, f)) : PVP_REACH,
    height: f.mob ? (i) => foeHeight(zoneFoeSpec(game, mobAt(f, i)!, i, f)) : (i) => pvpHeight(game, f, i),
    victim: (id) => f.combat.units.get(id)?.target ?? null,
    closeMs: CONFIG.combat.closeMs,
    walkMs: walksOf(f.combat),
    morph: morphLook(game),
    idles: (id) => f.combat.units.get(id)?.idle ?? false,
    mode: (id) => {
      const u = f.combat.units.get(id);
      return u ? (f.pvp ? pvpMode(f.combat, u) : foeMode(f.combat, u)) : null;
    },
    retreating: (id) => retreatProgress(f.combat, id, f.t),
    chases: (foe, runner) => {
      const a = f.combat.units.get(foe);
      const b = f.combat.units.get(runner);
      return !!a && !!b && meleeReach(f.combat, a, b);
    },
    // The win's fall is short (dieMs): the melee walk back to their slots after it, as the party moves (drawZone).
    stay: true,
  };
}

/** A meal: the camp's, through the pose helper every rest shares. */
function restPose(game: Game, m: Mate, spec: ActorSpec, now: number, k: number): [Pose, number] {
  return mealPose(spec, m, game.zone.meal, m.role === 'heal', now, k);
}

/** A soft shadow under someone's feet. */
export function shadow(g: Ctx2D, x: number, feet: number, w = 12): void {
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.fillRect(Math.round(x - w / 2), feet - 1, w, 2);
}

/**
 * The party frame a plate lights (ui/plates.ts frameEl): a member's index in `owners` (the group, or the run's mates), a
 * pet's -1 for the hero's, -2 - its owner's index for a partner's.
 */
export const frameOf = (m: Mate, owners: readonly Mate[]): number => {
  if (!m.pet) return owners.indexOf(m);
  const i = owners.findIndex((o) => o.name === m.owner);
  return i < 0 || owners[i].me ? -1 : -2 - i;
};

export const nameOf = (game: Game, m: Mate): string => (m.me ? game.player.name : m.name);

/** The night elves' ghosts on the road (`drawZone` opens each frame). The hero's key can't be a mate's: a mate may share their name. */
const ghostWisps = new GhostWisps();
const HERO_WISP = 'hero';
const mateWisp = (m: Mate): string => `mate:${m.name}`;

/**
 * Death in the zone: the camera follows the hero's ghost from the inn (the run's start), the road scrolling under it at the
 * walk's pace (`ghostBackPx`, the road still to run) with the legs in step; the bodies lie at their place on the road and
 * scroll in from the right, reaching the ghost when the run is over. The world is grey-blue. `road` is the scrolled ground.
 */
function drawGhostRun(g: Ctx2D, game: Game, party: readonly Fighter[], road: number, back: number, now: number, v: ZoneView): void {
  const shift = Math.round(back);
  party.forEach((p, k) => {
    const b = bodyOf(game, v, p);
    // (A body past the canvas's right edge is not drawn yet.)
    if (b.x + shift > W + 40) return;
    if (p.mate.pet) drawPetStill(g, formOf(game, p.mate)!, { ...p, home: b.x + shift, feet: b.feet }, b.since, now, k);
    else drawActor(g, p.spec, 'lying', lyingFrame(p.spec, b.since), b.x + shift, b.feet);
  });
  // The near ground's grass stands lower than any body: over them, and gray with the world.
  drawNear(g, sceneZoneOf(v.scene, game), road);
  desaturate(g);
  drawHeroGhost(g, game, party, ghostRoadMs(game) * ROAD_SPEED - back, back, now, v);
}

/**
 * The hero's ghost walks in its slot, its stride and walk cycle those of the group's walk: `ran` px of road run since the inn, `back` still to run.
 * A night elf's is a wisp.
 */
function drawHeroGhost(g: Ctx2D, game: Game, party: readonly Fighter[], ran: number, back: number, now: number, v: ZoneView): void {
  const p = party.find((f) => f.mate.me && !f.mate.pet);
  if (!p) return;
  const b = bodyOf(game, v, p);
  const q = 1 - Math.min(1, Math.max(0, back) / GHOST_REACH_PX);
  const x = Math.round(p.home + (b.x - p.home) * q);
  const feet = Math.round(p.feet + (b.feet - p.feet) * q);
  if (isWispGhost(game.content, game.player.race)) {
    ghostWisps.place(HERO_WISP, x, feet, p.feet - headTop(p.spec, p.feet));
    ghostWisps.draw(g);
  } else {
    g.globalAlpha = 0.75;
    drawActor(g, p.spec, 'walk', frameByDistance(ran, strideOf(p.spec.sheet), 0, POSE_FRAMES.walk), x, feet, { tint: 'ghost' });
    g.globalAlpha = 1;
  }
  heroArrow(g, x, headTop(p.spec, feet), now);
}

/** The world loses its colors and takes a cold blue cast: the hero is a ghost. */
function desaturate(g: Ctx2D): void {
  g.globalCompositeOperation = 'saturation';
  g.fillStyle = '#808080';
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = 'rgba(60,90,140,0.35)';
  g.fillRect(0, 0, W, H);
}

/**
 * The ghosts of `dead` (members of `party`) walk in from the west over the last stretch of a run of `run` ms at `t`, reaching their
 * bodies at its end. A night elf's is a wisp.
 */
function drawGhosts(g: Ctx2D, game: Game, party: readonly Fighter[], dead: readonly Fighter[], run: number, t: number, now: number, v: ZoneView): void {
  const walk = Math.min(2400, run);
  const left = run - t;
  if (left > walk) return;
  const q = 1 - Math.max(0, left) / walk;
  g.globalAlpha = 0.75;
  // (The hero's arrow goes over their wisp, so it waits for the wisps to be drawn.)
  let arrow: { x: number; y: number } | null = null;
  dead.forEach((p, k) => {
    // From the west end of the visible path (the chat covers the rest).
    const from = GHOST_FROM_X - party.indexOf(p) * GHOST_STEP;
    const b = bodyOf(game, v, p);
    const x = Math.round(from + (b.x - from) * q);
    const feet = b.feet - 2 - ((((now / 300) | 0) + k) % 2);
    if (isWispGhost(game.content, p.mate.me ? game.player.race : p.mate.race)) {
      ghostWisps.place(p.mate.me ? HERO_WISP : mateWisp(p.mate), x, feet, p.feet - headTop(p.spec, p.feet));
      if (p.mate.me) arrow = { x, y: headTop(p.spec, feet) };
      return;
    }
    drawActor(g, p.spec, 'ghost', clockAt(p.spec, 'ghost', now, 300, k), x, feet, { tint: 'ghost' });
    if (p.mate.me) heroArrow(g, x, headTop(p.spec, feet), now);
  });
  g.globalAlpha = 1;
  ghostWisps.draw(g);
  const at = arrow as { x: number; y: number } | null;
  if (at) heroArrow(g, at.x, at.y, now);
}

/**
 * A fight over with someone lying dead: the monsters' bodies stay (those of a wipe walk off), the living walk back to their slots and stand ready,
 * the dead lie where they fell. With a rezzer,
 * they cast over the bodies one at a time and a light rises on the body being raised in each cast's last 30 %; without, the dead's ghosts walk in
 * from the west and the world loses its colors only when the hero is among them.
 */
function drawFallen(g: Ctx2D, game: Game, party: readonly Fighter[], w: WalkView, now: number, v: ZoneView): void {
  const z = game.zone;
  const rez = rezzer(game);
  const run = fallenMs(game);
  const body = rezBody(game);
  // The resurrection's light is an effect: it ages with the frame, over the bodies it falls on.
  v.fx.step(null, []);
  // The hero's ghost runs the road back: all that stands on it scrolls in from the right (0 when the hero stands or a rezzer is there).
  const back = ghostBackPx(game);
  const shift = Math.round(back);
  for (const b of w.behind) {
    if (b.what.kind === 'corpse') drawCorpse(g, b.what, behindX(w, b) + shift, b.feet, game.time);
    else if (b.what.kind === 'body' && !b.what.leaving) drawBody(g, b.what, behindX(w, b) + shift, b.feet, game.time);
  }
  const list: Array<{ feet: number; draw: () => void }> = [];
  for (const b of w.behind) {
    const it = b.what;
    if (it.kind === 'leaver') list.push({ feet: b.feet - 0.5, draw: () => drawLeaver(g, it, behindX(w, b) + shift, b.feet, game.time, now) });
    if (it.kind === 'body' && it.leaving) list.push({ feet: b.feet - 0.5, draw: () => drawBody(g, it, behindX(w, b) + shift, b.feet, game.time) });
  }
  for (const d of nearDrawables(sceneZoneOf(v.scene, game), w.x - back)) list.push({ feet: d.feet, draw: () => d.draw(g) });
  party.forEach((p, k) => {
    const m = p.mate;
    const down = m.hp <= 0;
    const b = bodyOf(game, v, p);
    // (Still on the way back from the monsters to their slot.)
    const back2 = !down && b.dir !== 0;
    const pose: Pose = down ? 'lying' : back2 ? 'walk' : m === rez ? 'heal' : 'ready';
    const fr = pose === 'heal' ? clockAt(p.spec, 'heal', now, 300, k) : pose === 'lying' ? lyingFrame(p.spec, b.since) : back2 ? slotFrame(b.spot!, strideOf(p.spec.sheet)) : 0;
    const beast = m.pet ? formOf(game, m) : null;
    const at = b.x + shift;
    const feet = b.feet;
    // (Off the canvas, not drawn yet; its plate is placed from x, so it waits too.)
    if (at > W + 40) return;
    list.push({
      feet,
      draw: () => {
        if (beast) return drawPetStill(g, beast, { ...p, home: at, feet }, down ? b.since : null, now, k, v.hover === m.name);
        shadow(g, at, feet);
        drawActor(g, p.spec, pose, fr, at, feet, { lit: v.hover === m.name, left: b.dir < 0 });
      },
    });
    // The resurrection's light on the body being raised, over the cast's last 30 %.
    if (m === body && (z.t / run - 0.7) / 0.3 > 0) v.fx.rez(m.name, at, feet);
    if (at < 0 || at > W) return;
    v.plates.push({
      key: m.name, name: nameOf(game, m), col: classColor(game.content, m.cls), kind: 'mate', x: at,
      y: beast ? petTop(beast, feet, down) : down ? poseTop(p.spec, 'lying', feet) : headTop(p.spec, feet), me: !!m.me, frame: frameOf(m, game.group), ...guildPlate(game, m),
    });
  });
  v.fx.draw(g, 'back');
  list.sort((a, b) => a.feet - b.feet).forEach((d) => d.draw());
  v.fx.draw(g, 'front');
  if (rez) return;
  if (heroGhost(game)) {
    desaturate(g);
    // The hero's ghost walks the road: no ghost walking in over the last stretch.
    return drawHeroGhost(g, game, party, ghostRoadMs(game) * ROAD_SPEED - back, back, now, v);
  }
  drawGhosts(g, game, party, party.filter((p) => p.mate.hp <= 0 && !p.mate.pet), run, z.t, now, v);
}

/** Under this speed on the ground (px per game ms), a monster walking in stands still: the road brings it. */
const STANDS = 0.015;
/** How far each member drifts about their slot while the group walks (px). */
const DRIFT = 1.6;
/** The water's loops under a pier (the surf, a ship's wake) and over its posts (their lapping): render/water-fx.ts. */
const underFx = new WaterFx();
const lapBackFx = new WaterFx();
const overFx = new WaterFx();
/** The surf's foam spreads this far into the shallows from a shore (px): over the dither's ragged band (render/water.ts SHORE_PX), as far as the effect goes. */
const SURF_BAND = 46;
/** The near ground's grass keeps this far off the water (px): none of it at the edge, where the shore's dither would cut it. */
const NEAR_SHORE_PX = 12;

/**
 * (Exported for its test.) What the group leaves on the road: the bodies of a fight won, the quest giver who stays by it,
 * the open chest. They keep their spot on the ground and go by as the group walks on.
 */
export function leaveOnRoad(game: Game, w: WalkView, mobX: number, choreo: Choreo, v: ZoneView, draining: boolean): void {
  const z = game.zone;
  const F = z.fight;
  // (A fight won whose last missile is still in the air is still drawn: its bodies are left once it has landed.)
  const won = !!F && F.combat.over === 'win' && z.phase !== 'come' && z.phase !== 'fight' && z.phase !== 'die' && z.phase !== 'dead' && !draining;
  // A PvP wipe: the enemy players still standing walk off as the monsters that won do, the ones killed lie where they fell.
  const wiped = !!F?.pvp && F.combat.over !== 'win' && z.phase === 'mourn';
  // Enemy players who rode off (the fight ended with them alive) leave the screen to the right.
  const fled = !!F?.pvp && !F.combat.over && z.phase !== 'come' && z.phase !== 'fight' && z.phase !== 'die' && z.phase !== 'dead';
  if (F?.pvp && (won || fled || wiped) && F !== w.left) {
    w.left = F;
    const specs = pvpSpecs(game, F);
    foeSpots(mobX, F).forEach(([x, feet], i) => {
      const alive = F.combat.units.get(F.foeIds[i])?.alive;
      const since = choreo.foeSince(i);
      const at = choreo.foeX(i) ?? x;
      const e = F.pvp?.[i];
      // (An enemy's pet leaves in its shape, its owner's spec never drawn.)
      const pet = e ? undefined : F.pvpPets?.[i - F.pvp!.length];
      if (!e && !pet) return;
      // (One who never showed doesn't ride off in sight.)
      if (alive && enemyUnseen(F, i, choreo.foesSeen)) return;
      const spec = specs[pet ? pet.owner : i];
      const road = e && alive ? roadShapeOf(game, e) : null;
      const form = pet ? { display: pet.display } : road?.beast ?? (road?.steed ? undefined : (enemyFormOf(game, e!) ?? undefined));
      const fell = game.time - (since >= 0 ? since : choreo.follows(F) ? 0 : CORPSE_MS / 2);
      if (alive) leaveBehind(w, { kind: 'body', spec, form, steed: road?.steed ?? undefined, fell: game.time, fled: true, leaving: wiped }, at, feet);
      // (A beast's body lies as a monster's does.)
      else if (form) leaveBehind(w, { kind: 'corpse', spec: form, fell, of: F }, at, feet);
      else leaveBehind(w, { kind: 'body', spec: specs[i], fell }, at, feet);
    });
  } else if (won && F !== w.left && F?.mob) {
    w.left = F;
    // Each body's fall goes on where the fight left it. The screen plays the fight a little behind the sim (combat.ts
    // LAG_MS, and a bolt's flight): a killing blow still on its way when the sim's `die` phase ends drops the monster now,
    // on the road. One the choreography never followed (the page opened after the fight) lies already.
    const followed = choreo.follows(F);
    foeSpots(mobX, F).forEach(([x, feet], i) => {
      const since = choreo.foeSince(i);
      leaveBehind(w, { kind: 'corpse', spec: zoneFoeSpec(game, mobAt(F, i)!, i, F), fell: game.time - (since >= 0 ? since : followed ? 0 : CORPSE_MS / 2), of: F }, choreo.foeX(i) ?? x, feet);
    });
  } else if (z.phase === 'mourn' && F?.mob && F.combat.over !== 'win' && F !== w.left) {
    // A wipe: those still standing walk off from where they fought, the ones killed lie where they fell.
    w.left = F;
    foeSpots(mobX, F).forEach(([x, feet], i) => {
      const spec = zoneFoeSpec(game, mobAt(F, i)!, i, F);
      const at = choreo.foeX(i) ?? x;
      if (F.combat.units.get(F.foeIds[i])?.alive) leaveBehind(w, { kind: 'leaver', spec, from: game.time, i }, at, feet);
      else leaveBehind(w, { kind: 'corpse', spec, fell: game.time - Math.max(0, choreo.foeSince(i)), of: F }, at, feet);
    });
  }
  if (w.event && w.event !== z.event) {
    // The giver stays by the road once their frame is closed, the offer's or the reward's, where they stood (the walk-up
    // chains into the offer: not yet).
    const k = w.event.kind;
    if (k === 'offer' || k === 'turnin' || (k === 'quest' && z.event?.kind !== 'offer')) {
      if (w.giverSpec) leaveBehind(w, { kind: 'giver', spec: w.giverSpec }, w.giver, VISITOR_FEET);
    }
    else if (k === 'chest') leaveBehind(w, { kind: 'chest' }, SPOT, CHEST_FEET);
    else if (k === 'adventurer') strangerLeaves(game, w, w.event);
  }
  w.event = z.event;
  // The resource nodes: on their spot on the road ahead, gathered there, then they vanish with a few sparkles; one nobody
  // stopped at stays on the road and goes by as the group walks on (road-nodes.ts). A visitor on the road is stopped by too.
  trackNodes(game, w);
  trackPack(game, w);
  trackVisit(game, w);
  const gx = giverX(game, w);
  w.giver = gx ?? STOP;
  if (gx !== null) w.giverSpec = visitSpec(game, w);
  // Gone with the scene: the night at the inn, the ghost world, the flight to another zone (once the hearthstone is cast).
  const trip = legOf(game);
  if (trip?.leg === 'walk' || (trip?.leg === 'train' && !trainFar(game))) {
    // The way home on foot (or to the trainer's town in the zone, on foot too): what the group left on the road goes by again as it walks back; what lay ahead is not in view.
    w.nodes.length = 0;
    w.vanish = null;
    w.stop = null;
  } else if ((trip && trip.leg !== 'hearth') || z.phase === 'dead') {
    w.behind.length = 0;
    w.nodes.length = 0;
    w.vanish = null;
    w.stop = null;
    v.totems.clear();
  }
}

/** Draws the zone and fills `v.plates` and `v.impacts` for the UI. */
export function drawZone(g: Ctx2D, game: Game, now: number, v: ZoneView): void {
  v.plates.length = 0;
  v.impacts.length = 0;
  v.presses.length = 0;
  ghostWisps.begin(now, v.fx.pace);
  const z = game.zone;
  const w = v.walk;
  stepWalk(w, game);
  // The incoming monster, snapped with the ground: it stands still on it while the group walks up to it. The sim's mobX is a
  // stage coordinate: the monsters' spots, and everything compared with them (the choreography's, the bodies left behind), are
  // canvas coordinates, the stage's left edge at OX.
  let mobX = OX + Math.round(z.mobX + w.x) - Math.round(w.x);
  let emerge = comeFade(z);
  const tail = drainTail(game, v.choreo);
  leaveOnRoad(game, w, mobX, v.choreo, v, tail !== null);
  // The pack the road held comes in whole: the sim's stand is where its walk ends, the residual of the guess goes away on the way.
  const coming = comingPack(game, w, mobX);
  if (coming) {
    mobX = coming.mobX;
    emerge = coming.alpha;
  }
  const order = partyOrder(game);
  // The Town, the flight and the night at the inn take the group: they draw the pets beside their owners themselves (inn-scene.ts townPets).
  const people = groupOrder(game);
  // The trip under way: the inn's (the hearthstone, the night, the walk back) or the flight's (the hearthstone, the
  // departure's Town, the flight over the map, the arrival's Town, the walk into the new zone).
  const trip = legOf(game);
  if (z.phase === 'travel' && z.travel && trip) {
    if (trip.leg === 'town' || trip.leg === 'land') {
      hideFlightMap();
      // Ask for the destination's native map while the Town plays, so the flight finds it loaded.
      const dest = zoneById(game.content, z.travel.to);
      if (dest && trip.leg === 'town') zoneMapNative(dest.map!);
      resetMoves(v.moves);
      return drawFlightTown(g, game, people, now, trip.p, v, trip.leg, YARD, trip.leg === 'town' ? takesOff(game) : glidesIn(game));
    }
    // A zone change's route (#339, step 2) plays leg by leg: the flyer over the map for a flight, the road for the walks and the dock and the crossing for a transport (below, as for a quest trip).
    const rn = trip.leg === 'fly' ? routeNow(game) : null;
    if (trip.leg === 'fly' && (!rn || rn.leg.kind === 'fly')) {
      resetMoves(v.moves);
      // Every zone has its native map (src/assets/zone-maps/, loaded on demand; the asset tests check it).
      const to = zoneById(game.content, z.travel.to);
      if (to) return drawTravel(g, game, to, rn ? rn.p : trip.p, now, people);
    }
  }
  // The trip to a class trainer's town in another zone: the map, as a flight's.
  if (z.phase === 'inn' && trip?.leg === 'train' && trainFar(game)) {
    const to = zoneById(game.content, nightTown(game)!.zone);
    if (to) {
      resetMoves(v.moves);
      return drawTravel(g, game, to, trip.p, now, people);
    }
  }
  hideFlightMap();
  if (trip?.leg === 'stay') {
    resetMoves(v.moves);
    return drawInnStay(g, game, people, now, trip.p, v, YARD);
  }
  // The road's own effects: the other scenes (the Town, the inn) have their own.
  v.fx.begin(now, 'zone');
  v.totems.begin(now, 'zone');
  // A hero's ghost running back: the road scrolls from the inn, the bodies come in from the right.
  const back = ghostBackPx(game);
  const road = w.x - back;
  const F = z.fight;
  // The hunter shoots until the monsters have closed on them (the sim's dead zone), then fights with the melee weapon.
  const party = fighters(game, order, F && (z.phase === 'come' || z.phase === 'fight' || z.phase === 'die' || tail !== null) ? F : null);
  // The lakes and rivers of the route (#421): their shores scroll in from the right at the road's pace, as spans of the scene; the hero's slot is where the road's x is the hero's.
  const heroAt = party.find((p) => p.mate.me)?.home ?? HOME[0];
  const lake = sceneSpans(w.water, heroAt, w.x);
  // A ship's dock and crossing (#489, render/dock-pier.ts): the sea from the pier's root, left of the group, as it walks out, waits and sails off; all sea on the crossing;
  // up to the far pier's root, right of it, as it lands and walks off. A zeppelin's has none.
  const groupCx = party.length ? Math.round(party.reduce((s, p) => s + p.home, 0) / party.length) : heroAt;
  const pierEnd = w.dock.kind === 'ship' && w.dock.pierAt !== null ? groupCx + Math.round(w.dock.pierAt - w.x) : null;
  const sea: Shore | null =
    w.dock.kind !== 'ship' ? null : pierEnd === null ? (w.dock.view?.phase === 'sailing' ? [-Infinity, Infinity] : null) : w.dock.pierFar ? [-Infinity, pierEnd + FAR_PIER_PX] : [pierEnd - PIER_PX, Infinity];
  const spans: Array<[number, number]> = lake.map(([a, b]) => [a, b]);
  if (sea) spans.push([Math.max(0, sea[0]), Math.min(W, sea[1])]);
  // The same water unclipped, for its depth (render/water.ts): a lake's shores where they are, off the frame or not, and the ship's sea; a lake the sea reaches is part of
  // it. The sea is the client's ocean, a lake or a river its lake water.
  const lakes: Shore[] = w.water.map((s) => [heroAt + (s.a - w.x), heroAt + (s.b - w.x)] as const);
  const shores: Shore[] = sea ? [sea, ...lakes.filter(([a, b]) => b < sea[0] || a > sea[1])] : lakes;
  const liquid: LiquidKind = sea ? 'ocean' : 'lake';
  // The pier, from its root to past its end (the far one: from before its end to its root).
  const pier = pierEnd === null ? null : w.dock.pierFar ? ([pierEnd - PIER_PAST_PX, pierEnd + FAR_PIER_PX] as const) : ([pierEnd - PIER_PX - 20, pierEnd + PIER_PAST_PX] as const);
  // Under a pier the water holds still with its posts (the owner: « the water is sliding too fast instead of staying at the same place under the deck »): its ripples go by
  // at the path's pace while the pier is in sight, eased over its first and last `PIER_HOLD_PX` in sight, at their rows' own pace again once it has gone (render/water.ts).
  const hold = pier ? Math.max(0, Math.min(1, (Math.min(pier[1], W) - Math.max(pier[0], 0)) / PIER_HOLD_PX)) : 0;
  if (!Number.isNaN(w.held.road)) w.held.x += hold * (road - w.held.road);
  w.held.road = road;
  // A zeppelin's towers (render/dock-tower.ts): the camera rises with the group to the platform, keeps the zeppelin's height over the crossing and comes down along the far
  // tower. The whole scene goes down the view by `camY` px, the sky's top colour over it.
  const zep = w.dock.kind === 'zeppelin' ? w.dock.view : null;
  const tower = (dock: string): number => towerOf(dockEn(game.content, dock));
  const towerD = w.dock.towerAt !== null ? tower(w.dock.tower) : null;
  const steps = w.dock.steps;
  // The platform's (and the zeppelin's deck's) height over the road (px).
  const alt = !zep ? 0 : zep.phase !== 'sailing' ? towerRise(tower(zep.from)) : steps ? towerRise(tower(zep.dock)) : crossingRise(towerRise(tower(zep.from)), towerRise(tower(zep.dock)), zep.p);
  const camY = Math.round(Math.max(0, alt - hoverPx()) * (steps ? steps.up : zep?.phase === 'sailing' ? 1 : 0));
  const top = steps ? steps.top : zep?.phase === 'sailing';
  const grounded = (f: () => void) => (camY ? () => { g.save(); g.translate(0, camY); f(); g.restore(); } : f);
  // The lift (render/lift-ride.ts, road-water.ts): its stop on the road, the car's middle where the group's will be when the ride starts, with it on the ride, left behind after.
  const L = w.lift;
  const lifting = L.ride && z.phase === 'wait';
  const liftCx = party.length ? Math.round(party.reduce((s, p) => s + p.home, 0) / party.length) : 0;
  const liftSpread = party.length ? Math.max(...party.map((p) => Math.abs(p.home - liftCx))) : 0;
  const car = Math.round(carCentre(liftCx, L, w.x - L.x0));
  // (No ground, so no grass, under the top's walkway: the drop's span on the near band.)
  const topShown = L.ride ? L.cover > 0 : L.stop === 'top';
  // The drop past the top's cliff (render/scene.ts `drawSceneDrop`): part of each zone's scene, so that a zone border dithers it as it does the rest.
  const drop = topShown && party.length ? topDrop(car, L.down) : null;
  const dropCover = liftCover(L);
  // The zone under the hero's place (render/scene-zone.ts), the next one dithered in over it at a border.
  const { under, place } = underHero(game);
  const mix = stepSceneZone(v.scene, under, place, game.zoneDef().id, road, now);
  if (camY) {
    g.fillStyle = sceneOf(mix.zone).sky[0];
    g.fillRect(0, 0, W, camY);
  }
  drawMixed(g, mix, (c, zone) => {
    c.save();
    c.translate(0, camY);
    if (shores.length) drawSceneWater(c, zone, now, road, shores, liquid, v.fx.time, heroAt, w.held.x);
    else drawScene(c, zone, now, road, undefined, v.fx.time);
    if (drop) {
      const paint = (d: Ctx2D) => drawSceneDrop(d, zone, now, road, [drop]);
      if (dropCover >= 1) paint(c);
      else ditherOver(c, () => 0, () => dropCover, paint);
    }
    c.restore();
  });
  // Who left or joined since the last frame (a wipe's frames keep everyone in their slot: a quitter leaves after it).
  const down = z.phase === 'dead' || z.phase === 'fallen' || z.phase === 'mourn';
  // The dead keep the spot they fell on, in the fight and after it; only the ghost's run puts a newcomer in their slot at once.
  const lies = (m: Mate) => m.hp <= 0 && (down || z.phase === 'fight' || z.phase === 'die' || z.phase === 'loot');
  stepMoves(v.moves, game, w, order, slotsOf(game, order), (m, k) => joinFrom(game, w, m, k), z.phase === 'dead', lies);
  // The ghost's run has no spells: what was flying when the group fell is gone.
  if (z.phase === 'dead') {
    v.fx.clear();
    return drawGhostRun(g, game, party, road, back, now, v);
  }
  // The mourn: the bodies lie where they fell, no ghost yet and no rez cast (drawFallen draws a body lying, and a cast only with a rezzer).
  if (z.phase === 'fallen' || z.phase === 'mourn') return drawFallen(g, game, party, w, now, v);
  const fighting = !!F && (z.phase === 'fight' || z.phase === 'die' || tail !== null);
  const frame: FightFrame | null = fighting && F ? v.choreo.step(fightIn(game, F, party, mobX, v.choreo, tail)) : null;
  if (!frame) v.choreo.idle();
  if (frame) {
    v.impacts.push(...frame.impacts);
    v.presses.push(...frame.presses);
  }
  // The spells' effects start and age with the frame (the level-up and the hearthstone ask for theirs below).
  v.fx.step(frame, party);
  const rest = z.phase === 'rest';
  // (On a deck the group stands whatever the scenery does: the crossing's road goes by under a ship or a zeppelin.)
  const aboard = w.dock.deck > 0.5 && w.dock.view?.phase !== 'away';
  const onRoad = walking(w) && !aboard;
  // The group hearths to the inn (or to the Town's flight master): it glows on the spot, flashes white and vanishes in
  // a column of light. After the night (or the flight) it walks back in from the west (left), out of the dark.
  const hearth = trip?.leg === 'hearth' ? trip.p : -1;
  const walked = trip?.leg === 'back' ? Math.max(0, 1 - trip.p / 0.8) : 0;
  // Names show while the scene is clear: not in the hearthstone's flash nor out of the night.
  const named = !trip || trip.leg === 'walk' || trip.leg === 'train' || (hearth >= 0 && hearth < HEARTH_JUMP);
  const plates = v.plates;

  // Everyone, drawn back to front.
  const list: Array<{ feet: number; draw: () => void }> = [];
  // The near ground's grass first: among the bodies by its feet, behind one on a tie (the sort is stable).
  // (None in the water nor near its edge, on the near ground's shores, which go by with it: a piece is there or not for as long as it is in sight.)
  const nearShores = [...shoresAt(shores, heroAt, BANDS[2][2]), ...(drop ? [drop] : [])];
  const dry = (l: number, r: number) => !nearShores.some(([a, b]) => r > a - NEAR_SHORE_PX && l < b + NEAR_SHORE_PX);
  for (const d of mixedNear(mix, w.x)) if (dry(d.left, d.right)) list.push({ feet: d.feet, draw: grounded(() => d.draw(g)) });
  if (escorting(game)) {
    // Behind the group's last, but not behind the chat.
    const x = Math.max(CHAT_EDGE_X + 6, (party[party.length - 1]?.home ?? HOME[0]) - 22);
    list.push({ feet: GZ + 14, draw: () => drawEscortee(g, game, w, x, GZ + 14, named ? plates : []) });
  }
  // On the road, each one drifts a little about their slot, back on it as the group stops.
  const drift = (k: number) => (aboard ? 0 : Math.round(Math.sin(now / 1700 + k * 2.1) * DRIFT * Math.min(1, Math.abs(w.v) / ROAD_SPEED)));
  // On the way home on foot (the stone on its cooldown) the group walks the road back: turned the other way, no hearthstone's flash.
  const homeward = (trip?.leg === 'walk' || trip?.leg === 'train') && onRoad;
  // The water or the lift under the group (render/road-water.ts): the swim row low in the band of water, the car's floor under the feet.
  const wet = w.swim > 0.02;
  const rampPx = Math.max(8, ROAD_SPEED * waitK(game) * SWIM_EASE_MS);
  // The lift's stops (the landing, the top's walkway over the drop, one dissolved into the other on the ride while the car is out of sight) and the car at its stop's floor,
  // moving out of the scene and in on the ride; the group walks the ramp or the walkway on the road and stands in the car on the ride.
  const carAt = L.stop;
  const carRow = carAt ? carFloor(carAt) + carDy(L) : 0;
  const carSeen = !!carAt && L.alpha > 0 && party.length > 0;
  if ((L.ride || carAt) && party.length) list.push({ feet: -1000, draw: () => drawLiftStops(g, car, L) });
  if (carSeen) list.push({ feet: -999, draw: () => drawCar(g, car, carRow) });
  // The near half of the landing and the car's near posts go over the group (the feet of its lowest, below).
  let liftFeet = -Infinity;
  // The dock and the crossing (#307): the transport's picture. A zeppelin comes nose first from the left and hovers in by its tower's platform, its deck level with it, its
  // gondola's near side over the legs of the group on it (`rail`). A ship (#489) comes in from the horizon and lies alongside the pier, behind it, its bulwark over the legs of
  // the group on board.
  let deckFeet = GZ + 14;
  let rail: (() => void) | null = null;
  // The surf at the shores in sight, over their shallows, the wake along a ship, the lapping at a pier's posts (render/water-fx.ts).
  const waterSpots: WaterSpot[] = [];
  const lapSpots: WaterSpot[] = [];
  // (Under the pier and the bodies, over the scene's water and a ship's hull.)
  list.push({ feet: -1001.5, draw: () => {
    underFx.draw(g, waterSpots, v.fx.time);
    lapBackFx.draw(g, lapSpots, v.fx.time, 'back');
  } });
  // (Its shoreline leans with the ground's bands, each going by at its pace: `shift`, each row's offset from the path's.)
  const lean = (x: number): number[] => Array.from({ length: H - GZ }, (_, y) => Math.round((x - heroAt) * (groundK(GZ + y) - 1)));
  for (const [k, [a, b]] of shores.entries()) {
    for (const [x, side, end] of [[a, 1, 'a'], [b, -1, 'b']] as const) {
      const shift = lean(x);
      if (x + Math.max(...shift) > -40 && x + Math.min(...shift) < W + 40) waterSpots.push({ kind: 'surf', key: 'surf:' + k + ':' + end, x, y: GZ, options: { side, band: SURF_BAND, shift } });
    }
  }
  const dockView = w.dock.view;
  // The tower stands up the road with its door at the group (render/dock-tower.ts) and goes by behind; whoever goes through one of its doorways holds it open.
  let towerX = 0;
  const open = { door: false, hatch: false };
  // On a tower's platform or the zeppelin's deck the group stands at its height, the camera risen with it; on a ship's deck a step over the pier.
  const dockRise = w.dock.kind === 'zeppelin' ? (top ? alt : 0) - camY : Math.round(deckRise('ship') * w.dock.deck);
  if (w.dock.kind === 'ship' && party.length && (pierEnd !== null || dockView)) {
    // The ship is with the group on the crossing (the road goes by under it), else where it docks: at the pier's end. Its way in is the dock's steps' (null: alongside).
    const shipCx = dockView?.phase === 'sailing' || pierEnd === null ? groupCx : pierEnd;
    const shipU = w.dock.pier ? w.dock.pier.ship : 1;
    const drawThePier = () => pier && drawPier(g, pier[0], pier[1], GZ + 14);
    // The water's life at the hull alongside (render/water-fx.ts): lapping at rest, a bow wave and a wash under way, slowing down to the far pier.
    if (shipU >= 1) {
      const [h0, h1] = shipHull(shipCx);
      const speed = dockView?.phase !== 'sailing' ? 0 : w.dock.pier?.glide != null ? 1 - w.dock.pier.glide : 1;
      waterSpots.push({ kind: 'wake', key: 'wake', x: h0, y: shipWaterY(GZ + 14), options: { w: h1 - h0, speed } });
    }
    // (Only at the posts that stand in the water, on the shores of the row their feet are in.)
    const postShores = shoresAt(shores, heroAt, groundK(pierWaterY(GZ + 14)));
    if (pier) for (const [k, x] of pierPosts(pier[0], pier[1]).entries()) if (x > -20 && x < W + 20 && intoWater(x, postShores) > SHORE_PX) lapSpots.push({ kind: 'lap', key: 'lap:' + k, x, y: pierWaterY(GZ + 14) });
    list.push({ feet: -1002, draw: () => drawShip(g, shipCx, GZ + 14, shipU, now) });
    // On board, the group stands behind the bulwark, which stands behind the pier; on the pier, on its deck's middle: behind its near posts and edge, before the rest.
    if (w.dock.deck > 0.5) {
      rail = () => {
        drawShipRail(g, shipCx, GZ + 14, now);
        drawThePier();
      };
    } else if (pier) {
      list.push({ feet: -1001, draw: drawThePier });
      const front = Math.max(...party.map((p) => p.feet));
      list.push({ feet: front + 0.5, draw: () => drawPier(g, pier[0], pier[1], GZ + 14, front) });
    }
  }
  if (w.dock.kind === 'zeppelin' && (dockView || w.dock.deck > 0.01 || towerD !== null) && party.length) {
    const cx = Math.round(party.reduce((s, p) => s + p.home, 0) / party.length);
    const kind = w.dock.kind;
    deckFeet = Math.round(party.reduce((s, p) => s + p.feet, 0) / party.length);
    towerX = towerD === null ? 0 : Math.max(...party.map((p) => p.home)) + DOOR_LEAD_PX + Math.round(w.dock.towerAt! - w.x);
    if (towerD !== null) {
      list.push({
        feet: -1001,
        draw: grounded(() => {
          drawTower(g, towerD, towerX, deckFeet);
          for (const at of ['door', 'hatch'] as const) if (open[at]) drawDoorway(g, towerD, towerX, deckFeet, at);
        }),
      });
    }
    // The deck under the group.
    const deckX = cx - deckWidth(kind, 1) / 2;
    // Away: it is out of sight until the last seconds before it docks, then slides in with the speed easing off.
    const near = dockView?.phase === 'away' ? Math.min(1, dockView.comesIn / DOCK_ARRIVE_MS) : 0;
    const visible = dockView ? (dockView.phase === 'away' ? dockView.comesIn < DOCK_ARRIVE_MS : true) : false;
    const slide = Math.round(near * near * -(deckX + transportW(kind) + 40));
    const bob = Math.round(Math.sin(now / 900) * 1.5);
    if (visible) {
      // At the platform's height (`alt` over the road: drawTransport stands the deck hoverPx over the line it is given), the gondola's near side over whoever stands in it.
      const zf = deckFeet + camY - alt + hoverPx();
      list.push({ feet: -1000, draw: () => drawTransport(g, kind, deckX, 1, slide, bob, 1, zf, 0, now) });
      rail = () => drawRail(g, deckX, 1, slide, bob, 1, zf);
    }
  }
  const fadeA = lifting ? L.alpha : 1;
  party.forEach((p, k) => {
    const m = p.mate;
    const act = frame?.acts.get(m);
    // Out of a fight, where the group's comings and goings put them: one who joins walks to their slot, as the others
    // do to theirs once a leaver is gone.
    const spot = act ? undefined : v.moves.spots.get(m.name);
    // In a fight, their spot follows them: the fight over, they walk back to their slot from where they stood.
    const held = act ? v.moves.spots.get(m.name) : undefined;
    if (held && act) {
      [held.x, held.feet, held.dir] = [act.x, p.feet, 0];
      // (A fall the fight has played is not played again once it is over.)
      held.fell = act.pose !== 'lying' ? undefined : act.since === undefined ? -Infinity : game.time - act.since;
    }
    // Through a tower's doorway (render/dock-tower.ts): each walks to it and is gone, or comes out of it to their slot; inside the tower, no one is drawn.
    if (steps?.inside && towerD !== null) return;
    const gate = steps?.gate && towerD !== null && !act ? gateWalk(spot?.x ?? p.home, towerX + doorwayDx(towerD, steps.gate.at), steps.gate, k) : null;
    if (gate?.open) open[steps!.gate!.at] = true;
    if (gate && !gate.shown) return;
    // Near the lift's car the group bunches up into it (it is narrower than their slots); on the ride everyone stands on its floor and goes with it, on the landing's ramp
    // and deck they climb (render/road-water.ts).
    const ridden = lifting && !act;
    const x1 = Math.round(gate ? gate.x : act ? act.x : (spot?.x ?? p.home) - walked * WALK + drift(k));
    const x = act || !carAt ? x1 : Math.round(liftCx + (x1 - liftCx) * carSqueeze(Math.abs(car - liftCx), liftSpread));
    const feet = Math.round(spot?.feet ?? p.feet) + (ridden && carAt ? carRow - CAR_GROUND : !act && carAt === 'landing' ? -landingRise(x, car, L.down) : 0) - dockRise;
    if (!act) liftFeet = Math.max(liftFeet, feet);
    // The level-up follows the hero; the hearthstone glows while it is cast.
    if (m.me) v.fx.levelUp(v.ding, x, feet);
    // A stance the hero took on the road pops its icon over them as the shift lands (the posture event: ui/app.ts).
    if (m.me && v.stance) {
      if (v.shift > 0) v.fx.stance(v.stance, x, feet);
      v.stance = null;
    }
    // (Hunter, aspects lane: the same for an aspect taken on the road.)
    if (m.me && v.aspect) {
      if (v.shift > 0) v.fx.takeAspect(v.aspect, x, feet);
      v.aspect = null;
    }
    if (hearth >= 0 && hearth < HEARTH_JUMP) v.fx.hearthCast(m.name, x, feet);
    let pose: Pose = 'idle';
    let fr = 0;
    // Whether the legs follow the road itself (the walk along it), for a rider's too.
    let byRoad = false;
    // The fallen lie where they fell, whatever the walk says: in a fight, as the choreography has them fall (their fall
    // plays out), else on the ground.
    const lying = act ? act.pose === 'lying' : m.hp <= 0 && (!!m.pet || z.phase === 'fight' || z.phase === 'die' || z.phase === 'loot');
    const moving = !!spot?.dir && !lying;
    // A battle rez on its way to them: the light on the body (the arena's too).
    if (lying && frame?.rezzing.includes(m)) v.fx.rez(m.name, x, feet);
    if (lying) [pose, fr] = ['lying', act ? actFrame(p.spec, act, k) : LYING_HELD];
    else if (act) [pose, fr] = [act.pose, actFrame(p.spec, act, k)];
    else if (gate) [pose, fr] = gate.walking ? ['walk', p.spec.sheet ? frameByDistance(gate.s, strideOf(p.spec.sheet), k) : frameAt('walk', now, 70, k)] : ['idle', 0];
    else if (moving) [pose, fr] = ['walk', slotFrame(spot!, strideOf(p.spec.sheet))];
    // Back from the inn: the walk in from the west, WALK px of it.
    else if (walked > 0 && walked < 1) [pose, fr] = ['walk', p.spec.sheet ? frameByDistance((1 - walked) * WALK, strideOf(p.spec.sheet), k) : frameAt('walk', now, 70, k)];
    // The hero casts their posture out of a fight (the cast bar), a partner their demon: standing, in the cast pose; an instant one (Life Tap) is a
    // flicker of it, then they stand while its global cooldown holds them.
    else if (z.phase === 'cast' && ((z.cast?.gather?.who ?? z.cast?.who) ? (z.cast?.gather?.who ?? z.cast?.who) === m : m.me) && (!z.cast || !!z.cast.gather || z.cast.why === 'tame' || !isInstant(spellById(game.content, z.cast.spell)) || z.t < INSTANT_POSE_MS)) {
      // A gatherer works the client's way: the pick at a vein, the standing loop at an herb or a skinned corpse; any other cast is the cast pose.
      const trade = z.cast?.gather ? tradePose(z.cast.gather.prof) : 'cast';
      [pose, fr] = [trade, clockAt(p.spec, trade, now, 300, k)];
    }
    // A gathering quest's things are picked by the hero, in the pose of the node it asks for.
    else if (z.phase === 'event' && z.event?.kind === 'gather' && m.me) {
      [pose, fr] = ['gather', clockAt(p.spec, 'gather', now, 300, k)];
    }
    // The road chest is opened by the hero, kneeling to it once it has landed (the client's KneelLoop, as for herbs and skins).
    else if (z.phase === 'event' && z.event?.kind === 'chest' && m.me && z.t >= z.event.dur * CHEST_LANDED) [pose, fr] = ['gather', clockAt(p.spec, 'gather', now, 300, k)];
    else if (rest) [pose, fr] = restPose(game, m, p.spec, now, k);
    else if (onRoad) [pose, fr, byRoad] = ['walk', walkFrame(w, k, strideOf(p.spec.sheet)), true];
    // Stepping from the pier onto the ship's deck, or off it.
    else if (w.dock.kind === 'ship' && w.dock.deck > 0.02 && w.dock.deck < 0.98) [pose, fr] = ['walk', frameAt('walk', now, 70, k)];
    else if (z.phase === 'come') pose = 'ready';
    // At the jump the body is white a moment into the flash, then gone.
    if (hearth >= HEARTH_JUMP && v.fx.hearthOut(m.name, x, feet)) return;
    // On the road everyone rides their mount (the rider, not the beast), or, from Travel Form's level with no faster mount,
    // is the cheetah: the hero what they own, a partner what their level gives them. One painted without a sheet has no rider.
    // In the water (a stretch of the path swum, issue #286) everyone is on foot: the mount and the road shift are off, as the sim has them. A hero or a partner with a baked
    // sheet swims (its `swim` row, issue #301); one painted (a pair Classic lacks) keeps the walk. A druid in a beast's form keeps its form's walk (no swim row for forms).
    const swimming = wetAt(x, lake, rampPx) > 0.5 && pose === 'walk' && !act && !lying && !m.pet && p.spec.sheet?.kind === 'hero' && !formOf(game, m);
    if (swimming) [pose, fr] = ['swim', clockAt(p.spec, 'swim', now, 260, k)];
    // On a lift's car a rider stays on its mount, standing (the car's floor carries them: render/road-water.ts).
    const carried = lifting && !onRoad && pose === 'idle' && !act && !rest;
    // (Through a doorway on foot.)
    const walkingOn = !m.pet && !act && !gate && ((pose === 'walk' && !wet) || carried);
    const road = walkingOn && !m.me ? roadShapeOf(game, { cls: m.cls, race: m.race, level: m.level ?? game.player.level }) : null;
    const cheetah = walkingOn ? (m.me ? travelFormOf(game) : road?.beast ?? null) : null;
    const steed = walkingOn && !cheetah && p.spec.sheet ? (m.me ? mountOf(game) : road?.steed ?? null) : null;
    const sitting = pose === 'sit' || pose === 'eat' || pose === 'drink';
    // A druid takes their beast's form with the posture and keeps it between fights, on the road too (walking like a pet), a
    // partner out of it at a rest (they drink: zone.ts); the pet is a beast all along.
    // Hidden (a rogue's Stealth, a druid's Prowl), they are drawn see-through: never on a mount or the cheetah, sitting or lying.
    const hidden = !cheetah && !steed && !lying && !sitting && memberHidden(game, m) && !frame?.seen?.has(m);
    // (A rogue has no beast: formOf answers null.)
    // A monster's Polymorph holds them: the sheep's sheet instead, wandering about their spot (render/combat.ts).
    const sheep: FoeSpec | null = act?.morph !== undefined ? { display: act.morph } : null;
    const form = sheep ?? cheetah ?? (steed || (sitting && !m.me && !m.pet) ? null : formOf(game, m));
    const beastWalk = !!m.pet || (!!form && !act);
    const backward = gate ? gate.left : (moving && spot!.dir < 0) || homeward;
    if (form && beastWalk) {
      if (!lying) {
        const px = monsterClip(form.display, 'walk').px || STRIDE_PX;
        fr = act ? petFrame(form, act, now, k) : pose === 'walk' ? frameByDistance(moving ? spot!.trod : walked > 0 && walked < 1 ? (1 - walked) * WALK : w.x, px, moving ? spot!.k : k, MONSTER_FRAMES) : foeIdleFrame(form, now, k);
      }
    } else if (form) fr = sheep ? petFrame(form, act, now, k) : formFrame(form, act, fr, k);
    // A hero of a pair Classic doesn't have (no hero sheet) has no rider sheet either: they walk on foot.
    const shifting = !!m.me && v.shift > 0 && !steed;
    const white = (!!m.me && dingWhite(v.ding)) || hearth >= HEARTH_JUMP - 0.08 || shifting;
    // A buff the body shows (render/combat.ts Veil): Fade's half-transparent body, Shadowform's violet one; never on a mount or lying.
    const veil = !steed && !lying ? frame?.veils?.get(m) : undefined;
    const worn: Tint = white ? 'white' : (act?.tint ?? 'none');
    const tint: Tint = veil?.shadow && worn === 'none' ? 'shadow' : worn;
    const lit = v.hover === m.name;
    // The rider's legs follow the road walked (its mount's own stride); its sheet still loading, the hero is skipped like a foe.
    if (steed) {
      const c = riderClip(p.spec.sheet!.key, steed, carried ? 'idle' : 'move');
      fr = byRoad && !carried ? frameByDistance(w.x, c.px, k) : frameByTime(now, c.ms, k);
    }
    const ride = steed ? riderSheetSprite(p.spec.sheet!.key, steed, carried ? 'idle' : 'move', fr, { tint, lit, left: backward }) : null;
    if (steed && !ride) return;
    // A swimmer's body sinks to the water's surface (it has no shadow: the water is over it).
    const swimSprite = pose === 'swim' && !form ? actorSprite(p.spec, 'swim', fr) : null;
    const dive = swimSprite ? swimFeet(swimSprite, feet, wetAt(x, spans, rampPx)) : feet;
    list.push({
      feet,
      draw: () => {
        if (form && !foeBox(form)) return;
        // Out of sight while the lift's car is (render/lift-ride.ts): no body, no shadow.
        const faded = fadeA < 1;
        if (fadeA <= 0) return;
        if (!swimSprite && !(faded && fadeA < 0.5)) shadow(g, x, feet, form ? foeShadow(form) : ride ? Math.min(40, Math.max(16, Math.round(ride.c.width * 0.7))) : 12);
        if (faded) g.globalAlpha = fadeA;
        if (hidden) g.globalAlpha = Math.min(g.globalAlpha, HIDDEN_ALPHA);
        // Fade's and Shadowform's are the same see-through, and a blow does not end them.
        if (veil) g.globalAlpha = Math.min(g.globalAlpha, veil.alpha);
        if (form) drawFoe(g, form, FORM_POSE[pose] ?? 'idle', pose === 'lying' ? formDeadFrame(form, act) : fr, x, feet, { tint, right: act ? !act.left : !backward, lit });
        else if (ride) g.drawImage(ride.c, Math.round(x - ride.ax), Math.round(feet - ride.ay));
        else drawActor(g, p.spec, pose, fr, x, dive, { tint, lit, left: act ? !!act.left : backward });
        g.globalAlpha = 1;
        if (m.me) achSparkle(g, x, feet, v.achFx);
      },
    });
    // (A runner gone past the left edge has no plate.)
    if (named && !(fadeA < 0.6) && !(act && x < 0)) {
      const top = swimSprite ? dive - swimSprite.ay + bodyRows(swimSprite)[0] - 4 : beastWalk && form ? petTop(form, feet, lying) : lying ? poseTop(p.spec, 'lying', feet) : form ? formTop(form, feet) : ride ? feet - ride.ay - 2 : poseTop(p.spec, sitting ? pose : 'idle', feet);
      plates.push({
        key: m.name, name: nameOf(game, m), col: classColor(game.content, m.cls), kind: 'mate', x, y: top,
        me: !!m.me, tag: act?.tint === 'grey' ? 'AFK' : undefined, frame: frameOf(m, game.group), ...guildPlate(game, m),
      });
    }
  });

  // Who just left the group: they wave it goodbye where they stood (walking on with it while it walks), cast their
  // hearthstone and are gone in its flash; flying off to another zone, those who stay wave the group off.
  const me = order.find((m) => m.me);
  const heroX = (me && v.moves.spots.get(me.name)?.x) ?? heroAt;
  v.moves.leaving.forEach((l, i) => {
    const s = goodbye(l, game.time);
    if (s.kind === 'gone') return;
    const x = Math.round(l.x);
    const feet = Math.round(l.feet);
    // The stone's glow while they cast it; at the jump the body is white a moment into the flash, then gone.
    const key = `leave:${l.mate.name}`;
    if (s.kind === 'cast') v.fx.hearthCast(key, x, feet);
    else if (s.kind === 'flash' && v.fx.hearthOut(key, x, feet)) return;
    const spec = specOf(game, l.mate);
    const k = party.length + i;
    const [pose, fr]: [Pose, number] = onRoad && !l.stay ? ['walk', walkFrame(w, k, strideOf(spec.sheet))] : s.kind === 'wave' ? ['wave', clockAt(spec, 'wave', now, 220, k)] : ['idle', 0];
    // Standing, they face the group: a tank who led it turns back to it (the hero waits a slot behind).
    const left = pose !== 'walk' && x > heroX;
    const tint: Tint = (s.kind === 'cast' && s.white) || s.kind === 'flash' ? 'white' : 'none';
    list.push({
      feet,
      draw: () => {
        shadow(g, x, feet);
        drawActor(g, spec, pose, fr, x, feet, { tint, left });
      },
    });
    if (named) plates.push({ key: l.mate.name, name: l.mate.name, col: classColor(game.content, l.mate.cls), kind: 'mate', x, y: headTop(spec, feet), ...guildPlate(game, l.mate) });
  });

  // What was left on the road: it lies or stands where it was (behind whoever walks past on the same line: they step
  // over the bodies). A body finishes its fall and fades out after a while; a giver or the chest as the group walks on.
  holdLooted(game, w);
  for (const b of w.behind) {
    const x = behindX(w, b);
    const it = b.what;
    list.push({
      feet: b.feet - 0.5,
      draw: () => {
        if (it.kind === 'corpse') return drawCorpse(g, it, x, b.feet, game.time);
        if (it.kind === 'body') return drawBody(g, it, x, b.feet, game.time);
        if (it.kind === 'leaver') return drawLeaver(g, it, x, b.feet, game.time, now);
        if (it.kind === 'giver') {
          // They wave the group off, then turn to watch it go.
          const waving = w.x - b.at < 30;
          drawActor(g, it.spec, waving ? 'wave' : 'idle', waving ? clockAt(it.spec, 'wave', now, 220) : 0, x, b.feet, { left: x > heroAt });
        } else if (it.kind === 'stranger') {
          // They stroll off to the right, on the ground, whole until they are out of view.
          const legs = it.spec.sheet ? frameByDistance(STROLL_SPEED * (game.time - it.from), strideOf(it.spec.sheet)) : frameAt('walk', now, 70);
          drawActor(g, it.spec, 'walk', legs, x, b.feet);
        } else if (it.kind === 'node') drawNodeAt(g, it.display, x, b.feet, now);
        else drawChest(g, game, x + 6, b.feet, 'opened');
      },
    });
  }

  // The nodes on the road ahead stand on their spot, facing the group, and come into view with the road; one just emptied fades out there.
  for (const n of w.nodes) {
    const x = nodeX(w, n.gx);
    const a = nodeAlpha(n, game.time);
    list.push({ feet: CHEST_FEET - 0.5, draw: () => { g.globalAlpha = a; drawNodeAt(g, n.display, x, CHEST_FEET, now); g.globalAlpha = 1; } });
  }
  if (w.vanish) {
    const gone = w.vanish;
    const x = nodeX(w, gone.gx);
    const q = Math.min(1, (game.time - gone.at) / NODE_VANISH_MS);
    list.push({ feet: CHEST_FEET - 0.5, draw: () => { g.globalAlpha = 1 - q; drawNodeAt(g, gone.display, x, CHEST_FEET, now); g.globalAlpha = 1; nodeSparkle(g, gone.display, x, now); } });
  }

  // The monsters: they stand in the world while the group walks up, then charge; they strike, flash
  // when struck, and fall, a pack's first ones first. The bodies stay down.
  if (F?.pvp && (z.phase === 'come' || fighting)) {
    pvpFoes(g, game, now, { enemies: F.pvp, pets: F.pvpPets ?? [], specs: pvpSpecs(game, F), fight: F }, w, mobX, frame, z.phase === 'come' && foeGround(w) > STANDS, emerge, list, named ? plates : null);
  } else if (F?.mob && (z.phase === 'come' || fighting)) {
    const spots = foeSpots(mobX, F);
    const target = frame?.foes.findIndex((f) => f.alive && f.fleeing < 1) ?? 0;
    const charging = z.phase === 'come' && foeGround(w) > STANDS;
    spots.forEach(([spotX, feet], i) => {
      const fa = frame?.foes[i];
      const x = fa?.x ?? spotX;
      // Turned into a sheep, it is drawn as one: the sheep's sheet, size and shadow (render/monsters.ts foeDress).
      const spec = zoneFoeSpec(game, mobAt(F, i)!, i, F);
      const look = foeDress(spec, fa);
      const [pose, fr] = foePose(look, fa, now, i, charging ? foeFrame(w, monsterClip(foeKey(spec), 'walk'), i) : undefined);
      const dx = fa?.alive ? fa.dx : 0;
      const tint: Tint = fa?.hit && fa.alive ? 'white' : 'none';
      const showName = !F.elite ? i === Math.max(0, target) : true;
      list.push({
        feet,
        draw: () => {
          // Its sheet still loading, the foe is skipped: no shadow, no plate (render/sheet.ts).
          if (!foeBox(look)) return;
          // A body of a long fight fades out as the fight goes on; a pack coming into a wide view emerges from the edge.
          g.globalAlpha = fa && !fa.alive ? corpseAlpha(fa.since) : emerge;
          shadow(g, x + dx, feet, foeShadow(look));
          const top = drawFoe(g, look, pose, fr, x + dx, feet, { tint, right: fa?.right })!;
          g.globalAlpha = 1;
          if (pose === 'dead') return;
          if (named && x + dx >= 0 && emerge > 0.6 && !(fa && fa.alive && fa.fleeing >= 1)) plates.push({ key: `foe:${i}`, name: showName ? F.name : '', col: '#ff6a5a', kind: 'foe', x: x + dx, y: top, hp: fa ? fa.hp : 1, elite: F.elite, rare: isRareRank(F.rank) });
        },
      });
    });
  }
  // The shamans' totems: planted at the pull around their shaman (from the fight's start until its loot), then left where they
  // stand on the road, scrolling away behind the group as it walks on (render/totem-field.ts).
  if (F && (z.phase === 'fight' || z.phase === 'die' || z.phase === 'loot')) {
    const T = fightTotems(F.combat, F.units, party, foeHomes(mobX, F));
    v.totems.sync(F.combat, T.standing, T.spots, game.time, w.x);
  }
  // The pack the walk leads to stands on the road ahead, waiting, until the pull begins.
  const ahead = w.pack;
  if (ahead?.look.kind === 'pvp' && ahead.seen && z.phase !== 'come') {
    pvpFoes(g, game, now, forecastSource(game, ahead.look), w, packX(w, ahead), null, false, packAlpha(ahead, game.time), list, named ? plates : null);
  } else if (ahead?.look.kind === 'mob' && ahead.seen && z.phase !== 'come') {
    const alpha = packAlpha(ahead, game.time);
    const baseX = packX(w, ahead);
    foeSpots(baseX, ahead.look).forEach(([x, feet], i) => {
      const look = aheadFoeSpec(game, ahead.look as Extract<PackLook, { kind: 'mob' }>, i);
      list.push({
        feet,
        draw: () => {
          if (!foeBox(look) || alpha <= 0) return;
          g.globalAlpha = alpha;
          shadow(g, x, feet, foeShadow(look));
          const top = drawFoe(g, look, 'idle', foeIdleFrame(look, now, i), x, feet, {})!;
          g.globalAlpha = 1;
          if (named && alpha > 0.6 && ahead.look.kind === 'mob') plates.push({ key: `foe:${i}`, name: !ahead.look.elite && i > 0 ? '' : aheadMob(game, ahead.look).name, col: '#ff6a5a', kind: 'foe', x, y: top, hp: 1, elite: ahead.look.elite });
        },
      });
    });
  }
  if (carSeen && liftFeet > -Infinity) {
    const landingSeen = L.ride ? L.cover <= 0 : carAt === 'landing';
    list.push({ feet: liftFeet + 0.5, draw: () => {
      if (landingSeen) drawLanding(g, car, L.down, true);
      drawCar(g, car, carRow, true);
    } });
  }
  v.totems.step(game.time, w.x);
  for (const p of v.totems.list) {
    const at = v.totems.place(p, w.x, game.time);
    list.push({ feet: p.feet, draw: () => drawPlanted(g, p, at.x, at.alpha, now, game.time, v.choreo.totemPulse(p.id)) });
  }
  // What the spells' effects lay on the ground goes behind the bodies, the rest over them (render/fx-director.ts).
  v.fx.draw(g, 'back');
  list.sort((a, b) => a.feet - b.feet).forEach((d) => d.draw());
  rail?.();
  // The water over what is under its surface (the swimmers, a ship's hull under its waterline), one cell in two: seen through it.
  // The water over the swimmers (a ship's hull is cut at its waterline: nothing of it is under the surface), then its life at its seams.
  if (!sea) drawWater(g, mix.zone, liquid, shores, now, road, SURFACE, true, heroAt, w.held.x);
  overFx.draw(g, lapSpots, v.fx.time, 'front');
  drawLootSparkles(g, game, w, now);
  v.fx.draw(g, 'front');
  drawEvent(g, game, w, now, named ? plates : [], v.fx);
  if (hearth > 0.88) dither(g, (hearth - 0.88) / 0.12, NIGHT);
  else if (trip?.leg === 'walk' && trip.p > 0.88) dither(g, (trip.p - 0.88) / 0.12, NIGHT);
  else if (trip?.leg === 'back') dither(g, 1 - trip.p / 0.35, NIGHT);
}

/* ---------- the bodies and their loot ---------- */

/** A druid's form or a pet lying: its dead row played from its fall (the choreography's), else on its last frame. */
export const formDeadFrame = (form: FoeSpec, act: Act | undefined): number => (act?.since !== undefined ? foeDeadFrame(form, act.since) : MONSTER_FRAMES - 1);

type Corpse = Extract<BehindWhat, { kind: 'corpse' }>;

/* ---------- the enemy players ---------- */

/** How far in front of an enemy player the melee stop (px): the party's own reach (render/combat.ts' default). */
const PVP_REACH = 15;

/** What the enemy players' drawing reads of a fight: the zone's own, or a battleground's scene (render/bg-scene.ts). */
export type PvpFight = Pick<ZoneFight, 'pvp' | 'foeIds' | 'combat'>;

const pvpSpecCache = new WeakMap<PvpFight, ActorSpec[]>();

/** The enemy players of a PvP fight as drawn characters (their class's kit, their race's sheet), built once a fight. */
export function pvpSpecs(game: Game, f: PvpFight): ActorSpec[] {
  let list = pvpSpecCache.get(f);
  if (!list) pvpSpecCache.set(f, (list = (f.pvp ?? []).map((e) => mateSpec(game.content, e))));
  return list;
}

/** Whether enemy player `i` of a fight came on hidden (Stealth, Prowl); a pet never does. */
export function enemyLurks(F: PvpFight, i: number): boolean {
  return !!F.pvp && i < F.pvp.length && startsHidden(F.combat.units.get(F.foeIds[i])?.posture);
}

/** Whether enemy player `i` is still unseen: hidden, alive and not yet in the choreography's `foeSeen` (no opener yet). */
export function enemyUnseen(F: PvpFight, i: number, seen: ReadonlySet<number> | undefined): boolean {
  return enemyLurks(F, i) && F.combat.units.get(F.foeIds[i])?.alive !== false && !seen?.has(i);
}

/** The enemy player the target frame shows: the one in front when seen, else the first one alive and seen, else null (none, or all unseen). */
export function shownEnemy(F: PvpFight, front: number | undefined, seen: ReadonlySet<number> | undefined): number | null {
  const n = F.pvp?.length ?? 0;
  if (front !== undefined && front < n && !enemyUnseen(F, front, seen)) return front;
  for (let j = 0; j < n; j++) if (F.combat.units.get(F.foeIds[j])?.alive !== false && !enemyUnseen(F, j, seen)) return j;
  return null;
}

/** How tall enemy player `i` stands (px over their feet), for the effects on their body: their beast's, or their own. */
const pvpHeight = (game: Game, f: ZoneFight, i: number): number | undefined => {
  const e = f.pvp?.[i];
  const pet = e ? null : f.pvpPets?.[i - f.pvp!.length];
  const form = pet ? { display: pet.display } : e ? enemyFormOf(game, e) : null;
  if (form) return foeHeight(form);
  const s = pvpSpecs(game, f)[i];
  return s ? -headTop(s, 0) : undefined;
};

/** What `pvpFoes` draws: a fight's enemy players, or the forecast's standing on the road ahead (`fight` null: no frame, nobody hidden yet). */
interface PvpSource { enemies: readonly PvpEnemy[]; pets: ReadonlyArray<{ name: string; display: number; owner: number }>; specs: ActorSpec[]; fight: PvpFight | null; /** The forecast's enemies who start hidden (no fight to ask): not drawn before the pull. */ lurks?: ReadonlySet<number> }

const forecasts = new WeakMap<readonly PvpEnemy[], PvpSource>();

/** Whether an enemy player starts hidden, by the sim's own rule (combat-party.ts enemyUnits: their role's automatic posture at their level). */
function forecastLurks(game: Game, e: PvpEnemy): boolean {
  const talents = npcTalents(game.content, e.cls, e.role, e.name, e.level);
  const line = resolvePosture(game.content, e.cls, e.role, null, e.level, true, talents);
  return !!line && startsHidden(highestKnown(game.content, e.cls, line, null, e.level, talents));
}

/** The enemy players the road ahead holds, as the sim's fight will order them (healer first), their pets beside them (built once a forecast). */
export function forecastSource(game: Game, look: Extract<PackLook, { kind: 'pvp' }>): PvpSource {
  let src = forecasts.get(look.enemies);
  if (!src) {
    const enemies = pvpOrder(look.enemies);
    forecasts.set(look.enemies, (src = { enemies, pets: enemyPets(game, enemies), specs: enemies.map((e) => mateSpec(game.content, e)), fight: null, lurks: new Set(enemies.flatMap((e, i) => (forecastLurks(game, e) ? [i] : []))) }));
  }
  return src;
}

/**
 * (Exported for its test.) The enemy players of a PvP fight, as the monsters are: they come on, strike, flinch and fall (their bodies are left on the road), a
 * druid in their beast, as a partner is; they come on riding what their level gives them (hidden, on foot), and their pets beside them.
 */
export function pvpFoes(g: Ctx2D, game: Game, now: number, S: PvpSource, w: WalkView, mobX: number, frame: FightFrame | null, charging: boolean, emerge: number, list: Array<{ feet: number; draw: () => void }>, plates: Plate[] | null): void {
  const { specs, fight: F } = S;
  const L = game.player.level;
  const otherSide = heroSide(game) === 'horde' ? 'alliance' : 'horde';
  foeSpots(mobX, { elite: false, mobs: S.enemies.length + S.pets.length }).forEach(([spotX, feet], i) => {
    const spec = specs[i];
    const e = S.enemies[i];
    const fa = frame?.foes[i];
    const x = fa?.x ?? spotX;
    const dx = fa && fa.alive ? fa.dx : 0;
    const tint: Tint = fa?.hit && fa.alive ? 'white' : 'none';
    if (!e) {
      const pet = S.pets[i - S.enemies.length];
      if (pet) pvpPet(g, pet, { display: pet.display }, fa, charging, w, now, i, x + dx, feet, tint, emerge, list, plates);
      return;
    }
    if (!spec) return;
    // Hidden until their opener, as the client shows an enemy: not drawn at all (no body, shadow or plate) until `foeSeen`
    // holds them; the party's own stealthers are see-through instead.
    const unseen = fa?.alive !== false && (F ? enemyUnseen(F, i, frame?.foeSeen) : !!S.lurks?.has(i));
    if (unseen) return;
    // Coming on, out of the fight: on what they ride, unless they hide.
    const road = fa || !spec.sheet ? null : roadShapeOf(game, e);
    // Turned into a sheep (a Polymorph), the player is drawn as the creature the spell names, on its walk row: the sheep's sheet, size and shadow (render/monsters.ts foeDress).
    const sheep: FoeSpec | null = fa && fa.morph !== null ? { display: fa.morph } : null;
    const form = sheep ?? road?.beast ?? (road?.steed ? null : enemyFormOf(game, e));
    const [pose, fr] = form ? foePose(form, fa, now, i, charging ? foeFrame(w, monsterClip(form.display, 'walk'), i) : undefined) : pvpPose(spec, fa, charging, w.foe, i, now);
    const steedPose = charging ? 'move' as const : 'idle' as const;
    const steedFrame = road?.steed ? (charging ? foeFrame(w, riderClip(spec.sheet!.key, road.steed, 'move'), i) : frameByTime(now, riderClip(spec.sheet!.key, road.steed, 'idle').ms, i)) : 0;
    const marked = !!e.ganker || isSkull(L, e.level);
    list.push({
      feet,
      draw: () => {
        // Its sheet still loading, the beast or the rider is skipped, as a monster is.
        if (form && !foeBox(form)) return;
        const ride = road?.steed ? riderSheetSprite(spec.sheet!.key, road.steed, steedPose, steedFrame, { tint, left: true }) : null;
        if (road?.steed && !ride) return;
        g.globalAlpha = fa && !fa.alive ? corpseAlpha(fa.since) : emerge;
        shadow(g, x + dx, feet, form ? foeShadow(form) : ride ? Math.min(40, Math.max(16, Math.round(ride.c.width * 0.7))) : undefined);
        if (ride) g.drawImage(ride.c, Math.round(x + dx - ride.ax), Math.round(feet - ride.ay));
        else if (form) drawFoe(g, form, pose as MonsterPose, fr, x + dx, feet, { tint, right: fa?.right });
        else drawActor(g, spec, pose as Pose, fr, x + dx, feet, { tint, left: !fa?.right });
        g.globalAlpha = 1;
        if (pose === 'lying' || pose === 'dead') return;
        const top = ride ? feet - ride.ay - 2 : form ? formTop(form, feet) : headTop(spec, feet);
        if (plates && emerge > 0.6) plates.push({ key: `foe:${i}`, name: e.name, col: '#ff6a5a', kind: 'foe', x: x + dx, y: top, hp: fa ? fa.hp : 1, guild: enemyGuild(game, e), title: rankTitle(otherSide, personRank(e.name, e.level)) || undefined, skull: marked });
      },
    });
  });
}

/** An enemy player's pet in a fight, as a monster is: it comes on, strikes, flinches and falls. */
function pvpPet(g: Ctx2D, pet: { name: string }, form: FoeSpec, fa: FoeAct | undefined, charging: boolean, w: WalkView, now: number, i: number, x: number, feet: number, tint: Tint, emerge: number, list: Array<{ feet: number; draw: () => void }>, plates: Plate[] | null): void {
  const [pose, fr] = foePose(form, fa, now, i, charging ? foeFrame(w, monsterClip(form.display, 'walk'), i) : undefined);
  list.push({
    feet,
    draw: () => {
      if (!foeBox(form)) return;
      g.globalAlpha = fa && !fa.alive ? corpseAlpha(fa.since) : emerge;
      shadow(g, x, feet, foeShadow(form));
      const top = drawFoe(g, form, pose, fr, x, feet, { tint, right: fa?.right })!;
      g.globalAlpha = 1;
      if (pose !== 'dead' && plates) plates.push({ key: `foe:${i}`, name: pet.name, col: '#ff6a5a', kind: 'foe', x, y: top, hp: fa ? fa.hp : 1 });
    },
  });
}

/** An enemy player's body on the road: lying where they fell, fading; one who fled rides off to the right, fading (`leaving`, after a wipe: stands a moment, then goes, unfaded). */
export function drawBody(g: Ctx2D, it: Extract<BehindWhat, { kind: 'body' }>, x: number, feet: number, time: number): void {
  const since = time - it.fell;
  if (it.fled) {
    const gone = it.leaving ? leaverPx(since) : since * FLED_SPEED;
    const px = x + gone;
    // (One leaving after a wipe stands until it sets off.)
    const moving = gone > 0;
    g.globalAlpha = it.leaving ? 1 : Math.max(0, 1 - since / FLED_MS);
    const key = it.steed && it.spec.sheet ? it.spec.sheet.key : null;
    if (key) {
      // (Its sheet still loading, the rider is not drawn this frame.)
      const ride = riderSheetSprite(key, it.steed!, moving ? 'move' : 'idle', moving ? frameByDistance(gone, riderClip(key, it.steed!, 'move').px, 0) : 0, {});
      if (ride) {
        shadow(g, px, feet, Math.min(40, Math.max(16, Math.round(ride.c.width * 0.7))));
        g.drawImage(ride.c, Math.round(px - ride.ax), Math.round(feet - ride.ay));
      }
    } else if (it.form && foeBox(it.form)) {
      shadow(g, px, feet, foeShadow(it.form));
      drawFoe(g, it.form, moving ? 'walk' : 'idle', moving ? frameByDistance(gone, monsterClip(it.form.display, 'walk').px || STRIDE_PX, 0, MONSTER_FRAMES) : 0, px, feet, { right: true });
    } else if (!it.form) {
      shadow(g, px, feet);
      drawActor(g, it.spec, moving ? 'walk' : 'ready', moving ? frameByDistance(gone, strideOf(it.spec.sheet), 0, POSE_FRAMES.walk) : 0, px, feet, { left: false });
    }
  } else {
    g.globalAlpha = corpseAlpha(since);
    shadow(g, x, feet);
    drawActor(g, it.spec, 'lying', lyingFrame(it.spec, since), x, feet, { left: true });
  }
  g.globalAlpha = 1;
}

/** A body left on the road at (x, feet), at game time `time`: its fall playing on, then held, then fading out. */
function drawCorpse(g: Ctx2D, it: Corpse, x: number, feet: number, time: number): void {
  if (!foeBox(it.spec)) return;
  const since = time - it.fell;
  g.globalAlpha = corpseAlpha(since);
  shadow(g, x, feet, foeShadow(it.spec));
  drawFoe(g, it.spec, 'dead', foeDeadFrame(it.spec, since), x, feet);
  g.globalAlpha = 1;
}

/** The loot window open on the road (sim/loot-window.ts) over what the group left: the last fight's bodies, or the chest. */
function lootOpen(game: Game): 'kill' | 'chest' | 'node' | null {
  const pile = game.loot;
  // A skinned corpse's pile lies at the bodies still, as a kill's; a node's lies at the node.
  if (!pile || pile.src === 'run' || game.zone.phase !== 'loot') return null;
  return pile.src === 'skin' ? 'kill' : pile.src;
}

/** The bodies being looted stay while their window is open: their fade waits for it to close. */
function holdLooted(game: Game, w: WalkView): void {
  if (lootOpen(game) !== 'kill') return;
  for (const b of w.behind) if (b.what.kind === 'corpse' && b.what.of === w.left) b.what.fell = Math.max(b.what.fell, game.time - CORPSE_MS);
}

/** A cosmetic hash of three integers, 0..1 (where a sparkle springs up): no stream of the sim's, no state. */
function hash01(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c + 0x27d4eb2f, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** How many sparkles twinkle on a body at once, and how long each lives (ms). */
const SPARKLES = 5;
const SPARKLE_MS = 900;

/** A sparkle's pixels: its bright core, its gold arms, their dimmer tips. */
const GLINT = ['#fffbe0', '#ffd34a', '#d89a20'] as const;

/**
 * The client's loot sparkle over a body (or a chest): gold glints springing up here and there on it in turn, each
 * swelling from a dot to a four-pointed star (a long one now and then), rising a pixel or two and dying out, in whole
 * pixels. `box`: the body on screen; `seed`: one body's sparkles apart from another's.
 */
function sparkle(g: Ctx2D, box: { x: number; y: number; w: number; h: number }, now: number, seed: number): void {
  for (let k = 0; k < SPARKLES; k++) {
    const t = now / SPARKLE_MS + k / SPARKLES + hash01(seed, k, 0);
    const cycle = Math.floor(t);
    const q = t - cycle;
    const life = Math.sin(Math.PI * q);
    if (life < 0.15) continue;
    const arm = life > 0.7 ? (hash01(seed, k, cycle * 3 + 1) < 0.35 ? 3 : 2) : life > 0.4 ? 1 : 0;
    const x = Math.round(box.x + hash01(seed, k, cycle * 3 + 2) * box.w);
    const y = Math.round(box.y + hash01(seed, k, cycle * 3 + 3) * box.h - q * 3);
    g.globalAlpha = Math.min(1, life * 1.5);
    for (let r = arm; r >= 1; r--) {
      g.fillStyle = GLINT[r === arm && arm > 1 ? 2 : 1];
      g.fillRect(x - r, y, 1, 1);
      g.fillRect(x + r, y, 1, 1);
      g.fillRect(x, y - r, 1, 1);
      g.fillRect(x, y + r, 1, 1);
    }
    g.fillStyle = GLINT[0];
    g.fillRect(x, y, 1, 1);
  }
  g.globalAlpha = 1;
}

/** The gold glints over a node standing at `x` (its pile's, and its vanishing). */
function nodeSparkle(g: Ctx2D, display: number, x: number, now: number): void {
  const sp = nodeSheetSprite(display, 0, { left: true });
  sparkle(g, { x: x - sp.ax, y: CHEST_FEET - sp.ay, w: sp.c.width, h: sp.c.height }, now, 77);
}

/**
 * While a loot window is open on the road, the bodies of the fight being looted sparkle, as the client's lootable
 * corpses do (the open chest too, for its pile).
 */
function drawLootSparkles(g: Ctx2D, game: Game, w: WalkView, now: number): void {
  clearLootSpots();
  const src = lootOpen(game);
  if (!src) return;
  const spot = (box: LootSpot, seed: number): void => lootSparkle(g, box, now, seed);
  if (src === 'node') {
    const node = gatheredNode(w, game);
    if (node) {
      const sp = nodeSheetSprite(node.display, 0, { left: true });
      const x = nodeX(w, node.gx);
      spot({ x: x - sp.ax, y: CHEST_FEET - sp.ay, w: sp.c.width, h: sp.c.height }, 77);
    }
    return;
  }
  w.behind.forEach((b, i) => {
    const it = b.what;
    const x = behindX(w, b);
    if (src === 'kill' && it.kind === 'corpse' && it.of === w.left) {
      const sp = foeSprite(it.spec, 'dead', foeDeadFrame(it.spec, game.time - it.fell));
      if (sp) spot({ x: x - sp.ax, y: b.feet - sp.ay, w: sp.c.width, h: sp.c.height }, i + 1);
    } else if (src === 'chest' && it.kind === 'chest') {
      const top = chestTop(game, b.feet);
      spot({ x, y: top, w: 12, h: b.feet - top }, 99);
    }
  });
}

/** A box of the scene, in its pixels. */
type LootSpot = { x: number; y: number; w: number; h: number };

/** What sparkles this frame, on the road or in a dungeon's fight: where the pointer wears the loot purse and a right click opens the window (ui/loot-window.ts). */
let lootSpots: LootSpot[] = [];
export const lootSpotsNow = (): readonly LootSpot[] => lootSpots;

/** A scene's new frame: what sparkles is found again. */
export function clearLootSpots(): void {
  lootSpots = [];
}

/** The loot sparkle over a box of the scene, which counts as a loot spot (the arena's fallen monsters too: render/arena.ts). */
export function lootSparkle(g: Ctx2D, box: LootSpot, now: number, seed: number): void {
  lootSpots.push(box);
  sparkle(g, box, now, seed);
}

/** Is this pixel of the scene on something that sparkles (a couple of pixels round it count: a rat's body is small)? */
export const lootSpotAt = (x: number, y: number): boolean => lootSpots.some((b) => x >= b.x - 2 && x < b.x + b.w + 2 && y >= b.y - 2 && y < b.y + b.h + 2);

/* ---------- the hero's mount ---------- */

/** The display of the mount the hero rides on the road: their race's, of the tier they own (null: none). */
function mountOf(game: Game): number | null {
  const t = game.player.mount;
  const race = raceById(game.content, game.player.race);
  if (!t) return null;
  if (!race) throw new Error(`The race ${game.player.race} is not one of the base's`);
  return race.mountDisplays[t - 1];
}

/** When each native map was first drawn by the flight (its fade-in starts there); reset when the flight ends. */
let mapSeen: { pic: HTMLImageElement; at: number } | null = null;

/** The smoothed layer behind the scene canvas: `#sc` is pixelated by the stylesheet, so the native map sits under it. */
let flightLayer: HTMLCanvasElement | null = null;

/** Hides the flight's map layer (every frame that is not the flight over the map: another leg, a fight, a dungeon). */
export function hideFlightMap(): void {
  mapSeen = null;
  if (flightLayer && !flightLayer.hidden) flightLayer.hidden = true;
}

/** The layer, made on first use before the scene canvas (`#sc`), same box as it (`.world`), smoothed (`.wnat`). */
function flightMapLayer(g: Ctx2D): HTMLCanvasElement | null {
  if (flightLayer?.isConnected) return flightLayer;
  const sc = g.canvas as HTMLCanvasElement;
  if (!sc.parentElement) return null;
  const cv = document.createElement('canvas');
  cv.className = 'world wnat flightmap';
  cv.hidden = true;
  sc.parentElement.insertBefore(cv, sc);
  flightLayer = cv;
  return cv;
}

/** The trip to a class trainer's town (issue #502) goes to another zone: a map to cross, not a road to walk. */
function trainFar(game: Game): boolean {
  const t = nightTown(game);
  return !!t && t.zone !== game.player.zone;
}

/**
 * The flight to another zone (`p` 0..1 of it): the destination's native map picture fades in behind the scene (a smoothed
 * canvas under `#sc`, cropped to cover it), and a dotted trail grows from the edge the hero comes from (where the zones
 * sit on the world map) to its middle, the side's flyer at its head, beating its wings over its shadow (1:1, turned the
 * heading's way). The hero rides it (their rider sheet), and each mate rides one of their own in a V behind
 * (`flightSlots`), each on its own bob and beat, the hero drawn last on top. A hero with no sheet leaves the empty
 * flyer; a mate with none, or whose sheet is loading, is skipped.
 */
function drawTravel(g: Ctx2D, game: Game, to: ZoneDef, p: number, now: number, people: readonly Mate[]): void {
  g.clearRect(0, 0, W, H);
  // The black ground stays until the picture has loaded, then the map fades in over 600 ms from its arrival.
  const layer = flightMapLayer(g);
  const pic = zoneMapNative(to.map!);
  if (layer) {
    const lw = W * 3;
    const lh = H * 3;
    if (layer.width !== lw || layer.height !== lh) {
      layer.width = lw;
      layer.height = lh;
    }
    const c = layer.getContext('2d')!;
    c.fillStyle = '#0b0d14';
    c.fillRect(0, 0, lw, lh);
    if (pic) {
      if (mapSeen?.pic !== pic) mapSeen = { pic, at: now };
      const at = mapSeen.at;
      const k = Math.max(lw / pic.naturalWidth, lh / pic.naturalHeight);
      const bw = pic.naturalWidth * k;
      const bh = pic.naturalHeight * k;
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      c.globalAlpha = Math.max(0, Math.min(1, (now - at) / 600));
      c.drawImage(pic, (lw - bw) / 2, (lh - bh) / 2, bw, bh);
      c.globalAlpha = 1;
    }
    layer.hidden = false;
  }
  // Darker edges, so the trail and the arrow stand out.
  for (let i = 0; i < 6; i++) {
    g.fillStyle = `rgba(5,7,11,${0.42 - i * 0.07})`;
    g.fillRect(0, i * 2, W, 2);
    g.fillRect(0, H - 2 - i * 2, W, 2);
    g.fillRect(i * 2, 0, 2, H);
    g.fillRect(W - 2 - i * 2, 0, 2, H);
  }
  // Heading: from the zone the hero leaves to the one ahead, on the world map; else from the west.
  let dx = 1;
  let dy = 0;
  const centers = game.content.worldMap ? zoneCenters(game.content.worldMap) : null;
  const a = centers?.get(game.player.zone);
  const b = centers?.get(to.id);
  if (a && b && Math.hypot(b[0] - a[0], b[1] - a[1]) > 0) {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    dx = (b[0] - a[0]) / d;
    dy = (b[1] - a[1]) / d;
  }
  const cx = W / 2;
  const cy = H / 2;
  const reach = Math.min(dx ? cx / Math.abs(dx) : Infinity, dy ? cy / Math.abs(dy) : Infinity) - 6;
  const sx = cx - dx * reach;
  const sy = cy - dy * reach;
  for (let k = 0; k <= p * reach; k += 5) {
    const x = Math.round(sx + dx * k);
    const y = Math.round(sy + dy * k);
    g.fillStyle = '#1a1208';
    g.fillRect(x - 1, y - 1, 3, 3);
    g.fillStyle = '#ffd36b';
    g.fillRect(x, y, 1, 1);
  }
  const hx = Math.round(sx + dx * p * reach);
  const hy = Math.round(sy + dy * p * reach);
  // The flyers over the trail's head, bobbing a little, facing east or west as the heading goes; the hero first, drawn last.
  const flyer = flyerOf(game).display;
  const party = [...people].sort((a, b) => Number(!!b.me) - Number(!!a.me));
  // Each member's frame first: the V is spaced by the flyers' own size.
  const frames = party.map((m, i) => {
    const spec = specOf(game, m);
    if (!spec.sheet) return i === 0 ? { empty: true as const, sp: null } : null;
    const sp = riderSheetSprite(spec.sheet.key, flyer, 'move', frameByTime(now, riderClip(spec.sheet.key, flyer, 'move').ms, i), { left: dx < 0 });
    return sp ? { empty: false as const, sp } : null;
  });
  const sw = Math.max(48, ...frames.map((f) => f?.sp?.c.width ?? (f?.empty ? steedWidth(flyer) : 0)));
  const up = Math.max(24, ...frames.map((f) => f?.sp?.ay ?? (f?.empty ? steedSheetSprite(flyer, 'move', 0).ay : 0)));
  const names = party.map((m) => m.name);
  const k = flightScale(names, dx, dy, W, H, sw, up);
  const slots = flightSlots(names, hx, hy, dx, dy, W, H, Math.round(sw * k), Math.round(up * k), k);
  const shadows: Array<() => void> = [];
  const riders: Array<{ feet: number; lead: boolean; draw: () => void }> = [];
  frames.forEach((f, i) => {
    if (!f) return;
    const slot = slots[i];
    const feet = slot.y + Math.round(8 * k) + Math.round(Math.sin(now / 260 + i * 1.3) * 1.5 * k);
    const sp = f.sp;
    if (!sp) {
      shadows.push(() => flyerShadow(g, slot.x, slot.y + Math.round(9 * k), 1, steedWidth(flyer) * k));
      riders.push({
        feet,
        lead: true,
        draw: () => {
          g.save();
          g.imageSmoothingEnabled = false;
          g.translate(slot.x, feet);
          g.scale(k, k);
          drawSteed(g, flyer, 'move', frameByTime(now, steedClip(flyer, 'move').ms), 0, 0, { left: dx < 0 });
          g.restore();
        },
      });
      return;
    }
    shadows.push(() => flyerShadow(g, slot.x, slot.y + Math.round(9 * k), 1, sp.c.width * k));
    riders.push({
      feet,
      lead: i === 0,
      draw: () => {
        if (k === 1) return g.drawImage(sp.c, Math.round(slot.x - sp.ax), feet - sp.ay);
        g.imageSmoothingEnabled = false;
        g.drawImage(sp.c, Math.round(slot.x - sp.ax * k), Math.round(feet - sp.ay * k), Math.round(sp.c.width * k), Math.round(sp.c.height * k));
      },
    });
  });
  for (const s of shadows) s();
  riders.sort((a, b) => Number(a.lead) - Number(b.lead) || a.feet - b.feet);
  for (const r of riders) r.draw();
}
