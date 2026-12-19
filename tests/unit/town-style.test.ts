import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { beforeAll, describe, expect, it } from 'vitest';
import { initTownInfo } from '../../src/assets/sheets.ts';
import { FEET, RACE_STYLE, SERVICE_SIGNS, SPOT_ORDER, TOWN_BANNER_PIECES, TOWN_BANNERS_NONE, TOWN_PIECES, townLayout, townStyle, ZONE_STYLE } from '../../src/render/town-style.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The Town's style (render/town-style.ts) and its street: every zone's Town resolves to a style whose pieces are all baked, a zone's own
 * style wins, and the layout stands the pieces along the street, each service's person at its door.
 */

const INFO = JSON.parse(readFileSync(join('src', 'assets', 'sheets', 'town.json'), 'utf8')) as Record<string, unknown>;
const SIDES = ['alliance', 'horde'] as const;

beforeAll(() => initTownInfo(INFO));

describe('townStyle', () => {
  it('gives every zone, for both sides, a style with all its pieces baked', () => {
    const seen = new Set<string>();
    for (const z of CONTENT.zones) for (const side of SIDES) seen.add(townStyle(CONTENT, z.id, side));
    for (const race of [...CONTENT.races.map((r) => r.id), ...CONTENT.npcRaces.map((r) => r.id)]) seen.add(RACE_STYLE[race] ?? `no style for ${race}`);
    for (const style of seen) for (const piece of TOWN_PIECES) expect(INFO[`${style}.${piece}`], `${style}.${piece}`).toBeTruthy();
  });

  it('has every banner piece in a style that is not in TOWN_BANNERS_NONE, and none in one that is', () => {
    const seen = new Set<string>(Object.values(RACE_STYLE));
    for (const z of Object.values(ZONE_STYLE)) seen.add(z);
    for (const style of seen)
      for (const piece of Object.values(TOWN_BANNER_PIECES)) {
        if (TOWN_BANNERS_NONE.has(style)) expect(INFO[`${style}.${piece}`], `${style}.${piece} is baked: take ${style} off TOWN_BANNERS_NONE`).toBeUndefined();
        else expect(INFO[`${style}.${piece}`], `${style}.${piece}`).toBeTruthy();
      }
  });

  it('maps the start zones to the race’s architecture, the wetlands dwarves’ zones to their own, and Tanaris to the goblins’', () => {
    const at = (zone: string, side: string) => townStyle(CONTENT, zone, side);
    expect(at('zone:12', 'alliance')).toBe('human');
    expect(at('zone:1', 'alliance')).toBe('dwarf');
    expect(at('zone:38', 'alliance')).toBe('dwarfWet');
    expect(at('zone:141', 'alliance')).toBe('nightelf');
    expect(at('zone:14', 'horde')).toBe('orc');
    expect(at('zone:215', 'horde')).toBe('tauren');
    expect(at('zone:85', 'horde')).toBe('abandoned');
    expect(at('zone:440', 'horde')).toBe('goblin');
    for (const z of ['zone:11', 'zone:3', 'zone:51', 'zone:47']) for (const side of SIDES) expect(at(z, side), z).toBe('dwarfWet');
  });

  it('takes the race with the most of the side’s service NPCs in the zone, and the zone’s own style over it', () => {
    const z = CONTENT.zones.find((x) => Object.keys(x.townRaces.alliance).length > 1) ?? CONTENT.zones.find((x) => Object.keys(x.townRaces.alliance).length)!;
    const top = Object.entries(z.townRaces.alliance).reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    const races = Object.fromEntries(Object.keys(RACE_STYLE).map((r) => [r, r === top ? 'picked' : 'other']));
    expect(townStyle(CONTENT, z.id, 'alliance', races, {})).toBe('picked');
    expect(townStyle(CONTENT, z.id, 'alliance', races, { [z.id]: 'own' })).toBe('own');
    expect(ZONE_STYLE).toBeTypeOf('object');
  });

  it('falls back on the side’s races for a side nobody serves, and refuses a race with no style', () => {
    const empty = CONTENT.zones.find((z) => !Object.keys(z.townRaces.horde).length);
    if (empty) expect(townStyle(CONTENT, empty.id, 'horde', Object.fromEntries(Object.keys(RACE_STYLE).map((r) => [r, 'x'])), {})).toBe('x');
    const z = CONTENT.zones.find((x) => Object.keys(x.townRaces.alliance).length)!;
    expect(() => townStyle(CONTENT, z.id, 'alliance', {}, {})).toThrow(/has no Town style/);
  });
});

describe('townLayout', () => {
  let L: ReturnType<typeof townLayout>;
  beforeAll(() => {
    L = townLayout('human');
  });

  it('stands the pieces along the street without overlapping the services, inside its length', () => {
    const services = L.stood.filter((s) => SPOT_ORDER.some((sp) => sp !== 'guild' && sp === s.piece) || s.piece === 'registrar');
    const sorted = [...services].sort((a, b) => a.x - b.x);
    sorted.forEach((s, i) => {
      expect(s.x, s.key).toBeGreaterThanOrEqual(0);
      expect(s.x + s.info.w, s.key).toBeLessThanOrEqual(L.width);
      if (i) expect(s.x, s.key).toBeGreaterThanOrEqual(sorted[i - 1].x + sorted[i - 1].info.w);
    });
    expect(L.width).toBeGreaterThan(1500);
  });

  it('hangs a shop sign on each service that carries one and puts the anvil’s face under the blacksmith’s hammer, in front of the forge’s door', () => {
    expect(L.signs.map((s) => s.key)).toEqual(SERVICE_SIGNS.map((k) => `human.${k}`));
    for (const s of L.signs) expect(s.y, s.key).toBeGreaterThan(0);
    expect(L.trainerSign!.x).toBeGreaterThan(0);
    expect(L.anvil!.x).toBeLessThan(L.spots.forge!);
    expect(L.anvil!.x).toBeGreaterThan(L.spots.forge! - 40);
    expect(L.anvil!.top).toBeLessThan(FEET);
    expect(L.stood.some((s) => s.piece === 'anvil')).toBe(true);
  });

  it('puts each service’s person at its door, left to right in the street’s order', () => {
    const xs = SPOT_ORDER.map((s) => L.spots[s]!);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(L.doorCx).toBeGreaterThan(L.spots.forge!);
    expect(L.ox).toBeGreaterThanOrEqual(0);
    expect(L.perchX2).toBeLessThan(L.perchX);
    expect(L.perch.top).toBeLessThan(FEET);
  });

  it('stands the quartermaster east of the emissary, with no building of his own, and the flight master clear of him', () => {
    expect(SPOT_ORDER.indexOf('quartermaster')).toBe(SPOT_ORDER.indexOf('emissary') + 1);
    expect(TOWN_PIECES as readonly string[]).not.toContain('quartermaster');
    for (const style of Object.keys(INFO).map((k) => k.split('.')[0]).filter((s, i, a) => a.indexOf(s) === i)) {
      const S = townLayout(style);
      expect(S.spots.quartermaster! - S.spots.emissary!, style).toBe(44);
      expect(S.spots.flight! - S.spots.quartermaster!, style).toBeGreaterThanOrEqual(40);
    }
  });
});

describe('townLayout with some pages open', () => {
  it('drops the buildings, signs, banners and people of the pages that are not open, keeping the inn and the flight master', () => {
    const full = townLayout('human');
    const part = townLayout('human', ['inn', 'forge']);
    expect(townLayout('human', ['inn', 'forge'])).toBe(part);
    expect(part).not.toBe(full);
    expect(part.spots.trainer).toBeUndefined();
    expect(part.spots.dummy).toBeUndefined();
    expect(part.spots.forge).toBeDefined();
    expect(part.spots.inn).toBeDefined();
    expect(part.spots.flight).toBeDefined();
    expect(part.stood.some((s) => s.piece === 'trainer')).toBe(false);
    expect(part.trainerSign).toBeNull();
    expect(part.stall).toBeNull();
    expect(part.furnace).not.toBeNull();
    expect(part.width).toBeLessThan(full.width);
  });

  it('keeps the inn and the flight perch alone, and the emissary’s tent for the quartermaster', () => {
    const bare = townLayout('human', []);
    expect(bare.furnace).toBeNull();
    expect(bare.anvil).toBeNull();
    expect(Object.keys(bare.spots).sort()).toEqual(['flight', 'inn']);
    const qm = townLayout('human', ['quartermaster']);
    expect(qm.spots.quartermaster).toBeDefined();
    expect(qm.spots.emissary).toBeUndefined();
    expect(qm.stood.some((s) => s.piece === 'emissary')).toBe(true);
  });
});

describe('the banners’ marks', () => {
  it('lie on the piece’s opaque pixels', () => {
    // The marks are read from the authored file (the bake copies them as they are, pixel for pixel), so the test guards the source even
    // before the store's sheets/town.json is re-baked; the pictures are the store's. The cloth is the client's baked banner now (#131),
    // so only the mark is checked: it must not float in the air (#130).
    const authored = JSON.parse(readFileSync(join('tools', 'bake-models', 'town.json'), 'utf8')) as {
      styles: Record<string, Record<string, { marks?: { banner?: number[] } }>>;
    };
    for (const key of Object.keys(INFO)) {
      const [style, pieceName] = key.split('.');
      const b = authored.styles[style]?.[pieceName]?.marks?.banner;
      if (!b) continue;
      const png = PNG.sync.read(readFileSync(join('src', 'assets', 'sheets', 'town', `${key}.png`)));
      const [x, y] = b.map(Math.round);
      const opaque = x >= 0 && x < png.width && y >= 0 && y < png.height && png.data[(y * png.width + x) * 4 + 3] > 0;
      expect(opaque, `${key} banner at ${x},${y}`).toBe(true);
    }
  });
});
