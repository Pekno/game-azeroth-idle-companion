import { tr } from '../i18n/index.ts';
import type { School } from '../assets/types.ts';
import type { SpellDef } from '../content/types.ts';
import type { FightSpell } from '../sim/bar.ts';
import type { CombatRecord } from '../sim/combat/types.ts';
import type { Mate } from '../sim/types.ts';
import type { ActorSpec, Tint } from './actor.ts';
import { POSE_FRAMES, type Pose } from './body.ts';
import { atRange, shooter } from '../sim/combat/range.ts';
import { castProgress } from '../sim/combat/spells.ts';
import type { Fight, Unit } from '../sim/combat/types.ts';
import { CONFIG } from '../sim/config.ts';
import { ARENA_FLOOR, CENTER_X, FOE_MAX_X, W as VIEW_W } from './stage.ts';
import { arcaneBurst, blastWave, frostState, rootState, HAMMER_FLIGHT_MS, heldBuff, heldShell, holds, iceStorm, holdsAura, spellFx, stuns, totemFx, type SpellFx } from './spell-fx.ts';
import { pulseOf } from './totem-field.ts';

/*
 * The fight choreography of the zone: a player of the engine's records (sim/combat). The engine fights ahead of the screen;
 * each record says what happened and when (its `t` is the fight's clock), and the choreography plays it LAG_MS later, so
 * the wind-up shows first: a swing or a cast is drawn from the record's time to its impact, the bolt flies over the same
 * stretch, and the number pops when it lands. Nothing is invented: a blow's size, its crit, a miss, a heal and its beam, a
 * kill, a fall are the records'. The bars follow the engine's life exactly, a blow at a time: a unit's bar shows its real
 * life plus what the records not yet played still owe it (`shownHp`), so it steps when a blow lands, never between, and is
 * never more than a lag from the truth. Nothing here touches the sim's RNG or clock.
 */

/** How long after a record's time its blow lands on screen (game ms): the wind-up before it, the bolt's flight. */
export const LAG_MS = 250;

/**
 * The screen's yards for a missile's flight (px per yd): the gap between a caster's place and the front monster (52 px) stands
 * for 15 yd, half a caster's range (the owner, 2026-11-24: the screen squeezes the distances). A missile with a speed (the
 * client's, `SpellDef.speed`: Frostbolt 28 yd/s, Fireball 24) flies the distance at that speed, as in Classic: its blow, its
 * number, the bar's step and a kill it makes land with it. The sim is untouched: it dealt the blow at the record's time.
 */
export const FLIGHT_PX_PER_YD = 52 / 15;
/** The shortest and longest flight a missile's distance gives (ms). */
const FLIGHT_MS: readonly [number, number] = [120, 4000];
/** How long a missile of `speed` yd/s flies `px` screen pixels (ms), as the screen counts yards (FLIGHT_PX_PER_YD). */
export const flightMsOf = (px: number, speed: number): number =>
  Math.round(Math.min(FLIGHT_MS[1], Math.max(FLIGHT_MS[0], (Math.abs(px) / FLIGHT_PX_PER_YD / speed) * 1000)));

/** Someone in the fight: who they are, where they stand (`spells` is the arena's: the zone's fights have the records). */
export interface Fighter {
  mate: Mate;
  spec: ActorSpec;
  home: number;
  feet: number;
  spells: ReadonlyArray<FightSpell | null>;
  /** Where a bolt leaves and a charge gathers, from the feet (dx forward, dy up): a caster beast's head. A character's hand if missing. */
  hand?: readonly [number, number];
  /**
   * A raid's other seats: how far behind the melee's front they stand at the monster (px), on their own row; missing, a
   * melee's place is their rank among the others missing it, a step of 14 apart.
   */
  crowd?: number;
}

/** A unit's life as the engine has it now. */
export interface UnitLife {
  hp: number;
  max: number;
}

export interface FightIn {
  /** The fight itself: a new object is a new fight. */
  id: object;
  /** An enemy player who came on hidden (Stealth, Prowl): unseen until `foeSeen` holds them; missing: nobody lurks. */
  lurks?: (foe: number) => boolean;
  /** The fight's clock (game ms). */
  t: number;
  /** 0 while fighting; 0..1 once the last monster is down (the melee walk back). */
  after: number;
  party: readonly Fighter[];
  /** Where each monster of the pack stands: x and feet. */
  foes: ReadonlyArray<readonly [number, number]>;
  /** The records since the last frame (the game's ring read from `seq`), oldest first, and the ring's `seq` after them. */
  records: readonly CombatRecord[];
  seq: number;
  /** Unit id → the Mate it stands for (the pets included); a monster's unit id → its place in `foes`. */
  units: ReadonlyMap<string, Mate>;
  foeUnits: ReadonlyMap<string, number>;
  /** A unit's life from the engine (null: not in the fight). */
  hp: (unitId: string) => UnitLife | null;
  /** The cast or channel a unit is running (null: none). A hit moves its end (pushback): the caster's pose follows. Missing: poses keep their record's times. */
  casting?: (unitId: string) => { spell: { id: number }; start: number; until: number; full: number; channel?: boolean } | null;
  /** The spell of a record (its id), and the slot of the hero's bar its line sits on (null: none). */
  spell: (id: number) => SpellDef | undefined;
  slotOf: (spellId: number) => number | null;
  /** A teammate who ran ahead to pull more (for the first part of the fight), and one gone away. */
  leeroy: { who: Mate; x: number; until: number } | null;
  afk: Mate | null;
  /** An elite or a boss: its fall lands hardest. */
  big: boolean;
  /** How far in front of the first monster the melee stop (its half-width): more for a big one. 15 if missing. */
  reach?: number;
  /** How tall monster `i` stands (px, its head over its feet): the effects on a body are sized to it (28 if missing). */
  height?: (foe: number) => number | undefined;
  /**
   * The unit an engine unit is after now (its `target`), or null: a monster's victim (the pack walks to one who doesn't fight
   * in melee, and each monster faces its own), a member's monster (they face it).
   */
  victim?: (unitId: string) => string | null;
  /** How long a monster takes to walk in from the edge, and to a new victim where `walkMs` is missing (the sim's `CONFIG.combat.closeMs`, fight ms). 2000 if missing. */
  closeMs?: number;
  /** How long monster `unitId` takes to reach the victim it is after (the sim's `approachMs`, fight ms). Missing: `closeMs`. */
  walkMs?: (unitId: string) => number | undefined;
  /**
   * What a transform makes of its victim: the display of the creature a spell's `morph` names (Polymorph's sheep), and how tall it stands
   * (the effects on its body are sized to it). Missing: nothing is drawn transformed.
   */
  morph?: { display: (spell: SpellDef) => number; height: (display: number) => number | undefined };
  /**
   * How a monster (or an enemy player) fights now: standing back at range ('ranged': it holds its spot and a few px behind it),
   * running away ('flee'), or in melee ('melee': it walks to a victim who does not fight in melee). The sim's `foeMode`
   * (sim/combat/range.ts) for a monster. Missing or null: melee.
   */
  mode?: (unitId: string) => 'ranged' | 'melee' | 'flee' | null;
  /**
   * A monster not fighting yet (the pull from range: the sim's `Unit.idle` on a foe): it stands at its spot, and the party's melee (the
   * pet) hold at home, until the pull and the blows then on their way to it have landed. Missing: none.
   */
  idles?: (unitId: string) => boolean;
  /**
   * How far a party unit's retreat is, 0..1 (1: it has left the fight), or -1: it does not run (`retreatProgress`). A runner is
   * drawn on its run row, facing left, going out past the left edge over the run. Missing: nobody retreats.
   */
  retreating?: (unitId: string) => number;
  /**
   * Whether a monster after a runner keeps up with it (the sim's `meleeReach`): slowed, rooted or having lost it, it walks back
   * to its spot instead. Missing: it follows.
   */
  chases?: (foeUnit: string, runnerUnit: string) => boolean;
  /** Where each shaman's totem is planted (render/slots.ts fightTotems), by unit id: a record by a totem is drawn from there. */
  totems?: ReadonlyMap<string, readonly [number, number]>;
  /** The melee hold where they stood once it is over: the scene walks them back itself (the zone's party moves). */
  stay?: boolean;
}

export interface Act {
  pose: Pose;
  frame: number;
  x: number;
  tint: Tint;
  /** Px of ground covered by the run of a melee to the monsters (and back at the fight's end), when `pose` is its walk: the baked walk row follows it (`frame` is the painted clock). */
  trod?: number;
  /** The school of the spell or blow under way. */
  school?: School;
  /** What the spell or blow under way looks like (render/spell-fx.ts): the charge's and the slash's drawing. */
  fx?: SpellFx;
  /** Lying: ms since they fell (the fall plays out: render/actor.ts lyingFrame). */
  since?: number;
  /** Facing left: the monster they fight stands to their left (a melee behind it), or the walk back goes left. */
  left?: boolean;
  /** The display they are drawn from while a monster's transform holds them (a Polymorph: the sheep, on its walk row by `trod`, wandering about their spot): the scene draws that creature instead. */
  morph?: number;
}

export interface FoeAct {
  x: number;
  feet: number;
  /** Lunge toward its victim. */
  dx: number;
  attacking: boolean;
  /** How far through the swing it is, 0..1 over the blow's window (its sheet's attack frames), -1 outside it. */
  swing: number;
  /** Just struck: the white flash. */
  hit: boolean;
  alive: boolean;
  /** Game ms since it fell, or -1 while it stands. */
  since: number;
  /** Its life left, 0..1: it drops with the party's blows. */
  hp: number;
  /** On its walk to its victim: the scene plays its walk row by `trod`, the ground covered since the walk began. */
  walking: boolean;
  trod: number;
  /** Facing right: walking away from the party (to a victim further right), or its victim stands to its right (it went past them). */
  right: boolean;
  /** How far through a timed cast (or a cast flick) it is, 0..1: it holds its cast row until the spell lands. -1 outside one. */
  casting: number;
  /** How far through a shot's flick it is, 0..1 (an instant Shoot or Throw: its shoot row). -1 outside one. */
  shooting: number;
  /** How far through its flee it is, 0..1 (it runs out, mills about and comes back: its walk row). -1 while it does not run. */
  fleeing: number;
  /**
   * The display it is drawn from while a transform holds it (Polymorph's sheep: the scene draws that creature's sheet at its size, its
   * walk row by `trod`, facing `right`), else null. A body that falls as a sheep keeps it, lying in the sheep's dead row.
   */
  morph: number | null;
  /** How far the sheep has wandered from its spot, px (already in `x`; ± SWAY_PX); 0 when it is not one. */
  sway: number;
}

/** Something flying from a hand to a body: a missile or a shot, drawn by its `fx` (render/fx-director.ts). */
export interface Bolt {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** 0 at the hand, 1 on the target. */
  p: number;
  fx: SpellFx;
  /** The same for as long as this missile flies, the frames over (the pixelfx director follows it by it; unique among the elements of a choreography). */
  id: number;
}

/**
 * A line between two bodies while something lasts: a heal's beam, a channel's stream (`flow` −1 runs from the target
 * to the caster: a drain), a lightning arc, a column from the sky (x0, y0 is then its top, over the target).
 */
export interface Link {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** 0..1 of its span (a beam grows with it, a stream flows the whole time). */
  p: number;
  fx: SpellFx;
  flow: 1 | -1;
  /** Stable for as long as it lasts, like `Bolt.id`. */
  id: number;
  /** How tall the body it ends on stands, when it is a monster (see `FightIn.height`). */
  th?: number;
  /** It leaves the caster's hand (the first of a chain's hops), not another body's chest. */
  hand?: boolean;
}

/**
 * A one-shot drawing with a life, placed on a body each frame: a spell leaving the hand (`release`), a blow landing
 * (`impact`), a debuff or a ward landing (`landing`), a buff's `glow`, an interrupt's `star`, a leech's motes flying
 * back to the caster (`return`: from x, y to x1, y1). `p` is 0..1 of its life.
 */
export interface Flash {
  kind: 'release' | 'impact' | 'landing' | 'glow' | 'star' | 'return' | 'swing';
  x: number;
  y: number;
  x1?: number;
  y1?: number;
  /** A `release` on the way to a body: that body's middle and feet (the spell leaves the hand for it; a strike or a debuff of the pixelfx drawings starts on it). */
  tx?: number;
  tfeet?: number;
  p: number;
  fx: SpellFx;
  /** Stable for as long as it lasts, like `Bolt.id`. */
  id: number;
  /** A `swing` or an `impact` of a weapon blow: it is a monster's, it goes leftward (the striker faces left), and a crit lands harder. */
  foe?: boolean;
  left?: boolean;
  crit?: boolean;
  /** How tall the body it is on (a `release`: bound for) stands, when it is a monster (see `FightIn.height`). */
  th?: number;
  /** The keys (`FightFrame.bodies`) of the body it is on, and of the one it is bound for: what an effect it starts follows. */
  body?: string;
  tbody?: string;
}

/** The key of a body in `FightFrame.bodies`: a monster by its place in the pack, a party unit by its id. */
export const bodyKey = (ref: { foe: number } | { unit: string }): string => ('foe' in ref ? `f${ref.foe}` : `u${ref.unit}`);

/** The width of Consecration's ground, centred on the caster (a holy `ground: 'glow'` area; a nova is 56). */
const CONSECRATION_W = 120;

/** An area on the ground: a rain over the pack, a nova around a caster. `x` its middle, `w` its width, `feet` its ground line. */
export interface Area {
  x: number;
  feet: number;
  w: number;
  p: number;
  fx: SpellFx;
  /** A channel's: it lasts as long as the channel does (a loop), else it is one burst. */
  held: boolean;
  /** Stable for as long as it lasts, like `Bolt.id`. */
  id: number;
  /** A cone's (`fx.cone`): the caster's hand it pours from, and the x it faces (the front foe's, or a monster's nearest member of the party). */
  hand?: readonly [number, number];
  toward?: number;
}

export interface Impact {
  /** `word`: a grey word instead of a number (a miss, a dodge, a parry, a resist, an absorb). */
  kind: 'hit' | 'heal' | 'taken' | 'word';
  /** As the numbers show it (the record's amount); 0 for a word. */
  amount: number;
  crit: boolean;
  /** The blow that brought a monster down. */
  kill: boolean;
  /** Where the number pops (canvas px). */
  x: number;
  y: number;
  school: School;
  /** What landed (the sparks' shape and tones). */
  fx: SpellFx;
  by: Mate | null;
  /** Who was struck or healed; null for a monster. */
  to: Mate | null;
  /** The action bar slot of the hero's spell, when the hero did it (the arena's choreography only). */
  slot: number | null;
  /** How hard it lands (fx/anim.ts BUDGET): 0 a blow, 1 a crit or a heavy blow taken, 2 a monster's death, 3 an elite's or a boss's. */
  power: number;
  /** The word of a `word` impact (« Esquive »). */
  word?: string;
  /** A tick of a damage or heal over time: a small number, no spark. */
  tick?: boolean;
}

/**
 * A lasting mark on a body: an aura the engine put there (a `gain` record) that has not faded yet, drawn from its gain to its fade
 * (a damage or heal over time, a curse, a stun, Hunter's Mark's sigil…). `x` the body's middle, `feet` its ground line.
 */
export interface Aura {
  x: number;
  feet: number;
  fx: SpellFx;
  /** Stable for as long as the aura lasts, like `Bolt.id`. */
  id: number;
  /** How tall the body is, when it is a monster whose height the scene knows. */
  th?: number;
  /** A member of the party who faces left (the hands that burn on them are mirrored). */
  left?: boolean;
}

export interface FightFrame {
  acts: Map<Mate, Act>;
  foes: FoeAct[];
  bolts: Bolt[];
  links: Link[];
  flashes: Flash[];
  areas: Area[];
  /** The marks that last on the bodies now (`Aura`): those of a debuff, a damage or heal over time, from their gain to their fade. */
  auras?: Aura[];
  /** Where each body stands this frame (middle x, feet), by `bodyKey`: a body gone from it has left the scene. */
  bodies?: Map<string, [number, number]>;
  /** What landed since the last frame. */
  impacts: Impact[];
  /** The hero's action bar slots whose spell was cast or struck since the last frame (the bar flashes them). */
  presses: number[];
  /** The fallen a battle rez is on its way to: the light rises from their bodies. */
  rezzing: Mate[];
  /** Who has landed their first blow and ended their run to the monster: someone hidden is seen from here on (the engine's stealth ended at the blow's record, LAG_MS and a run earlier). */
  seen?: ReadonlySet<Mate>;
  /** The enemy players (their place in `foes`) who have struck: someone hidden is seen from here on. */
  foeSeen?: ReadonlySet<number>;
  /** The members whose body shows a buff they hold (Fade's half-transparent body, Shadowform's violet one): the scenes draw them as it says. */
  veils?: ReadonlyMap<Mate, Veil>;
}

/**
 * How a member's body is drawn while a buff of theirs shows on it (`SpellFx.veil`): how opaque (`alpha`, the weaker of the veils they
 * hold) and whether it wears Shadowform's violet tint. Eased in and out over a few tenths of a second. A render-side state read from
 * the aura's `gain` and `fade` records; the sim knows nothing of it. Fade is not Stealth: a blow does not end it.
 */
export interface Veil {
  alpha: number;
  shadow: boolean;
}

/** How opaque a veiled body is drawn: Fade's half (the client's procedural type 14, 0.5) and Shadowform's two thirds (0.65). */
export const VEIL_ALPHA: Readonly<Record<NonNullable<SpellFx['veil']>, number>> = { fade: 0.5, shadow: 0.65 };
/** How opaque a priest's Spirit of Redemption is drawn: his own sheet, standing, at half (a render effect on the client's picture, not a picture of the client's own). */
export const SPIRIT_ALPHA = 0.5;
/** How long a veil takes to settle in, and to lift (game ms). */
export const VEIL_IN_MS = 500;
export const VEIL_OUT_MS = 300;

/** A veil of a member's buff: from its `gain`'s landing to its `fade`'s (`until` Infinity while the aura lasts). */
export interface VeilRec {
  kind: NonNullable<SpellFx['veil']>;
  mate: Mate;
  from: number;
  until: number;
}

/** The veils of the members at time `t`: how far each kind has come in (0..1) and how far it has lifted, the weaker alpha and the tint once it is more than half in. */
export function veilsAt(recs: Iterable<VeilRec>, t: number): Map<Mate, Veil> {
  const out = new Map<Mate, Veil>();
  for (const r of recs) {
    if (t < r.from) continue;
    const inK = Math.min(1, (t - r.from) / VEIL_IN_MS);
    const outK = t >= r.until ? Math.min(1, (t - r.until) / VEIL_OUT_MS) : 0;
    const k = inK * (1 - outK);
    if (k <= 0) continue;
    const alpha = 1 - (1 - VEIL_ALPHA[r.kind]) * k;
    const had = out.get(r.mate);
    out.set(r.mate, { alpha: Math.min(had?.alpha ?? 1, alpha), shadow: !!had?.shadow || (r.kind === 'shadow' && k >= 0.5) });
  }
  return out;
}

/**
 * How an enemy player fights now, by the party's own rule (sim atRange): a caster, a healer or a shooter holds its spot and a few
 * px behind it ('ranged'); the others walk in. A hunter is in melee once a melee member of the party is after him.
 */
export function pvpMode(fight: Fight, u: Unit): 'ranged' | 'melee' {
  if (shooter(u)) return [...fight.units.values()].some((p) => p.alive && p.side !== u.side && p.target === u.id && !atRange(fight, p)) ? 'melee' : 'ranged';
  return atRange(fight, u) ? 'ranged' : 'melee';
}

/* ---------- the words ---------- */

/** What a record that hit nothing says on screen. */
const WORD: Partial<Record<CombatRecord['kind'], string>> = { miss: tr('Raté'), dodge: tr('Esquive'), parry: tr('Parade'), block: tr('Bloqué'), resist: tr('Résiste'), absorb: tr('Absorbé'), avoid: tr('Évité') };

/** The kinds that put damage on their target (a block lets some through). */
const BLOWS = new Set<CombatRecord['kind']>(['hit', 'crit', 'glance', 'crush', 'block']);

/** The kinds the choreography has nothing to draw for (the log says them). */
const SILENT = new Set<CombatRecord['kind']>(['fade', 'ward', 'energize']);

/* ---------- timing ---------- */

/** The time it takes melee fighters to reach the monsters. */
const APPROACH = 350;
/** The time a charge takes to reach them (the owner, 2026-11-25: the body itself rushes faster than a walk): the warrior's Charge and the druid's Feral Charge. */
const CHARGE_APPROACH = 140;
/** How long a hunter lies feigning death at most (the owner, 2026-11-25: the body plays its death animation; the sim gives no pose, so the picture ends with their next action). */
const FEIGN_MS = 3000;
/** A struck monster flashes this long, a struck character flinches this long (game ms). */
const FLASH = 90;
const FLINCH = 160;
/** An instant spell's pose lasts this long (game ms), a swing's strike this long after it lands. */
const FLICK = 150;
/** How long after a shout's cast its marks pop over the enemies: its waves reach the pack then (ms). */
const SHOUT_MARK_MS = 200;
/** How long the melee take to walk back home once a won fight's last blow has landed (fight ms), whatever `after` says. */
const BACK_MS = 250;
/** A totem's height over its feet (px): where its bolt leaves. */
const TOTEM_TOP = 18;
const STRIKE_MS = 130;
/** A caster that stands back holds this many px behind its spot (the stage's right edge less 20 is FOE_MAX_X for it), a render constant. */
export const STAND_BACK = 24;
/** How long a monster takes to step back to its stand at the pull (ms). */
const STEP_BACK_MS = 600;
/** A fleeing monster must be this far past the canvas's right edge (px: its own width, at most) to be off screen. */
export const FLEE_MARGIN = 60;
/** An instant cast / shot a monster makes holds its row this long (game ms). */
const CAST_FLICK = 300;
const SHOOT_FLICK = 250;
/** A melee member follows a fleeing monster at this speed at most (px/ms). */
const RUN_SPEED = 0.2;
/** A monster's swing plays over its record's wait and this long after its blow lands. */
const SWING_TAIL = 80;

/**
 * A sheep's wander (a Polymorphed foe, or a party member a monster has sheeped): it goes back and forth about its spot, SWAY_PX each
 * way, a there-and-back every SWAY_MS (about 16 px/s at its fastest: a calm stroll). The pack's sheep start in turn to the left and
 * to the right and keep their own pace a little apart, so two never move as one. Pure: no random number, only the clock since the change.
 */
export const SWAY_PX = 12;
export const SWAY_MS = 4800;
export const swayOf = (slot: number, ms: number): number => (slot % 2 ? -1 : 1) * SWAY_PX * Math.sin((2 * Math.PI * Math.max(0, ms)) / (SWAY_MS + (slot % 3) * 400));

/** A body a transform holds: what it is drawn as, since when, how far its walk has gone (px, for its legs), where it is in its wander and which way it goes. */
interface Sheep {
  display: number;
  since: number;
  path: number;
  sway: number;
  right: boolean;
}

/** A transform starting or ending on screen, at `at` (fight ms): on monster `foe` or on a member (`display` null: it ends). */
interface MorphEv {
  at: number;
  foe?: number;
  mate?: Mate;
  display: number | null;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Where a character's hand is (in front: on the left when they face left), and where a body's middle is (canvas px, from the feet). */
const hand = (x: number, feet: number, left = false): [number, number] => [x + (left ? -9 : 9), feet - 12];
const chest = (x: number, feet: number): [number, number] => [x, feet - 13];

type Style = 'melee' | 'shoot' | 'cast' | 'heal';

/** The pose a spell's family is drawn in (null: it has no pose of its own: a seal's proc, a shapeshift, a summoning). */
function styleOf(fx: SpellFx): Style | null {
  switch (fx.family) {
    case 'shot':
      return 'shoot';
    case 'slash':
      return 'melee';
    case 'heal':
    case 'ward':
      return 'heal';
    case 'proc':
    case 'none':
      return null;
    default:
      return 'cast';
  }
}

/** A body of the fight: a monster by its place in the pack, or a party unit (a pet too) by its id. */
type Ref = { foe: number } | { unit: string };
/** Where on a body: the hand a spell leaves, the chest it lands on, the head an interrupt's star turns over. */
type Part = 'hand' | 'chest' | 'head';

/** What a unit is doing: from the record's time to where its blow lands (`until`: the pose holds a little past it). */
interface Action {
  style: Style;
  from: number;
  land: number;
  until: number;
  /** A shot: when the arrow leaves (the draw holds until then). */
  fire: number;
  fx: SpellFx;
}

/** Something flying: a bolt from `from` to `land`, between two bodies (`origin`: the previous target of a chain). */
interface Flight {
  fx: SpellFx;
  from: number;
  land: number;
  by: string;
  toFoe: number;
  toUnit: string;
  origin?: Ref;
}

/** A line between two bodies from `from` to `to`: a heal's beam, a channel's stream, an arc, a column from the sky. */
interface LinkRec {
  fx: SpellFx;
  flow: 1 | -1;
  from: number;
  to: number;
  a: Ref;
  aPart: Part;
  b: Ref;
  sky?: boolean;
}

/** A one-shot with a life, placed each frame on the body it is `on` (a `return` flies from there to `toHand`'s hand). */
interface FlashRec {
  fx: SpellFx;
  kind: Flash['kind'];
  at: number;
  life: number;
  on: Ref;
  part: Part;
  toHand?: Ref;
  /** A `release`'s destination. */
  target?: Ref;
  /** A weapon blow's: it is a monster's, it goes leftward, and a crit. */
  foe?: boolean;
  left?: boolean;
  crit?: boolean;
}

/** An area from `from` to `to`: around a caster, over the pack, or over the party (`ref` the caster, or the victim). */
/** An aura on a body from its gain's landing (`from`) to its fade's (`until`, Infinity while it lasts). */
interface AuraRec {
  fx: SpellFx;
  from: number;
  until: number;
  on: Ref;
}

interface AreaRec {
  fx: SpellFx;
  from: number;
  to: number;
  where: 'self' | 'foes' | 'party';
  ref?: Ref;
  key: string;
  held: boolean;
  /** A ground area's spot, taken the first frame it draws and kept: the storm stays where it was cast, the party can walk out of it. */
  pin?: Pick<Area, 'x' | 'feet' | 'w'>;
}

/** The last blow of a spell, for a chain: the next one at the same time hops from where this one landed. */
interface LastBlow {
  by: string;
  spell: number;
  t: number;
  to: Ref;
}

/** A record on its way to the screen: it lands at `due`. */
interface Pending {
  rec: CombatRecord;
  due: number;
}

/** A monster's walk: its shift from its spot eases from `from` to `to` over `dur` ms from `at`; `key` is what it walks for. */
interface Ease {
  key: string;
  from: number;
  to: number;
  at: number;
  dur: number;
}

/**
 * Where a fleeing monster is `since` ms into its run (px of shift): from `base` to `out` in exactly `ms`, then it stays at `out`.
 * Pure, so a test can place a fleer at `escapeMs` and see it past the right edge (`fleeOutShift`).
 */
export const fleeShift = (base: number, out: number, since: number, ms: number): number => base + (out - base) * clamp01(since / Math.max(1, ms));

/** The shift that puts a monster standing at `spot` past a view `viewW` px wide, with room for its own width. */
export const fleeOutShift = (spot: number, viewW: number): number => viewW + FLEE_MARGIN - spot;

/**
 * Where a retreating party member is `since` ms into a run of `ms` (canvas x): from `base`, where it stood, to `out`, past the left edge,
 * in exactly `ms`, then it stays there. The mirror of `fleeShift`, and pure as it is.
 */
export const retreatShift = (base: number, out: number, since: number, ms: number): number => fleeShift(base, out, since, ms);

/** Where a runner ends: past the left edge, with room for its own width (canvas x). */
export const RETREAT_OUT_X = -FLEE_MARGIN;

/**
 * How far unit `unitId`'s retreat is at fight time `t`: 0..1 over `retreat.runMs` (1 once it has left), -1 when it does not run.
 * A pet goes with its owner.
 */
export function retreatProgress(fight: Fight, unitId: string, t: number): number {
  let u = fight.units.get(unitId);
  if (u?.kind === 'pet' && u.owner !== undefined) u = fight.units.get(u.owner);
  if (!u || u.side !== 'party') return -1;
  if (u.left) return 1;
  if (u.runUntil === undefined) return -1;
  return clamp01((t - u.runUntil) / CONFIG.zone.retreat.runMs + 1);
}

/** A monster after a runner: whom, and, once it has given up, the shift it was at and the run's progress from which it walks back. */
interface Hunt {
  who: string;
  lost: { from: number; at: number } | null;
}

/** A monster's flee: it runs out from `base` (its shift when it began) to `out`, past the right edge, over the escape window. */
interface Flee {
  at: number;
  base: number;
  out: number;
  right: boolean;
}

/** A monster's cast row: from `from` to `to` (fight ms); `shoot` plays the shoot row. */
interface FoeCast {
  from: number;
  to: number;
  shoot: boolean;
}

interface Memo {
  /** The fight time of the member's last placement (the speed of a follow is per ms). */
  at?: number;
  /** When they were last struck (the flinch). */
  flash: number;
  /** The fight time they began fighting in melee (their run in starts there), or -1 while they don't: a hunter's pet fell, and they close in. */
  meleeAt: number;
  /** A charge was cast as they ran in: the run takes `CHARGE_APPROACH` (latched for the fight's run). */
  rush?: boolean;
  /** Where a melee stood on the frame before, once in contact: they hold it while the monster is within reach, on either side. */
  x?: number;
  /** Where they were drawn on the frame before: their retreat begins there, and a fallen one stays there. */
  stood?: number;
  /** Their retreat: where it began and where it has got to (kept once begun: one who dies on the way lies there). */
  ran?: { from: number; x: number };
}

/** Follows one fight after another; `step` once per frame. */
export class Choreo {
  private id: object | null = null;
  private lastT = 0;
  /** The ring's `seq` read up to: the next frame reads from here. */
  seq = 0;
  private queue: Pending[] = [];
  /** What each unit does, in the order the records said it: the one under way at the frame's time shows. */
  private actions = new Map<string, Action[]>();
  private flights: Flight[] = [];
  private links: LinkRec[] = [];
  private flashes: FlashRec[] = [];
  private areas: AreaRec[] = [];
  /** The auras on the bodies (`unit:spell id` → the mark): from a `gain` to its `fade`. */
  private auras = new Map<string, AuraRec>();
  /** Where a shot's missile lands on screen (fight ms), by shooter and target: the daze or the confusion it holds begins with it, not at the engine's record. */
  private shotLand = new Map<string, number>();
  /** The buffs a member's body shows (`unit:spell id` → the veil): from a `gain` to its `fade` (Fade, Shadowform). */
  private veils = new Map<string, VeilRec>();
  /** When each spell was last cast (`unit:spell id` → the cast's end): a `gain` near it is that cast landing. */
  private recentCast = new Map<string, number>();
  /** The totems' places this frame (FightIn.totems), and the owners whose drop already glowed at a time (three drops are one cast). */
  private totems: ReadonlyMap<string, readonly [number, number]> = new Map();
  private dropped = new Set<string>();
  /** When each totem last acted on screen (fight ms, by unit id): its Attack, a heal, a mana tick light it (`totemPulse`). */
  private pulses = new Map<string, number>();
  /** The stable id of each flight, link, flash and area the frames show (see `Bolt.id`). */
  private tags = new WeakMap<object, number>();
  private nextTag = 0;
  private lastBlow: LastBlow | null = null;
  private foeActs: Array<{ from: number; land: number } | null> = [];
  private foeFlash: number[] = [];
  /** When each monster fell (game ms), or -1. */
  private fell: number[] = [];
  private fallen = new Set<Mate>();
  /** When each member was first down (fight ms; -Infinity: down as the fight began, their body on the ground): their fall's clock. */
  private downAt = new Map<Mate, number>();
  /** Who feigns death, by unit id: lying from the cast's landing for `FEIGN_MS`, or until their next action (the sim keeps them standing; this is the picture of it). */
  private feigns = new Map<string, { from: number; until: number }>();
  /** The bodies a Rebirth is being cast on, and when it lands. */
  private rezzing = new Map<Mate, number>();
  /** The members who stand as a spirit of Redemption, and when it ends (fight ms). */
  private spirits = new Map<Mate, number>();
  /** The fight is over on screen: a spirit lies as a fallen mate does. */
  private fightDone = false;
  private struck = new Set<Mate>();
  private seen = new Set<Mate>();
  private foeSeen = new Set<number>();
  private lurks: ((foe: number) => boolean) | undefined;
  /** The enemy players who have opened (a cast or a blow) this fight. */
  get foesSeen(): ReadonlySet<number> { return this.foeSeen; }
  /** The fight time of the first frame played of this fight. */
  private startT = 0;
  private memo = new Map<Mate, Memo>();
  private ids = new Map<Mate, string>();
  private shown = new Map<Mate, number>();
  /** The monster in front (the party's target: the first standing one that is no sheep and not unseen), its life, 0..1, the sheep's display when only sheep stand, and whether it is an unseen hidden enemy player (every standing foe is one), while a fight is on. */
  front: { i: number; hp: number; morph: number | null; unseen: boolean } | null = null;
  /** Each monster's walk: how far it has shifted from its spot (left to its victim, right to stand back or flee), and the ease under way. */
  private shifts: number[] = [];
  private eases: Array<Ease | null> = [];
  /** Per monster, until when it stands for the pull (`heldBack`): Infinity while the engine has it idle, null when it doesn't. */
  private holds: Array<number | null> = [];
  /** Per monster held for the pull, the frame the engine woke it (-1 while idle; none: never held, or its walk has begun). */
  private wokeAt: number[] = [];
  /** Each monster's ground covered (px, summed) and where it stood when its walk began: its legs follow the difference. */
  private paths: number[] = [];
  private pathAt: number[] = [];
  private moving: boolean[] = [];
  private back: boolean[] = [];
  /** Each monster's flee under way, and the shift it goes back to when it ends (a monster holding its place). */
  private flees: Array<Flee | null> = [];
  private resume: Array<number | null> = [];
  /** A monster running away or still on its way back from it: the melee follow it. */
  private chase: boolean[] = [];
  private foeCast: Array<FoeCast | null> = [];
  /** Each monster's pursuit of a member who retreats. */
  private hunts: Array<Hunt | null> = [];
  /** Where each monster stands this frame, and where each lay down (frozen at its fall). */
  private fx: number[] = [];
  private fellX: Array<number | undefined> = [];
  /** Which way each monster faced on the frame last played (true: right). */
  private foeRight: boolean[] = [];
  /** The monsters and the members a transform holds on screen now (its records are played a lag late, with the blows), and the changes not yet due. */
  private sheep: Array<Sheep | null> = [];
  private mateSheep = new Map<Mate, Sheep>();
  private morphEv: MorphEv[] = [];

  /** Where monster `i` stood on the frame last played (a corpse stays there). */
  foeX(i: number): number | undefined {
    return this.fx[i];
  }

  /** The display monster `i` is drawn as while a transform holds it, on the frame last played (null: its own look). */
  morphOf(i: number): number | null {
    return this.sheep[i]?.display ?? null;
  }

  /** How long monster `i` has lain, on the frame last played (ms; -1 while it stands): its fall goes on on the road. */
  foeSince(i: number): number {
    const t = this.fell[i] ?? -1;
    return t < 0 ? -1 : this.lastT - t;
  }

  /** How lit a totem is by what it just did on screen (render/totem-field.ts pulseOf), on the frame last played: 0..1. */
  totemPulse(id: string): number {
    const t = this.pulses.get(id);
    return t === undefined ? 0 : pulseOf(this.lastT - t);
  }

  /** Is this the fight being followed? (Else its records are read from the game's ring at `first`.) */
  follows(id: object): boolean {
    return this.id === id;
  }

  /** Is something still on its way to the screen, on the frame last played: a blow, a kill not yet landed, a missile in the air? */
  busy(): boolean {
    return this.backing || this.queue.some((q) => q.due > this.lastT) || this.flights.some((fl) => fl.land > this.lastT);
  }

  /**
   * How long a missile with a speed flies to its target (ms; FLIGHT_PX_PER_YD), or null: its blow, a word on it (a miss, a resist),
   * of the bolt family, from the casting hand to the struck body as they stand.
   */
  private flightOf(rec: CombatRecord, fx: SpellFx, spell: SpellDef | undefined, f: FightIn, byUnit: ReadonlyMap<string, Fighter>, out: FightFrame, who: Ref, to: Ref): number | null {
    const speed = spell?.speed ?? 0;
    // (Hunter (shots): a shot with a speed flies its distance too, Arcane Shot's 40 yd/s, Multi-Shot's 30; the white shot (no spell) and a speedless one keep their lag.)
    if ((fx.family !== 'bolt' && fx.family !== 'shot') || speed <= 0 || !(BLOWS.has(rec.kind) || rec.kind in WORD)) return null;
    const a = this.where(f, byUnit, out, who, 'hand');
    const b = this.where(f, byUnit, out, to, 'chest');
    return a && b ? Math.max(flightMsOf(b[0] - a[0], speed), fx.shape === 'hammer' ? HAMMER_FLIGHT_MS : 0) : null;
  }

  /**
   * When a record lands, with a kill or a fall waiting for the blow that made it: a missile still in the air holds the body up
   * until it lands (the kill and the blow share their time and their body). A blow landing later pushes such a kill back.
   */
  private landingOf(rec: CombatRecord, due: number): number {
    const ends = (r: CombatRecord) => r.kind === 'kill' || r.kind === 'fall';
    const same = (r: CombatRecord) => r.to === rec.to && Math.abs(r.t - rec.t) <= 1;
    if (ends(rec)) return this.queue.reduce((m, q) => (!ends(q.rec) && same(q.rec) ? Math.max(m, q.due) : m), due);
    for (const q of this.queue) if (ends(q.rec) && same(q.rec) && q.due < due) q.due = due;
    return due;
  }

  private reset(f: FightIn): void {
    this.id = f.id;
    this.struck = new Set();
    this.seen = new Set();
    this.foeSeen = new Set();
    this.lastT = f.t;
    this.queue = [];
    this.actions.clear();
    this.flights = [];
    this.links = [];
    this.flashes = [];
    this.areas = [];
    this.auras.clear();
    this.shotLand.clear();
    this.veils.clear();
    this.recentCast.clear();
    this.dropped.clear();
    this.pulses.clear();
    this.lastBlow = null;
    this.foeActs = f.foes.map(() => null);
    this.foeFlash = f.foes.map(() => -1);
    this.fell = f.foes.map(() => -1);
    this.shifts = f.foes.map(() => 0);
    this.eases = f.foes.map(() => null);
    this.holds = f.foes.map(() => null);
    this.wokeAt = [];
    this.paths = f.foes.map(() => 0);
    this.pathAt = f.foes.map(() => 0);
    this.moving = f.foes.map(() => false);
    this.back = f.foes.map(() => false);
    this.flees = f.foes.map(() => null);
    this.resume = f.foes.map(() => null);
    this.chase = f.foes.map(() => false);
    this.foeCast = f.foes.map(() => null);
    this.hunts = f.foes.map(() => null);
    this.backFrom = -1;
    this.backT = -1;
    this.backing = false;
    this.fx = f.foes.map((s) => s[0]);
    this.fellX = f.foes.map(() => undefined);
    this.foeRight = f.foes.map(() => false);
    this.sheep = f.foes.map(() => null);
    this.mateSheep.clear();
    this.morphEv = [];
    this.fallen.clear();
    this.downAt.clear();
    this.feigns.clear();
    this.rezzing.clear();
    this.spirits.clear();
    this.fightDone = false;
    this.startT = f.t;
    this.memo.clear();
    this.shown.clear();
    for (const p of f.party) this.memo.set(p.mate, { flash: -1, meleeAt: p.spec.look.attack === 'melee' ? 0 : -1 });
  }

  private memoOf(m: Mate): Memo {
    let v = this.memo.get(m);
    if (!v) this.memo.set(m, (v = { flash: -1, meleeAt: -1 }));
    return v;
  }

  /** The life (%) a fighter's bar shows during a fight, stepping with the blows; null between fights and for someone the engine doesn't fight with. */
  shownHp(m: Mate): number | null {
    return this.id ? (this.shown.get(m) ?? null) : null;
  }

  /** The mana a fighter's bar shows is the sim's (their Mate's): the records step the life alone. */
  shownMana(_m: Mate): number | null {
    return null;
  }

  /** No fight on: the bars show the sim's life and mana again. */
  idle(): void {
    this.id = null;
    this.front = null;
    this.queue = [];
  }

  /** Where each member stands this frame (and whether they are on the run there, leftward). */
  private places = new Map<Mate, { x: number; walking: boolean; trod: number; left: boolean }>();

  /** A hidden enemy player nobody has seen yet (no cast or blow of theirs) and still standing. */
  private unseenFoe(i: number): boolean {
    return !!this.lurks?.(i) && !this.foeSeen.has(i) && this.fell[i] < 0;
  }

  /** The monster in front: the first standing one that is no sheep and not unseen (the party leaves a sheep alone, and cannot aim at a hidden one), else the first not unseen, else the first standing (the last one when all are down). */
  private frontFoe(): number {
    let i = this.fell.findIndex((t, k) => t < 0 && !this.sheep[k] && !this.unseenFoe(k));
    if (i < 0) i = this.fell.findIndex((t, k) => t < 0 && !this.unseenFoe(k));
    if (i < 0) i = this.fell.findIndex((t) => t < 0);
    return i >= 0 ? i : Math.max(0, this.fell.length - 1);
  }

  private easeAt(e: Ease, t: number): number {
    return e.from + (e.to - e.from) * (e.dur > 0 ? clamp01((t - e.at) / e.dur) : 1);
  }

  /**
   * A monster that joins the fight (a fleer's reinforcement) gets its state here and walks in from past the right edge to its
   * place, over `closeMs`, as a patrol's creature does.
   */
  private growFoes(f: FightIn): void {
    for (let i = this.fell.length; i < f.foes.length; i++) {
      const off = fleeOutShift(f.foes[i][0], VIEW_W);
      this.foeActs[i] = null;
      this.foeFlash[i] = -1;
      this.fell[i] = -1;
      this.shifts[i] = off;
      this.eases[i] = { key: 'enter', from: off, to: 0, at: f.t, dur: f.closeMs ?? 2000 };
      this.holds[i] = null;
      this.paths[i] = 0;
      this.pathAt[i] = 0;
      this.moving[i] = true;
      this.back[i] = false;
      this.flees[i] = null;
      this.resume[i] = 0;
      this.chase[i] = false;
      this.foeCast[i] = null;
      this.hunts[i] = null;
      this.fx[i] = f.foes[i][0] + off;
      this.fellX[i] = undefined;
      this.foeRight[i] = false;
      this.sheep[i] = null;
    }
  }

  /**
   * Each monster stands, walks or runs on its own, by what it is doing (`FightIn.mode`): in melee against a victim who doesn't
   * fight in melee it eases from its spot to the victim's home + reach over its walk (`walkMs`) from the moment its victim changed (the
   * first living monster is the anchor, the others keep their offsets), against a melee victim it holds; at range it stands
   * STAND_BACK px behind its spot; fleeing it runs off past the right edge in `escapeMs`, stays away, and walks back in from the edge to where its mode puts it. A
   * fallen one lies where it fell.
   */
  private placeFoes(f: FightIn, byUnit: ReadonlyMap<string, Fighter>, foeId: readonly string[]): void {
    const t = f.t;
    this.growFoes(f);
    const closeMs = f.closeMs ?? 2000;
    const a = this.fell.findIndex((x) => x < 0);
    const anchor = a >= 0 ? f.foes[a][0] : 0;
    for (let i = 0; i < f.foes.length; i++) {
      if (a < 0 || this.fell[i] >= 0) {
        this.moving[i] = false;
        continue;
      }
      const spot = f.foes[i][0];
      const prev = this.shifts[i] ?? 0;
      const mode = f.mode?.(foeId[i] ?? '') ?? 'melee';
      let shift: number;
      const hunted = mode === 'melee' ? this.afterRunner(f, i, byUnit, foeId[i] ?? '', anchor, prev) : null;
      if (this.heldBack(f, i, foeId[i] ?? '')) {
        // (The walk in starts from this ease when the hold ends, on that frame's clock.)
        this.eases[i] = { key: 'idle', from: prev, to: prev, at: t, dur: 0 };
        this.moving[i] = false;
        this.back[i] = false;
        shift = prev;
      } else if (hunted !== null) {
        shift = hunted;
        this.moving[i] = Math.abs(shift - prev) > 0.01;
        this.back[i] = shift > prev;
        this.chase[i] = false;
        this.resume[i] = null;
        this.eases[i] = { key: '', from: shift, to: shift, at: t, dur: 0 };
      } else if (mode === 'flee') {
        let fl = this.flees[i];
        if (!fl) {
          const out = Math.max(prev, fleeOutShift(spot, VIEW_W));
          fl = this.flees[i] = { at: t, base: prev, out, right: true };
          this.resume[i] = prev;
          this.chase[i] = true;
          this.pathAt[i] = this.paths[i];
        }
        shift = fleeShift(fl.base, fl.out, t - fl.at, CONFIG.combat.creature.escapeMs);
        // It runs on during the escape, then stands off screen while the sim keeps it away.
        this.moving[i] = shift < fl.out;
        this.back[i] = fl.right;
        this.eases[i] = { key: '', from: shift, to: shift, at: t, dur: 0 };
      } else {
        if (this.flees[i]) this.flees[i] = null;
        const vid = f.victim?.(foeId[i] ?? '') ?? null;
        const v = vid ? byUnit.get(vid) : undefined;
        const stands = !!v && v.mate !== f.afk && !this.isDown(v.mate, f);
        const melee = !!v && v.spec.look.attack === 'melee';
        // A totem (Stoneclaw…) is a victim who stands and doesn't fight in melee: the monster walks to it.
        const post = vid && !v ? this.totems.get(vid) : undefined;
        const key = `${a}|${vid ?? ''}|${mode}|${(stands && !melee) || post ? 1 : 0}`;
        let e = this.eases[i];
        if (!e || e.key !== key) {
          const cur = e ? this.easeAt(e, t) : 0;
          let to: number;
          if (mode === 'ranged') to = Math.max(0, Math.min(STAND_BACK, FOE_MAX_X - spot));
          else if (v && stands && !melee) to = Math.min(0, v.home + (f.reach ?? 15) - anchor);
          else if (post) to = Math.min(0, post[0] + (f.reach ?? 15) - anchor);
          // Against a melee victim (or none) it holds where it is, back at its spot from a stand or a flee.
          else to = this.resume[i] ?? Math.min(cur, 0);
          this.resume[i] = null;
          // (After the pull's hold, the walk is shortened by the missile's time: it arrives as its first blow shows, `walkMs` after
          // the engine woke it, LAG_MS later like every blow.)
          const woke = this.wokeAt[i];
          const late = woke === undefined || woke < 0 ? 0 : Math.max(0, t - woke - LAG_MS);
          delete this.wokeAt[i];
          e = this.eases[i] = { key, from: cur, to, at: this.eases[i] ? t : 0, dur: mode === 'ranged' && to > cur ? STEP_BACK_MS : (f.walkMs?.(foeId[i] ?? '') ?? closeMs) - late };
          this.pathAt[i] = this.paths[i];
        }
        shift = this.easeAt(e, t);
        const walking = e.to !== e.from && t - e.at < e.dur;
        this.moving[i] = walking;
        this.back[i] = walking && e.to > e.from;
        if (!walking) this.chase[i] = false;
      }
      this.paths[i] += Math.abs(shift - prev);
      this.shifts[i] = shift;
    }
    this.fx = f.foes.map((s, i) => this.fellX[i] ?? s[0] + (this.shifts[i] ?? 0));
  }

  /**
   * Whether a monster still stands for the pull: while the engine has it idle, then until the blows queued on it at the pull (the
   * opener's, its missile included) have landed on screen.
   */
  private heldBack(f: FightIn, i: number, id: string): boolean {
    if (f.idles?.(id)) {
      this.holds[i] = Infinity;
      this.wokeAt[i] = -1;
      return true;
    }
    let until = this.holds[i];
    if (until === null || until === undefined) return false;
    if (until === Infinity) {
      this.wokeAt[i] = f.t;
      until = this.holds[i] = this.queue.reduce((m, q) => (q.rec.to === id ? Math.max(m, q.due) : m), f.t);
    }
    if (f.t < until) return true;
    this.holds[i] = null;
    return false;
  }

  /**
   * The shift of monster `i` while it is after a member who retreats, or null when it is not (placeFoes moves it as usual). Keeping
   * up (`FightIn.chases`), it follows at the runner's pace; slowed, rooted or having lost it, it walks back to its spot over the run's
   * second half. One that turns to a member who stays goes back to its own business.
   */
  private afterRunner(f: FightIn, i: number, byUnit: ReadonlyMap<string, Fighter>, foeUnit: string, anchor: number, prev: number): number | null {
    const vid = f.victim?.(foeUnit) ?? null;
    const runs = !!vid && (f.retreating?.(vid) ?? -1) >= 0;
    let hunt = this.hunts[i];
    if (vid && !runs) {
      if (hunt) this.resume[i] = 0;
      this.hunts[i] = null;
      return null;
    }
    if (vid && hunt?.who !== vid) {
      if (!hunt) this.pathAt[i] = this.paths[i];
      hunt = this.hunts[i] = { who: vid, lost: null };
    }
    if (!hunt) return null;
    const p = byUnit.get(hunt.who);
    const run = f.retreating?.(hunt.who) ?? -1;
    if (!p || run < 0) return prev;
    if (!hunt.lost && run < 1 && (vid !== hunt.who || f.chases?.(foeUnit, hunt.who) === false)) hunt.lost = { from: prev, at: Math.max(0.5, run) };
    if (hunt.lost) return hunt.lost.from * (1 - clamp01((run - hunt.lost.at) / Math.max(0.01, 1 - hunt.lost.at)));
    const memo = this.memoOf(p.mate);
    return Math.min(prev, retreatShift(memo.ran?.from ?? memo.stood ?? p.home, RETREAT_OUT_X, run, 1) + (f.reach ?? 15) - anchor);
  }

  /** Where the fight's `after` stood when its last blow landed (the melee's walk back starts there), or -1. */
  private backFrom = -1;
  /**
   * The fight's clock when its last blow landed, or -1: the walk back also runs on it (BACK_MS), for a kill landing after the
   * fall's `after` has run out (a missile's long flight: the zone draws on while it is in the air, zone-scene.ts drainTail).
   */
  private backT = -1;
  /** Whether the melee was still on its way back on the frame last played (the choreography is busy until they are home). */
  private backing = false;

  private placeParty(f: FightIn, over: boolean): void {
    const t = f.t;
    this.places.clear();
    // Who fights in melee takes their place as the engine's units fall (not a lag later: the others close up at once).
    const out = (m: Mate): boolean => {
      const id = this.ids.get(m);
      const u = id ? f.hp(id) : null;
      return !this.spiritUp(m, f.t) && (this.fallen.has(m) || (u ? u.hp <= 0 : m.hp <= 0));
    };
    const runOf = (m: Mate): number => {
      const id = this.ids.get(m);
      return id ? (f.retreating?.(id) ?? -1) : -1;
    };
    const fighting = f.party.filter((p) => p.mate !== f.afk && !out(p.mate) && runOf(p.mate) < 0);
    const melee = fighting.filter((p) => p.spec.look.attack === 'melee' && p.crowd === undefined);
    for (const p of f.party) {
      const m = p.mate;
      const look = p.spec.look;
      const memo = this.memoOf(m);
      let x = p.home;
      let walking = false;
      let trod = 0;
      let left = false;
      if (look.attack !== 'melee') {
        memo.meleeAt = -1;
        memo.x = undefined;
        memo.rush = undefined;
      } else if (memo.meleeAt < 0) memo.meleeAt = t;
      if (look.attack === 'melee' && m !== f.afk && runOf(m) < 0) {
        const j = melee.indexOf(p);
        // At the monster's edge, a step apart from each other: they run in to its near side, then hold their place while it
        // is within reach on either side (one that went past them to a caster has them at its back) and follow it when it
        // walks off. The fight over, they walk back home from where they stood (or hold there, for the scene to walk them).
        // Each runs to the monster it fights (the front one when it fights none), and follows it when it runs away.
        const own = this.ownFoe(f, m);
        const waits = !over && (this.unseenFoe(own) || this.holds[own] === Infinity || (this.holds[own] ?? 0) > t);
        // A fleer past the edge: they stop at their reach of it (any other monster, a reinforcement walking in included, is where it stands).
        const foeX0 = this.fx[own] ?? f.foes[0]?.[0] ?? p.home + 30;
        const foeX = this.flees[own] ? Math.min(foeX0, FOE_MAX_X) : foeX0;
        const d = (f.reach ?? 15) + (p.crowd ?? j * 14);
        const prev = memo.x ?? p.home;
        const spot = prev <= foeX ? (this.chase[own] ? foeX - d : Math.max(prev, foeX - d)) : Math.min(prev, foeX + d);
        if (waits) {
          // The only foe they could run to is hidden, or not pulled yet: they hold their slot, and run in when it shows or is pulled.
          x = p.home;
          memo.meleeAt = t;
        } else if (over && f.stay) x = memo.x ?? spot;
        else if (over) {
          const from = memo.x ?? spot;
          const byAfter = (f.after - this.backFrom) / Math.max(0.05, (1 - this.backFrom) / 1.6);
          const a = 1 - clamp01(Math.max(byAfter, (t - this.backT) / BACK_MS));
          if (a > 0) this.backing = true;
          x = p.home + (from - p.home) * a;
          walking = a > 0 && a < 1;
          trod = Math.abs(from - x);
          left = from > p.home;
        } else {
          // A charge cast as they set off (the warrior's Charge, the druid's Feral Charge) rushes them in: the body itself runs faster.
          if (!memo.rush && t - memo.meleeAt <= APPROACH) {
            const id = this.ids.get(m);
            memo.rush = !!id && this.flashes.some((s) => (s.fx.charge || s.fx.look === 'charge') && 'unit' in s.on && s.on.unit === id && s.at >= memo.meleeAt - 400 && s.at <= memo.meleeAt + APPROACH);
          }
          const a = clamp01((t - memo.meleeAt) / (memo.rush ? CHARGE_APPROACH : APPROACH));
          x = p.home + (spot - p.home) * a;
          walking = a > 0 && a < 1;
          trod = Math.abs(x - p.home);
          left = spot < p.home;
          // Once in contact they follow their monster at a run, never in a jump (it ran off, or they turned to another).
          if (a >= 1 && memo.x !== undefined && memo.at !== undefined) {
            const step = Math.max(-RUN_SPEED * (t - memo.at), Math.min(RUN_SPEED * (t - memo.at), spot - memo.x));
            x = memo.x + step;
            if (Math.abs(step) > 0.3) {
              walking = true;
              left = step < 0;
            }
          }
          if (a >= 1) memo.x = x;
        }
      }
      if (f.leeroy?.who === m && t < f.leeroy.until) {
        x = p.home + (f.leeroy.x - p.home) * clamp01(t / 300);
        walking = t < 300;
        trod = x - p.home;
        left = false;
      }
      const run = runOf(m);
      if (run >= 0) {
        const from = memo.ran?.from ?? memo.stood ?? p.home;
        x = retreatShift(from, RETREAT_OUT_X, run, 1);
        memo.ran = { from, x };
        walking = run < 1;
        trod = from - x;
        left = true;
      } else if (memo.ran) x = memo.ran.x;
      // The body stays where they fell: it follows no monster, nor goes back to their slot.
      else if (out(m) && memo.stood !== undefined) {
        x = memo.stood;
        walking = false;
        if (memo.x !== undefined) memo.x = x;
      }
      memo.stood = x;
      memo.at = t;
      this.places.set(m, { x, walking, trod, left });
    }
  }

  /** The monster a member fights: the one their unit is after if it stands, else the front one. */
  private ownFoe(f: FightIn, m: Mate): number {
    const id = this.ids.get(m);
    const tid = id ? f.victim?.(id) : null;
    const i = tid ? f.foeUnits.get(tid) : undefined;
    return i !== undefined && this.fell[i] < 0 ? i : this.frontFoe();
  }

  /** Is the member a spirit of Redemption now: standing (translucent) until the spirit's end, not once the fight is over. */
  private spiritUp(m: Mate, t: number): boolean {
    const until = this.spirits.get(m);
    return until !== undefined && t < until && !this.fightDone;
  }

  private isDown(m: Mate, f: FightIn): boolean {
    if (this.spiritUp(m, f.t)) return false;
    if (this.fallen.has(m)) return true;
    const id = this.ids.get(m);
    const u = id ? f.hp(id) : null;
    // No unit (a pet that was down when the fight began): the Mate's own life. A unit at 0 with its fall still to play stands.
    if (!u) return m.hp <= 0;
    return u.hp <= 0 && !this.queue.some((q) => q.rec.kind === 'fall' && q.rec.to === id);
  }

  step(f: FightIn): FightFrame {
    if (f.id !== this.id) this.reset(f);
    this.lurks = f.lurks;
    const t = f.t;
    // A long jump (a background tab) skips the picture of the blows, not their state (who fell).
    const jump = t - this.lastT > 1500;
    this.ids = new Map([...f.units].map(([id, m]) => [m, id] as const));
    const byUnit = new Map<string, Fighter>();
    for (const p of f.party) {
      const id = this.ids.get(p.mate);
      if (id) byUnit.set(id, p);
    }
    this.totems = f.totems ?? new Map();
    const out: FightFrame = { acts: new Map(), foes: [], bolts: [], links: [], flashes: [], areas: [], auras: [], impacts: [], presses: [], rezzing: [], seen: this.seen, foeSeen: this.foeSeen };
    for (const [m, land] of this.rezzing) {
      if (land > t) out.rezzing.push(m);
      else this.rezzing.delete(m);
    }

    /* The records that came in: their wind-up starts at their time, their blow lands LAG_MS later. */
    for (const rec of f.records) {
      this.arrive(rec, f, byUnit, out, jump);
    }
    this.seq = f.seq;

    /* Where everyone stands this frame (the numbers pop over them): melee at the monsters, the others at home. The fight
       is over on screen once the engine has won it and its last blows have landed: the melee walk back from there. */
    const over = f.after > 0 && !this.queue.some((q) => q.due > t);
    this.fightDone = over;
    if (over && this.backFrom < 0) {
      this.backFrom = f.after;
      this.backT = t;
    }
    this.backing = false;
    const foeId = [...f.foeUnits].reduce<string[]>((a, [id, i]) => ((a[i] = id), a), []);
    this.placeFoes(f, byUnit, foeId);
    this.applyPushback(f);
    this.applyMorph(f);
    this.placeParty(f, over);

    /* The blows whose time has come. */
    const due: Pending[] = [];
    this.queue = this.queue.filter((q) => (q.due <= t ? (due.push(q), false) : true));
    for (const q of due) this.land(q, f, out, byUnit, jump);

    /* The bars: the engine's life plus what is still on its way to the screen. */
    const owed = new Map<string, number>();
    for (const q of this.queue) {
      const r = q.rec;
      // A killing blow owes the life it took, not its overkill.
      if (r.amount && (BLOWS.has(r.kind) || r.kind === 'periodic')) owed.set(r.to, (owed.get(r.to) ?? 0) + r.amount - (r.over ?? 0));
      else if (r.kind === 'heal' && r.amount) owed.set(r.to, (owed.get(r.to) ?? 0) - r.amount);
    }
    this.shown.clear();
    for (const [id, m] of f.units) {
      const u = f.hp(id);
      if (!u || u.max <= 0) continue;
      this.shown.set(m, this.fallen.has(m) ? 0 : (100 * Math.max(0, Math.min(u.max, u.hp + (owed.get(id) ?? 0)))) / u.max);
    }

    /* The monsters: their life as the engine has it plus what is owed, standing until their kill lands. */
    const n = Math.max(1, f.foes.length);
    for (let i = 0; i < f.foes.length; i++) {
      const feet = f.foes[i][1];
      const x = this.fx[i];
      // A monster stands until its kill lands; once the fight is won and no kill is on its way, it is down (a game with no log has none).
      const killOnItsWay = this.queue.some((q) => q.rec.kind === 'kill' && q.rec.to === foeId[i]);
      if (over && this.fell[i] < 0 && !killOnItsWay) this.fell[i] = t;
      const alive = this.fell[i] < 0;
      const u = foeId[i] ? f.hp(foeId[i]) : null;
      const left = u && u.max > 0 ? clamp01((u.hp + (owed.get(foeId[i]) ?? 0)) / u.max) : alive ? 1 : 0;
      const a = this.foeActs[i];
      const span = a ? a.land + SWING_TAIL - a.from : 0;
      const attacking = !!a && alive && t >= a.from && t <= a.land + SWING_TAIL;
      // It faces the way it walks, else its victim (back to the party, or round to one at its back).
      const walks = alive && this.moving[i];
      const sh = this.sheep[i];
      const sheeped = alive && !!sh;
      const right = sheeped ? sh!.right : alive && (walks ? this.back[i] : this.victimRight(f, byUnit, foeId[i], x));
      this.foeRight[i] = right;
      // A cast holds its row from its record to its landing (cleared by an interrupt, a flee, a fall); a shot flicks its own.
      const fc = this.foeCast[i];
      const fl = this.flees[i];
      const inCast = alive && !fl && !!fc && t >= fc.from && t < fc.to;
      // (An enemy player a hit delayed steps back as the cast bar does; a channel's pose runs on from its start.)
      const live = inCast ? f.casting?.(foeId[i] ?? '') : null;
      const prog = !inCast ? -1 : live && !live.channel ? castProgress(live, t) : clamp01((t - fc!.from) / Math.max(1, fc!.to - fc!.from));
      // A sheep neither lunges, swings nor casts: it only wanders on its walk row.
      out.foes.push({
        x, feet, dx: attacking && !sheeped ? (right ? 3 : -3) : 0, attacking: attacking && !sheeped, swing: attacking && !sheeped && span > 0 ? clamp01((t - a!.from) / span) : -1,
        hit: this.foeFlash[i] >= 0 && t - this.foeFlash[i] < FLASH, alive, since: alive ? -1 : t - this.fell[i], hp: alive ? left : 0,
        walking: walks || sheeped, trod: sheeped ? sh!.path : alive ? Math.max(0, this.paths[i] - this.pathAt[i]) : 0, right,
        casting: inCast && !fc!.shoot && !sheeped ? prog : -1, shooting: inCast && fc!.shoot && !sheeped ? prog : -1,
        fleeing: alive && fl && !sheeped ? clamp01((t - fl.at) / Math.max(1, CONFIG.combat.creature.escapeMs)) : -1,
        morph: sh ? sh.display : null, sway: sheeped ? sh!.sway : 0,
      });
      if (!alive && this.fellX[i] === undefined) this.fellX[i] = x;
    }
    // A monster that has run off the canvas (its escape done) is no target and has no plate while it is away: the next one in view is the front.
    const gone = (v: FoeAct): boolean => v.fleeing >= 1;
    const fair = out.foes.findIndex((v) => v.alive && v.morph === null && !gone(v));
    const seenFair = out.foes.findIndex((v, k) => v.alive && v.morph === null && !gone(v) && !this.unseenFoe(k));
    const seenAny = out.foes.findIndex((v, k) => v.alive && !gone(v) && !this.unseenFoe(k));
    const front = seenFair >= 0 ? seenFair : seenAny >= 0 ? seenAny : fair >= 0 ? fair : out.foes.findIndex((v) => v.alive);
    this.front = front >= 0 ? { i: front, hp: out.foes[front].hp, morph: out.foes[front].morph, unseen: this.unseenFoe(front) } : { i: n - 1, hp: 0, morph: null, unseen: false };

    /* The party. */
    for (const p of f.party) {
      const m = p.mate;
      const memo = this.memoOf(m);
      const tint: Tint = m === f.afk ? 'grey' : 'none';
      if (this.isDown(m, f)) {
        if (!this.downAt.has(m)) this.downAt.set(m, t === this.startT ? -Infinity : t);
        out.acts.set(m, { pose: 'lying', frame: 0, x: this.places.get(m)?.x ?? p.home, tint, since: Math.max(0, t - this.downAt.get(m)!) });
        continue;
      }
      const { x, walking, trod, left: walkLeft } = this.places.get(m) ?? { x: p.home, walking: false, trod: 0, left: false };
      if (m === f.afk) {
        out.acts.set(m, { pose: 'idle', frame: 0, x, tint });
        continue;
      }
      // A monster's Polymorph holds them: the sheep wanders about their spot, whatever they were doing.
      const sheep = this.mateSheep.get(m);
      if (sheep) {
        out.acts.set(m, { pose: 'walk', frame: ((t / 60) | 0) % POSE_FRAMES.walk, x: x + sheep.sway, tint, trod: sheep.path, morph: sheep.display, ...(sheep.right ? {} : { left: true }) });
        continue;
      }
      // A hunter feigning death lies down for as long as it lasts: the death animation, then the body on the ground.
      // (Not one who runs: a Feign Death used to break off is followed by the run.)
      const feign = memo.ran ? undefined : this.feigns.get(this.ids.get(m) ?? '');
      if (feign && t >= feign.from && t < feign.until) {
        out.acts.set(m, { pose: 'lying', frame: 0, x, tint, since: t - feign.from });
        continue;
      }
      if (walking || over || memo.ran) {
        out.acts.set(m, { pose: walking ? 'walk' : 'ready', frame: ((t / 60) | 0) % POSE_FRAMES.walk, x, tint, trod: walking ? trod : undefined, ...(walking && walkLeft ? { left: true } : {}), ...(memo.ran ? { left: true } : {}) });
        continue;
      }
      // They face the monster they fight: a melee at its back turns round to it.
      const left = this.facesLeft(f, m, x);
      const facing = left ? { left: true } : {};
      // What they are doing: the action the records started, from its time to a little past its landing.
      const id = this.ids.get(m);
      const a = id ? this.actions.get(id)?.findLast((x) => t >= x.from && t < x.until) : undefined;
      const flinch = memo.flash >= 0 && t - memo.flash < FLINCH;
      let pose: Pose = 'ready';
      let frame = 0;
      let dx = 0;
      let school: School | undefined;
      if (a) {
        school = a.fx.school;
        if (a.style === 'melee') {
          if (t < a.land - 20) {
            if (t - a.from > 40) pose = 'windup';
          } else {
            pose = 'strike';
            dx = left ? -2 : 2;
          }
        } else if (a.style === 'shoot') [pose, frame] = ['shoot', t < a.fire ? 0 : 1];
        else [pose, frame] = [a.style === 'cast' ? 'cast' : 'heal', ((t / 160) | 0) % 2];
      }
      if (flinch && pose === 'ready') pose = 'hit';
      out.acts.set(m, pose === 'ready' || pose === 'hit' ? { pose, frame, x, tint, ...facing } : { pose, frame, x: x + dx, tint, school, fx: a?.fx, ...facing });
    }

    /* What flies. */
    for (const fl of this.flights) {
      if (t < fl.from || t > fl.land) continue;
      const by = byUnit.get(fl.by);
      const p01 = clamp01((t - fl.from) / Math.max(1, fl.land - fl.from));
      const [fx, ff] = this.foeAt(f, fl.toFoe);
      if (fl.by.startsWith('foe')) {
        // A monster's spell: from it to its victim.
        const [sx, sy] = this.foeHand(f, f.foeUnits.get(fl.by) ?? 0);
        const victim = byUnit.get(fl.toUnit);
        if (!victim) continue;
        const [tx, ty] = chest(out.acts.get(victim.mate)?.x ?? victim.home, victim.feet);
        out.bolts.push({ x0: sx, y0: sy, x1: tx, y1: ty, p: p01, fx: fl.fx, id: this.tag(fl) });
        continue;
      }
      if (fl.by.startsWith('totem:foe')) {
        // An enemy shaman's totem: from its top to its victim.
        const o = this.where(f, byUnit, out, { unit: fl.by }, 'hand');
        const victim = byUnit.get(fl.toUnit);
        if (!o || !victim) continue;
        const [tx, ty] = chest(out.acts.get(victim.mate)?.x ?? victim.home, victim.feet);
        out.bolts.push({ x0: o[0], y0: o[1], x1: tx, y1: ty, p: p01, fx: fl.fx, id: this.tag(fl) });
        continue;
      }
      if (!by) {
        // A totem's bolt: from its top to the monster.
        const o = this.where(f, byUnit, out, { unit: fl.by }, 'hand');
        if (o) out.bolts.push({ x0: o[0], y0: o[1], x1: fx + (fx < o[0] ? 4 : -4), y1: ff - 9, p: p01, fx: fl.fx, id: this.tag(fl) });
        continue;
      }
      // A chain hops from the body the previous blow landed on.
      const from = fl.origin ? this.where(f, byUnit, out, fl.origin, 'chest') : null;
      const [x0, y0] = from ?? this.where(f, byUnit, out, { unit: fl.by }, 'hand')!;
      const left = !!out.acts.get(by.mate)?.left;
      out.bolts.push({ x0: x0 + (!from && fl.fx.shape === 'arrow' ? (left ? -3 : 3) : 0), y0, x1: fx + (fx < x0 ? 4 : -4), y1: ff - 9, p: p01, fx: fl.fx, id: this.tag(fl) });
    }
    this.flights = this.flights.filter((fl) => fl.land + 60 > t);

    /* What links two bodies. */
    for (const l of this.links) {
      if (t < l.from || t > l.to) continue;
      const b = this.where(f, byUnit, out, l.b, 'chest');
      const a = l.sky ? (b ? ([b[0], 0] as [number, number]) : null) : this.where(f, byUnit, out, l.a, l.aPart);
      if (!a || !b) continue;
      out.links.push({ x0: a[0], y0: a[1], x1: b[0], y1: b[1], p: clamp01((t - l.from) / Math.max(1, l.to - l.from)), fx: l.fx, flow: l.flow, id: this.tag(l), ...(l.aPart === 'hand' && !l.sky ? { hand: true } : {}), ...this.heightOf(f, l.b) });
    }
    this.links = this.links.filter((l) => l.to + 60 > t);

    /* Where every body stands now: what lasts on one follows it, and ends with it. */
    out.bodies = new Map();
    for (const [id] of byUnit) out.bodies.set(bodyKey({ unit: id }), this.feetOf(f, byUnit, out, { unit: id })!);
    for (let i = 0; i < f.foes.length; i++) out.bodies.set(bodyKey({ foe: i }), this.foeAt(f, i));

    /* The one-shots, on the bodies as they stand now. */
    for (const s of this.flashes) {
      if (t < s.at || t >= s.at + s.life) continue;
      const on = this.where(f, byUnit, out, s.on, s.part);
      if (!on) continue;
      // A charge's trail is drawn while the hero is on their run, not once they stand at the monster.
      const mate = 'unit' in s.on ? byUnit.get(s.on.unit)?.mate : undefined;
      if (s.fx.charge && s.kind === 'glow' && !(mate && this.places.get(mate)?.walking)) continue;
      // What lands on a member of the party faces where they do (a shell in front of them, the hands burning on them mirrored).
      const faces = s.left ?? (s.kind !== 'impact' && s.kind !== 'swing' && !!mate && !!out.acts.get(mate)?.left);
      const p = clamp01((t - s.at) / s.life);
      if (s.kind === 'return') {
        const to = s.toHand ? this.where(f, byUnit, out, s.toHand, 'hand') : null;
        if (to) out.flashes.push({ kind: 'return', x: on[0], y: on[1], x1: to[0], y1: to[1], p, fx: s.fx, id: this.tag(s) });
      } else {
        const at = s.target ? this.feetOf(f, byUnit, out, s.target) : null;
        out.flashes.push({
          kind: s.kind, x: on[0], y: on[1], ...(at ? { tx: at[0], tfeet: at[1] } : {}), p, fx: s.fx, id: this.tag(s),
          body: bodyKey(s.on), ...(s.target ? { tbody: bodyKey(s.target) } : {}),
          ...(s.foe ? { foe: true } : {}), ...(faces ? { left: true } : {}), ...(s.crit ? { crit: true } : {}), ...this.heightOf(f, s.target ?? s.on),
        });
      }
    }
    this.flashes = this.flashes.filter((s) => s.at + s.life + 60 > t);

    /* The areas. */
    for (const a of this.areas) {
      if (t < a.from || t > a.to) continue;
      let ar = this.areaOf(a, f, byUnit, out);
      if (ar && a.where !== 'self') {
        a.pin ??= { x: ar.x, feet: ar.feet, w: ar.w };
        ar = { ...ar, ...a.pin };
      }
      if (ar) out.areas.push({ ...ar, p: clamp01((t - a.from) / Math.max(1, a.to - a.from)), fx: a.fx, id: this.tag(a), held: a.held });
    }
    this.areas = this.areas.filter((a) => a.to + 60 > t);

    /* The lasting marks, on the bodies as they stand now: not on one that has fallen. */
    for (const [key, a] of this.auras) {
      if (a.until + 60 < t) {
        this.auras.delete(key);
        continue;
      }
      if (t < a.from || t >= a.until) continue;
      if (this.bodyDown(f, byUnit, a.on)) continue;
      const at = this.feetOf(f, byUnit, out, a.on);
      const who = 'unit' in a.on ? byUnit.get(a.on.unit)?.mate : undefined;
      if (at) out.auras!.push({ x: at[0], feet: at[1], fx: a.fx, id: this.tag(a), ...this.heightOf(f, a.on), ...(who && out.acts.get(who)?.left ? { left: true } : {}) });
    }
    /* The bodies that show a buff they hold. */
    for (const [key, v] of this.veils) if (v.until + VEIL_OUT_MS < t) this.veils.delete(key);
    const worn = this.veils.size ? new Map(veilsAt(this.veils.values(), t)) : new Map<Mate, Veil>();
    // A spirit of Redemption is drawn at half alpha, like a veil (a fight that is done has him lie as a fallen mate does).
    for (const m of this.spirits.keys()) if (this.spiritUp(m, t)) worn.set(m, { alpha: SPIRIT_ALPHA, shadow: false });
    if (worn.size) out.veils = worn;
    for (const [id, list] of this.actions) {
      const live = list.filter((a) => t <= a.until + 1000);
      if (live.length) this.actions.set(id, live);
      else this.actions.delete(id);
    }
    this.lastT = t;
    for (const m of this.struck) {
      const act = out.acts.get(m);
      if (act && act.pose !== 'walk') {
        this.seen.add(m);
        this.struck.delete(m);
      }
    }
    return out;
  }

  /** The stable id of a flight, link, flash or area (given the first time a frame shows it). */
  private tag(o: object): number {
    let n = this.tags.get(o);
    if (n === undefined) this.tags.set(o, (n = ++this.nextTag));
    return n;
  }

  /** A cast a hit delayed, or a channel it cut: the caster's pose ends where the engine now ends it, not where its record said. */
  private applyPushback(f: FightIn): void {
    if (!f.casting) return;
    for (const id of [...f.units.keys(), ...f.foeUnits.keys()]) {
      const c = f.casting(id);
      if (!c || c.until === c.start + c.full) continue;
      // (A heal over time's own heal is drawn only near its cast's landing: that moves too.)
      const noted = `${id}:${c.spell.id}`;
      if (this.recentCast.has(noted)) this.recentCast.set(noted, c.until);
      const foe = f.foeUnits.get(id);
      if (foe !== undefined) {
        const held = this.foeCast[foe];
        if (held && !held.shoot && held.from === c.start) held.to = c.until;
        continue;
      }
      const a = this.actions.get(id)?.findLast((x) => x.from === c.start);
      if (a) Object.assign(a, { land: c.until, fire: c.until, until: c.until + FLICK });
    }
  }

  private act(id: string, a: Action): void {
    const list = this.actions.get(id);
    if (list) list.push(a);
    else this.actions.set(id, [a]);
  }

  /** A body of the fight by a record's unit id. */
  private refOf(f: FightIn, id: string): Ref {
    const i = f.foeUnits.get(id);
    return i !== undefined ? { foe: i } : { unit: id };
  }

  /** Where a part of a body is this frame (canvas px), or null for a unit not in the party. */
  private where(f: FightIn, byUnit: ReadonlyMap<string, Fighter>, out: FightFrame, ref: Ref, part: Part): [number, number] | null {
    if ('foe' in ref) {
      const [x, feet] = this.foeAt(f, ref.foe);
      return part === 'hand' ? this.foeHand(f, ref.foe) : part === 'head' ? [x, feet - 22] : chest(x, feet);
    }
    const p = byUnit.get(ref.unit);
    if (!p) {
      const t = this.totems.get(ref.unit);
      return t ? [t[0], t[1] + (part === 'hand' || part === 'head' ? -TOTEM_TOP : -TOTEM_TOP / 2)] : null;
    }
    const act = out.acts.get(p.mate);
    const x = act?.x ?? p.home;
    if (part === 'hand') return p.hand ? [x + (act?.left ? -p.hand[0] : p.hand[0]), p.feet + p.hand[1]] : hand(x, p.feet, act?.left);
    return part === 'head' ? [x, p.feet - 22] : chest(x, p.feet);
  }

  /** `{ th }` for a monster the scene knows the height of (a spread into a frame's element), else nothing. */
  private heightOf(f: FightIn, ref: Ref): { th?: number } {
    const sheep = 'foe' in ref ? this.sheep[ref.foe] : null;
    const h = sheep ? f.morph?.height(sheep.display) : 'foe' in ref ? f.height?.(ref.foe) : undefined;
    return h === undefined ? {} : { th: h };
  }

  /** A body's middle and feet this frame (canvas px), or null for a unit not in the party. */
  private feetOf(f: FightIn, byUnit: ReadonlyMap<string, Fighter>, out: FightFrame, ref: Ref): [number, number] | null {
    if ('foe' in ref) return this.foeAt(f, ref.foe);
    const p = byUnit.get(ref.unit);
    if (p) return [out.acts.get(p.mate)?.x ?? p.home, p.feet];
    const t = this.totems.get(ref.unit);
    return t ? [t[0], t[1]] : null;
  }

  /** An area's middle, width and ground line this frame: around its caster, over the pack's living, over the party's. */
  private areaOf(a: AreaRec, f: FightIn, byUnit: ReadonlyMap<string, Fighter>, out: FightFrame): Pick<Area, 'x' | 'feet' | 'w' | 'hand' | 'toward'> | null {
    const over = (xs: number[], feet: number): Pick<Area, 'x' | 'feet' | 'w'> => ({
      x: xs.reduce((s, v) => s + v, 0) / xs.length,
      feet,
      w: Math.max(28, Math.max(...xs) - Math.min(...xs) + 24),
    });
    if (a.where === 'self' && a.ref) {
      const c = this.where(f, byUnit, out, a.ref, 'chest');
      if (!c) return null;
      const foe = 'foe' in a.ref;
      const self = { x: c[0], feet: 'foe' in a.ref ? this.foeAt(f, a.ref.foe)[1] : (byUnit.get(a.ref.unit)?.feet ?? this.totems.get(a.ref.unit)?.[1] ?? ARENA_FLOOR), w: a.fx.ground === 'glow' ? CONSECRATION_W : 56 };
      if (!a.fx.cone) return self;
      // A cone pours from the hand toward the other side: a monster's at the party's nearest member, a member's at the front foe.
      const hand = this.where(f, byUnit, out, a.ref, 'hand') ?? [c[0], c[1]];
      const xs = foe ? f.party.map((p) => out.acts.get(p.mate)?.x ?? p.home) : f.foes.length ? [this.foeAt(f, this.frontFoe())[0]] : [];
      const toward = xs.length ? (foe ? Math.max(...xs) : xs[0]) : c[0] + (foe ? -80 : 80);
      return { ...self, hand: [hand[0], hand[1]], toward };
    }
    if (a.where === 'foes') {
      if (!f.foes.length) return null;
      const front = this.frontFoe();
      const live = f.foes.map((_, i) => i).filter((i) => this.fell[i] < 0);
      return over((live.length ? live : [front]).map((i) => this.foeAt(f, i)[0]), f.foes[front][1]);
    }
    if (a.where === 'party' && f.party.length) {
      const standing = f.party.filter((p) => p.mate !== f.afk && !this.isDown(p.mate, f));
      const victim = a.ref && 'unit' in a.ref ? byUnit.get(a.ref.unit) : undefined;
      return over((standing.length ? standing : f.party).map((p) => out.acts.get(p.mate)?.x ?? p.home), victim?.feet ?? f.party[0].feet);
    }
    return null;
  }

  /** Remember a cast's end for the spell, what it triggers and the judgement it releases: their `gain` lands near it. */
  private noteCast(rec: CombatRecord, spell: SpellDef | undefined, land: number): void {
    const ids = [rec.spell, ...(spell?.triggers ?? [])];
    if (spell?.judgementSpell) ids.push(spell.judgementSpell);
    for (const id of ids) this.recentCast.set(`${rec.by}:${id}`, land);
  }

  private flash(fx: SpellFx, kind: Flash['kind'], at: number, life: number, on: Ref, part: Part, toHand?: Ref, target?: Ref, blow?: { foe?: boolean; left?: boolean; crit?: boolean }): void {
    this.flashes.push({ fx, kind, at, life, on, part, toHand, target, ...blow });
  }

  private area(fx: SpellFx, from: number, to: number, where: AreaRec['where'], key: string, ref?: Ref, held = false): void {
    // Several blows of one cast land at the same time: one area.
    if (this.areas.some((a) => a.key === key)) return;
    this.areas.push({ fx, from, to, where, ref, key, held });
  }

  /** Where a chain's next blow starts: the body the previous blow of the same spell, unit and time landed on. */
  private chainFrom(rec: CombatRecord, fx: SpellFx, to: Ref): Ref | undefined {
    if (!fx.chain) return undefined;
    const last = this.lastBlow;
    const origin = last && last.by === rec.by && last.spell === rec.spell && last.t === rec.t ? last.to : undefined;
    this.lastBlow = { by: rec.by, spell: rec.spell, t: rec.t, to };
    return origin;
  }

  /** What a channel draws over its length: the stream between two bodies, a rain on the other side, a glow on the caster. */
  private channel(rec: CombatRecord, fx: SpellFx, ms: number, who: Ref, to: Ref, foeCasts: boolean): void {
    const end = rec.t + ms;
    // Hunter (pet): Mend Pet has no beam in the client, the Heal's gold lands on the pet as the channel opens.
    if (fx.look === 'mend') return this.flash(fx, 'impact', rec.t + LAG_MS, 200, to, 'chest');
    if (fx.family === 'drain' || fx.family === 'stream') {
      this.links.push({ fx, flow: fx.family === 'drain' ? -1 : 1, from: rec.t, to: end, a: who, aPart: 'hand', b: to });
    } else if (fx.family === 'rain') this.area(fx, rec.t, end, foeCasts ? 'party' : 'foes', `${rec.by}:${rec.spell}:${rec.t}:rain`, to, true);
    else if (fx.family === 'buff') this.flash(fx, 'glow', rec.t, ms, who, 'chest');
  }

  /**
   * A transform's gain or fade (a spell with a `morph`: the Polymorph a mage lands, the Hex a witch doctor casts), on a monster or a member:
   * the change is queued for the moment its record lands on screen (a lag after the engine's), so the sheep appears with the cast and goes
   * with the break, not before. An end (a break by a blow, the spell running out) is marked by the cast's own landing puff, where it stands.
   */
  private noteMorph(rec: CombatRecord, f: FightIn, jump: boolean): void {
    if ((rec.kind !== 'gain' && rec.kind !== 'fade') || !rec.spell || !f.morph) return;
    const spell = f.spell(rec.spell);
    if (!spell?.morph) return;
    const foe = f.foeUnits.get(rec.to);
    const mate = f.units.get(rec.to);
    if (foe === undefined && !mate) return;
    const at = rec.t + LAG_MS;
    this.morphEv.push({ at, foe, mate, display: rec.kind === 'gain' ? f.morph.display(spell) : null });
    if (rec.kind === 'fade' && !(jump && at < f.t)) this.flash(spellFx(spell, rec, undefined, f.spell), 'landing', at, 500, this.refOf(f, rec.to), 'chest');
  }

  /**
   * A lasting mark begins at the landing of an aura's `gain` and ends at its `fade` (each a lag after the engine's record, like a blow):
   * a debuff on an enemy (a damage over time, a curse, a stun, a mark), a heal over time on an ally, the shell the client keeps on a
   * caster's body while an absorb holds (Ice Barrier's dome, Mana Shield's bubble: it ends at the fade, which the engine writes when the
   * absorb is spent, runs out or is recast). The other wards that absorb, a buff and a judgement's debuff (a hammer) keep their one-shot landing alone.
   */
  private noteAura(rec: CombatRecord, f: FightIn): void {
    if ((rec.kind !== 'gain' && rec.kind !== 'fade') || !rec.spell) return;
    const key = `${rec.to}:${rec.spell}`;
    let at = rec.t + LAG_MS;
    if (rec.kind === 'fade') {
      for (const k of [key, `${key}:stun`]) {
        const a = this.auras.get(k);
        if (a) a.until = Math.min(a.until, at);
      }
      const v = this.veils.get(key);
      if (v) v.until = Math.min(v.until, at);
      return;
    }
    const spell = f.spell(rec.spell);
    if (!spell) return;
    // (What a totem's spell puts on a body: its own gold held while a heal over time lasts; Earthbind's slow is the warrior's slowed ground, `slows`, held under each
    // foe for as long as the slow lasts, the one mechanism of Thunder Clap's.)
    const look = rec.by.startsWith('totem:') ? totemFx(spell) : undefined;
    const fx = look ? { ...spellFx(spell, rec, undefined, f.spell), totem: look, ...(look === 'bind' ? { slows: true } : {}) } : spellFx(spell, rec, undefined, f.spell);
    // (Hunter (shots): what a shot holds on its target begins as its missile lands.)
    if (fx.family === 'shot') {
      const lands = this.shotLand.get(`${rec.by}>${rec.to}`);
      if (lands !== undefined && lands > at && lands - at < 4000) at = lands;
    }
    // A buff the body itself shows (Fade, Shadowform): the member's body is drawn as it says from the landing to the fade.
    const mate = f.units.get(rec.to);
    if (fx.veil && mate) this.veils.set(key, { kind: fx.veil, mate, from: at, until: Infinity });
    // A blow that stuns on top of what it deals (Cheap Shot, Bash) holds the stun swirl beside its own marks: it has a mark of its own, under its own key.
    if (stuns(spell) && !(fx.family === 'afflict' && fx.mark === 'stun')) this.auras.set(`${key}:stun`, { fx: { family: 'afflict', school: fx.school, flightMs: 0, mark: 'stun' }, from: at, until: Infinity, on: this.refOf(f, rec.to) });
    // (What holds a loop is `holds`, the shaman's Lightning Shield's orbs among them, and the warrior's `holdsAura`: a slow round a burst, Sunder's cracks,
    // Last Stand's flush, the rages' red hands; a paladin's own aura holds its pulse of runes under its bearer only, the party's other members get the
    // one-shot when it goes up.)
    // (A transform is no mark over the head: the victim is drawn as the creature it names, `noteMorph`.)
    if (!holds(fx) && !holdsAura(fx) && !(fx.aura && rec.by === rec.to)) return;
    // A shell already held on the body (a second effect of the spell gains too) keeps going; a recast writes its fade first.
    // (A frost state too: Ice Block gains three auras, a root renewed on a body that is still frozen gains again with no fade between.)
    if ((heldShell(fx) || frostState(fx) || rootState(fx) || heldBuff(fx)) && this.auras.get(key)?.until === Infinity) return;
    this.auras.set(key, { fx, from: at, until: Infinity, on: this.refOf(f, rec.to) });
  }

  /** Has the body a mark sits on fallen (a monster killed, a member down)? */
  private bodyDown(f: FightIn, byUnit: ReadonlyMap<string, Fighter>, on: Ref): boolean {
    if ('foe' in on) return this.fell[on.foe] >= 0;
    const p = byUnit.get(on.unit);
    return !!p && this.isDown(p.mate, f);
  }

  /**
   * The transforms due by now take hold or let go, and every sheep takes its step in the wander: a monster's x gets its offset (so the
   * blows, the numbers and the effects find it where it is drawn), its legs the ground covered. A monster that was swinging or casting
   * when it changed loses that gesture.
   */
  private applyMorph(f: FightIn): void {
    const t = f.t;
    if (this.morphEv.length) {
      const keep: MorphEv[] = [];
      for (const e of this.morphEv) {
        if (e.at > t) { keep.push(e); continue; }
        if (e.foe !== undefined) {
          if (e.display === null) this.sheep[e.foe] = null;
          else if (this.sheep[e.foe]) this.sheep[e.foe]!.display = e.display;
          else {
            this.sheep[e.foe] = { display: e.display, since: e.at, path: 0, sway: 0, right: e.foe % 2 === 0 };
            this.foeCast[e.foe] = null;
            this.foeActs[e.foe] = null;
          }
        } else if (e.mate) {
          if (e.display === null) this.mateSheep.delete(e.mate);
          else if (this.mateSheep.has(e.mate)) this.mateSheep.get(e.mate)!.display = e.display;
          else this.mateSheep.set(e.mate, { display: e.display, since: e.at, path: 0, sway: 0, right: true });
        }
      }
      this.morphEv = keep;
    }
    const step = (s: Sheep, slot: number): void => {
      const sway = swayOf(slot, t - s.since);
      if (sway !== s.sway) s.right = sway > s.sway;
      s.path += Math.abs(sway - s.sway);
      s.sway = sway;
    };
    for (let i = 0; i < this.sheep.length; i++) {
      const s = this.sheep[i];
      if (!s || this.fell[i] >= 0) continue;
      step(s, i);
      this.fx[i] += s.sway;
    }
    f.party.forEach((p, k) => {
      const s = this.mateSheep.get(p.mate);
      if (s) step(s, k);
    });
  }

  /** A record has just been read: its wind-up begins (its blow lands at `due`). */
  private arrive(rec: CombatRecord, f: FightIn, byUnit: ReadonlyMap<string, Fighter>, out: FightFrame, jump: boolean): void {
    // A totem's own action (its Attack leaves it at the record's time, a heal or a mana tick lands with its number) lights it.
    if (rec.by.startsWith('totem:') && rec.kind !== 'fade') this.pulses.set(rec.by, BLOWS.has(rec.kind) ? rec.t : rec.t + LAG_MS);
    // A monster's flee stops its cast and its swing: the walk row takes over (placeFoes runs it from the engine's mode).
    if (rec.kind === 'flee') {
      const fi = f.foeUnits.get(rec.by);
      if (fi !== undefined) {
        this.foeCast[fi] = null;
        this.foeActs[fi] = null;
      }
      return;
    }
    this.noteMorph(rec, f, jump);
    this.noteAura(rec, f);
    if (SILENT.has(rec.kind)) return;
    const by = byUnit.get(rec.by);
    const spell = rec.spell ? f.spell(rec.spell) : undefined;
    const heal = rec.kind === 'heal';
    const foe = f.foeUnits.get(rec.by);
    // A monster's spell the world doesn't hold keeps the missile it always had.
    const base =
      foe !== undefined && rec.spell && !spell && rec.school !== 'physical'
        ? ({ family: 'bolt', school: rec.school as School, flightMs: 250, shape: 'orb' } as SpellFx)
        : spellFx(spell, rec, by?.spec, f.spell);
    const who = this.refOf(f, rec.by);
    const to = this.refOf(f, rec.to);
    // A missile with a speed flies its distance (FLIGHT_PX_PER_YD): it leaves the hand when it always did and lands when it gets there.
    const flight = this.flightOf(rec, base, spell, f, byUnit, out, who, to);
    // (A totem's own record: what the totem does on screen, read off the spell, render/spell-fx.ts totemFx.)
    const look = rec.by.startsWith('totem:') ? totemFx(spell) : undefined;
    const fx = { ...(flight === null ? base : { ...base, flightMs: flight }), ...(look ? { totem: look } : {}) };
    const due = rec.t + LAG_MS + (flight === null ? 0 : flight - base.flightMs);
    // The caster's gesture ends where it always did (the lag), not with a long flight: the hands drop once the missile is away.
    const gestureEnd = rec.t + LAG_MS;
    if (fx.family === 'shot' && flight !== null) this.shotLand.set(`${rec.by}>${rec.to}`, due);
    // Feign Death: the caster lies down from its landing (their death animation); any action of theirs after it gets them up.
    if (fx.look === 'feign' && rec.kind === 'cast' && by) this.feigns.set(rec.by, { from: due, until: due + FEIGN_MS });
    else {
      const feign = this.feigns.get(rec.by);
      if (feign && rec.t >= feign.from && (BLOWS.has(rec.kind) || rec.kind === 'cast')) feign.until = Math.min(feign.until, rec.t);
    }
    // A gain and an interrupt put nothing on the bars: they only draw.
    const quiet = rec.kind === 'gain' || rec.kind === 'interrupt';
    if (!quiet) this.queue.push({ rec, due: this.landingOf(rec, due) });
    // A long jump: nothing of the picture of the past plays (the landing keeps the state).
    if (jump && due < f.t) return;
    if (rec.by === 'hero' || f.units.get(rec.by)?.me) {
      const slot = rec.spell ? f.slotOf(rec.spell) : null;
      if (slot !== null && (rec.kind === 'cast' || BLOWS.has(rec.kind) || rec.kind === 'heal') && !out.presses.includes(slot)) out.presses.push(slot);
    }
    if (rec.kind === 'gain' && fx.totem && fx.totem !== 'magma' && fx.totem !== 'nova') {
      // A totem's aura landing on the party (gold, blue, Mana Tide's whirl); its slow on a foe's feet is the held slowed ground alone (`noteAura`), no landing.
      if (fx.totem !== 'bind') this.flash(fx, 'landing', due, 500, to, 'chest');
      return;
    }
    if (rec.kind === 'gain') {
      // The landing of a cast: a debuff on its victim, a ward or a buff on whoever receives it.
      const cast = this.recentCast.get(`${rec.by}:${rec.spell}`);
      // (Hunter (stings): Scorpid Sting's violet gathering lands on its victim's feet with the aura, the missile having flown.)
      // (The Roar's debuff on each monster lands its mark, though the spell itself is a shout round the caster; a shout's fear lands on each body it frightens:
      // Psychic Scream's; an ability of the weapon that puts an aura on its target and deals nothing, the rogue's Kidney Shot or Rupture, lands with the aura: it has no blow;
      // a shout that weakens marks each enemy a moment after its waves reach them; an aura-only blow of the warrior's, Sunder, Disarm, Concussion Blow, lands its impact with
      // the aura; Battle Shout's wave is the caster's alone, none on each ally it reaches.)
      const auraBlow = fx.family === 'slash' && !!fx.blow && !spell?.effects.some((e) => e.kind === 'damage' || e.kind === 'weapon');
      // (Hunter, aspects: Quick Shots, the Hawk's proc, has no cast of its own: the magic release leaves both hands as it is gained. Trueshot Aura's ring is the caster's alone, below.)
      if (fx.look === 'quickshots') this.flash(fx, 'release', due, 150, to, 'hand');
      const lands = fx.family === 'afflict' || fx.family === 'ward' || (fx.family === 'buff' && !fx.rally && fx.look !== 'trueshot') || fx.look === 'roar' || fx.mark === 'fear' || (fx.family === 'slash' && !!fx.look) || !!fx.shoutMark || auraBlow || fx.sting === 'scorpid';
      if (cast !== undefined && Math.abs(rec.t - cast) <= 300 && lands) {
        // (A shot's landing, Scorpid Sting's gathering, waits for its missile: the cast flew it, below.)
        const shot = fx.family === 'shot' ? this.shotLand.get(`${rec.by}>${rec.to}`) : undefined;
        const at = shot !== undefined && shot > due && shot - due < 4000 ? shot : due;
        this.flash(fx, 'landing', fx.shoutMark && fx.look !== 'roar' ? at + SHOUT_MARK_MS : at, 500, to, 'chest');
        // Dark Pact draws on the caster's pet as much as on the caster: its burning spirit plays on both.
        if (fx.tap === 'pact') {
          const owner = f.units.get(rec.by);
          const pet = owner && [...f.units].find(([id, m]) => m.pet && m.owner === owner.name && byUnit.has(id));
          if (pet) this.flash(fx, 'landing', due, 500, this.refOf(f, pet[0]), 'chest');
        }
      }
      // (Hunter (stings): a sting deals nothing at once, so no blow record flies its missile: the cast flies it, as every shot that deals nothing (the shots' rule, below).)
      return;
    }
    if (rec.kind === 'interrupt') {
      // (The record's spell is the cut one, its school the interrupt's own: an arcane one is Counterspell's rune rings, spell-fx.ts `counter`.)
      this.flash(rec.school === 'arcane' ? { ...fx, counter: true } : fx, 'star', due, 250, to, 'head');
      // An interrupted monster's cast ends where the interrupt landed.
      const hit = f.foeUnits.get(rec.to);
      const held = hit === undefined ? null : this.foeCast[hit];
      if (hit !== undefined && held) this.foeCast[hit] = rec.t <= held.from ? null : { ...held, to: Math.min(held.to, rec.t) };
      return;
    }
    if (foe !== undefined) {
      if (rec.kind === 'fall' || rec.kind === 'kill') return;
      // What it does with its body: a timed cast holds the cast row to its landing; an instant shot flicks the shoot row, another
      // spell the cast row; a white swing or a blow of a weapon is the lunge on the attack row.
      const style = rec.spell ? styleOf(fx) : null;
      const chan = rec.kind === 'cast' ? (spell?.channelMs ?? 0) : 0;
      const ms = rec.kind === 'cast' ? chan || spell?.castMs || 0 : 0;
      const held = this.foeCast[foe];
      if (rec.kind === 'cast' && ms > 0) this.foeCast[foe] = { from: rec.t, to: rec.t + ms, shoot: false };
      else if (style === 'shoot' || style === 'cast' || style === 'heal') {
        // The landing of a timed cast is the end of its row, not a new gesture.
        if (!(held && !held.shoot && held.to >= rec.t - 1 && held.to - held.from > CAST_FLICK)) this.foeCast[foe] = { from: rec.t, to: rec.t + (style === 'shoot' ? SHOOT_FLICK : CAST_FLICK), shoot: style === 'shoot' };
      } else this.foeActs[foe] = { from: rec.t, land: due };
      if (rec.kind === 'cast') {
        this.noteCast(rec, spell, ms > 0 ? rec.t + ms : rec.t + FLICK);
        if (chan > 0 && f.units.get(rec.to)) this.channel(rec, fx, chan, who, to, true);
        return;
      }
      // A monster's spell flies, or strikes its victim; its white swings stay the lunge.
      if (rec.spell && f.units.get(rec.to) && (BLOWS.has(rec.kind) || rec.kind in WORD)) {
        if (fx.family === 'bolt' || fx.family === 'shot') this.flights.push({ fx, from: due - fx.flightMs, land: due, by: rec.by, toFoe: 0, toUnit: rec.to });
        else if (fx.family === 'rain' && BLOWS.has(rec.kind) && !(spell?.channelMs && spell.channelMs > 0)) this.area(fx, due - 60, due + 700, 'party', `${rec.by}:${rec.spell}:${rec.t}`, to);
        else if (BLOWS.has(rec.kind) && fx.family !== 'slash' && fx.family !== 'none') this.flash(fx, 'impact', due, 200, to, 'chest');
      }
      // A monster's weapon blow, its white swing or a spell's: the smear in front of it, the hit on the body it strikes.
      if (fx.family === 'slash' && f.units.get(rec.to)) {
        const left = this.leftward(f, byUnit, who, to);
        if (BLOWS.has(rec.kind) || rec.kind in WORD) this.flash(fx, 'swing', due - 80, 140, who, 'chest', undefined, undefined, { foe: true, left });
        if (BLOWS.has(rec.kind)) this.flash(fx, 'impact', due, 200, to, 'chest', undefined, fx.look === 'command' ? who : undefined, { foe: true, left, crit: rec.kind === 'crit' });
      }
      return;
    }
    const post = this.totems.get(rec.by);
    if (post) {
      // A totem's Attack (Searing's pulse) flies from its top to the monster as a small bolt; its heals, its mana and its end are numbers alone.
      const toFoe = f.foeUnits.get(rec.to);
      // (An enemy's totem strikes the party: no monster at the end of its bolt.)
      if ((toFoe !== undefined || f.units.get(rec.to)) && BLOWS.has(rec.kind) && (fx.family === 'bolt' || fx.family === 'strike')) {
        const bolt: SpellFx = fx.family === 'bolt' ? fx : { ...fx, family: 'bolt', flightMs: 250, shape: 'orb' };
        this.flights.push({ fx: bolt, from: due - bolt.flightMs, land: due, by: rec.by, toFoe: toFoe ?? 0, toUnit: rec.to });
      }
      // A totem's burn round itself: Fire Nova's blast rings out from its foot (one for all the blows of the pulse), Magma's burst lands on each foe it reaches.
      if (BLOWS.has(rec.kind) && (fx.totem === 'nova' || fx.totem === 'magma')) {
        if (fx.totem === 'nova') this.area(fx, due - 60, due + 200, 'self', `${rec.by}:${rec.spell}:${rec.t}`, who);
        this.flash(fx, 'impact', due, 200, to, 'chest');
      }
      return;
    }
    if (!by) return;
    if (rec.kind === 'cast') {
      // A timed cast is drawn from its start to its end (a channel over its length); an instant one flickers.
      const chan = spell?.channelMs ?? 0;
      const ms = chan || spell?.castMs || 0;
      const land = ms > 0 ? rec.t + ms : rec.t + FLICK;
      this.noteCast(rec, spell, land);
      if (spell?.effects.some((e) => e.kind === 'resurrect')) {
        const body = f.units.get(rec.to);
        if (body) this.rezzing.set(body, land);
      }
      const style = styleOf(fx);
      // The several totems a shaman plants at the pull are one gesture: one pose, one glow.
      const drop = spell?.effects.some((e) => e.kind === 'summon' && e.what === 'totem');
      if (drop) {
        const key = `${rec.by}:${rec.t}`;
        if (this.dropped.has(key)) return;
        this.dropped.add(key);
      }
      if (style) this.act(rec.by, { style, from: rec.t, land, until: land + (ms > 0 ? FLICK : 60), fire: land, fx });
      if (chan > 0) this.channel(rec, fx, chan, who, to, false);
      else {
        // An instant spell that deals nothing itself (a taunt, Growl) has no blow record to draw its flash.
        const deals = !!spell && spell.effects.some((e) => e.kind === 'damage' || e.kind === 'weapon');
        if (ms === 0 && !deals && fx.family === 'strike') this.flash(fx, 'impact', due, 200, to, 'chest');
        // (Hunter (shots): a shot that deals nothing (Tranquilizing Shot, Concussive Shot, a sting) has no blow record either: its missile leaves as the shot flicks and
        // flies its distance at the spell's speed, landing on the monster it was loosed at.)
        const foeTo = f.foeUnits.get(rec.to);
        if (ms === 0 && !deals && fx.family === 'shot' && foeTo !== undefined) {
          const a = this.where(f, byUnit, out, who, 'hand');
          const b = this.where(f, byUnit, out, to, 'chest');
          const speed = spell?.speed ?? 0;
          const flight = speed > 0 && a && b ? Math.max(flightMsOf(b[0] - a[0], speed), fx.shape === 'hammer' ? HAMMER_FLIGHT_MS : 0) : fx.flightMs;
          this.flights.push({ fx: { ...fx, flightMs: flight }, from: land, land: land + flight, by: rec.by, toFoe: foeTo, toUnit: rec.to });
          this.shotLand.set(`${rec.by}>${rec.to}`, land + flight);
        }
        // A taunt is a shout at the monster and a fan of spikes over the caster's own head, as the client has it.
        if (ms === 0 && !deals && fx.family === 'strike' && fx.taunt) this.flash(fx, 'landing', due, 200, who, 'chest');
        // A stance taken in the fight, a battle shout's waves, a run at the target: the caster's own picture.
        // (Bestial Wrath's skull is the pet's alone, the owner, 2026-11-25: it lands with the aura, not with the cast.)
        if (fx.stance || fx.rally || fx.look === 'trueshot') this.flash(fx, 'landing', due, 500, who, 'chest');
        if (fx.charge) this.flash(fx, 'glow', rec.t, APPROACH + 600, who, 'chest', undefined, undefined, { left: this.leftward(f, byUnit, who, to) });
        // (Consecration is the caster's own ground, a wide one, not the pack's: the holy glow area is `self`.)
        else if (ms === 0 && !deals && fx.family === 'rain') this.area(fx, due - 60, due + 900, fx.ground === 'glow' && fx.school === 'holy' ? 'self' : 'foes', `${rec.by}:${rec.spell}:${rec.t}`, fx.ground === 'glow' && fx.school === 'holy' ? who : to);
        else if (ms === 0 && !deals && fx.family === 'nova') this.area(fx, due - 60, due + 200, 'self', `${rec.by}:${rec.spell}:${rec.t}`, who);
        // (A judgement lights the paladin's own chest as it leaves, Consecration gathers at the feet: they have no blow of their own to carry it.)
        if (fx.family === 'afflict' || fx.family === 'buff' || fx.family === 'ward' || (fx.family === 'strike' && fx.look === 'judgement') || (fx.family === 'rain' && fx.ground === 'glow')) this.flash(fx, 'release', land, 150, who, 'hand', undefined, to);
        // A heal for the whole party opens its sunburst round the caster as the cast ends (Prayer of Healing); the showers land on each member with their heals.
        if (fx.family === 'heal' && fx.mass) this.flash(fx, 'landing', land, 500, who, 'chest');
        else if (fx.family === 'slash' && fx.look) {
          // A weapon ability the client dresses on its caster (the rogue's hands and feet): the release on the body, which faces its target.
          this.flash(fx, 'release', land, 150, who, 'chest', undefined, to, { left: this.leftward(f, byUnit, who, to) });
          // Feint has no blow and no aura: it lands on its target as a blow would.
          if (fx.look === 'feint') this.flash(fx, 'impact', due, 200, to, 'chest');
        }
      }
      return;
    }
    // A tick of Blizzard drops the client's ice on the body it strikes, the one tick of a damage over time that draws something.
    if (rec.kind === 'periodic' && iceStorm(fx)) {
      this.flash(fx, 'impact', due, 200, to, 'chest');
      return;
    }
    // A tick of a damage over time is no swing of its own.
    if (!(BLOWS.has(rec.kind) || heal || rec.kind in WORD)) return;
    // Tranquility's pulse glints on each ally it heals (the client's per-target model), though the druid holds the channel and doesn't flick.
    if (heal && fx.look === 'tranquility') {
      this.flash(fx, 'impact', due, 200, to, 'chest');
      return;
    }
    // A leech's or a hot's heal is its number alone: the warlock doesn't flick into the heal pose every second.
    if (heal && fx.family !== 'heal') return;
    // (So is a tick of Regrowth's heal over time: only the heal that lands with the cast is drawn.)
    if (heal && fx.hot) {
      const cast = this.recentCast.get(`${rec.by}:${rec.spell}`);
      if (cast === undefined || Math.abs(rec.t - cast) > 300) return;
    }
    const style = styleOf(fx);
    if (style) this.act(rec.by, { style, from: rec.t, land: due, until: Math.min(due, gestureEnd) + (style === 'melee' ? STRIKE_MS : FLICK), fire: due - fx.flightMs, fx });
    const origin = this.chainFrom(rec, fx, to);
    if (heal) {
      if (fx.aoe) this.flash(fx, 'glow', due, 300, to, 'chest');
      else if (rec.by !== rec.to) this.links.push({ fx, flow: 1, from: rec.t, to: due, a: origin ?? who, aPart: origin ? 'chest' : 'hand', b: to });
      return;
    }
    const blow = BLOWS.has(rec.kind);
    switch (fx.family) {
      case 'bolt':
      case 'shot':
        this.flights.push({ fx, from: due - fx.flightMs, land: due, by: rec.by, toFoe: f.foeUnits.get(rec.to) ?? 0, toUnit: rec.to, origin });
        if (blow && fx.leech) this.flash(fx, 'return', due, 250, to, 'chest', who);
        break;
      case 'strike':
        this.flash(fx, 'release', rec.t, 150, who, 'hand', undefined, to);
        if (blow) this.flash(fx, 'impact', due, 200, to, 'chest');
        break;
      case 'lightning':
        if (!blow) break;
        this.links.push({ fx, flow: 1, from: due - 100, to: due, a: origin ?? who, aPart: origin ? 'chest' : 'hand', b: to });
        this.flash(fx, 'impact', due, 200, to, 'chest');
        break;
      case 'sky':
        if (!blow) break;
        this.links.push({ fx, flow: 1, from: due - 150, to: due, a: who, aPart: 'hand', b: to, sky: true });
        // (The Balance's own models also have a release at the hand: Moonfire's, Starfire's.)
        if (fx.look) this.flash(fx, 'release', due - 150, 150, who, 'hand', undefined, to);
        this.flash(fx, 'impact', due, 200, to, 'chest');
        break;
      case 'nova':
        this.area(fx, due - 60, due + 200, 'self', `${rec.by}:${rec.spell}:${rec.t}`, who);
        // The holy dome flashes each body it strikes; the Whirlwind's and Thunder Clap's blows each land on a body of their own; Arcane Explosion
        // strikes each body with its own rune circle, as the client plays its impact on every target, and Blast Wave its embers.
        if (blow && (fx.dome || fx.whirl || fx.thunder || arcaneBurst(fx) || blastWave(fx))) this.flash(fx, 'impact', due, 200, to, 'chest');
        break;
      case 'rain':
        // A rain that isn't a channel (Flamestrike): its blows land together, one area over the pack. A channel's ticks start none:
        // the cast's held area is the one storm.
        if (blow && !(spell?.channelMs && spell.channelMs > 0)) this.area(fx, due - 60, due + 700, 'foes', `${rec.by}:${rec.spell}:${rec.t}`, to);
        break;
      case 'proc':
        if (blow) this.flash(fx, 'impact', due, 200, to, 'chest');
        break;
      case 'slash': {
        // The striker's smear as the blow lands, the hit on the body it strikes.
        const left = this.leftward(f, byUnit, who, to);
        this.flash(fx, 'swing', due - 20, 140, who, 'chest', undefined, to, { left });
        // Seal of Command's strike marks the one who strikes as well as the one struck (the client plays its impact on both chests).
        if (blow) this.flash(fx, 'impact', due, 200, to, 'chest', undefined, fx.look === 'command' ? who : undefined, { left, crit: rec.kind === 'crit' });
        break;
      }
      default:
        break;
    }
  }

  /** A record's blow lands: its number, its flash, a kill, a fall. */
  private land(q: Pending, f: FightIn, out: FightFrame, byUnit: ReadonlyMap<string, Fighter>, jump: boolean): void {
    const rec = q.rec;
    const t = f.t;
    const stale = jump && q.due < t - 600;
    const school = rec.school as School;
    const foeIx = f.foeUnits.get(rec.to);
    const toMate = f.units.get(rec.to) ?? null;
    const byMate = f.units.get(rec.by) ?? null;
    if (byMate && !this.seen.has(byMate) && (rec.kind === 'cast' || BLOWS.has(rec.kind))) this.struck.add(byMate);
    const byFoe = f.foeUnits.get(rec.by);
    if (byFoe !== undefined && (rec.kind === 'cast' || BLOWS.has(rec.kind))) this.foeSeen.add(byFoe);
    const look = spellFx(rec.spell ? f.spell(rec.spell) : undefined, rec, byUnit.get(rec.by)?.spec, f.spell);
    if (rec.kind === 'kill') {
      const i = foeIx;
      if (i !== undefined && this.fell[i] < 0) {
        this.fell[i] = q.due;
        // The blow that brought it down is the last impact on it this frame.
        for (let k = out.impacts.length - 1; k >= 0; k--) {
          const b = out.impacts[k];
          if (b.to === null && b.kind === 'hit' && Math.abs(b.x - (this.fx[i] ?? -999)) < 2) {
            b.kill = true;
            b.power = f.big ? 3 : 2;
            break;
          }
        }
      }
      return;
    }
    if (rec.kind === 'fall') {
      if (toMate) {
        this.fallen.add(toMate);
        if (!this.downAt.has(toMate)) this.downAt.set(toMate, q.due);
      }
      return;
    }
    // A Soulstone's holder has fallen: the rez's light on the body until they stand (`amount`: the wait).
    if (rec.kind === 'stone') {
      if (toMate) this.rezzing.set(toMate, rec.t + (rec.amount ?? 0));
      return;
    }
    // A priest with Spirit of Redemption: he stands (translucent) in place of his fall for `amount` ms, then lies as a fallen mate does.
    if (rec.kind === 'spirit') {
      if (toMate) {
        this.spirits.set(toMate, rec.t + (rec.amount ?? 0));
        this.fallen.delete(toMate);
        this.downAt.delete(toMate);
      }
      return;
    }
    if (rec.kind === 'spiritEnd') {
      if (toMate) {
        this.spirits.delete(toMate);
        this.fallen.add(toMate);
        this.downAt.set(toMate, q.due);
      }
      return;
    }
    // A battle rez has landed, or a Soulstone's holder stands: the body stands (its bars and blows read the engine's unit again).
    if (rec.kind === 'rez') {
      if (toMate) {
        this.fallen.delete(toMate);
        this.downAt.delete(toMate);
      }
      return;
    }
    if (stale) return;
    const word = WORD[rec.kind];
    const blow = BLOWS.has(rec.kind) && (rec.amount ?? 0) > 0;
    // Who is struck or healed, and where the number pops.
    if (foeIx !== undefined) {
      const [fx, ff] = this.foeAt(f, foeIx);
      const x = fx;
      const y = ff - 18;
      if (word && !blow && rec.kind !== 'heal') {
        out.impacts.push({ kind: 'word', amount: 0, crit: false, kill: false, x, y, school, fx: look, by: byMate, to: null, slot: null, power: 0, word });
        return;
      }
      if (blow || rec.kind === 'periodic') {
        // A raid's crowd strikes it all the time: only the group's blows flash it, or it would stay white.
        if (byUnit.get(rec.by)?.crowd === undefined) this.foeFlash[foeIx] = q.due;
        const crit = rec.kind === 'crit';
        out.impacts.push({ kind: 'hit', amount: rec.amount ?? 0, crit, kill: false, x, y, school, fx: look, by: byMate, to: null, slot: null, power: crit ? 1 : 0, tick: rec.kind === 'periodic' });
      }
      return;
    }
    if (!toMate) return;
    const p = byUnit.get(rec.to);
    const [cx, cy] = chest(this.actionX(p), p?.feet ?? ARENA_FLOOR);
    const max = f.hp(rec.to)?.max ?? 100;
    if (rec.kind === 'heal') {
      if ((rec.amount ?? 0) > 0) out.impacts.push({ kind: 'heal', amount: rec.amount ?? 0, crit: false, kill: false, x: cx, y: cy - 14, school, fx: look, by: byMate, to: toMate, slot: null, power: 0 });
      return;
    }
    if (word && !blow) {
      out.impacts.push({ kind: 'word', amount: 0, crit: false, kill: false, x: cx, y: cy - 12, school, fx: look, by: byMate, to: toMate, slot: null, power: 0, word });
      return;
    }
    if (blow || rec.kind === 'periodic') {
      this.memoOf(toMate).flash = q.due;
      const amount = rec.amount ?? 0;
      out.impacts.push({ kind: 'taken', amount, crit: rec.kind === 'crit', kill: false, x: cx, y: cy - 12, school, fx: look, by: null, to: toMate, slot: null, power: amount / max >= 0.12 ? 1 : 0, tick: rec.kind === 'periodic' });
    }
  }

  /** Where a body stood on the frame last played (x), or null for a unit not in the party. */
  private xOf(f: FightIn, byUnit: ReadonlyMap<string, Fighter>, r: Ref): number | null {
    if ('foe' in r) return this.foeAt(f, r.foe)[0];
    const p = byUnit.get(r.unit);
    return p ? this.actionX(p) : null;
  }

  /** Whether a blow from `a` to `b` goes leftward (a monster's, unless its victim stands to its right). */
  private leftward(f: FightIn, byUnit: ReadonlyMap<string, Fighter>, a: Ref, b: Ref): boolean {
    const xa = this.xOf(f, byUnit, a);
    const xb = this.xOf(f, byUnit, b);
    return xa === null || xb === null || xa === xb ? 'foe' in a : xb < xa;
  }

  /** Whether a member standing at `x` faces left: the monster they are after (else the one in front) stands to their left. */
  private facesLeft(f: FightIn, m: Mate, x: number): boolean {
    const fx = this.fx[this.ownFoe(f, m)];
    return fx !== undefined && fx < x;
  }

  /** Whether a standing monster at `x` faces right: its victim stands to its right (it went past them to another). */
  private victimRight(f: FightIn, byUnit: ReadonlyMap<string, Fighter>, foeUnit: string | undefined, x: number): boolean {
    const vid = foeUnit ? f.victim?.(foeUnit) : null;
    const v = vid ? byUnit.get(vid) : undefined;
    if (!v) {
      const post = vid ? this.totems.get(vid) : undefined;
      return !!post && post[0] > x;
    }
    return (this.places.get(v.mate)?.x ?? v.home) > x;
  }

  /** A monster's hand (where its spell leaves): in front of it, the side it faces. */
  private foeHand(f: FightIn, i: number): [number, number] {
    const [x, feet] = this.foeAt(f, i);
    return [x + (this.foeRight[i] ? 6 : -6), feet - 12];
  }

  /** A monster's place this frame: its current x over its spot's feet (the first one's when `i` is out of range). */
  private foeAt(f: FightIn, i: number): [number, number] {
    const k = f.foes[i] ? i : 0;
    return f.foes[k] ? [this.fx[k] ?? f.foes[k][0], f.foes[k][1]] : [0, 0];
  }

  /** Where a party member stands this frame (their act's x, else home). */
  private actionX(p: Fighter | undefined): number {
    return p ? (this.places.get(p.mate)?.x ?? p.home) : CENTER_X;
  }
}
