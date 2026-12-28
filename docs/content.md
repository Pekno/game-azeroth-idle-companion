# The world and the client's pictures

The detail behind the rules in CLAUDE.md (moved out of it on 2026-10-25, unchanged).
Update it when the content, the importer, the drawn art or the pixelizer changes.


The game plays one world and shows one look, both WoW Classic's, both committed as JSON and loaded at boot; there is no other content to fall back on, and a missing table or picture is an error (the content's validation, the asset checks), never a stand-in:

This layer's detail is a folder of topic pages (docs/content/); read the page of the topic you touch.

- `docs/content/overview.md`: what is committed (the world, `client.json`, the UI atlas `ui-atlas.png`), the raw inputs and when to regenerate.
- `docs/content/content-model.md`: how the content is put together and checked, the base, the world, supplies, bags and the merchant.
- `docs/content/content-zones-quests.md`: zones, quests (v120), professions, crafting and turn-ins, achievements, dungeons, item sets.
- `docs/content/quest-places.md`: where things are (issue #284): each zone's extent in yards, its inns, flight masters and food or drink vendors, the nodes' spots and each quest's giver, ender and objective spots, the rules for the quests with none, the clustering and the validation.
- `docs/content/flights.md`: the flight network (issue #326): the client's taxi nodes, paths and fares and the dump's flight masters as nodes with their sides and lines with their real times, how the real ones are told from the test, transport and quest ones.
- `docs/content/transports.md`: the boats and zeppelins (issue #306): the dump's transports and the client's taxi paths as docks, sides, crossing times and period, how the times are computed and checked against the dump.
- `docs/content/walk-grids.md`: the walkable grid of each zone (issue #286): its cells, slope limit, water, lifts, islands and interiors, the tool, where the file is read.
- `docs/content/importer.md`: the CMaNGOS importer: reading the dump, building, dungeons and raids, gathering, class locks.
- `docs/content/importer-spells.md`: spells, creatures' combat sheets and level tables, class-dedicated data, wands, casts and areas, stacking.
- `docs/content/importer-items-and-world.md`: suffixes and effect lines, durability, item sets, the world map, flyers, people, client tables and achievements, the fixture, the report and the config.
- `docs/content/languages.md`: the two languages (issue #23): the French text and its English table, Classic's names in French and where they come from, a change of language.
- `docs/content/characters.md`: the game's pictures, the character renderer, poses and the sprite workshop.
- `docs/content/baked-sheets.md`: baked sheets, the Town's pieces, the instances' scenes, the vegetation and the glue scenes.
- `docs/content/client-pictures.md`: how `client.json` is built, the interface textures and the main menu bar, quest log, controls, glue art and backdrops.
- `docs/content/client-windows.md`: the achievements window, the bag, the windows, more controls, maps, zone scenes and the load.
- `docs/content/client-display.md`: how the pictures are displayed.
