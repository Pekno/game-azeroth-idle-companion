import { classColor } from '../content/index.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { flyerOf } from '../sim/mount.ts';
import { clamp } from '../sim/text.ts';
import type { Mate } from '../sim/types.ts';
import { drawActor, guildPlate, headTop, specOf, type ActorSpec, type Plate } from './actor.ts';
import type { Pose } from './body.ts';
import { flyerShadow } from './flight.ts';
import {
  drawStreet, FEET, heroSpot, landX, lineX, LINE_FEET, MAX_DT, NIGHT, OX_MIN, shadow, smooth, stageOx, walkTown,
  stride, TOWN_STRIDE, townBeasts, townOf, townPeople, townPets, type Layer, type TownStage, type Yard,
} from './inn-scene.ts';
import { dither, heroArrow, W, type Ctx2D } from './pixel.ts';
import { frameByTime } from './clock.ts';
import { riderClip, riderSheetSprite, type SteedPose } from './sheet.ts';
import type { TownLayout } from './town-style.ts';
import { strideOf, STRIDE_PX } from './walk.ts';

/*
 * The flight's two Town legs (sim/zone.ts travelLeg), on the night's street (render/inn-scene.ts), drawn from the leg's
 * progress `p` alone (the sim runs on through them):
 * - `town`, the departure: the group lands by hearthstone at the inn's door, walks east to the flight master at the
 *   perch (the street scrolling with it), talks to them a moment (the names on), climbs onto the side's flyers (the
 *   hero on the perch's own, the companion on the second) and lifts off east, out of the picture;
 * - `land`, the arrival, on the new zone's street: the flyers glide in from the west down to the perch, the group gets
 *   off and walks west to the inn's door; there the sim opens the Town window (at flight.shopAt, `p` frozen while it is
 *   open) and, as at night, the hero walks to whoever's tab is open in real time (TownView, the e2e's stage); once it
 *   shuts, everyone walks out east toward the hunting grounds (the `back` leg, the zone's road, follows).
 * View state only: TownView is written every frame, so the night and the window's walk start where this leaves it.
 */

const F = CONFIG.zone.flight;
/** The arrival's window opens here (the sim waits). */
const SHOP_AT = F.shopAt;
/** The departure's timeline (p): the walk to the flight master, the visit, up onto the flyers, the lift. */
const WALK = [0.12, 0.5] as const;
const VISIT = 0.5;
const BOARD = [0.6, 0.64] as const;
const LIFT = [0.66, 0.96] as const;
/** A departure on foot (no flight in the route): the walk east, out of the street. */
const OFF = [0.12, 0.92] as const;
/** The arrival's: the glide in, down off the flyers and the step, the walk to the inn's door (until SHOP_AT). */
const GLIDE = [0.04, 0.3] as const;
const DOWN = 0.36;
/**
 * How far the lift and the glide go (px): up, east, and where the glide comes from. The perch sits ≈ 97 px from the canvas's
 * east edge (the view ends on the street's end): the lift ends 43 px past that edge, the glide starts 53 px from the west one.
 */
const LIFT_H = 70;
const liftDx = (): number => W - 180;
const glideDx = (): number => W - 150;
const GLIDE_DY = 60;
/** The walk out after the arrival's window (px per game ms: the night's), and the view's way back to the inn (of p). */
const OUT_SPEED = 0.25;
const BACK_P = 0.08;

const span = (p: number, [a, b]: readonly [number, number]): number => clamp((p - a) / (b - a), 0, 1);
/** The wings' beat (the rider sheet's 4 `move` frames, `ms` each: the flyer's Fly clip), the second flyer half a beat behind; perched, they hover in the `idle` row (the perch's own clock: townBeasts). */
const flap = (now: number, k: number, ms: number): number => frameByTime(now, ms, k * 2);
const hover = (now: number, k: number, ms: number): number => frameByTime(now, ms, k);
/** Where the `k`th of the group stands to talk to the flight master, and whose flyer they ride (the hero the perch's own). */
const spotOf = (L: TownLayout, k: number): number => heroSpot(L, 'flight') - 16 * k;
const perchOf = (L: TownLayout, k: number): number => L.perchX - (L.perchX - L.perchX2) * k;
const feetOf = (k: number): number => LINE_FEET[k % LINE_FEET.length];

interface Walker {
  kind: 'walk';
  m: Mate;
  spec: ActorSpec;
  x: number;
  feet: number;
  pose: Pose;
  frame: number;
  left: boolean;
}
interface Rider {
  kind: 'ride';
  m: Mate;
  spec: ActorSpec;
  x: number;
  feet: number;
  pose: SteedPose;
  frame: number;
  left: boolean;
  /** The shadow under the flyer (its x and the ground's line under it, how dark). */
  shadow: { x: number; y: number; k: number };
}
type Member = Walker | Rider;

/**
 * The departure (`town`) or the arrival (`land`) at `p` of the leg, `order` the party as the zone scene lines it up.
 * Fills `v.plates` while the names show (the visit to the flight master, the arrival's window), and writes `v.town`.
 */
export function drawFlightTown(g: Ctx2D, game: Game, order: readonly Mate[], now: number, p: number, v: TownStage, leg: 'town' | 'land', yard: Yard, flown = true): void {
  v.fx.begin(now, 'flight');
  // The training dummy's fight plays on the arrival's street while the Town window is open (the yard steps the effects with it).
  const fight = leg === 'land' && yard.fighting(game, v.townTab);
  if (!fight) v.fx.step(null, []);
  const zoneId = game.zoneDef().id;
  const L = townOf(game, zoneId);
  /** The view's offset at the perch: the street's east end. */
  const OX_END = L.width - W;
  const T = v.town;
  const flyer = flyerOf(game).display;
  // The hero first: nearest the flight master, on the perch's own flyer, first in the line by the door.
  const party = [...order].sort((a, b) => Number(!!b.me) - Number(!!a.me));
  // A rider's clocks are its sheet's (a hero with none is skipped when drawn: any frame will do).
  const beat = (spec: ActorSpec, pose: SteedPose): number => (spec.sheet ? riderClip(spec.sheet.key, flyer, pose).ms : 1);
  const legs = (m: Mate, walked: number, k: number, painted: number): number => stride(walked, k, strideOf(specOf(game, m).sheet, painted));
  const walker = (m: Mate, x: number, feet: number, pose: Pose = 'idle', frame = 0, left = false): Walker => ({ kind: 'walk', m, spec: specOf(game, m), x, feet, pose, frame, left });
  const rider = (m: Mate, x: number, feet: number, pose: SteedPose, frame: number, sh: Rider['shadow']): Rider => ({ kind: 'ride', m, spec: specOf(game, m), x, feet, pose, frame, left: false, shadow: sh });
  // Each leg's first frame starts the real time afresh (the arrival's window walks by it).
  if (p < 0.02) T.at = now;
  const dt = clamp(now - T.at, 0, MAX_DT);
  T.at = now;

  let ox: number;
  let named = false;
  let picked: TownStage['townTab'] = null;
  let away = false;
  let fade = 0;
  const members: Member[] = [];
  /** Who arrives by hearthstone at the start of the leg: their place (world x and feet) while the flash plays. */
  const arrivals: Array<[Mate, number, number]> = [];

  if (leg === 'town') {
    // The view follows the walk to the perch; the names show while the hero talks to the flight master.
    // A route with no flight (#417) is left on foot: the group walks the street east and out of it, no flight master, no flyer.
    ox = Math.round(L.ox + (OX_END - L.ox) * smooth(span(p, flown ? WALK : OFF)));
    named = flown && p >= VISIT && p < BOARD[0];
    picked = flown ? 'flight' : null;
    away = flown && p >= BOARD[1];
    party.forEach((m, k) => {
      if (p < 0.16) arrivals.push([m, landX(L, k), feetOf(k)]);
      if (!flown) {
        const q = span(p, OFF);
        const x = landX(L, k) + (L.width + 40 - landX(L, k)) * q;
        members.push(q > 0 && q < 1 ? walker(m, x, feetOf(k), 'walk', legs(m, x - landX(L, k), k, TOWN_STRIDE)) : walker(m, x, feetOf(k)));
      } else if (p < BOARD[0]) {
        const q = span(p, WALK);
        const x = landX(L, k) + (spotOf(L, k) - landX(L, k)) * q;
        members.push(q > 0 && q < 1 ? walker(m, x, feetOf(k), 'walk', legs(m, x - landX(L, k), k, TOWN_STRIDE)) : walker(m, x, feetOf(k)));
      } else if (p < BOARD[1]) {
        // Up the step onto the platform, to the flyer.
        const q = span(p, BOARD);
        const x = spotOf(L, k) + (perchOf(L, k) - spotOf(L, k)) * q;
        members.push(walker(m, x, Math.round(feetOf(k) + (L.perch.top - feetOf(k)) * q), 'walk', legs(m, x - spotOf(L, k), k, TOWN_STRIDE)));
      } else {
        // In the saddle; then up and away east, the wings beating, the shadow left on the perch fading.
        const q = clamp((p - LIFT[0] - 0.04 * k) / (LIFT[1] - LIFT[0]), 0, 1);
        const x = perchOf(L, k) + liftDx() * q * q;
        const flying = q > 0;
        members.push(rider(m, x, L.perch.top - LIFT_H * smooth(q), flying ? 'move' : 'idle', flying ? flap(now, k, beat(specOf(game, m), 'move')) : hover(now, k, beat(specOf(game, m), 'idle')), { x, y: L.perch.top, k: 1 - q }));
      }
    });
    walkTown(T, null, 0, 0, 0);
    T.ox = ox;
    T.hero = members.find((a) => a.m.me)?.x ?? landX(L, 0);
    if (p < 0.06) fade = 1 - p / 0.06;
    else if (p > 0.9) fade = (p - 0.9) / 0.1;
  } else {
    // The arrival: the view at the perch until the group is down, then back to the inn's door with its walk; while the
    // window is open, the night's real-time walk to the picked one; once it shuts, the view back to the door.
    const tab = v.townTab;
    const walkQ = span(p, [DOWN, SHOP_AT]);
    const detOx = OX_END + (L.ox - OX_END) * smooth(walkQ);
    const heroDet = p < DOWN ? spotOf(L, 0) : spotOf(L, 0) + (lineX(L, 0) - spotOf(L, 0)) * walkQ;
    if (!tab || fight) walkTown(T, null, 0, 0, 0);
    if (fight) Object.assign(T, { ox: stageOx(L, 'dummy'), hero: heroSpot(L, 'dummy') });
    else if (tab) {
      walkTown(T, tab, heroSpot(L, tab), stageOx(L, tab), dt);
    } else if (p <= SHOP_AT) Object.assign(T, { ox: detOx, hero: heroDet });
    const going = clamp((p - SHOP_AT) / BACK_P, 0, 1);
    ox = Math.round(clamp(tab || p <= SHOP_AT ? T.ox : T.ox + (L.ox - T.ox) * smooth(going), OX_MIN, OX_END));
    named = !!tab;
    picked = tab;
    away = flown && p < GLIDE[1];
    party.forEach((m, k) => {
      if (!flown && p < DOWN) {
        // The route came on foot (#417): in from the street's east end, walking west to where the flight master stands, no flyer.
        const q = span(p, [0, DOWN]);
        const x = L.width + 40 + (spotOf(L, k) - L.width - 40) * q;
        members.push(q < 1 ? walker(m, x, feetOf(k), 'walk', legs(m, L.width + 40 - x, k, TOWN_STRIDE), true) : walker(m, x, feetOf(k), 'idle', 0, true));
        return;
      }
      if (p < GLIDE[0] && flown) return;
      if (p < GLIDE[1] && flown) {
        // Gliding in from the west, down to the perch, the shadow on the ground darker as they come.
        const q = span(p, GLIDE);
        const x = perchOf(L, k) - glideDx() * (1 - q) * (1 - q);
        const over = x >= L.perch.x0 && x <= L.perch.x1;
        members.push(rider(m, x, L.perch.top - GLIDE_DY * (1 - smooth(q)), 'move', flap(now, k, beat(specOf(game, m), 'move')), { x, y: over ? L.perch.top : FEET + 2, k: 0.3 + 0.7 * q }));
      } else if (p < DOWN && flown) {
        // Off the flyer and down the step to the street.
        const q = span(p, [GLIDE[1], DOWN]);
        const x = perchOf(L, k) + (spotOf(L, k) - perchOf(L, k)) * q;
        members.push(walker(m, x, Math.round(L.perch.top + (feetOf(k) - L.perch.top) * q), 'walk', legs(m, perchOf(L, k) - x, k, TOWN_STRIDE), true));
      } else if (tab && !m.me) members.push(walker(m, lineX(L, k), feetOf(k), 'idle', 0, true));
      else if (tab) {
        const to = heroSpot(L, tab);
        members.push(T.hero !== to ? walker(m, T.hero, feetOf(k), 'walk', legs(m, T.hero, k, STRIDE_PX), to < T.hero) : walker(m, T.hero, feetOf(k)));
      } else if (p <= SHOP_AT) {
        const x = spotOf(L, k) + (lineX(L, k) - spotOf(L, k)) * walkQ;
        members.push(walkQ < 1 ? walker(m, x, feetOf(k), 'walk', legs(m, spotOf(L, k) - x, k, TOWN_STRIDE), true) : walker(m, x, feetOf(k), 'idle', 0, true));
      } else {
        // The window shut: out east, from where they stood.
        const from = m.me ? T.hero : lineX(L, k);
        const s = Math.max(0, p - SHOP_AT - k * 0.03) * F.landMs * OUT_SPEED;
        members.push(s > 0 ? walker(m, from + s, feetOf(k), 'walk', legs(m, s, k, STRIDE_PX)) : walker(m, from, feetOf(k)));
      }
    });
    if (p < GLIDE[0]) fade = 1 - p / GLIDE[0];
    else if (p > 0.9) fade = (p - 0.9) / 0.1;
  }

  const X = (wx: number) => Math.round(wx) - ox;
  // Each arrival is hidden until its flash is white (render/fx-director.ts hearthIn).
  const hidden = new Set<Mate>();
  for (const [m, wx, feet] of arrivals) if (!v.fx.hearthIn(m.name, X(wx), feet)) hidden.add(m);
  drawStreet(g, game, zoneId, now, ox, { fxNow: v.fx.time });
  // Everyone, back to front: the Town's people, the beasts, the group (a flyer high up behind the others).
  const list: Layer[] = [];
  const plates: Plate[] = [];
  townPeople(g, game, zoneId, now, ox, list, plates, { named, picked });
  townBeasts(g, game, now, ox, list, { flyerAway: away, flyer2: party.length > 1 });
  const playing = yard.draw(g, game, now, ox, v, list, named, fight ? T.hero : null);
  for (const a of members) {
    if (hidden.has(a.m) || (playing && a.m.me)) continue;
    const x = X(a.x);
    const lit = v.hover === a.m.name;
    if (a.kind === 'ride') {
      // No hero sheet (a pair Classic doesn't have), no rider sheet: that one stays out of the flight. A sheet still loading skips the frame.
      if (!a.spec.sheet) continue;
      const sp = riderSheetSprite(a.spec.sheet.key, flyer, a.pose, a.frame, { left: a.left, lit });
      if (!sp) continue;
      const s = a.shadow;
      list.push({ feet: s.y - 0.4, draw: () => flyerShadow(g, X(s.x), s.y, s.k, sp.c.width) });
      list.push({
        feet: a.feet,
        draw: () => {
          const fy = Math.round(a.feet);
          g.drawImage(sp.c, Math.round(x - sp.ax), fy - sp.ay);
          if (a.m.me && !named) heroArrow(g, x, fy - sp.ay, now);
        },
      });
      continue;
    }
    list.push({
      feet: a.feet,
      draw: () => {
        shadow(g, x, a.feet);
        drawActor(g, a.spec, a.pose, a.frame, x, a.feet, { left: a.left, lit });
        if (a.m.me && !named) heroArrow(g, x, headTop(a.spec, a.feet), now);
      },
    });
    if (named && a.m.me) {
      v.plates.push({
        key: a.m.name, name: game.player.name, col: classColor(game.content, a.m.cls), kind: 'mate', x, y: headTop(a.spec, a.feet),
        me: true, frame: game.group.indexOf(a.m), ...guildPlate(game, a.m),
      });
    }
  }
  // The pets walk with their owners on foot: on a flyer they are dismissed, back once their owner is down off it (issue #53).
  townPets(g, game, members.filter((a): a is Walker => a.kind === 'walk' && !hidden.has(a.m) && !(playing && !!a.m.me)), now, X, list);
  v.fx.draw(g, 'back');
  list.sort((a, b) => a.feet - b.feet).forEach((d) => d.draw());
  v.fx.draw(g, 'front');
  // The hero's name first, so it stays on their head; the titles step up out of its way.
  v.plates.push(...plates);
  if (fade > 0) dither(g, fade, NIGHT);
}
