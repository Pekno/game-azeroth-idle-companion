## Summary

Part of #307, #301 and #314. The pictures and their loading only: no scene and no sim rule uses them yet.

### #314: the grey question mark

- `ui.questIncomplete` (14 px, in the UI atlas, `ui:questIncomplete` at 2391,4066): the client's `Interface/GossipFrame/IncompleteQuestIcon` (FileDataID 365195), exported with the bake's wow.export into `local/client/gossipframe/incompletequesticon.png` and mapped in `tools/lib/ui-spec.ts`. It reads as a grey « ? » beside `roadQuest`'s yellow « ! ».
- The client has no grey « ! » texture for a quest above the hero's level (retail draws the yellow `AvailableQuestIcon` desaturated), so none was added.

### #307: the transports baked

- `src/assets/sheets/transports/<displayId>.png` and `sheets/transports.json` (`{ kinds, sheets }`): display **3015** (the five boats) and **3031** (the three Horde zeppelins), the dump's gameobject displays of the eight crossings of `world.transports` (the client's `transportship.wmo` and `transport_zeppelin.wmo` with their doodads, from `GameObjectDisplayInfo.csv`).
- Ask for them from `src/assets/sheets.ts`: `transportDisplay(t.kind)` gives the display, `transportSheet(display)` the loaded picture (a missing one throws), `transportInfo(display)` its `{ w, h, ax, ground, yards, marks }`; `loadTransportSheets()` runs at boot (`main.ts`).
- **Ship 3015: 374×241 px**, `ax` 161.2, keel row 239, `deck` `[13, 224, 192]` (the main deck's floor: passengers' feet at y 192 between x 13 and 224), `waterline` 214 (the sea's surface on the hull; draw the water over the keel below it). **Zeppelin 3031: 282×203 px**, `ax` 113.5, `deck` `[72, 149, 171]`, no waterline (it flies).
- Both face right, as heroes do. Baked at **0.3 of the heroes' scale** (3.6 px a yard): the real models are 103.3 × 66.5 yards (ship) and 77.8 × 55.8 (zeppelin), 1,241 and 935 px at the heroes' own scale, over twice a 504 px scene. At 0.3 the ship takes three quarters of the width, its masts rise 25 px over a 216 px scene, the zeppelin fits; a hero (29 px) is 3.3 times too big beside them, as beside the Town's buildings (0.6). A scene that wants another size scales the picture.
- Marks come from the models' geometry (the largest up-facing floor polygons), in `tools/bake-models/transports.json` at scale 1, multiplied by the bake. `bake:export -- --transports`, `bake:models -- --transports` (new flags, `docs/commands/bake.md`).
- `world.json` carries no display: the importer keeps the `kind`, and `kinds` of `transports.json` maps it (the dump has only these two displays for type-15 transports; 476, `passengership`, is unused).
