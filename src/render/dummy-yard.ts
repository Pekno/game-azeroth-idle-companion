import { classColor } from '../content/index.ts';
import type { Game } from '../sim/game.ts';
import { recordsSince } from '../sim/combat-log.ts';
import { CONFIG } from '../sim/config.ts';
import { closed, shooter } from '../sim/combat/index.ts';
import { barViewOf } from '../sim/bar-cells.ts';
import { isCasterPet } from '../sim/pet.ts';
import type { Mate } from '../sim/types.ts';
import { achSparkle } from './ach-fx.ts';
import { actFrame, drawActor, fightSpec, formOf, guildPlate, headTop, type Tint } from './actor.ts';
import type { Pose } from './body.ts';
import type { FightFrame, FightIn, Fighter } from './combat.ts';
import { frameOnce } from './clock.ts';
import { dingWhite } from './ding-fx.ts';
import { corpseAlpha, drawFoe, foeBox, foeDress, foeHeight, foePose, type FoeSpec } from './monsters.ts';
import { W, type Ctx2D } from './pixel.ts';
import { MONSTER_FRAMES, monsterClip } from './sheet.ts';
import { fightTotems, handOf } from './slots.ts';
import { drawPlanted } from './totem-fx.ts';
import { FEET, type TownSpot } from './town-style.ts';
import { townOf, type Layer, type TownStage, type Yard } from './inn-scene.ts';
import { FORM_POSE, foeShadow, formDeadFrame, formFrame, formTop, frameOf, morphLook, nameOf, petFrame, petTop, reachOf, shadow } from './zone-scene.ts';

/*
 * The Town's training yard: the dummy (the client's woodendummy.m2, base.json `dummy`) stands on the street between the class
 * trainer's hall and the stables (render/town-style.ts 'dummy'), facing the hero, wherever the Town is drawn (the night's street
 * and the flight's two Town legs). While the Mannequin tab's fight runs (sim/dummy.ts: g.dummy.fight) it is played for real, as a
 * dungeon's is (render/arena.ts): the engine's records through the choreography (render/combat.ts), the spells' effects
 * (render/fx-director.ts), the blows' numbers (the frame's impacts, ui/app.ts), the hero's pet or demon and the shaman's totems; the
 * dummy spins (its `hit` row) under each blow. Pure view: nothing here touches the sim.
 *
 * (The zone scene hands `YARD` to the Town's scenes: this module reads the zone scene's helpers, which need a DOM canvas, so inn-scene.ts and its tests never import it.
 * The two modules import each other; neither reads the other at load.)
 */

/** The feet lines of the dummy, the hero and their pet (the pet in front of the hero's line, as in a dungeon). */
const DUMMY_FEET = FEET + 1;
const HERO_FEET = FEET + 4;
const PET_FEET = FEET + 7;
/** How far from the hero a pet stands (a melee pet in front, a caster pet behind). */
const PET_AHEAD = 13;
const FOE_COLOR = '#ff6a5a';
const PICKED = '#ffd36b';
const OTHER = '#8a93a3';

/** Does the Town play the dummy's fight now: the window's tab is the Mannequin (the view puts it there while a fight runs) and a fight runs? */
export const yardFighting = (game: Game, tab: TownSpot | null): boolean => tab === 'dummy' && game.mode === 'zone' && game.dummy.fight !== null;

/** When the dummy was last struck, and whether the last frame showed the flash (the spin starts on a new blow). */
let struckAt = -1e9;
let flashing = false;

/** The dummy's pose now: spinning in its `hit` row for a moment after each blow, else the shared creature pose (standing). */
function dummyPose(look: FoeSpec, fa: FightFrame['foes'][number] | undefined, now: number): ['idle' | 'hit', number] | ReturnType<typeof foePose> {
  const hit = !!fa?.hit && fa.alive;
  if (hit && !flashing) struckAt = now;
  flashing = hit;
  const clip = monsterClip(look.display, 'hit');
  const since = now - struckAt;
  if (since >= 0 && since < clip.ms * MONSTER_FRAMES) return ['hit', frameOnce(since, clip.ms, MONSTER_FRAMES)];
  return foePose(look, fa, now, 0);
}

/** What the zone scene hands the Town's scenes (render/inn-scene.ts Yard). */
export const YARD: Yard = { fighting: yardFighting, draw: drawYard };

/**
 * Draws the yard into `list`: the dummy at its spot (on screen at `ox`), and, with `hero` (the hero's x on the street: the fight
 * is on), the fight with the hero and their pet. Pushes the hero's name and the dummy's onto `v.plates` when `named`, the blows onto
 * `v.impacts` and `v.presses`, steps `v.fx` with the frame. Returns whether the fight is played (the caller then leaves the hero out).
 */
export function drawYard(g: Ctx2D, game: Game, now: number, ox: number, v: TownStage, list: Layer[], named: boolean, hero: number | null): boolean {
  const L = townOf(game, game.zoneDef().id);
  const d = game.dummy;
  const f = d.fight;
  const look: FoeSpec = { display: game.content.dummy.display };
  // No Mannequin page open: no dummy to draw (it starts at a capital's only).
  if (L.spots.dummy === undefined) return false;
  const dx = Math.round(L.spots.dummy) - ox;
  const name = game.content.dummy.name;
  v.totems.begin(now, 'town');
  if (!f || hero === null) {
    v.choreo.idle();
    v.totems.clear();
    flashing = false;
    if (dx > -40 && dx < W + 40) {
      list.push({
        feet: DUMMY_FEET,
        draw: () => {
          if (!foeBox(look)) return;
          shadow(g, dx, DUMMY_FEET, foeShadow(look));
          const [pose, fr] = foePose(look, undefined, now, 0);
          const top = drawFoe(g, look, pose, fr, dx, DUMMY_FEET);
          if (named && top !== null) v.plates.push({ key: 'npc:dummy', name, col: v.townTab === 'dummy' ? PICKED : OTHER, kind: 'npc', x: dx, y: top });
        },
      });
    }
    return false;
  }

  // The party: the hero and their pet (the units of the fight), the hero at his spot, a pet beside him.
  const hx = Math.round(hero) - ox;
  const boss = d.level === 'boss';
  const party: Fighter[] = [];
  let pets = 0;
  for (const [id, m] of d.units) {
    const u = f.units.get(id);
    const close = !!u && shooter(u) && closed(f, u);
    if (m.pet) {
      const behind = !!m.creature && isCasterPet(game.content, m.creature);
      party.push({ mate: m, spec: fightSpec(game, m, close), home: hx + (behind ? -PET_AHEAD : PET_AHEAD), feet: PET_FEET - 2 * pets++, spells: [], hand: handOf(game, m) });
    } else party.push({ mate: m, spec: fightSpec(game, m, close, m.role), home: hx, feet: HERO_FEET, spells: [], hand: handOf(game, m) });
  }
  const comb = game.combat;
  // A new fight starts from the ring's end: what the ring holds is the zone's fights' (the dummy's fight has pulled only what came after its first records, which are the starting gains).
  const from = v.choreo.follows(f) ? v.choreo.seq : comb.seq;
  const cells = barViewOf(game).cells;
  const spells = game.content.spells;
  const fin: FightIn = {
    id: f,
    t: d.t,
    after: 0,
    party,
    foes: [[dx, DUMMY_FEET]],
    records: recordsSince(comb, from),
    seq: comb.seq,
    units: d.units,
    totems: fightTotems(f, d.units, party).spots,
    foeUnits: new Map([[d.foeId, 0]]),
    hp: (id) => {
      const u = f.units.get(id);
      return u ? { hp: u.alive ? u.hp : 0, max: u.stats.hpMax } : null;
    },
    spell: (id) => spells[id],
    slotOf: (id) => {
      const line = spells[id]?.line;
      const i = line ? cells.findIndex((c) => c.line.line === line) : -1;
      return i >= 0 ? i : null;
    },
    leeroy: null,
    afk: null,
    big: boss,
    reach: reachOf(look),
    height: () => foeHeight(look),
    // The dummy never goes after anyone: it stays on its spot whoever fights from afar (the pack's walk to a ranged victim is not its).
    victim: (id) => (id === d.foeId ? null : f.units.get(id)?.target ?? null),
    closeMs: CONFIG.combat.closeMs,
    morph: morphLook(game),
    stay: true,
  };
  const frame = v.choreo.step(fin);
  v.impacts.push(...frame.impacts);
  v.presses.push(...frame.presses);
  // The spells' effects start and age with the frame.
  v.fx.step(frame, party);

  // The dummy: it spins under each blow and never falls.
  const fa = frame.foes[0];
  list.push({
    feet: DUMMY_FEET,
    draw: () => {
      if (!foeBox(look)) return;
      const spec = foeDress(look, fa);
      const [pose, fr] = dummyPose(spec, fa, now);
      if (fa && !fa.alive) g.globalAlpha = corpseAlpha(fa.since);
      shadow(g, dx, DUMMY_FEET, foeShadow(spec));
      const top = drawFoe(g, spec, pose, fr, dx, DUMMY_FEET, { tint: fa?.hit && fa.alive ? 'white' : 'none' });
      g.globalAlpha = 1;
      if (top === null) return;
      if (named) v.plates.push({ key: 'foe:0', name, col: FOE_COLOR, kind: 'foe', x: dx, y: top, hp: 1, elite: boss, skull: boss });
    },
  });

  // The party, as a dungeon's: the choreography's pose, place and tint; a pet or a druid in a form on its beast's rows.
  party.forEach((p, k) => {
    const m: Mate = p.mate;
    const act = frame.acts.get(m);
    const x = Math.round(act?.x ?? p.home);
    const sheep: FoeSpec | null = act?.morph !== undefined ? { display: act.morph } : null;
    const form = sheep ?? (m.pet || act ? formOf(game, m, m.role) : null);
    const pose: Pose = act?.pose ?? 'ready';
    const fallen = act?.pose === 'lying';
    const fr = fallen ? (form ? formDeadFrame(form, act) : act ? actFrame(p.spec, act) : 0)
      : (m.pet || sheep) && form ? petFrame(form, act, now, k) : form ? formFrame(form, act, act?.frame ?? 0) : act ? actFrame(p.spec, act) : 0;
    const tint: Tint = act?.tint ?? 'none';
    if (m.me) v.fx.levelUp(v.ding, x, p.feet);
    list.push({
      feet: p.feet,
      draw: () => {
        if (form && !foeBox(form)) return;
        shadow(g, x, p.feet, form ? foeShadow(form) : 12);
        const left = !fallen && !!act?.left;
        if (form) drawFoe(g, form, FORM_POSE[pose] ?? 'idle', fr, x, p.feet, { tint, right: !left, lit: v.hover === m.name });
        else drawActor(g, p.spec, pose, fr, x, p.feet, { tint: m.me && dingWhite(v.ding) ? 'white' : tint, lit: v.hover === m.name, left });
        if (m.me) achSparkle(g, x, p.feet, v.achFx);
      },
    });
    if (named && !fallen) {
      const top = m.pet && form ? petTop(form, p.feet, false) : form ? formTop(form, p.feet) : headTop(p.spec, p.feet);
      v.plates.push({ key: m.name, name: nameOf(game, m), col: classColor(game.content, m.cls), kind: 'mate', x, y: top, me: !!m.me, frame: frameOf(m, game.group), ...guildPlate(game, m) });
    }
  });

  // The shamans' totems, planted around their shaman once the fight is on (render/totem-field.ts).
  const T = fightTotems(f, d.units, party);
  v.totems.sync(f, T.standing, T.spots, game.time, 0);
  v.totems.step(game.time, 0);
  for (const t of v.totems.list) {
    const at = v.totems.place(t, 0, game.time);
    list.push({ feet: t.feet, draw: () => drawPlanted(g, t, at.x, at.alpha, now, game.time, v.choreo.totemPulse(t.id)) });
  }
  return true;
}
