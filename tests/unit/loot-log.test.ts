import { describe, expect, it } from 'vitest';
import { CONTENT, dj, game, saveWith } from './helpers/content.ts';
import { loadSave, sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { LEGACY_KEYS } from '../../src/save/schema.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { simulate } from '../../src/sim/headless.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { addLoot, defaultSave, lootTrips, ME, type LootEntry } from '../../src/sim/player.ts';
import { createRun, type Run } from '../../src/sim/run.ts';
import type { Item } from '../../src/sim/types.ts';

/*
 * The loot history (« Butin » tab of the Aventure window): each entry is tagged with the outing or run it was won on
 * (addLoot), the log keeps CONFIG.loot.logMax, lootTrips groups it, and the save keeps it (without the times).
 */

const DEFAULTS = defaultSave(CONTENT);
const DEADMINES = dj('dungeon:36');
const item = (name: string, over: Partial<Item> = {}): Item => ({ name, quality: 'blue', kind: 'mace', slot: 'weapon', use: ['Druide'], level: 40, price: 100, stats: [], ...over });
const MIN = 60_000;

/** A game already inside a run of the Deadmines. */
function inRun(): Game {
  const g = game(1, { level: 18, zone: 'zone:40' });
  const roles = ['tank', 'heal', 'dps', 'dps'] as const;
  g.run = createRun(g, DEADMINES, 701, [meMate(g, 'dps'), ...roles.map((role) => newMember(g, g.rng.queue, role, true))], false);
  g.mode = 'dungeon';
  return g;
}

describe('the loot log’s tags', () => {
  it('a zone entry has the zone, the kind and the outing it was won on', () => {
    const g = game(1);
    addLoot(g, item('Épée'), ME, 'Ramassé');
    expect(g.lootLog[0]).toMatchObject({ who: ME, how: 'Ramassé', kind: 'zone', place: g.player.zone, trip: g.player.trips });
    expect(g.lootLog[0].time).toBe(g.time);
    expect(g.takeChanges().has('save')).toBe(true);
  });

  it('is the player’s own array, so the save keeps it', () => {
    const g = game(1);
    expect(g.lootLog).toBe(g.player.lootLog);
  });

  it('a new outing starts a new group', () => {
    const g = game(3);
    addLoot(g, item('Avant'), ME, 'Ramassé');
    const before = g.player.trips;
    // A few game hours of the zone: outings go by, each bumps the count.
    simulate(g, 90 * MIN, { kickNinjas: true });
    expect(g.player.trips).toBeGreaterThan(before);
    addLoot(g, item('Après'), ME, 'Ramassé');
    const groups = lootTrips(g.lootLog);
    expect(groups[0].rows.map((r) => r.e.item.name)).toContain('Après');
    expect(groups[0].trip).toBe(g.player.trips);
    expect(groups.some((t) => t.trip === before && t.rows.some((r) => r.e.item.name === 'Avant'))).toBe(true);
    expect(groups.length).toBeGreaterThan(1);
  });

  it('a dungeon run’s entries are the dungeon’s, a raid’s the raid’s, each on its own trip', () => {
    const g = inRun();
    expect(g.player.trips).toBe(1);
    addLoot(g, item('Butin du donjon'), 'Mage', 'Besoin');
    expect(g.lootLog[0]).toMatchObject({ kind: 'dungeon', place: 'dungeon:36', trip: 1 });
    // A raid run (only the fields addLoot reads).
    g.run = { ...g.run!, raid: { weekId: 'w1' } } as unknown as Run;
    addLoot(g, item('Butin du raid'), ME, 'Besoin');
    expect(g.lootLog[0]).toMatchObject({ kind: 'raid', place: 'dungeon:36' });
  });

  it('keeps CONFIG.loot.logMax entries, the newest first', () => {
    const g = game(1);
    for (let i = 0; i < CONFIG.loot.logMax + 7; i++) addLoot(g, item(`Objet ${i}`), ME, 'Ramassé');
    expect(g.lootLog).toHaveLength(CONFIG.loot.logMax);
    expect(g.lootLog[0].item.name).toBe(`Objet ${CONFIG.loot.logMax + 6}`);
    expect(g.lootLog[CONFIG.loot.logMax - 1].item.name).toBe('Objet 7');
  });
});

describe('lootTrips', () => {
  const e = (name: string, trip: number, kind: LootEntry['kind'], place: string): LootEntry => ({ item: item(name), who: ME, how: 'x', time: 0, trip, kind, place });

  it('groups consecutive entries by (trip, kind, place), keeping each one’s index in the log', () => {
    const log = [e('a', 3, 'zone', 'zone:12'), e('b', 3, 'zone', 'zone:12'), e('c', 2, 'dungeon', 'dungeon:36'), e('d', 1, 'zone', 'zone:12'), e('f', 1, 'zone', 'zone:12')];
    const groups = lootTrips(log);
    expect(groups.map((t) => [t.trip, t.kind, t.place, t.rows.map((r) => r.i)])).toEqual([
      [3, 'zone', 'zone:12', [0, 1]],
      [2, 'dungeon', 'dungeon:36', [2]],
      [1, 'zone', 'zone:12', [3, 4]],
    ]);
    expect(groups[0].rows[1].e).toBe(log[1]);
    expect(lootTrips([])).toEqual([]);
  });
});

describe('the loot log in the save', () => {
  it('round-trips through JSON into a new game, with no time and the trips kept', () => {
    const g = game(1);
    g.player.trips = 4;
    addLoot(g, item('Épée'), ME, 'Ramassé');
    addLoot(g, item('Bague', { kind: 'ring', slot: 'ring' }), 'Mage', 'Besoin');
    const raw = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(raw.lootLog[0]).not.toHaveProperty('time');
    expect(raw.trips).toBe(4);
    const s = sanitizeV4(raw, DEFAULTS, CONTENT);
    const g2 = new Game({ seed: 2, content: CONTENT, save: s });
    expect(g2.lootLog.map((x) => [x.item.name, x.who, x.how, x.trip, x.kind, x.place, x.time])).toEqual(
      g.lootLog.map((x) => [x.item.name, x.who, x.how, x.trip, x.kind, x.place, -1]),
    );
    expect(g2.player.trips).toBe(4);
    // A restored entry gets no clock, and a new one lands on top of it.
    addLoot(g2, item('Neuf'), ME, 'Ramassé');
    expect(g2.lootLog.map((x) => x.time >= 0)).toEqual([true, false, false]);
  });

  it('drops bad entries; a missing field gives an empty log and 0 trips', () => {
    const ok = { item: item('Bon'), who: ME, how: 'Ramassé', trip: 2, kind: 'zone', place: DEFAULTS.zone };
    const s = sanitizeV4(
      {
        ...DEFAULTS,
        lootLog: [
          ok,
          { ...ok, kind: 'cave' },
          { ...ok, place: 'zone:nope' },
          { ...ok, kind: 'dungeon', place: DEFAULTS.zone },
          { ...ok, who: '' },
          { ...ok, how: 7 },
          { ...ok, item: { nom: 'x' } },
          { ...ok, trip: -3.4, item: item('Neg') },
          'junk',
          null,
        ],
        trips: 1,
      },
      DEFAULTS,
      CONTENT,
    );
    expect(s.lootLog.map((x) => x.item.name)).toEqual(['Bon', 'Neg']);
    expect(s.lootLog[1].trip).toBe(0);
    // The count is at least the highest trip kept.
    expect(s.trips).toBe(2);
    const none = sanitizeV4({ ...DEFAULTS, lootLog: undefined, trips: undefined }, DEFAULTS, CONTENT);
    expect(none.lootLog).toEqual([]);
    expect(none.trips).toBe(0);
    expect(sanitizeV4({ ...DEFAULTS, lootLog: 'x', trips: 'y' }, DEFAULTS).lootLog).toEqual([]);
  });

  it('keeps at most logMax entries', () => {
    const many = Array.from({ length: CONFIG.loot.logMax + 10 }, (_, i) => ({ item: item(`O${i}`), who: ME, how: 'x', trip: 1, kind: 'zone', place: DEFAULTS.zone }));
    expect(sanitizeV4({ ...DEFAULTS, lootLog: many }, DEFAULTS, CONTENT).lootLog).toHaveLength(CONFIG.loot.logMax);
  });

  it('a hand-made save’s unknown places are dropped when the player is built, its unknown item ids lose their ids', () => {
    const s = saveWith({
      lootLog: [
        { item: item('Connu'), who: ME, how: 'x', trip: 1, kind: 'zone', place: DEFAULTS.zone },
        { item: item('Perdu'), who: ME, how: 'x', trip: 1, kind: 'zone', place: 'zone:nope' },
        { item: item('Sans id', { id: 'item:no-such' }), who: ME, how: 'x', trip: 1, kind: 'dungeon', place: 'dungeon:36' },
      ],
      trips: 1,
    });
    const g = new Game({ seed: 1, content: CONTENT, save: s });
    expect(g.lootLog.map((x) => x.item.name)).toEqual(['Connu', 'Sans id']);
    expect(g.lootLog[1].item.id).toBeUndefined();
  });

  it('loadSave keeps the log from the storage key', () => {
    const g = game(1);
    addLoot(g, item('Épée'), ME, 'Ramassé');
    const loaded = loadSave((k) => (k === LEGACY_KEYS.v4 ? JSON.stringify(toSave(g.player)) : null), 1, DEFAULTS, CONTENT);
    expect(loaded.save?.lootLog.map((x) => x.item.name)).toEqual(['Épée']);
  });
});
