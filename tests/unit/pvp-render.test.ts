import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { initSheetTiming } from '../../src/assets/sheets.ts';
import { readFileSync } from 'node:fs';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { morphDisplays } from '../../src/content/displays.ts';
import { guildPlate, enemyFormOf, fightSpec, formOf, tradePose, lyingFrame, mateSpec } from '../../src/render/actor.ts';
import { POSE_FRAMES } from '../../src/render/body.ts';
import type { FightFrame, FightIn, FoeAct } from '../../src/render/combat.ts';
import type { CombatRecord } from '../../src/sim/combat/types.ts';
import { enemyLurks, forecastSource, pvpFoes, pvpSpecs, shownEnemy, leaveOnRoad, type ZoneView } from '../../src/render/zone-scene.ts';
import type { Ctx2D } from '../../src/render/pixel.ts';
import { comingPack, packAlpha, trackPack } from '../../src/render/road-pack.ts';
import { OX, setViewWidth, STAGE_W, W } from '../../src/render/stage.ts';
import { trackNodes } from '../../src/render/road-nodes.ts';
import { heroSheetOf, sceneDisplays } from '../../src/render/sheet.ts';
import type { Mate } from '../../src/sim/types.ts';
import { Choreo, pvpMode } from '../../src/render/combat.ts';
import { FLED_MS, LEAVER_HALF_PX, LEAVER_SPEED, LEAVER_WAIT_MS, leaveBehind, leaverPx, newWalk, pvpPose, stepWalk } from '../../src/render/walk.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { heroRank, personRank, rankTitle } from '../../src/sim/honor.ts';
import { heroSide } from '../../src/sim/loot-conditions.ts';
import { Game } from '../../src/sim/game.ts';
import { autopilot } from '../../src/sim/headless.ts';
import { canPlay, otherSide } from '../../src/sim/hero.ts';
import { rollPvp, type PvpEnemy } from '../../src/sim/pvp.ts';

/*
 * The enemy players of a PvP step, drawn as characters (render/zone-scene.ts pvpPose, render/walk.ts the body left behind):
 * every pair the roll can produce has a baked hero sheet, the choreography's act maps to a hero pose, the track with a PvP
 * step walks as the others do, and the bodies and the fled leave the road by their own clock.
 */

const MIN = 60_000;
const ELWYNN = 'zone:12';
const WESTFALL = 'zone:40';

const hero = (seed: number, zone: string, level: number): Game => {
  const g = new Game({ seed, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Guerrier' }), zone, level, equipment: dollOf(CONTENT, 'Guerrier', level, 'green') } });
  g.settings.invitePolicy = 'none';
  g.takeEvents();
  return g;
};

const act = (over: Partial<FoeAct> = {}): FoeAct => ({ x: 200, feet: 140, dx: 0, attacking: false, swing: -1, hit: false, alive: true, since: -1, hp: 1, walking: false, trod: 0, right: false, casting: -1, shooting: -1, fleeing: -1, morph: null, sway: 0, ...over });
const enemy = (over: Partial<PvpEnemy> = {}): PvpEnemy => ({ name: 'Ennemi', race: 'humain', cls: 'Mage', gender: 'm', role: 'dps', level: 20, ...over });

describe('the enemy druids, in their beasts as partners are', () => {
  const g = hero(1, WESTFALL, 30);
  const forms = (race: string) => CONTENT.races.find((r) => r.id === race)!.forms!;
  const asEnemy = (over: { role: Mate['role']; level: number; name?: string }) => enemyFormOf(g, { cls: 'Druide', race: 'tauren', ...over });
  const asMate = (role: Mate['role'], level: number) => formOf(g, { name: 'Griffe', cls: 'Druide', race: 'tauren', gender: 'f', role, traits: [], known: [], hp: 100, mana: 100, level } as unknown as Mate);

  it('a cat from Cat Form’s level, prowling included; a bear in a tank’s seat; a healer and a young druid on foot', () => {
    const { bear, cat } = forms('tauren');
    expect(asEnemy({ role: 'dps', level: 20 })).toEqual({ display: cat });
    expect(asEnemy({ role: 'dps', level: 40 })).toEqual({ display: cat });
    expect(asEnemy({ role: 'tank', level: 40 })).toEqual({ display: bear });
    expect(asEnemy({ role: 'heal', level: 40 })).toBeNull();
    expect(asEnemy({ role: 'dps', level: 12 })).toBeNull();
    expect(enemyFormOf(g, enemy({ cls: 'Voleur', level: 40 }))).toBeNull();
  });

  it('a partner gets the very same answer, at any level', () => {
    for (const level of [5, 12, 20, 24, 40, 60]) {
      for (const role of ['dps', 'tank', 'heal'] as const) expect(asMate(role, level), `${role} ${level}`).toEqual(asEnemy({ role, level, name: 'Griffe' }));
    }
  });

  it('wear a race’s own beast', () => {
    expect(enemyFormOf(g, enemy({ cls: 'Druide', race: 'elfe-de-la-nuit', role: 'dps', level: 40 }))).toEqual({ display: forms('elfe-de-la-nuit').cat });
  });

  it('have their sheets in before they come on: on the road ahead, and in the fight', () => {
    const { bear, cat } = forms('tauren');
    const h = hero(2, WESTFALL, 30);
    expect(sceneDisplays(h)).not.toContain(cat);
    h.zone.track[1] = { kind: 'pvp', pvp: [enemy({ cls: 'Druide', race: 'tauren', role: 'dps', level: 30 })] };
    expect(sceneDisplays(h)).toEqual(expect.arrayContaining([bear, cat]));
  });
});

describe('the enemy players of a PvP step, as characters', () => {
  it('every race × class the other side can field has a baked hero sheet, and so has every enemy the roll makes', () => {
    for (const race of CONTENT.races) {
      for (const cls of Object.keys(CONTENT.classes)) {
        if (!canPlay(CONTENT, race.id, cls)) continue;
        for (const gender of ['m', 'f'] as const) expect(heroSheetOf(CONTENT, { race: race.id, cls, gender }), `${race.id} ${cls} ${gender}`).toBeDefined();
      }
    }
    for (let seed = 1; seed <= 20; seed++) {
      const g = hero(seed, WESTFALL, 30);
      const r = g.rng.pvp.fork();
      for (let i = 0; i < 20; i++) {
        for (const e of rollPvp(g, r)) {
          expect(otherSide(CONTENT, g.player.race)).toBe(CONTENT.races.find((x) => x.id === e.race)!.faction);
          expect(heroSheetOf(CONTENT, e), `${e.race} ${e.cls} ${e.gender}`).toBeDefined();
          expect(mateSpec(CONTENT, e).sheet).toBeDefined();
        }
      }
    }
  });

  it('maps the foe’s act to a hero pose: ready, walk, the class’s blow, flinch, fall', () => {
    // Painted (no sheet): the sheets' timings are registered at boot only.
    const painted = (cls: string) => ({ ...mateSpec(CONTENT, enemy({ cls })), sheet: undefined });
    const warrior = painted('Guerrier');
    const mage = painted('Mage');
    const hunter = painted('Chasseur');
    expect(pvpPose(warrior, act(), false, 0)[0]).toBe('ready');
    expect(pvpPose(warrior, undefined, false, 0)[0]).toBe('ready');
    // Coming on while the group walks up, and the pack's walk to its victim.
    expect(pvpPose(warrior, undefined, true, 40)[0]).toBe('walk');
    expect(pvpPose(warrior, act({ walking: true, trod: 12 }), false, 0)[0]).toBe('walk');
    expect(pvpPose(warrior, act({ attacking: true, swing: 0.5 }), false, 0)[0]).toBe('strike');
    expect(pvpPose(mage, act({ attacking: true, swing: 0.5 }), false, 0)[0]).toBe('cast');
    expect(pvpPose(hunter, act({ attacking: true, swing: 0.99 }), false, 0)).toEqual(['shoot', POSE_FRAMES.shoot - 1]);
    expect(pvpPose(warrior, act({ hit: true }), false, 0)[0]).toBe('hit');
    const down = pvpPose(warrior, act({ alive: false, since: 300 }), false, 0);
    expect(down).toEqual(['lying', lyingFrame(warrior, 300)]);
    // Long after the fall the body lies on its last frame.
    expect(pvpPose(warrior, act({ alive: false, since: 99_999 }), false, 0)[1]).toBe(POSE_FRAMES.lying - 1);
  });

  it('plays the cast pose while an enemy casts, a shot on the shoot row, and a melee class’s special as its swing', () => {
    const painted = (cls: string) => ({ ...mateSpec(CONTENT, enemy({ cls })), sheet: undefined });
    expect(pvpPose(painted('Mage'), act({ casting: 0.4 }), false, 0, 0, 0)[0]).toBe('cast');
    expect(pvpPose(painted('Mage'), act({ casting: 0.4 }), false, 0, 0, 0)[1]).toBeLessThan(POSE_FRAMES.cast);
    expect(pvpPose(painted('Chasseur'), act({ shooting: 0.2 }), false, 0)).toEqual(['shoot', 0]);
    expect(pvpPose(painted('Chasseur'), act({ shooting: 0.9 }), false, 0)).toEqual(['shoot', 1]);
    expect(pvpPose(painted('Guerrier'), act({ casting: 0.5 }), false, 0)[0]).toBe('strike');
    // A fall comes before the cast.
    expect(pvpPose(painted('Mage'), act({ casting: 0.5, alive: false, since: 99_999 }), false, 0)[0]).toBe('lying');
  });

  it('has an enemy mage and a healer hold their spot (and stand back) while the warrior walks in on the party’s caster', () => {
    const g = hero(6, ELWYNN, 20);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    g.zone.task = null;
    g.zone.track[2] = { kind: 'pvp', pvp: [enemy({ cls: 'Prêtre', role: 'heal', level: 15 }), enemy({ cls: 'Mage', level: 15 }), enemy({ cls: 'Guerrier', level: 15 })] };
    g.zone.outing = 2;
    let modes: Array<'ranged' | 'melee'> | null = null;
    for (let t = 0; g.zone.outing <= 2 && !modes; t += CONFIG.tickMs) {
      expect(t).toBeLessThan(6 * MIN);
      autopilot(g, { loot: 'take' });
      g.step();
      const F = g.zone.fight;
      if (F?.pvp && g.zone.phase === 'fight') modes = F.foeIds.slice(0, 3).map((id) => pvpMode(F.combat, F.combat.units.get(id)!));
    }
    expect(modes).toEqual(['ranged', 'ranged', 'melee']);
  });

  it('picks the pick at a vein, the standing loop at an herb or a skinned corpse', () => {
    expect(tradePose('mining')).toBe('mine');
    expect(tradePose('herbalism')).toBe('gather');
    expect(tradePose('skinning')).toBe('gather');
    expect(tradePose(undefined)).toBe('cast');
  });

  it('a track with a PvP step walks up to it and fights it as it does a monster, and the road after it is clear', () => {
    const g = hero(3, ELWYNN, 20);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    g.zone.task = null;
    g.zone.track[2] = { kind: 'pvp', pvp: [enemy({ cls: 'Guerrier', level: 15 })] };
    g.zone.outing = 2;
    const w = newWalk();
    let fought = false;
    for (let t = 0; g.zone.outing <= 2; t += CONFIG.tickMs) {
      expect(t).toBeLessThan(6 * MIN);
      autopilot(g, { loot: 'take' });
      g.step();
      stepWalk(w, g);
      trackNodes(g, w);
      if (g.zone.fight?.pvp && g.zone.phase === 'fight') fought = true;
    }
    expect(fought).toBe(true);
    expect(w.nodes).toHaveLength(0);
  });

  it('leaves the enemy bodies lying then fading on their clock, and the fled riding off for a shorter one', () => {
    const g = hero(4, ELWYNN, 20);
    const w = newWalk();
    stepWalk(w, g);
    const spec = mateSpec(CONTENT, enemy());
    leaveBehind(w, { kind: 'body', spec, fell: g.time }, 230, 146);
    leaveBehind(w, { kind: 'body', spec, fell: g.time, fled: true }, 230, 150);
    expect(w.behind).toHaveLength(2);
    // Walked a long way on, the lying body is still there (in sight) while the one who rode off is gone with its time.
    w.x += 40;
    g.time += FLED_MS;
    w.at = g.time;
    stepWalk(w, g);
    expect(w.behind.map((b) => b.what.kind)).toEqual(['body']);
    expect((w.behind[0].what as { fled?: boolean }).fled).toBeUndefined();
    g.time += 6000;
    w.at = g.time;
    stepWalk(w, g);
    expect(w.behind).toHaveLength(0);
  });
});

describe('the monsters that won', () => {
  it('stand a moment over the body, walk off to the right and are dropped once out of the scene', () => {
    const g = hero(4, ELWYNN, 20);
    const w = newWalk();
    stepWalk(w, g);
    leaveBehind(w, { kind: 'leaver', spec: { display: 1 }, from: g.time, i: 0 }, 230, 146);
    expect(leaverPx(LEAVER_WAIT_MS)).toBe(0);
    const step = (ms: number) => {
      g.time += ms;
      w.at = g.time;
      stepWalk(w, g);
    };
    step(2000);
    expect(w.behind).toHaveLength(1);
    step((W + LEAVER_HALF_PX) / LEAVER_SPEED);
    expect(w.behind).toHaveLength(0);
  });

  it('are the enemy players too after a PvP wipe: those standing walk off past the fled’s clock, the killed one lies', () => {
    const g = hero(7, ELWYNN, 20);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    g.zone.task = null;
    g.zone.track[2] = { kind: 'pvp', pvp: [enemy({ cls: 'Guerrier', level: 18 }), enemy({ cls: 'Mage', level: 17 })] };
    g.zone.outing = 2;
    for (let t = 0; !(g.zone.fight?.pvp && g.zone.phase === 'fight'); t += CONFIG.tickMs) {
      expect(t).toBeLessThan(6 * MIN);
      autopilot(g, { loot: 'take' });
      g.step();
    }
    const F = g.zone.fight!;
    F.combat.units.get(F.foeIds[1])!.alive = false;
    F.combat.over = 'wipe';
    g.zone.phase = 'mourn';
    const w = newWalk();
    stepWalk(w, g);
    leaveOnRoad(g, w, 230, new Choreo(), {} as ZoneView, false);
    const bodies = () => w.behind.flatMap((b) => (b.what.kind === 'body' ? [b.what] : []));
    expect(bodies().map((b) => [b.fled ?? false, b.leaving ?? false])).toEqual([[true, true], [false, false]]);
    g.time += FLED_MS + 100;
    w.at = g.time;
    stepWalk(w, g);
    expect(bodies().filter((b) => b.leaving)).toHaveLength(1);
    g.time += (W + LEAVER_HALF_PX) / LEAVER_SPEED;
    w.at = g.time;
    stepWalk(w, g);
    expect(bodies().filter((b) => b.leaving)).toHaveLength(0);
  });
});

describe('the enemy players on the road ahead', () => {
  afterEach(() => setViewWidth(STAGE_W));

  for (const width of [384, 432, 504]) {
    it(`at ${width} px they come into view whole with the ground, and the pull begins on them without a jump`, () => {
      setViewWidth(width);
      const g = hero(3, WESTFALL, 30);
      const z = g.zone;
      const w = newWalk();
      stepWalk(w, g);
      z.track = [{ kind: 'fight' } as never, { kind: 'pvp', pvp: rollPvp(g, g.rng.pvp.fork()) } as never, { kind: 'fight' } as never];
      z.outing = 1;
      z.task = null;
      let seen: number | null = null;
      let coming = null;
      for (let i = 0; i < 20_000 && !coming; i++) {
        g.step();
        stepWalk(w, g);
        trackPack(g, w);
        const p = w.pack;
        if (p?.look.kind === 'pvp' && p.seen && seen === null) seen = packAlpha(p, g.time);
        if (z.phase === 'come' && z.fight?.pvp && w.pull) {
          coming = comingPack(g, w, OX + Math.round(z.mobX + w.x) - Math.round(w.x));
          break;
        }
      }
      expect(seen, 'the forecast stood on the road').not.toBeNull();
      expect(seen).toBe(1);
      expect(coming, 'the fight is the forecast').not.toBeNull();
      expect(coming!.alpha).toBe(1);
      expect(Math.abs(w.pack!.delta)).toBeLessThanOrEqual(6);
    });
  }
});

describe('an enemy player who hides, unseen until their opener', () => {
  beforeAll(() => initSheetTiming(JSON.parse(readFileSync('src/assets/sheets/timing.json', 'utf8'))));
  const g = hero(7, ELWYNN, 20);
  g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
  g.zone.task = null;
  g.zone.track[2] = { kind: 'pvp', pvp: [enemy({ cls: 'Voleur', level: 18 }), enemy({ cls: 'Mage', level: 17 })] };
  g.zone.outing = 2;
  for (let t = 0; !(g.zone.fight?.pvp && (g.zone.phase === 'come' || g.zone.phase === 'fight')); t += CONFIG.tickMs) {
    expect(t).toBeLessThan(6 * MIN);
    autopilot(g, { loot: 'take' });
    g.step();
  }
  const F = g.zone.fight!;
  const source = { enemies: F.pvp!, pets: [], specs: pvpSpecs(g, F), fight: F };
  const drawn = (frame: FightFrame | null): number => {
    const list: Array<{ feet: number; draw: () => void }> = [];
    const plates: unknown[] = [];
    pvpFoes({} as Ctx2D, g, 0, source, newWalk(), 300, frame, false, 1, list, plates as never);
    return list.length;
  };
  const frameOf = (seen: number[], foes = [act(), act()]) => ({ foes, foeSeen: new Set(seen) }) as unknown as FightFrame;

  it('the rogue lurks, the mage does not', () => {
    expect(enemyLurks(F, 0)).toBe(true);
    expect(enemyLurks(F, 1)).toBe(false);
  });

  it('pushes no draw for the unseen rogue, then both once foeSeen holds them', () => {
    expect(drawn(frameOf([]))).toBe(1);
    expect(drawn(frameOf([0]))).toBe(2);
  });

  it('in the come phase (no frame), only the mage is drawn', () => {
    expect(drawn(null)).toBe(1);
  });

  it('a dead rogue is drawn: the body shows', () => {
    expect(drawn(frameOf([], [act({ alive: false, since: 100 }), act()]))).toBe(2);
  });

  it('the target frame shows the mage while the rogue is unseen, the rogue once seen', () => {
    expect(shownEnemy(F, 0, new Set())).toBe(1);
    expect(shownEnemy(F, 0, new Set([0]))).toBe(0);
    expect(shownEnemy(F, 1, new Set())).toBe(1);
  });

  it('a pet index in front falls back to an enemy player', () => {
    expect(shownEnemy(F, F.pvp!.length + 3, new Set([0]))).toBe(0);
  });

  it('the road-ahead forecast draws the mage and not the rogue, as the fight will', () => {
    const list: Array<{ feet: number; draw: () => void }> = [];
    pvpFoes({} as Ctx2D, g, 0, forecastSource(g, { kind: 'pvp', enemies: F.pvp! } as never), newWalk(), 300, null, false, 1, list, [] as never);
    expect(list.length).toBe(1);
  });

  it('shows nobody when every enemy player is unseen', () => {
    const alone = { ...F, pvp: [F.pvp![0]], foeIds: [F.foeIds[0]] } as typeof F;
    expect(shownEnemy(alone, 0, undefined)).toBeNull();
    expect(shownEnemy(alone, 0, new Set([0]))).toBe(0);
  });
});

describe('the choreography does not aim at an enemy nobody sees', () => {
  function warrior() {
    const g = new Game({ content: CONTENT, seed: 7, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 20 } });
    const me = g.group[0];
    const stable = {};
    const life: Record<string, { hp: number; max: number }> = { hero: { hp: 300, max: 300 }, foe0: { hp: 200, max: 200 }, foe1: { hp: 200, max: 200 } };
    const records: CombatRecord[] = [];
    let cursor = 0;
    const base = (t: number): FightIn => {
      const fresh = records.slice(cursor);
      cursor = records.length;
      return {
        id: stable, t, after: 0, party: [{ mate: me, spec: fightSpec(g, me, true), home: 167, feet: 146, spells: [] }], foes: [[240, 150], [262, 150]],
        records: fresh, seq: cursor, units: new Map([['hero', me]]), foeUnits: new Map([['foe0', 0], ['foe1', 1]]), hp: (u) => life[u] ?? null,
        spell: () => undefined, slotOf: () => null, leeroy: null, afk: null, big: false, lurks: (i) => i === 0,
      };
    };
    const rec = (r: Partial<CombatRecord> & Pick<CombatRecord, 't' | 'kind' | 'by' | 'to'>) => records.push({ spell: 0, school: 'physical', ...r });
    return { me, base, rec };
  }

  it('aims at the one in sight, waits in its slot when only the hidden one stands, and runs in when it shows', () => {
    const { me, base, rec } = warrior();
    const c = new Choreo();
    let t = 0;
    for (; t <= 200; t += 16) c.step(base(t));
    expect(c.front!.i).toBe(1);
    expect(c.front!.unseen).toBe(false);
    // The one in sight falls: only the hidden foe stands.
    rec({ t: 250, kind: 'kill', by: 'hero', to: 'foe1', amount: 0 });
    for (; t <= 2500; t += 16) c.step(base(t));
    expect(c.front!.unseen).toBe(true);
    expect(c.step(base(t)).acts.get(me)!.x).toBe(167);
    // It opens: it is seen, and the warrior runs toward it.
    rec({ t: 2600, kind: 'hit', by: 'foe0', to: 'hero', amount: 10 });
    let x = 167;
    for (t += 16; t <= 5000; t += 16) x = c.step(base(t)).acts.get(me)!.x;
    expect(c.front!.unseen).toBe(false);
    expect(x).toBeGreaterThan(167);
  });
});

describe('an enemy mage’s sheep', () => {
  beforeAll(() => initSheetTiming(JSON.parse(readFileSync('src/assets/sheets/timing.json', 'utf8'))));

  it('has the transform looks in before the cast: the road ahead of an enemy mage loads them, a warrior’s does not', () => {
    const sheep = morphDisplays(CONTENT);
    const h = hero(3, ELWYNN, 20);
    expect(sceneDisplays(h)).not.toEqual(expect.arrayContaining(sheep));
    h.zone.track[1] = { kind: 'pvp', pvp: [enemy({ cls: 'Guerrier', level: 18 })] };
    expect(sceneDisplays(h)).not.toEqual(expect.arrayContaining(sheep));
    h.zone.track[1] = { kind: 'pvp', pvp: [enemy({ cls: 'Mage', level: 18 })] };
    expect(sceneDisplays(h)).toEqual(expect.arrayContaining(sheep));
  });

  it('an enemy player under a morph is drawn from the sheep’s sheet, not the character’s (the sheet is not loaded here: the draw asks for it by display)', () => {
    const g = hero(3, ELWYNN, 20);
    const e = enemy({ cls: 'Mage', level: 18 });
    const [display] = morphDisplays(CONTENT);
    const list: Array<{ feet: number; draw: () => void }> = [];
    const source = { enemies: [e], pets: [], specs: [{ sheet: null }], fight: undefined };
    const frame = { foes: [act({ morph: display })] } as unknown as FightFrame;
    pvpFoes({} as Ctx2D, g, 0, source as never, newWalk(), 300, frame, false, 1, list, [] as never);
    expect(list.length).toBe(1);
    expect(() => list[0].draw()).toThrow(new RegExp(`creature display ${display}\\b`));
  });
});

describe('a foe’s Blizzard is one storm, left where it was cast', () => {
  const BLIZZARD = 10;
  it('makes one held area for the channel and its ticks, and keeps its spot while the party moves', () => {
    const g = new Game({ content: CONTENT, seed: 7, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 20 } });
    const me = g.group[0];
    const spell = CONTENT.spells[BLIZZARD];
    expect(spell.channelMs).toBeGreaterThan(0);
    const records: CombatRecord[] = [
      { t: 100, kind: 'cast', by: 'foe0', to: 'hero', spell: BLIZZARD, school: 'frost', amount: 0 },
      ...[1100, 2100, 3100, 4100].map((t): CombatRecord => ({ t, kind: 'hit', by: 'foe0', to: 'hero', spell: BLIZZARD, school: 'frost', amount: 10 })),
    ];
    const c = new Choreo();
    const seen: Array<{ id: unknown; x: number; feet: number; w: number; held: boolean }> = [];
    const stable = {};
    let cursor = 0;
    for (let t = 0; t <= 5000; t += 16) {
      const fresh = records.filter((r) => r.t <= t).slice(cursor);
      cursor += fresh.length;
      const home = 167 + Math.min(100, t / 20);
      const fr = c.step({
        id: stable, t, after: 0, party: [{ mate: me, spec: fightSpec(g, me, true), home, feet: 146, spells: [] }], foes: [[300, 150]],
        records: fresh, seq: cursor, units: new Map([['hero', me]]), foeUnits: new Map([['foe0', 0]]), hp: () => ({ hp: 100, max: 100 }),
        spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
      });
      for (const a of fr.areas) seen.push({ id: a.id, x: a.x, feet: a.feet, w: a.w, held: a.held });
    }
    expect(seen.length).toBeGreaterThan(10);
    expect(new Set(seen.map((a) => a.id)).size).toBe(1);
    expect(seen.every((a) => a.held)).toBe(true);
    expect(new Set(seen.map((a) => a.x)).size).toBe(1);
  });
});

describe('a member’s Blizzard is one storm too', () => {
  it('its damage ticks start no area of their own next to the channel’s held one', () => {
    const g = new Game({ content: CONTENT, seed: 7, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Mage' }), level: 20 } });
    const me = g.group[0];
    const records: CombatRecord[] = [
      { t: 100, kind: 'cast', by: 'hero', to: 'foe0', spell: 10, school: 'frost', amount: 0 },
      ...[1100, 2100, 3100, 4100].map((t): CombatRecord => ({ t, kind: 'hit', by: 'hero', to: 'foe0', spell: 10, school: 'frost', amount: 10 })),
    ];
    const c = new Choreo();
    const ids = new Set<unknown>();
    const stable = {};
    let cursor = 0;
    for (let t = 0; t <= 5000; t += 16) {
      const fresh = records.filter((r) => r.t <= t).slice(cursor);
      cursor += fresh.length;
      const fr = c.step({
        id: stable, t, after: 0, party: [{ mate: me, spec: fightSpec(g, me, true), home: 167, feet: 146, spells: [] }], foes: [[300, 150]],
        records: fresh, seq: cursor, units: new Map([['hero', me]]), foeUnits: new Map([['foe0', 0]]), hp: () => ({ hp: 100, max: 100 }),
        spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
      });
      for (const a of fr.areas) ids.add(a.id);
    }
    expect(ids.size).toBe(1);
  });
});

describe('the rank title on a plate', () => {
  const g = hero(9, ELWYNN, 60);
  const mate = (name: string): Mate => ({ name, cls: 'Guerrier', level: 60 }) as unknown as Mate;
  const names = Array.from({ length: 400 }, (_, i) => `Joueur${i}`);
  it('a person whose name gives a rank has a titled plate, one without has none', () => {
    const ranked = names.find((n) => personRank(n, 60) > 0)!;
    const bare = names.find((n) => personRank(n, 60) === 0)!;
    expect(guildPlate(g, mate(ranked)).title).toBe(rankTitle(heroSide(g), personRank(ranked, 60)));
    expect(guildPlate(g, mate(bare)).title).toBeUndefined();
  });
  it('the hero’s plate carries their own rank', () => {
    const me = { ...mate('Moi'), me: true } as Mate;
    expect(guildPlate(g, me).title).toBeUndefined();
    g.player.honor.rp = 5000;
    expect(guildPlate(g, me).title).toBe(rankTitle(heroSide(g), heroRank(g.player)));
    expect(guildPlate(g, me).title).toBeTruthy();
  });
});
