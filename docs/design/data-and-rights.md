# Data, pictures and rights

Part of the design docs (docs/design.md).

Where the game's data and pictures come from, why there is one world and one look, what is committed and what is not, and the constraints that puts on publishing.
How the importer and the pixelizer work is in `docs/content.md` (`docs/content/importer.md`, `docs/content/client-pictures.md`); this page is the why.

## The decision: WoW only

Until 2026-10-24 the game had two modes: an invented default pack (original races, zones, items and drawn pixel art, the published game and the test bench) and two private « Classic » packs set over it in development (the client's icons, and the CMaNGOS world).
On 2026-10-24 the owner ordered: « remove anything related to packs… This game IS ONLY for WoW and should be described as such ».
Since v32 (2026-10-24 and 25) there is **one world** and **one look**, both committed:

- no original pack, no private packs, no pack modes, no drawn-UI fallback, no procedural fallback for what WoW always has (dungeon maps, loot, monster money, rare respawns);
- a missing table or picture is an error;
- the tests run on the real data (Elwynn Forest, The Deadmines, Molten Core…), not on an invented fixture; only the importer's own test uses a tiny invented dump.

Do not reintroduce a second content or a pack mechanism.

## The data: CMaNGOS classic-db

- **Source**: cmangos/classic-db (https://github.com/cmangos/classic-db), the content database of the Classic emulators, published openly.
- **Contents**: the whole 1.12 patch: creatures and their positions in instances, items with stats, quests, and every mob's loot table with probabilities (`creature_loot_template`, `item_template`…).
- **Format and licence**: a downloadable SQL dump (`ClassicDB_1_12_1_z2815.sql.gz`), **GPL v3, derived data included**.
- **What the importer makes of it** (`npm run import:cmangos -- build`): one compact JSON, the world: zones and their monsters with spawn frequencies, drop rates, items, quests (texts, givers, rewards, objectives), dungeons and raids (bosses, packs, maps from creature positions), item sets, reputation factions, innkeepers' supplies and the world map.
  Counts at the first import (2026-10-24) were 39 zones, 28 dungeons, 7 raids, 7,777 items, 3,412 loot tables, 1,720 quests, 19 sets and 15 factions; they have grown since.
- **The names in the world are English**: classic-db has no French locale. The French ones are a file of their own (below).
- **One committed config**, `tools/import-cmangos/config.json` (ids, levels, English names of zones, dungeons, wings, the 36 factions, continents), plus the boss spell lists in `tools/import-cmangos/bosses/*.json` transcribed from CMaNGOS's public boss scripts where the dump has no timers.
- The game manipulates **ids only** (`item:19019`, `zone:12`, `dungeon:36`, `raid:409`); two derived files map them to names, numbers and pictures.

## The French names

Since issue #23 (the owner, 2026-12-28) the game plays in French or English, and Classic's names with it. `src/content/names/fr.json` is built by `npm run names` (`docs/content/languages.md`) from:

- **the client's own tables in frFR**, Classic Era's and retail's, read from Blizzard's CDN through wow.export's remote mode, like retail's UiMap tables below: names by id;
- **AzerothCore**'s world database (https://github.com/azerothcore/azerothcore-wotlk, its `*_locale` tables, GPL v2 or later) and **MangosZero**'s French translations (https://github.com/mangoszero/database, GPL v2 or later) for the creatures and the quests, which no table of the client holds. Both are pinned to a commit in `tools/names/sources.ts`.

The file is under the GPL v3, like the world it is laid over (« or later » allows it), and `NOTICE.md` credits them. The sources stay in the gitignored `local/locales/`.

## The pictures: the owner's own client

- The pictures are **exported by the owner from his own game client** with wow.export and pixelized by `npm run client:pixelize` into `src/assets/client.json`.
  The tools are written by the assistant; the owner provides the exported files.
- It holds: item icons (the real one of every world item, from the client's `Item` and `ManifestInterfaceData` tables), spell icons, interface textures (window frames, the main bar, controls, borders), faces and crests, the world and zone maps, and the scenes' colours (taken from each zone's thumbnail: only colours enter the file, not the image).
- It holds **four client fonts** (Friz Quadrata, Morpheus, Arial Narrow, Skurri), **copied as they are** in base64, not transformed like the images: commercial fonts that Blizzard licenses, redistributed by the repo and the published build.
- **The baked sheets** (`src/assets/sheets/`): indexed PNGs rendered from the client's 3D models (heroes, creatures, mounts, nodes, the Town's buildings, vegetation, glue scenes) by a local pipeline (`npm run bake:export`, `bake:models`), committed beside the two JSON files.
- **The dungeon maps** (`src/assets/dungeon-maps/<uiMap>.webp`): the instances' floor pictures from the same client, not pixelized, committed as lossy WebP (about 10 MB). One exception: Wailing Caverns' floor (279) is the full map the owner supplied (2026-11-23), committed as `tools/dungeon-maps/overrides/279.png`, because the Classic client's picture lacks its eastern caves; and Scholomance's four floors (306 to 309) are the Classic maps the owner took from Wowpedia (2026-11-23), because the client's own Scholomance pictures are another drawing that retail's boxes don't place the spawns on.
  Classic Era's tables don't place them, so `npm run dungeon-maps -- export` reads **retail's** UiMap tables (UiMapAssignment, UiMap, UiMapXMapArt, UiMapArtTile, UiMapGroupMember) from Blizzard's CDN through wow.export's remote mode: Blizzard's own client data, the rows of the 26 instances only, kept in the gitignored `local/client/dungeon-maps/` (the owner, 2026-11-22, issue #226).
  With the French names (above) it is the only input not read from the owner's install; only coordinates and floor names come from it.
- **What the code draws itself** (`src/assets/drawn.ts`): what the client has no picture for, such as the dungeon themes and the dimmed icons' bases.
- **The client's tables** (the Classic Era DB2 tables exported as CSV, about 330 files) are read before guessing or using Wowhead. The flight network reads `TaxiNodes`, `TaxiPath` and `TaxiPathNode` (the lines, fares and paths of Classic's flight masters: facts of the game, as the boats' paths are; issue #326).

## What is committed and what is not

| Committed | Gitignored, in `local/` |
|---|---|
| `src/content/world.json` (about 14 MB, minified) | `local/cmangos/`: the dump |
| `src/content/names/fr.json` (about 2.3 MB), `base.en.json` | `local/locales/`: the French names' sources |
| `src/content/base.json` | `local/client/`: the wow.export output and the CSV tables (and the glTF models) |
| `src/assets/client.json` (about 5 MB) | `local/import/`: the importer's diagnostics (`data-report.txt`, check images) |
| `src/assets/sheets/` (about 21 MB for creatures alone) | `local/wow.export/`: the clone driven by the bake |
| `src/assets/dungeon-maps/` (about 10 MB of WebP) | `local/client/dungeon-maps/`: retail's placement rows, the floors' tiles and stitched PNGs, `maps.json` |
| `tools/import-cmangos/config.json`, `bosses/*.json`, `tools/lib/ui-spec.ts` | |

- Regenerate the two JSON files **only when the dump, the importer's config or the textures' cutting change**; each regeneration adds about 14 MB to git history.
- An import that changes items needs `npm run client:pixelize` after it; one that changes the creature displays needs a bake (`sheets.test.ts` checks the files against the world).

## Constraints on publishing

The build embeds data derived from a GPL v3 database and pictures and fonts from Blizzard's client.
Before 2026-10-24 the published build contained only the invented original pack; since v32 it carries the real thing.
Consequences to keep in mind:

- **GPL v3** applies to the derived data; any publication must respect it. Since 28 Nov 2026 the repository says so: `world.json` and the boss lists are under the GPL v3 (`LICENSE-GPL-3.0.txt`), everything else of the repository's own under the MIT licence (`LICENSE`), and `NOTICE.md` lists which applies where.
- **Blizzard's pictures and fonts** are redistributed by the build, and no longer by the repo: since 28 Nov 2026 they are files of a private store, fetched at build time (`docs/commands/assets.md`); this repository's history starts after that and never held them.
  One exception, the owner's call (29 Nov 2026): a **spike**'s screenshots (`docs/commands/pipeline.md`, « Spikes ») are pushed to that spike's own branch `spike/<issue>-<k>` and shown inline on its public issue, at most six, cropped to the question; the branch is never merged, and is deleted once the issue moves past the report (the poll's `unspike`). The links then break. Not a purge: GitHub keeps a deleted branch's commits reachable by their hash until its own collection, and its image proxy may cache a picture for a while; the exposure is short, not zero.
  Who plays it: the game is public on Netlify, its link shared with friends only (the owner, 10 Nov 2026; issue #16, closed).
- The Poke'Catch lesson: a fan game survives by staying discreet, a donation button makes it worse, and popular fan games got takedown requests.
  The early plan (original universe by default, no money, no « WoW » in the name or URL) is gone, but « no money » still stands in practice.
- The final name is « Azeroth Idle Companion » (the owner, 10 Nov 2026; issue #15, closed).
  The working name « Groupe aléatoire » is gone from the code's identifiers, docs and tooling too (issue #89, 13 and 16 Nov 2026): only the legacy save keys, which old saves are stored under, and the untouched v4 prototype keep it.
- The game must be described as what it is: an idle game of WoW Classic.

## Extensions

Classic to BC would be **another import**, not a pack: another dump, another client export, its own level cap; the engine stays the same.
Not started; see `docs/design/vision.md`.

## Notes against the code

- The old design note (deleted 2026-11-13) counted 500 unit tests and 9.5 MB / 4.5 MB files; today there are about 2,500 tests and 14 MB / 5 MB (CLAUDE.md).
- The note mentions `packs-local/`, `pack:classic` and `?pack=original`: all gone.

## Sources

- cmangos/classic-db on GitHub.
- The mangos database schema (UnifiedDB) on SchemaSpy.
