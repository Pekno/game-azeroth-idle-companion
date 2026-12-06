import { describe, expect, it } from 'vitest';
import { assertClient, buildAssets, clientErrors, itemIconName, pickVariant, type Client } from '../../src/assets/client.ts';
import { BAG_SIZES, bagFrameId } from '../../src/assets/frames.ts';
import { DEFAULT_SCENE, DRAWN } from '../../src/assets/drawn.ts';
import { REST_ICON } from '../../src/assets/types.ts';
import { CLIENT, CONTENT } from './helpers/content.ts';
import { SLOTS } from '../../src/sim/types.ts';
import { cut, edgeNine, grid, paste, rotateCw, vstack, type Rect } from '../../tools/lib/atlas.ts';
import { itemIconNames, kindPools, readTable } from '../../tools/lib/item-icons.ts';
import { PALETTE_CHARS, pixelize, type Rgba } from '../../tools/lib/pixelize.ts';
import { buildBanner, compose, COMPOSITES, cutSlice, DEFAULT_UI, mergeUiSpec, scaleAreas } from '../../tools/lib/ui-spec.ts';
import { hexToRgb, iconKey, matchZoneIcons, rgbToHsl, sceneFromIcon, sceneIssues, zoneFileNames } from '../../tools/lib/zone-scene.ts';
import { pictureSize } from '../../src/assets/types.ts';

/** w×h image whose color comes from (x, y). */
function image(w: number, h: number, color: (x: number, y: number) => [number, number, number, number?]): Rgba {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b, a = 255] = color(x, y);
      data.set([r, g, b, a], (y * w + x) * 4);
    }
  }
  return { width: w, height: h, data };
}

/** A painted-icon stand-in: diagonal gradient, a bright blade and a frame. */
const icon64 = image(64, 64, (x, y) => {
  if (x < 4 || y < 4 || x > 59 || y > 59) return [200, 180, 40];
  if (Math.abs(x - y) < 4) return [230, 230, 240];
  return [20 + x * 2, 40 + y, 120 - x];
});

describe('pixelize', () => {
  it('makes a size×size bitmap with at most `colors` palette entries', () => {
    for (const [size, colors] of [[12, 6], [16, 10], [24, 16]]) {
      const { palette, bitmap } = pixelize(icon64, { size, colors });
      expect(bitmap).toHaveLength(size);
      for (const row of bitmap) expect(row).toHaveLength(size);
      const keys = Object.keys(palette);
      expect(keys.length).toBeLessThanOrEqual(colors);
      expect(keys).not.toContain('.');
      for (const ch of keys) expect(PALETTE_CHARS).toContain(ch);
      for (const ch of bitmap.join('')) expect(palette[ch], ch).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('gives a solid image a single color', () => {
    const { palette, bitmap } = pixelize(image(40, 40, () => [10, 200, 90]), { saturation: 1 });
    expect(palette).toEqual({ a: '#0ac85a' });
    expect(new Set(bitmap.join(''))).toEqual(new Set(['a']));
  });

  it('crop removes the frame baked into the icon', () => {
    const framed = image(50, 50, (x, y) => (x < 5 || y < 5 || x > 44 || y > 44 ? [255, 0, 0] : [0, 0, 255]));
    expect(Object.values(pixelize(framed, { crop: 0.1, saturation: 1 }).palette)).toEqual(['#0000ff']);
    const uncropped = Object.values(pixelize(framed, { crop: 0, saturation: 1 }).palette);
    expect(uncropped.some((h) => parseInt(h.slice(1, 3), 16) > 200 && parseInt(h.slice(5), 16) < 60)).toBe(true);
  });

  it('keeps a faint texture\'s shape with a lower `opaque` threshold (transparent pictures)', () => {
    // A 1-px line at half alpha over 3×3 blocks: a sixth covered, dropped at the default half, kept from a fifth down.
    const line = image(12, 12, (_x, y) => (y === 4 ? [160, 100, 50, 128] : [0, 0, 0, 0]));
    const dots = (o: { opaque?: number }) => pixelize(line, { size: 4, crop: 0, transparent: true, ...o }).bitmap.join('').replace(/\./g, '').length;
    expect(dots({})).toBe(0);
    expect(dots({ opaque: 0.15 })).toBe(4);
  });

  it('blends transparent pixels over the slot background', () => {
    const { palette } = pixelize(image(8, 8, () => [255, 255, 255, 0]), { size: 4 });
    expect(Object.values(palette)).toEqual(['#05070b']);
  });

  it('is deterministic, and dithering keeps to the palette', () => {
    expect(pixelize(icon64)).toEqual(pixelize(icon64));
    const plain = pixelize(icon64, { dither: 'none' });
    const dith = pixelize(icon64, { dither: 'bayer2' });
    expect(dith.bitmap).not.toEqual(plain.bitmap);
    for (const ch of dith.bitmap.join('')) expect(dith.palette[ch]).toBeDefined();
  });

  it('keeps transparency on demand, and a non-square size', () => {
    // Left half transparent, right half red; 40×20 source.
    const half = image(40, 20, (x) => (x < 20 ? [0, 0, 0, 0] : [200, 20, 20]));
    const { palette, bitmap } = pixelize(half, { size: 8, crop: 0, saturation: 1, transparent: true });
    expect(bitmap).toHaveLength(4); // the aspect ratio is kept
    for (const row of bitmap) expect(row).toBe('....aaaa');
    expect(palette).toEqual({ a: '#c81414' });
    expect(pixelize(half, { size: 8, height: 8, crop: 0 }).bitmap).toHaveLength(8);
    expect(pixelize(half, { size: 8, crop: 0 }).bitmap[0]).not.toContain('.');
  });

  it('brightness lightens the colors, clamped at white', () => {
    const grey = image(8, 8, () => [60, 60, 60]);
    expect(pixelize(grey, { size: 4, saturation: 1, brightness: 2 }).palette).toEqual({ a: '#787878' });
    expect(pixelize(grey, { size: 4, saturation: 1, brightness: 1 }).palette).toEqual({ a: '#3c3c3c' });
    expect(pixelize(image(8, 8, () => [200, 100, 50]), { size: 4, saturation: 1, brightness: 2 }).palette).toEqual({ a: '#ffc864' });
  });

  it('rejects bad options', () => {
    expect(() => pixelize(icon64, { size: 0 })).toThrow(/size/);
    expect(() => pixelize(icon64, { colors: 99 })).toThrow(/colors/);
    expect(() => pixelize(icon64, { crop: 0.6 })).toThrow(/crop/);
    expect(() => pixelize(icon64, { brightness: 5 })).toThrow(/brightness/);
  });
});

describe('item icons from the client’s tables', () => {
  it('reads a `;` table by column name: CRLF, a quoted field, arrays kept whole, a blank last line', () => {
    const t = readTable('ID;Name;Resistances\r\n5375;"Scratching; Stick";0,0,0,0,0\r\n2589;"Linen ""Cloth""";1,2\r\n\r\n');
    expect(t.columns).toEqual(['ID', 'Name', 'Resistances']);
    expect(t.rows).toEqual([
      { ID: '5375', Name: 'Scratching; Stick', Resistances: '0,0,0,0,0' },
      { ID: '2589', Name: 'Linen "Cloth"', Resistances: '1,2' },
    ]);
    // No line end after the last row, and a short row.
    expect(readTable('ID;FilePath\n1;a\n2').rows).toEqual([{ ID: '1', FilePath: 'a' }, { ID: '2', FilePath: '' }]);
  });

  /** The client's tables, cut down: Scratching Stick's branch, Linen Cloth's, and the ways an item can lack an icon. */
  const ITEM = readTable(['ID;ClassID;IconFileDataID;MaxDurability', '5375;15;133749;0', '2589;7;132889;0', '17;4;0;0', '25;2;999;0', '35;2;136000;0'].join('\n'));
  const MANIFEST = readTable(
    [
      'ID;FilePath;FileName',
      '133749;Interface\\ICONS\\;inv_misc_branch_01.blp',
      '132889;interface\\Icons\\;INV_Fabric_Linen_01.BLP',
      '136000;Interface\\PVPFrame\\Icons\\;PVP-Banner-Emblem-1.blp',
    ].join('\n'),
  );

  it('names each item’s icon by its Item row and the manifest’s path, in the icon folder only', () => {
    const { byItem, problems } = itemIconNames(['item:5375', 'item:2589', 'item:17', 'item:25', 'item:35', 'item:404'], ITEM, MANIFEST);
    expect([...byItem]).toEqual([
      ['item:5375', 'inv_misc_branch_01'],
      ['item:2589', 'inv_fabric_linen_01'],
    ]);
    const text = problems.join('\n');
    expect(text).toMatch(/^item:17: no icon \(IconFileDataID 0\)$/m);
    expect(text).toMatch(/^item:25: icon file 999 is not in the ManifestInterfaceData table$/m);
    expect(text).toMatch(/^item:35: icon file 136000 is Interface\\PVPFrame\\Icons\\PVP-Banner-Emblem-1\.blp, not an icon$/m);
    expect(text).toMatch(/^item:404: no row in the Item table$/m);
    expect(problems).toHaveLength(4);
    expect(itemIconNames(['item:5375'], readTable('ID;Icon\n5375;1'), MANIFEST).problems).toEqual(['the Item table has no IconFileDataID column']);
  });

  it('pools by kind: the icons its items use, sorted, once each; cloth borrows junk’s', () => {
    const byItem = new Map([
      ['item:1', 'inv_sword_04'],
      ['item:2', 'inv_sword_01'],
      ['item:3', 'inv_sword_04'],
      ['item:4', 'inv_misc_bone_08'],
      ['item:5', 'inv_fabric_linen_01'],
    ]);
    const items = [
      { id: 'item:1', kind: 'sword' as const },
      { id: 'item:2', kind: 'sword' as const },
      { id: 'item:3', kind: 'sword' as const },
      { id: 'item:4', kind: 'junk' as const },
      { id: 'item:5', kind: 'junk' as const },
      { kind: 'boots' as const },
    ];
    const pools = kindPools(items, byItem);
    expect(pools.sword).toEqual(['inv_sword_01', 'inv_sword_04']);
    expect(pools.junk).toEqual(['inv_fabric_linen_01', 'inv_misc_bone_08']);
    expect(pools.cloth).toEqual(pools.junk);
    expect(pools.boots).toBeUndefined();
    expect(kindPools(items, byItem, {}).cloth).toBeUndefined();
  });
});

/** The client's pictures as the game has them (src/assets/client.json), checked. */
const CLIENT_OK: Client = assertClient(CLIENT);

/** The client's pictures with some sections replaced: a client.json the pixelizer could write. */
const clientWith = (over: Record<string, unknown>): unknown => ({ ...CLIENT_OK, ...over });

describe('the client’s pictures', () => {
  const px = { palette: { a: '#101010', b: '#f0f0f0' }, bitmap: ['ab', 'ba'] };

  it('are checked once, then each section goes where the game looks for it, the drawn art beside them', () => {
    const client = assertClient(clientWith({ icons: { ...CLIENT_OK.icons, inv_test: px }, kinds: { ...CLIENT_OK.kinds, sword: ['inv_test'] } }));
    const assets = buildAssets(DRAWN, client);
    expect(assets.itemIcons.inv_test).toBe(px);
    expect(assets.itemPools.sword).toEqual(['inv_test']);
    expect(assets.itemPools.boots).toBe(CLIENT_OK.kinds.boots);
    expect(assets.itemIconOf).toBe(client.items);
    expect(assets.achievementIconOf).toBe(client.achievements);
    expect(assets.heroes).toBe(DRAWN.heroes);
    expect(assets.uiOverrides).toBe(client.ui);
  });

  it('reports every broken field', () => {
    const errors = clientErrors(
      clientWith({
        id: 'left-over',
        icons: {
          ok: px,
          x: { palette: { a: '#101010', '.': '#000000' }, bitmap: ['aa', 'a'] },
          y: { palette: { a: 'red' }, bitmap: ['az'] },
        },
        items: { 'item:1': 'nope', 'item:2': 7, 'item:3': 'ok' },
        achievements: { 'ach:1': 'nope', 'ach:2': 7, 'ach:3': 'ok' },
        kinds: { banjo: ['ok'], ring: [], sword: ['nope', 'ok'], helm: ['ok'] },
      }),
    ).join('\n');
    expect(errors).toMatch(/^id: unknown section/m);
    expect(errors).toMatch(/icons\.x\.palette: bad key "\."/);
    expect(errors).toMatch(/icons\.x\.bitmap: rows must all have the same length/);
    expect(errors).toMatch(/icons\.y\.palette\.a: expected a #rrggbb color/);
    expect(errors).toMatch(/icons\.y\.bitmap: chars not in the palette: z/);
    expect(errors).toMatch(/^items\.item:1: unknown icon "nope"$/m);
    expect(errors).toMatch(/^items\.item:2: expected an icon name$/m);
    expect(errors).not.toMatch(/items\.item:3/);
    expect(errors).toMatch(/^achievements\.ach:1: unknown icon "nope"$/m);
    expect(errors).toMatch(/^achievements\.ach:2: expected an icon name$/m);
    expect(errors).not.toMatch(/achievements\.ach:3/);
    expect(errors).toMatch(/kinds\.banjo: unknown item kind/);
    expect(errors).toMatch(/kinds\.ring: expected a non-empty list of icon names/);
    expect(errors).toMatch(/^kinds\.sword\[0\]: unknown icon "nope"$/m);
    expect(errors).not.toMatch(/kinds\.sword\[1\]|kinds\.helm/);
    expect(errors).toMatch(/^kinds: no pool for .*\baxe\b/m);
    expect(clientErrors(null)).toEqual(['client: expected an object']);
    expect(() => assertClient({})).toThrow(/Invalid client pictures[\s\S]*icons: expected an object[\s\S]*items: expected an object[\s\S]*achievements: expected an object[\s\S]*kinds: expected an object[\s\S]*scenes: expected an object/);
  });

  it('must have every class, race face (both genders), side and spell of the game', () => {
    const drop = <T extends object>(o: T, k: string): T => Object.fromEntries(Object.entries(o).filter(([id]) => id !== k)) as T;
    const errors = clientErrors(
      clientWith({
        classes: drop(CLIENT_OK.classes, 'Mage'),
        racesF: drop(CLIENT_OK.racesF, 'troll'),
        crests: drop(CLIENT_OK.crests, 'horde'),
        factions: drop(CLIENT_OK.factions, 'alliance'),
        spells: drop(CLIENT_OK.spells, REST_ICON),
      }),
    ).join('\n');
    expect(errors).toMatch(/^classes: no picture for the class Mage$/m);
    expect(errors).toMatch(/^racesF: no picture for the race troll$/m);
    expect(errors).toMatch(/^crests: no picture for the faction horde$/m);
    expect(errors).toMatch(/^factions: no picture for the faction alliance$/m);
    expect(errors).toMatch(/^spells: no picture for the spell icon inv_misc_fork&knife$/m);
    expect(clientErrors(CLIENT)).toEqual([]);
  });

  it('an item always gets the same pool icon, and names spread over the pool', () => {
    expect(pickVariant('Lame du chacal', 8)).toBe(pickVariant('Lame du chacal', 8));
    const used = new Set(Array.from({ length: 200 }, (_, i) => pickVariant(`Objet ${i}`, 8)));
    expect(used.size).toBe(8);
  });

  it('a world item shows its own icon; one with no id, its kind’s pool picked by its name; an unknown id throws', () => {
    const a = buildAssets(DRAWN, CLIENT_OK);
    // The id wins over the kind: Scratching Stick is a branch, whatever its kind's pool holds.
    expect(itemIconName(a, { id: 'item:5375', kind: 'sword', name: 'Scratching Stick' })).toBe('inv_misc_branch_01');
    const blade = { kind: 'sword' as const, name: 'Lame du chacal' };
    const pool = a.itemPools.sword;
    expect(itemIconName(a, blade)).toBe(pool[pickVariant(blade.name, pool.length)]);
    expect(itemIconName(a, { ...blade })).toBe(itemIconName(a, blade));
    expect(() => itemIconName(a, { id: 'item:999999', kind: 'sword', name: 'Lame perdue' })).toThrow(/item:999999 \(Lame perdue\)/);
  });
});

describe('interface textures', () => {
  /** 128×128 atlas of 64-px cells, each cell its own color. */
  const atlas = image(128, 128, (x, y) => [x < 64 ? 40 : 200, y < 64 ? 40 : 200, 90]);

  it('cuts rectangles and stacks parts', () => {
    const c = cut(atlas, [64, 0, 64, 64]);
    expect([c.width, c.height, ...c.data.slice(0, 3)]).toEqual([64, 64, 200, 40, 90]);
    const st = vstack([cut(atlas, [0, 0, 10, 3]), cut(atlas, [0, 64, 10, 2])]);
    expect([st.width, st.height]).toEqual([10, 5]);
    expect(st.data[4 * 10 * 3 + 1]).toBe(200);
    expect(cutSlice(atlas, { file: 'a.png', rect: [100, 100, 64, 64] })).toMatch(/outside the 128×128/);
  });

  it('a ui.json picks other cells, adds slices, drops entries and reports bad ones', () => {
    const { spec, errors } = mergeUiSpec({
      races: { gnome: { cell: [2, 2] }, humain: null },
      classes: { Mage: { file: 'x.png', rect: [0, 0, 32, 32], size: 12 } },
      ui: { dice: { cell: [1, 0] } },
    });
    expect(errors).toEqual([]);
    expect(spec.races.gnome.rect).toEqual([128, 128, 64, 64]);
    expect(spec.races.gnome.file).toBe(DEFAULT_UI.races.gnome.file);
    expect(spec.races.humain).toBeUndefined();
    expect(spec.classes.Mage).toMatchObject({ file: 'x.png', size: 12, crop: 0.1 });
    expect(spec.ui.dice.rect).toEqual([32, 0, 32, 32]);
    expect(spec.banners).toEqual(DEFAULT_UI.banners);
    expect(spec.frames).toEqual(DEFAULT_UI.frames);
    // Heroines' faces sit two rows below the same race's face.
    expect(DEFAULT_UI.racesF.nain.rect).toEqual([64, 128, 64, 64]);
    // Every UI icon of the spec is the client's own and is in client.json. The roles are cells of the finder's strip.
    expect(Object.keys(CLIENT_OK.ui).sort()).toEqual(Object.keys(DEFAULT_UI.ui).sort());
    expect(DEFAULT_UI.ui.tank).toMatchObject({ file: 'lfgframe/lfgrole.png', rect: [32, 0, 16, 16] });
    const more = mergeUiSpec({ racesF: { troll: { cell: [3, 3] } }, banners: { horde: null, alliance: { size: 12 } }, frames: { partyFrame: { size: 40 } } }).spec;
    expect(more.racesF.troll.rect).toEqual([192, 192, 64, 64]);
    expect(more.banners.horde).toBeUndefined();
    expect(more.banners.alliance).toMatchObject({ size: 12, rect: DEFAULT_UI.banners.alliance.rect });
    expect(more.frames.partyFrame).toMatchObject({ size: 40, areas: DEFAULT_UI.frames.partyFrame.areas });
    const bad = mergeUiSpec({
      zones: {}, races: { nain: { rect: [0, 0] } }, classes: { Barde: { cell: [0, 0] } }, frames: { focusFrame: { size: 40 } },
    }).errors.join('\n');
    expect(bad).toMatch(/ui\.zones: unknown section/);
    expect(bad).toMatch(/ui\.races\.nain: expected/);
    expect(bad).toMatch(/ui\.classes\.Barde\.cell: no default texture/);
    expect(bad).toMatch(/ui\.frames\.focusFrame: no default/);
  });

  it('scales a frame\'s areas to its pixelized size', () => {
    const f = { file: 'f.png', rect: [10, 20, 100, 50] as const, areas: { hp: [60, 30, 40, 10] as const } };
    expect(scaleAreas(f, 50, 25)).toEqual({ hp: [25, 5, 20, 5] });
  });

  it('rebuilds the banner with one slot per entry', () => {
    // A 10-px wide banner: head rows 0-6, repeated rows 6-12, tail rows 12-20.
    const tex = image(10, 20, (_, y) => [y * 10, 0, 0]);
    const b = { file: 'b.png', rect: [0, 0, 10, 20] as const, head: [0, 6] as const, repeat: [6, 12] as const, tail: [12, 20] as const, slot: { x: 5, side: 4, head: 3, repeat: 3, tail: 3 } };
    const r = buildBanner(tex, b, 5);
    if (typeof r === 'string') throw new Error(r);
    expect(r.img.height).toBe(6 + 3 * 6 + 8);
    expect(r.slots.map((s) => s[1] + 2)).toEqual([3, 9, 15, 21, 27]);
    expect(r.slots[0]).toEqual([3, 1, 4, 4]);
    expect(r.img.data[4 * 10 * 6]).toBe(60); // the first repeat starts with source row 6
    expect(buildBanner(tex, b, 1)).toMatch(/at least 2 slots/);
    expect(buildBanner(tex, { ...b, tail: [12, 30] }, 3)).toMatch(/outside/);
  });

  it('the client’s pictures carry class, race, faction, UI and art pictures', () => {
    const px = { palette: { a: '#101010' }, bitmap: ['a.', '.a'] };
    const C = CLIENT_OK;
    const client = assertClient(
      clientWith({
        classes: { ...C.classes, Mage: px }, races: { ...C.races, nain: px }, racesF: { ...C.racesF, nain: px }, factions: { ...C.factions, horde: px },
        crests: { ...C.crests, horde: px }, ui: { ...C.ui, dice: px },
        art: { ...C.art, 'banner:horde': { ...px, slots: [[0, 0, 1, 1]] }, playerFrame: { ...px, areas: { hp: [0, 1, 2, 1] } } },
      }),
    );
    const assets = buildAssets(DRAWN, client);
    expect(assets.classIcons.Mage).toBe(px);
    expect(assets.raceIcons.nain).toBe(px);
    expect(assets.raceIconsF.nain).toBe(px);
    expect(assets.factionIcons.horde).toBe(px);
    // Each side has its own crest.
    expect(assets.crests.horde).toBe(px);
    expect(assets.crests.alliance).toBe(C.crests.alliance);
    expect(assets.uiOverrides.dice).toBe(px);
    expect(assets.art['banner:horde'].slots).toEqual([[0, 0, 1, 1]]);
    expect(assets.art.playerFrame.areas).toEqual({ hp: [0, 1, 2, 1] });
    const bad = clientErrors(
      clientWith({ races: [], art: { 'banner:horde': { ...px, slots: [[0, 0, 1]] }, playerFrame: { ...px, areas: { hp: [0, 1] } } }, ui: { dice: { palette: {}, bitmap: ['z'] } } }),
    ).join('\n');
    expect(bad).toMatch(/^races: expected an object/m);
    expect(bad).toMatch(/art\.banner:horde\.slots: expected a list/);
    expect(bad).toMatch(/art\.playerFrame\.areas: expected a list/);
    expect(bad).toMatch(/ui\.dice\.bitmap: chars not in the palette: z/);
  });
});

describe('main menu bar and spell icons', () => {
  it('the spec holds the rest spell’s icon alone: the class spells’ come from the world', () => {
    // A renamed rest spell must take its icon along.
    expect(DEFAULT_UI.spells).toEqual({ [CONTENT.restAbility.name]: REST_ICON });
  });

  it('lays the 12 slots 14 pixels apart, before the page arrows, and has a button for every micro menu entry', () => {
    const A = scaleAreas(DEFAULT_UI.bar.actionBar, 184, 16);
    const xs = Array.from({ length: 12 }, (_, i) => A[`slot${i + 1}`][0]);
    expect(xs.slice(1).map((x, i) => x - xs[i])).toEqual(Array(11).fill(14));
    expect(A.slot12[0] + A.slot12[2]).toBeLessThanOrEqual(A.pageUp[0]);
    // The XP bar spans the action bar and the panel under the micro menu and the bag strip: 184 + 151 pixels, 25 bubbles of 40 texels (13⅓ pixels).
    const [x, y, w, h] = scaleAreas(DEFAULT_UI.bar.xpBar, 335, 6).fill;
    expect(x >= 0 && y >= 0 && x + w <= 335 && y + h <= 6).toBe(true);
    const sizes = ['actionBar', 'microBar'].map((id) => DEFAULT_UI.bar[id].size ?? 0);
    expect(sizes).toEqual([184, 151]);
    expect(sizes.reduce((a, b) => a + b)).toBe(DEFAULT_UI.bar.xpBar.size);
    // The panel is wide enough for the ten buttons (273 texels, 91 pixels) and the bag strip (60 pixels) laid on its right part: no scene shows through.
    expect(DEFAULT_UI.bar.microBar.size).toBe(91 + (DEFAULT_UI.bar.bagStrip.size ?? 0));
    expect(DEFAULT_UI.bar.xpBar.rect[2]).toBe(806 + 5 * 40);
    for (const id of ['wChar', 'wSpell', 'wQuest', 'wGuild', 'wLfg', 'wAch', 'wMap', 'wHelp', 'menu', 'wTalent']) expect(DEFAULT_UI.bar[`micro:${id}`], id).toBeDefined();
    expect(DEFAULT_UI.bar['micro:wBag'], 'the backpack left the micro menu for the bag strip').toBeUndefined();
    expect(DEFAULT_UI.bar['micro:wChar'].areas.portrait).toBeDefined();
  });

  it('the bag strip has the four bags’ wells and the backpack’s, in order, 32 texels apart, the backpack’s the larger', () => {
    const strip = DEFAULT_UI.bar.bagStrip;
    const A = strip.areas;
    expect(strip.areas.slot1[0] + 32).toBe(A.slot2[0]);
    expect([A.slot2[0] - A.slot1[0], A.slot3[0] - A.slot2[0], A.slot4[0] - A.slot3[0]]).toEqual([32, 32, 32]);
    expect(A.pack[0]).toBeGreaterThan(A.slot4[0] + A.slot4[2]);
    expect(A.pack[2]).toBeGreaterThan(A.slot4[2]);
    // Every area is inside the strip's rectangle.
    const [rx, ry, rw, rh] = strip.rect;
    for (const [k, [ax, ay, aw, ah]] of Object.entries(A)) expect(ax >= rx && ay >= ry && ax + aw <= rx + rw && ay + ah <= ry + rh, k).toBe(true);
  });

  it('the XP strip and the micro panel are composed from the bar atlas: the strip’s middle repeated at its 40-texel tick spacing, the panel with its plain middle repeated, wide enough for the micro buttons and the bag strip', () => {
    const xp = COMPOSITES['mainmenubar/xpbar-wide.png'];
    // The first part is the strip's left end, then six units of 40 texels one after the other, then the rest of the strip.
    expect(xp.map((p) => p[1])).toEqual([0, 63, 103, 143, 183, 223, 263, 303]);
    expect(xp.at(-1)![3]![2] + 303).toBe(1006);
    const panel = COMPOSITES['mainmenubar/microbar-wide.png'];
    expect(panel.map((p) => p[3]![2]).reduce((a, b) => a + b)).toBe(DEFAULT_UI.bar.microBar.rect[2]);
  });

  it('a ui.json repoints bar pieces, adds a faction\'s end cap, swaps or drops spell icons, and reports bad entries', () => {
    const { spec, errors } = mergeUiSpec({
      bar: { 'micro:wAch': { file: 'buttons/ui-microbutton-ej-up.png' }, 'endcap:alliance': { file: 'mainmenubar/gryphon.png', rect: [0, 0, 120, 70], size: 36 }, pageUp: null },
      spells: { 'Boule de feu': 'spell_fire_fireball02', Charge: null },
    });
    expect(errors).toEqual([]);
    expect(spec.bar['micro:wAch']).toMatchObject({ file: 'buttons/ui-microbutton-ej-up.png', rect: [0, 23, 32, 41], size: 10, height: 13 });
    // A new piece starts transparent, uncropped and without areas.
    expect(spec.bar['endcap:alliance']).toMatchObject({ size: 36, transparent: true, crop: 0, areas: {} });
    expect(spec.bar.pageUp).toBeUndefined();
    expect(spec.spells['Boule de feu']).toBe('spell_fire_fireball02');
    expect(spec.spells.Charge).toBeUndefined();
    expect(DEFAULT_UI.spells['Manger et boire']).toBe(REST_ICON);
    const bad = mergeUiSpec({ bar: { focusBar: { size: 4 }, xpBar: { rect: [0, 0] } }, spells: { Charge: 3, Sprint: '' } }).errors.join('\n');
    expect(bad).toMatch(/ui\.bar\.focusBar: no default, give every field/);
    expect(bad).toMatch(/ui\.bar\.xpBar\.rect: expected \[x, y, w, h\]/);
    expect(bad).toMatch(/ui\.spells\.Charge: expected an icon file name or null/);
    expect(bad).toMatch(/ui\.spells\.Sprint: expected an icon file name or null/);
  });

  it('the client’s pictures carry spell icons by icon name', () => {
    const px = { palette: { a: '#101010' }, bitmap: ['a.', '.a'] };
    const client = assertClient(clientWith({ spells: { ...CLIENT_OK.spells, spell_fire_flamebolt: px } }));
    expect(buildAssets(DRAWN, client).spellIcons.spell_fire_flamebolt).toBe(px);
    const bad = clientErrors(clientWith({ spells: { ...CLIENT_OK.spells, spell_fire_flamebolt: { palette: {}, bitmap: ['z'] } } })).join('\n');
    expect(bad).toMatch(/spells\.spell_fire_flamebolt\.bitmap: chars not in the palette: z/);
  });

  it('the client’s fonts: every one the game writes with, each a font file in base64', () => {
    expect(buildAssets(DRAWN, CLIENT_OK).fonts).toBe(CLIENT_OK.fonts);
    const { morpheus: _, ...noMorpheus } = CLIENT_OK.fonts;
    const bad = clientErrors(clientWith({ fonts: { ...noMorpheus, friz: 'iVBORw0KGgo=', arialn: 'AAEAAA', comic: CLIENT_OK.fonts.friz } })).join('\n');
    expect(bad).toMatch(/^fonts\.friz: expected a TrueType or OpenType file in base64$/m);
    expect(bad).toMatch(/^fonts\.arialn: expected a TrueType or OpenType file in base64$/m);
    expect(bad).toMatch(/^fonts\.comic: unknown font$/m);
    expect(bad).toMatch(/^fonts: no file for the font morpheus$/m);
    expect(clientErrors(clientWith({ fonts: undefined }))).toEqual(['fonts: expected an object']);
  });

  it('a ui.json repoints or drops a font, and reports bad entries', () => {
    const { spec, errors } = mergeUiSpec({ fonts: { friz: 'fonts/frizqt___cyr.ttf', arialn: null } });
    expect(errors).toEqual([]);
    expect(spec.fonts).toEqual({ friz: 'fonts/frizqt___cyr.ttf', morpheus: 'fonts/morpheus.ttf', skurri: 'fonts/skurri.ttf' });
    expect(DEFAULT_UI.fonts.friz).toBe('fonts/frizqt__.ttf');
    const bad = mergeUiSpec({ fonts: { friz: 3, morpheus: '' } }).errors.join('\n');
    expect(bad).toMatch(/ui\.fonts\.friz: expected a font file or null/);
    expect(bad).toMatch(/ui\.fonts\.morpheus: expected a font file or null/);
    expect(mergeUiSpec({ fonts: 'friz' }).errors).toEqual(['ui.fonts: expected an object']);
  });
});

describe('quest log', () => {
  const Q = DEFAULT_UI.quest;

  it('puts textures drawn in parts together, each part over the ones before', () => {
    const a = image(4, 2, () => [10, 10, 10]);
    const b = image(2, 2, () => [20, 20, 20, 0]);
    const p = paste([[a, 0, 0], [b, 3, 1]]);
    expect([p.width, p.height]).toEqual([5, 3]);
    const px = (x: number, y: number) => [...p.data.subarray((y * 5 + x) * 4, (y * 5 + x) * 4 + 4)];
    expect(px(0, 0)).toEqual([10, 10, 10, 255]);
    // A transparent part still replaces what lies under it (the sort tab's rounded end over its middle).
    expect(px(3, 1)).toEqual([20, 20, 20, 0]);
    expect(px(4, 0)).toEqual([0, 0, 0, 0]);
    expect(px(0, 2)).toEqual([0, 0, 0, 0]);
    const read = (f: string) => (f === 'a.png' ? a : `missing ${f}`);
    expect(compose([['a.png', 0, 0], ['a.png', 4, 0]], read)).toMatchObject({ width: 8, height: 2 });
    expect(compose([['a.png', 0, 0], ['b.png', 4, 0]], read)).toBe('missing b.png');
    // The quest log's quarters make up the client's 384×512 frame, which holds the spec's rectangle.
    const sizes: Record<string, [number, number]> = { topleft: [256, 256], topright: [128, 256], botleft: [256, 256], botright: [128, 256] };
    const frame = compose(COMPOSITES[Q.questLog.file], (f) => image(...sizes[/-(\w+)\.png$/.exec(f)![1]], () => [0, 0, 0]));
    if (typeof frame === 'string') throw new Error(frame);
    expect([frame.width, frame.height]).toEqual([384, 512]);
    expect(cutSlice(frame, Q.questLog)).not.toBeTypeOf('string');
    // Pieces of an atlas (a source rectangle) are layered: a later piece's transparent pixels keep what lies under them.
    const atlas = image(4, 2, (x) => (x < 2 ? [200, 0, 0] : [0, 0, 200, x === 3 ? 0 : 255]));
    const both = compose([['a.png', 0, 0, [0, 0, 2, 2]], ['a.png', 1, 0, [2, 0, 2, 2]]], () => atlas);
    if (typeof both === 'string') throw new Error(both);
    expect([both.width, both.height]).toEqual([3, 2]);
    expect([...both.data.subarray(4, 8)]).toEqual([0, 0, 200, 255]);
    expect([...both.data.subarray(8, 12)]).toEqual([0, 0, 0, 0]);
    expect(compose([['a.png', 0, 0, [3, 0, 2, 2]]], () => atlas)).toMatch(/outside/);
    // The durability figure, from the client's atlas: its pieces fit in it, and the spec cuts the whole figure.
    const fig = compose(COMPOSITES[DEFAULT_UI.widgets.durabilityFigure.file], () => image(128, 128, () => [128, 128, 128]));
    if (typeof fig === 'string') throw new Error(fig);
    expect([fig.width, fig.height]).toEqual([71, 81]);
    expect(cutSlice(fig, DEFAULT_UI.widgets.durabilityFigure)).not.toBeTypeOf('string');
  });

  it('puts the quest giver\'s dialog together like the quest log, its parchment, scroll well and wells inside it', () => {
    // Its quarters (the bottom ones with the button wells) make the client's 384×512 frame, which holds the spec's rectangle.
    const sizes: Record<string, [number, number]> = { topleft: [256, 256], topright: [128, 256], 'botleft-buttons': [256, 256], 'botright-buttons': [128, 256] };
    const parts = COMPOSITES[Q.questFrame.file];
    expect(parts.map(([, x, y]) => [x, y])).toEqual([[0, 0], [256, 0], [0, 256], [256, 256]]);
    const frame = compose(parts, (f) => image(...sizes[/questdetails-([\w-]+)\.png$/.exec(f)![1]], () => [0, 0, 0]));
    if (typeof frame === 'string') throw new Error(frame);
    expect([frame.width, frame.height]).toEqual([384, 512]);
    expect(cutSlice(frame, Q.questFrame)).not.toBeTypeOf('string');
    // The quest log's size, its ring, title and close box where the quest log has them.
    const f = Q.questFrame;
    expect([f.rect, f.size]).toEqual([Q.questLog.rect, Q.questLog.size]);
    for (const k of ['portrait', 'title', 'close']) expect(f.areas[k], k).toEqual(Q.questLog.areas[k]);
    const W = f.size!;
    const H = Math.round((f.rect[3] * W) / f.rect[2]);
    const A = scaleAreas(f, W, H);
    for (const [k, [x, y, w, h]] of Object.entries(A)) expect(x >= 0 && y >= 0 && x + w <= W && y + h <= H, k).toBe(true);
    // The scroll well right of the parchment, as tall as it at least; the three wells under both, side by side.
    expect(A.detailBar[0]).toBeGreaterThanOrEqual(A.detail[0] + A.detail[2]);
    expect(A.detailBar[1]).toBeLessThanOrEqual(A.detail[1]);
    expect(A.detailBar[1] + A.detailBar[3]).toBeGreaterThanOrEqual(A.detail[1] + A.detail[3]);
    for (const k of ['button1', 'button2', 'button3']) expect(A[k][1], k).toBeGreaterThanOrEqual(A.detailBar[1] + A.detailBar[3]);
    expect(A.button2[0]).toBeGreaterThanOrEqual(A.button1[0] + A.button1[2]);
    expect(A.button3[0]).toBeGreaterThanOrEqual(A.button2[0] + A.button2[2]);
    // The divider keeps its faint ornament (a lower threshold), and the pick's glow covers a reward's icon and name.
    expect(Q.questBreak).toMatchObject({ file: 'questframe/ui-horizontalbreak.png', transparent: true, opaque: 0.2 });
    expect(Q.questPick).toMatchObject({ file: 'questframe/ui-questitemhighlight.png', size: 49 });
  });

  it('cuts every piece and control at 3 texture pixels per pixel, with the areas inside the frame', () => {
    // The frame's density: at FRAME_K screen pixels per pixel, the window shows at the game's own size.
    // The reward's icon is an item icon, pixelized like one. The small controls beside text are finer (4 texture
    // pixels per pixel), the checkbox's 22 pixels make 7, and a slot's glow is the slot's size.
    // Pictures that stand for an icon (the rings' pictures, the ready check, the empty slots) are an item slot's
    // size, the bars stretched along a row are a few pixels tall, the durability figure is a HUD badge (18 pixels wide),
    // the cursor is about the game's (12 pixels wide, its fingertip at the top left), and the minimap's clock plate is at
    // the minimap's density (2 texture pixels a pixel).
    // The honor ranks' badges are the 16 units of the client's honor frame (6 pixels from a 32-pixel texture).
    const W_ = DEFAULT_UI.widgets;
    const GLUE_FINE = ['gluePanelButton', 'gluePanelButtonDown', 'gluePanelButtonOff', 'gluePanelButtonHi', 'glueBigButton', 'glueBigButtonDown', 'glueBigButtonHi', 'glueBigButtonGlow', 'glueEditBox'];
    const FINE = ['dialogHeader', 'dropDown', 'inputBox', 'barBorder', ...GLUE_FINE];
    const OWN = ['checkBox', 'checkBoxCheck', 'checkBoxCheckOff', 'checkBoxHighlight', 'slotHighlight', 'slotChecked', 'debuffBorder', 'comboShine', 'stanceBarMiddle', 'stanceBarEnds', 'stanceWell', 'lfgPortrait', 'guildPortrait', 'lootSkull', 'rowHighlight', 'readyYes', 'readyWait', 'barFill', 'durabilityFigure', 'cursor', 'minimapClock', 'minimapBorder', 'bagSlotEmpty', 'glueCheckBox', 'glueCheckBoxCheck', 'glueCheckBoxDown', 'glueCheckBoxHi', 'charSelectHi', 'wowLogo', 'glueTooltipBg', 'menuBg', 'menuHighlight'];
    for (const [id, s] of [...Object.entries(Q), ...Object.entries(W_)]) {
      if (!s.file.startsWith('icons/') && !OWN.includes(id) && !id.startsWith('slot:') && !id.startsWith('achf:') && !id.startsWith('lfgd:') && !id.startsWith('cal:') && !id.startsWith('pvpRank:') && !id.startsWith('bgPoi:')) expect(s.size! * (FINE.includes(id) ? 4 : 3), id).toBe(s.rect[2]);
    }
    // The guild calendar's pieces are stretched over a day cell: each is a cell's width (15 pixels), whatever its texture's.
    const cal = Object.entries(W_).filter(([id]) => id.startsWith('cal:'));
    expect(cal.map(([id]) => id)).toEqual(expect.arrayContaining(['cal:day0', 'cal:day3', 'cal:week1', 'cal:today', 'cal:sel', 'cal:raid:249', 'cal:raid:533']));
    for (const [id, s] of cal) expect(s.size, id).toBe(15);
    // The achievements window's pieces (ach() in ui-spec.ts): 3 texture pixels per pixel, the small ones 2 and the big
    // backgrounds and the thin border 4, always a whole number of texture pixels in each pixel (the glows and the
    // sparkles of other folders aside).
    const ACH = Object.entries(W_).filter(([id]) => id.startsWith('achf:'));
    expect(ACH.length).toBe(33);
    for (const [id, s] of ACH) {
      if (s.file.startsWith('achievementframe/')) expect([2, 3, 4].map((k) => s.size! * k), id).toContain(s.rect[2]);
    }
    // The dungeon ready dialog's pictures (lfgd:) are at the dialog's own density (tools/lib/ui-spec.ts LFGD), not the windows'.
    // The pieces the page adds (glows, the watermark) stay opaque; the others keep their see-through.
    for (const id of ['achf:rowHi', 'achf:catHi', 'achf:alertGlow', 'achf:shine', 'achf:star', 'achf:glowStar', 'achf:watermark']) expect(W_[id].transparent, id).toBe(false);
    expect([W_['achf:plaque'].rect, W_['achf:alert'].rect.slice(2)]).toEqual([[2, 11, 510, 90], [309, 87]]);
    expect([W_.checkBox.rect[2], W_.checkBox.size]).toEqual([22, 7]);
    // The glue checkbox's 16 texture pixels make 8, the logo is at 2 texture pixels a pixel, the pressed arrow like the arrow.
    expect([W_.glueCheckBox.rect[2], W_.glueCheckBox.size, W_.wowLogo.rect[2] / W_.wowLogo.size!]).toEqual([16, 8, 2]);
    // The glows the page adds stay opaque.
    for (const id of ['gluePanelButtonHi', 'glueBigButtonHi', 'glueBigButtonGlow', 'glueCheckBoxHi', 'charSelectHi']) expect(W_[id].transparent, id).toBe(false);
    expect(W_.slotHighlight.size).toBe(DEFAULT_UI.bag.bagFrame.areas.slot1[2] / 3);
    expect([W_.cursor.rect.slice(0, 2), W_.cursor.size]).toEqual([[0, 0], 12]);
    expect(W_.minimapClock.size! * 2).toBe(W_.minimapClock.rect[2]);
    expect(W_.minimapBorder.size! * 2).toBe(W_.minimapBorder.rect[2]);
    // A pressed or greyed control is cut like the control it stands in for, so they swap in place.
    // The merchant's label plate (3-sliced behind a good's name and price).
    expect(W_.merchantLabel.size).toBe(36);
    for (const [base, variants] of [
      ['panelButton', ['panelButtonDown', 'panelButtonOff']], ['closeButton', ['closeButtonDown']], ['minusButton', ['plusButton']],
      ['scrollUp', ['scrollUpOff', 'scrollDown', 'scrollDownOff']], ['checkBox', ['checkBoxCheck', 'checkBoxCheckOff', 'checkBoxHighlight']],
      ['dialogButton', ['dialogButtonDown', 'dialogButtonOff']], ['slotHighlight', ['slotChecked']],
      ['frameTab', ['frameTabOn']], ['topTab', ['topTabOn']], ['readyYes', ['readyWait']],
      // The glue screens' controls swap in place too: every state of a button shares its rect (the big button's glows too).
      ['gluePanelButton', ['gluePanelButtonDown', 'gluePanelButtonOff', 'gluePanelButtonHi']], ['glueBigButton', ['glueBigButtonDown', 'glueBigButtonHi', 'glueBigButtonGlow']],
      ['glueCheckBox', ['glueCheckBoxCheck', 'glueCheckBoxDown', 'glueCheckBoxHi']], ['rotateRight', ['rotateRightDown']],
    ] as const) {
      for (const v of variants) expect([W_[v].rect, W_[v].size], v).toEqual([W_[base].rect, W_[base].size]);
    }
    const f = Q.questLog;
    const W = f.size!;
    const H = Math.round((f.rect[3] * W) / f.rect[2]);
    const A = scaleAreas(f, W, H);
    for (const [k, [x, y, w, h]] of Object.entries(A)) expect(x >= 0 && y >= 0 && x + w <= W && y + h <= H, k).toBe(true);
    // Each scroll bar's well lies right of its part, as tall as it at least.
    for (const [part, bar] of [['list', 'listBar'], ['detail', 'detailBar']]) {
      expect(A[bar][0]).toBeGreaterThanOrEqual(A[part][0] + A[part][2]);
      expect(A[bar][1]).toBeLessThanOrEqual(A[part][1]);
      expect(A[bar][1] + A[bar][3]).toBeGreaterThanOrEqual(A[part][1] + A[part][3]);
    }
    // The book fills the ring.
    expect(Q.questBook.size).toBe(A.portrait[2]);
  });

  it('a ui.json tunes, adds or drops quest pieces and controls, and reports bad entries', () => {
    const { spec, errors } = mergeUiSpec({
      quest: { questLog: { colors: 16 }, questHighlight: null, questScroll: { file: 'questframe/x.png', rect: [0, 0, 18, 18], size: 6 } },
      widgets: { scrollKnob: { colors: 6 }, radioButton: { file: 'buttons/ui-radiobutton.png', rect: [0, 0, 16, 16], size: 4 } },
    });
    expect(errors).toEqual([]);
    expect(spec.quest.questLog).toMatchObject({ colors: 16, size: 117, areas: Q.questLog.areas });
    expect(spec.quest.questHighlight).toBeUndefined();
    expect(spec.quest.questScroll).toMatchObject({ transparent: true, crop: 0, areas: {} });
    expect(spec.widgets.scrollKnob).toMatchObject({ colors: 6, rect: DEFAULT_UI.widgets.scrollKnob.rect });
    expect(spec.widgets.radioButton).toMatchObject({ size: 4, transparent: true, crop: 0, areas: {} });
    const bad = mergeUiSpec({ quest: { questFoo: { size: 4 } }, widgets: { scrollUp: { rect: [0, 0] } } }).errors.join('\n');
    expect(bad).toMatch(/ui\.quest\.questFoo: no default, give every field/);
    expect(bad).toMatch(/ui\.widgets\.scrollUp\.rect: expected \[x, y, w, h\]/);
  });
});

describe('backdrops and the bag', () => {
  const at = (img: Rgba, x: number, y: number) => [...img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];

  it('turns a picture a quarter turn clockwise', () => {
    const img = image(3, 2, (x, y) => [x * 10 + y, 0, 0]);
    const r = rotateCw(img);
    expect([r.width, r.height]).toEqual([2, 3]);
    // The left column (0 over 1) becomes the top row, its bottom pixel on the left; the right one the bottom row.
    expect([at(r, 0, 0)[0], at(r, 1, 0)[0]]).toEqual([1, 0]);
    expect([at(r, 0, 2)[0], at(r, 1, 2)[0]]).toEqual([21, 20]);
  });

  it('puts a backdrop edge file around an empty middle, the top and bottom edges turned outward', () => {
    // 8 cells of 4, red telling them apart; in each, green on its left column and blue on its right one.
    const c = 4;
    const strip = image(8 * c, c, (x) => [Math.floor(x / c) * 20, x % c === 0 ? 255 : 0, x % c === c - 1 ? 255 : 0]);
    const nine = edgeNine(strip);
    if (typeof nine === 'string') throw new Error(nine);
    expect([nine.width, nine.height]).toEqual([3 * c, 3 * c]);
    const cell = (x: number, y: number) => at(nine, x, y)[0] / 20;
    // The corners, then the left and right edges as they are.
    expect([cell(0, 0), cell(11, 0), cell(0, 11), cell(11, 11)]).toEqual([4, 5, 6, 7]);
    expect([cell(0, 5), cell(8, 5)]).toEqual([0, 1]);
    expect(at(nine, 0, 5)[1]).toBe(255);
    // The top edge lies with its left column up (its outer side, as in the game's files), the bottom one with its right column down.
    expect([cell(5, 0), at(nine, 5, 0)[1], at(nine, 5, 3)[2]]).toEqual([2, 255, 255]);
    expect([cell(5, 11), at(nine, 5, 11)[2], at(nine, 5, 8)[1]]).toEqual([3, 255, 255]);
    expect(at(nine, 5, 5)[3]).toBe(0);
    expect(edgeNine(image(20, 4, () => [0, 0, 0]))).toMatch(/expected 8 square cells in a row/);
  });

  it('cuts the backpack at 3 texture pixels per pixel: 16 slots in a 4×4 grid, the money under them', () => {
    const f = DEFAULT_UI.bag.bagFrame;
    expect(f.size! * 3).toBe(f.rect[2]);
    const W = f.size!;
    const H = Math.round((f.rect[3] * W) / f.rect[2]);
    const A = scaleAreas(f, W, H);
    for (const [k, [x, y, w, h]] of Object.entries(A)) expect(x >= 0 && y >= 0 && x + w <= W && y + h <= H, k).toBe(true);
    const slots = Array.from({ length: 16 }, (_, i) => A[`slot${i + 1}`]);
    slots.forEach(([x, y, w, h], i) => {
      expect([w, h], `slot${i + 1}`).toEqual([12, 12]);
      // Row by row: left to right in a row, each row under the one before.
      if (i % 4) expect([y, x > slots[i - 1][0] + slots[i - 1][2]]).toEqual([slots[i - 1][1], true]);
      else if (i) expect(y).toBeGreaterThan(slots[i - 4][1] + slots[i - 4][3]);
    });
    expect(A.money[1]).toBeGreaterThanOrEqual(slots[15][1] + slots[15][3]);
    for (const [id, b] of Object.entries(DEFAULT_UI.backdrops)) expect(Number.isInteger(b.cell) && b.inset > 0, id).toBe(true);
    // The achievements' wood is the 8-cell strip of 64-px cells, its wood band ending 26 texture pixels in.
    expect(DEFAULT_UI.backdrops.achWood).toMatchObject({ file: 'achievementframe/ui-achievement-woodborder.png', cell: 16, inset: 26 });
  });

  it('cuts a container frame for each bag size at 3 texture pixels per pixel: the cells in reading order, the ring left empty, the title and the close box', () => {
    // The frame of 4, 6… 20 cells (ui-bag-1x4 … 5x4, the « +2 » ones with two cells more in their top row), each the texture's right 192 px, 64 pixels wide.
    expect(Object.keys(DEFAULT_UI.bag).filter((k) => k !== 'bagFrame')).toEqual(BAG_SIZES.map(bagFrameId));
    const files = ['1x4', '1x4+2', '2x4', '2x4+2', '3x4', '3x4+2', '4x4', '4x4+2', '5x4'];
    const backpack = DEFAULT_UI.bag.bagFrame.areas;
    BAG_SIZES.forEach((n, k) => {
      const id = bagFrameId(n);
      const f = DEFAULT_UI.bag[id];
      expect(f.file, id).toBe(`containerframe/ui-bag-${files[k]}.png`);
      expect([f.rect[0], f.rect[2], f.size], id).toEqual([64, 192, 64]);
      expect(f.rect[3] % 3 === 0 && f.rect[1] + f.rect[3] <= 256, `${id} is a whole number of pixels tall, inside its 256-px texture`).toBe(true);
      // The areas it must have, and no cell beyond its size.
      const A = scaleAreas(f, 64, f.rect[3] / 3);
      expect(Object.keys(A).sort(), id).toEqual(['close', 'portrait', 'title', ...Array.from({ length: n }, (_, i) => `slot${i + 1}`)].sort());
      for (const [a, [x, y, w, h]] of Object.entries(A)) expect(x >= 0 && y >= 0 && x + w <= 64 && y + h <= f.rect[3] / 3, `${id}.${a}`).toBe(true);
      // Cells of 12 pixels, numbered top to bottom and left to right: four to a row, the extras of a « +2 » frame (two, on the right) in the top row.
      const cells = Array.from({ length: n }, (_, i) => A[`slot${i + 1}`]);
      for (const [, , w, h] of cells) expect([w, h], id).toEqual([12, 12]);
      const extra = n % 4 === 2 ? 2 : 0;
      const order = [...cells].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
      expect(cells, `${id}: reading order`).toEqual(order);
      expect(cells.slice(0, extra || 4).map((c) => c[1]), id).toEqual(Array(extra || 4).fill(cells[0][1]));
      if (extra) expect(cells[0][0], id).toBe(cells[2 + 2][0]);
      // The ring above the first cell's row, the title over them and not over the ring or the close box.
      const [px, py, pw, ph] = A.portrait;
      expect(py + ph, `${id}: ring`).toBeLessThan(extra ? cells[2][1] : cells[0][1]);
      expect(A.title[1] + A.title[3], id).toBeLessThan(cells[0][1]);
      expect(A.title[0], id).toBeGreaterThanOrEqual(px + pw - 1);
      expect(A.title[0] + A.title[2], id).toBeLessThanOrEqual(A.close[0]);
    });
    // The 16-cell frame has the backpack's cells, to the texel: the same four columns and rows.
    for (let i = 1; i <= 16; i++) expect(DEFAULT_UI.bag.bag16Frame.areas[`slot${i}`], `slot${i}`).toEqual(backpack[`slot${i}`]);
    // An empty bag slot is the paper doll's bag silhouette, in the well of its other empty slots.
    expect(DEFAULT_UI.widgets.bagSlotEmpty).toMatchObject({ file: 'paperdoll/ui-paperdoll-slot-bag.png', size: DEFAULT_UI.widgets['slot:head'].size });
    // As built: each frame is 64 pixels wide and as tall as its rect says, with the same areas.
    const art = assertClient(CLIENT).art;
    for (const n of BAG_SIZES) {
      const a = art[bagFrameId(n)];
      expect(pictureSize(a), bagFrameId(n)).toEqual([64, DEFAULT_UI.bag[bagFrameId(n)].rect[3] / 3]);
    }
  });

  it('puts the windows\' frames together as the client lays them out, every area inside its frame', () => {
    const parts = (file: string) => COMPOSITES[file].map(([, x, y]) => [x, y]);
    // The character sheet in quarters like the quest log; the guild's bottom half 4 pixels right, where its border
    // meets the social frame's top; the world map in 4 × 3 parts of 256.
    expect(parts('paperdollinfoframe/ui-character-charactertab.png')).toEqual([[0, 0], [256, 0], [0, 256], [256, 256]]);
    // The guild's scroll bar well carried on by the client's scroll bar texture where the top's stops, on its rims.
    // Widened by 240 and lengthened by 30 (a strip of the left quarters twice, a band of rows once more, the rest
    // pushed right and down), the stone slab over its wells, the scroll bar piece pushed with the right side.
    const guild = parts('friendsframe/ui-guildframe.png');
    expect(guild).toContainEqual([256 + 240, 0]);
    expect(guild).toContainEqual([4, 256 + 30]);
    expect(guild).toContainEqual([260 + 240, 256 + 30]);
    expect(guild.at(-1)).toEqual([321 + 240, 256 + 30]);
    expect(COMPOSITES['friendsframe/ui-guildframe.png'].filter(([f]) => f.endsWith('buttonspatch.png'))).toHaveLength(3);
    // Cut 2 pixels in (both sides' bright lines inside one pixel), the guild frame keeps the quest log's width; cut at its
    // last opaque row, a whole number of pixels, so the tabs under it meet its border.
    expect(DEFAULT_UI.windows.guildFrame.rect).toEqual([2, 0, 351 + 240, 438 + 30]);
    expect(parts('worldmap/ui-worldmap.png')).toHaveLength(12);
    expect(parts('worldmap/ui-worldmap.png').at(-1)).toEqual([768, 512]);
    // The merchant in quarters too, the same template as the quest log's top, widened by 189 for the Town's tabs (its
    // left quarters' strip, x 96, 63 wide, three times after them, the rest pushed right) and lengthened by 30 for the
    // innkeeper's restock (the top quarters' rows 200..230 once more under them, the rest pushed down); cut at its
    // width, 3 rows under its last opaque one, a whole number of pixels.
    const row = (y: number) => [[0, y], [159, y], [222, y], [285, y], [348, y], [445, y]];
    expect(parts('merchantframe/ui-merchant.png')).toEqual([...row(0), ...row(230), ...row(260), ...row(286)]);
    const M0 = COMPOSITES['merchantframe/ui-merchant.png'];
    expect([M0[1][3], M0[6][3], M0[12][3], M0[18][3]]).toEqual([[96, 0, 63, 230], [0, 200, 159, 30], [0, 230, 159, 26], [0, 0, 159, 256]]);
    expect(DEFAULT_UI.windows.merchantFrame.rect).toEqual([0, 0, 351 + 189, 453 + 30]);
    const Wn = DEFAULT_UI.windows;
    for (const [id, f] of Object.entries(Wn)) {
      const W = f.size!;
      const H = Math.round((f.rect[3] * W) / f.rect[2]);
      for (const [k, [x, y, w, h]] of Object.entries(scaleAreas(f, W, H))) expect(x >= 0 && y >= 0 && x + w <= W + 0.01 && y + h <= H + 0.01, `${id}.${k}`).toBe(true);
    }
    // The paper doll has a well for every slot of the game, and the two of the client we don't have; the empty slots too.
    const doll = Object.keys(Wn.charFrame.areas);
    for (const k of [...SLOTS, 'shirt', 'tabard']) {
      expect(doll, k).toContain(k);
      expect(DEFAULT_UI.widgets[`slot:${k}`], k).toBeDefined();
    }
    // The merchant's foot holds the plate and the money, with room above them for the innkeeper's three restock rows;
    // the goods' body is over it. No anvil: « Réparer tout » is the Forge tab's.
    const M = Wn.merchantFrame.areas;
    const within = ([x, y, w, h]: Rect, [X, Y, W, H]: Rect) => x >= X && y >= Y && x + w <= X + W && y + h <= Y + H;
    for (const k of ['plate', 'money']) expect(within(M[k], M.foot), k).toBe(true);
    expect(M.body[1] + M.body[3]).toBeLessThanOrEqual(M.foot[1]);
    expect(M.plate[1] - M.foot[1]).toBeGreaterThanOrEqual(80);
    expect(M.repair).toBeUndefined();
    // The loot frame: its opaque part at the quest log's density (63 × 85), the skull in its ring like the finder's eye,
    // its four rows 41 apart on the client's LootButtons, the timer's band under them.
    const L = Wn.lootFrame;
    expect([L.rect, L.size, L.brightness]).toEqual([[0, 0, 188, 254], 63, 2]);
    expect([1, 2, 3].map((k) => L.areas[`row${k + 1}`][1] - L.areas[`row${k}`][1])).toEqual([41, 41, 41]);
    expect(L.areas.nav[1]).toBeGreaterThanOrEqual(L.areas.row4[1] + L.areas.row4[3]);
    // The × on the frame's black box at the top right (x 166..184, y 15..33), not over its border.
    expect(L.areas.close).toEqual([166, 15, 19, 19]);
    // A boss's level: the client's skull, not a drawn one.
    expect(DEFAULT_UI.ui.skull).toMatchObject({ file: 'targetingframe/ui-targetingframe-skull.png', size: 16 });
    // The PvP emblems: the opaque part of each 64×64 texture, shown beside an enemy player.
    expect(DEFAULT_UI.ui.pvpAlliance).toMatchObject({ file: 'targetingframe/ui-pvp-alliance.png', rect: [7, 2, 26, 39], transparent: true });
    expect(DEFAULT_UI.ui.pvpHorde).toMatchObject({ file: 'targetingframe/ui-pvp-horde.png', rect: [1, 1, 38, 38], transparent: true });
    expect(DEFAULT_UI.widgets.lootSkull.size).toBe(DEFAULT_UI.widgets.lfgPortrait.size);
    expect(DEFAULT_UI.ui.purse).toMatchObject({ file: 'cursor/pickup.png', size: 12, crop: 0, transparent: true });
    // The world map's frame is cut at its map pictures' density (300 pixels for 1002), so its parchment holds them.
    const m = Wn.mapFrame;
    expect(m.rect[2] / m.size!).toBeCloseTo(1002 / DEFAULT_UI.maps.world!.size!, 1);
    expect(m.areas.map.slice(2)).toEqual([1002, 668]);
  });

  it('a ui.json tunes, adds or drops backdrops and bag pieces, and reports bad entries', () => {
    const { spec, errors } = mergeUiSpec({
      backdrops: { tooltipBorder: { cell: 6 }, dialogBorder: { brightness: 1.5 }, dialogGoldBorder: null, raidBorder: { file: 'raidframe/x.png', cell: 4, inset: 2 } },
      bag: { bagFrame: { colors: 16 } },
    });
    expect(errors).toEqual([]);
    expect(spec.backdrops.tooltipBorder).toMatchObject({ file: 'tooltips/ui-tooltip-border.png', cell: 6, inset: 4 });
    expect(spec.backdrops.dialogBorder).toMatchObject({ file: 'dialogframe/ui-dialogbox-border.png', cell: 12, brightness: 1.5 });
    expect(spec.backdrops.dialogGoldBorder).toBeUndefined();
    expect(spec.backdrops.raidBorder).toEqual({ file: 'raidframe/x.png', cell: 4, inset: 2 });
    expect(spec.bag.bagFrame).toMatchObject({ colors: 16, areas: DEFAULT_UI.bag.bagFrame.areas });
    const bad = mergeUiSpec({ backdrops: { foo: { cell: 4 }, dialogBorder: { cell: 0, inset: -1 }, tooltipBorder: 3 } }).errors.join('\n');
    expect(bad).toMatch(/ui\.backdrops\.foo\.file: expected a texture file/);
    expect(bad).toMatch(/ui\.backdrops\.foo\.inset: expected texture pixels/);
    expect(bad).toMatch(/ui\.backdrops\.dialogBorder\.cell: expected a positive integer/);
    expect(bad).toMatch(/ui\.backdrops\.dialogBorder\.inset: expected texture pixels/);
    expect(bad).toMatch(/ui\.backdrops\.tooltipBorder: expected an object or null/);
  });
});

describe('maps', () => {
  it('stitches tiles row by row, a missing tile left transparent', () => {
    const tile = (v: number) => image(2, 2, () => [v, v, v]);
    const g = grid([tile(10), tile(20), null, tile(40)], 2, 2, 2);
    expect([g.width, g.height]).toEqual([4, 4]);
    const at = (x: number, y: number) => [...g.data.subarray((y * 4 + x) * 4, (y * 4 + x) * 4 + 4)];
    expect(at(0, 0)).toEqual([10, 10, 10, 255]);
    expect(at(3, 1)).toEqual([20, 20, 20, 255]);
    expect(at(1, 3)).toEqual([0, 0, 0, 0]);
    expect(at(2, 2)).toEqual([40, 40, 40, 255]);
    expect(() => grid([tile(1)], 2, 2, 2)).toThrow(/expected 4 tiles/);
  });

  it('pixelizes a whole map frame at the size of the game canvases', () => {
    const map = image(1002, 668, (x, y) => [x % 251, y % 199, 90]);
    const px = pixelize(map, { size: 300, colors: 48, crop: 0 });
    expect(px.bitmap).toHaveLength(200);
    expect(px.bitmap[0]).toHaveLength(300);
    expect(Object.keys(px.palette).length).toBeLessThanOrEqual(48);
    const client = assertClient(clientWith({ art: { ...CLIENT_OK.art, worldMap: px, 'zoneMap:12': px } }));
    expect(buildAssets(DRAWN, client).art['zoneMap:12']).toBe(px);
  });

  it('a ui.json tunes or drops the maps and reports bad entries', () => {
    expect(DEFAULT_UI.maps.world).toMatchObject({ size: 300 });
    const { spec, errors } = mergeUiSpec({ maps: { zones: { colors: 24 }, arrow: null } });
    expect(errors).toEqual([]);
    expect(spec.maps.zones).toEqual({ ...DEFAULT_UI.maps.zones, colors: 24 });
    expect(spec.maps.arrow).toBeNull();
    expect(spec.maps.world).toEqual(DEFAULT_UI.maps.world);
    const bad = mergeUiSpec({ maps: { moon: {}, world: 3, arrow: { rect: [0, 0] } } }).errors.join('\n');
    expect(bad).toMatch(/ui\.maps\.moon: unknown entry/);
    expect(bad).toMatch(/ui\.maps\.world: expected an object or null/);
    expect(bad).toMatch(/ui\.maps\.arrow\.rect: expected/);
  });
});

describe('zone scenes', () => {
  /** A vignette stand-in: a blue sky, green trees with dark trunks, green grass with a brown road. */
  const vignette = image(64, 64, (x, y) => {
    if (y < 22) return [60, 110, 200];
    if (y < 43) return x % 8 === 0 ? [40, 25, 10] : [50 + (x % 3) * 20, 150 + (y % 4) * 10, 50];
    return x > 20 && x < 30 ? [140, 95, 50] : [60, 120, 50];
  });
  const hue = (hex: string) => rgbToHsl(hexToRgb(hex))[0];

  it('reads zone ids and names from the zone map files, and keys from the vignettes', () => {
    expect(zoneFileNames('Zone_9001_The_Gloomy_Fens_GloomyFens.png')).toEqual({ id: '9001', names: ['thegloomyfens', 'gloomyfens'] });
    expect(zoneFileNames('Zone_9002_Swamp_of_Woe_SwampofWoe.png')!.names).toEqual(['swampofwoe', 'swampwoe']);
    expect(zoneFileNames('worldmap.png')).toBeNull();
    expect(iconKey('achievement_zone_gloomyfens_02')).toEqual({ key: 'gloomyfens', n: 2 });
    expect(iconKey('Achievement_Zone_Ashen')).toEqual({ key: 'ashen', n: 0 });
    expect(iconKey('inv_sword_01')).toBeNull();
  });

  it('matches each zone with its vignette: a name first, then the longest start of one, then the lowest number', () => {
    const zones = ['Zone_9001_The_Gloomy_Fens_GloomyFens.png', 'Zone_9002_Swamp_of_Woe_SwampofWoe.png', 'Zone_9003_Ashen_Ridge_Peaks_AshenRidgePeaks.png', 'Zone_9004_Nowhere_Nowhere.png'].map((f) => zoneFileNames(f)!);
    const icons = ['achievement_zone_gloomyfens_02', 'achievement_zone_gloomyfens_01', 'achievement_zone_gloomy', 'achievement_zone_swampwoe_01', 'achievement_zone_ash', 'achievement_zone_ashen_01', 'achievement_zone_ashenridge', 'achievement_zone_nowherelands_01', 'inv_sword_01'];
    expect(Object.fromEntries(matchZoneIcons(zones, icons))).toEqual({ 9001: 'achievement_zone_gloomyfens_01', 9002: 'achievement_zone_swampwoe_01', 9003: 'achievement_zone_ashenridge' });
  });

  it('takes each role from its band of the vignette, as dark as the forest', () => {
    const sc = sceneFromIcon(vignette, 'trees', 'fog');
    expect(sceneIssues(sc)).toEqual([]);
    expect(sc).toMatchObject({ props: 'trees', decor: 'fog', dots: DEFAULT_SCENE.dots });
    expect(hue(sc.sky[1])).toBeCloseTo(219, -1);
    for (const c of sc.leaf) expect(Math.abs(hue(c) - 110)).toBeLessThan(25);
    expect(Math.abs(hue(sc.trunk) - 30)).toBeLessThan(10);
    // The grass is the ground; the road through it is the path.
    expect(Math.abs(hue(sc.ground[0]) - 111)).toBeLessThan(10);
    expect(Math.abs(hue(sc.path[0]) - 30)).toBeLessThan(10);
    expect(sceneFromIcon(vignette, 'trees', 'fog')).toEqual(sc);
  });

  it('keeps a bright snowfield readable, and refuses an empty picture', () => {
    const snow = sceneFromIcon(image(64, 64, () => [235, 240, 250]), 'pines', 'snow');
    expect(sceneIssues(snow)).toEqual([]);
    expect(snow.dots).toBeUndefined();
    expect(() => sceneFromIcon(image(64, 64, () => [0, 0, 0, 0]), 'trees')).toThrow(/no opaque pixel/);
  });

  it('the drawn forest and the client’s scenes keep to the same rules', () => {
    expect(sceneIssues(DEFAULT_SCENE)).toEqual([]);
    for (const [id, sc] of Object.entries(CLIENT_OK.scenes)) expect(sceneIssues(sc), id).toEqual([]);
    expect(sceneIssues({ ...DEFAULT_SCENE, ground: ['#f0f0f0', '#ffffff', '#e0e0e0'] }).join('\n')).toMatch(/ground\[0\] #f0f0f0: lightness/);
  });

  it('the client’s pictures carry zone scenes, checked field by field', () => {
    const sc = sceneFromIcon(vignette, 'rocks');
    const client = assertClient(clientWith({ scenes: { ...CLIENT_OK.scenes, 'zone:9001': sc } }));
    const assets = buildAssets(DRAWN, client);
    expect(assets.scenes['zone:9001']).toBe(sc);
    expect(assets.scenes['zone:12']).toBe(CLIENT_OK.scenes['zone:12']);
    const bad = clientErrors(clientWith({ scenes: { a: { ...sc, leaf: sc.leaf.slice(0, 3), props: 'castles', far: 'red', decor: 'rain' }, b: 3 } })).join('\n');
    expect(bad).toMatch(/scenes\.a\.leaf: expected 4 #rrggbb colors/);
    expect(bad).toMatch(/scenes\.a\.props: expected one of/);
    expect(bad).toMatch(/scenes\.a\.far: expected a #rrggbb color/);
    expect(bad).toMatch(/scenes\.a\.decor: expected one of/);
    expect(bad).toMatch(/scenes\.b: expected an object/);
  });

  it("a ui.json changes a zone's biome, decor or vignette, and reports bad entries", () => {
    expect(DEFAULT_UI.scenes['141']).toMatchObject({ like: 1657 });
    const { spec, errors } = mergeUiSpec({ scenes: { 12: { decor: 'snow' }, 440: null, 9001: { props: 'dunes', icon: 'achievement_zone_gloomyfens_01' }, 618: { decor: null } } });
    expect(errors).toEqual([]);
    expect(spec.scenes['12']).toEqual({ props: 'trees', decor: 'snow' });
    expect(spec.scenes['440']).toBeUndefined();
    expect(spec.scenes['9001']).toEqual({ props: 'dunes', icon: 'achievement_zone_gloomyfens_01' });
    expect(spec.scenes['618']).toEqual({ props: 'pines', decor: null });
    expect(DEFAULT_UI.scenes['12']).toEqual({ props: 'trees' });
    const bad = mergeUiSpec({ scenes: { abc: {}, 12: { props: 'castles', like: 0, colour: 'x' }, 14: 3 } }).errors.join('\n');
    expect(bad).toMatch(/ui\.scenes\.abc: expected a zone id/);
    expect(bad).toMatch(/ui\.scenes\.12\.props: expected one of/);
    expect(bad).toMatch(/ui\.scenes\.12\.like: expected a zone id/);
    expect(bad).toMatch(/ui\.scenes\.12\.colour: unknown field/);
    expect(bad).toMatch(/ui\.scenes\.14: expected an object or null/);
  });
});
