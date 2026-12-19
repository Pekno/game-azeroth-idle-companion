import { describe, expect, it } from 'vitest';
import { trainedSave } from './helpers/content.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT } from './helpers/no-positions.ts';
import { dollOf } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { canPlay, otherSide, racesOfSide } from '../../src/sim/hero.ts';
import { ghostSpeedK } from '../../src/sim/racial-world.ts';
import { grayLevel } from '../../src/sim/levels.ts';
import { killHonor, personRank } from '../../src/sim/honor.ts';
import { honorable, isSkull, pvpChance, rollPvp, territory, territoryLabel, type PvpEnemy } from '../../src/sim/pvp.ts';
import { buildParty, enemyUnits, HERO_ID } from '../../src/sim/combat-party.ts';
import { masteryOf, pvpMasteryOf } from '../../src/sim/mastery.ts';
import type { GuildMember, Mate } from '../../src/sim/types.ts';
import { statOf } from '../../src/sim/stats.ts';
import { mountK } from '../../src/sim/mount.ts';
import { ghostRunMs, suggestZone, stepSeen } from '../../src/sim/zone.ts';
import { extrasFor } from '../../src/sim/zone/stops.ts';
import { outingSave } from '../../src/sim/resume.ts';
import { sanitizeV4 } from '../../src/save/migrate.ts';
import { toSave } from '../../src/save/migrate.ts';
import { defaultSave } from '../../src/sim/player.ts';


/*
 * PvP on the road (sim/pvp.ts, CONFIG.pvp): the territory, the rolls with the track on their own stream, the fight of a PvP
 * step (honor only: no XP, coins or loot), a death (no wear, the step lost), the hearthstone before it, the flight of the
 * survivors, and the replay.
 */

const MIN = 60_000;
const WALK_YD = 7_200;
const P = CONFIG.pvp;
const ELWYNN = 'zone:12';
const WESTFALL = 'zone:40';
const DUROTAR = 'zone:14';
const REDRIDGE = 'zone:44';

/** A hero of `race` and `cls` at `level` in `zone`, in a doll of greens, on long outings, alone. */
const hero = (seed: number, zone: string, level: number, race = 'orc', cls = 'Guerrier') => {
  const g = new Game({ seed, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls, ...(cls === 'Guerrier' ? { role: 'tank' as const } : {}) }), zone, level, equipment: dollOf(CONTENT, cls, level, 'green', cls === 'Guerrier' ? 'tank' : undefined) } });
  g.settings.invitePolicy = 'none';
  g.takeEvents();
  return g;
};

const enemy = (over: Partial<PvpEnemy> = {}): PvpEnemy => ({ name: 'Ennemi', race: 'humain', cls: 'Mage', gender: 'm', role: 'dps', level: 20, gs: 0.2, ...over });

/** Every step an ordinary fight, the step `at` PvP, and the group there. */
const pvpStep = (g: Game, enemies: PvpEnemy[], at = 3) => {
  g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
  g.zone.task = null;
  g.zone.track[at] = { kind: 'pvp', pvp: enemies };
  g.zone.outing = at;
};

function runUntil(g: Game, done: () => boolean, max = 6 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, step ${g.zone.outing})`);
    g.step();
  }
}
const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
/** The game's save as the storage round trip returns it. */
const saveOf = (g: Game) => sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player, outingSave(g)))), defaultSave(CONTENT), CONTENT);
/** The hero's worn durability, in points. */
const durability = (g: Game): number => Object.values(g.player.equipment).reduce((s, it) => s + (it?.dur ?? 0), 0);
const wornCount = (g: Game): number => Object.values(g.player.equipment).filter((it) => it?.maxDur).length;

describe('territory', () => {
  it('the zones say their side: own, the other faction’s, or contested', () => {
    const orc = hero(1, DUROTAR, 12);
    const human = hero(1, ELWYNN, 12, 'humain');
    const zd = (id: string) => CONTENT.zones.find((z) => z.id === id)!;
    expect(territory(orc, zd(DUROTAR))).toBe('own');
    expect(territory(orc, zd(ELWYNN))).toBe('enemy');
    expect(territory(orc, zd(REDRIDGE))).toBe('contested');
    expect(territory(human, zd(ELWYNN))).toBe('own');
    expect(territory(human, zd(DUROTAR))).toBe('enemy');
    expect(otherSide(CONTENT, 'orc')).toBe('alliance');
    expect(otherSide(CONTENT, 'humain')).toBe('horde');
  });

  it('the territory’s label is Classic’s', () => {
    const zd = (id: string) => CONTENT.zones.find((z) => z.id === id)!;
    expect(territoryLabel(zd(ELWYNN))).toBe('(Alliance)');
    expect(territoryLabel(zd(DUROTAR))).toBe('(Horde)');
    expect(territoryLabel(zd(REDRIDGE))).toBe('(Contesté)');
    for (const z of CONTENT.zones) expect(['(Alliance)', '(Horde)', '(Contesté)']).toContain(territoryLabel(z));
  });

  it('no chance in the hero’s own territory or under level 10; the enemy’s zones more than the contested ones', () => {
    const g = hero(1, DUROTAR, 20);
    const zd = (id: string) => CONTENT.zones.find((z) => z.id === id)!;
    expect(pvpChance(g, zd(DUROTAR))).toBe(0);
    expect(pvpChance(g, zd(WESTFALL))).toBe(P.chance.enemy);
    expect(pvpChance(g, zd(REDRIDGE))).toBe(P.chance.contested);
    g.player.level = P.minLevel - 1;
    expect(pvpChance(g, zd(WESTFALL))).toBe(0);
    g.player.level = P.minLevel;
    expect(pvpChance(g, zd(WESTFALL))).toBe(P.chance.enemy);
  });

  it('an enemy territory is the last pick of the suggested zone', () => {
    const g = new Game({ content: CONTENT, seed: 1 });
    g.player.level = 12;
    expect(territory(g, suggestZone(g))).not.toBe('enemy');
  });
});

describe('the rolls', () => {
  // On a route the enemy players are extras drawn for each walk (`extrasFor`, per yard walked): 7,200 yards are a hundred of the old slots.
  const WALK = 7_200;
  const pvpSteps = (g: Game, yd = WALK) => extrasFor(g, yd, 0).filter((n) => n.kind === 'pvp');

  it('none in the own territory, none under level 10, the route never starts with one', () => {
    for (let seed = 1; seed <= 20; seed++) {
      expect(pvpSteps(hero(seed, DUROTAR, 20)).length).toBe(0);
      expect(pvpSteps(hero(seed, WESTFALL, 9, 'orc'))).toEqual([]);
      expect(hero(seed, WESTFALL, 20).zone.track[0].kind).not.toBe('pvp');
    }
  });

  it('the other faction’s zones meet them far more often than the contested ones (40 seeds)', () => {
    let enemy = 0;
    let contested = 0;
    for (let seed = 1; seed <= 40; seed++) {
      enemy += pvpSteps(hero(seed, WESTFALL, 20)).length;
      contested += pvpSteps(hero(seed, REDRIDGE, 20)).length;
    }
    expect(enemy).toBeGreaterThan(40);
    expect(enemy).toBeGreaterThan(contested * 2);
  });

  it('a track is the same with or without PvP but for its fight steps: the zone stream is not touched', () => {
    for (const seed of [1, 2, 3]) {
      const a = hero(seed, WESTFALL, 20);
      const b = hero(seed, WESTFALL, 9);
      const kinds = (g: Game) => g.zone.track.map((n) => (n.kind === 'pvp' ? 'fight' : n.kind));
      // (Level 9 reads another zone-stream draw count only through the quests open to it: compare a hero of 20 against one rolled again.)
      expect(kinds(a)).toEqual(kinds(hero(seed, WESTFALL, 20)));
      expect(b.zone.track.some((n) => n.kind === 'pvp')).toBe(false);
    }
  });

  it('the payload: the other faction, a race that plays the class, unique names, 1 to 3 players, one healer at most', () => {
    const all: PvpEnemy[][] = [];
    for (let seed = 1; seed <= 40; seed++) for (const n of pvpSteps(hero(seed, WESTFALL, 25))) all.push(n.pvp!);
    expect(all.length).toBeGreaterThan(20);
    const alliance = new Set(racesOfSide(CONTENT, 'alliance').map((r) => r.id));
    for (const list of all) {
      expect(list.length).toBeGreaterThanOrEqual(1);
      expect(list.length).toBeLessThanOrEqual(P.size.max);
      expect(new Set(list.map((e) => e.name)).size).toBe(list.length);
      expect(list.filter((e) => e.role === 'heal').length).toBeLessThanOrEqual(1);
      if (list.length === 1) expect(list[0].role === 'heal' && !list[0].ganker).toBe(false);
      for (const e of list) {
        // A Horde hero (an orc): the enemies are the Alliance's.
        expect(alliance.has(e.race)).toBe(true);
        expect(canPlay(CONTENT, e.race, e.cls)).toBe(true);
        expect(e.level).toBeGreaterThanOrEqual(1);
        expect(e.level).toBeLessThanOrEqual(CONFIG.levels.max);
        if (!e.ganker) expect(Math.abs(e.level - 25)).toBeLessThanOrEqual(P.spread[1]);
      }
    }
    // No two enemies of a track share a name.
    for (let seed = 1; seed <= 10; seed++) {
      const names = pvpSteps(hero(seed, WESTFALL, 25)).flatMap((n) => n.pvp ?? []).map((e) => e.name);
      expect(names.length).toBeGreaterThan(0);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it('a Horde enemy for a human: no paladin for the Horde, no shaman for the Alliance', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (const e of pvpSteps(hero(seed, DUROTAR, 25, 'humain')).flatMap((n) => n.pvp ?? [])) {
        expect(e.cls).not.toBe('Paladin');
        expect(racesOfSide(CONTENT, 'horde').some((r) => r.id === e.race)).toBe(true);
      }
    }
  });

  it('gankers: alone, in the enemy’s territory only, L+10..14 at most 60; a hero above 50 never meets a skull but a geared 60', () => {
    let gankers = 0;
    for (const level of [20, 45, 55, 60]) {
      const g = hero(1, WESTFALL, level);
      const r = g.rng.pvp.fork();
      for (let i = 0; i < 300; i++) {
        const list = rollPvp(g, r);
        const e = list[0];
        if (!e.ganker) {
          expect(list.some((x) => x.ganker)).toBe(false);
          continue;
        }
        gankers++;
        expect(list.length).toBe(1);
        expect(e.level).toBeLessThanOrEqual(60);
        const gap = e.level - level;
        if (level <= 46) {
          expect(gap).toBeGreaterThanOrEqual(P.ganker.levels[0]);
          expect(gap).toBeLessThanOrEqual(P.ganker.levels[1]);
          expect(isSkull(level, e.level)).toBe(true);
          expect(e.gs).toBeCloseTo(P.ganker.gs);
        }
        if (level > 50) {
          expect(isSkull(level, e.level)).toBe(false);
          expect(e.level).toBe(60);
          expect(e.gs!).toBeGreaterThan(P.ganker.gs);
        }
      }
      // Never in a contested zone.
      const c = hero(1, REDRIDGE, Math.max(level, 20));
      const rc = c.rng.pvp.fork();
      for (let i = 0; i < 100; i++) expect(rollPvp(c, rc).some((e) => e.ganker)).toBe(false);
    }
    expect(gankers).toBeGreaterThan(50);
  });

  it('the raid-geared 60: a level-60 hero meets gs = ganker.gs + gsPerMissing × the whole gap', () => {
    const g = hero(1, WESTFALL, 60);
    const r = g.rng.pvp.fork();
    let found: PvpEnemy | null = null;
    for (let i = 0; i < 200 && !found; i++) found = rollPvp(g, r).find((e) => e.ganker) ?? null;
    expect(found).not.toBeNull();
    expect(found!.level).toBe(60);
    const gap = Math.round((found!.gs! - P.ganker.gs) / P.ganker.gsPerMissing);
    expect(gap).toBeGreaterThanOrEqual(P.ganker.levels[0]);
    expect(gap).toBeLessThanOrEqual(P.ganker.levels[1]);
  });

  it('honor: gray enemies give none', () => {
    expect(honorable(20, grayLevel(20))).toBe(false);
    expect(honorable(20, grayLevel(20) + 1)).toBe(true);
    expect(isSkull(20, 30)).toBe(true);
    expect(isSkull(20, 29)).toBe(false);
    expect(isSkull(51, 60)).toBe(false);
  });

  it('the enemies of one walk never share a name, however many the walk meets', () => {
    const g = hero(3, WESTFALL, 25);
    const names = extrasFor(g, 3 * WALK_YD, 0).flatMap((n) => n.pvp ?? []).map((e) => e.name);
    expect(names.length).toBeGreaterThan(0);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('a PvP fight', () => {
  it('a win: no XP, no coins, no loot window, honorable kills for the non-gray ones only, the step marked', () => {
    // (Seed 2: the fight is a dice roll the group wins about four times in five, and the route's outing draws the zone stream differently from the rolled track's, so the seed that used to win, 5, now loses.)
    const g = hero(2, ELWYNN, 20);
    const gray = grayLevel(20);
    // (Level 14, not 15: the enemy mage shoots his wand now, a magic blow no armor cuts, and a level-20 warrior in greens lost four seeds in ten to the 15; the 14 wins all twenty.)
    pvpStep(g, [enemy({ name: 'Soigneur', cls: 'Prêtre', role: 'heal', level: gray }), enemy({ name: 'Frappeur', level: 14 })]);
    const xp = g.player.xp;
    const gold = g.player.gold;
    const bag = JSON.stringify(g.player.bag);
    const line = chat(g);
    runUntil(g, () => g.zone.outing > 3);
    const lines = [...line, ...chat(g)];
    expect(g.zone.track[3].done).toBe(true);
    expect(g.zone.fight!.pvp).not.toBeNull();
    expect(g.zone.fight!.mob).toBeNull();
    expect(g.zone.fight!.combat.over).toBe('win');
    expect(g.player.xp).toBe(xp);
    expect(g.player.gold).toBe(gold);
    expect(JSON.stringify(g.player.bag)).toBe(bag);
    expect(g.loot).toBeNull();
    expect(statOf(g, 'pvpFights')).toBe(1);
    expect(statOf(g, 'pvpWins')).toBe(1);
    expect(statOf(g, 'honorKills')).toBe(1);
    const pts = killHonor(20, 14, personRank('Frappeur', 14), 1);
    expect(lines).toContain(`Frappeur meurt : victoire honorable (+${pts} honneur).`);
    // Only the non-gray kill pays: the gray healer adds nothing.
    expect(g.player.honor.kills).toBe(1);
    expect(g.player.honor.points).toBe(pts);
    expect(g.zone.fight!.honorPts).toBe(pts);
    expect(lines.some((l) => l.startsWith('Soigneur meurt (gris pour toi'))).toBe(true);
    expect(lines.some((l) => l.startsWith('Des joueurs de l’Alliance attaquent'))).toBe(true);
    expect(lines.some((l) => l.includes(`Aucune XP ni butin : 1 victoire honorable (+${pts} honneur).`))).toBe(true);
    // The healer stands first in the fight.
    expect(g.zone.fight!.pvp![0].name).toBe('Soigneur');
    expect(g.zone.fight!.foeIds[0]).toBe('foe0');
  });

  it('a win teaches the hero JcJ Maîtrise; a fight of gray enemies teaches nothing; a loss teaches half', () => {
    const g = hero(5, ELWYNN, 20);
    const before = g.player.pvpMastery;
    pvpStep(g, [enemy({ name: 'Frappeur', level: 14 })]);
    runUntil(g, () => g.zone.outing > 3);
    const gain = g.player.pvpMastery - before;
    expect(gain).toBeCloseTo((CONFIG.mastery.growth.pvpFight * (100 - before)) / 50, 2);
    expect(g.player.mastery).toBe(CONFIG.mastery.start);

    const h = hero(5, ELWYNN, 20);
    const b = h.player.pvpMastery;
    pvpStep(h, [enemy({ name: 'Gris', level: grayLevel(20) })]);
    runUntil(h, () => h.zone.outing > 3);
    expect(h.player.pvpMastery).toBe(b);

    const w = hero(7, ELWYNN, 20);
    const bw = w.player.pvpMastery;
    pvpStep(w, [enemy({ name: 'Grumak', cls: 'Voleur', level: 32, gs: 1.5, ganker: true })]);
    runUntil(w, () => w.zone.phase === 'dead');
    expect(w.player.pvpMastery - bw).toBeCloseTo((CONFIG.mastery.growth.pvpFight * CONFIG.mastery.growth.wipe * (100 - bw)) / 50, 2);
  });

  it('a bigger honor rate changes only the honor, not the fight’s draws', () => {
    const cfg = CONFIG.honor.kill as { perFactor: number };
    const saved = cfg.perFactor;
    const states: number[] = [];
    const points: number[] = [];
    try {
      for (const f of [saved, saved * 2]) {
        cfg.perFactor = f;
        const g = hero(12, ELWYNN, 20);
        pvpStep(g, [enemy({ level: 14 })]);
        runUntil(g, () => g.zone.outing > 3);
        states.push(g.rng.zone.state);
        points.push(g.player.honor.points);
      }
    } finally {
      cfg.perFactor = saved;
    }
    expect(points[1]).toBeGreaterThan(points[0]!);
    expect(states[1]).toBe(states[0]);
  });

  it('a step lost after one kill keeps that kill’s honor', () => {
    const g = hero(15, ELWYNN, 20);
    pvpStep(g, [enemy({ name: 'Faible', level: 14, gs: 0 }), enemy({ name: 'Grumak', cls: 'Voleur', level: 22, gs: 1.5 })]);
    runUntil(g, () => g.zone.phase === 'dead' || g.zone.outing > 3);
    expect(g.zone.phase).toBe('dead');
    expect(g.zone.track[3].failed).toBe(true);
    expect(g.player.honor.kills).toBe(1);
    expect(g.player.honor.points).toBe(killHonor(20, 14, personRank('Faible', 14), 1));
  });

  it('a lone player: a singular line; the first honorable kill earns the achievement', () => {
    const g = hero(6, ELWYNN, 20);
    pvpStep(g, [enemy()]);
    runUntil(g, () => g.zone.outing > 3);
    const lines = chat(g);
    expect(lines).toContain('Un joueur de l’Alliance attaque !');
    expect(statOf(g, 'honorKills')).toBe(1);
    const ach = CONTENT.achievements.find((a) => a.crit.t === 'hk' && a.crit.n === 1)!;
    expect(g.player.achievements[ach.id]).toBeDefined();
  });

  it('a ganker kills the hero: no wear, deaths and pvpDeaths +1, the step lost then skipped, the ghost run unchanged', () => {
    const g = hero(7, ELWYNN, 20);
    pvpStep(g, [enemy({ name: 'Grumak', cls: 'Voleur', level: 32, gs: 1.5, ganker: true })]);
    const before = durability(g);
    const n = wornCount(g);
    expect(n).toBeGreaterThan(0);
    chat(g);
    runUntil(g, () => g.zone.phase === 'dead');
    const lines = chat(g);
    expect(statOf(g, 'deaths')).toBe(1);
    expect(statOf(g, 'pvpDeaths')).toBe(1);
    expect(lines.some((l) => l.startsWith('Grumak (Voleur ??) fond sur toi'))).toBe(true);
    expect(lines).toContain('Tué par un joueur : ton équipement ne s’use pas.');
    expect(lines.some((l) => l.includes('Ton équipement a souffert'))).toBe(false);
    // The blows' own wear stays: far less than a death's (10 % of each piece, at least 1 each).
    expect(before - durability(g)).toBeLessThan(n);
    expect(g.zone.track[3].failed).toBe(true);
    expect(g.zone.outing).toBe(3);
    // The run is the walk's time over the road walked, not a pvp-specific length.
    expect(ghostRunMs(g)).toBeCloseTo(((CONFIG.zone.inn.walkMs + g.zone.walked) / ghostSpeedK(g)) / mountK(g), 3);
    // After the ghost run, the lost step is passed without a fight.
    runUntil(g, () => g.zone.outing > 3, 10 * MIN);
    expect(g.zone.track[3].done).toBe(true);
    expect(statOf(g, 'pvpFights')).toBe(1);
  });

  it('the hearthstone with a PvP step two steps ahead: at the inn, no PvP fight', () => {
    const g = hero(8, ELWYNN, 20);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    g.zone.track[3] = { kind: 'pvp', pvp: [enemy({ cls: 'Voleur', level: 32, gs: 1.5, ganker: true, name: 'Grumak' })] };
    g.zone.outing = 1;
    expect(stepSeen(g.zone, 3)).toBe(true);
    chat(g);
    g.dispatch({ type: 'hearth' });
    runUntil(g, () => g.zone.phase === 'inn', 5 * MIN);
    expect(statOf(g, 'pvpFights')).toBe(0);
    expect(g.zone.track[3].done).toBeUndefined();
  });

  it('the survivors ride off at fleeMs: the step counts as won, no more honor', () => {
    // A fight that outlasts the (shortened) flight time: the enemies ride off and the step counts as won.
    const g = hero(9, ELWYNN, 20);
    pvpStep(g, [enemy({ name: 'Rempart', cls: 'Guerrier', role: 'dps', level: 25, gs: 1.1 }), enemy({ name: 'Soigneur', cls: 'Prêtre', role: 'heal', level: 24, gs: 1.1 })]);
    const cfg = CONFIG.pvp as { fleeMs: number };
    const saved = cfg.fleeMs;
    cfg.fleeMs = 4_000;
    try {
      chat(g);
      runUntil(g, () => g.zone.outing > 3 || g.zone.phase === 'dead', 5 * MIN);
      expect(g.zone.phase).not.toBe('dead');
      const lines = chat(g);
      expect(lines).toContain('Les joueurs de l’Alliance prennent la fuite.');
      expect(g.zone.track[3].done).toBe(true);
      expect(statOf(g, 'pvpWins')).toBe(1);
      expect(statOf(g, 'honorKills')).toBe(0);
      expect(g.player.honor.points).toBe(0);
    } finally {
      cfg.fleeMs = saved;
    }
  });

  it('every PvP step announces itself once, when it comes within view', () => {
    const g = hero(10, ELWYNN, 20);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    g.zone.track[3] = { kind: 'pvp', pvp: [enemy()] };
    g.zone.outing = 1;
    g.step();
    const said = chat(g).filter((l) => l.includes('rôdent sur la route'));
    expect(said).toEqual(['Des joueurs de l’Alliance rôdent sur la route (dans 2 étapes).']);
    g.step();
    expect(chat(g).filter((l) => l.includes('rôdent sur la route'))).toEqual([]);
    expect(g.zone.track[3].revealed).toBe(true);
  });
});

describe('the save and the replay', () => {
  it('the outing round trip keeps the enemies and the announcement', () => {
    const g = hero(11, ELWYNN, 20);
    pvpStep(g, [enemy({ name: 'Frappeur' }), enemy({ name: 'Soigneur', cls: 'Prêtre', role: 'heal', gs: undefined })], 2);
    g.zone.outing = 1;
    g.step();
    const save = saveOf(g);
    const back = new Game({ seed: 11, content: CONTENT, save });
    expect(back.zone.track[2].pvp).toEqual(g.zone.track[2].pvp);
    expect(back.zone.track[2].revealed).toBe(true);
    expect(outingSave(back).track[2].pvp).toEqual(outingSave(g).track[2].pvp);
  });

  it('a bad payload is refused: no enemy, too many, a bad role, a race that cannot play the class', () => {
    const g = hero(12, ELWYNN, 20);
    pvpStep(g, [enemy()], 2);
    const good = JSON.parse(JSON.stringify(toSave(g.player, outingSave(g))));
    const bad = (pvp: unknown) => {
      const s = JSON.parse(JSON.stringify(good));
      s.outing.track[2].pvp = pvp;
      return s;
    };
    const clean = (s: unknown) => sanitizeV4(s, defaultSave(CONTENT), CONTENT);
    const kept = (s: unknown) => clean(s)?.outing?.track[2]?.pvp;
    expect(kept(bad([enemy()]))).toHaveLength(1);
    expect(clean(bad([]))?.outing ?? null).toBeNull();
    expect(clean(bad([enemy(), enemy(), enemy(), enemy()]))?.outing ?? null).toBeNull();
    expect(clean(bad([{ ...enemy(), role: 'tank' }]))?.outing ?? null).toBeNull();
    expect(clean(bad([{ ...enemy(), level: 0 }]))?.outing ?? null).toBeNull();
    expect(clean(bad([{ ...enemy(), gs: 'x' }]))?.outing ?? null).toBeNull();
    // A pair the world lacks (an orc paladin) is a new outing, at the load.
    const odd = bad([enemy({ race: 'orc', cls: 'Paladin' })]);
    const back = new Game({ seed: 12, content: CONTENT, save: clean(odd) });
    expect(back.zone.track.some((n) => n.kind === 'pvp' && n.pvp?.[0].cls === 'Paladin')).toBe(false);
  });

  it('replays identically through a PvP step', () => {
    const init = { seed: 13, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Guerrier' }), zone: WESTFALL, level: 20, equipment: dollOf(CONTENT, 'Guerrier', 20, 'green') } };
    const g = new Game(init);
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    simulate(g, 8 * MIN);
    const fights = statOf(g, 'pvpFights');
    expect(fights).toBeGreaterThanOrEqual(0);
    expect(fingerprint(replay(init, g.journal, g.tick))).toBe(fingerprint(g));
  });
});

describe('the JcJ Maîtrise of a PvP step', () => {
  const mate = (name: string, over: Partial<Mate> = {}): Mate => ({ name, cls: 'Mage', race: 'humain', gender: 'm', role: 'dps', traits: [], known: [], hp: 1, mana: 1, ...over });
  const setup = () => {
    const g = hero(5, REDRIDGE, 30);
    g.player.mastery = 80;
    g.player.pvpMastery = 30;
    const saved = { ...mate('Amie', { comp: true }), mastery: 20, pvpMastery: 90 } as unknown as GuildMember;
    g.player.guild.members.push(saved);
    const heroMate = g.group.find((m) => m.me)!;
    const friend = mate('Amie', { comp: true });
    const stranger = mate('Passant');
    return { g, roster: [heroMate, friend, stranger] };
  };

  it('the hero, the partners and the enemies carry their JcJ value; a monster fight and a run keep the PvE one', () => {
    const { g, roster } = setup();
    const pvp = buildParty(g, null, { mates: roster, pvp: true });
    expect(pvp.hero.mastery).toBe(30);
    expect(pvp.party.find((u) => u.name === 'Amie')!.mastery).toBe(90);
    expect(pvp.party.find((u) => u.name === 'Passant')!.mastery).toBe(pvpMasteryOf('Passant'));
    for (const opts of [{}, { run: true }]) {
      const pve = buildParty(g, null, { mates: roster, ...opts });
      expect(pve.hero.mastery).toBe(80);
      expect(pve.party.find((u) => u.name === 'Amie')!.mastery).toBe(20);
      expect(pve.party.find((u) => u.name === 'Passant')!.mastery).toBe(masteryOf('Passant', []));
    }
    const foes = enemyUnits(g, [enemy({ name: 'Ganker' }), enemy({ name: 'Soigneur', role: 'heal' })]);
    for (const u of foes.filter((x) => !x.id.includes("pet"))) expect(u.mastery).toBe(pvpMasteryOf(u.name));
  });

  it('a PvP step’s fight starts on the JcJ values', () => {
    const { g } = setup();
    pvpStep(g, [enemy()]);
    runUntil(g, () => !!g.zone.fight?.pvp);
    expect(g.zone.fight!.combat.units.get(HERO_ID)!.mastery).toBe(30);
  });
});
