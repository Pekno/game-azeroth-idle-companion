# The client's pictures: windows and maps

Part of the world and the client's pictures docs (docs/content.md).

- **Achievements window** (2026-10-28, from `achievementframe/`, `cooldown/` and `buttons/`; the « Hauts faits » window's pictures, built by `ach(file, rect, colors, per = 3)` in `ui-spec.ts`: `per` texture pixels per pixel, 3 the game's own size at `FRAME_K`, 2 for small ones, 4 for the parchment tile; only one side of a mirrored piece is cut, the page flips it).
  The `achWood` backdrop is `ui-achievement-woodborder.png` (8 cells of 64, cell 16, inset 26: the wood band is 6 to 26 in each cell, so the cell is wider than the wood) and `skin.ts` gives it as `--achw` (`-sl`, `-w`, `-in`).
  `skin.ts`'s `backdrop()` also takes a tint (`artTinted`): the rows' outlines are the tooltip border tinted as Wrath's `ACHIEVEMENTUI_GOLDBORDER` (`--achbd`, #ffac20) and grey (`--achbdoff`, #808080).
  The `widgets` (art id: source rect → size; a glow is opaque and added by the page, **3-sliced** is for `skin.ts`'s `pictures()`):
  - the header, two pieces laid side by side: `achf:plaque` [2,11,510,90] → 170×30 (the first row: the left arm and the arch, cut through its right corner at the texture's edge) and `achf:plaqueRight` [0,105,213,90] → 71×30 (the second row: the right arm, its column 0 following column 511 of the first row, the rows 94 texture px apart);
    `achf:pointsBox` header [218,110,126,32] → 42×11, the gold-rimmed dark bar the total sits in (a bar: the header has no other box);
  - `achf:parchment` [64,64,128,128] → 32×32 (4 per pixel), a tile of the list's parchment inside its dark edges, not seamless;
    `achf:row` / `achf:rowOff` [0,90,510,75] → 170×25, earned and desaturated rows (3-sliced: `--achrow`, `--achrowoff`, cap 8);
    `achf:title` / `achf:titleOff` title.png [0,0,390,21] / [0,21,390,21] → 130×7, a row's title strip, earned (dark red, gold rims) and not (grey), cut before the strip fades out (x ≈ 392 on) so the date sits on its right end (3-sliced: `--achtitle`, `--achtitleoff`, cap 8);
    `achf:rowHi` [80,0,348,30] → 116×10, the gold glow over a hovered row (opaque, added; `--achrowhi`, cap 8);
  - `achf:iconFrame` [0,0,72,72] → 24×24, the gold frame (its opening fits a 16-px icon);
    `achf:shield` / `achf:shieldOff` shields.png [0,0,64,54] / [64,0,64,54] → 32×27 (2 per pixel), the gold and the grey wreathed shields, the points go over their dark middle (the texture's second row, the ornate style, is not cut);
    `achf:tinyShield` [0,0,20,20] → 10×10;
  - `achf:cat` [0,0,168,30] → 56×10, the category button, `achf:catHi` the same rect of the green highlight (opaque, added) (3-sliced: `--achcat`, `--achcathi`, cap 4);
    `achf:bar` [0,0,224,24] → 112×12 (2 per pixel, shown ×2: its own size), the progress bar's border, brightened ×2 (its rims are one texture pixel of grey in a black shadow: at 3 per pixel they blur into a flat silver band, at 2 the shadow, the grey rim and the inner line stay apart; 3-sliced: `--achbar`, cap 6, `pictures()`'s scale 2);
    `achf:fill` (`targetingframe/ui-statusbar.png` [0,0,64,8] → 16×4, opaque), the game's status bar, the bars' fill (`--achfill`: tinted #22c822);
    `achf:barHi` [0,0,30,30] → 15×15, the gold glow of a bar's left end;
  - `achf:check` [4,0,14,12] → 7×6, a criterion's green tick; `achf:plus` / `achf:minus` plusminus.png [0,0,16,16] / [0,16,16,16] → 8×8, the category buttons' signs (normal state);
  - `achf:stats` statsbackground [0,0,510,510] → 170×170 (the dragon, at its own size, so it covers the statistics panel), `achf:statRow` stat-buttons [0,71,255,22] → 85×7 (3-sliced: `--achstat`, cap 3);
  - `achf:metalTop` [0,0,240,12] → 120×6 and `achf:metalLeft` [0,0,12,240] → 6×120, the metal strips cut from the start of the long ones, to stretch (`--achmt`, `--achml`, cap 3), `achf:metalJoint` [0,0,26,26] → 13×13;
    `achf:corner` [0,0,38,38] → 19×19, the wood's carved corner ornament (dark, top left, to flip into the other three);
    `achf:watermark` [0,0,255,255] → 85×85 (opaque, added: faint gold lines on black);
  - the toast: `achf:alert` [0,3,309,87] → 103×29, the frame, `achf:alertGlow` [0,0,384,153] → 128×51 (the glow flashed over it) and `achf:shine` [402,0,72,66] → 24×22 (the glint crossing it), both opaque and added;
    `achf:star` (`cooldown/star4.png`, → 32×32) and `achf:glowStar` (`buttons/glowstar.png`, → 16×16), the sparkles, opaque and added.
  - `skin.ts` also gives `--name-w` and `--name-h` (screen size) for each variable above.
- **Bag:** the `bag` section, `bagFrame` (`containerframe/ui-backpackbackground.png`, 64×80 at 3 texture px per pixel, its bag baked into the ring), areas `title`, `close`, `slot1`…`slot16` and `money`.
  Not `backpack`: that id is the micro bar's bag icon.
  **The worn bags' frames** (2026-11-02): one container frame per size, `bag<cells>Frame` for the cells of `BAG_SIZES` in `assets/frames.ts` (4, 6… 20;
  `bagFrameId(n)`), each cut by `bagFrames()` in `ui-spec.ts` from `containerframe/ui-bag-<rows>x4[+2].png` (4 → `1x4`, 6 → `1x4+2`, 8 → `2x4`… 18 → `4x4+2`, 20 → `5x4`;
  the `-bank` ones are not used) at 3 texture px per pixel, 24 colors, 64 pixels wide: the right 192 px of the 256-px texture, from its row 1 (the first is empty) down to the texture's last opaque row, a whole number of pixels (32, 39, 45, 52, 59, 66, 73, 80 and 85 tall;
  the 5×4 texture ends with its bottom border, with no shadow row).
  Areas, in texture pixels: `portrait` [74, 9, 30, 30], the empty ring's hole (28×26) with a margin, where the game draws the bag's icon round (the backpack's has its bag baked in: no `portrait` there);
  `title` [112, 9, 110, 16] and `close` [226, 7, 24, 20], the backpack's (the textures share their top);
  `slot1`…`slot<cells>`, 36×36 cells in **reading order**, as the client's ContainerFrame numbers its items (item 1 at the top left, the last at the bottom right): four to a row at x 82, 124, 166, 208 (42 apart) and y 49, 90, 131… (41 down), the rows of a size that is a whole number of rows (4, 8… 20) starting at y 49;
  the « +2 » sizes (6, 10, 14, 18) put their two extra cells in a top row at y 28, on its right (x 166 and 208: slots 1 and 2), the full rows following from y 69 (slot 3 on).
  No `money` area.
  The backpack's own 4th column was measured at x 207 and is 208 like these (a third of a pixel).
  The empty bag slot `bagSlotEmpty` is still cut but no longer drawn (it marked the empty slots of the bag window's own bag bar, removed on 2026-11-10; the main menu bar's strip has its empty bags painted in): `bagSlotEmpty` in `widgets` (`paperdoll/ui-paperdoll-slot-bag.png`, the bag silhouette in the same well as the paper doll's other empty slots, 12×12, a `sticker`);
  `buttons/` has no better one (its `ui-emptyslot` is a gold-rimmed quickslot and `button-backpack-up` the backpack's own button).
- **Windows:** the `windows` section, each frame at 3 texture px per pixel (351×465 screen px like the quest log), its parts put together by `COMPOSITES` (`quarters()` for the 4-part ones):
  - `charFrame` (`paperdollinfoframe/ui-character-charactertab-l1|r1|l2|r2`): areas `portrait`, `title`, `close`, `level`, `model`, `stats`, a well per slot id (`slotColumn`: `CHAR_LEFT` and `CHAR_RIGHT`, 8 each, 41 px apart, with the client's `shirt` and `tabard`, which are slots of ours since v139: `DOLL_SLOTS`, 19 wells), `weapon`, `offhand`, `ranged`;
  - `guildFrame` (`friendsframe/ui-friendsframe-topleft|topright` over `guildframe-botleft|botright`, pasted 4 px right: every friends frame bottom draws its border 4 px left of the top's;
    the bottom piece of `paperdollinfoframe/ui-character-scrollbar.png` carries the scroll bar well on where the top's stops, down to its box, as the client lays its scroll bar texture over it;
    cut from x 2 so each side's bright line falls inside one pixel, and at its last opaque row (468) so the tabs under it meet its border;
    widened by `GUILD_WIDEN` (240) and lengthened by `GUILD_LENGTHEN` (30) like the merchant frame, 351 × 438 → 591 × 468: a 120-px strip of the left quarters (x 96..216 of the dark field, clear of the ring and the title's ornaments) drawn again twice where every band runs straight across, a 30-px band of the list field's rows (`GUILD_BAND`) drawn again, the rest pushed right and down, the scroll bar piece with it;
    the bottom band's three wells are not repeated: the client lays `friendsframe/ui-friendsframe-buttonspatch.png` over that band itself, so a rect of the flat stone slab (clear of its notched right end) is tiled over the wells from rim to rim, for the window's own buttons): `portrait`, `title`, `close`, `head`, `cols`, `list` (the roster, left), `listBar`, `pane` (the detail pane beside it), `paneBar` (the frame's own scroll well, on the right), `info`, `foot` (the patched band), `button1`…`button3` (kept until the window is laid out on `foot`);
  - `lfgFrame` (`lfgframe/lfmframe.png`, 117×147): `portrait`, `title`, `close`, `head` (the band for roles and type), `list`, `listBar`, `strip`, `button1`…`button3`;
  - `mapFrame` (`worldmap/ui-worldmap-top|middle|bottom1..4`, 1024×768) at the map pictures' density (`size` 307 for 1024, as 300 for 1002), so its `map` area (1002×668) is exactly where the world and zone maps go; `title`, `close`, `band`;
  - `scoreFrame` (`worldstateframe/worldstatefinalscoreframe-*`, 525×426): `title`, `close`, `head` (transparent in the texture), `body`;
  - `lootFrame` (`lootframe/ui-lootpanel.png`, its opaque [0, 0, 188, 254], 63×85, 24 colors, `brightness` 2 to keep its 1-px rims): `portrait` (the ring), `title` (the header band), `close`, `row1`…`row4` (the client's LootButtons, 41 px apart: the icon well and the name band), `nav` (the bottom band: the timer bar);
    the client's name plate (`questframe/ui-questitemnameframe.png`) is mostly translucent and pixelizes to nothing: the names sit on a CSS plate;
  - `spellBookFrame` (`spellbook/ui-spellbookpanel-topleft|topright|botleft|botright`, composed in `COMPOSITES` (the right quarters 128 wide), cut [0, 0, 351, 438], 117×146, 24 colors; the spellbook, `ui/spellbook.ts`): `portrait`, `title`, `close`, `tabs` (the stone band: the class's name and the page arrows), `page` (the parchment), `rotation` (the strip at its foot), `slot1`…`slot12` (the rows of a page, 308×24, 26 apart);
    with its small pieces `spellWell` (`ui-spellbook-spellbackground.png`, the well behind a row's icon) (the side tab `spellTab` was baked and used by no window: removed on 2026-11-01);
    and the cast bar, `castingBar` (`castingbar/ui-castingbar-border.png`, cut [22, 16, 213, 33], 71×11) with its `fill` area (in `widgets`, `ui/menubar.ts`);
  - `merchantFrame` (`merchantframe/ui-merchant-topleft|topright|botleft|botright`, cut [0, 0, 540, 483], 180×161; its top is the quest log's).
    It is widened by `MERCHANT_WIDEN` (189) for the Town's eight tabs and lengthened by `MERCHANT_LENGTHEN` (30) for the innkeeper's restock: the composite (`merchantRows`) draws a 63-px strip of the left quarters (x 96, where the title bar, the stone band, the body and the grey plate run straight across) three times after them and pushes the rest right, and the top quarters' rows 200..230 (the body's dark field between straight side borders) once more under them, pushing the rest down.
    The areas across the strip or the band grow and those past it move: `portrait`, `title`, `close`, `head` (the stone band under the title), `body` (the dark area), `foot` (the body's last rows and the bottom row), `plate` (the grey plate left of the money), `money`.
- **More controls** (`widgets`): the rings' pictures `lfgPortrait` (the queue eye's first cell), `guildPortrait` and `lootSkull` (`lootframe/lootpanel-icon.png`, 20 px);
  `frameTab` / `frameTabOn` (tabs under a frame), `columnTab` (a list's header) and `rowHighlight` (the social frame's gold bar, added);
  the ready check `readyYes` / `readyWait` (a refusal ends the proposal, so no « not ready »);
  the group loot frame's `goldCorner` (lit like the gold rim, set on its light lines), `goldDragon` (the proposal's), `itemSlot` (15×15, the merchant frame's goods too);
  the merchant frame's `merchantLabel` (the plate behind a good's name and price, 36×14, 3-sliced);
  the timer bar `barFill` (the skills bar, stretched, tinted by `multiply`) in `barBorder`;
  `chatTab`;
  `dialogDivider` (the bar between two parts of a dialog, 3-sliced);
  `durabilityFigure`, the client's durability figure put together from the pieces of `durability/ui-durability-icons.png` (a `COMPOSITES` entry whose parts carry a source rectangle: `compose` cuts them and layers them with `layer` in `tools/lib/atlas.ts`, so overlapping pieces keep each other's pixels), 18 pixels wide, tinted red on the HUD (`artTinted`);
  `minimapArrow` (in `ui`, `minimap/minimaparrow.png`, its 17×20 visible part, drawn at the client's own scale, the 32×32 texture at 25.6 screen pixels on the 112-px minimap against the client's ≈ 140, so the visible part ≈ 13.6 px wide: the width is `arrowWidth(ARROW_TEXTURE_PX, k)` in `render/minimap.ts`, the native 17-px visible part times `MINIMAP_RATIO` = 112/140 over 2), the party's arrow on the minimap, drawn from the native atlas and turned (`render/minimap.ts`);
  `minimapBorder` (in `widgets`, `minimap/ui-minimap-border.png`, the round part, 152 texels, size 76: 2 texture pixels a pixel), the ring round the minimap (`ui/hud.ts` `initMinimapRing`);
  `minimapClock`, the plate the time sits on under the minimap (`minimap/minimapclock.png`, 26 pixels: 2 texture pixels a pixel, the minimap's density, where 3 would lose its gold rim's sides; its thin horns don't stay);
  `cursor`, the mouse cursor: the client's gauntlet (`cursor/point.png`, its visible 30×27, the fingertip and hotspot at the top left) as 12 pixels, a little over the game's 32-px cursor (`ui/cursor.ts`: `fitCursor`, called by `initScreen`'s resize, paints it again at `FRAME_K` × K × the pixel ratio, whole device pixels per pixel, as an `image-set()` at that ratio, and again when the ratio changes;
  `--cur` and `.cur` on `#wrap`, which `styles/main/common/base.css` puts on everything in the game, buttons too as in WoW, the text fields keeping their caret;
  until it is painted, the browser's);
  and `slot:<slot id>`, the paper doll's empty slots (`paperdoll/ui-paperdoll-slot-*`, `rear` is the back, `rfinger` the second ring), which `slotIcon` serves.
  The chat's own scroll icons lose their arrow pixelized: the chat takes the scroll bar's.
  - The `spells` section holds one entry, the rest spell's icon (`base.json restAbility`, « Manger et boire » → `REST_ICON`, `inv_misc_fork&knife`, in `assets/types.ts`).
    The class spells' icons are not hand-mapped any more: `pixelize-client.ts` takes the distinct `icon` of every spell of every class line of the world (`world.classSpells[*].lines[*].ranks[*].id` → `world.spells[id].icon`, ≈ 130 icons) plus the rest icon, pixelizes each once to 12×12 (`SPELL_ICON`) from `local/client/icons/<icon>.png` and stores `client.json`'s `spells` **by icon name**;
    a missing file or a class spell without an icon stops the run, naming them.
    `clientErrors` only requires `REST_ICON` (it can't see the world); `assets.test.ts` checks that every class spell's icon of the world, and no other, is in the committed JSON. ui.json can swap the rest icon (`{ "spells": { "Manger et boire": "inv_drink_06" } }`, then `REST_ICON` must follow).
    The icon set also holds the icon of every demon line rank (`world.petSpells`, required) and of every world spell with an `aura` effect (the buff frame shows them; 1 273 spells share the icons: 297 spell icons in all; one aura spell without an icon, `zzOLDWisdom Aura`, is tolerated and named in the `spells` line of the pixelizer's report).
    The UI art `debuffBorder` (`buttons/ui-debuff-overlays.png`, the texture cell at texcoords x 0.297-0.570, y 0-0.516, i.e. the rect `[38, 0, 35, 33]`) is pixelized to 24×24 with its middle see-through; the page tints it by `SpellDef.dispel`.
- **Maps:** the `maps` section of `ui-spec.ts` (overridable in ui.json) pixelizes, without crop, the stitched world map (`art.worldMap`, 300×200, 48 colors), every zone map (`art['zoneMap:<id>']`, 300×200, 40 colors) and the arrow (`art.mapArrow`, 12×12). The world map is then a sized picture (its native twin is in `src/assets/ui-atlas.png`, the window draws it); a zone map keeps its bitmap only for the travel scene, and its native PNG is in `src/assets/zone-maps/` (the minimap and the zoomed map draw it, `src/assets/zone-maps.ts`); the arrow keeps its bitmap.
  `MAX_SIDE` is 512.
- **Zone scenes** (`tools/lib/zone-scene.ts`): `scenes['zone:<id>']`, one per zone map file that has a vignette.
  `matchZoneIcons` pairs the zone's names (from its map file name) with `achievement_zone_<key>[_NN]` (a name, else the longest start of one, then the lowest number).
  `sceneFromIcon` reads the sky from the vignette's top band, foliage or rock from its middle band (its main hue), the ground from its bottom band (its main hue; the other hue, when there is enough of it, is the path), then squeezes every role into its lightness range (`SCENE_L`, `SCENE_STEPS`; `sceneIssues` checks them, the drawn forest too) so the scene stays as dark as the forest.
  **Why the ranges:** the sprites must stay readable on it: the darkest monster is at lightness 0.15, so the ground is held in 0.18-0.30 and the path in 0.21-0.36 (a path of the ground's hue is also kept 0.04 lighter than it), while grey monsters, class colours and ghosts stay well above 0.30; the order of the zones' lightnesses is kept inside each range.
  **The colours are the vignette's, not the zone's name:** the bottom band's main hue becomes the ground and its other hue the path, so a vignette whose lower part is mostly bare earth gives an earthy scene (Elwynn Forest comes out olive and ochre because the dirt path fills the bottom of its vignette: ground `#52431f`, leaves `#25230e`-`#745925`).
  `ui.json` sets the biome, the decor, the vignette to read (`icon`, `like`) but not the colours themselves.
  The vignette, not the zone's map, is read because the map's parchment misleads (the Burning Steppes' is grey-beige, Duskwood's green).
  The biome (`props`, `decor`) is the `scenes` section of `ui-spec.ts`, by zone id only (no names in the repo; a zone missing from it is a forest);
  ui.json changes an entry field by field, e.g. `{ "scenes": { "12": { "props": "plains" } } }`, `like` borrows another zone's vignette (Teldrassil uses Darnassus') and `icon` names one.
- **Load:** `main.ts` (and the workshop) fetches `client.json` by URL and `initAssets(client)` checks it (`assertClient`: every section, every class, race face of both genders, side and spell of `base.json`, every item's and every kind's icon names known, every kind with a pool, every font of `FONTS` a font file) and puts it together with the drawn art, then `loadFonts()` (`assets/index.ts`) registers the fonts with the `FontFace` API under the families the stylesheet names (`--f-body` and the others, in `styles/main/common/base.css`) (`FONTS` in `client.ts`) and waits for them before the first screen;
  the tools and tests read it with `loadClient` (`tools/lib/content.ts`).
