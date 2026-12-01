import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { RouteEntry } from '../../src/content/route-steps.ts';
import type { BossDef, DungeonLayout, PackDef } from '../../src/content/types.ts';
import { LAYOUT_H, LAYOUT_W } from '../../src/content/types.ts';
import { addClientData } from '../../tools/import-cmangos/achievements.ts';
import { buildWorld } from '../../tools/import-cmangos/build.ts';
import { authoredWing, patrolNear, placeMobs, placePatrols, type Creature, type InstSpawn } from '../../tools/import-cmangos/dungeons.ts';
import { prepareImport } from '../../tools/import-cmangos/inputs.ts';
import { capturedInput } from '../../tools/dungeon-routes/input.ts';
import { buildInstance, dropDraft, patchInstance, readRoutes, routeStatus, RouteError, saveDraft, type World } from '../../tools/dungeon-routes/store.ts';
import { addStair, entryFromLayout } from '../../src/workshop/route-edit.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The route authoring on the importer side (authoredWing on a small wing, the patch of the world), then, where local/ holds the dump,
 * on the real Ragefire Chasm: the rebuild of an instance equals the import, and a save patches what a full import builds for it.
 */

const look = { shape: 'humanoid' as const, color: '#aaaaaa', display: 1 };
const creature = (entry: number, name: string, rank = 1): Creature => ({ entry, name, minLevel: 10, maxLevel: 11, rank, type: 7, lootId: entry, trash: true, boss: false, look });
const spawn = (guid: number, entry: number, x: number, y: number): InstSpawn & { c: Creature } => ({ guid, map: 1, x, y, z: 0, entry, share: 1, c: creature(entry, `Kind ${entry}`) });
const boss = (entry: number, name: string): BossDef => ({ id: `npc:${entry}`, name, loot: `creature:${entry}`, look, level: 12 });
const layout: DungeonLayout = {
  floors: [{ map: 11, name: 'Up' }],
  route: [{ x: 10, y: 10, f: 0, t: 'start' }, { x: 50, y: 50, f: 0, t: 'boss', ref: 0 }, { x: 60, y: 50, f: 0, t: 'boss', ref: 1, last: true }, { x: 70, y: 50, f: 0, t: 'chest' }],
  graveyard: { x: 5, y: 5, f: 0 },
};
// The floor is 300 x 200 yards, 1 yard a unit: frame (cx, cy) = (300 - y, 200 - x).
const region = [0, 0, 0, 200, 300, 0] as [number, number, number, number, number, number];
const ctx = {
  bosses: [boss(7, 'Alpha'), boss(8, 'Omega')],
  layout,
  trash: [spawn(1, 1, 100, 200), spawn(2, 1, 95, 205), spawn(3, 2, 40, 100)],
  trashF: [0, 0, 0],
  regions: [region],
  assist: 10,
};
const entry: RouteEntry = {
  route: [
    { k: 'start', x: 10, y: 10, f: 0 },
    { k: 'step', x: 100, y: 105, f: 0 },
    { k: 'boss', x: 150, y: 100, f: 0, entry: 8 },
    { k: 'step', x: 160, y: 100, f: 0 },
    { k: 'boss', x: 170, y: 100, f: 0, entry: 7 },
    { k: 'chest', x: 180, y: 100, f: 0 },
  ],
  graveyard: layout.graveyard,
};

describe('a wing built from its authored entry', () => {
  it('makes the steps packs (the importer packDef), the bosses in the entry order, the layout from the points', () => {
    const w = authoredWing('dungeon:1', entry, ctx);
    expect(w.packs).toHaveLength(1);
    expect(w.packs[0]).toMatchObject({ name: 'Kind 1', level: 11, whole: true, mobs: [{ id: 'npc:1', loot: 'creature:1', n: 2 }] });
    expect(w.packLines[0]).toMatchObject({ name: 'Kind 1 × 2', guids: [1, 2] });
    expect(w.bosses.map((b) => b.name)).toEqual(['Omega', 'Alpha']);
    expect(w.layout.route.map((n) => n.t ?? 'corner')).toEqual(['start', 'pack', 'boss', 'corner', 'boss', 'chest']);
    expect(w.layout.route[4]).toMatchObject({ ref: 1, last: true });
    expect(w.layout.route[1]).toMatchObject({ ref: 0 });
  });

  it('gives a boss its adds: the monsters of its add guids and its radius, as a pack kinds, a boss node staying a boss', () => {
    const withAdds = { ...entry, route: entry.route.map((p) => (p.k === 'boss' && p.entry === 8 ? { ...p, add: [3] } : p)) };
    const w = authoredWing('dungeon:1', withAdds, ctx);
    expect(w.bosses.map((b) => [b.name, b.adds])).toEqual([['Omega', [{ id: 'npc:2', loot: 'creature:2', n: 1 }]], ['Alpha', undefined]]);
    expect(w.layout.route.filter((n) => n.t === 'pack')).toHaveLength(1);
  });

  it('pulls within the entry’s own radius (the editor’s dungeon radius), else the config’s', () => {
    // The step stands 5 yards from its two monsters: the config's 10 reach them, an entry's 2 don't; an entry's 10 do over a config's 2.
    const pulled = (w: ReturnType<typeof authoredWing>) => w.packs.flatMap((p) => p.mobs).reduce((s, m) => s + m.n, 0);
    expect(pulled(authoredWing('dungeon:1', entry, ctx))).toBe(2);
    expect(pulled(authoredWing('dungeon:1', { ...entry, assist: 2 }, ctx))).toBe(0);
    expect(pulled(authoredWing('dungeon:1', { ...entry, assist: 10 }, { ...ctx, assist: 2 }))).toBe(2);
  });

  it('leaves the trash no step reaches out, and takes an add from anywhere', () => {
    const w = authoredWing('dungeon:1', { ...entry, route: entry.route.map((p, i) => (i === 3 ? { ...p, add: [3] } : p)) }, ctx);
    expect(w.packs.map((p) => p.mobs.map((m) => m.n))).toEqual([[2], [1]]);
  });

  it('stops naming the id and what is wrong when the entry is stale: another boss set, a spawn the dump lacks', () => {
    const stale = { ...entry, route: entry.route.filter((p) => p.entry !== 7) };
    expect(() => authoredWing('dungeon:1', stale, ctx)).toThrow(/dungeon:1: .*missing 7.*re-edit it in the workshop's Dungeons tab or delete its entry/);
    const lost = { ...entry, route: entry.route.map((p, i) => (i === 1 ? { ...p, drop: [99] } : p)) };
    expect(() => authoredWing('dungeon:1', lost, ctx)).toThrow(/spawn 99 is not a fighter of the wing/);
  });

  it('places each monster of a pack: one spot per n, inside the frame, on a floor of the layout', () => {
    const w = authoredWing('dungeon:1', entry, ctx);
    const mobs = w.packs.flatMap((p) => p.mobs);
    expect(mobs.length).toBeGreaterThan(0);
    for (const m of mobs) {
      expect(m.at).toHaveLength(m.n);
      for (const [x, y, f] of m.at!) {
        expect(x).toBeGreaterThanOrEqual(1);
        expect(x).toBeLessThanOrEqual(LAYOUT_W - 1);
        expect(y).toBeGreaterThanOrEqual(1);
        expect(y).toBeLessThanOrEqual(LAYOUT_H - 1);
        expect(f).toBeGreaterThanOrEqual(0);
        expect(f).toBeLessThan(w.layout.floors.length);
      }
    }
  });
});

describe('placeMobs', () => {
  const sp = (guid: number, entry: number, x: number) => spawn(guid, entry, x, 0);
  const place = (p: InstSpawn): [number, number, number] => [p.x, p.guid, 0];

  it('gives each kind its spawns’ spots in guid order', () => {
    const mobs: PackDef['mobs'] = [{ id: 'npc:1', loot: 'creature:1', n: 3 }, { id: 'npc:2', loot: 'creature:2', n: 2 }];
    placeMobs(mobs, [sp(5, 1, 50), sp(2, 2, 20), sp(1, 1, 10), sp(3, 2, 30), sp(4, 1, 40)], place);
    expect(mobs[0].at).toEqual([[10, 1, 0], [40, 4, 0], [50, 5, 0]]);
    expect(mobs[1].at).toEqual([[20, 2, 0], [30, 3, 0]]);
  });

  it('reuses the spawns cyclically when a kind has fewer than n', () => {
    const mobs: PackDef['mobs'] = [{ id: 'npc:1', loot: 'creature:1', n: 3 }];
    placeMobs(mobs, [sp(1, 1, 10), sp(2, 1, 20)], place);
    expect(mobs[0].at).toEqual([[10, 1, 0], [20, 2, 0], [10, 1, 0]]);
  });
});

describe('the world patch', () => {
  const world = (): World =>
    ({
      dungeons: [
        {
          id: 'dungeon:1',
          name: 'D',
          bosses: [{ ...boss(7, 'Alpha'), skin: 'skin:5' }, boss(8, 'Omega')],
          packs: [{ name: 'Old', look, level: 1, mobs: [{ id: 'npc:1', loot: 'creature:1', n: 4, skin: 'skin:9' }] }],
          layout: layout,
        },
      ],
      raids: [],
      lootTables: { 'creature:1': {}, 'creature:2': {} },
      achievements: [{ crit: { t: 'boss', of: [{ inst: 'dungeon:1', boss: 0 }, { inst: 'dungeon:1', boss: 1 }, { inst: 'dungeon:2', boss: 0 }] } }, { crit: { t: 'level' } }],
    }) as unknown as World;

  it('replaces the layout, the bosses order, the packs (with the skin the world knows) and the achievements boss indexes, nothing else', () => {
    const w = world();
    const built = authoredWing('dungeon:1', entry, ctx);
    patchInstance(w, 'dungeon:1', { ...w.dungeons[0], layout: built.layout, bosses: built.bosses, packs: built.packs });
    expect(w.dungeons[0].bosses.map((b) => b.name)).toEqual(['Omega', 'Alpha']);
    expect(w.dungeons[0].bosses[1].skin).toBe('skin:5');
    expect(w.dungeons[0].packs[0].mobs[0]).toMatchObject({ id: 'npc:1', n: 2, skin: 'skin:9' });
    expect(w.dungeons[0].layout.route).toHaveLength(6);
    expect(w.achievements[0].crit!.of!.map((o) => o.boss)).toEqual([1, 0, 0]);
    expect(w.lootTables).toEqual({ 'creature:1': {}, 'creature:2': {} });
  });

  it('refuses a pack that needs a loot table, or a kind, the world lacks', () => {
    const w = world();
    const built = authoredWing('dungeon:1', entry, ctx);
    const noTable = { ...w.dungeons[0], layout: built.layout, bosses: built.bosses, packs: [{ ...built.packs[0], mobs: [{ id: 'npc:1', loot: 'creature:77', n: 1 }] }] };
    expect(() => patchInstance(w, 'dungeon:1', noTable)).toThrow(/creature:77.*full import/);
    const newKind = { ...w.dungeons[0], layout: built.layout, bosses: built.bosses, packs: [{ ...built.packs[0], mobs: [{ id: 'npc:2', loot: 'creature:2', n: 1 }] }] };
    expect(() => patchInstance(w, 'dungeon:1', newKind)).toThrow(RouteError);
  });

  it('says which instances are authored and which are still automatic', () => {
    const s = routeStatus({ dungeons: [{ id: 'dungeon:1' }, { id: 'dungeon:2' }], raids: [{ id: 'raid:3' }] }, { 'raid:3': entry });
    expect(s).toEqual({ authored: ['raid:3'], automatic: ['dungeon:1', 'dungeon:2'] });
  });
});

// The real Ragefire Chasm: only where `local/` holds the dump and the client's tables.
describe('drafts', () => {
  it('keeps an unchecked entry by id (even one the import would refuse), then drops it; a malformed one is refused', () => {
    const dir = mkdtempSync(join(tmpdir(), 'drafts-'));
    const file = join(dir, 'sub', 'drafts.json');
    try {
      const bare: RouteEntry = { route: [{ k: 'start', x: 1, y: 1, f: 0 }, { k: 'boss', x: 5, y: 5, f: 1, entry: 7 }], graveyard: { x: 1, y: 1, f: 0 } };
      saveDraft(file, 'dungeon:36', bare);
      expect(readRoutes(file)['dungeon:36']).toEqual(bare);
      expect(() => saveDraft(file, 'dungeon:36', { route: [{ k: 'start' }] } as unknown as RouteEntry)).toThrow(RouteError);
      dropDraft(file, 'dungeon:36');
      expect(readRoutes(file)).toEqual({});
      dropDraft(join(dir, 'none.json'), 'dungeon:36');
      dropDraft(undefined, 'dungeon:36');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe.skipIf(!existsSync('local/cmangos') || !existsSync('local/client/dungeon-maps/maps.json'))('Ragefire Chasm from the dump', () => {
  const root = `${process.cwd().split(String.fromCharCode(92)).join('/')}/`;
  const strip = (v: unknown) => JSON.stringify(v, (k, x) => (k === 'skin' ? undefined : x));

  it('rebuilds the packs and bosses the world holds from the instance’s authored entry (the workshop store builds one instance as the import does)', async () => {
    const input = await capturedInput(root);
    // Every instance is authored now (issue #231): the world holds the packs of its entry, so the store's single-instance build is checked against the entry in routes.json.
    const routes = JSON.parse(readFileSync('tools/import-cmangos/routes.json', 'utf8')) as Record<string, RouteEntry>;
    const w = CONTENT.dungeons.find((d) => d.id === 'dungeon:389')!;
    const { def } = buildInstance(input, w.id, routes[w.id]);
    expect(strip(def.packs)).toBe(strip(w.packs));
    expect(strip(def.bosses.map((b) => b.id))).toBe(strip(w.bosses.map((b) => b.id)));
    expect(def.packs.length).toBeGreaterThan(0);
  }, 60_000);

  it('gives the default adds from creature_linking: a few bosses of the dump have linked spawns, a boss with none stays alone', async () => {
    const input = await capturedInput(root);
    const dm = buildInstance(input, 'dungeon:36');
    const smite = dm.def.bosses.find((b) => b.name === 'Mr. Smite')!;
    expect(dm.wing.bossAdds[Number(smite.id.slice(4))]?.length).toBeGreaterThan(0);
    expect(Object.keys(dm.wing.bossAdds).length).toBeGreaterThanOrEqual(2);
    // The automatic pass keeps every boss alone: the defaults are for an authored route's starting point only.
    expect(dm.def.bosses.every((b) => !b.adds)).toBe(true);
    expect(Object.values(dm.wing.bossAdds).every((l) => l.length <= 8)).toBe(true);
  }, 60_000);

  it('lets a step pull the normal fighters too (a Defias Miner), never a critter or a creature that talks', async () => {
    const input = await capturedInput(root);
    const { wing } = buildInstance(input, 'dungeon:36');
    const entries = new Set(wing.trash.map((t) => t.entry));
    expect(entries.has(598)).toBe(true);
    expect(wing.trash.filter((t) => t.entry === 598).length).toBeGreaterThan(20);
    const kinds = [...entries].map((e) => input.creature(e)!);
    expect(kinds.some((c) => c.rank === 0)).toBe(true);
    expect(kinds.every((c) => c.type !== 8 && c.trash && c.rank !== 3)).toBe(true);
    // The normal ones among them talk to no one (the elites keep the rules they always had).
    expect(kinds.filter((c) => c.rank === 0).every((c) => !c.talks)).toBe(true);
    // An unauthored instance keeps its elites-only automatic packs: no normal creature in them.
    const { def } = buildInstance(input, 'dungeon:36');
    const packKinds = new Set(def.packs.flatMap((p) => p.mobs.map((m) => Number(m.id.slice(4)))));
    expect([...packKinds].every((e) => input.creature(e)!.rank >= 1)).toBe(true);
  }, 60_000);

  it('builds a step on a group of miners, and the patch says the world needs the full import for a kind it lacks', async () => {
    const input = await capturedInput(root);
    const auto = buildInstance(input, 'dungeon:36');
    const L = auto.def.layout;
    const miner = auto.wing.trash.find((t) => t.entry === 598 && t.f === 0)!;
    const region = input.maps.maps['36'].floors.find((f) => f.uiMap === L.floors[miner.f].map)!.region;
    // The frame point over the miner: the inverse of frameToWorld.
    const x = ((region[4] - miner.wy) / (region[4] - region[1])) * 300;
    const y = ((region[3] - miner.wx) / (region[3] - region[0])) * 200;
    // The starting route (the bosses linked) with a stair at its one floor change, then a step on the miners right after the entrance.
    const linked = entryFromLayout(L, (ref) => Number(auto.def.bosses[ref].id.slice(4)));
    const at = linked.route.findIndex((p, i) => linked.route[i + 1] && linked.route[i + 1].f !== p.f);
    const start = addStair(linked, at, linked.route[at + 1].f).entry;
    const route = [...start.route];
    route.splice(1, 0, { k: 'step', x, y, f: miner.f });
    const built = buildInstance(input, 'dungeon:36', { ...start, route });
    expect(built.def.packs[0].mobs.some((m) => m.id === 'npc:598')).toBe(true);
    // A world with no loot table for a Defias Miner (no pack held one): the save writes routes.json and says so.
    const world = structuredClone(CONTENT) as unknown as World;
    delete world.lootTables['creature:598'];
    expect(() => patchInstance(world, 'dungeon:36', built.def, input.skinOf)).toThrow(/creature:598.*full import/);
  }, 60_000);

  it('patches what a full import builds for an authored entry (the dungeon, its bosses order and its achievement)', async () => {
    const input = await capturedInput(root);
    const auto = buildInstance(input, 'dungeon:389');
    const L = auto.def.layout;
    const route: RouteEntry['route'] = [];
    for (const n of L.route) if (n.t === 'start' || n.t === 'boss' || n.t === 'chest') route.push({ k: n.t, x: n.x, y: n.y, f: n.f, ...(n.t === 'boss' ? { entry: Number(auto.def.bosses[n.ref!].id.slice(4)) } : {}) });
    // A step on the first trogg of the trash, then the bosses in the opposite order.
    const t0 = auto.wing.trash[0];
    const frame = { x: 0, y: 0 };
    void frame;
    const firstBoss = route.findIndex((p) => p.k === 'boss');
    const bosses = route.filter((p) => p.k === 'boss').reverse();
    const rebuilt: RouteEntry['route'] = [route[0], { k: 'step', x: L.route[0].x + 5, y: L.route[0].y + 5, f: 0, add: [t0.guid] }, ...bosses, route[route.length - 1]];
    expect(firstBoss).toBeGreaterThan(0);
    const e: RouteEntry = { route: rebuilt, graveyard: L.graveyard };
    const built = buildInstance(input, 'dungeon:389', e);
    const world = structuredClone(CONTENT) as unknown as World;
    patchInstance(world, 'dungeon:389', built.def, input.skinOf);
    const patched = world.dungeons.find((d) => d.id === 'dungeon:389')!;
    // The full import, in memory (nothing is written): the same entry through buildWorld.
    const inp = await prepareImport({ dir: `${root}local/cmangos`, bosses: `${root}tools/import-cmangos/bosses`, routes: `${root}tools/import-cmangos/routes.json`, talents: `${root}tools/import-cmangos/talents` });
    const full = buildWorld(inp.tables, inp.config, inp.from, inp.art, inp.client, { ...inp.options, routes: { 'dungeon:389': e } }).world as unknown as World;
    addClientData(full as never, inp.config);
    const fd = full.dungeons.find((d) => d.id === 'dungeon:389')!;
    expect(JSON.stringify(patched.layout)).toBe(JSON.stringify(fd.layout));
    expect(JSON.stringify(patched.bosses)).toBe(JSON.stringify(fd.bosses));
    expect(JSON.stringify(patched.packs)).toBe(JSON.stringify(fd.packs));
    const ach = (w: World) => JSON.stringify(w.achievements.filter((a) => JSON.stringify(a).includes('dungeon:389')));
    expect(ach(world)).toBe(ach(full));
  }, 180_000);
});

describe('real patrols on the importer side', () => {
  const fl = { uiMap: 11, name: 'Up', n: 0, region, rows: [] };
  const maps = { floors: [fl], groups: [] };
  // Frame (cx, cy) of the world point (x, y) is (300 - y, 200 - x).
  const frame = (x: number, y: number) => ({ x: 300 - y, y: 200 - x });
  const lay: DungeonLayout = {
    floors: [{ map: 11, name: 'Up' }],
    route: [
      { x: 10, y: 10, f: 0, t: 'start' },
      { ...frame(100, 200), f: 0, t: 'pack', ref: 0 },
      { ...frame(100, 50), f: 0, t: 'pack', ref: 1 },
      { ...frame(100, 150), f: 0, t: 'boss', ref: 0, last: true },
      { x: 70, y: 50, f: 0, t: 'chest' },
    ],
    graveyard: { x: 5, y: 5, f: 0 },
  };
  const walker = { ...spawn(9, 5, 100, 198), move: 2 };
  const follower = spawn(10, 6, 100, 188);
  const path = [{ x: 100, y: 190, z: 0 }, { x: 100, y: 170, z: 0 }, { x: 100, y: 100, z: 0 }];
  const group = { leader: 9, guids: [9, 10], path };

  it('a wing with a walker gets one patrol: its creatures, its path on the layout, the walker’s kind first', () => {
    const [p, ...rest] = placePatrols([group], [follower, walker], { maps, layout: lay });
    expect(rest).toHaveLength(0);
    expect(p.def.mobs.map((m) => m.id)).toEqual(['npc:5', 'npc:6']);
    expect(p.def.path).toHaveLength(3);
    for (const q of p.def.path) expect(q).toMatchObject({ f: 0 });
    expect(p.def).not.toHaveProperty('whole');
  });

  it('keeps the fights within the scan, with their yards, and not one farther away', () => {
    const [p] = placePatrols([group], [walker, follower], { maps, layout: lay });
    const near = patrolNear(p.world, lay, [region], 30);
    expect(near).toEqual([{ t: 'pack', ref: 0, yd: 10 }, { t: 'boss', ref: 0, yd: 0 }]);
    expect(near.some((n) => n.t === 'pack' && n.ref === 1)).toBe(false);
  });

  it('drops the points off the layout’s floors, and a patrol left with fewer than 2 points', () => {
    const none = placePatrols([group], [walker, follower], { maps, layout: { ...lay, floors: [{ map: 99, name: 'Other' }] } });
    expect(none).toHaveLength(0);
  });

  it('an authored step whose radius covers the walker doesn’t pull it, and lostPatrollers names it', () => {
    const t = { ...ctx, trash: [...ctx.trash, walker], trashF: [0, 0, 0, 0] };
    const near = entry;
    const base = authoredWing('dungeon:1', near, t);
    const w = authoredWing('dungeon:1', near, { ...t, patrol: new Set([9]) });
    // The walker stands at world (100, 198), 5 yards from the step at world (95, 200).
    expect(base.packs[0].mobs.map((m) => m.id)).toContain('npc:5');
    expect(w.packs[0].mobs.map((m) => m.id)).not.toContain('npc:5');
    expect(w.spawns.find((s) => s.guid === 9)?.patrol).toBe(true);
    expect(w.lostPatrollers).toEqual([{ point: 1, guid: 9 }]);
    expect(base.lostPatrollers).toEqual([]);
  });
});
