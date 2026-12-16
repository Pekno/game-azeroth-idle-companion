import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { startZoneFor } from '../../src/content/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { questEntry } from '../../src/sim/quests.ts';
import { Game } from '../../src/sim/game.ts';
import { newSave } from '../../src/sim/player.ts';
import { catchUp } from '../../src/sim/offline.ts';
import { planWork } from '../../src/sim/zone/plan.ts';
import { ensureLeg, heroAt, homeSpot, homeYards, standAt } from '../../src/sim/zone/walk.ts';

/*
 * Where a new hero starts (issue #285, the owner, 2026-12-08: « A dwarf of gnome spawn at like 1meter of his first few quests »): at its race's own spot from the
 * dump's playercreateinfo (`hero.startAt`), which is also its home (Classic binds the Hearthstone to the starting location) until it first stands at an inn or
 * enters another zone. An old save has none and starts at the inn as before.
 */

const START = CONTENT.hero.startAt!;
const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const RACES: Array<[string, string]> = [['nain', 'Guerrier'], ['gnome', 'Mage'], ['humain', 'Guerrier'], ['orc', 'Guerrier'], ['troll', 'Mage'], ['elfe-de-la-nuit', 'Druide'], ['mort-vivant', 'Prêtre'], ['tauren', 'Guerrier']];

const newHero = (race: string, cls: string, over: Record<string, unknown> = {}): Game => {
  const save = trainedSave(CONTENT, { name: 'Testeur', race, cls });
  const g = new Game({ content: CONTENT, seed: 3, save: { ...save, ...over } });
  g.settings.invitePolicy = 'none';
  return g;
};

describe('a hero created now', () => {
  it('carries its race’s starting spot in its save, and stands there', () => {
    for (const [race, cls] of RACES) {
      const save = newSave(CONTENT, { name: 'Testeur', race, cls } as Parameters<typeof newSave>[1]);
      expect(save.startBind, race).toEqual(START[race]);
      const g = newHero(race, cls);
      expect(g.player.zone, race).toBe(startZoneFor(CONTENT, race));
      expect(heroAt(g), race).toEqual(START[race]);
      expect(homeSpot(g).src, race).toBe('start');
    }
  });

  it('starts a short walk from its first step, where the inn is hundreds of yards away', () => {
    for (const [race, cls] of RACES) {
      const g = newHero(race, cls);
      expect(g.zone.phase, race).toBe('wait');
      const leg = ensureLeg(g)!;
      // The first step of a new hero is its first giver or its first pull: a few dozen yards from the valley's spot.
      expect(leg.from, race).toEqual(START[race]);
      expect(leg.yd, race).toBeLessThan(150);
      // The zone's inn (the hero's old start) is far from the valley.
      const inn = g.zoneDef().places!.inns!.filter((i) => !i.side || i.side === g.hero.race.faction).map((i) => dist(START[race], i.at));
      expect(Math.min(...inn), race).toBeGreaterThan(300);
    }
  });

  it('plays its first walk in seconds: a minute shorter than from the inn', () => {
    const g = newHero('nain', 'Guerrier');
    const first = ensureLeg(g)!;
    const old = newHero('nain', 'Guerrier', { startBind: undefined });
    const before = ensureLeg(old)!;
    // A run at 7 yards a second: the first walk from the inn was over a minute (the owner's: « a first walk of over a minute out of an inn »).
    expect(before.from).not.toEqual(START.nain);
    expect(before.yd / CONFIG.zone.pace.runYps).toBeGreaterThan(60);
    expect(first.yd / CONFIG.zone.pace.runYps).toBeLessThan(20);
  });
});

/** The zone's inn for the hero's side nearest the start spot: where a hero with no starting spot stood. */
function homeSpotOfInn(g: Game): [number, number] {
  const side = g.hero.race.faction;
  const inns = g.zoneDef().places!.inns!.filter((i) => !i.side || i.side === side);
  const at = heroAt(g);
  return [...inns].sort((a, b) => dist(at, a.at) - dist(at, b.at))[0].at as [number, number];
}

describe('the starting spot is the hero’s home until it first stands at an inn', () => {
  it('is the home meanwhile: the way home on foot leads to it', () => {
    const g = newHero('nain', 'Guerrier');
    expect(homeSpot(g).src).toBe('start');
    expect(homeYards(g)).toBe(0);
    // The hero is somewhere in the valley: the home is still the start spot.
    standAt(g, [START.nain[0] + 150, START.nain[1] + 20]);
    expect(g.player.startBind).toEqual(START.nain);
    // (Over the zone's walk grid, issue #286: the path's yards, never less than the straight line and not far over it in an open valley.)
    const straight = dist([START.nain[0] + 150, START.nain[1] + 20], START.nain);
    expect(homeYards(g)).toBeGreaterThanOrEqual(straight - 1);
    expect(homeYards(g)).toBeLessThanOrEqual(straight * 1.3 + 25);
  });

  it('ends at the first inn of its side the hero stands at: the inn is the home from then on', () => {
    const g = newHero('nain', 'Guerrier');
    const inn = homeSpotOfInn(g);
    // 80 yards from the inn is not at it (the hub's reach is 60), the inn's own spot is.
    standAt(g, [inn[0] + 80, inn[1]]);
    expect(g.player.startBind).not.toBeNull();
    standAt(g, [inn[0] + 10, inn[1]]);
    expect(g.player.startBind).toBeNull();
    expect(homeSpot(g).src).toBe('inn');
  });

  it('ends in another zone, where the home is the flight master or the inn as before', () => {
    const g = newHero('humain', 'Guerrier');
    expect(g.player.startBind).not.toBeNull();
    g.player.zone = 'zone:40';
    g.zone.at = null;
    heroAt(g);
    expect(g.player.startBind).toBeNull();
    expect(['inn', 'flight']).toContain(homeSpot(g).src);
  });
});

describe('an old save and the save of the start', () => {
  it('has no starting spot: the hero starts at the inn, as before', () => {
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', cls: 'Guerrier' }) };
    delete save.startBind;
    const g = new Game({ content: CONTENT, seed: 3, save });
    expect(g.player.startBind).toBeNull();
    expect(homeSpot(g).src).toBe('inn');
    expect(dist(heroAt(g), START.nain)).toBeGreaterThan(300);
  });

  it('round-trips through the save, and is sanitized: a bad pair is dropped, a good one rounded', () => {
    const g = newHero('orc', 'Guerrier');
    const saved = toSave(g.player);
    expect(saved.startBind).toEqual(START.orc);
    const back = new Game({ content: CONTENT, seed: 3, save: sanitizeV4(JSON.parse(JSON.stringify(saved)), saved) });
    expect(back.player.startBind).toEqual(START.orc);
    const base = toSave(g.player);
    expect(sanitizeV4({ startBind: [-618.6, -4251.4] }, base).startBind).toEqual([-619, -4251]);
    for (const bad of [[1], [1, 2, 3], 'x', [NaN, 1], [1, Infinity], [99_999, 0], null, {}]) expect(sanitizeV4({ startBind: bad }, base).startBind).toBeUndefined();
    expect(sanitizeV4({}, base).startBind).toBeUndefined();
    // Once cleared (the first inn), the save has none.
    g.player.startBind = null;
    expect(toSave(g.player).startBind).toBeUndefined();
  });
});

describe('the planner for a new hero', () => {
  // The balance report's own setup for a hero placed in a zone: the quests below him done.
  const done = (z: (typeof CONTENT.zones)[number], level: number): number[] => {
    const i = z.quests.findIndex((q) => (q.level ?? level) >= level - CONFIG.scale.xp.questFull);
    return (i > 0 ? z.quests.slice(0, i) : []).map(questEntry).filter((e) => e > 0).sort((a, b) => a - b);
  };
  const stays = (race: string, c: string): void => {
    const g = newHero(race, c);
    expect(planWork(g).zone.id, `${race} ${c}`).toBe(startZoneFor(CONTENT, race));
  };

  it('keeps every race in its starting zone at level 1', () => {
    for (const [race, cls] of RACES) for (const c of [cls, 'Guerrier', 'Mage', 'Prêtre']) stays(race, c);
  });

  // The other race's valley is no candidate while the hero's own has quests for him; once it has none, the zone's pricing decides as before (a level-20 human leaves Elwynn).
  it('keeps a level-20 human’s leaving: his valley has nothing left for him', () => {
    const g = newHero('humain', 'Guerrier', { level: 20 });
    expect(planWork(g).zone.id).not.toBe(startZoneFor(CONTENT, 'humain'));
  });

  // The catch-up plays the same planner while the player is away: a new hero levels up in its own zone, and pays nothing for a trip.
  it('keeps a human, a tauren and an undead in their starting zone through an hour of absence', () => {
    for (const [race, cls] of [['humain', 'Guerrier'], ['tauren', 'Guerrier'], ['mort-vivant', 'Prêtre']]) {
      const g = newHero(race, cls);
      const home = startZoneFor(CONTENT, race);
      const first = planWork(g);
      expect(first.zone.id, race).toBe(home);
      expect(first.here?.tripMs ?? 0, race).toBe(0);
      const r = catchUp(g, 3_600_000, { dungeonShare: 0 });
      expect(r, race).not.toBeNull();
      expect(r!.level.to, race).toBeGreaterThan(1);
      expect(g.player.zone, race).toBe(home);
    }
  });
  // The chain counted ahead must never dilute a hero who plays a zone mid-level: a follow-up that runs past the horizon is not counted (QA's finding, #469: the Barrens and Alterac read 0 XP).
  it('keeps a mid-level hero in a zone with work: the Barrens at 18, Alterac at 35', () => {
    for (const [id, level] of [['zone:17', 18], ['zone:36', 35]] as const) {
      const z = CONTENT.zones.find((x) => x.id === id)!;
      const g = newHero('humain', 'Guerrier', { level, zone: id, xp: 0, questsDone: done(z, level) });
      expect(planWork(g).zone.id, id).toBe(id);
    }
  });
});
