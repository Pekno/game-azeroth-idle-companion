/*
 * Builds the client's pictures (src/assets/client.json, committed) from what you exported out of your own game
 * client into local/client (gitignored: the icon folder `icons/`, the interface texture folders as exported,
 * `zones/`, `worldmap/`, and the client's tables as CSV):
 * - the achievements' icons (each world achievement's, by its `icon` name) in the same pool, and the professions' (a `professions` section: id → icon name);
 * - item icons: each world item's own (src/content/world.json, by id), named by the client's Item and
 *   ManifestInterfaceData tables (tools/lib/item-icons.ts), and for each item kind the icons its items use (the pool an
 *   item with no id picks from), so run this again after an import that changes the items;
 * - class icons, race faces (both genders), faction medallions and crests, the client's UI icons, the
 *   creation screen's race banners (one per faction), the HUD's unit frames, the main menu
 *   bar's pieces (action bar, XP bar, micro menu, end caps), the quest log's (frame, book, sort tab,
 *   row highlight, reward icon), the bag's frame, the shared controls (red buttons, close, −/+, scroll
 *   bar, checkbox, dropdown, edit box, the popups' buttons, slot glows) and the tooltip's and dialogs'
 *   borders, cut out of the interface textures (where: tools/lib/ui-spec.ts, overridable in ui.json;
 *   the frames the client draws in quarters are put together first);
 * - the spells' icons, by icon name, from the icon folder: those of every class spell of the world (src/content/world.json,
 *   `SpellDef.icon`) and the rest spell's (the spec);
 * - the world map (its tiles stitched, tools/lib/world-art.ts), the zone maps (Zone_<id>_….png
 *   in zones/) and the hero's arrow on them, for the world map window, the minimap and travels;
 * - the zone scenes: each zone's colors from its vignette (achievement_zone_*.png among the icons,
 *   tools/lib/zone-scene.ts), its biome from the spec;
 * - the client's fonts (fonts/frizqt__.ttf, morpheus.ttf, arialn.ttf, skurri.ttf: which file, the same spec), copied
 *   as they are.
 * Everything is pixelized, and the result must hold every picture the game asks for (src/assets/client.ts
 * assertClient), else nothing is written. The game fetches it at boot (src/main.ts).
 *
 *   npm run client:pixelize
 *   npm run client:pixelize -- --src D:/export/interface/icons --size 12 --colors 8 --dither bayer2
 *
 * Each picture has a twin at the client's own resolution (the same region, in the source's colors, a whole multiple N of the
 * picture's size: tools/lib/pixelize.ts nativeTwin); the twins are packed in one page, src/assets/ui-atlas.png (`--atlas-out`),
 * and client.json's `atlas` holds their rects. The zone maps' twins are too big for it: one PNG a zone in src/assets/zone-maps/
 * (`--zone-maps-out`), loaded on demand (src/assets/zone-maps.ts). Only the pictures a scene canvas draws (src/assets/scene-pictures.ts) keep a
 * bitmap and a palette; every other picture keeps its size, slots and areas. More than one 4096-px page is an error.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { PNG } from 'pngjs';
import { NATIVE_KEY } from '../src/assets/native-index.ts';
import { clientErrors } from '../src/assets/client.ts';
import { keepsPixels } from '../src/assets/scene-pictures.ts';
import { pictureSize, type ArtPicture, type ClientPicture, type PixelIcon, type ZoneScene } from '../src/assets/types.ts';
import { BASE } from '../src/content/index.ts';
import { ITEM_KINDS } from '../src/sim/types.ts';
import { loadContent } from './lib/content.ts';
import { itemIconNames, kindPools, readTable, type Table } from './lib/item-icons.ts';
import { geometry, optionErrors, nativeTwin, PIXELIZE_DEFAULTS, pixelize, type PixelizeOptions, type Rgba } from './lib/pixelize.ts';
import { atlasOf } from './lib/native-pack.ts';
import { edgeNine } from './lib/atlas.ts';
import { buildBanner, compose, COMPOSITES, cutSlice, DEFAULT_UI, mergeUiSpec, scaleAreas, SPELL_ICON, TALENT_BACKGROUND, talentBackground, type MapArt, type Slice } from './lib/ui-spec.ts';
import { talentBgId } from '../src/assets/talents.ts';
import { stitchWorld, ZONE_FILE } from './lib/world-art.ts';
import { ICON_PREFIX, matchZoneIcons, sceneFromIcon, zoneFileNames } from './lib/zone-scene.ts';
import { liquidOf, zoneWaters } from './lib/water.ts';

/** The raw exports out of the game client (gitignored). */
const ROOT = 'local/client';
const D = PIXELIZE_DEFAULTS;
const { values } = parseArgs({
  options: {
    src: { type: 'string', default: `${ROOT}/icons` },
    'ui-src': { type: 'string', default: ROOT },
    out: { type: 'string', default: 'src/assets/client.json' },
    'items-table': { type: 'string', default: `${ROOT}/Item.csv` },
    manifest: { type: 'string', default: `${ROOT}/ManifestInterfaceData.csv` },
    ui: { type: 'string', default: `${ROOT}/ui.json` },
    size: { type: 'string', default: String(D.size) },
    colors: { type: 'string', default: String(D.colors) },
    crop: { type: 'string', default: String(D.crop) },
    saturation: { type: 'string', default: String(D.saturation) },
    dither: { type: 'string', default: D.dither },
    'atlas-out': { type: 'string', default: 'src/assets/ui-atlas.png' },
    'zone-maps-out': { type: 'string', default: 'src/assets/zone-maps' },
  },
});

/** The native twins, by key (src/assets/native-index.ts NATIVE_KEY); the first of two same keys wins. */
const twins = new Map<string, Rgba>();
/** Records the native twin of a picture, under its key. */
function twin(key: string, part: Rgba, o: PixelizeOptions): void {
  if (!twins.has(key)) twins.set(key, nativeTwin(part, o));
}

/**
 * What client.json keeps of a picture of `section` cut from `part` with `o`: its bitmap and palette when a scene draws it
 * (scene-pictures.ts), else only its size, which `geometry` gives as `pixelize` does. The twin goes in the atlas either way.
 */
function picture(section: string, id: string, part: Rgba, o: PixelizeOptions, key?: string): ClientPicture {
  if (key) twin(key, part, o);
  if (keepsPixels(section, id)) return pixelize(part, o);
  const g = geometry(part, o);
  return { size: [g.w, g.h] };
}

function fail(lines: string[]): never {
  console.error(lines.join('\n'));
  process.exit(1);
}

function readJson(path: string): unknown {
  if (!existsSync(path)) return undefined;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    fail([`${path}: ${(e as Error).message}`]);
  }
}

/** Options for item icons (the command line); the other pictures take theirs from their slice. */
const opts: PixelizeOptions = {
  ...D,
  size: Number(values.size),
  colors: Number(values.colors),
  crop: Number(values.crop),
  saturation: Number(values.saturation),
  dither: values.dither as PixelizeOptions['dither'],
};
const bad = optionErrors(opts);
if (bad.length) fail(bad);

/** How to get the client's pictures out of the game client, for a run that finds none. */
const EXPORT_HELP = [
  'Export them once from your own game client, as PNG:',
  '  - wow.export: open your Classic install, filter the textures on "interface/icons" (and "interface/glues/charactercreate",',
  '    "interface/glues/common", "interface/glues/login" and "interface/glues/characterselect": the login and character select),',
  '    select all, export as PNG;',
  '  - or CASCExplorer: extract them (.blp files), then convert them to PNG.',
  `Put the icons in ${values.src} and the interface folders under ${values['ui-src']} (as exported), then run this again.`,
];

/* ---------- item icons ---------- */

// Icon files by lower-case base name; subfolders are fine, the first of two same names wins. The spells' icons and the
// zone vignettes come from there too.
const src = values.src;
if (!existsSync(src)) mkdirSync(src, { recursive: true });
const files = new Map<string, string>();
for (const rel of (readdirSync(src, { recursive: true }) as string[]).sort()) {
  if (extname(rel).toLowerCase() !== '.png') continue;
  const name = basename(rel, extname(rel)).toLowerCase();
  if (!files.has(name)) files.set(name, join(src, rel));
}
const names = [...files.keys()];
if (!files.size) fail([`Nothing to pixelize: no icon PNG in ${src}.`, ...EXPORT_HELP]);

/** One of the client's tables (wow.export's CSV), or the run stops saying how to get it. */
function clientTable(path: string): Table {
  if (!existsSync(path)) {
    fail([
      `No ${path}: the item icons come from the client's own tables.`,
      "In wow.export's Data tab, export the client's tables as CSV into local/client (Item and ManifestInterfaceData are",
      'the ones read here), then run this again.',
    ]);
  }
  return readTable(readFileSync(path, 'utf8'));
}

// Every world item takes its own icon, by the client's tables; each icon is pixelized once. A missing one is an error:
// nothing is written until every item has its icon.
const world = loadContent().items;
const itemIds = Object.keys(world).sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)) || (a < b ? -1 : a > b ? 1 : 0));
const { byItem, problems } = itemIconNames(itemIds, clientTable(values['items-table']), clientTable(values.manifest));
// The achievements' icons (the world's own names, which the importer checked exist in the icon folder) join the same pool.
const achievements = Object.fromEntries(loadContent().achievements.map((a) => [a.id, a.icon.toLowerCase()]));
// The professions' icons (the world's names, checked by the importer) join it too: { profession id: icon name }.
const professions = Object.fromEntries(
  [...(((loadContent() as unknown as { professions?: Array<{ id: string; icon: string }> }).professions ?? [])), ...((loadContent() as unknown as { crafting?: { professions: Array<{ id: string; icon: string }> } }).crafting?.professions ?? [])].map((p) => [p.id, p.icon.toLowerCase()]),
);
const used = [...new Set([...byItem.values(), ...Object.values(achievements), ...Object.values(professions)])].sort();
const notExported = used.filter((n) => !files.has(n));
if (problems.length || notExported.length) {
  const whose = (n: string) => [
    ...itemIds.filter((id) => byItem.get(id) === n).map((id) => `${id} ${world[id].name}`),
    ...Object.keys(achievements).filter((id) => achievements[id] === n).map((id) => `achievement ${id}`),
    ...Object.keys(professions).filter((id) => professions[id] === n).map((id) => `profession ${id}`),
  ];
  fail([
    `Not written: ${problems.length} world items without an icon, ${notExported.length} item icons not exported.`,
    ...problems.map((p) => {
      const it = world[p.split(': ')[0]];
      return `  ${p}${it ? ` (${it.name})` : ''}`;
    }),
    ...notExported.map((n) => `  ${n}.png is not in ${src} (${whose(n).join(', ')}): export Interface/Icons/${n}.blp as PNG`),
  ]);
}
const icons: Record<string, ClientPicture> = {};
const unreadable: string[] = [];
for (const n of used) {
  try {
    const png = PNG.sync.read(readFileSync(files.get(n)!));
    icons[n] = picture('icons', n, png, opts, NATIVE_KEY.item(n));
  } catch (e) {
    unreadable.push(`  ${files.get(n)}: ${(e as Error).message}`);
  }
}
if (unreadable.length) fail(['Not written: unreadable item icons:', ...unreadable]);
const items = Object.fromEntries(itemIds.map((id) => [id, byItem.get(id)!]));
const kinds = kindPools(itemIds.map((id) => ({ id, kind: world[id].kind })), byItem);
const itemReport = ITEM_KINDS.map((k) => {
  const own = itemIds.some((id) => world[id].kind === k);
  return `  ${k.padEnd(9)} ${String(kinds[k]?.length ?? 0).padStart(4)} icons${own ? '' : kinds[k] ? ' (no item of its own: borrowed)' : ' → none: the game needs one'}`;
});

/* ---------- interface textures ---------- */

const { spec, errors: uiErrors } = mergeUiSpec(readJson(values.ui));
if (uiErrors.length) fail([`${values.ui}:`, ...uiErrors.map((e) => `  ${e}`)]);

function readTexture(file: string): Rgba | string {
  const path = join(values['ui-src'], file);
  try {
    return existsSync(path) ? PNG.sync.read(readFileSync(path)) : `missing ${path}`;
  } catch (e) {
    return `${path}: ${(e as Error).message}`;
  }
}

/** An exported texture, or one the client draws from several (ui-spec.ts COMPOSITES), put together. */
const textures = new Map<string, Rgba | string>();
function texture(file: string): Rgba | string {
  if (!textures.has(file)) textures.set(file, COMPOSITES[file] ? compose(COMPOSITES[file], texture) : readTexture(file));
  return textures.get(file)!;
}

/** Pixelize options of a slice: its own, then the defaults; saturation and dither from the command line. */
function sliceOpts(s: Slice): PixelizeOptions {
  const own = Object.fromEntries((['size', 'height', 'colors', 'crop', 'transparent', 'brightness', 'opaque'] as const).filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));
  return { ...D, saturation: opts.saturation, dither: opts.dither, ...own };
}

function slice(s: Slice, section: string, id: string, key?: string): ClientPicture | string {
  const img = texture(s.file);
  if (typeof img === 'string') return img;
  const part = cutSlice(img, s);
  if (typeof part === 'string') return part;
  const o = sliceOpts(s);
  const errors = optionErrors(o);
  if (errors.length) return errors.join('; ');
  return picture(section, id, part, o, key);
}

/** Each section's atlas keys (the maps' arrow is not one: it is drawn on the map, which stays pixel). */
const SECTION_KEY: Record<string, (id: string) => string> = {
  classes: NATIVE_KEY.class,
  races: (id) => NATIVE_KEY.race(id, 'm'),
  racesF: (id) => NATIVE_KEY.race(id, 'f'),
  factions: NATIVE_KEY.faction,
  crests: NATIVE_KEY.crest,
  ui: NATIVE_KEY.ui,
};

const raceIds = BASE.races.map((r) => r.id);
const factionIds = (BASE.factions ?? []).map((f) => f.id);
const sections = {
  classes: { out: {} as Record<string, ClientPicture>, known: Object.keys(BASE.classes), what: 'class' },
  races: { out: {} as Record<string, ClientPicture>, known: raceIds, what: 'race' },
  racesF: { out: {} as Record<string, ClientPicture>, known: raceIds, what: 'race' },
  factions: { out: {} as Record<string, ClientPicture>, known: factionIds, what: 'faction' },
  crests: { out: {} as Record<string, ClientPicture>, known: factionIds, what: 'faction' },
  // The client's UI icons, and replacements for the game's drawn glyphs a ui.json may add.
  ui: { out: {} as Record<string, ClientPicture>, known: Object.keys(DEFAULT_UI.ui), what: 'UI icon' },
};
const uiReport: string[] = [];
for (const [section, { out, known, what }] of Object.entries(sections)) {
  const skipped: string[] = [];
  const entries = Object.entries(spec[section as keyof typeof sections]);
  for (const [id, s] of entries) {
    if (!known.includes(id)) {
      skipped.push(`${id}: not a ${what} id of the game`);
      continue;
    }
    const r = slice(s, section, id, SECTION_KEY[section](id));
    if (typeof r === 'string') skipped.push(`${id}: ${r}`);
    else out[id] = r;
  }
  const unmapped = section === 'ui' ? [] : known.filter((id) => !(id in out) && !entries.some(([e]) => e === id));
  uiReport.push(`  ${section.padEnd(9)} ${String(Object.keys(out).length).padStart(3)} of ${entries.length}${unmapped.length ? `; not in the spec: ${unmapped.join(', ')}` : ''}`);
  for (const sk of skipped) uiReport.push(`              skipped ${sk}`);
}

// A banner per faction, one slot per race of the faction (without factions, one "banner" for all the races).
// It keeps its full width and height ratio (crop 0), so its slots stay where they are.
const art: Record<string, ArtPicture> = {};
const r2 = (v: number) => Math.round(v * 100) / 100;
const columns = BASE.factions ? factionIds.map((f) => [f, BASE.races.filter((r) => r.faction === f).length] as const) : [];
for (const [id, b] of Object.entries(spec.banners)) {
  const n = columns.find(([f]) => f === id)?.[1];
  if (n === undefined) {
    uiReport.push(`  banner    skipped ${id}: not a faction id of the game`);
    continue;
  }
  const img = texture(b.file);
  const built = typeof img === 'string' ? img : buildBanner(img, b, n);
  if (typeof built === 'string') uiReport.push(`  banner    skipped ${id}: ${built}`);
  else {
    const bo = { ...sliceOpts(b), crop: 0, height: 0 };
    const px = picture('art', `banner:${id}`, built.img, bo, NATIVE_KEY.art(`banner:${id}`));
    const [pw, ph] = pictureSize(px);
    const sx = pw / built.img.width;
    const sy = ph / built.img.height;
    art[`banner:${id}`] = { ...px, slots: built.slots.map(([x, y, w, h]) => [r2(x * sx), r2(y * sy), r2(w * sx), r2(h * sy)] as const) };
    uiReport.push(`  banner    ${id}: ${pw}×${ph}, ${built.slots.length} slots`);
  }
}

// Unit frames: never cropped either, their areas scaled with them.
for (const [id, f] of Object.entries(spec.frames)) {
  const img = texture(f.file);
  const part = typeof img === 'string' ? img : cutSlice(img, f);
  if (typeof part === 'string') {
    uiReport.push(`  frame     skipped ${id}: ${part}`);
    continue;
  }
  const fo = { ...sliceOpts(f), crop: 0, height: 0 };
  const px = picture('art', id, part, fo, NATIVE_KEY.art(id));
  const [pw, ph] = pictureSize(px);
  art[id] = { ...px, areas: scaleAreas(f, pw, ph) };
  uiReport.push(`  frame     ${id}: ${pw}×${ph}, areas ${Object.keys(f.areas).join(', ')}`);
}

// The main menu bar's, the quest log's, the controls' and the bag's pieces, like the unit frames, but a piece may
// be stretched to its height (the XP bar).
for (const [section, pieces] of [['bar', spec.bar], ['quest', spec.quest], ['widgets', spec.widgets], ['windows', spec.windows], ['bag', spec.bag]] as const) {
  for (const [id, f] of Object.entries(pieces)) {
    const img = texture(f.file);
    const part = typeof img === 'string' ? img : cutSlice(img, f);
    const o = { ...sliceOpts(f), crop: 0 };
    const bad = typeof part === 'string' ? part : optionErrors(o).join('; ');
    if (typeof part === 'string' || bad) {
      uiReport.push(`  ${section.padEnd(9)} skipped ${id}: ${bad}`);
      continue;
    }
    const px = picture('art', id, part, o, NATIVE_KEY.art(id));
    const [pw, ph] = pictureSize(px);
    art[id] = { ...px, areas: scaleAreas(f, pw, ph) };
    const areas = Object.keys(f.areas ?? {});
    uiReport.push(`  ${section.padEnd(9)} ${id}: ${pw}×${ph}${areas.length ? `, areas ${areas.join(', ')}` : ''}`);
  }
}

// Tooltips' and dialogs' borders: the edge file put around an empty middle, `cell` pixels a cell, with the
// area where the game starts the background (inside its insets).
for (const [id, b] of Object.entries(spec.backdrops)) {
  const img = texture(b.file);
  const nine = typeof img === 'string' ? img : edgeNine(img);
  const side = 3 * b.cell;
  const o: PixelizeOptions = { ...D, saturation: opts.saturation, dither: opts.dither, colors: b.colors ?? D.colors, brightness: b.brightness ?? D.brightness, size: side, height: side, crop: 0, transparent: true };
  const bad = typeof nine === 'string' ? nine : optionErrors(o).join('; ');
  if (typeof nine === 'string' || bad) {
    uiReport.push(`  backdrop  skipped ${id}: ${bad}`);
    continue;
  }
  const i = r2((b.inset * b.cell * 3) / nine.height);
  art[id] = { ...picture('art', id, nine, o, NATIVE_KEY.art(id)), areas: { inner: [i, i, r2(side - 2 * i), r2(side - 2 * i)] } };
  uiReport.push(`  backdrop  ${id}: ${side}×${side}, cells of ${b.cell}, background ${i} in`);
}

/* ---------- spell icons ---------- */

// By icon name: the icon of every spell of every class line, of every demon's line and of every hunter pet family's line (and the general ones) of the world (`SpellDef.icon`, from the importer,
// required), of every world spell with an aura effect (the buff frame shows them; one without an icon is tolerated and reported),
// plus the rest spell's (the spec). Each is pixelized once, from the icon folder; a missing file is an error, like an item's.
const content = loadContent();
const spellIconNames = new Set<string>(Object.values(spec.spells).map((f) => f.toLowerCase()));
const hunterPets = content.hunterPets ? [content.hunterPets.general, ...Object.values(content.hunterPets.families).map((f) => f.lines)] : [];
const lineSets = [...Object.values(content.classSpells).map((c) => c.lines), ...Object.values(content.petSpells).map((p) => p.lines), ...hunterPets];
for (const lines of lineSets) {
  for (const line of lines) {
    for (const rank of line.ranks) {
      const icon = content.spells[rank.id]?.icon;
      if (!icon) fail([`Not written: the spell ${rank.id} of the line "${line.line}" has no icon.`]);
      spellIconNames.add(icon.toLowerCase());
    }
  }
}
const auraNoIcon: string[] = [];
let auraSpells = 0;
for (const sp of Object.values(content.spells)) {
  if (!sp.effects.some((e) => e.kind === 'aura')) continue;
  auraSpells++;
  if (sp.icon) spellIconNames.add(sp.icon.toLowerCase());
  else auraNoIcon.push(`${sp.id} ${sp.name}`);
}
// Every talent's icon and every tree's: Classic's talents and trees, each a spell icon of the client.
for (const t of Object.values(content.talents)) spellIconNames.add(t.icon.toLowerCase());
for (const t of content.talentTabs) spellIconNames.add(t.icon.toLowerCase());
// Every racial's icon: the creation screen and the character window draw them (the actives' spells are in `content.spells`, their icon the racial's own).
for (const list of Object.values(content.racials)) for (const r of list) spellIconNames.add(r.icon.toLowerCase());
// The professions' gathering spells (the cast bar names them with their own icon).
for (const pr of content.professions) for (const id of pr.castSpells) {
  const icon = content.spells[id]?.icon;
  if (!icon) fail([`Not written: the gathering spell ${id} of ${pr.name} has no icon.`]);
  spellIconNames.add(icon.toLowerCase());
}
const spells: Record<string, PixelIcon> = {};
const spellMissing: string[] = [];
for (const name of [...spellIconNames].sort()) {
  const path = files.get(name);
  if (!path) {
    spellMissing.push(name);
    continue;
  }
  const so = { ...D, saturation: opts.saturation, dither: opts.dither, ...SPELL_ICON };
  const spng = PNG.sync.read(readFileSync(path));
  spells[name] = pixelize(spng, so);
  twin(NATIVE_KEY.spell(name), spng, so);
}
if (spellMissing.length) {
  fail([
    `Not written: ${spellMissing.length} spell icons not in ${src}:`,
    ...spellMissing.map((n) => `  ${n}.png`),
    'Export them from the client (wow.export, the interface icons), then run this again.',
  ]);
}
// The talent trees' backgrounds: each tab's four quarters (talentframe/<bg>-topleft…) put together, one art picture a tab (`talentBg:<bg>`).
const talentBgs = [...new Set(content.talentTabs.map((t) => t.bg))].sort();
for (const bg of talentBgs) {
  const img = compose(talentBackground(bg), texture);
  if (typeof img === 'string') fail([`Not written: the talent background ${bg}: ${img}`]);
  const o = { ...sliceOpts({ file: '', ...TALENT_BACKGROUND }), crop: 0 };
  art[talentBgId(bg)] = picture('art', talentBgId(bg), img as Rgba, o, NATIVE_KEY.art(talentBgId(bg)));
}
uiReport.push(`  talents   ${talentBgs.length} tree backgrounds, ${content.talentTabs.length} tabs and ${Object.keys(content.talents).length} talents' icons among the spells`);
uiReport.push(`  spells    ${String(Object.keys(spells).length).padStart(3)} icons, for ${Object.values(content.classSpells).reduce((n, c) => n + c.lines.length, 0)} class lines, ${Object.values(content.petSpells).reduce((n, p) => n + p.lines.length, 0)} demon lines, ${hunterPets.reduce((n, l) => n + l.length, 0)} hunter pet lines and ${auraSpells} aura spells (${auraNoIcon.length} without an icon${auraNoIcon.length ? `: ${auraNoIcon.join(', ')}` : ''})`);

/* ---------- fonts ---------- */

// The client's fonts as they are (a font isn't pixelized), in base64; the game registers them at boot.
const fonts: Record<string, string> = {};
for (const [id, file] of Object.entries(spec.fonts)) {
  const path = join(values['ui-src'], file);
  if (!existsSync(path)) {
    uiReport.push(`  font      skipped ${id}: no ${path}`);
    continue;
  }
  const data = readFileSync(path);
  fonts[id] = data.toString('base64');
  uiReport.push(`  font      ${id}: ${file}, ${(data.length / 1024).toFixed(0)} KB`);
}

/* ---------- maps ---------- */

// Never cropped: the importer lays the zones out in the world map's frame.
const mapOpts = (m: MapArt): PixelizeOptions => ({ ...D, saturation: opts.saturation, dither: opts.dither, ...m, crop: 0, transparent: false });
function map(img: Rgba | string, m: MapArt): PixelIcon | string {
  if (typeof img === 'string') return img;
  const o = mapOpts(m);
  const errors = optionErrors(o);
  return errors.length ? errors.join('; ') : pixelize(img, o);
}
const size = (p: PixelIcon) => `${p.bitmap[0].length}×${p.bitmap.length}, ${Object.keys(p.palette).length} colors`;

// The zone map files: their pictures, and the zone names the scenes match vignettes with.
const zoneDir = join(values['ui-src'], (spec.maps.zones ?? DEFAULT_UI.maps.zones!).dir);
const zoneFiles = existsSync(zoneDir) ? readdirSync(zoneDir).filter((f) => ZONE_FILE.test(f)).sort() : [];

/** Each zone map's native twin, written one PNG a zone (too big for the atlas's page: src/assets/zone-maps.ts). */
const zoneTwins = new Map<string, Rgba>();

const maps = spec.maps;
if (maps.world) {
  // The world map is a window's picture, not a scene's: size only, with a native twin the window draws (scene-pictures.ts).
  const img = stitchWorld(values['ui-src']);
  const o = mapOpts(maps.world);
  const errors = typeof img === 'string' ? [img] : optionErrors(o);
  if (errors.length) uiReport.push(`  world map   skipped: ${errors.join('; ')}`);
  else {
    const r = picture('art', 'worldMap', img as Rgba, o, NATIVE_KEY.art('worldMap'));
    art.worldMap = r;
    uiReport.push(`  world map   ${(r as { size: readonly number[] }).size.join('×')}, native twin in the atlas`);
  }
}
if (maps.zones) {
  const skipped: string[] = [];
  let first: PixelIcon | null = null;
  for (const f of zoneFiles) {
    const id = ZONE_FILE.exec(f)![1];
    if (art[`zoneMap:${id}`]) continue;
    let img: Rgba | string;
    try {
      img = PNG.sync.read(readFileSync(join(zoneDir, f)));
    } catch (e) {
      img = (e as Error).message;
    }
    const r = map(img, maps.zones);
    if (typeof r === 'string') skipped.push(`${f}: ${r}`);
    else {
      art[`zoneMap:${id}`] = r;
      zoneTwins.set(id, nativeTwin(img as Rgba, mapOpts(maps.zones)));
      first ??= r;
    }
  }
  const n = zoneFiles.length - skipped.length;
  uiReport.push(`  zone maps ${String(n).padStart(3)} of ${zoneFiles.length} in ${zoneDir}${first ? ` (${size(first)} for the first)` : ''}`);
  for (const sk of skipped) uiReport.push(`              skipped ${sk}`);
}
if (maps.arrow) {
  const r = slice(maps.arrow, 'art', 'mapArrow');
  if (typeof r === 'string') uiReport.push(`  map arrow   skipped: ${r}`);
  else {
    art.mapArrow = r;
    uiReport.push(`  map arrow   ${size(r as PixelIcon)}`);
  }
}

/* ---------- zone scenes ---------- */

// Each zone's biome from the spec, its colors from its vignette: the one ui.json names, else the one
// of the zone it is `like`, else the one matching its names. A zone without one stays a forest.
const scenes: Record<string, ZoneScene> = {};
const zoneNames: Array<{ id: string; names: string[] }> = [];
for (const f of zoneFiles) {
  const z = zoneFileNames(f);
  if (z && !zoneNames.some((o) => o.id === z.id)) zoneNames.push(z);
}
const vignettes = names.filter((n) => n.startsWith(ICON_PREFIX));
const matched = matchZoneIcons(zoneNames, vignettes);
const noVignette: string[] = [];
const sceneSkips: string[] = [];
for (const z of zoneNames) {
  const e = spec.scenes[z.id] ?? {};
  const icon = e.icon?.toLowerCase() ?? matched.get(e.like !== undefined ? String(e.like) : z.id);
  if (!icon || !files.has(icon)) {
    if (spec.scenes[z.id]) noVignette.push(`${z.id} ${z.names[0]}${e.icon ? ` (${e.icon}: not in ${src})` : ''}`);
    continue;
  }
  try {
    scenes[`zone:${z.id}`] = sceneFromIcon(PNG.sync.read(readFileSync(files.get(icon)!)), e.props ?? 'trees', e.decor);
  } catch (err) {
    sceneSkips.push(`${z.id} ${icon}: ${(err as Error).message}`);
  }
}
if (zoneNames.length) {
  const others = zoneNames.filter((z) => !spec.scenes[z.id] && !scenes[`zone:${z.id}`]).length;
  uiReport.push(`  zone scenes ${String(Object.keys(scenes).length).padStart(3)} of ${zoneNames.length} zones, from ${vignettes.length} vignettes${others ? ` (${others} zones outside the spec have none)` : ''}`);
  if (noVignette.length) uiReport.push(`              no vignette, a forest: ${noVignette.join(', ')}`);
  for (const sk of sceneSkips) uiReport.push(`              skipped ${sk}`);
  const unknown = Object.keys(spec.scenes).filter((id) => !zoneNames.some((z) => z.id === id));
  if (unknown.length) uiReport.push(`              in the spec, but no zone map file: ${unknown.join(', ')}`);
}

/* ---------- the road's water (issue #487) ---------- */

// The client's two water textures, 30 grey frames each (exported by wow.export into liquids/), and each zone's water colours from its light.
const LIQUID_FILES = { lake: 'lake_a', ocean: 'ocean_h' } as const;
const liquidDir = join(values['ui-src'], 'liquids');
const liquids = Object.fromEntries(
  Object.entries(LIQUID_FILES).map(([kind, name]) => {
    const files = Array.from({ length: 30 }, (_, i) => join(liquidDir, `${name}.${i + 1}.png`));
    const lacking = files.filter((f) => !existsSync(f));
    if (lacking.length)
      fail([`No ${lacking[0]}: the road's water is the client's (LiquidType.csv, XTextures\\${kind === 'lake' ? 'river' : 'ocean'}\\${name}.%d.blp).`, `Export its 30 frames with wow.export into ${liquidDir} (docs/commands/import-and-pixelize.md), then run this again.`]);
    return [kind, liquidOf(files.map((f) => PNG.sync.read(readFileSync(f))))];
  }),
);
const waters = zoneWaters(content.zones, clientTable(join(values['ui-src'], 'Light.csv')), clientTable(join(values['ui-src'], 'LightData.csv')));
uiReport.push(`  water       ${Object.keys(liquids).length} textures of 30 frames, the colours of ${Object.keys(waters).length} zones`);

/* ---------- write ---------- */

const { classes, races, racesF, factions, crests, ui } = Object.fromEntries(Object.entries(sections).map(([k, s]) => [k, s.out]));

console.log(`Item icons: ${itemIds.length} items and ${Object.keys(achievements).length} achievements, ${used.length} icons (of ${files.size} files in ${src}); the pools by kind:\n${itemReport.join('\n')}`);
console.log(`Interface, from ${values['ui-src']}:\n${uiReport.join('\n')}`);

// Every sized picture and every kept one has a twin, but the zone maps and the arrow (drawn on canvases, which stay pixel).
const stays = (id: string) => id === 'mapArrow' || id.startsWith('zoneMap:');
const lacking = [
  ...Object.keys(art).filter((id) => !stays(id) && !twins.has(NATIVE_KEY.art(id))).map(NATIVE_KEY.art),
  ...Object.keys(icons).filter((n) => !twins.has(NATIVE_KEY.item(n))).map(NATIVE_KEY.item),
  ...Object.keys(spells).filter((n) => !twins.has(NATIVE_KEY.spell(n))).map(NATIVE_KEY.spell),
  ...Object.entries(sections).flatMap(([section, { out }]) => Object.keys(out).filter((id) => !twins.has(SECTION_KEY[section](id))).map(SECTION_KEY[section])),
];
if (lacking.length) fail([`Not written: ${lacking.length} pictures without a native twin:`, ...lacking.slice(0, 40).map((k) => `  ${k}`)]);

// The atlas: every twin in one page, or an error.
const keys = [...twins.keys()].sort();
let atlas: ReturnType<typeof atlasOf>;
try {
  atlas = atlasOf(keys.map((key) => ({ key, width: twins.get(key)!.width, height: twins.get(key)!.height })));
} catch (e) {
  fail([`Not written: ${(e as Error).message}`]);
}
const client = { options: opts, atlas, icons, items, achievements, professions, kinds, classes, races, racesF, factions, crests, ui, art, scenes, liquids, waters, spells, fonts };

// Every picture the game asks for, or nothing written: the game would fail at boot on what is missing.
const errors = clientErrors(client);
if (errors.length) fail([`\nNot written: the client's pictures lack what the game needs (src/assets/client.ts):`, ...errors.map((e) => `  ${e}`)]);

const page = new PNG({ width: atlas.width, height: atlas.height });
for (const key of keys) {
  const [x, y, w, h] = atlas.rects[key];
  const t = twins.get(key)!;
  for (let j = 0; j < h; j++) Buffer.from(t.data.buffer, t.data.byteOffset + j * w * 4, w * 4).copy(page.data, ((y + j) * atlas.width + x) * 4);
}
const zoneDir2 = values['zone-maps-out'];
mkdirSync(zoneDir2, { recursive: true });
let zoneBytes = 0;
for (const [id, t] of zoneTwins) {
  const z = new PNG({ width: t.width, height: t.height });
  Buffer.from(t.data.buffer, t.data.byteOffset, t.data.byteLength).copy(z.data);
  const zp = PNG.sync.write(z, { colorType: 6 });
  zoneBytes += zp.length;
  writeFileSync(join(zoneDir2, `${id}.png`), zp);
}
console.log(`Wrote ${zoneTwins.size} zone maps in ${zoneDir2} (${(zoneBytes / 1048576).toFixed(1)} MB).`);
const png = PNG.sync.write(page, { colorType: 6 });
mkdirSync(dirname(values['atlas-out']), { recursive: true });
writeFileSync(values['atlas-out'], png);
mkdirSync(dirname(values.out), { recursive: true });
const json = JSON.stringify(client);
writeFileSync(values.out, json);
console.log(`\nWrote ${values['atlas-out']} (${atlas.width}×${atlas.height}, ${keys.length} twins, ${(png.length / 1048576).toFixed(1)} MB) and ${values.out} (${(json.length / 1024).toFixed(0)} KB; items ${opts.size}×${opts.size}, ${opts.colors} colors, dither ${opts.dither}).`);
console.log('npm run dev picks them up on reload.');
