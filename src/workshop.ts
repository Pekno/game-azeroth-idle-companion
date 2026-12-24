import './styles/workshop.css';
import clientUrl from './assets/client.json?url';
import timingUrl from './assets/sheets/timing.json?url';
import townUrl from './assets/sheets/town.json?url';
import floraUrl from './assets/sheets/flora.json?url';
import gluesUrl from './assets/sheets/glues.json?url';
import transportsUrl from './assets/sheets/transports.json?url';
import zoneAreasUrl from './assets/zone-maps/areas.json?url';
import { assets, initAssets, loadFonts } from './assets/index.ts';
import { FLORA_SHEET_URLS, GLUE_SHEET_URLS, HERO_SHEET_URLS, MONSTER_SHEET_URLS, NODE_SHEET_URLS, NPC_SHEET_URLS, OBJECT_SHEET_URLS, RIDER_SHEET_URLS, STEED_SHEET_URLS, TOWN_SHEET_URLS, TRANSPORT_SHEET_URLS, UI_ATLAS_URLS, ZONE_MAP_URLS } from './assets/sheet-urls.ts';
import { loadAtlas } from './assets/native.ts';
import { initZoneMaps } from './assets/zone-maps.ts';
import { initFloraInfo, initGlueInfo, initSheetTiming, initSheets, initTownInfo, initTransportInfo, loadFloraSheets, loadGlueSheets, loadHeroSheets, loadNodeSheets, loadNpcSheets, loadObjectSheets, loadSteedSheets, loadTownSheets, loadTransportSheets, registeredNpcSheets } from './assets/sheets.ts';
import { initZoneAreas } from './assets/zone-areas.ts';
import worldUrl from './content/world.json?url';
import walkGridsUrl from './assets/walk-grids.bin.gz?url';
import { fetchWalkGrids } from './assets/walk-grids.ts';
import { assertContent, BASE, buildContent } from './content/index.ts';
import { assetsTab } from './workshop/assets.ts';
import { createBakeTab, probeBake, startBakeEvents } from './workshop/bake.ts';
import { createCharactersTab } from './workshop/characters.ts';
import { crossingsTab } from './workshop/crossings.ts';
import { dungeonsTab } from './workshop/dungeons.ts';
import { createHandsTab, probeHands } from './workshop/hands.ts';
import { scenesTab } from './workshop/scenes.ts';
import { startShell, type Tab } from './workshop/shell.ts';
import { zonesTab } from './workshop/zones.ts';

/*
 * The sprite workshop (workshop.html): every pair, mount, companion, spell effect, asset, zone and scene the game
 * draws, in tabs. This file only boots, like main.ts does (the world, the client's pictures, the sheets); the tabs
 * are src/workshop/. It is the only workshop file that takes the JSON files' URLs and the sheets' URL list.
 */

const [world, walkGrids, client, timing, town, flora, glues, transports, zoneAreas, bakeOn, hands] = await Promise.all([
  fetch(worldUrl).then((r) => r.json()),
  fetchWalkGrids(walkGridsUrl),
  fetch(clientUrl).then((r) => r.json()),
  fetch(timingUrl).then((r) => r.json()),
  fetch(townUrl).then((r) => r.json()),
  fetch(floraUrl).then((r) => r.json()),
  fetch(gluesUrl).then((r) => r.json()),
  fetch(transportsUrl).then((r) => r.json()),
  fetch(zoneAreasUrl).then((r) => r.json()),
  probeBake(),
  probeHands(),
]);
const content = assertContent(buildContent(BASE, world, walkGrids));
initAssets(client);
await loadAtlas(assets().atlas, UI_ATLAS_URLS['./ui-atlas.png']);
initGlueInfo(glues);
initSheets({ heroes: HERO_SHEET_URLS, monsters: MONSTER_SHEET_URLS, steeds: STEED_SHEET_URLS, riders: RIDER_SHEET_URLS, objects: OBJECT_SHEET_URLS, nodes: NODE_SHEET_URLS, npcs: NPC_SHEET_URLS, town: TOWN_SHEET_URLS, transports: TRANSPORT_SHEET_URLS, flora: FLORA_SHEET_URLS, glues: GLUE_SHEET_URLS });
initZoneMaps(ZONE_MAP_URLS);
initZoneAreas(zoneAreas);
initSheetTiming(timing);
initTownInfo(town);
initFloraInfo(flora);
initTransportInfo(transports);
// Monsters and riders are never preloaded here: their lazy getters load what a tab draws (loadMonsterSheets / loadRiderSheets would drop the rest).
await Promise.all([loadFonts(), loadHeroSheets(), loadSteedSheets(), loadObjectSheets(), loadNodeSheets(), loadTownSheets(), loadTransportSheets(), loadFloraSheets(), loadGlueSheets()]);
// The game's people (npcs/): none before their first bake, which the workshop must survive.
if (registeredNpcSheets().length) await loadNpcSheets();

const tabs: Tab[] = [createCharactersTab(), assetsTab, zonesTab, dungeonsTab, scenesTab, crossingsTab, ...(bakeOn ? [createBakeTab()] : []), ...(hands ? [createHandsTab(hands)] : [])];
const ws = startShell(content, tabs, { bakeOn, race: 'troll', cls: 'Mage' });
if (bakeOn) startBakeEvents(() => ws.sheetChanged());
