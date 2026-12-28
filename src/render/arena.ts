import { tr } from '../i18n/index.ts';
import { achSparkle } from './ach-fx.ts';
import { dingWhite } from './ding-fx.ts';
import { floraOf } from '../assets/sheets.ts';
import { classColor, creatureOf } from '../content/index.ts';
import { foeLook, foeNameAt, foeSpecAt } from './run-foes.ts';
import { runFoeSpec } from './foe-looks.ts';
import { recordsSince } from '../sim/combat-log.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { fnv1a } from '../sim/rng.ts';
import { closed, foeMode, shooter, walksOf } from '../sim/combat/index.ts';
import { isCasterPet, petsOf } from '../sim/pet.ts';
import { othersOf } from '../sim/raid.ts';
import { patrolOf, type Run, type RunFight } from '../sim/run.ts';
import { barViewOf } from '../sim/bar-cells.ts';
import { memberHidden } from '../sim/trainer.ts';
import type { Mate } from '../sim/types.ts';
import type { PatrolDef } from '../content/types.ts';
import { arenaAmbient } from './instance-ambient.ts';
import { mealPose } from './rest-pose.ts';
import { actFrame, drawActor, fightSpec, formOf, guildPlate, HIDDEN_ALPHA, headTop, type Tint } from './actor.ts';
import { LYING_HELD, type Pose } from './body.ts';
import type { FightIn, Fighter } from './combat.ts';
import { fightTotems, handOf } from './slots.ts';
import { frameByDistance, frameByTime } from './clock.ts';
import { corpseAlpha, CORPSE_MS, drawFoe, foeBox, foeDress, foeHeight, foeKey, foePose, foeSprite, type FoeSpec } from './monsters.ts';
import { dither, H, W, type Ctx2D } from './pixel.ts';
import { ARENA_BOSS_X, ARENA_CROWD_FEET, ARENA_CROWD_X, ARENA_FLOOR, ARENA_HOME, ARENA_PACK_X, ARENA_PATROL_X, ARENA_PULLED_X, PATROL_APPROACH_PX, patrolWalkMs, patrolX } from './stage.ts';
import { drawScene, LW, nearDrawables } from './scene.ts';
import { monsterClip } from './sheet.ts';
import { drawPlanted } from './totem-fx.ts';
import { leaverPx } from './walk.ts';
import { clearLootSpots, FORM_POSE, foeShadow, formDeadFrame, formFrame, frameOf, formTop, leaverPose, lootSparkle, morphLook, nameOf, petFrame, petTop, reachOf, shadow, type ZoneView } from './zone-scene.ts';

/*
 * A dungeon fight in side view: while the group walks, the dungeon is its map; when it engages a
 * pack or a boss, the screen turns to the fight (and the minimap keeps the map). The same
 * characters, choreography and juice as in the zones, in the instance's own scene (render/scene.ts, its
 * set of tools/bake-models/flora.json): the client's doodads, under its sky or before its wall and on its floor. The fight is the engine's (sim/run.ts): the choreography plays its records (render/combat.ts), the
 * bars are its units' life, a wipe is the party's falls and the colors draining out.
 */

/** The feet line (the chat sits lower in a dungeon, under the map's frame). */
const FLOOR = ARENA_FLOOR;
/** Party slots' feet, the tank in front (their middles: ARENA_HOME; a boss stands at ARENA_BOSS_X, FLOOR + 1). */
const FEET = [FLOOR, FLOOR - 4, FLOOR + 3, FLOOR - 2, FLOOR + 2];
/**
 * How far in front of its hunter a pet stands (it runs to the monsters in the fight): half a slot, in the gap to the next
 * member, on its line in front of the members' feet (behind them, it stood hidden behind the next member of a full group).
 */
const PET_AHEAD = 13;
const PET_FEET = FLOOR + 6;
/** Where the k-th monster of a group stands, a body's width apart in threes, the next three a step behind; `base`: the group's first x. */
const spotOf = (k: number, base: number): readonly [number, number] => [base + (k % 3) * 22 + Math.floor(k / 3) * 12, FLOOR + [0, -5, 2][k % 3] - (Math.floor(k / 3) % 2) * 3];
/* The pack a leeroy pulled stands at ARENA_PULLED_X, a patrol's creatures further still. All the arena's places are stage coordinates (stage.ts: OX added). */
/* A raid's other seats stand on three rows behind the group (ARENA_CROWD_FEET, the back row first), across ARENA_CROWD_X. */
/** The widest gap between two columns of the crowd, and how far apart its melee stand at the monster, a column of three at a time. */
const CROWD_GAP = 22;
const CROWD_STEP = 10;
/** The crowd a little darker than the group, as further back: the hero's five read in front of it. */
const CROWD_SHADE = 'brightness(0.7)';
const NIGHT = '#05060a';

/* ---------- the fight ---------- */

/** The run's members in their fight slots: the tank in front, then blades, then shooters and casters, the healer last. */
function lineUp(r: Run): Mate[] {
  const rank = (m: Mate) => (m.role === 'tank' ? 0 : m.role === 'heal' ? 3 : m.me ? 1.5 : 1);
  return r.mates.filter((m, k) => k < r.arrived && !m.gone).sort((a, b) => rank(a) - rank(b));
}

/**
 * A raid's other seats in their places, behind the group: from the left the healers, then the casters and shooters, then
 * the melee nearest the boss, a column of three rows at a time (a step off the grid each, by name). Each melee's place at
 * the monster is its own (`crowd`): a column of three rows a step apart, so the twenty melee of a raid crowd round the
 * boss rather than queue across the floor. The places hold for the run (a seat's look is its own, not who has closed in).
 */
function crowdOf(game: Game, f: RunFight, others: readonly Mate[]): Fighter[] {
  const base = others.map((m) => fightSpec(game, m, false, m.role));
  const rank = (i: number) => (base[i].look.attack === 'melee' ? 2 : others[i].role === 'heal' ? 0 : 1);
  const order = others.map((_, i) => i).sort((a, b) => rank(a) - rank(b));
  const far = order.filter((i) => rank(i) < 2);
  const near = order.filter((i) => rank(i) === 2);
  const farCols = Math.ceil(far.length / 3);
  const cols = farCols + Math.ceil(near.length / 3);
  const gap = Math.min(CROWD_GAP, (ARENA_CROWD_X[1] - ARENA_CROWD_X[0]) / Math.max(1, cols - 1));
  const unitOf = new Map<Mate, string>([...f.units].map(([id, m]) => [m, id] as const));
  const out: Fighter[] = [];
  for (const [block, col0] of [[far, 0], [near, farCols]] as const) {
    block.forEach((i, k) => {
      const m = others[i];
      const row = k % 3;
      const col = col0 + Math.floor(k / 3);
      const u = f.combat.units.get(unitOf.get(m) ?? '');
      const close = !!u && shooter(u) && closed(f.combat, u);
      const x = Math.round(ARENA_CROWD_X[0] + col * gap + (row === 1 ? gap / 2 : 0) + (fnv1a(m.name) % 5) - 2);
      out.push({ mate: m, spec: fightSpec(game, m, close, m.role), home: x, feet: ARENA_CROWD_FEET[row], spells: [], hand: handOf(game, m), crowd: Math.floor(k / 3) * CROWD_STEP + (row === 1 ? 5 : 0) });
    });
  }
  return out;
}

export interface ArenaOpts {
  /** 0..1 of the fade from the map into the fight. */
  fadeIn: number;
  /** 0 while fighting; 0..1 of the moment after a win, while the last one falls. */
  after: number;
}

/** The fight time a patrol's fight was first drawn at (a fight resumed past the patrol's walk keeps the 700 ms fade). */
const firstSeen = new WeakMap<object, number>();

/**
 * A break's own state (render only): the key object `FightIn.id` is renewed with each break (`Run.restSeq`), so the choreography
 * starts over with no fallen member left from a wipe; and when each healer last stood casting.
 */
const breaks = new WeakMap<Run, { seq: number; key: object; held: Map<Mate, number> }>();
/** A healer who stopped casting less than this long ago (ms) stays standing, so the stand-then-sit cannot flicker. */
const REST_HOLD_MS = 600;
/** The creature ids of a joining patrol still to come: each kind `n` times, in the patrol's own order. */
export function comingIdsOf(def: PatrolDef): string[] {
  return def.mobs.flatMap((m) => Array.from({ length: m.n }, () => m.id));
}

/** Draws the run's fight (or its wipe) and fills `v.plates` and `v.impacts`, like the zone scene. */
/** When the hero's share of a fight was last waiting in the loot window (`now`): the fallen fade from there, not under the window. */
let lootAt = -Infinity;

export function drawArena(g: Ctx2D, game: Game, r: Run, now: number, v: ZoneView, o: ArenaOpts): void {
  clearLootSpots();
  // The hero's share of the fight waits in the loot window (sim/run.ts, the run's `loot` mode): its fallen stay and sparkle, as
  // the road's bodies do (the pointer's purse and its right click: ui/loot-window.ts).
  const looting = game.loot?.src === 'run';
  if (looting) lootAt = now;
  v.plates.length = 0;
  v.impacts.length = 0;
  v.presses.length = 0;
  v.fx.begin(now, 'arena');
  v.totems.begin(now, 'arena');
  const f = r.fight;
  const place = r.dungeon.id;
  const outside = r.dungeon.zone ?? '';
  // Each pack and boss before its own stretch of the instance's layers.
  const road = f ? fnv1a(`${place}:${f.node.x}:${f.node.y}`) % LW : 0;
  drawScene(g, place, now, road, outside, v.fx.time);
  // What moves on the scene, the instance's own (render/instance-ambient.ts): lava glowing and dripping, torches.
  const ambient = arenaAmbient(floraOf(place).name, String(road), now, v.fx.pace);
  ambient.draw(g, 'back');
  if (!f) {
    ambient.draw(g, 'front');
    return;
  }
  const dead = r.mode === 'dead';
  // A break (between pulls, after a wipe): the arena without monsters, the group sitting to eat and drink.
  const resting = r.mode === 'rest';
  let brk = breaks.get(r);
  if (resting && (!brk || brk.seq !== r.restSeq)) breaks.set(r, (brk = { seq: r.restSeq, key: {}, held: new Map() }));
  const mates = lineUp(r);
  const away = !resting && (f.inc === 'afk' || f.inc === 'dc') ? f.who : null;
  // The pets stand beside their owner: a melee pet in front, a caster pet behind.
  const line = [...mates];
  for (const pet of petsOf(game)) {
    const at = line.findIndex((m) => m.name === pet.owner);
    if (at >= 0) line.splice(at, 0, pet);
  }
  // Each member in their slot (a hunter as far back as any ranged), a pet just in front of its hunter.
  const slot = (m: Mate): readonly [number, number] => {
    const owner = m.pet ? mates.find((o) => o.name === m.owner) : m;
    const k = owner ? mates.indexOf(owner) : 0;
    const x = ARENA_HOME[k] ?? ARENA_HOME[ARENA_HOME.length - 1] - 26 * (k - ARENA_HOME.length + 1);
    const feet = FEET[k] ?? FLOOR;
    // The pets on a line of their own in front of the members, in the gaps between them.
    return m.pet ? [x + (m.creature && isCasterPet(game.content, m.creature) ? -PET_AHEAD : PET_AHEAD), PET_FEET] : [x, feet];
  };
  // A hunter shoots until the monsters have closed on them (the sim's dead zone), then fights with the melee weapon.
  const unitOf = new Map<Mate, string>([...f.units].map(([id, m]) => [m, id] as const));
  const group: Fighter[] = line.map((m) => {
    const u = f.combat.units.get(unitOf.get(m) ?? '');
    const close = !!u && shooter(u) && closed(f.combat, u);
    return { mate: m, spec: fightSpec(game, m, close, m.pet ? undefined : m.role), home: slot(m)[0], feet: slot(m)[1], spells: [], hand: handOf(game, m) };
  });
  // A raid's other seats fight on the same screen, behind the group: everyone whose spells are on it is drawn. No names over
  // them, no numbers on them (the group's five keep theirs), but their blows on the boss show as anyone's.
  const crowd = crowdOf(game, f, othersOf(r).filter((m) => !m.gone && unitOf.has(m)));
  const party = [...group, ...crowd];
  const extras = new Set(crowd.map((p) => p.mate));
  const foe = foeLook(r);
  const box = foeBox(foe.spec);
  // The monsters on the field: the engine's units (the node's own, then a leeroy's pack, then a patrol's), and the
  // places of a patrol still to come. Each wears its own creature's display.
  const D = CONFIG.dungeon;
  const live = resting ? 0 : f.foeIds.length;
  // The members still to come are the real patrol's creatures, each kind n times.
  const def = !resting && f.patrolAt !== null ? patrolOf(r, f) : undefined;
  const comingIds = def ? comingIdsOf(def) : [];
  const coming = comingIds.length;
  const kind = (i: number): 'own' | 'pulled' | 'patrol' => (i < f.pulled ? 'own' : f.inc === 'patrol' ? 'patrol' : 'pulled');
  const specs: FoeSpec[] = [];
  const places: Array<readonly [number, number]> = [];
  // A wide boss steps back from its spot (its front would otherwise reach into the group).
  const shift = foe.boss && box ? Math.max(0, Math.round(box.front) - 26) : 0;
  for (let i = 0; i < live + coming; i++) {
    const k = kind(i);
    // Each in its own creature's display; a patrol still to come in its kind's.
    specs.push(i < live ? foeSpecAt(r, i) : runFoeSpec(r, creatureOf(game.content, comingIds[i - live]), i));
    places.push(foe.boss && i === 0 ? [ARENA_BOSS_X + shift, FLOOR + 1] : spotOf(k === 'own' ? i : i - f.pulled, k === 'own' ? ARENA_PACK_X : k === 'pulled' ? ARENA_PULLED_X : ARENA_PATROL_X));
  }
  const comb = game.combat;
  const from = resting ? Math.max(v.choreo.follows(brk!.key) ? v.choreo.seq : 0, r.restSeq) : v.choreo.follows(f) ? v.choreo.seq : comb.seq - f.seq;
  const cells = barViewOf(game).cells;
  const spells = game.content.spells;
  // The drawn members only (a pet of a raid's other seat fights in the engine but is not on this screen).
  const drawn = new Set(party.map((p) => p.mate));
  const fin: FightIn = {
    id: resting ? brk!.key : f,
    // A fight that has ended keeps playing the blows still on their way (the engine's records lead the screen by a lag).
    t: resting ? r.t : f.t + Math.min(f.after, 1000),
    after: o.after,
    party,
    foes: places,
    records: recordsSince(comb, from),
    seq: comb.seq,
    units: new Map([...f.units].filter(([, m]) => drawn.has(m))),
    totems: fightTotems(f.combat, new Map([...f.units].filter(([, m]) => drawn.has(m))), party).spots,
    foeUnits: new Map(resting ? [] : f.foeIds.map((id, i) => [id, i] as const)),
    hp: (id) => {
      const u = f.combat.units.get(id);
      // A break's bars follow the sim's life, the heals' amounts landing as the choreography has them.
      const mate = resting ? f.units.get(id) : undefined;
      if (mate && u) return { hp: mate.hp > 0 ? (mate.hp / 100) * u.stats.hpMax : 0, max: u.stats.hpMax };
      return u ? { hp: u.alive ? u.hp : 0, max: u.stats.hpMax } : null;
    },
    casting: (id) => f.combat.units.get(id)?.casting ?? null,
    spell: (id) => spells[id],
    slotOf: (id) => {
      const line = spells[id]?.line;
      const i = line ? cells.findIndex((c) => c.line.line === line) : -1;
      return i >= 0 ? i : null;
    },
    leeroy: !resting && f.inc === 'leeroy' && f.who ? { who: f.who, x: spotOf(0, ARENA_PULLED_X)[0] - 12, until: D.incidents.leeroy.runMs } : null,
    afk: away,
    big: !resting && foe.boss,
    reach: reachOf(specs[0] ?? foe.spec),
    height: (i) => foeHeight(specs[i] ?? foe.spec),
    victim: (id) => f.combat.units.get(id)?.target ?? null,
    closeMs: CONFIG.combat.closeMs,
    walkMs: walksOf(f.combat),
    morph: morphLook(game),
    mode: (id) => {
      const u = f.combat.units.get(id);
      return u ? foeMode(f.combat, u) : null;
    },
  };
  const frame = v.choreo.step(fin);
  if (!dead) {
    v.impacts.push(...(extras.size ? frame.impacts.filter((b) => !b.to || !extras.has(b.to)) : frame.impacts));
    v.presses.push(...frame.presses);
  }
  // The spells' effects start and age with the frame (render/fx-director.ts).
  v.fx.step(frame, party);

  const list: Array<{ feet: number; draw: () => void }> = [];
  // The floor's clutter first: among the bodies by its feet, behind one on a tie (the sort is stable).
  for (const d of nearDrawables(place, road, outside)) list.push({ feet: d.feet, draw: () => d.draw(g) });
  // The group.
  party.forEach((p, k) => {
    const m = p.mate;
    const act = frame.acts.get(m);
    const fallen = dead || act?.pose === 'lying';
    // (The fallen lie where they fell: the choreography keeps them there.)
    const x = Math.round(act?.x ?? p.home);
    // Hidden until their opener: see-through, like a partner away (who is never hidden). A prowling druid is their cat all along, with no flash of the shift.
    const hidden = !fallen && m !== away && memberHidden(game, m) && !frame.seen?.has(m);
    // A monster's Polymorph holds them: the sheep's sheet instead (render/combat.ts).
    const sheep: FoeSpec | null = !fallen && act?.morph !== undefined ? { display: act.morph } : null;
    const form = sheep ?? (m.pet || (!fallen && (act || hidden)) ? formOf(game, m, m.role) : null);
    let pose: Pose = fallen ? 'lying' : (act?.pose ?? 'ready');
    // A break: standing to cast a mend (and a moment after), else sitting to eat or drink (render/rest-pose.ts).
    let seat: [Pose, number] | null = null;
    if (resting && !fallen && !m.pet) {
      if (act?.pose === 'cast' || act?.pose === 'heal') brk!.held.set(m, now);
      const held = brk!.held.get(m);
      if (held !== undefined && now - held < REST_HOLD_MS) seat = act?.pose === 'cast' || act?.pose === 'heal' ? [act.pose, act.frame] : ['ready', 0];
      else {
        const u = f.combat.units.get(unitOf.get(m) ?? '');
        seat = mealPose(p.spec, m, m.me ? r.meal : null, !!u && u.stats.manaMax > 0, now, k);
      }
      pose = seat[0];
    }
    // The fallen: their fall as the choreography has it, or (the wipe) on the ground.
    const down = act?.pose === 'lying' ? act : undefined;
    const fr = seat && !form ? seat[1] : fallen ? (form ? formDeadFrame(form, down) : down ? actFrame(p.spec, down) : LYING_HELD)
      : (m.pet || sheep) && form ? petFrame(form, act, now, k) : form ? formFrame(form, act, act?.frame ?? 0) : act ? actFrame(p.spec, act) : 0;
    // A buff the body shows (render/combat.ts Veil): Fade's half-transparent body, Shadowform's violet one.
    const veil = fallen ? undefined : frame.veils?.get(m);
    const worn: Tint = m === away ? 'grey' : (act?.tint ?? 'none');
    const tint: Tint = veil?.shadow && worn === 'none' ? 'shadow' : worn;
    const gone = f.inc === 'dc' && f.who === m;
    if (m.me && !fallen) v.fx.levelUp(v.ding, x, p.feet);
    if (fallen && frame.rezzing.includes(m)) v.fx.rez(m.name, x, p.feet);
    list.push({
      feet: p.feet,
      draw: () => {
        if (gone) g.globalAlpha = 0.5;
        if (form && !foeBox(form)) return;
        if (extras.has(m)) g.filter = CROWD_SHADE;
        shadow(g, x, p.feet, form ? foeShadow(form) : 12);
        // Hidden until their opener: see-through, like a partner away.
        if (hidden && !gone) g.globalAlpha = HIDDEN_ALPHA;
        // Fade's and Shadowform's are the same see-through, and a blow does not end them.
        if (veil && !gone) g.globalAlpha = Math.min(g.globalAlpha, veil.alpha);
        // Facing the monster they fight (one that went past a melee has them turn round).
        const left = !fallen && !!act?.left;
        if (form) drawFoe(g, form, FORM_POSE[pose] ?? 'idle', fr, x, p.feet, { tint: f.t < 160 && !m.pet && !hidden ? 'white' : tint, right: !left, lit: v.hover === m.name });
        else drawActor(g, p.spec, pose, fr, x, p.feet, { tint: m.me && dingWhite(v.ding) ? 'white' : tint, lit: v.hover === m.name, left });
        g.globalAlpha = 1;
        g.filter = 'none';
        if (m.me && !fallen) achSparkle(g, x, p.feet, v.achFx);
      },
    });
    if (!fallen && !extras.has(m)) {
      const top = m.pet && form ? petTop(form, p.feet, false) : form ? formTop(form, p.feet) : headTop(p.spec, p.feet);
      v.plates.push({
        key: m.name, name: nameOf(game, m), col: classColor(game.content, m.cls), kind: 'mate', x, y: top, me: !!m.me,
        tag: m === away ? (f.inc === 'dc' ? tr('Déconnecté') : 'AFK') : undefined, frame: frameOf(m, r.mates), ...guildPlate(game, m),
      });
    }
  });
  // The monsters: they strike, flash when struck, fall, each at the size the client gives its creature. A skipped frame while a sheet loads.
  const front = frame.foes.findIndex((x, i) => x.alive && i < live);
  frame.foes.forEach((fa, i) => {
    // A patrol walks in from past the right edge at its own pace and reaches its place as the sim makes it live (afterMs).
    // A fight first seen after the walk began (resumed) keeps the old 700 ms fade from the join.
    const isPatrol = kind(i) === 'patrol';
    const after = D.incidents.patrol.afterMs;
    const placeX = places[i][0];
    const half = (foeBox(specs[i])?.w ?? 0) / 2;
    const walkStart = after - patrolWalkMs(placeX, half);
    if (isPatrol && !firstSeen.has(f)) firstSeen.set(f, f.t);
    const walking = isPatrol && (firstSeen.get(f) ?? 0) <= walkStart && f.t < after;
    // A patrol still to come is not on the field yet, but for its walk.
    if (i >= live && !(walking && f.t >= walkStart)) return;
    // Turned into a sheep, it is drawn as one: the sheep's sheet, size and shadow (render/monsters.ts foeDress).
    const spec = foeDress(specs[i], fa);
    const join = isPatrol && !walking && f.t < after + 700 && (firstSeen.get(f) ?? 0) > walkStart ? Math.max(0, Math.min(1, (f.t - after) / 700)) : 1;
    const feet = places[i][1];
    // A wipe: those still standing walk off to the right.
    const leaving = dead && fa.alive;
    const x = (walking ? Math.round(patrolX(f.t, placeX, after)) : Math.round(fa.x + PATROL_APPROACH_PX * (1 - join))) + (leaving ? Math.round(leaverPx(r.t)) : 0);
    // A body plays its fall, lies a while, then fades out (monsters.ts corpseAlpha); one being looted waits for its window to close.
    const alpha = fa.alive ? Math.min(1, join / 0.4) : Math.max(corpseAlpha(fa.since), corpseAlpha(CORPSE_MS + now - lootAt));
    if (alpha <= 0) return;
    // A patrol joining walks in over the ground it covers (time for a clip with no stride); otherwise the shared pose: dead, running,
    // casting, shooting, a blow, the pack's walk to its victim, standing (monsters.ts foePose).
    let [pose, fr] = foePose(spec, fa, now, i);
    if (walking) {
      const clip = monsterClip(foeKey(spec), 'walk');
      const gone = patrolX(f.t, placeX, after) - placeX;
      const start = patrolX(walkStart, placeX, after) - placeX;
      [pose, fr] = ['walk', clip.px > 0 ? frameByDistance(start - gone, clip.px, i) : frameByTime(now, clip.ms, i)];
    } else if (fa.alive && join < 1) {
      const clip = monsterClip(foeKey(spec), 'walk');
      [pose, fr] = ['walk', clip.px > 0 ? frameByDistance(PATROL_APPROACH_PX * join, clip.px, i) : frameByTime(now, clip.ms, i)];
    }
    if (leaving) [pose, fr] = leaverPose(spec, r.t, now, i);
    list.push({
      feet,
      draw: () => {
        if (!foeBox(spec)) return;
        g.globalAlpha = alpha;
        shadow(g, x + fa.dx, feet, foeShadow(spec));
        const right = leaving || (!walking && join >= 1 && fa.right);
        const top = drawFoe(g, spec, pose, fr, x + fa.dx, feet, { tint: fa.hit && fa.alive ? 'white' : 'none', right })!;
        g.globalAlpha = 1;
        const body = looting && !fa.alive ? foeSprite(spec, pose, fr, 'none', right) : null;
        if (body) lootSparkle(g, { x: Math.round(x + fa.dx - body.ax), y: top, w: body.c.width, h: body.c.height }, now, i + 1);
        if (fa.alive && !leaving && alpha > 0.6) v.plates.push({ key: `foe:${i}`, name: i === Math.max(0, front) ? foeNameAt(r, i) : '', col: '#ff6a5a', kind: 'foe', x: x + fa.dx, y: Math.max(8, top), hp: fa.hp, elite: foe.boss, skull: foe.boss });
      },
    });
  });
  // The shamans' totems, planted around their shaman once the fight is on screen and left where they stand until the next fight
  // plants its own (render/totem-field.ts). The wipe's frames keep them as they stand.
  if (o.fadeIn >= 0.6) {
    const T = fightTotems(f.combat, fin.units, party);
    v.totems.sync(f.combat, T.standing, T.spots, game.time, 0);
  }
  v.totems.step(game.time, 0);
  for (const p of v.totems.list) {
    const at = v.totems.place(p, 0, game.time);
    list.push({ feet: p.feet, draw: () => drawPlanted(g, p, at.x, at.alpha, now, game.time, v.choreo.totemPulse(p.id)) });
  }
  if (!dead) v.fx.draw(g, 'back');
  list.sort((a, b) => a.feet - b.feet).forEach((d) => d.draw());
  ambient.draw(g, 'front');
  if (!dead) {
    v.fx.draw(g, 'front');
  } else {
    // The wipe: the colors drain out, as in the zones.
    g.globalCompositeOperation = 'saturation';
    g.fillStyle = '#808080';
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(60,90,140,0.3)';
    g.fillRect(0, 0, W, H);
  }
  if (o.fadeIn < 1) dither(g, 1 - o.fadeIn, NIGHT);
}
