import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assertClient, buildAssets, clientErrors, FONTS, itemIconName } from '../../src/assets/client.ts';
import { DRAWN } from '../../src/assets/drawn.ts';
import { NATIVE_KEY } from '../../src/assets/native-index.ts';
import { keepsPixels } from '../../src/assets/scene-pictures.ts';
import { FRAME_AREAS } from '../../src/assets/frames.ts';
import { hasPixels, LIQUID_KINDS, pictureSize, REST_ICON, type Assets, type Bitmap } from '../../src/assets/types.ts';
import { FRAME_K } from '../../src/ui/kit.ts';
import { makeItem } from '../../src/sim/items.ts';
import { Rng } from '../../src/sim/rng.ts';
import { DOLL_SLOTS, ITEM_KINDS, type Item } from '../../src/sim/types.ts';
import { BASE, CLIENT, CONTENT } from './helpers/content.ts';

/*
 * The pictures the game shows, as it builds them at boot: the drawn art (src/assets/drawn.ts) and the client's
 * (src/assets/client.json, the pixelizer's output). Every id the game asks for must be there: the game throws on a
 * missing one, so a gap fails here, not in play.
 */

const client = assertClient(CLIENT);
const ASSETS: Assets = buildAssets(DRAWN, client);

/** The game's sources under src/<dir>, every .ts file's text. */
function sources(dir: string): Array<[file: string, text: string]> {
  const root = fileURLToPath(new URL(`../../src/${dir}`, import.meta.url));
  return (readdirSync(root, { recursive: true }) as string[])
    .filter((f) => f.endsWith('.ts'))
    .map((f) => [`${dir}/${f.replace(/\\/g, '/')}`, readFileSync(join(root, f), 'utf8')]);
}

/** The plain string literals passed first to one of `fns` in the UI and render sources, with where. */
function literalArgs(fns: readonly string[]): Array<[id: string, at: string]> {
  const re = new RegExp(`\\b(?:${fns.join('|')})\\(\\s*(['"\`])([^'"\`$]+)\\1`, 'g');
  return [...sources('ui'), ...sources('render')].flatMap(([file, text]) => [...text.matchAll(re)].map((m): [string, string] => [m[2], file]));
}

describe('the assets', () => {
  it('the client’s pictures pass their check', () => {
    expect(() => assertClient(CLIENT)).not.toThrow();
  });

  it('each font is the client’s file of its family, as main.css names it', () => {
    for (const [id, family] of Object.entries(FONTS)) {
      const file = Buffer.from(ASSETS.fonts[id], 'base64');
      expect(file.readUInt32BE(0), id).toBe(0x00010000);
      // The name table spells it in UTF-16 big endian ("Friz Quadrata TT", "Morpheus", "Arial Narrow").
      expect(file.includes(Buffer.from(family, 'utf16le').swap16()), `${id}: ${family}`).toBe(true);
    }
  });

  it('every section is there, every item kind with its pool', () => {
    const sections: Array<keyof Assets> = [
      'heroes', 'outfits', 'schools', 'uiOff', 'itemIcons', 'itemIconOf', 'itemPools', 'classIcons', 'raceIcons', 'raceIconsF', 'crests',
      'factionIcons', 'uiOverrides', 'spellIcons', 'art', 'themes', 'scenes', 'fonts',
    ];
    for (const s of sections) expect(Object.keys(ASSETS[s] ?? {}).length, s).toBeGreaterThan(0);
    for (const k of ITEM_KINDS) expect(ASSETS.itemPools[k]?.length, k).toBeGreaterThan(0);
    for (const c of Object.keys(BASE.classes)) expect(ASSETS.classIcons[c], c).toBeDefined();
    for (const r of BASE.races) {
      expect(ASSETS.raceIcons[r.id], r.id).toBeDefined();
      expect(ASSETS.raceIconsF[r.id], r.id).toBeDefined();
      expect(ASSETS.heroes[r.id], r.id).toBeDefined();
    }
    expect((BASE.factions ?? []).map((f) => f.id).sort()).toEqual(['alliance', 'horde']);
    for (const f of ['alliance', 'horde']) {
      expect(ASSETS.crests[f], f).toBeDefined();
      expect(ASSETS.factionIcons[f], f).toBeDefined();
    }
  });

  it('every frame the windows use is there with every area they lay something on', () => {
    for (const [id, areas] of Object.entries(FRAME_AREAS)) {
      const f = client.art[id];
      expect(f, id).toBeDefined();
      for (const a of areas) expect(f.areas?.[a], `${id}.${a}`).toBeDefined();
    }
  });

  it('every picture the windows ask for by name is there', () => {
    const ids = new Set(literalArgs(['art', 'artCanvas', 'artTinted', 'frameArt']).map(([id]) => id));
    // The scroll bars (ui/frame.ts scrollArt), the pieces picked in a ternary, the controls and backdrops ui/skin.ts
    // turns into CSS variables.
    for (const id of ['scrollUp', 'scrollUpOff', 'scrollDown', 'scrollDownOff', 'scrollKnob', 'minusButton', 'plusButton', 'readyYes', 'readyWait', 'mapArrow', 'worldMap', 'endcap']) ids.add(id);
    const skin = sources('ui').find(([f]) => f === 'ui/skin.ts')![1];
    for (const m of skin.matchAll(/:\s*'([A-Za-z]+(?::[A-Za-z]+)?)'/g)) ids.add(m[1]);
    for (const m of skin.matchAll(/backdrop\(s, '\w+', '(\w+)'\)/g)) ids.add(m[1]);
    // The paper doll's empty slots, the micro menu's buttons, the race banners (a slot per race of the side).
    for (const k of DOLL_SLOTS) ids.add(`slot:${k}`);
    const menubar = sources('ui').find(([f]) => f === 'ui/menubar.ts')![1];
    // Only the micro menu's table: WINDOWS also lists the windows that have a key but no button (the Aventure window).
    const table = menubar.match(/export const MICRO[^=]*=\s*\[([\s\S]*?)\n\];/)![1];
    const micro = [...table.matchAll(/\['(\w+)', tr\('[^']+'\), (?:'[^']*'|tr\('[^']*'\))\]/g)].map((m) => m[1]);
    expect(micro.length).toBe(10);
    for (const w of micro) ids.add(`micro:${w}`);
    for (const f of BASE.factions ?? []) {
      const banner = client.art[`banner:${f.id}`];
      expect(banner?.slots?.length ?? 0, f.id).toBeGreaterThanOrEqual(BASE.races.filter((r) => r.faction === f.id).length);
    }
    expect(ids.size).toBeGreaterThan(40);
    expect([...ids].filter((id) => !client.art[id])).toEqual([]);
  });

  it('the dungeon ready dialog has every dungeon its picture, the random one its door, every role its icons', () => {
    // ui/queue-indicator.ts bgOf: by the dungeon's map id, the number of `dungeon:<map>[:<wing>]`.
    const ids = ['lfgd:bg:random', 'lfgd:ring', 'lfgd:coin', ...CONTENT.dungeons.map((d) => `lfgd:bg:${d.id.split(':')[1]}`)];
    for (const r of ['tank', 'heal', 'dps']) ids.push(`lfgd:role:${r}`, `lfgd:mark:${r}`);
    expect(ids.filter((id) => !client.art[id])).toEqual([]);
  });

  it('the guild calendar has its day tiles, weekday strips, today’s frame, the picked day’s glow and every raid its picture', () => {
    // ui/calendar.ts: a raid night's day shows `cal:raid:<map>`, the number of the raid's `raid:<map>`.
    const ids = ['cal:day0', 'cal:day1', 'cal:day2', 'cal:day3', 'cal:week0', 'cal:week1', 'cal:today', 'cal:sel', ...CONTENT.raids.map((r) => `cal:raid:${r.id.split(':')[1]}`)];
    expect(ids.filter((id) => !client.art[id])).toEqual([]);
  });

  it('every zone with an extent has its water colours, the road its two client waters (issue #487)', () => {
    expect(CONTENT.zones.filter((z) => z.extent && !client.waters[z.id]).map((z) => z.id)).toEqual([]);
    for (const k of LIQUID_KINDS) expect(client.liquids[k].frames.length, k).toBe(30);
  });

  it('every zone has its scene and its map picture, the world map its picture', () => {
    for (const z of CONTENT.zones) {
      expect(client.scenes[z.id], z.id).toBeDefined();
      expect(z.map, z.id).toBeDefined();
      expect(client.art[z.map!], `${z.id}: ${z.map}`).toBeDefined();
    }
    expect(CONTENT.worldMap.art).toBeDefined();
    expect(client.art[CONTENT.worldMap.art!]).toBeDefined();
  });

  it('every dungeon and raid has its drawn theme', () => {
    for (const d of [...CONTENT.dungeons, ...CONTENT.raids]) expect(DRAWN.themes[d.theme], `${d.id}: ${d.theme}`).toBeDefined();
  });

  it('every UI icon the game names is the client’s or a dimmed one', () => {
    const known = (id: string) => !!client.ui[id] || !!DRAWN.uiOff[id];
    for (const [id, base] of Object.entries(DRAWN.uiOff)) expect(!!client.ui[base], `${id} → ${base}`).toBe(true);
    const named: Array<[string, string]> = [];
    named.push(...literalArgs(['im', 'imPx', 'imTall', 'uiIcon', 'uiCanvas', 'uiIconSide', 'imWhole', 'wholeSide']));
    // The roles' and the objectives' icons (ui/kit.ts RL and OBJ), named by variable.
    const kit = sources('ui').find(([f]) => f === 'ui/kit.ts')![1];
    for (const m of kit.matchAll(/\b(?:ic|off): '(\w+)'/g)) named.push([m[1], 'ui/kit.ts']);
    expect(named.length).toBeGreaterThan(40);
    expect(named.filter(([id]) => !known(id))).toEqual([]);
  });

  it('every world item has its own icon, and every item of client.json is a world item', () => {
    const missing = Object.keys(CONTENT.items).filter((id) => !client.icons[client.items[id]]);
    expect(missing).toEqual([]);
    expect(Object.keys(client.items).filter((id) => !CONTENT.items[id])).toEqual([]);
    // The client's own: Scratching Stick is a branch (not a pool's monster head), Linen Cloth its cloth, a bone a bone.
    expect(client.items['item:5375']).toBe('inv_misc_branch_01');
    expect(client.items['item:2589']).toBe('inv_fabric_linen_01');
    expect(client.items['item:3299']).toBe('inv_misc_bone_08');
  });

  it('every world achievement has an icon of the shared pool, and the entries of client.json are the world’s', () => {
    expect(CONTENT.achievements.length).toBeGreaterThan(100);
    for (const a of CONTENT.achievements) {
      expect(client.icons[client.achievements[a.id]], a.id).toBeDefined();
      expect(client.achievements[a.id], a.id).toBe(a.icon.toLowerCase());
    }
    expect(Object.keys(client.achievements).filter((id) => !CONTENT.achievements.some((a) => a.id === id))).toEqual([]);
  });

  it('every world profession (the gatherers and the crafts) has an icon of the shared pool, and the entries of client.json are the world’s', () => {
    const professions = [...CONTENT.professions, ...CONTENT.crafting.professions] as Array<{ id: string; icon: string }>;
    for (const p of professions) {
      expect(client.icons[client.professions[p.id]], p.id).toBeDefined();
      expect(client.professions[p.id], p.id).toBe(p.icon.toLowerCase());
    }
    expect(Object.keys(client.professions).filter((id) => !professions.some((p) => p.id === id))).toEqual([]);
  });

  it('the achievements window’s pictures are all there, with the sizes ui-spec.ts gives them', () => {
    const ids = [
      'plaque', 'plaqueRight', 'title', 'titleOff', 'pointsBox', 'parchment', 'row', 'rowOff', 'rowHi', 'iconFrame', 'shield', 'shieldOff', 'tinyShield', 'cat', 'catHi', 'bar', 'fill', 'barHi', 'check',
      'plus', 'minus', 'stats', 'statRow', 'metalTop', 'metalLeft', 'metalJoint', 'corner', 'watermark', 'alert', 'alertGlow', 'shine', 'star', 'glowStar',
    ];
    for (const id of ids) expect(client.art[`achf:${id}`], id).toBeDefined();
    expect(client.art.achWood.areas?.inner).toBeDefined();
    expect(pictureSize(client.art['achf:alert'])[0]).toBe(103);
    expect(pictureSize(client.art['achf:iconFrame'])[0]).toBe(24);
  });

  it('the combo points are drawn at the frame’s density: a third of their texture rect', () => {
    expect(pictureSize(client.art.comboSocket)).toEqual([4, 4]);
    expect(pictureSize(client.art.comboGem)).toEqual([2, 2]);
    expect(pictureSize(client.art.comboShine)).toEqual([5, 5]);
    const rect = client.atlas!.rects[NATIVE_KEY.art('comboSocket')];
    expect([rect[2], rect[3]]).toEqual([12, 12]);
    expect(4 * FRAME_K).toBe(12);
  });

  it('every icon is a world item’s, achievement’s or profession’s, 16×16; the pools name them, and an item with no id picks in its kind’s', () => {
    const used = new Set([...Object.values(client.items), ...Object.values(client.achievements), ...Object.values(client.professions)]);
    expect(Object.keys(client.icons).filter((n) => !used.has(n))).toEqual([]);
    for (const [k, pool] of Object.entries(client.kinds)) expect(pool.filter((n) => !client.icons[n]), k).toEqual([]);
    for (const [n, ic] of Object.entries(client.icons)) {
      expect(pictureSize(ic), n).toEqual([16, 16]);
    }
    // The procedural items (base.json's item bases) have no id.
    const noId: Item[] = [];
    const r = new Rng(7);
    for (let i = 0; i < 200; i++) noId.push(makeItem(r, CONTENT, 'green', { minLevel: 28, maxLevel: 30, itemSuffixes: ['de l’essai'] }));
    for (const it of noId) {
      expect(it.id, it.name).toBeUndefined();
      expect(client.kinds[it.kind], `${it.name}: ${it.kind}`).toContain(itemIconName(ASSETS, it));
    }
  });

  it('every class spell, demon spell, hunter pet spell and aura spell of the world has its icon, by icon name, and every icon is one of theirs or the rest spell’s', () => {
    const icons = new Set<string>([REST_ICON]);
    const lines = [
      ...Object.entries(CONTENT.classSpells).map(([id, cs]) => [id, cs.lines] as const),
      ...Object.entries(CONTENT.petSpells).map(([id, p]) => [id, p.lines] as const),
      // The hunter pets' lines (issue #225): the general ones and each family's.
      ['hunterPets.general', CONTENT.hunterPets!.general] as const,
      ...Object.values(CONTENT.hunterPets!.families).map((f) => [f.name, f.lines] as const),
    ];
    for (const [owner, ls] of lines) {
      for (const line of ls) {
        for (const r of line.ranks) {
          const icon = CONTENT.spells[r.id].icon;
          expect(icon, `${owner} ${line.line} rank ${r.rank}`).toBeTruthy();
          icons.add(icon!.toLowerCase());
        }
      }
    }
    // Every spell with an aura effect (the buff frame shows them), when the client has its icon.
    for (const sp of Object.values(CONTENT.spells)) if (sp.icon && sp.effects.some((e) => e.kind === 'aura')) icons.add(sp.icon.toLowerCase());
    // The professions' gathering spells (the cast bar names them with their own icon).
    for (const p of CONTENT.professions) for (const id of p.castSpells) icons.add(CONTENT.spells[id].icon!.toLowerCase());
    // The talents' icons and the trees'.
    for (const t of Object.values(CONTENT.talents)) icons.add(t.icon.toLowerCase());
    for (const t of CONTENT.talentTabs) icons.add(t.icon.toLowerCase());
    // The races' racials (the creation screen and the character window draw them): client:pixelize keeps their icons.
    for (const list of Object.values(CONTENT.racials)) for (const r of list) icons.add(r.icon.toLowerCase());
    expect(Object.keys(client.spells).sort()).toEqual([...icons].sort());
    // The rest spell's icon is the base's.
    expect(client.spells[REST_ICON]).toBeDefined();
  });

  it('bitmaps are rectangular', () => {
    const icons = [
      ...Object.values(client.icons), ...Object.values(client.classes), ...Object.values(client.races), ...Object.values(client.racesF),
      ...Object.values(client.factions), ...Object.values(client.crests), ...Object.values(client.ui), ...Object.values(client.spells), ...Object.values(client.art),
    ];
    const all: Bitmap[] = icons.filter(hasPixels).map((c) => c.bitmap);
    for (const bm of all) expect(new Set(bm.map((r) => r.length)).size).toBe(1);
  });
});

describe('the pictures that keep their pixels, and the sized ones', () => {
  type Copy = { art: Record<string, Record<string, unknown>>; atlas?: unknown };
  /** A copy of the client where `art[id]` keeps only its size, with an atlas holding `rect` for it. */
  function sized(id: string, rect?: readonly [number, number, number, number]): Copy {
    const copy = structuredClone(CLIENT) as unknown as Copy;
    const [w, h] = pictureSize(copy.art[id] as never);
    const { bitmap: _b, palette: _p, ...rest } = copy.art[id];
    copy.art[id] = { ...rest, size: [w, h] };
    // The committed atlas, with this picture's rect set (or taken away).
    const atlas = (copy.atlas as { rects: Record<string, unknown> });
    if (rect) atlas.rects[`art:${id}`] = rect;
    else delete atlas.rects[`art:${id}`];
    return copy;
  }

  it('check today’s client.json, which has its atlas', () => {
    expect(clientErrors(CLIENT)).toEqual([]);
  });

  it('refuse a client with no atlas', () => {
    const copy = structuredClone(CLIENT) as unknown as Copy;
    delete copy.atlas;
    expect(clientErrors(copy).join(' ')).toContain('atlas: missing');
  });

  it('accept a sized picture with a rect that is a whole multiple of it', () => {
    const [w, h] = pictureSize(client.art.playerFrame);
    expect(clientErrors(sized('playerFrame', [0, 0, w * 2, h * 2]))).toEqual([]);
  });

  it('refuse a sized picture a scene draws', () => {
    const [w, h] = pictureSize(client.art['zoneMap:10']);
    expect(clientErrors(sized('zoneMap:10', [0, 0, w, h])).join('\n')).toContain('art.zoneMap:10: a scene draws this picture');
  });

  it('refuse a sized picture with no rect once there is an atlas', () => {
    expect(clientErrors(sized('playerFrame')).join('\n')).toContain('art.playerFrame: no rect "art:playerFrame"');
  });

  it('refuse a rect that is not a whole multiple, or that is outside the page', () => {
    const [w, h] = pictureSize(client.art.playerFrame);
    expect(clientErrors(sized('playerFrame', [0, 0, w * 3 + 1, h * 3])).join('\n')).toContain('not a whole multiple');
    expect(clientErrors(sized('playerFrame', [4000, 0, w * 2, h * 2])).join('\n')).toContain('outside the 4096×');
  });

  it('keep the scenes’ pictures and only them', () => {
    expect(keepsPixels('spells', 'spell_fire_fireball')).toBe(true);
    expect(keepsPixels('crests', 'alliance')).toBe(true);
    expect(keepsPixels('ui', 'questAvailable')).toBe(true);
    expect(keepsPixels('ui', 'tank')).toBe(false);
    expect(keepsPixels('art', 'zoneMap:12')).toBe(true);
    expect(keepsPixels('art', 'achf:glowStar')).toBe(true);
    expect(keepsPixels('art', 'playerFrame')).toBe(false);
    expect(keepsPixels('icons', 'inv_misc_branch_01')).toBe(false);
  });
});


describe('the zone maps at the client resolution (src/assets/zone-maps/)', () => {
  const dir = fileURLToPath(new URL('../../src/assets/zone-maps', import.meta.url));
  const files = new Set(readdirSync(dir));

  it('every zone has its native map, a whole multiple of its picture', () => {
    const zones = CONTENT.zones.filter((z) => z.map);
    expect(zones.length).toBeGreaterThan(0);
    for (const z of zones) {
      const id = z.map!.replace(/^zoneMap:/, '');
      expect(files.has(`${id}.png`), `${z.map}`).toBe(true);
      // The PNG's header: width and height, big-endian, at bytes 16 and 20.
      const head = readFileSync(join(dir, `${id}.png`));
      const [w, h] = pictureSize(client.art[z.map!]);
      expect(head.readUInt32BE(16) % w, `${z.map} width`).toBe(0);
      expect(head.readUInt32BE(20) % h, `${z.map} height`).toBe(0);
      expect(head.readUInt32BE(16) / w).toBe(head.readUInt32BE(20) / h);
    }
  });
});
