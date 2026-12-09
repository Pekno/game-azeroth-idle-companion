# Zones, quests and the outing

Part of the design docs (docs/design.md).

## Decided

- The towns of the walk grids (issue #318, found asking why Stranglethorn holds half of the climb's swum yards; the owner's standing rule of 9 Dec 2026, « don't invent or tweak it, look into how theses quests/zone are realy accessed by a player »; `docs/content/walk-grids.md`, « The towns »): **a placed WMO is ground when a place stands on it**: a quest giver or ender, inn, flight master, vendor or graveyard that the grid has on water, on a pocket of dry land the road does not reach, or blocked and over 25 yards from the road's land, and whose spawn height in the dump (`position_z`, within 3 yards) is a floor of that WMO's (the client's collision faces) under it in the plan. The proof is per **placement** (the uid in `wmos.json`), never every copy of the model, and it is a committed list with its evidence (`tools/walk-grids/ground-wmos.json`, made by `npm run walk-grids -- towns`), not a name rule: 20 placements, Booty Bay's town above all (44 places on it), Stormwind (the city's pocket), the night elf lodges and houses of Feathermoon, the Loch Modan dam, a few docks, planks and wrecks, Anvilmar. Why: the grid is the client's terrain and models, and Booty Bay's floors and its tunnel through the hill were in none of its rules, so the inn, both flight masters and the vendors stood in the bay and every walk in or out swam 230 to 480 yards (the inn to Grom'gol 466 swum, now 129; to the Rebel Camp 362, now 25). **Overlapping floors on a plane grid: the union, no level chosen**: the grid has no height, a cell is passable when any floor of a stamped placement is over it (as the decks always were), and a floor nearest the surface would cut the tunnel the way in is made of (measured: of the 328 cells Booty Bay makes passable, 203 are the tunnel's, under the hill by more than 10 yards); the limit, that a tunnel or an upper floor is joined in the plan to every cell around its outline, is the caves' and mines' decks' already. A floor under the water by more than the wading depth is a diver's (a wreck on a lake's bed), not ground. **Left out on purpose**: the Undercity (a lower level under Tirisfal: its outline would join every cell above it, the way in is the Ruins' stair) and Orgrimmar (Durotar's city; the Azshara spot on it is another zone's); inns, barracks and houses with a stub of 4 to 12 yards (their interiors are not stamped for a stub); the islands (Feathermoon, Rut'theran) are the ferry's and the boat's, not a floor's. The build's report counts the dry land without the water as well (`landPockets`), so that a pocket only water joins to the road shows. The climb was not re-run here.
  9 Dec 2026.
- The M2 doodads of the walk grids (issue #312, continuing #302 under the owner's rule of 9 Dec 2026, « don't invent or tweak it, look into how theses quests/zone are realy accessed by a player »; `docs/content/walk-grids.md`, « Doodads »): the models the tiles place (rope bridges, docks, boardwalks, stairs, stepping stones: 25 models, chosen **by name** because the client keeps no flag) have their collision triangles within 50° of the vertical stamped on the grid as decks; the rocks, logs, tents, fences and trees are **not** (rocks tried as an ablation closed none of the remaining islands and added 53,000 deck cells). Thousand Needles' three islands closed by the rope bridges (the wiki says the same); 6 islands remain, joined by the straight link, none by a rule. **A place in another zone's box is not moved** by the client's area id: the mapping from a terrain chunk's area to its zone can be made, but 995 of the 36,000 places of the 39 zones stand in a chunk of another world zone's area (a Durotar quest's mobs in the Barrens' Southfury River, Hillsbrad's Dalaran loot in Alterac), and moving them would take quests' own-zone objectives away; the Hederine places and Ogunaro Wolfrunner stay an Azshara island, listed in `notes.md`. Open: the 4 remaining islands (Durotar's shrine, Angor Fortress, two Thousand Needles iron veins) and Azshara's 2 wait for a way a player really takes.
  9 Dec 2026.
- A quest that kills the hero waits two levels (issue #281, the owner, 9 Dec 2026: « yes wait 1 level, if no improvment in the simulation test to wait 2 levels »; `docs/sim/quests.md`): one death on a quest's objective gives it up (`CONFIG.zone.quest.maxDeaths`, two before), and a quest given up comes back once the hero has gained two levels (`backLevels`, one before). Measured on the climb, 8 seeds: with one level a seed stayed stuck at 22 and the deaths an hour of 21-30 rose (2.15 → 5.22), so two levels were measured as he asked: every hero reaches 60, the deaths an hour fall in every bracket (2.18 / 3.69 / 2.15 / 2.63 / 2.08 / 1.51 → 1.44 / 3.31 / 1.55 / 1.84 / 1.81 / 1.21), the quests given up rise by a quarter to a half (the price: more quests under « En attente »), the hours stay within the seeds' noise (240.2 → 245.1). The turns rule (`maxTries`, a line whose targets are all away) is unchanged.
- The fatigue water, the decks and the island links of the walk grids (issue #302, the owner, 9 Dec 2026, on the 10 h swum per climb: « are we sure it is normal to swim this much ? » and « as in classic there is fatigue bar that pops up when your too far from the coast »; `docs/content/walk-grids.md`, `docs/sim/outing.md`, « The paths »): (1) **no route crosses open sea where Classic's fatigue bar would show** (« yes use fatigue to block open sea crossing »): the water of an ocean chunk with no attributes in the client's tiles (and the tiles the client lacks) is blocked, **inferred from the data** because the client names no such flag (the chunks along the coast carry a `fishable` mask, the open sea none; the fallback would be the distance from the coast), 5.5 of the 8.2 million water cells; (2) **bridges are added** (« add the bridges »), and so are docks, platforms, caves, mines and tunnels, because the client builds them as WMOs whose floors are put on the grid as passable land (the tiles' object files hold the placements, the WMOs the floors); (3) **water keeps costing the ratio of the two speeds (1.48)** until the swum yards per zone, now in the climb's walk tally (`walk.swum.zone.<zone>`), are read after (1) and (2); (4) **the automatic island links were reviewed against how a player really gets there** (« there is tunnels that connects it »), and **no ramp or other generic rule stands in for the road** (the owner, 9 Dec 2026, refusing the builder's ramp rule, a 70° limit capped at 400 yards: « don't invent or tweak it, look into how theses quests/zone are realy accessed by a player »): the slope limit stays 60° everywhere; of 56 islands, 9 remain: 11 closed by adding to the decks the models whose footprint and height sit at the crossing (hives, ogre mounds, the Plaguewood tunnel, Thunder Bluff's mesas, the Dire Maul compound, Blackrock's halls), 20 more by counting the decks' **render faces** as floors (the client's own collision rule: the bridges, docks and mesas have no face flagged 0x08), **Teldrassil's portal** (the dump's `areatrigger_teleport` 527 and 542, a `links.json` entry with its `why`, 0 ms, Rut'theran Village), and the rest left as the straight link, with what the wiki says and what the data lacks (`npm run walk-grids -- islands`, `notes.md`) for the owner; the owner then said « For the remaining spot you can use the web browser to look for information on how to access it »; a hand link in `links.json` must say `why` it is real; (5) **the ghost walks on water at the ghost's speed** (« ghost walks on water, they are faster this way »). The models added to the decks are an inference from where they stand, for the owner to confirm. Rejected: a ramp rule (a 70° limit with a 400-yard cap, then higher: the builder's invention, refused by the owner), a per-triangle slope of 50° as the limit (the client's rule can only cut cells: it opens none of the cells over 60° on their average and would cut 3.7 million of the 19.9 million land cells under it, 18.7 %), and a distance-from-the-coast rule while the client's own chunks say where the open sea is.
  9 Dec 2026.
- The walk grids (issue #286, the last of #24's four sub-issues; `docs/content/walk-grids.md`, `docs/sim/outing.md`, « The paths »): the hero's walks follow paths over a walkable grid of each zone, cut out of the client's terrain at the terrain's own 4.17 yards a cell, instead of straight lines; the owner's directions were that the paths are computed our own way (no add-on or guide data) and that the grid should later serve farming routes. Rules, each with its reason:
  a cell is land, water or blocked, and a land cell is blocked over a **60° slope** on its average gradient (the client's 50° is per triangle; on a cell's average it cuts Coldridge Valley off the zone's land at 45° and 50° and is clear at 55° and 60°; measured 9 Dec 2026); **water is swum** at Classic's 4.72 yards a second, a mounted hero dismounting to swim, the path taking the swim when it is quicker (water costs the run speed over the swim speed more a step) and the land round when it is not, a tile the client lacks (the open sea) being water; **lifts** are links between two cells, from the dump's pairs of type-11 gameobjects (Thunder Bluff's and Thousand Needles' elevators), their ride the straight distance at the run speed (the dump has no lift speed), and any other piece of land of 200 cells or more that holds a place and that the main land does not reach is joined to it by one automatic link, printed in the build's report so that the owner can correct it in the committed `tools/walk-grids/links.json`; **bridges** (a WMO's footprint) are not modelled (the spike's 0.6 % effect on path lengths), **interiors are not** (the height map is the surface only): a place that is not on the main land is walked to by the path to the nearest passable cell and a straight stub of the real distance; choosing stays on the straight line (the pull's radius, the nearest vendor and graveyard), only the walk to what was chosen is the path; the grids live in the pictures' store as one gzipped file and join the content at boot, a world with none walking straight lines (no switch, the content decides); the search is integer arithmetic with a total-order tie-break so that every machine finds the same path, and the paths between two cells are cached per game.
  9 Dec 2026.
- A new hero starts at its race's own spot (issue #285, the owner, 8 Dec 2026, on a first walk of over a minute out of an inn: « Why tho' ? A dwarf of gnome spawn at like 1meter of his first few quests »; `docs/sim/outing.md`, `docs/content/quest-places.md`): the importer writes the dump's `playercreateinfo` position of each race (`hero.startAt`, per class only where the dump differs: it never does), and a hero made now stands there, not at the zone's inn (Kharanos, Razor Hill: 500 yards and more from the valley's givers, a fault against Classic). Classic binds a new character's Hearthstone to its starting location and the player re-binds at an innkeeper, so the starting spot is also the hero's home (`Player.startBind`) until it first stands at an inn of its side or enters another zone; an old save has none and keeps the inn, and a hero entering a zone that is not its starting zone keeps the flight master or the inn.
  8 Dec 2026.
- The walk home (issue #282, built with #285, the owner, 7 Dec 2026: « go with your recommendation for #282 », which was options 2 and 3 together): when the provisions run out the hero goes to the nearest vendor of food and drink their side may use, and takes the hearthstone to the inn instead when it is off cooldown. One config value, `CONFIG.zone.walk.home`, with three settings, `inn` (the old way: the inn, by the stone when ready), `vendor` and `vendor+hearth` (the default); the three are kept and measured side by side so that what the choice costs stays visible (`docs/sim/outing.md`, « The real walks »). The end of an outing, a full bag and worn gear still go to the inn: the night's repairs, sales, potions and trainer are the inn's.
  7 Dec 2026.
- The real walks (issue #285, the third sub-issue of #24; `docs/sim/outing.md`, `docs/content/quest-places.md`): the hero has a place in its zone and a walk costs the straight-line distance, at Classic's run speed (7 yards a second, the mounts' +60 % and +100 %, the ghost's +25 %), with no factor on the distance. Rules, each with its reason:
  a quest hub is the giver's spot, within 60 yards (the importer's measure of a hub); the objective step works the nearest workable quest (a walk is what the quest costs, and the old « easiest first » only breaks a tie); the ready quests are handed in at the nearest ender, a tour, before the way home; an ordinary fight is drawn among the monsters within 150 yards of the hero (the spike's value, not Classic's: it decides where the hero grinds, not what a walk costs); the ghost starts at the graveyard nearest its body; the zone choice is unchanged (it already takes the zone with the most quests left).
  Departures, each with its reason: a place in another zone or in a capital is not walked to (a 6,000-yard straight line through other zones is no road, and crossing a zone is the flight's: the quest line or the hand-in there is played where the hero stands, like the 37 quests the dump gives no spot); no path, no terrain, no roads (straight lines; issue #286).
- Quest trips (issue #298, sub-issue of #24; `docs/sim/outing.md`): a quest whose giver or ender stands in another zone or a capital is a trip, not a place played where the hero stands, which closes the departure above. Rules, each with its reason: (1) the flight is the zone flight already decided (6 s ÷ the mount, no fee), as the world has no taxi paths or fares, so the trip costs its walks (to the flight master, from the landing to the NPC and back); a gold sink is a separate decision; (2) across continents the flight is a flat `walk.trip.seaMs` (60 s), the world having no boats or zeppelins; (3) a capital has no grid, so its walk is a flat `walk.trip.capitalYd` (250 yd) each way; (4) the trip is one leg, out and back, with its frames played at its end, so there is no saved away state and a reload loses the time already spent; (5) errands are grouped by destination, taken only when nothing nearer is left, each destination once an outing, so the climb cannot run away as the first #285 build did; (6) a done quest of another zone is handed in where its ender stands when the hero is there anyway, while a giver in another zone is reached by a trip from the quest's own zone; an explore objective in another zone stays played in place.
  The climb is slower, as the spike measured (`release/next/real-walks/notes.md`, `## Measured`): the owner accepted it on 8 Dec 2026 (221.5 h against 144.9 h), nothing was tuned to bring it back. The flat walk is not a switch any more (see the 8 Dec 2026 entry below); the new rules have `tests/unit/real-walks.test.ts`.
  7 Dec 2026.
- Quest positions in the world (issue #284, the second of #24's four sub-issues; `docs/content/quest-places.md`): the importer writes where each quest happens, and the sim reads none of it until #285.
  Rules, each with its reason: a quest belongs to the zone where it is done, so its objectives' spots are the points inside that zone's extent; a giver or ender in a neighbouring zone keeps its real spot with its own zone id (the quest's text and the dump say so), and one in a capital that no zone's box holds names its continent; a quest an item starts is taken where the item drops (the world has no other place for it); an escort starts at its escortee only when nothing else gives it a spot; an objective whose monster is summoned has no spot and is listed, not guessed (« no invented positions »); every pooled point counts, a point only a game event spawns does not.
  Departures: spots are clusters of 50 yards, at most 20 an objective (the sim walks to a place, not to a spawn point, and the world stays under 0.5 MB more); a point's zone is the zone whose picture box holds it (the build's label only breaks a tie of boxes), because the validation is the box.
  7 Dec 2026.- Honor: road PvP pays, a weekly standing against a simulated realm, 14 ranks that can be lost (issue #239, the owner, 2026-12-04; `docs/sim/honor.md`). « PvP sauvage » is the road's encounters only; no lifetime points; the title shows on the hero; the kills made before are not converted.
  Departures, each with its reason: one weekly reset on the raid's week (an ISO week, Monday), not Classic's Tuesday, because the game has one week and not two; a live estimate of the week's standing and rank points in the window, because a week with no feedback would read as nothing happening; everyone else's rank is fixed by their name's hash against a table Classic does not have (Classic has their rank points), because the sim has no other players' history and draws nothing from a stream; that rank is capped by level (`floor((level − 10) / 4) + 1`) so a level 20 is not a Grand Marshal; the realm is 1,000 a side with a weekly jitter of 0.85 to 1.15, an invention sized for battlegrounds, measured by the `honor` block and left for the owner to rescale; no « Aujourd'hui » / « Hier » lines, the sim has no day; the diminishing return on a same-day victim stays with #240 (Classic's is per day, and a track never holds a name twice). The formula's numbers are CMaNGOS's, where the spec's were from memory: no cap of 2 on the level ratio, the source's shares.
- PvP rewards (issue #243, the owner, 2026-12-04: « Classic's three layers, nothing invented, no currency of our own »; `docs/sim/honor.md`, `docs/sim/battlegrounds.md`, `docs/sim/endgame.md`): a match pays the battleground's Marks of Honor (3 to a winner, 1 to a loser, none to a deserter) and the reputation of the hero's side's faction; a new « Intendant » tab sells the rank gear for gold at the dump's price and takes the Marks' quests; the Arathi Basin faction's goods are the Arathi Highlands' emissary's. The five choices of the spec, each the recommendation:
  (1) the quartermaster in every Town and Arathi Basin's goods at the emissary of the Arathi Highlands (Classic's place), not everything in every Town nor the quartermaster only near the capitals;
  (2) a new baked `quartermaster` person in the street, as a later `(local)` step: until it is built the tab exists and nobody stands in the street for it;
  (3) the Marks' quests pay what the world holds, reputation and money, **no honor** (the dump has none for them), a follow-up if an import finds it;
  (4) Warsong's reputation buys nothing (the dump holds no goods for the Silverwing Sentinels and the Warsong Outriders): the standing is Classic's and is earned, with no shop;
  (5) a rank piece in the bag cannot be put on until the rank is back, a worn piece is never taken off.
  Departures from Classic, each with its reason: one quartermaster for the dump's five a side, standing in every Town, because the capitals have no Town in this game; **no vendor discount** from Sergeant on (not asked; a later issue); **no mail for a Mark lost to a full bag** (Classic mails it, the game has no mail: the bag throws its cheapest junk first, else leaves the Marks with an orange line); the **holiday weekends' rates are not played**; **the faction's rations and bandages are not sold** (12 of the 134 goods of the two Arathi Basin factions: the game has no buff for them, so they would be dead items); the **current rank is asked at each equip**, recalled from CMaNGOS's `Player::CanUseItem` and **not re-read from its source** (one function, `rankAllows`; if the source asks the highest rank it compares with `honor.best`); the 3 / 1 Marks, 10 reputation a 200 resources and 35 a flag capture are recalled from CMaNGOS too and sit in `CONFIG.bg` (said in its header); the PvP goods join the gear peers (a few level-45 green slots moved, `gear` and `class-gear`); a guild member never wears nor buys rank gear.
  6 Dec 2026.
- Zones come before dungeons in the import: the first deliverable of the CMaNGOS import is playable zones.
  21 Oct 2026.
- The starting zone depends on the race; a world map (bottom button and M) picks the next zone, with each zone's level, its difficulty colour (grey = 0 XP) and the progress in it.
  21 Oct 2026.
- The map places the zones from the CMaNGOS spawn points, not by hand; the zone maps serve three places: the zoom from the world map, the minimap and the travel screen.
  21 Oct 2026.
- An outing is N fights (10 at first), then a night at the inn (life and mana full); on death the hero runs back to the corpse as a ghost, and the run is longer the deeper into the outing the death happened.
  The meal pauses between fights stay.
  21 Oct 2026 (v8).
  « à la mort, on retourne à son corps pour ressusciter ».
- An elite quest only appears when an elite of the zone is within level range, and is abandoned after 2 wipes.
  21 Oct 2026.
- Monster frequency: a spawn point counts 1, damped by its respawn time (x min(1, 5 min / respawn)), so a rare stays rare.
  21 Oct 2026 (reversed for rares on 24 Oct 2026: a rare counts a whole spawn point while it is up, then is absent during its respawn after being killed, v25).
- An outing has steps: quest givers followed by their objective, chests and adventurers (the old invitations become steps), and fights.
  Every objective type of the genre exists (pack, elite, rare, waves, escort, collection, gathering).
  21 Oct 2026 (v10).
  « tous les types de quêtes du genre ».
- Elites are done solo but are risky: eat well first, a tank makes the fight safe.
  The old rule "a tank is required" is gone.
  A death during an objective means retrying after the resurrection, and the quest is abandoned at the second death.
  21 Oct 2026 (v10).
- The hero starts at level 1 in the race's real starting zone (Elwynn, Dun Morogh, Teldrassil, Durotar, Tirisfal, Mulgore).
  22 Oct 2026 (v11).
  Settles the open question "start at 18 or at 1".
- The minimap keeps the hero's dot fixed at the centre and the map scrolls under it, as in WoW.
  21 Oct 2026.
  « seul son point, fixe au centre, et la carte qui défile dessous, comme dans WoW ».
- Going back to the inn is by hearthstone (cast by the whole group), and the return to the hunting ground is on foot; death does not change: the ghost starts again from the inn.
  22 Oct 2026.
  « la pierre de foyer pour aller à l'auberge, puis le retour à pied ».
- Each zone has its own scene: colours from the zone's client thumbnail (`achievement_zone_*`), shapes from a biome table keyed by zone id.
  22 Oct 2026.
- The outing's length is the player's choice (5 to 30 steps, 10 by default); monsters hit harder the farther the hero goes, and a hearthstone in the bag forces the return.
  Why: the owner wanted "plus d'XP plus on va loin" with a risk.
  22 Oct 2026 (v13).
  (The distance XP bonus `farXp` was later removed: see `xp-and-pace.md`, 11 Nov.)
  The danger of distance: +4 % damage per step at first, then +2 % per step and only beyond the 10th (22 Oct 2026, v13: counted from the first step it doubled the mage's deaths on elites and dropped him to 18.5 % of a level per minute while every class must climb at the druid's pace).
  Reversed by the audit's phase B (23 Oct 2026, v17): +1.5 % per step from the first step (`zone.far.damage` 0.015, step 10 about +15 %), with a rare step far from the inn (`zone.far.rare`).
- The hero eats and drinks anywhere, every pause consuming the bought provisions; there is no dedicated resting place.
  22 Oct 2026.
  « on n'a pas besoin de lieux de repos dédiés ».
- The outing bar is a road drawn to scale from inn to inn, with the hero's face and one pin per quest, all icons taken from the client (never drawn extras): crossed swords for a pack, orange skull for an elite, silver skull for a rare, shield for waves, cart for escort, loot bags for collection, herb leaf for gathering, the minimap chest for chests, the group-quest marker for adventurers.
  22 Oct 2026.
  « la route ».
- Quests give real Classic texts (description, objectives, thanks; in English) on the parchment and in the log; the importer also reads quest givers; the six starting valleys' quests are imported (a new hero had missed his first dozen).
  24 Oct 2026 (v31).
- Every quest of a zone is done only once, as in Classic: a zone whose quests are all done has no giver left and its steps are fights; a quest abandoned after 2 deaths comes back once the others are done; the quest log lists the zone's finished quests « (Terminée) » and failed ones « (Échec) ».
  25 Oct 2026.
  Consequence at 60: a finished zone only gives reputation through its monsters.
  The measured cost: the simulated climb jumped from 63.7 h to over 139 h, because the 51-60 world lacks quests.
- Travel is a flight from the town: « Voyager ici » closes the map, the hearthstone takes the group to town, the flight master at his perch, the gryphon (or wyvern) flies over the target zone's map, landing in its town where the town window opens each time for the errands.
  No fee, no errands at departure, flight duration unchanged (6 s / mount), no flight master tab.
  25 Oct 2026 (v33).
  About 26 s in all: « les rituels de WoW ont droit à leur vraie pause ».
  The starting zone of a travel in flight is refused ("attends d'atterrir"); a travel requested during the night leaves at dawn from the inn door.
- A quest waits for the hero's level: its `MinLevel` and not while it is red (5 levels above); the zone list is ordered as its quests open and stops at the first one too high; its rewards need no level, as in Classic.
  Why: 8 hours of catch-up walked the list down to quests 15 levels above the hero and wore their rewards at once.
  26 Oct 2026 (v38).
  Changed 2026-12-06 (issue #24): each quest is judged on its own level (`questShut`), not by the list's first quest above the hero; a quest after a shut one is offered. The quest log holds the open ones (`docs/sim/quests.md`).
- A grey quest (its level is gray to the hero) is not taken by itself, but can be taken by hand (`takeQuestBack`); a quest already in the log stays held when it turns grey. The owner, 2026-12-06 (issue #24).
- Quests that need a reputation wait for it (end of list); the import leaves out quests the hero could never take (a faction no zone holds, an exclusive group already taken, a repeatable gear exchange).
  27 Oct 2026 (v44).
- A zone that is grey for the hero (its top level at or under the hero's grey level) is for farming: its whole population up to the top of the window, each by spawn weight, chests at the zone's level at most; not "facing enemies of your level".
  2 Nov 2026 (v63).
  « if you go back to a lower zone you're here to farm ressources, or loot, not to face ennemy from your level ».
- PvP encounters join the outing: in the opposite faction's zone they are far more frequent than in contested zones; instead of an NPC, one or several fake players with names, faction icon and the like attack the hero and his group; an active player can still skip it with the hearthstone as only a part of the outing is visible.
  3 Nov 2026 (v78).
  The owner's answers: victory follows Classic (honor only, no XP or loot, honorable victories counted in achievements); enemies around the hero's level with rare gankers far stronger in enemy territory (above 50 the ganker is a better-equipped 60); a PvP death does not wear gear and the step passes; offline plays PvP steps like the others (no automatic avoidance); enemies target the healer, then the top damage dealer.
- Quests are Classic's, with their real objectives (v120-v121): each quest carries its side, its chains and its real objectives (`goals`, read from `quest_template`); the sim plays those objectives with the quest items in the bag; XP and money are Classic's, with no share or multiplier; chain parts keep Classic's titles, never numbered, the journal and frames saying « étape 3 sur 13 »; the finished quests have their own greyed section in the log.
  11-12 Nov 2026.
  Tickets #22 to #26 and #30: « I don't mind having the leveling take more time… quests should be re-processed and more accurate to what their real objectives are »; « properly implement chained quests… keep the timer »; « NO… as close as Classic as possible, so don't add an offset »; « WoW's own XP numbers »; « stackable bleeds… are really important ».
- Quest items go into the bag as in Classic: without room the quest cannot be taken and waits; a present player may throw an item away to make room.
  Group quests (`Type 1`: 183 in the dump, 151 kept by the import) are done alone with the 2-deaths rule; a ticket (#41) asks the UI to suggest forming a group.
  (Settled on 13 Nov 2026, issue #41, see below.)
  Quests that cannot be finished in their zone (loot from another zone, summoned monsters, instances only, events the dump does not finish) are left out at import, listed in the report, with a ticket.
  11 Nov 2026.
- Only the copies of an item that its quests still ask are kept: a copy past the count is an ordinary item, sold at the inn, thrown from a full bag and rolled for by the group like any (Classic: a player sells it); a stack that straddles the count is kept whole.
  15 Nov 2026 (issue #164, the owner: « OK with the recommendations »).
  The dump's loot conditions and unique items (a quest starter dropping on every kill) are a separate importer fix (#168); the quests the dump doesn't pay (#43) are measured with #27's sinks, not here.
- An abandoned quest only returns after a level is gained, and a quest whose targets are all skulls for the lone hero waits until he can do it; the hero pulls the weakest monster when all are skulls and no longer goes home for provisions he cannot pay.
  12 Nov 2026 (v121, after the first measure: 83 % of 2,798 abandoned quests were the same ones taken 5 times or more).
- PvP pays, in a richer form: world PvP, and battlegrounds matched like dungeons and raids (with strangers or the hero's guildmates), shown as a top view of the map with each side's dots moving to objectives.
  The player picks an objective, the hero walks to it and fights the other faction's players on the way, and the player chooses when to attack or defend from the numbers.
  It is planned in depth first.
  10 Nov 2026 (issue #2, to plan).
  « This would need in-depth planning to do it ».
  **The design, 4 Dec 2026 (issue #1, the parent, and its sub-issues #237 to #245, to build):**
  - World PvP is the road's encounters, which pay honor, and nothing else: « only road encounters that pays honor » (#239).
  - Honor is « Classic's weekly standing against a simulated realm with decay »: the week's honor gives a standing, the standing rank points, which decay, and the 14 ranks can be lost; the rank's title shows on the hero; the honorable kills already made are not converted (#239).
  - Battlegrounds are Arathi Basin and Warsong Gulch, from Classic's own levels and in its brackets; Alterac Valley is for later (#236): « Limit yourself to easier battlegrounds ».
    A match lasts what it lasts in Classic, with twinks in the low brackets on both sides.
    The fight where the hero stands is a real fight, every fight of the map is a real fight, as #240 decided further down this page; everyone picks an objective by their own PvP Maîtrise and the player's click overrides the hero's choice (#240, #241, #242).
  - The queue is a « Champs de bataille » tab of the group finder; the team is strangers and the guildmates who are online, never picked by the player (#241).
  - The rewards are Classic's three layers, nothing invented: the rank gear at the PvP quartermasters, the battlegrounds' reputations through the emissaries, the Marks of Honor and their turn-ins (#243).
  - The import they need (the battlegrounds, the vendors and rank gear, the factions, the marks, the two maps) is a session on the owner's PC, after the plans (#237).
  - It is built as sub-issues, in three waves, and not as one piece: « create multiple sub-issues that will be tackled either in parallel or one by one ».
  The two Maîtrises and the guild's kind are in `guild-and-people.md`, the battleground nights in `raids-and-endgame.md`.
  4 Dec 2026 (issue #239, to build). 4 Dec 2026 (issue #240, to build). 4 Dec 2026 (issue #241, to build). 4 Dec 2026 (issue #242, to build). 4 Dec 2026 (issue #243, to build). 4 Dec 2026 (issue #236, to plan).
- The zone title banner shows on the walk into the zone at the first arrival, not after the flight, where the Town window cut it.
  11 Nov 2026 (issue #34, built).
  « move it to the walk into the zone when you arrive first ».
- A group quest is tagged « (Groupe) » in the quest frame and the tracker, as in Classic, and a « Chercher un groupe » button invites partners (those met on the road, the guild members online): the hero does that quest with them and the group breaks up once it is done.
  The pilot does not form these groups on its own (a manual action for now, the absence stays predictable); until grouped, the quest is still done solo with the 2-death rule, or waits while its targets are too strong (`skullBlock`).
  13 Nov 2026 (issue #41, to build).
  On the plan (15 Nov 2026, « OK with the recommendations »): « Chercher un groupe » fills the zone group (`CONFIG.zone.party.max`, 3) with the guild members available first (they always say yes, as in the finder), then contacts, who answer at the guild invitation's `contactChance`; the partners carry the quest (`forQuest`) and leave when it is done or given up; the quest is no longer blocked by `skullBlock` while they are there and its giver comes on the next step.
  Only `Type 1` quests get the button (a quest too strong for another reason waits for a level, as in Classic).
  The button sits in the quest log's middle well (the client's « Partager », a departure: Classic's Share Quest) and in the giver frame's « Accepter » well on a group quest blocked for strength (the group forms on the spot and the quest is taken).
  A quest group is not kept across a reload or an absence (temporary, like a road partner).
  The quest log lists every quest waiting under « En attente », with its reason, the button only on group quests.
- The walk home goes at the way out's pace, including what a step costs besides its fight (the walk between pulls as the road shows it), i.e. the steps' real distance; the mount shortens it as before.
  Later, movement faithful to the quests' real spots on the map, ending in a walk to the flight master or the inn (#119).
  13 Nov 2026 (issue #42, built).
  Built (15 Nov 2026, with #105): the group walks back the road it walked out (`ZoneState.walked`: every walk between two pulls, on foot's scale, the loot window's share counted), at the hero's pace now (a mount bought on the way shortens it); the flight's walk home is the same.
  « a is the way to go for the moment, and also in the future I'd like the player's movement to be more faithful to where you go to do quests ».
- PvP on the road: no damage lever for the ganker (a better level and better gear only, as said on 6 Nov); 40-58 % of PvP steps won and the class gaps are kept (re-read after #1's talents); `CONFIG.pvp.gs` stays 1.2; an enemy caster stays back and casts, as the hero's partners do (same rules for everyone); the world map's zone tooltip shows Classic's territory, « (Contesté) », « (Alliance) », « (Horde) ».
  13 Nov 2026 (issue #14, built).
  Whether PvP pays is #2.
- The quest frames keep their 3.5 s: WoW's rituals get a real pause (the rule of 24 Oct: looting and the like are played for real, even at an idle-pace cost), and the player can click through a frame (its button, its × or Escape).
  The cost measured: 9 to 14 % of XP per minute in the early zones.
  13 Nov 2026 (issue #70, closed).

- The ghost run is the walk's length: the camera follows the hero's ghost from the inn to the body for the whole run, at the road's walking pace, and the run takes the time the morning's walk takes to that point (`ghostRoadMs` = `inn.walkMs` + `zone.walked`), × 0.6 for the night elf, ÷ `mountK`; no cap, a deep death costs about a minute.
  A partner down with the hero standing and no rezzer keeps today's still scene and the partner's 2.4 s walk-in; a rezzer raises them one at a time, 10 s each (issue #6) with no ghost run.
  « camera should follow the player ghost when he is coming back to its body, and it should go the same pace as when the player leaves or goes into journey, it should take the same time to go to that point. Except night elves which passive is a faster ghost. »
  29 Nov 2026 (issue #68; the Game Designer on autopilot approved the plan).
- Collector's Edition voucher quests are left out (only box owners had them): each starting zone's « Welcome! » (5841, 5842, 5843, 5847), matched by its given gift-voucher item, never by the name alone.
  30 Nov 2026 (the owner, issue #9; the extension to every starting zone is the planner's, accepted by the Game Designer on autopilot).
- A quest whose item another kept quest of its zone hands out (or makes from) has that quest as a prerequisite (`needs` becomes `prev`): an ordering the sim needs because the hero must hold the item, not a Classic gate. Same zone only.
  30 Nov 2026 (Game Designer, autopilot, #9).

- Battleground engine and Arathi Basin (#240, the simulation alone; the owner, 2026-11-10 and 2026-12-04, plan of 2026-12-05): 15 against 15 at Classic's real time, five bases, the first side to 2,000; the hero's brackets 20-29 to 60; twinks on both sides in the low brackets (15 / 10 / 5 % of the strangers' slots at 20-29 / 30-39 / 40-49); everyone, the hero included, picks an objective by their own PvP Maîtrise, no flat presence bonus, the player's order overrides the hero's choice; queue wait 1-5 min of game time while questing; Classic's 15 min deserter in its own field (a closed tab mid-match loses the match); a death is the graveyard's 30 s wave with no gear wear; honor in the fight the hero is seated in plus one share per 330 resources, the same-victim return counted by match. Departures and their reasons: `docs/sim/battlegrounds.md`.
- Battleground windows (#241; the owner, 2026-11-10 and 2026-12-04, plan of 2026-12-05; `docs/ui/battleground.md`): six choices.
  (1) The scene stays the hero's fight and run; the map is a window that opens by itself when the match starts and can be closed (no full-screen view).
  (2) The queue has a proposal step the player accepts, or that expires after 12 s with no deserter; auto-accept starts the match in the same tick.
  (3) Both teams' dots and a « 3 – 2 » count at each base, which departs from the client's own map (it shows the player's team only): « you'd see a "top view" of the map and dots corresponding to your and other team moving to point » (the owner, 2026-11-10).
  (4) The order is a click on a base, and a click on it again or « Annuler l'ordre » cancels: **this game's own invention**, the client has no gesture on that map; « As a player you'd be able to target an objective that would move your towards it ».
  (5) The score board's columns are the per-player counters kept in memory (killing blows, deaths, bases assaulted and defended), Classic's less its honor column; the hero's honor goes on a foot line and none is invented for the other 29.
  (6) The map window wears the dialog border `#wProfile` wears, the atlas having no battlefield-minimap border.
  The map is drawn cropped to the valley (spike 2 measured that the whole picture collides three labels), a graveyard's « ✝ » is a line of its base's label, and the bases wear the faction emblems until the client's POI icons are exported (a local step, #241's `Open`).
  5 Dec 2026 (issue #241, to build).

- Warsong Gulch (#242; the owner, 2026-12-04, plan of 2026-12-06): built with Arathi Basin's feature as a second rule set on the engine, 10 against 10, capture the flag, first to three captures, from level 10 in Classic's brackets; `docs/sim/battlegrounds.md`, `docs/ui/battleground.md`. Four choices: (1) a match has no timer (patch 1.12) but an **invented** safety cap at 2 h, more captures wins and an equal score is a draw paid as a loss (1 Mark); the block reports the share it ends; (2) the 10-19 twink share is 15 %, the 20-29 bracket's number; (3) a capture pays two kills' honor of the hero's level and 35 reputation (recalled, not re-read from the core); (4) the backdrop is Ashenvale for both sides. The order is a click on a flag, on a room's flag or on the middle.

## Rejected

- Waking up at the inn after a death in the zone.
  Why: the owner prefers the ghost run to the corpse. 21 Oct 2026.
- The inn instead of the meal pauses (life and mana kept from fight to fight), and a quest round (take 3 quests at the inn, hand them in on return).
  Considered and not kept on 21 Oct 2026.
- A minimap that is fixed while the hero's dot wanders on it.
  Why: the owner wants the dot at the centre and the map scrolling. 21 Oct 2026 (he first chose the fixed map, then reversed it before the end).
- Taking the scene colours from the zone maps.
  Why: their parchment skews the hues; the zone thumbnails are kept. 22 Oct 2026.
- A "resting place" step where the hero would eat.
  Why: eating happens anywhere and each pause consumes provisions. 22 Oct 2026.
- Other outing-bar designs (a gauge with "next: quest in 2 steps"; the old squares cleaned up).
  Why: the owner picked the road. 22 Oct 2026.
- An « Éviter les joueurs ennemis » option (an automatic hearthstone), and a PvP step that returns after each death.
  Rejected 3 Nov 2026.
- Numbering the parts of a chain in their title (« The Legend of Stalvan (3) »).
  Why: Classic's titles; the step is said beside. 11 Nov 2026.
- A replacement objective for quests that cannot be finished in their zone.
  Why: left aside, with a ticket. 11 Nov 2026.
- Quest items kept outside the bag, counted on the quest.
  Why: they go into the bag, as in Classic. 11 Nov 2026.
- Shortening the 3.5 s quest frames, or compensating their cost elsewhere.
  Why: WoW's rituals get a real pause; a compensation would be an invented boost. 13 Nov 2026 (issue #70).
- Making PvP harder through `CONFIG.pvp.gs`.
  Why: a weak lever, and the even 1v1 is already won 70-85 %. 13 Nov 2026 (issue #60).
- Lifetime honor points, with no weekly standing and no decay.
  Why: not Classic's rule; the owner chose the weekly standing against a simulated realm. 4 Dec 2026 (issue #1).
- A flat bonus to a battleground's or an event's outcome when the player is present.
  Why: « Yes, no flat presence bonus. We don't need this. »; presence pays through the player's own orders. 4 Dec 2026 (issue #1).
- An invented PvP currency.
  Why: Classic had none, and the project invents no item. 4 Dec 2026 (issue #1).
- A rule by numbers, a table of numbers by class and level, or a flat side constant for the fights away from the hero in a battleground.
  Why: spike 1 (#240): the « kill draws » rule named the engine's winner in 67 % of skirmishes (76 % with a side fudge), under the 80 % bar; the table is ≈ 500 invented numbers; a 5 against 5 engine fight costs only 8-15 ms. Every fight is a real fight, at most 5 a side. 5 Dec 2026.
