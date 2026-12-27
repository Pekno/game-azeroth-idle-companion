import { classColor, creatureOf, zoneById } from '../content/index.ts';
import { pickLook } from '../content/displays.ts';
import { achSparkle } from './ach-fx.ts';
import { dingWhite } from './ding-fx.ts';
import { nearDrawables, drawScene } from './scene.ts';
import { recordsSince } from '../sim/combat-log.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { fightTotems, handOf } from './slots.ts';
import { closed, shooter, walksOf } from '../sim/combat/index.ts';
import { barViewOf } from '../sim/bar-cells.ts';
import { bgHero } from '../sim/bg/view.ts';
import type { BgFight, BgNpc, BgScene } from '../sim/bg/types.ts';
import { meMate } from '../sim/members.ts';
import { memberHidden } from '../sim/trainer.ts';
import type { Mate } from '../sim/types.ts';
import { actFrame, drawActor, enemyFormOf, fightSpec, formOf, guildPlate, HIDDEN_ALPHA, headTop, roadShapeOf, type Tint } from './actor.ts';
import { LYING_HELD, POSE_FRAMES, type Pose } from './body.ts';
import { frameByDistance, frameByTime } from './clock.ts';
import { Choreo, pvpMode, type FightIn, type Fighter } from './combat.ts';
import { corpseAlpha, drawFoe, foeBox, foeDeadFrame, foeDress, foeHeight, foeIdleFrame, foeKey, foePose, type FoeSpec } from './monsters.ts';
import { H, W, type Ctx2D } from './pixel.ts';
import { foeSpots } from './road-pack.ts';
import { monsterClip } from './sheet.ts';
import { strideOf, leaverPx, LEAVER_HALF_PX, ROAD_SPEED, STRIDE_PX, type BehindWhat } from './walk.ts';
import { ARENA_CROWD_FEET, ARENA_CROWD_X, ARENA_FLOOR, ARENA_HOME, ARENA_PACK_X } from './stage.ts';
import { drawPlanted } from './totem-fx.ts';
import { drawBody, drawLeaver, enemyLurks, enemyUnseen, FORM_POSE, foeShadow, formDeadFrame, formFrame, formTop, frameOf, morphLook, nameOf, petFrame, petTop, pvpFoes, pvpSpecs, shadow, type PvpFight, type ZoneView } from './zone-scene.ts';

/*
 * A battleground's match in side view, on the model of the dungeon's arena (render/arena.ts): the backdrop is a zone's scene (BG_SCENE, the
 * zone the battleground sits in, whose flora set paints the ground, the sky and the near grass); the hero's fight (sim/bg/view.ts bgHero) is the
 * engine's own, played by the choreography from the game's ring; out of a fight the hero stands alone, walks with the ground going by, or lies
 * with the colours drained. The map window (ui/bg-map.ts) is the match's other view: this scene is never the whole match.
 */

/** The zone whose scene a battleground is drawn on (by the battleground's id): Arathi Basin sits in the Arathi Highlands, Warsong Gulch is drawn on Ashenvale (the gulch is Ashenvale's own), Alterac Valley on the Alterac Mountains. */
export const BG_SCENE: Record<string, string> = { 'bg:1': 'zone:36', 'bg:2': 'zone:331', 'bg:3': 'zone:45' };

const FLOOR = ARENA_FLOOR;
/** The arena's feet for its five slots, the front one first (render/arena.ts). */
const FEET = [FLOOR, FLOOR - 4, FLOOR + 3, FLOOR - 2, FLOOR + 2];
/** How far in front of its owner a pet stands, and its line (render/arena.ts). */
const PET_AHEAD = 13;
const PET_FEET = FLOOR + 6;
/** The gap between the columns of the hero's own NPCs behind his party (px); they tighten past what ARENA_CROWD_X holds. */
const ALLY_GAP = 22;
/** The enemy players' reach in melee (px), as a zone's PvP fight has it. */
const PVP_REACH = 15;
/** The hero's slot when he is out of a fight: the arena's front one. */
const ALONE = 0;

/** What the enemy players' drawing reads of a scene, made once a scene (its key is the object that is new each time a seat changes). */
const fights = new WeakMap<BgScene, PvpFight>();
const pvpOf = (fight: BgFight, scene: BgScene): PvpFight => {
  let hit = fights.get(scene);
  if (!hit) fights.set(scene, (hit = { pvp: scene.pvp, foeIds: scene.foeIds, combat: fight.combat }));
  return hit;
};

/**
 * The enemy NPCs of the hero's fight (the ones on the foes' side of the engine's fight, alive), in the order of the scene's units, with the
 * look each wears. They stand after the enemy players in the choreography's foes; the hero's own side's NPCs are `bgNpcAllies`.
 */
export function bgNpcFoes(game: Game, fight: BgFight, scene: BgScene): Array<{ id: string; spec: FoeSpec; name: string; kind: string }> {
  const foes = new Set(fight.combat.foes.map((u) => u.id));
  return [...scene.npcs].filter(([id]) => foes.has(id)).map(([id, n], k) => {
    const c = creatureOf(game.content, n.npc);
    return { id, spec: { display: c.display, look: pickLook(c, scene.pvp.length, k) }, name: n.name, kind: n.kind };
  });
}

const KIND_ORDER: Record<BgNpc['kind'], number> = { general: 0, captain: 1, marshal: 2, guard: 3 };

/**
 * Every NPC of the hero's own side seated in his fight (alive or dead, a fall is drawn where it stood): the general, the captain, the marshals,
 * then the guards, each kind by id. The towers' guards are the bowmen, so they are the ranged ones.
 */
export function bgNpcAllies(game: Game, fight: BgFight): Array<{ id: string; npc: BgNpc; spec: FoeSpec; ranged: boolean }> {
  const hero = game.match!.hero;
  return [...fight.npcs]
    .filter(([, n]) => n.side === hero)
    .sort(([, a], [, b]) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map(([id, npc], k) => {
      const c = creatureOf(game.content, npc.npc);
      return { id, npc, spec: { display: c.display, look: pickLook(c, 0, k) }, ranged: npc.kind === 'guard' };
    });
}

/**
 * The places of the hero's own NPCs on the raid crowd's three back rows, in the order given: the melee ones fill the columns from the right
 * (nearest the enemy), the bowmen the columns to their left, never sharing one. A column holds three, the front row first.
 */
export function allySpots(n: ReadonlyArray<{ ranged: boolean }>): Array<readonly [x: number, feet: number]> {
  const [x0, x1] = ARENA_CROWD_X;
  const melee = n.flatMap((a, i) => (a.ranged ? [] : [i]));
  const far = n.flatMap((a, i) => (a.ranged ? [i] : []));
  const meleeCols = Math.ceil(melee.length / 3);
  const cols = meleeCols + Math.ceil(far.length / 3);
  const gap = Math.min(ALLY_GAP, (x1 - x0) / Math.max(1, cols - 1));
  const out: Array<readonly [number, number]> = new Array(n.length);
  const put = (list: number[], col0: number) => list.forEach((i, k) => {
    const row = k % 3;
    const col = col0 + Math.floor(k / 3);
    out[i] = [Math.round(x1 - col * gap - (row === 1 ? gap / 2 : 0)), ARENA_CROWD_FEET[2 - row]];
  });
  put(melee, 0);
  put(far, meleeCols);
  return out;
}

/** Each scene's first frame is read from the ring's end: the records before it were played by the scene it replaces. */
const started = new WeakMap<object, number>();

/** The hero's side in their slots: a partner tank in front, then the hero, then the others, each pet in front of its owner. */
function lineUp(scene: BgScene): Mate[] {
  const rank = (m: Mate) => (m.role === 'tank' && !m.me ? 0 : m.me ? 1 : 2);
  const mates = [...scene.units.values()].filter((m) => !m.pet).sort((a, b) => rank(a) - rank(b));
  const line: Mate[] = [...mates];
  for (const pet of scene.units.values()) {
    if (!pet.pet) continue;
    const at = line.findIndex((m) => m.name === pet.owner);
    if (at >= 0) line.splice(at, 0, pet);
  }
  return line;
}

/** The slot of a member of the line: the members in the arena's, a pet in the gap in front of its owner. */
function slotOf(game: Game, line: readonly Mate[], m: Mate): readonly [number, number] {
  const members = line.filter((x) => !x.pet);
  const owner = m.pet ? members.find((o) => o.name === m.owner) : m;
  const k = Math.max(0, owner ? members.indexOf(owner) : 0);
  const x = ARENA_HOME[k] ?? ARENA_HOME[ARENA_HOME.length - 1] - 26 * (k - ARENA_HOME.length + 1);
  const feet = FEET[k] ?? FLOOR;
  return m.pet ? [x + (m.creature && isCaster(game, m) ? -PET_AHEAD : PET_AHEAD), PET_FEET] : [x, feet];
}
const isCaster = (game: Game, m: Mate): boolean => !!m.creature && handOf(game, m) !== undefined;

/**
 * (Exported for its test.) The hero's fight as the choreography reads it: the scene's seated units in the arena's slots, the enemy players
 * where a zone's PvP fight has them, the records the game's ring holds since the scene's first frame. `party` is the hero's side as drawn.
 */
export function bgFightIn(game: Game, fight: BgFight, scene: BgScene, c: Choreo): { fin: FightIn; party: Fighter[]; pf: PvpFight } {
  const pf = pvpOf(fight, scene);
  const comb = game.combat;
  const unitOf = new Map<Mate, string>([...scene.units].map(([id, m]) => [m, id] as const));
  const line = lineUp(scene);
  const party: Fighter[] = line.map((m) => {
    const u = fight.combat.units.get(unitOf.get(m) ?? '');
    const close = !!u && shooter(u) && closed(fight.combat, u);
    const [home, feet] = slotOf(game, line, m);
    return { mate: m, spec: fightSpec(game, m, close, m.pet ? undefined : m.role), home, feet, spells: [], hand: handOf(game, m) };
  });
  // The places of the enemies, a pack's, where `pvpFoes` draws them.
  const npcs = bgNpcFoes(game, fight, scene);
  const ids = [...scene.foeIds, ...npcs.map((n) => n.id)];
  const places = foeSpots(ARENA_PACK_X - 10, { elite: false, mobs: ids.length });
  const specs = pvpSpecs(game, pf);
  if (!started.has(scene.key)) started.set(scene.key, comb.seq);
  const from = c.follows(scene.key) ? c.seq : started.get(scene.key)!;
  const cells = barViewOf(game).cells;
  const spells = game.content.spells;
  const fin: FightIn = {
    id: scene.key,
    t: fight.t,
    after: 0,
    party,
    foes: places,
    records: recordsSince(comb, from),
    seq: comb.seq,
    units: scene.units,
    totems: fightTotems(fight.combat, scene.units, party, new Map(ids.map((id, i) => [id, places[i]] as const))).spots,
    lurks: (i) => enemyLurks(pf, i),
    foeUnits: new Map(ids.map((id, i) => [id, i] as const)),
    hp: (id) => {
      const u = fight.combat.units.get(id);
      return u ? { hp: u.alive ? u.hp : 0, max: u.stats.hpMax } : null;
    },
    casting: (id) => fight.combat.units.get(id)?.casting ?? null,
    spell: (id) => spells[id],
    slotOf: (id) => {
      const l = spells[id]?.line;
      const i = l ? cells.findIndex((x) => x.line.line === l) : -1;
      return i >= 0 ? i : null;
    },
    leeroy: null,
    afk: null,
    big: false,
    reach: PVP_REACH,
    height: (i) => {
      const npc = npcs[i - scene.pvp.length];
      if (npc) return foeHeight(npc.spec);
      const e = scene.pvp[i];
      const form = e ? enemyFormOf(game, e) : null;
      if (form) return foeHeight(form);
      const s = specs[i];
      return s ? -headTop(s, 0) : undefined;
    },
    victim: (id) => fight.combat.units.get(id)?.target ?? null,
    closeMs: CONFIG.combat.closeMs,
    walkMs: walksOf(fight.combat),
    morph: morphLook(game),
    mode: (id) => {
      const u = fight.combat.units.get(id);
      return u ? pvpMode(fight.combat, u) : null;
    },
  };
  return { fin, party, pf };
}

/** The road the hero has walked in this match (px): it only grows while he walks, so the ground stands still when he does. */
const roads = new WeakMap<object, { px: number; at: number }>();

export function bgRoad(match: { time: number; acc: number }, walking: boolean): number {
  return roadOf(match, match.time + match.acc, walking);
}

function roadOf(match: object, time: number, walking: boolean): number {
  let r = roads.get(match);
  if (!r) roads.set(match, (r = { px: 0, at: time }));
  if (walking && time > r.at) r.px += (time - r.at) * ROAD_SPEED;
  r.at = time;
  return r.px;
}

/** Where the hero was last drawn standing in a match, and since when (game ms) they have been drawn down (view state only). */
const HERO_SPOTS = new WeakMap<object, { x: number; feet: number; fellAt: number }>();

/** The hero's spot on a frame that draws them standing. */
export function heroStands(me: object, x: number, feet: number): void {
  HERO_SPOTS.set(me, { x, feet, fellAt: -1 });
}

/** Where a hero who fell lies, and for how long they have been drawn down: their fall takes the fight's scene with it, not their spot. */
export function heroLies(me: object, time: number): { x: number; feet: number; since: number } | undefined {
  const s = HERO_SPOTS.get(me);
  if (!s) return undefined;
  if (s.fellAt < 0) s.fellAt = time;
  return { x: s.x, feet: s.feet, since: time - s.fellAt };
}

type Walker = Extract<BehindWhat, { kind: 'body' | 'leaver' }>;

/** An enemy of the hero's fight as last drawn standing: their place, whether they still live, and what walks off from `from` (game ms). */
export interface Standing { x: number; feet: number; alive: () => boolean; leave: (from: number) => Walker }

/** The enemies of the hero's fight on the last frame it was drawn, and since when (game ms) the survivors have been walking off. */
const FOES = new WeakMap<object, { standing: Standing[]; from: number; leaving: Array<{ x: number; feet: number; what: Walker }> }>();

/** The enemies a frame of the hero's fight draws. */
export function foesStand(me: object, standing: Standing[]): void {
  FOES.set(me, { standing, from: -1, leaving: [] });
}

/** A frame with neither a fight nor a fallen hero: no one is left to walk off. */
export function foesGone(me: object): void {
  FOES.delete(me);
}

/**
 * The hero fell and took the fight's scene with him: the enemies still alive on his first frame down walk off to the right, as after a zone's
 * wipe (they stand a moment, then go). One past the canvas's right edge is not listed.
 */
export function foesLeave(me: object, time: number): Array<{ x: number; feet: number; what: Walker }> {
  const f = FOES.get(me);
  if (!f) return [];
  if (f.from < 0) {
    f.from = time;
    f.leaving = f.standing.filter((s) => s.alive()).map((s) => ({ x: s.x, feet: s.feet, what: s.leave(time) }));
  }
  const px = leaverPx(time - f.from);
  return f.leaving.filter((l) => l.x + px <= W + LEAVER_HALF_PX);
}

/** The enemy players and NPCs a frame of the fight draws, each with how they would walk off (mounted or in their beast, as after a zone's PvP wipe). */
function standingFoes(game: Game, fight: BgFight, scene: BgScene, fin: FightIn, frame: NonNullable<ReturnType<Choreo['step']>>): Standing[] {
  const pf = pvpOf(fight, scene);
  const specs = pvpSpecs(game, pf);
  const at = (i: number) => ({ x: frame.foes[i]?.x ?? fin.foes[i]![0], feet: fin.foes[i]![1] });
  const players: Standing[] = scene.pvp.flatMap((e, i) => {
    // (One who never showed doesn't walk off in sight.)
    if (enemyUnseen(pf, i, frame.foeSeen)) return [];
    const spec = specs[i]!;
    const road = spec.sheet ? roadShapeOf(game, e) : null;
    const form = road?.beast ?? (road?.steed ? undefined : (enemyFormOf(game, e) ?? undefined));
    return [{ ...at(i), alive: () => e.state !== 'dead', leave: (from: number): Walker => ({ kind: 'body', spec, form, steed: road?.steed ?? undefined, fell: from, fled: true, leaving: true }) }];
  });
  const npcs: Standing[] = bgNpcFoes(game, fight, scene).flatMap((n, k) => {
    const i = scene.pvp.length + k;
    const npc = scene.npcs.get(n.id)!;
    const fa = frame.foes[i];
    if (!fa) return [];
    return [{ x: fa.x, feet: fa.feet, alive: () => !npc.dead, leave: (from: number): Walker => ({ kind: 'leaver', spec: n.spec, from, i }) }];
  });
  return [...players, ...npcs];
}

/** The enemy NPCs, as the arena draws a monster: they strike, flash when struck, fall, the one in front named for the target frame. */
function drawNpcs(g: Ctx2D, game: Game, fight: BgFight, scene: BgScene, frame: NonNullable<ReturnType<Choreo['step']>>, now: number, list: Array<{ feet: number; draw: () => void }>, plates: ZoneView['plates']): void {
  const npcs = bgNpcFoes(game, fight, scene);
  const first = scene.pvp.length;
  const front = npcs.findIndex((_, k) => frame.foes[first + k]?.alive);
  npcs.forEach((n, k) => {
    const i = first + k;
    const fa = frame.foes[i];
    if (!fa) return;
    const spec = foeDress(n.spec, fa);
    const alpha = fa.alive ? 1 : corpseAlpha(fa.since);
    if (alpha <= 0) return;
    const [pose, fr] = foePose(spec, fa, now, i);
    const feet = fa.feet;
    list.push({
      feet,
      draw: () => {
        if (!foeBox(spec)) return;
        g.globalAlpha = alpha;
        shadow(g, fa.x + fa.dx, feet, foeShadow(spec));
        const top = drawFoe(g, spec, pose, fr, fa.x + fa.dx, feet, { tint: fa.hit && fa.alive ? 'white' : 'none', right: fa.right })!;
        g.globalAlpha = 1;
        const big = n.kind === 'captain' || n.kind === 'general';
        if (fa.alive && alpha > 0.6) plates.push({ key: `foe:${i}`, name: k === front ? n.name : '', col: '#ff6a5a', kind: 'foe', x: fa.x + fa.dx, y: Math.max(8, top), hp: fa.hp, elite: big, skull: big });
      },
    });
  });
}

/** The pose of one of the hero's own NPCs: down, striking while it has a living target, or standing. */
export function allyPose(alive: boolean, striking: boolean): 'attack' | 'idle' | 'dead' {
  return !alive ? 'dead' : striking ? 'attack' : 'idle';
}

/** What the view remembers of an own-side NPC between frames (view state only): its last life, when it was last struck, when it fell. */
const ALLY_VIEW = new WeakMap<BgNpc, { hp: number; hitAt: number; deadAt: number }>();

/** The hero's own NPCs, behind his party on the raid crowd's back rows: they strike, flash when struck, fall and fade, with a life bar and no name. */
function drawAllies(g: Ctx2D, game: Game, fight: BgFight, now: number, list: Array<{ feet: number; draw: () => void }>, plates: ZoneView['plates']): void {
  const allies = bgNpcAllies(game, fight);
  const spots = allySpots(allies);
  allies.forEach(({ id, npc, spec }, k) => {
    const u = fight.combat.units.get(id);
    if (!u) return;
    const [x, feet] = spots[k]!;
    let v = ALLY_VIEW.get(npc);
    if (!v) ALLY_VIEW.set(npc, (v = { hp: u.hp, hitAt: -1e9, deadAt: -1 }));
    if (u.hp < v.hp) v.hitAt = now;
    v.hp = u.hp;
    if (!u.alive && v.deadAt < 0) v.deadAt = now;
    const since = u.alive ? 0 : now - v.deadAt;
    const alpha = u.alive ? 1 : corpseAlpha(since);
    if (alpha <= 0) return;
    const foe = u.target ? fight.combat.units.get(u.target) : undefined;
    const pose = allyPose(u.alive, !!foe && foe.alive);
    const fr = pose === 'attack' ? frameByTime(now, monsterClip(foeKey(spec), 'attack').ms) : pose === 'dead' ? foeDeadFrame(spec, since) : foeIdleFrame(spec, now);
    const hitAt = v.hitAt;
    const big = npc.kind === 'captain' || npc.kind === 'general';
    list.push({
      feet,
      draw: () => {
        if (!foeBox(spec)) return;
        g.globalAlpha = alpha;
        shadow(g, x, feet, foeShadow(spec));
        const top = drawFoe(g, spec, pose, fr, x, feet, { tint: u.alive && now - hitAt < 120 ? 'white' : 'none', right: true })!;
        g.globalAlpha = 1;
        if (u.alive && alpha > 0.6) plates.push({ key: `ally:${id}`, name: '', col: '#5aff6a', kind: 'foe', x, y: Math.max(8, top), hp: u.hp / u.stats.hpMax, elite: big });
      },
    });
  });
}

/** Draws the match's scene and fills `v.plates`, `v.impacts` and `v.presses` as the zone's and the arena's do. */
export function drawBg(g: Ctx2D, game: Game, now: number, v: ZoneView): void {
  v.plates.length = 0;
  v.impacts.length = 0;
  v.presses.length = 0;
  const h = bgHero(game);
  if (!h) throw new Error('drawBg is called in a match only');
  const zoneId = BG_SCENE[game.match!.def.id];
  if (!zoneId || !zoneById(game.content, zoneId)) throw new Error(`The battleground ${game.match!.def.id} has no zone to draw its scene on (render/bg-scene.ts BG_SCENE)`);
  v.fx.begin(now, 'arena');
  v.totems.begin(now, 'arena');
  const match = game.match!;
  const walking = !h.scene && h.me.state === 'walk';
  // The map steps once a second (B.stepMs): the ground goes by on the time with what the step has not yet counted, as the hero's fight does, so a walk is smooth.
  const road = bgRoad(match, walking);
  drawScene(g, zoneId, now, road, undefined, v.fx.time);

  let party: Fighter[];
  let frame = null as ReturnType<Choreo['step']> | null;
  let fin: FightIn | null = null;
  const dead = !h.scene && h.me.state === 'dead';
  const lain = dead ? heroLies(h.me, game.time) : undefined;
  if (h.scene && h.fight) {
    ({ fin, party } = bgFightIn(game, h.fight, h.scene, v.choreo));
    frame = v.choreo.step(fin);
    v.impacts.push(...frame.impacts);
    v.presses.push(...frame.presses);
  } else {
    // Alone: the hero's own Mate (the group stays what it was on the road), in the front slot.
    const me = game.group.find((m) => m.me) ?? meMate(game, game.hero.role);
    const [home, feet] = lain ? [lain.x, lain.feet] : [ARENA_HOME[ALONE], FEET[ALONE]];
    party = [{ mate: me, spec: fightSpec(game, me, false, me.role), home, feet, spells: [] }];
    v.choreo.idle();
  }
  v.fx.step(frame, party);

  if (h.scene && h.fight && fin && frame) foesStand(h.me, standingFoes(game, h.fight, h.scene, fin, frame));
  else if (!dead) foesGone(h.me);

  const list: Array<{ feet: number; draw: () => void }> = [];
  if (dead) {
    for (const { x, feet, what } of foesLeave(h.me, game.time)) {
      list.push({ feet: feet - 0.5, draw: () => (what.kind === 'leaver' ? drawLeaver(g, what, x, feet, game.time, now) : drawBody(g, what, x, feet, game.time)) });
    }
  }
  for (const d of nearDrawables(zoneId, road)) list.push({ feet: d.feet, draw: () => d.draw(g) });
  party.forEach((p, k) => {
    const m = p.mate;
    const act = frame?.acts.get(m);
    const fallen = dead && m.me ? true : act?.pose === 'lying';
    // (The fallen lie where they fell: the choreography keeps them there.)
    const x = Math.round(act?.x ?? p.home);
    if (m.me && !fallen) heroStands(h.me, x, p.feet);
    const hidden = !fallen && !!frame && memberHidden(game, m) && !frame.seen?.has(m);
    const sheep = !fallen && act?.morph !== undefined ? { display: act.morph } : null;
    // A druid keeps their beast's form out of a fight too, as on the road.
    const form = sheep ?? (m.pet || !fallen ? formOf(game, m, m.role) : null);
    let pose: Pose = fallen ? 'lying' : (act?.pose ?? 'ready');
    // Out of a fight: walking along the ground, or standing (the preparation, a wait at a base).
    if (!act && !fallen) pose = walking ? 'walk' : 'idle';
    // (Out of a fight, a hero who just fell still plays the fall.)
    const down = act?.pose === 'lying' ? act : m.me && lain ? { pose: 'lying' as const, frame: 0, x, tint: 'none' as const, since: lain.since } : undefined;
    const fr = fallen ? (form ? formDeadFrame(form, down) : down ? actFrame(p.spec, down) : LYING_HELD)
      : !act ? (walking ? (form ? frameByDistance(road, monsterClip(form.display, 'walk').px || STRIDE_PX, k) : frameByDistance(road, strideOf(p.spec.sheet), k, POSE_FRAMES.walk)) : 0)
        : (m.pet || sheep) && form ? petFrame(form, act, now, k) : form ? formFrame(form, act, act.frame ?? 0) : actFrame(p.spec, act);
    const veil = fallen ? undefined : frame?.veils?.get(m);
    const worn: Tint = act?.tint ?? 'none';
    const tint: Tint = veil?.shadow && worn === 'none' ? 'shadow' : worn;
    if (m.me && !fallen) v.fx.levelUp(v.ding, x, p.feet);
    if (fallen && frame?.rezzing.includes(m)) v.fx.rez(m.name, x, p.feet);
    list.push({
      feet: p.feet,
      draw: () => {
        if (form && !foeBox(form)) return;
        shadow(g, x, p.feet, form ? foeShadow(form) : 12);
        if (hidden) g.globalAlpha = HIDDEN_ALPHA;
        if (veil) g.globalAlpha = Math.min(g.globalAlpha, veil.alpha);
        const left = !fallen && !!act?.left;
        if (form) drawFoe(g, form, FORM_POSE[pose] ?? 'idle', fr, x, p.feet, { tint: fin && fin.t < 160 && !m.pet && !hidden ? 'white' : tint, right: !left, lit: v.hover === m.name });
        else drawActor(g, p.spec, pose, fr, x, p.feet, { tint: m.me && dingWhite(v.ding) ? 'white' : tint, lit: v.hover === m.name, left });
        g.globalAlpha = 1;
        if (m.me && !fallen) achSparkle(g, x, p.feet, v.achFx);
      },
    });
    if (!fallen) {
      const top = m.pet && form ? petTop(form, p.feet, false) : form ? formTop(form, p.feet) : headTop(p.spec, p.feet);
      v.plates.push({ key: m.name, name: nameOf(game, m), col: classColor(game.content, m.cls), kind: 'mate', x, y: top, me: !!m.me, frame: frameOf(m, party.map((q) => q.mate)), ...guildPlate(game, m) });
    }
  });
  // The enemy players, as a zone's PvP fight draws them (no pets: they are left out of a match's scene).
  if (h.scene && h.fight && fin) {
    const pf = pvpOf(h.fight, h.scene);
    pvpFoes(g, game, now, { enemies: h.scene.pvp, pets: [], specs: pvpSpecs(game, pf), fight: pf }, v.walk, ARENA_PACK_X - 10, frame, false, 1, list, v.plates);
    const T = fightTotems(h.fight.combat, fin.units, party);
    v.totems.sync(h.fight.combat, T.standing, T.spots, game.time, 0);
  }
  if (h.scene && h.fight && fin && frame) drawNpcs(g, game, h.fight, h.scene, frame, now, list, v.plates);
  if (h.scene && h.fight && fin && frame) drawAllies(g, game, h.fight, now, list, v.plates);
  v.totems.step(game.time, 0);
  for (const p of v.totems.list) {
    const at = v.totems.place(p, 0, game.time);
    list.push({ feet: p.feet, draw: () => drawPlanted(g, p, at.x, at.alpha, now, game.time, v.choreo.totemPulse(p.id)) });
  }
  v.fx.draw(g, 'back');
  list.sort((a, b) => a.feet - b.feet).forEach((d) => d.draw());
  v.fx.draw(g, 'front');
  if (dead) {
    // The hero lies and waits for his graveyard's wave: the colours drain out, as in the arena's wipe.
    g.globalCompositeOperation = 'saturation';
    g.fillStyle = '#808080';
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(60,90,140,0.3)';
    g.fillRect(0, 0, W, H);
  }
}
