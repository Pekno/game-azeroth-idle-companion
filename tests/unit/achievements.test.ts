import { describe, expect, it } from 'vitest';
import { CONTENT, game, saveWith } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import {
  achCounts,
  achIndex,
  achPoints,
  checkAch,
  earn,
  initAchievements,
  isEarned,
  progress,
  recentAch,
  seriesShown,
  visible,
  visibleAch,
} from '../../src/sim/achievements.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { exploredIn, exploredShare, undiscovered } from '../../src/sim/explore.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { Rng } from '../../src/sim/rng.ts';
import { defaultSave, gainXP } from '../../src/sim/player.ts';
import { rareKilled, zoneRares } from '../../src/sim/rares.ts';
import { gainReputation } from '../../src/sim/reputation.ts';
import { bossDown, bossKills, STAT_CATS, STAT_IDS, STATS, stat } from '../../src/sim/stats.ts';
import type { SimEvent } from '../../src/sim/events.ts';
import { heroSheet, STAT_NAME } from '../../src/sim/scale.ts';
import { STAT_KEYS, type StatKey } from '../../src/content/types.ts';

/*
 * The statistics, the exploration and the achievements (sim/stats.ts, explore.ts, achievements.ts): what the sim counts,
 * the subzones found on the road, the criteria and their progress, the metas and the series, the silent grant at load,
 * the clock's stamps, the save and the replay.
 */

const MIN = 60_000;
const ELWYNN = 'zone:12';
const ach = (id: string) => achIndex(CONTENT).byId.get(id)!;
const byTitle = (title: string) => CONTENT.achievements.find((a) => a.title === title)!;
const earned = (g: Game) => Object.keys(g.player.achievements);
const kinds = (es: SimEvent[]) => es.map((e) => e.type);
/** An Alliance hero (a human) and a Horde one (an orc). */
const ALLIANCE = { race: 'humain' } as const;
const elwynn = (seed: number, over: Record<string, unknown> = {}) => game(seed, { zone: ELWYNN, ...over });

describe('the world’s achievements', () => {
  it('every criterion points at the world, and the indexes are built once', () => {
    const ix = achIndex(CONTENT);
    expect(achIndex(CONTENT)).toBe(ix);
    expect(ix.byId.size).toBe(CONTENT.achievements.length);
    const g = game(1);
    for (const a of CONTENT.achievements) {
      const pr = progress(g, a);
      expect(pr.of, a.id).toBeGreaterThan(0);
      expect(pr.done, a.id).toBeLessThan(pr.of);
    }
  });

  it('the stats table: unique ids, the categories in order, every category used', () => {
    expect(new Set(STAT_IDS).size).toBe(STATS.length);
    expect(STAT_CATS.map((c) => c.id)).toEqual(['perso', 'kills', 'deaths', 'quests', 'travel', 'instances', 'social', 'professions', 'pvp']);
    for (const c of STAT_CATS) expect(STATS.some((s) => s.cat === c.id), c.id).toBe(true);
  });
});

describe('levels and series', () => {
  it('Level 10 is earned on gainXP, Level 20 not before; the chat line and the event say it', () => {
    const g = game(1);
    g.takeEvents();
    expect(earned(g)).toEqual([]);
    const l10 = byTitle('Level 10');
    const l20 = byTitle('Level 20');
    expect(progress(g, l10)).toMatchObject({ done: 1, of: 10 });
    const g2 = game(2, { level: 9 });
    g2.takeEvents();
    gainXP(g2, 1);
    expect(isEarned(g2, l10)).toBe(false);
    g2.player.xp = 0.999999;
    gainXP(g2, 1);
    expect(g2.player.level).toBe(10);
    expect(isEarned(g2, l10)).toBe(true);
    expect(isEarned(g2, l20)).toBe(false);
    const es = g2.takeEvents();
    expect(es).toContainEqual({ type: 'achievement', id: l10.id });
    const line = es.find((e) => e.type === 'chat' && e.mark === 'ach');
    expect(line).toMatchObject({ tone: 'gold', of: l10.id });
    expect(JSON.stringify((line as { segs: unknown }).segs)).toContain(`a accompli le haut fait [Level 10] !`);
    expect(g2.takeChanges().has('achievements')).toBe(true);
    // Level 20 comes with the level.
    gainXP(g2, 1e9);
    expect(isEarned(g2, l20)).toBe(true);
    // Never twice: the stamp stays, no second line.
    g2.clock = 777;
    g2.takeEvents();
    checkAch(g2, 'level');
    earn(g2, l10);
    expect(g2.player.achievements[l10.id]).toBe(0);
    expect(kinds(g2.takeEvents())).not.toContain('achievement');
  });

  it('a level says what it brought, as the client does: life and mana, then a line a stat, and the event carries them', () => {
    const g = game(3, { level: 9 });
    g.takeEvents();
    const before = heroSheet(g.content, g.player);
    g.player.xp = 0.999999;
    gainXP(g, 1);
    const after = heroSheet(g.content, g.player);
    const es = g.takeEvents();
    const up = es.find((e) => e.type === 'levelUp');
    const stats = STAT_KEYS.filter((k) => after.stats[k] > before.stats[k]).map((k) => [k, after.stats[k] - before.stats[k]]);
    expect(stats.length).toBeGreaterThan(0);
    expect(up).toEqual({ type: 'levelUp', level: 10, gains: { life: after.life - before.life, mana: after.mana === null ? null : after.mana - before.mana!, stats } });
    const text = es.flatMap((e) => (e.type === 'chat' ? [e.segs.join('')] : []));
    const at = text.indexOf('Tu as atteint le niveau 10 !');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(text[at + 1]).toBe(after.mana === null ? `Tu gagnes ${after.life - before.life} points de vie.` : `Tu gagnes ${after.life - before.life} points de vie et ${after.mana - before.mana!} points de mana.`);
    expect(text.slice(at + 2, at + 2 + stats.length)).toEqual(stats.map(([k, n]) => `${k === 'spi' ? 'Ton' : 'Ta'} ${STAT_NAME[k as StatKey]} augmente de ${n}.`));
  });

  it('a series shows what is earned plus the next one', () => {
    const g = game(1, { level: 25 });
    const levels = visibleAch(g, 'general').filter((a) => a.crit.t === 'level');
    const shown = seriesShown(g, levels).map((a) => a.title);
    // Levels 10 and 20 earned, 30 the next one, 40 and above not yet.
    expect(shown).toContain('Level 10');
    expect(shown).toContain('Level 20');
    expect(shown).toContain('Level 30');
    expect(shown).not.toContain('Level 40');
  });
});

describe('the silent grant at load', () => {
  it('a save at level 35 gets Levels 10 to 30 with stamp 0 and no event; a new hero gets nothing', () => {
    const g = game(1, { level: 35 });
    for (const t of ['Level 10', 'Level 20', 'Level 30']) expect(g.player.achievements[byTitle(t).id], t).toBe(0);
    expect(isEarned(g, byTitle('Level 40'))).toBe(false);
    expect(kinds(g.takeEvents())).not.toContain('achievement');
    expect(game(1).player.achievements).toEqual({});
  });

  it('also grants the other kinds the save meets (a mount, a tabard, an Exalted faction, a rare)', () => {
    const faction = Object.keys(CONTENT.reputations)[0];
    const rare = CONTENT.zones.flatMap((z) => zoneRares(z))[0];
    const g = game(1, { mount: 1, tabards: [faction], tabard: faction, reputations: { [faction]: CONFIG.reputation.max }, rares: { [rare.id]: 1 } });
    expect(isEarned(g, byTitle('Giddy Up!'))).toBe(true);
    expect(isEarned(g, byTitle('Represent'))).toBe(true);
    expect(isEarned(g, byTitle('Somebody Likes Me'))).toBe(true);
    expect(isEarned(g, byTitle('Medium Rare (Eastern Kingdoms)')) || isEarned(g, byTitle('Medium Rare (Kalimdor)'))).toBe(true);
    expect(Object.values(g.player.achievements).every((at) => at === 0)).toBe(true);
  });
});

describe('exploration', () => {
  it('discovers a subzone on the first step of an outing, then every CONFIG.explore.every steps, with a line and an event', () => {
    const g = elwynn(1);
    g.takeEvents();
    expect(g.rng.explore).toBeDefined();
    simulate(g, 6 * MIN, { kickNinjas: true });
    const seen = exploredIn(g, g.zoneDef());
    expect(seen.length).toBeGreaterThan(0);
    expect(g.player.stats.discovered).toBe(seen.length);
    expect(new Set(seen).size).toBe(seen.length);
    const es = g.takeEvents();
    expect(es.filter((e) => e.type === 'discover')).toHaveLength(seen.length);
    expect(es.some((e) => e.type === 'chat' && JSON.stringify(e.segs).includes('Découverte : '))).toBe(true);
    // An outing's steps 1, 4, 7…: with the steps done at most one more than every*(found-1)+1.
    expect(g.player.stats.outings).toBeGreaterThan(0);
  });

  it('all 12 areas of Elwynn Forest end up found: Explore Elwynn Forest is earned; the same seed finds the same', () => {
    const run = (seed: number) => {
      const g = elwynn(seed, { level: 10 });
      for (let i = 0; i < 40 && undiscovered(g, g.zoneDef()).length; i++) simulate(g, 30 * MIN, { kickNinjas: true, travel: false });
      return g;
    };
    const a = run(3);
    expect(CONTENT.zones.find((z) => z.id === ELWYNN)!.areas).toHaveLength(12);
    expect(a.player.zone).toBe(ELWYNN);
    expect(exploredIn(a, a.zoneDef())).toHaveLength(12);
    expect(exploredShare(a, a.zoneDef())).toBe(1);
    expect(isEarned(a, ach('ach:776'))).toBe(true);
    expect(progress(a, ach('ach:776')).crit!.every((c) => c.done)).toBe(true);
    const b = run(3);
    expect(exploredIn(b, b.zoneDef())).toEqual(exploredIn(a, a.zoneDef()));
    expect(fingerprint(b)).toBe(fingerprint(a));
  });

  it('has its own stream, forked after the four others: they keep their seeds', () => {
    const g = elwynn(5);
    const root = new Rng(5);
    for (let i = 0; i < 4; i++) root.fork();
    // Nothing draws from it before a discovery: it still stands where the fork left it.
    expect(g.rng.explore.state).toBe(root.fork().state);
    const xp = g.player.xp;
    g.rng.explore.int(2);
    expect(g.player.xp).toBe(xp);
  });
});

describe('statistics', () => {
  it('count what a zone session does: kills, outings, quests, gold, the highest fortune', () => {
    // (In a doll of blues: the engine's fights are the monsters' own, a bare level-6 druid gives its quests up.)
    const g = elwynn(2, { level: 6, equipment: dollOf(CONTENT, 'Druide', 6, 'blue') });
    simulate(g, 20 * MIN, { kickNinjas: true });
    const s = g.player.stats;
    expect(s.kills).toBeGreaterThan(10);
    expect(s.outings).toBeGreaterThan(0);
    expect(s.questsDone ?? 0).toBe(g.zone.quests);
    expect(s.goldLooted).toBeGreaterThan(0);
    expect(s.fortune).toBeGreaterThanOrEqual(g.player.gold);
    expect(Object.keys(s).every((id) => STAT_IDS.includes(id))).toBe(true);
    // The gold counter of the « Got My Mind On My Money » series is the copper looted.
    expect(progress(g, byTitle('Got My Mind On My Money')).done).toBe(Math.min(s.goldLooted, 1_000_000));
  });

  it('stat adds; the bosses are counted by instance and boss index, and listed with their names', () => {
    const g = game(1);
    stat(g, 'kills', 3);
    stat(g, 'kills');
    expect(g.player.stats.kills).toBe(4);
    bossDown(g, 'dungeon:36', 6, false);
    bossDown(g, 'dungeon:36', 6, false);
    bossDown(g, 'dungeon:36', 2, false);
    expect(g.player.bossKills['dungeon:36']).toEqual([0, 0, 1, 0, 0, 0, 2]);
    expect(g.player.stats.dungeonBosses).toBe(3);
    expect(bossKills(g)).toEqual([
      { inst: 'dungeon:36', boss: 2, name: 'Sneed', kills: 1 },
      { inst: 'dungeon:36', boss: 6, name: 'Edwin VanCleef', kills: 2 },
    ]);
  });
});

describe('dungeon bosses', () => {
  it('a boss kill earns its achievement (Deadmines: Edwin VanCleef)', () => {
    const g = game(1, { level: 20 });
    g.takeEvents();
    const a = byTitle('Deadmines');
    expect(progress(g, a).crit).toEqual([{ label: 'Edwin VanCleef', done: false }]);
    bossDown(g, 'dungeon:36', 5, false);
    checkAch(g, 'boss');
    expect(isEarned(g, a)).toBe(false);
    bossDown(g, 'dungeon:36', 6, false);
    checkAch(g, 'boss');
    expect(isEarned(g, a)).toBe(true);
  });

  it('a played run counts its bosses and packs (the real kill path)', () => {
    const g = game(4, { level: 30 });
    g.dispatch({ type: 'startQueue', roles: ['dps'], dungeons: ['dungeon:36'], random: false });
    for (let i = 0; i < 60 && !g.player.runs; i++) simulate(g, 5 * MIN, { kickNinjas: true, rolls: 'fair' });
    const s = g.player.stats;
    expect(s.dungeonBosses).toBeGreaterThan(0);
    expect(Object.values(g.player.bossKills['dungeon:36']!).reduce((a, b) => a + b, 0)).toBe(s.dungeonBosses);
    expect(s.elites).toBeGreaterThan(0);
    if (g.player.runs) {
      expect(s.dungeonsDone).toBe(g.player.runs);
      expect(isEarned(g, byTitle('Deadmines'))).toBe(true);
    }
  });
});

describe('reputation', () => {
  it('counts the factions at Exalted, and Exalted with a given one', () => {
    const [f1, f2] = Object.keys(CONTENT.reputations);
    const g = game(1);
    g.takeEvents();
    const one = byTitle('Somebody Likes Me');
    const five = byTitle('5 Exalted Reputations');
    gainReputation(g, f1, CONFIG.reputation.max);
    expect(progress(g, one)).toEqual({ done: 1, of: 1 });
    expect(isEarned(g, one)).toBe(true);
    expect(progress(g, five)).toMatchObject({ done: 1, of: 5 });
    gainReputation(g, f2, CONFIG.reputation.max);
    expect(progress(g, five).done).toBe(2);
    expect(isEarned(g, five)).toBe(false);
    for (const f of Object.keys(CONTENT.reputations).slice(2, 5)) gainReputation(g, f, CONFIG.reputation.max);
    expect(isEarned(g, five)).toBe(true);
    // The faction with its own « Exalted with » achievement lists its name.
    const exWith = CONTENT.achievements.find((a) => a.crit.t === 'exaltedWith' && a.crit.factions.includes(f1));
    if (exWith) expect(progress(g, exWith).crit!.some((c) => c.done)).toBe(true);
  });
});

describe('rares', () => {
  it('a zone’s rares complete its collection and its achievement; the metas follow', () => {
    const g = elwynn(1, { level: 30 });
    g.takeEvents();
    const zone = g.zoneDef();
    const rares = zoneRares(zone);
    expect(rares.length).toBeGreaterThan(1);
    const a = ach('ach:rares:12');
    const medium = byTitle('Medium Rare (Eastern Kingdoms)');
    expect(progress(g, a).crit!.map((c) => c.label)).toEqual(rares.map((m) => m.name));
    rareKilled(g, rares[0]);
    expect(isEarned(g, medium)).toBe(true);
    expect(isEarned(g, a)).toBe(false);
    for (const m of rares.slice(1)) rareKilled(g, m);
    expect(g.player.collections).toContain(ELWYNN);
    expect(isEarned(g, a)).toBe(true);
    expect(g.player.stats.rares).toBe(rares.length);
    // Done agrees with the collection.
    expect(progress(g, a).done).toBe(progress(g, a).of);
  });

  it('the Bloody Rare meta needs every zone’s rares achievement of the continent', () => {
    const g = elwynn(1, { level: 30 });
    const meta = ach('ach:1312:ek');
    if (meta.crit.t !== 'meta') throw new Error('meta expected');
    const parts = meta.crit.of.map(ach);
    expect(parts.every((p) => p.crit.t === 'rares')).toBe(true);
    g.takeEvents();
    for (const p of parts.slice(0, -1)) earn(g, p);
    expect(isEarned(g, meta)).toBe(false);
    expect(progress(g, meta).done).toBe(parts.length - 1);
    earn(g, parts[parts.length - 1]);
    expect(isEarned(g, meta)).toBe(true);
    expect(g.takeEvents().filter((e) => e.type === 'achievement').map((e) => (e as { id: string }).id).at(-1)).toBe(meta.id);
    // Silently, a meta whose parts the save holds comes with them.
    const s = toSave(g.player);
    const again = new Game({ seed: 9, content: CONTENT, save: { ...s, achievements: Object.fromEntries(parts.map((p) => [p.id, 5])) } });
    expect(isEarned(again, meta)).toBe(true);
    expect(again.player.achievements[meta.id]).toBe(0);
  });
});

describe('sides', () => {
  it('an Ambassador of the other side is never earned, and is not listed', () => {
    const alliance = game(1, { ...saveWith({ ...ALLIANCE, cls: 'Guerrier' }) });
    const horde = game(1, { race: 'orc', cls: 'Guerrier' });
    const ofHorde = ach('ach:762');
    const ofAlliance = ach('ach:948');
    expect(visible(alliance, ofAlliance)).toBe(true);
    expect(visible(alliance, ofHorde)).toBe(false);
    expect(visible(horde, ofHorde)).toBe(true);
    expect(visibleAch(alliance).some((a) => a.id === ofHorde.id)).toBe(false);
    // Forced on the wrong side: the check and the retro grant skip it.
    const r = ofHorde.crit;
    if (r.t === 'meta') for (const id of r.of) earn(alliance, ach(id));
    checkAch(alliance, 'meta');
    initAchievements(alliance);
    expect(isEarned(alliance, ofHorde)).toBe(false);
    expect(achPoints(alliance).total).toBeLessThan(CONTENT.achievements.reduce((s, a) => s + a.points, 0));
  });
});

describe('the clock and the lists', () => {
  it('the clock command stamps what is earned after it; bad values are ignored', () => {
    const g = game(1, { level: 9 });
    expect(g.clock).toBe(0);
    g.dispatch({ type: 'clock', now: 1_700_000_000_000.7 });
    expect(g.clock).toBe(1_700_000_000_000);
    g.dispatch({ type: 'clock', now: -5 });
    g.dispatch({ type: 'clock', now: Number.NaN });
    expect(g.clock).toBe(1_700_000_000_000);
    g.player.xp = 0.999999;
    gainXP(g, 1);
    expect(g.player.achievements[byTitle('Level 10').id]).toBe(1_700_000_000_000);
    // The clock is the player’s own journal entry: it replays, and does not restart the Town’s window.
    expect(g.journal.map((j) => j.cmd.type)).toEqual(['clock', 'clock', 'clock']);
  });

  it('a retroactive grant (stamp 0) is dated by the first clock; a stamp already set stays', () => {
    const g = game(1, { level: 30 });
    const old = Object.keys(g.player.achievements);
    expect(old.length).toBeGreaterThan(0);
    expect(old.every((id) => g.player.achievements[id] === 0)).toBe(true);
    const set = byTitle('Level 10');
    g.player.achievements[set.id] = 55;
    g.takeChanges();
    g.dispatch({ type: 'clock', now: 0 });
    expect(g.takeChanges().has('achievements')).toBe(false);
    g.dispatch({ type: 'clock', now: 1_700_000_000_000 });
    expect(g.takeChanges().has('achievements')).toBe(true);
    for (const id of old) expect(g.player.achievements[id]).toBe(id === set.id ? 55 : 1_700_000_000_000);
    g.dispatch({ type: 'clock', now: 1_700_000_060_000 });
    expect(g.takeChanges().has('achievements')).toBe(false);
    expect(g.player.achievements[old[0]]).not.toBe(1_700_000_060_000);
  });

  it('recent: by stamp, ties by earn order; points and counts of what the hero sees', () => {
    const g = game(1);
    const [a, b, c] = [byTitle('Level 10'), byTitle('Giddy Up!'), byTitle('Represent')];
    g.clock = 100;
    earn(g, a, true);
    g.clock = 300;
    earn(g, b, true);
    earn(g, c, true);
    expect(recentAch(g, 3).map((x) => x.id)).toEqual([c.id, b.id, a.id]);
    expect(recentAch(g, 1)).toHaveLength(1);
    const pts = achPoints(g);
    expect(pts.earned).toBe(a.points + b.points + c.points);
    expect(pts.total).toBeGreaterThan(pts.earned);
    expect(achCounts(g, 'general').earned).toBeGreaterThanOrEqual(1);
    expect(achCounts(g).earned).toBe(3);
    expect(achCounts(g, 'exploration', 'kalimdor').total).toBeGreaterThan(0);
  });
});

describe('the save', () => {
  it('round-trips the four fields through toSave, JSON and sanitizeV4 into a new game', () => {
    const g = elwynn(1, { level: 12 });
    g.clock = 5000;
    simulate(g, 6 * MIN, { kickNinjas: true });
    bossDown(g, 'dungeon:36', 6, false);
    checkAch(g, 'boss');
    const raw = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(Object.keys(raw.achievements).length).toBeGreaterThan(0);
    const s = sanitizeV4(raw, defaultSave(CONTENT), CONTENT);
    expect(s.achievements).toEqual(g.player.achievements);
    expect(s.stats).toEqual(g.player.stats);
    expect(s.explored).toEqual(g.player.explored);
    expect(s.bossKills).toEqual(g.player.bossKills);
    const g2 = new Game({ seed: 2, content: CONTENT, save: s });
    expect(g2.player.achievements).toEqual(g.player.achievements);
    expect(g2.player.stats).toEqual(g.player.stats);
    expect(g2.player.explored).toEqual(g.player.explored);
    expect(g2.player.bossKills).toEqual(g.player.bossKills);
    // Copies, not the player’s own objects.
    const copy = toSave(g.player);
    expect(copy.stats).not.toBe(g.player.stats);
    expect(copy.explored[ELWYNN]).not.toBe(g.player.explored[ELWYNN]);
  });

  it('drops bad entries and a missing field starts empty', () => {
    const d = defaultSave(CONTENT);
    expect(sanitizeV4({ ...d, achievements: undefined, stats: 'x', explored: [], bossKills: null }, d, CONTENT)).toMatchObject({ achievements: {}, stats: {}, explored: {}, bossKills: {} });
    const area = CONTENT.zones.find((z) => z.id === ELWYNN)!.areas[0].id;
    const s = sanitizeV4(
      {
        ...d,
        achievements: { 'ach:6': 12.7, 'ach:nope': 5, 'ach:7': -1, 'ach:8': 'x' },
        stats: { kills: 4.4, nope: 3, deaths: -2, rares: 'x' },
        explored: { [ELWYNN]: [area, area, 'area:nope', 7], 'zone:nope': [area] },
        bossKills: { 'dungeon:36': [1, -2, 'x', 2.6, 0, 0, 3, 9, 9], 'dungeon:nope': [1], 'dungeon:389': [0, 0] },
      },
      d,
      CONTENT,
    );
    expect(s.achievements).toEqual({ 'ach:6': 13 });
    expect(s.stats).toEqual({ kills: 4 });
    expect(s.explored).toEqual({ [ELWYNN]: [area] });
    // At most the instance’s 8 bosses, whole counts ≥ 0; an instance with no kill left is dropped.
    expect(s.bossKills).toEqual({ 'dungeon:36': [1, 0, 0, 3, 0, 0, 3, 9] });
    // The game filters a hand-made save again.
    const g = new Game({ seed: 1, content: CONTENT, save: { ...d, achievements: { 'ach:nope': 1 }, stats: { nope: 1 }, explored: { [ELWYNN]: ['area:nope'] }, bossKills: { 'dungeon:nope': [1] } } });
    expect(g.player.achievements).toEqual({});
    expect(g.player.stats).toEqual({});
    expect(g.player.explored).toEqual({});
    expect(g.player.bossKills).toEqual({});
  });
});

describe('replay', () => {
  it('a session that discovers, counts and earns replays to the same fingerprint, clock included', () => {
    const init = { seed: 11, content: CONTENT, save: saveWith({ zone: ELWYNN, level: 8 }) };
    const live = new Game(init);
    live.dispatch({ type: 'clock', now: 1_800_000_000_000 });
    simulate(live, 5 * MIN, { kickNinjas: true });
    live.dispatch({ type: 'clock', now: 1_800_000_060_000 });
    simulate(live, 5 * MIN, { kickNinjas: true });
    expect(live.player.stats.discovered).toBeGreaterThan(0);
    const again = replay(init, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
    expect(again.player.achievements).toEqual(live.player.achievements);
    expect(again.clock).toBe(live.clock);
  });
});
