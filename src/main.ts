import { tr } from './i18n/index.ts';
import './styles/main.css';
import clientUrl from './assets/client.json?url';
import timingUrl from './assets/sheets/timing.json?url';
import townUrl from './assets/sheets/town.json?url';
import floraUrl from './assets/sheets/flora.json?url';
import transportsUrl from './assets/sheets/transports.json?url';
import gluesUrl from './assets/sheets/glues.json?url';
import zoneAreasUrl from './assets/zone-maps/areas.json?url';
import { assets, initAssets, loadFonts } from './assets/index.ts';
import { loadAtlas } from './assets/native.ts';
import { FLORA_SHEET_URLS, GLUE_SHEET_URLS, HERO_SHEET_URLS, MONSTER_SHEET_URLS, NODE_SHEET_URLS, NPC_SHEET_URLS, OBJECT_SHEET_URLS, RIDER_SHEET_URLS, STEED_SHEET_URLS, TOWN_SHEET_URLS, TRANSPORT_SHEET_URLS, UI_ATLAS_URLS, ZONE_MAP_URLS } from './assets/sheet-urls.ts';
import { initZoneMaps } from './assets/zone-maps.ts';
import { initZoneAreas } from './assets/zone-areas.ts';
import { initSheets, initFloraInfo, initGlueInfo, initSheetTiming, initTownInfo, initTransportInfo, loadFloraSheets, loadGlueSheets, loadHeroSheets, loadNodeSheets, loadNpcSheets, loadObjectSheets, loadSteedSheets, loadTownSheets, loadTransportSheets } from './assets/sheets.ts';
import worldUrl from './content/world.json?url';
import { localizeWorld } from './content/names.ts';
import { trLine } from './i18n/index.ts';
import { fetchNames, localizeBase } from './i18n/files.ts';
import walkGridsUrl from './assets/walk-grids.bin.gz?url';
import { fetchWalkGrids } from './assets/walk-grids.ts';
import { assertContent, BASE, buildContent } from './content/index.ts';
import type { Content } from './content/types.ts';
import { joinSave } from './save/roster.ts';
import { addStoredHero, claimSave, readRoster, setLastHero, setNotesSeen, writeSave } from './save/storage.ts';
import { loadSceneSheets } from './render/sheet.ts';
import { Game } from './sim/game.ts';
import { newSave } from './sim/player.ts';
import { startApp } from './ui/app.ts';
import { bootFailed, bootJsonEach, bootSheets, bootStage, hideBoot, initBoot, painted, showBoot } from './ui/boot.ts';
import { showCharSelect } from './ui/charselect.ts';
import { showCreation } from './ui/create.ts';
import { snapshotScreen } from './ui/life.ts';
import { playLogin } from './ui/login.ts';
import { absence, bootCatchUp } from './ui/offline.ts';
import { initScreen } from './ui/screen.ts';
import { initSkin } from './ui/skin.ts';
import { GAME } from './ui/version.ts';

/** `?seed=123` replays a session; otherwise every visit gets a fresh seed. */
function sessionSeed(): number {
  const q = Number(new URLSearchParams(location.search).get('seed'));
  if (Number.isInteger(q) && q > 0) return q;
  return crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
}

// The save is this tab's from now on: another tab of the game writes its last state and stops while the world loads,
// so the save read below is the newest (save/storage.ts).
claimSave();

// The loading screen (ui/boot.ts) is up from the first paint: its bar follows each stage below.
initBoot();

// The sheets' files are registered now (their URLs only: the glue scenes and the heroes load below).
initSheets({ heroes: HERO_SHEET_URLS, monsters: MONSTER_SHEET_URLS, steeds: STEED_SHEET_URLS, riders: RIDER_SHEET_URLS, objects: OBJECT_SHEET_URLS, nodes: NODE_SHEET_URLS, npcs: NPC_SHEET_URLS, town: TOWN_SHEET_URLS, transports: TRANSPORT_SHEET_URLS, flora: FLORA_SHEET_URLS, glues: GLUE_SHEET_URLS });
initZoneMaps(ZONE_MAP_URLS);

// Everything starts downloading at once (Vite emits these beside the scripts: too big to bundle; the base comes with the code), but the
// client's pictures, the glue scenes' and the fonts are awaited first: they are what the login screen and the loading bar are made of.
const [clientP, gluesP, worldP, timingP, townP, floraP, transportsP, zoneAreasP] = bootJsonEach([clientUrl, gluesUrl, worldUrl, timingUrl, townUrl, floraUrl, transportsUrl, zoneAreasUrl], 0, 0.7, tr('Téléchargement du monde…'));
// The zones' walk grids (about 1 MB gzipped) come beside the world: the walks follow their paths.
const gridsP = fetchWalkGrids(walkGridsUrl);
// Classic's names in the game's language, laid over the world (content/names.ts); the world's own are English.
const namesP = fetchNames();

try {
  initAssets(await clientP);
  // The UI's atlas page, decoded before the first screen is skinned: a missing or mismatched page stops the boot.
  await loadAtlas(assets().atlas, UI_ATLAS_URLS['./ui-atlas.png']);
  initGlueInfo(await gluesP);
  // The client's backdrops and controls (ui/skin.ts), for everything from here on: the login, the select, the creation
  // screen, the catch-up's progress bar, the game.
  initScreen();
  initSkin();
  await Promise.all([loadFonts(), loadGlueSheets()]);
  // The screen as the page serves it, skinned: a logout puts it back (ui/life.ts) for the next hero.
  snapshotScreen(document.getElementById('screen')!);
} catch (e) {
  bootFailed(e);
  throw e;
}

/** The rest of the boot: the world and its checks, the sheets the screens draw (the heroes, the steeds, the Town…). */
async function loadRest(): Promise<Content> {
  const [names, world, walkGrids, timing, town, flora, transportsInfo, zoneAreas] = await Promise.all([namesP, worldP, gridsP, timingP, townP, floraP, transportsP, zoneAreasP]);
  bootStage(0.7, tr('Préparation du monde…'));
  await painted();
  const content = assertContent(buildContent(localizeBase(BASE), localizeWorld(world, names, trLine), walkGrids));
  // Each row's own pace and stride (render/clock.ts reads them): the legs follow the road at the clip's.
  initSheetTiming(timing);
  initTownInfo(town);
  initFloraInfo(flora);
  initTransportInfo(transportsInfo);
  // Which zone each chunk of the terrain is (issue #475): the road draws the zone under the hero.
  initZoneAreas(zoneAreas);
  // The 80 heroes (the select and the creation screen draw them), the steeds and the road chest now; a scene's creatures and riders once the game exists.
  await bootSheets(() => Promise.all([loadHeroSheets(), loadSteedSheets(), loadObjectSheets(), loadNodeSheets(), loadNpcSheets(), loadTownSheets(), loadTransportSheets(), loadFloraSheets()]), 0.76, 0.95, tr('Chargement des personnages…'));
  return content;
}

const loading = loadRest();
let content: Content;
try {
  // The login covers the loading screen while the rest loads: its progress frame takes the bar's place.
  hideBoot();
  await playLogin({ account: localizeBase(BASE).glue.account, ready: loading });
  content = await loading;
} catch (e) {
  bootFailed(e);
  throw e;
}

/** Where the roster was read from at boot (the debug hook's `saveFrom`). */
const from = readRoster(content).from;

/**
 * Enters the world as the hero `id`: the time away is played first, on a game of its own, only for the hero who was in the world
 * when the page was left (`roster.last`; no other hero idles while away, and the shared guild is never caught up twice), then
 * the live game starts from the save it ends with. `fresh`: the hero was just made. Resolves when the player logs out (the Game Menu:
 * the game is torn down in-page, ui/app.ts), back to the character select.
 */
async function enterWorld(id: string, fresh: boolean): Promise<void> {
  // This tab plays the save from now on (it may have been handed over to another tab while the select was up).
  claimSave();
  const seed = sessionSeed();
  const { roster } = readRoster(content);
  const save = joinSave(roster, id, content);
  // The time away since the roster was written (`savedAt`) is played with its progress bar in the game's dialog skin (in the
  // loading screen's place).
  let caught: Awaited<ReturnType<typeof bootCatchUp>> = null;
  if (!fresh && id === roster.last) {
    try {
      caught = await bootCatchUp(save, content, seed, absence(roster.savedAt, Date.now()));
    } catch (e) {
      console.error(`[offline] catch-up failed, the game goes on from the save:
${(e as Error).stack ?? e}`);
    }
  }
  const game = new Game({ seed, save: caught?.save ?? save, content, combatLog: true });
  // Saved at once, with the hero as the one the select opens on, so a reload doesn't catch the same absence up again. A hero
  // who enters on this version needn't read its notes later (a new one's are news only from the next version on).
  setNotesSeen(GAME.version, content);
  setLastHero(id, content);
  writeSave(game, id);
  showBoot(0.95, fresh ? tr('Entrée dans le monde…') : tr('Chargement de la zone…'));
  await bootSheets(() => loadSceneSheets(game), 0.95, 1, fresh ? tr('Entrée dans le monde…') : tr('Chargement de la zone…'));
  hideBoot();
  await new Promise<void>((done) => {
    startApp(game, { seed, saveFrom: from }, fresh, caught?.report ?? null, id, done);
  });
}

// The character select, until a hero enters the world. An empty roster (the first visit) goes straight to the creation screen.
for (;;) {
  const { roster } = readRoster(content);
  if (roster.chars.length) {
    hideBoot();
    const pick = await showCharSelect(content, roster);
    if (pick.kind === 'enter') {
      await enterWorld(pick.id, false);
      continue;
    }
    // « Retour »: the login plays again, with nothing left to load.
    if (pick.kind === 'back') {
      await playLogin({ account: localizeBase(BASE).glue.account, ready: Promise.resolve() });
      continue;
    }
  }
  hideBoot();
  const hero = await showCreation(content, readRoster(content).roster);
  // « Retour » from the creation screen: the select again.
  if (!hero) continue;
  // The new hero joins their faction's guild and finder reputation when it has any (save/roster.ts addHero).
  const id = addStoredHero(newSave(content, hero), content);
  if (id === null) continue;
  await enterWorld(id, true);
}
