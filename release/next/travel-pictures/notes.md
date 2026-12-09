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

### #301: the swim row and the lifts' car

- **`swim`, the 19th and last row of the 80 hero sheets** (`heroes/<race>.<Class>.<g>.png`; `POSES` in `src/render/body.ts` and `models.ts` gained `'swim'`, `POSE_FRAMES.swim` is 4, `SHEET_ROWS.heroes` 19): the client's `Swim` clip at 0, 0.25, 0.5, 0.75, the body prone, **head to the right**, the weapons put away. Ask for it as any pose: `heroSheetSprite(key, 'swim', frame)` / `sheetSprite(ref, 'swim', frame)`, its pace `heroClip(key, 'swim')` (`{ ms, px }` from timing.json: the clip's own duration and speed). It has **4 frames** and loops.
- **Where the body sits**: the frames hold the body low, but not on the feet line: it spans 12 to 24 px above it (a human ≈ 13 px of body, a tauren 22), so a scene that wants the body in a band of water sets `feet` a little under the surface (`sprite.ay` is the distance from the frame's top to the feet). Measure it from the sprite, not from these numbers.
- **The game persons' sheets (`npcs/`, 216) keep their 18 rows** (`NPC_POSES`): the Town's people and the quest giver never swim, and `sheetSprite` of an npc asked for `swim` throws. A hero or mate with no baked sheet is painted: `bodyFrame` draws `swim` as standing.
- **Existing rows are untouched, proved**: the swim was baked apart and appended (`npm run bake:models -- --swim`, `bakeSwim`): every RGBA pixel of the 18 old rows of the 80 sheets is identical (alpha included) to the sheets before, and the 4,556 other `timing.json` entries are equal; each hero's timing keeps its 18 rows and gains the 19th. Three sheets (`tauren.Chaman.f`, `tauren.Chasseur.f`, `tauren.Guerrier.f`) had a 48 px cell too small for the swim: their rows were set unchanged into a 64 px cell (same feet's anchor, `anchorOf` gives every frame the same box and anchor), so they are 256×1216; the compare accounts for the offset.
- `SwimIdle` (treading water) is not baked: the sim never holds the group still in water. A druid's aquatic form is not baked either (the sim has no such rule: not added here).
- **The lifts' platform**: `transports/360.png`, **117×183 px at the heroes' own scale** (9.6 × 15.1 yards: it fits a scene), the client's `elevatorcar.m2` (the Thunder Bluff elevator car, display 360, the one display of every « Mesa Elevator » pair of the walk grids: Thunder Bluff's and Thousand Needles'), `transportInfo(360)`: `ax` 57.9, `ground` 181, **`deck` `[3, 114, 150]`** (the floor's span and the y where feet go), no waterline; `transportDisplay('lift')` is 360. The car is a still: the scene slides it up and down. Not baked: the Undercity's elevators (displays 455/462, the grids drop them), Ironforge's (no spawn in the dump), the gnome elevator (single spawns, not a pair), the Deeprun Tram.

## Measured

- Added to the pictures' store (the managed tree, before the push): +4 files and **+101,472 bytes** (156,269,557 to 156,371,029): the three transport sheets (30,982 B) and `transports.json`, the 80 hero sheets (510,664 to 579,309 B, +68,645), `timing.json` (+955 B), `client.json` (+74 B), the UI atlas (the 14×14 icon). `assets.lock.json` is not updated here: `assets:push` rewrites it, and `assets-store.test.ts` fails until then.
- The hero sheets before and after, per pixel: 80 of 80 identical on their 18 rows.
