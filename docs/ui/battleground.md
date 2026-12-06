# The battleground windows

Part of the UI's docs (docs/ui.md). Issue #241 (part of #1), on #240's simulation (`docs/sim/battlegrounds.md`). Code: `src/ui/bg-model.ts` (every text of the feature as a pure function of the game, each with a unit test in `tests/unit/bg-ui.test.ts`), `bg-map.ts`, `bg-score.ts`, `bg-hud.ts`, `src/render/bg-scene.ts`, `src/styles/main/bg/bg.css`. The e2e is `tests/e2e/battleground.spec.ts` (`docs/commands/e2e.md`).

## The finder's tab, the eye, the proposal

- A third tab, « Champs de bataille » (`ui.cat = 'bg'`), under the finder's frame. The band is the title and the bracket line (« Ta tranche : niveaux 20-29 »); the panel holds the rows only (name, « niv. 20-60 », « 15 contre 15 », and a dimmed « attente 1 à 5 min »), no repeated heading; then the guild line (« N membres de « Guilde » en ligne dans ta tranche viendront avec toi. »), the auto-accept strip and the well button. The button has four states: « Rejoindre la file », « Quitter la file », « Niveau 20 requis » (greyed), « Déserteur : 12:34 » (greyed; the finder re-renders on the slow tick while it counts).
- The eye and its pill show for a battleground queue too (the pill reads the battleground's name; the popover adds « Arathi Basin · tranche 20-29 », « En file · attente 1 à 5 min » or « Proposition en cours… », and its own « Quitter la file »). The sim keeps no time waited, so none is printed.
- The proposal is the dungeon's dialog (`showBgProposal`) with the battleground's zone map as its picture, « Ton champ de bataille est prêt ! », « Entrer » and « Quitter la file », and a bar over the 12 s. With both proposals up, the dungeon's shows first; entering the dungeon drops the battleground queue.
- Chat (`bgChat`): the proposal, the countdown to the gates (2 min, 1 min, 30 s), the assaults, captures, defences, « proche de la victoire », the winner, a quit, and at boot « Tu as quitté le champ de bataille : match perdu. Déserteur pendant 14:20. » after a reload mid-match. Nothing for deaths and waves.

## The score lines and the tracker

Two lines at the top centre (`#bgScore`, at most 300 × 44 px, above the map window): each side's emblem, « Bases : 3  Ressources : 1240/2000 », and during the preparation a third « Ouverture des portes dans 1:32 ». In mode `'bg'` the tracker's block is « Arathi Basin · 12:40 », the order's line and the hero's line (`bgOrderLine`, `bgHeroLine`).

## The scene and the frames of a match

`render/bg-scene.ts` `drawBg` is `drawArena`'s model on the backdrop of the world's Arathi Highlands zone (`BG_SCENE`, which needs a flora set): the hero's fight as a real fight (the party in the arena's slots, the enemy players by `pvpFoes`), the hero alone in his walk pose on the road, standing in the preparation, lying and drained when dead. The scene restarts (a new `key`) when a seat changes: a fallen player vanishes and a newcomer appears with no walk-in, the price of at most five a side. The party column is the other Mates of the fight (no pets, at most four), the hero's bars follow his seated unit (« Mort » while dead) and the target frame is the enemy in front. **Left out:** the enemy pets and strangers' pets, the hero's mount (he runs on foot in the scene), and the buff row keeps the road's set.

## The map window

`#wBg`, its own element like `#wProfile` (not a `WinId`, so the bag or the sheet can open beside it), 400×370 at `left: calc(50% - 36px); top: 48px`, on the dialog border (the atlas has no battlefield-minimap border) with the client's ×. It opens on `bgStart`, closes on `bgEnd`, by its ×, by Escape, and the M key, the micro-button and the minimap toggle it in a match. Spike 2 measured that it clears the party column, chat, buff row, minimap, tracker and action bar at 1152 and 1512 wide; with the hero in a fight the scene is visible left of it.

- **The picture is cropped** to the valley (`BG_MAP_CROP`: x 22-78 %, y 10-71 % of the zone map, in a 384×278 box), since the whole picture collides three labels. The two starts fall outside it, so `bgMapPoint` clamps a point 8 px inside the box.
- **Label rules:** under the base's emblem, not wrapping, at least 76 px wide, with a text shadow: the name, « 3 – 2 » (the hero's side then the enemy's, in their colours), while assaulted a countdown bar in the assaulter's colour with its time, and a graveyard's wait as a line of the label, « ✝ 3 · 0:12 » (there is no free spot beside a base). The dots are drawn under the labels.
- **Dots:** one per living player at `pos`, in the side's colour, the hero's gold and larger, a guildmate's with a green ring, players on one spot spread on a small circle, a CSS transition between renders. **Both teams' dots** are shown, which departs from the client's map (the player's team only).
- **The order is this game's own gesture** (the client has none on that map): a click on a base sends `bgOrder`, a click on it again or « Annuler l'ordre » cancels; allowed while dead and in the preparation. The mark is a gold ring on the base and a gold dashed line from the hero's dot (or his start) to it; the order is also written under the map, with the hero's line (cut with « … » and a `title`).
- **The bases' icons:** the client's own map icons (`bgPoi:<node>:<state>`, the 16×16 cells of `Interface/Minimap/POIIcons`, `BG_POI` in `tools/lib/ui-spec.ts`), drawn at their 16 px as the client's map does: each base its own picture (the stables' horse, the anvil, the farm, the lumber, the mine) in five states, neutral grey, held in the holder's colour, and half grey half the assaulter's colour, pulsing, while assaulted. The start points keep the faction emblems (`pvpIcon`).
- The foot: « Annuler l'ordre », « Scores » and « Quitter… » (`askConfirm`: « Tu seras déserteur pendant 15 min. », then `bgQuit`).

## The score board

`showBgScore` on the veil, on `frameArt('scoreFrame')` as the dungeon's debrief (`showSummary`) uses it:

| `scoreFrame` area | Dungeon debrief (existing) | Battleground board (new) |
|---|---|---|
| `title` | « Donjon terminé ! » | « L'Alliance gagne ! » |
| `head` | dungeon · time · wipes | both scores · duration |
| `body` | gold, XP, reputation, damage, loot, the group to invite | the players' rows, the hero's honor line, the tabs, the button |
| `close` | back to the zone (`backToZone`) | hides the board |

The rows (`bgScoreRows`) are every player sorted by killing blows, then fewer deaths, then name, in his side's colour with « (A) » or « (H) », cut with « … » and a `title`, the hero's lit; the columns are Nom, Coups fatals, Morts, Attaquées, Défendues (Classic's, less its honor column: no honor is invented for the other 29). The foot reads « Honneur gagné : 412 · Victoires honorables : 9 », the tabs « Tous », « Alliance », « Horde », and « Quitter le champ de bataille » at the end or « Fermer » during the match. It opens on `bgEnd` (also with the tab hidden) and from the map's « Scores », refreshed on the slow tick while open.

## The night's tab and proposal (#245)

During a calendar night (`docs/sim/endgame.md`) the finder's « Champs de bataille » well button reads « Arrêter la soirée » (`bgButton`, `ui/bg-model.ts`, never disabled) and the guild line counts the night's signed-up members online. The proposal is accepted **with no click**, even with the finder's auto-accept off: the night is the player's own « go » given on the calendar, so a 12 s proposal he may not be at the screen for would only make it fail (the same reason serves the absence, where nobody clicks). The way out is « Arrêter la soirée » (the strip, the tab or the calendar's pane); quitting a match by hand (`bgQuit`) also stops the night.
