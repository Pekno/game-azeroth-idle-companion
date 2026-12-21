import { describe, expect, it } from 'vitest';
import type { Content, ZoneDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { outingSave } from '../../src/sim/resume.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { eventEnd } from '../../src/sim/zone/events.ts';
import { inPool } from '../../src/sim/zone/pools.ts';
import { chestPoints, chestUp, chestsAlong, nodePoints, openChestPoint, zonePoints } from '../../src/sim/zone/spawns.ts';
import { extrasFor } from '../../src/sim/zone/stops.ts';
import type { OutingNode } from '../../src/sim/zone.ts';
import { ensureLeg, standAt } from '../../src/sim/zone/walk.ts';
import { CONTENT, saveWith } from './helpers/content.ts';
import { DEFAULTS } from './save/shared.ts';

/* The zones' real treasure chests (#545): seen from the road, walked to, opened, away until their respawn, saved. */

const R = CONFIG.zone.route;

/** The world with no walk grids: straight legs, so a test knows the path it asks for. */
const FLAT: Content = { ...CONTENT, walkGrids: undefined };
const play = (zone: string, seed = 3, level = 8): Game => new Game({ content: FLAT, seed, save: saveWith({ zone, level }) });

const zoneWith = (ok: (zd: ZoneDef) => boolean): ZoneDef => CONTENT.zones.find((z) => (z.chests?.length ?? 0) > 0 && ok(z))!;
/** A point of an open chest standing alone (no pool, no set) in its zone. */
const freePoint = (zd: ZoneDef) => chestPoints(zd).find((p) => p.pool < 0 && p.set === undefined && !p.chest.lock)!;
const pathThrough = (at: readonly [number, number], dy = 0): [number, number][] => [[at[0] - 60, at[1] + dy], [at[0] + 60, at[1] + dy]];

/** Every item a loot table can give, its references followed. */
function itemsOf(table: string, out = new Set<string>()): Set<string> {
  const t = CONTENT.lootTables[table];
  for (const r of [...(t.rows ?? []), ...(t.groups ?? []).flat()]) {
    if (r.item) out.add(r.item);
    if (r.ref) itemsOf(r.ref, out);
  }
  return out;
}

describe('the real chests are seen from the road', () => {
  const zd = zoneWith((z) => !!freePoint(z));
  const p = freePoint(zd);

  it('are met within the distance the player sees one, not at the minimap’s', () => {
    const g = play(zd.id);
    expect(R.chestYd).toBeLessThan(R.trackYd);
    expect(chestsAlong(g, pathThrough(p.at, R.chestYd - 5)).map((c) => c.p.i)).toContain(p.i);
    expect(chestsAlong(g, pathThrough(p.at, R.chestYd + 5)).map((c) => c.p.i)).not.toContain(p.i);
  });

  it('are none in a zone that has none, and a locked one is never met', () => {
    const none = CONTENT.zones.find((z) => !z.chests?.length)!;
    expect(chestPoints(none)).toEqual([]);
    const lockedZone = zoneWith((z) => chestPoints(z).some((q) => q.chest.lock));
    const lp = chestPoints(lockedZone).find((q) => q.chest.lock && q.pool < 0 && q.set === undefined)!;
    const g = play(lockedZone.id);
    expect(chestsAlong(g, pathThrough(lp.at)).map((c) => c.p.i)).not.toContain(lp.i);
  });
});

describe('a chest on the path is walked to and opened', () => {
  const zd = zoneWith((z) => !!freePoint(z));
  const p = freePoint(zd);
  const start: [number, number] = [p.at[0] - 60, p.at[1]];
  const end: [number, number] = [p.at[0] + 60, p.at[1]];

  /** A game with its route's next stop beyond the chest, the leg planned. */
  function planned(seed = 3): Game & { stop: OutingNode } {
    const g = play(zd.id, seed);
    standAt(g, start);
    const stop: OutingNode = { kind: 'fight', at: end };
    g.zone.track.splice(g.zone.outing, 0, stop);
    g.zone.leg = null;
    ensureLeg(g);
    return Object.assign(g, { stop });
  }
  const chestsOnTrack = (g: Game) => g.zone.track.filter((n) => n.kind === 'chest');

  it('is spliced once, ahead of the stop, as a met step with its own chest', () => {
    const g = planned();
    const [c] = chestsOnTrack(g);
    expect(chestsOnTrack(g)).toHaveLength(1);
    expect(c).toMatchObject({ met: true, point: p.i, chest: p.chest });
    // (The monsters of the path come first, as the nodes' do.)
    expect(g.zone.track.indexOf(c)).toBeLessThan(g.zone.track.indexOf(g.stop));
    // The walk to the stop planned again once the chest is passed (the hero still stands where the first leg began) adds none.
    g.zone.outing = g.zone.track.indexOf(c) + 1;
    g.zone.leg = null;
    ensureLeg(g);
    expect(chestsOnTrack(g)).toHaveLength(1);
  });

  it('pays its own loot table and its own coins, and is away until its respawn', () => {
    for (let seed = 1; seed < 40; seed++) {
      const g = planned(seed);
      const [c] = chestsOnTrack(g);
      g.zone.outing = g.zone.track.indexOf(c);
      g.zone.event = { kind: 'chest', dur: 1, mate: null };
      g.zone.phase = 'event';
      const t0 = g.time;
      eventEnd(g);
      expect(chestUp(g, zd.id, p.i)).toBe(false);
      const back = g.player.spawnBack[zd.id].c[p.i][0];
      expect(back).toBeGreaterThanOrEqual(t0 + p.respawnS * 1000);
      expect(back).toBeLessThanOrEqual(t0 + p.respawnMax * 1000);
      expect(c.done).toBe(true);
      if (!g.loot) continue;
      expect(g.loot).toMatchObject({ name: p.chest.name, src: 'chest' });
      // (Its coins: `loot-window.test.ts`, on a chest that holds some.)
      expect(g.loot.rows.some((r) => r.kind === 'coins')).toBe(!!p.chest.coins);
      const table = itemsOf(p.chest.loot);
      for (const r of g.loot.rows) if (r.kind === 'item') expect(table.has(r.it.id ?? '')).toBe(true);
      // Away: not met again, until the respawn runs out; then it is.
      const path = pathThrough(p.at);
      expect(chestsAlong(g, path).map((q) => q.p.i)).not.toContain(p.i);
      g.time = back + 1;
      expect(chestsAlong(g, path).map((q) => q.p.i)).toContain(p.i);
      return;
    }
    throw new Error('no seed gave a loot');
  });

  it('is saved with the outing and found again by its id', () => {
    const g = planned();
    const raw = JSON.parse(JSON.stringify(toSave(g.player, outingSave(g)))) as ReturnType<typeof toSave>;
    expect(raw.outing!.track.find((n) => n.kind === 'chest')).toMatchObject({ chest: p.chest.id, point: p.i });
    const back = sanitizeV4(raw, DEFAULTS, FLAT);
    const h = new Game({ content: FLAT, seed: 3, save: back });
    expect(h.zone.track.find((n) => n.kind === 'chest')?.chest).toBe(p.chest);
  });
});

describe('the chests’ pools', () => {
  it('keep only their limit standing, and a chest that does not stand is not met', () => {
    let found: { zd: ZoneDef; k: number; limit: number } | null = null;
    for (const z of CONTENT.zones) {
      const pools = z.spawns?.pools ?? [];
      const mobsAndNodes = new Set([...zonePoints(z).map((q) => q.pool), ...nodePoints(z).map((q) => q.pool)]);
      pools.forEach(([limit], k) => {
        const members = chestPoints(z).filter((q) => q.pool === k && !q.chest.lock);
        if (!found && limit > 0 && members.length > limit && !mobsAndNodes.has(k) && members.length === chestPoints(z).filter((q) => q.pool === k).length) found = { zd: z, k, limit };
      });
    }
    const { zd, k, limit } = found!;
    expect(found).toBeTruthy();
    const g = play(zd.id);
    const members = chestPoints(zd).filter((q) => q.pool === k);
    const standing = () => members.filter((q) => inPool(g, zd.id, 'c', q));
    expect(standing()).toHaveLength(limit);
    const away = members.find((q) => !inPool(g, zd.id, 'c', q))!;
    expect(chestsAlong(g, pathThrough(away.at)).map((c) => c.p.i)).not.toContain(away.i);
    // One opened leaves the pool; the pool never shows more than its limit.
    const [one] = standing();
    openChestPoint(g, zd.id, one.i);
    expect(inPool(g, zd.id, 'c', one)).toBe(false);
    expect(standing().length).toBeLessThanOrEqual(limit);
  });
});

describe('no chest is rolled any more', () => {
  it('has no chance in the outing’s extras, and rolls none over a long walk', () => {
    expect('chest' in CONFIG.zone.outing).toBe(false);
    expect('chest' in CONFIG.zone).toBe(false);
    const g = play('zone:12', 7);
    expect(extrasFor(g, 200_000).some((n) => n.kind === 'chest')).toBe(false);
  });
});

describe('an old save', () => {
  const outing = (track: unknown[]) => sanitizeV4({ outing: { zone: 'zone:12', route: true, plans: [], track, at: 0, state: 'road' } }, DEFAULTS).outing;

  it('with a rolled chest step (none of its chest) is no outing, one with its chest keeps it', () => {
    expect(outing([{ kind: 'fight' }, { kind: 'chest' }])).toBeNull();
    expect(outing([{ kind: 'fight' }, { kind: 'chest', chest: 12 }])).toBeNull();
    expect(outing([{ kind: 'fight' }, { kind: 'chest', chest: 'chest:1@12' }])!.track[1]).toEqual({ kind: 'chest', chest: 'chest:1@12' });
  });

  it('loads with no chest down, and the chests down round-trip', () => {
    const zd = CONTENT.zones.find((z) => z.id === 'zone:12')!;
    const old = sanitizeV4({ spawnDown: { 'zone:12': { m: [[1, 5000, 0]] } } }, DEFAULTS, CONTENT);
    expect(old.spawnDown['zone:12']).toEqual({ m: [[1, 5000, 0]] });
    expect(new Game({ content: CONTENT, seed: 1, save: { ...old, zone: 'zone:12' } }).player.spawnBack['zone:12'].c).toEqual({});
    const n = chestPoints(zd).length;
    const down = sanitizeV4({ spawnDown: { 'zone:12': { c: [[2, 9000, 0], [n + 5, 9000, 0], [3, 0, 0], [2, 1, 0], 'x'] } } }, DEFAULTS, CONTENT);
    expect(down.spawnDown['zone:12']).toEqual({ c: [[2, 9000, 0]] });
    const g = new Game({ content: CONTENT, seed: 1, save: { ...down, zone: 'zone:12' } });
    expect(g.player.spawnBack['zone:12'].c[2][0]).toBe(9000);
    expect(JSON.parse(JSON.stringify(toSave(g.player))).spawnDown['zone:12'].c[0].slice(0, 1)).toEqual([2]);
  });
});
