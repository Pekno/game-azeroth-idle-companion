# UI and windows

Part of the design docs (docs/design.md).

## Decided

- Queue eye by the minimap: it follows the client's. Hover shows the queue's tooltip (what is queued, the wait, a hint), right click opens a unit-menu box with « Quitter la file » (one line per queue when a dungeon and a battleground are both queued, named) and « Annuler », left click opens the finder on the queued kind's tab; the custom box is removed, and the wait is shown only on hover (the owner, 2026-12-15, #419; the details by the Game Designer, autopilot, #419).

- World map: the minimap's click, M and the micro-button open the world map on the hero's zone, as the client does; « ◂ Monde » or a right click goes up to the world; a dungeon, a raid or a zone with no picture opens the world (#410, Game Designer autopilot, 2026-12-15, on the owner's « unless the client does otherwise »).

- World map: the flight masters take the client's own taxi-node icons (`taxiframe/ui-taxi-icon-white.png` for a master the hero has learned, `ui-taxi-icon-gray.png` for one he has not, drawn at their native 16 px, no tint or halo of ours), on the picture, in the caption strip's list and in the legend's « Maître de vol » row; the minimap's winged boot (`townFlight`) stays the mark of the flight master as a service (the Town, « Voyager ici », the tracker, the strip's heading). The map knows no « the hero's own node » state, so the green icon is not mapped (issue #371).
- World map: a zone's map zooms (issue #494, the owner, 2026-12-18: « We'd need zoom on the map to see better », and « yes we need it »): the wheel zooms on the pointer, up to 3 times (the picture is soft past about 1.7 times, 900 by 600 shown at 540 by 360; the marks stay sharp), a drag moves the picture, the marks keep their size on screen, and a right click or « ◂ Monde » still goes back to the world. A departure from the client's map, which has two levels (the world, a zone): the marks become click targets, the orders of `zones-and-quests.md`. 18 Dec 2026 (issue #494, to build).
- Minimap: hovering a mark names it, with the client's tooltip (Copper Vein, Peacebloom), through hover areas over the marks as the zone map has; still no order from it (#494), so no click.
  21 Dec 2026 (issue #539, the owner, to build).
- World map: the boats' and zeppelins' docks are marks of the zoomed zone map (issue #416, decided by the Game Designer on the owner's behalf, autopilot, 2026-12-15). The minimap shows none (Classic draws no dock there). Only the docks the hero's side may ride are drawn (`side` missing means both), on any zone picked on the world map, like the flight masters. Docks on one continent with the same name, or under 0.03 of the picture apart (`DOCK_MERGE`), are one mark whose tooltip has one line per crossing and its ride time. The mark is read-only: no click and no travel from a dock, which would change the loop. The sim and the save do not change. The Classic client has no ship icon for a map (its POIIcons, the minimap's object atlas and the taxi frame hold none; its one zeppelin, `Vehicle-Air-Horde`, is a blob at 16 px), so the marks wear the game's own transport sheets, the boat (display 3015) and the zeppelin (3031) baked from the client's models, cut to 16 px with a 1 px dark outline (15 Dec 2026, issue #460, the owner: « go with your recommendation on #460 »; rejected there: the minimap's `Vehicle-Air-Horde` for the zeppelins, unreadable at 16 px and no set with a ship; a generic map icon such as `poi-town` or a tinted taxi node, which does not say « boat »; the marks kept off).

- World map: the zone's flight-master lines (« Maîtres de vol : n/m découverts », the masters' names) and the trip line (« Trajet : … ») move out of the zone detail to a caption strip under the map picture, so the zone list keeps its rows and the automatic-travel checkbox stays in view (2026-12-13, the owner, #356: « Ok for A on #356, do it »). The checkbox's label is « Voyager automatiquement vers la meilleure zone » (it was « Voyager quand la zone devient trop facile », from the rule "leave a zone that turned grey"; the owner, 2026-12-13: « Yes change the label, do it »), and its tooltip says what the planner does since #339.
- Creation screen: a class pick makes the hero strike a pose with one of the class's own fight effects on them, drawn at 3× like the sprite, rather than casting a spell at something (2026-12-06, the owner, #277: « more a pose with effect rather than casting a spell … arcane burst (needs to be scale x3 like the sprite) »).
  A race, gender or role pick keeps the pulse alone, and nothing plays when the screen opens (the Game Designer, autopilot, #277).

- The character select's Escape opens its own menu, whose one action is resetting the whole save behind the typed SUPPRIMER; Escape no longer goes back to the login, « Retour » stays a button; the reset is never in the in-game Game Menu (the owner, 2026-12-03, issue #215).
- The minimap's clock runs on game time 1:1 (`clockStr`, `isNight` read `game.time`: one clock minute is 60 s of ticks, like the hearthstone's cooldown and the spells), starting at 09:00 each session (`game.time` 0, so the sim stays pure and `?seed=` replays the same); the digits stay and there is no fast day, so the sun and moon seldom swap in a session, as in Classic. `Game.clock` (the wall-clock stamp) is untouched.
  The owner, 2026-11-29: « the hearthstone and other time like spells are using proper time, yet the timer near the minimap is not, which is weird, all should use real "ticks" from the simulation ». The two choices (real minutes, 09:00 at the start) are the Game Designer's, on autopilot (#56).
- The hero's walk between the Town's shops is at the road's pace (7 yd/s), at most 8 s for the whole way (`WALK_CAP_MS`), the pace fixed when the goal is set; the shop's window shows at once, the walk plays behind it.
  Issue #58, the owner, 2026-11-29: « make sense to also have the animation of the player running in between shops be realistic so slower ».
- The spellbook follows Classic's: a 2 × 6 grid of **learned** spells at their highest rank, « Général » first then a tab per talent tree that holds a learned spell (an empty tree tab is hidden), the tabs in the frame's stone band; postures are cells of their tab (a click casts them), and the locked totem and poison rows move to the class trainer's « Plus tard » list.
  Why: the owner keeps the client's layout where the client has one; the unlearned lines are the trainer's to show. 2026-11-30 (Game Designer, autopilot, #60). The tree filing waits for an import (`ClassSpellLine.tree`): until then « Général » holds every spell.
- The HUD is a full MMO one (frames, minimap, quest tracker, tabbed chat, action bar, micro-menu) with the windows Character, Bag, Quests, Guild, Group finder, Loot, laid out as in WoW.
  21 Oct 2026 (v4).
- The creation screen keeps the reference game's layout: races left and right by faction, the hero in the middle, classes below, a name and an enter button.
  21 Oct 2026 (v6).
- The Character sheet carries WoW's block of characteristics, and the hero's frame shows life and mana in points.
  Why: the owner asked for damage, items and money "comme WoW, pour que le joueur sache ce qui est beaucoup et ce qui est peu" (see `xp-and-pace.md`).
  23 Oct 2026 (v14).
- The hero's portrait faces the target frame (mirrored); the party's faces and the class medallions sit by their frames; class colours are WoW's (Guerrier #c69b6d, Paladin #f48cba, Chasseur #aad372, Voleur #fff468, Prêtre #ffffff, Mage #3fc7eb, Démoniste #8788ee, Druide #ff7c0a).
  22 Oct 2026.
- The target frame follows the monster's rank as in the client: plain for a normal monster, gold dragon for elites and bosses, silver dragon for rares.
  22 Oct 2026 (v11).
- A unit frame's name sits on a filled bar only on the target frame (hostile red, `#9c1c14`) and on the hero's own frame (dark and translucent, `NAME_BAR.self`, `rgba(0,0,0,.55)`, one departure from the client; its frame texture and ring stay), both from `nameBar` in `ui/kit.ts`. The party members' and the pets' names are plain class-coloured text over the frame with their black shadow, as the client draws them, with no band.
  This replaces the friendly blue (`#141c9c`) the party and the pets wore since 25 Nov 2026 (issue #235). A name that fails to read on a pale floor is answered with a stronger shadow, never with a plate.
  15 Dec 2026 (issue #412, the owner: « Remove the blue background from group's name and pet names. »); the hero's plate: 29 Nov 2026 (issue #53, the owner: « just have a darker opacity background for the player »).
- Money is shown only in the bag, in coins as in WoW's money frame; other amounts in the UI are coins too, the chat keeps « po / pa / pc ».
  22 Oct 2026.
  « l'argent ne s'affiche que dans le sac ».
- The quest log takes WoW's layout, with the client's frame and controls; « Partager » is greyed, without any gameplay change.
- « Abandonner » is a real command (`skipQuest`), and « Reprendre » its twin (`takeQuestBack`): the rejection of « A real "Abandon quest" command » (22 Oct 2026, « a new gameplay command; deferred ») is lifted, since the log holds up to 20 quests and the player must be able to refuse or drop one. The giver's « Refuser » sends the same command. The owner, 2026-12-06 (issue #24); `docs/sim/quests.md`, « The quest log ».
  22 Oct 2026.
  Upcoming quests of the outing stay listed as « (À venir) » (later hidden beyond the fog horizon, 25 Oct).
- The action bar is 12 slots on the client's main bar: Recherche de groupe takes the green eye, the loot (K at the time) the achievements shield, the XP bar sits over the bar and shows its text on hover only.
  22 Oct 2026 (v12).
  The endcap creature follows the faction (gryphon Alliance, wyvern Horde), revised on 25 Oct.
- The UI is rebuilt piece by piece from the client's own pictures (pixelized): common borders, the client's backpack for the bag, dialogs, tooltips, checkboxes; items green or better keep a coloured outline the client's bag lacks.
  22 Oct 2026.
  The owner validated the plan and its first batch.
- The Character window uses the client's sheet with its slots; Guild is the Social frame's page with a selection-then-action model (select a member, then « Emmener » / « Laisser » / « Exclure ») as in WoW; the chat has no frame, only a translucent background and its tabs.
  22 Oct 2026.
- In-game, characters wear their class outfit and the real weapon, names float above heads as in WoW, and in dungeons the map is for walking and a side view for fighting.
  22-23 Oct 2026.
  Hits are staged from the fight clock: health bars move only when a hit or heal lands, by the displayed amount, so numbers and bars agree.
  « les barres de vie rétrécissent au lieu de prendre de vrais coups, ça jure avec les chiffres ».
- Windows sit on the client's frames where the client has one (merchant frame for the town, loot frame, quest frames); where it has none (the chat), the game does not add a border.
  22-24 Oct 2026.
- The outing bar sits above the right half of the XP bar (wider: about 12 px per step at 30 steps) with the world-map arrow, pointing down, above the route instead of the hero's face; it hides while the town window is open.
  25 Oct 2026.
  « la barre de sortie serait mieux près de la barre d'XP, en haut à droite ».
- The main bar's end caps: the client's gryphon on both sides for both camps, as in 1.12 (the export has no wyvern: wyverns came with Cataclysm).
  25 Oct 2026.
- The Aventure window (A) holds all of the hero's permanent rules in one place (route, meals, night in town, encounters, group search, loot, recruitment policy « Je décide / Les bons coéquipiers / Tout le monde »), copies in context kept (town, finder, loot, map, popup: the same commands).
  Bread stays a counter in the first bag slots, the hearthstone only brings you home.
  25 Oct 2026 (v34).
  « the bread would stick to a normal item, the hearthstone just to go back to town ».
- The outing bar is configurable on the spot: the gear icon at the top right opens Aventure (and only it), + and - lengthen or shorten the outing in progress by 5 (never below the current step, never above 30), each step has a tooltip, and only the 3 steps ahead are known, under a drawn fog; the tracker and the quest log stop at the same horizon.
  25 Oct 2026 (v36).
  « only see a few steps ahead ».
  (The bar as a handle for Aventure, from v34, was replaced the same day; on 27 Oct the + and - also keep the length for the next outings.)
- Every modal with a timer holds the whole game while the mouse hovers it (the quest giver, town, loot, group invitation, loot rolls, finder proposal), through a shared module (`ui/hold.ts`); the interface stops giving time to the simulation, so the replay holds; once you have chosen on a roll or proposal it no longer holds.
  27 Oct 2026 (v41).
  « the behaviour of the quest given window, where the "timer" stops when you hover over it, I think it should be applied on every modal ».
  (Reverses the 24 Oct choice "no pause on hover" for the town.)
- The + and - of the outing bar change the current outing and the following ones: the obtained length becomes the « Rentrer après N étapes » setting, saved at once.
  27 Oct 2026.
  (Reverses the 25 Oct rejection. **Superseded on 16 Dec 2026 by issue #481**: the outing has no length, a goal replaces it and the bar has no + and -; this setting and `Player.outingSteps` are gone.)
  Superseded on 16 Dec 2026 (issue #480, built by #481): the outing's length goes. An outing has a goal and ends for a reason, and the goal's dropdown takes the + and -'s place on the bar (`zones-and-quests.md`).
- The loot window (K) is removed; its button stays greyed in the micro-menu as « Hauts faits (bientôt) », waiting for a real achievements window (reputations, levels, zones, elites); the loot history lives in a « Butin » tab of the Aventure window, last 50 items under a title per outing or run, saved; in a dungeon A opens on that tab.
  28 Oct 2026 (v45).
- An achievements window (Y, on the micro-menu's shield) built on retail's achievement frame and icons, since Classic has none: 138 achievements (1,450 points), 522 sub-zones, 25 statistics, a toast and a sparkle on completion; titles and descriptions in English like quests, the window in French; a « Guilde » tab shown but greyed.
  28 Oct 2026 (v46).
  The owner's choices: exploration by the real sub-zones of each zone map, discovered by walking outings; rare achievements modelled on retail, one per zone plus a pair per continent (Medium Rare and Bloody Rare for Eastern Kingdoms and Kalimdor); a Statistics tab.
  No XP for a discovery, so the climb is not touched; dates come from a `clock` command sent by the UI, the sim never reads the clock; saves from before receive silently what they already fill.
- Escape works as in WoW: it first closes what is open, and with nothing open opens the Game Menu (« Déconnexion », « Retour au jeu »); logging out returns to the character select without replaying the login.
  3 Nov 2026.
  « Escape should be bound to go back to "logout" and change character or create a new one ».
- At each load the login types the account name then the password (in `*`) into the client's login frame, then « Connexion » and the progress bar while the world loads; a click or key skips it; login and select are made of the client's glue textures, with the client's 3D glue scenes baked as backdrops (Dark Portal for login, the hero's race scene for the select: gnome to dwarf, troll to orc, as in 1.12), animated by pixelfx loops.
  3 Nov 2026.
- The dwarf glue scene's hero foot point moves right to x 280 (from 252) so the hero no longer hides the Ironforge gate's door; the camera is not re-baked and the other scenes keep their point. Superseded 2026-12-07: x 280 left the hero off the screen's middle with the gate beside him, so the point is back at 252 and the dwarf's camera is re-baked, panned so the gate stands in the middle behind the hero (the owner: it was not centred).
  30 Nov 2026 (issue #20).
- The hero stays drawn at ×3 on the select and the creation screen, the same as in the game; a finer hero baked for the select is dropped: ×4 widens the mismatch with the backdrop's pixels (4:1 instead of 3:1) and pushes the head into the door.
  30 Nov 2026 (issue #20).
- Party members show buffs and debuffs under their health and resource bars (a row of 16 px icons, under the pet's bar if any), and the tags move into a tooltip on hover of the portrait, level badge or name.
  3 Nov 2026 (v79).
  « as in WoW ».
- In a raid the whole forty is drawn in the side view (the other 35 in three darker ranks behind the group, no plates) and the damage meter lists every place by name; the group frames stay the five's; later (v83) the raid UI is WoW's: forty 56x19 cells without image (the export lacks the textures).
  3 Nov 2026 (v72).
  « In Raid, would be nice to see all participants ».
- Every item name shown in text (chat and the like) is clickable and opens its card (the full tooltip and the bag box's buttons); the lines of the loot window and the innkeeper's goods have no link because their click picks up or buys, and the loot ritual matters.
  4 Nov 2026 (v86).
  « make the item name clickable, and display the same modale when you click on an item in your bag ».
  (On 13 Nov 2026, issue #102: the bag box goes and the chat's card loses the bag actions, see below.)
- The guild window is the client's frame widened and lengthened as the merchant's (591 x 468, `GUILD_WIDEN` 240, `GUILD_LENGTHEN` 30), the button wells covered by the client's own stone slab so red buttons sit freely; two panes on each tab: the sortable list (click the header) on the left, the chosen person's profile on the right (bars, tags with their rule, « Avec toi », training); nobody selected: the guild's card (renown and how it rises and falls, in figures); buttons Emmener · Entraîner · Inspecter · Exclure · Fermer; recruiting shows where and when the contact was met and the verdict with the renown gap (later hidden to a phrase); the Raid tab shows the whole roster's DKP ranking; the game remembers `since`, `runs`, `raids`, `bosses`, `trained` of a member and `met`, `times` of a contact.
  7 Nov 2026 (v105).
  « the Guild UI is not really good in UI/UX sense, it would be nice to rework it properly », « make it bigger so you could see more in depth information about your guildies and potential ones ».
- The workshop (`/workshop.html`) is English only, in tabs (Characters, Assets, Zones, Scenes; plus Bake in dev), each view in the URL hash; the races x classes grid has no impossible pair and equal cells, one line per race under its faction; heroes are shown by their baked sheets only (the three hand-drawn sheets are deleted); a spell reference line names the pixelfx files and their instants (`classic/cast-hand @400, fire/fireball @1904`) so the owner can ask for tweaks; a generic search of about 14,900 entries; a zone preview is the scenery scrolling under a walker, without simulation.
  6 Nov 2026.
  « do a little cleanup in the workshop page as it's currently clutered. Make it english only ».
- The screen is 1152x648 with a 384x216 scene always shown x3 (characters keep their size, the scene gains 20 % width), and the ratio follows the window within a bound (16:9 to 21:9, 1152 to 1512 wide, scene 384 to 504), displayed 960 to 1920 px wide: below, the page scrolls; above, the game stays centred, an ultrawide screen gets 1920x1080 with side bars rather than a smaller 21:9 image.
  10 Nov 2026 (v119).
  « I want it to fit the screen, with a limited min & max size ».
- The micro-menu is a more recent WoW's: « Recherche de groupe », « Hauts faits » as micro-menu buttons; a Talents button (greyed until the talent window, 2026-11-13: now a window on N); no minimap button for Herbalism and Skinning (no crafting page); the help text becomes an « Aide » window.
  10 Nov 2026.
  « We could use a more recent version of WoW ui, Recherche de groupe, Haut faits should be as micro menu, but fabrication could be a round minimap button (with 1 per profession with proper icon) ».
  (On 13 Nov 2026, issue #57: the Talents button comes with the talent window, no greyed button before.)
  (On 4 Dec 2026, issue #227: the Talents button, N and `toggleWin` are locked below the first talent level, `talentStart`: greyed, a tooltip saying the level, a red chat line when pressed, unlocked at the level-up. The owner: « lock the talent tree until level 10 when you get your first point, and add proper help popup if not already done ». The « Les talents » modal is never downgraded or dropped, being the lock's one sign.)
- The gryphons sit against the bars as the client has them, their head on the XP bar's end, wrapping the bar (27 px of overlap); the bag strip's dark panel continues under the four bags.
  10 Nov 2026.
  « they should be stuck to the side, wrapping the xp bar ».
- The bag window no longer has its own row of four bags: the bottom bar's bag strip is the only place (a click opens the window).
  10 Nov 2026.
  « Since we now show the proper bags on the bottom bar, could you remove these from under the open bag window as they are the same ».
- The bag has real cells as in WoW: an item keeps the cell where it was dropped, what leaves leaves a hole that the next picked-up item fills; drag and drop (a move of 5 px picks up, Escape or a release outside returns it; a press without movement stays the click that opens the card); a `moveBagItem` command, journaled; no automatic sort (Classic has none); the hearthstone and provisions cells do not move.
  11 Nov 2026.
  « add the click and drag to items to move them around in the bags ».
- Equipment drags between the bag and the character sheet: a bag item dropped on a sheet slot equips there (« Cet objet ne va pas dans cet emplacement. » otherwise); a worn piece dropped on a bag cell is removed (`unequip`), on a fitting item swaps, on the bag strip takes the first free cell, a full bag refuses and throws nothing away; a worn piece dropped on another slot swaps (`moveWorn`).
  11 Nov 2026.
  « I can't drag equipment in and out of my profile ».
  A hero can now be unarmed or naked; the starting outfit is given only to a hero who wears nothing and whose bag is empty.
  Changing gear is allowed at any time, even in combat.
  (Reversed on 13 Nov 2026 by issue #67: armor changes wait for the fight's end, weapon swaps stay allowed; `economy.md`.)
- The character sheet is the client's with its eight slots on each side; the shirt and the tabard, which the game does not have, stay empty greyed wells rather than moving the others; the drawn character at x5 stands in for the 3D model.
  22 Oct 2026.
  (The shirt and the tabard become real slots on 13 Nov 2026, issue #72, `loot-and-gear.md`.)
- The group finder uses the client's TBC « looking for members » frame (Wrath's is not in the export) with Dungeons and Raids as tabs under it; the proposal keeps the golden border, the golden dragon and the call's icons (ready, not ready, waiting) without a red cross, since a refusal sends everyone back to the queue; the debrief is on the battleground score board and its x returns to the zone.
  22 Oct 2026.
- The world map is the client's 12-piece frame at the maps' density (x2 on screen, not x3) so the map fills its parchment exactly, with the zone list in a panel beside; the quest tracker takes the tooltip border (Classic's has no frame but bare text would not read on the scene); the chat scrolls with the client's scroll-bar arrows (the chat's own come out as blobs once pixelized).
  22 Oct 2026.
- Each class shows its resource with the client's colours (blue mana, red rage, yellow energy), « 35 / 100 » on the hero's frame and a bar for each teammate; before v56 rage and energy were drawn by the view from the hits, with Classic's real figures (rage 7.5 x damage dealt / c, 2.5 x taken / c; energy +20 every 2 s), and the DPS's mana stayed full because spells cost nothing.
  25 Oct 2026.
  « proper resource display depending on classes, mana, rage, and energy ».
- The fog on the outing bar is drawn: a half-resolution pixelized canvas redrawn every frame (`render/road-fog.ts`), a translucent veil from the horizon's edge to the end of the road with a softened edge, three drifting mists, the edge gliding as the horizon advances, still under `prefers-reduced-motion`; the unlit points stay readable through it, the red equipment line and the arrow above.
  The legend sits above the road as a header row with [-] [+] and the gear on its right; the gear glows gold on hover and is the only handle (the bar's body no longer reacts to a click); steps have the game's tooltips, no `title`.
  25 Oct 2026 (v36).
  « only open the menu with the gear, not the whole element, with a hover effect; and an effect to really render the fog on the hidden steps ».
  Rules found in the plan's review: the route is lengthened in place (other code recognises the array by identity), added steps are drawn as a continuation of the route and the rare is judged on the absolute step, a giver whose objective would be cut becomes a fight again.
- The timed modals hold the game under guards: the mouse must move over the window (a window opening under a still mouse holds nothing), and 30 s without movement release it; the town hold also stops the whole game, not only the window's timer (stopping one timer would need a journaled command; here the interface gives the sim no time and replay holds).
  27 Oct 2026 (v41).
- The loot history tab: A opens on the last tab used in the zone, while the outing bar's gear and the bag boxes' link always open « Règles »; only gear enters the history (cloth and trinkets picked up do not); a run that cannot resume after a reload is filed with the previous outing.
  28 Oct 2026 (v45).
  The greyed micro-menu button is named « Hauts faits », the game's French name; K opens nothing until the spellbook takes it (1 Nov).
- The achievements window's contents have their own page: see `achievements.md`.
  28 Oct 2026 (v46).
- The bag's drag and drop uses real cells, not a reordering of the packed list, because an item dropped on an empty cell of a packed list would not have stayed there; the equipped piece takes the cell of the piece it replaces, a pile of the same item with room is completed and the remainder stays, and the touch screen works too.
  11 Nov 2026.
  Complements the bag entry above; the balance is unchanged (the cells draw nothing and change no rule).
- The UI is drawn at native resolution from the client's textures, while the hero, the monsters and the fights stay pixelized: the 10 Nov trial (`?ui=native`) becomes the game.
  12 Nov 2026 (issue #83, to build).
  « I think I like most the Native version, with the player, mobs, fight being pixelized ».
  22 Nov 2026 (issue #83, plan): the owner's answers: the atlas is one PNG committed in `src/assets/` (option a); the zone maps, everything drawn in the scenes (the « ! » and « ? », the cast's spell icon, the achievement stars, the dungeon map's icons, the cursor's fallback) and the portraits cut from sprites stay pixelized; `client.json` keeps only the size, the areas and the slots of the rest; there is no setting (option 3, both, rejected). The owner's feedback on the build (same day): the world map is native too (the window draws its twin), and so are the minimap and the zone maps, at the same displayed size (« native as in not pixelized, but the real displayed size should stay the same »): one native PNG a zone in `src/assets/zone-maps/`, loaded on demand; the travel scene still draws the pixel one, and the hero's and party members' portraits face right, toward the target frame (no mirroring).
  22 Nov 2026 (issue #83, build): « Neither A nor B: the heroes' portraits work like the monsters' »: every character's portrait (the player frame, the party frames, the guild, roster and recruit faces) is cut from that character's own baked hero sheet and drawn pixelized, as `foePortrait` and `npcPortrait` do; the client's race faces are no longer a character's portrait, and stay a native UI icon only where they pick a race (the creation screen's race buttons).
- Weather effects cover the whole screen, and every effect's animation follows the game's speed (×1, ×2…).
  12 Nov 2026 (issue #84, built).
  « have the animation speed be linked to the ticks of the x1 / x2 rythm of the game ».
- « Déconnexion » goes back to the character select without reloading the page.
  12 Nov 2026 (issue #85, built).
  « Remove "Deconnexion reloads the page." it's a realy bad UX behaviour ».
- The talent window uses the client's interaction, hover, click, a bottom button to validate: the information on the hover of a node, a left click adds a point, a right click takes a pending one back, « Apprendre » validates the chosen points in one command and « Annuler » drops them, the points waiting living in the window alone (`UiState.talentPending`).
  Why: the owner, on the talents plan, 2026-11-13: « the same UI/UX from WoW Classic ».
  The one flagged departure: the client's 1.12 frame scrolls its seven tiers; ours is lengthened by 56 texels (351×494) so the whole tree shows without a scroll bar (the alternative, the exact 351×438 frame with its scroll bar, was set aside). The count on the rank plate is « n/m » (the client shows the rank alone), the plate shown larger to hold it.
  The tree's tabs hang under the frame and read « <tree> <points> » in English (the data's names).
  13 Nov 2026
- The bag window has no text under the bags and no box with nothing picked; the free slots are on the backpack's button « (4) », as the client writes them.
  13 Nov 2026 (issue #107, built). The how-to belongs to the « Aide » window (#110).
- The « Aide » window is on the client's quest log frame: its 13 sections are the list (Débuter, Les sorties, La ville, Le combat, Les quêtes, Butin et sacs, Groupes et donjons, La guilde, Métiers, Le niveau 60, Ton absence, Où trouver quoi, Conseils), the picked one's page on the parchment with its sub-titles and at least one example, « Précédente », « Suivante » and « Fermer » in the wells.
  Every number it quotes is read from `CONFIG` or the world, never typed in the text (a unit test refuses a digit in its strings).
  The client's own HelpFrame (a retail-era support box, dark) and the guild frame's list and pane were set aside.
  Superseded on 20 Dec 2026: the frame stays, the sections of text go, and the window lists the lessons to replay (below).
  15 Nov 2026 (issue #110, built).
- A right click on a bag item equips, uses or learns it (it sells while the innkeeper's window is open); a right click on the potion drinks it.
  13 Nov 2026 (issues #101 and #104, built). The left-click box stays until the owner decides (#102).
- The bag's potion and hearthstone cells show the action bar's cooldown sweep and the time left, read each frame without rebuilding the window.
  13 Nov 2026 (issue #109, built).
- The guild window: a « Masquer hors ligne » filter as in Classic, its checkbox remembered; one free-text note per member, shown in their profile pane and saved with the guild (Classic's public and officer notes collapse into one: there is one player); a stranger's profile pane (class, mastery, tags, gear score) opened from their party frame beside Inspect; a stranger's mastery in their frame's tooltip and that pane (no tooltip-only fact); the guild window no longer covers the party frames (a bug).
  13 Nov 2026 (issue #75, to build).
- The raid screen: a tooltip on each raid frame (name, class, role, life), as Classic's raid frames; the end-of-raid table keeps all 40 lines, sorted and scrolling, with the hero's own row always visible (pinned at the bottom when out of view).
  13 Nov 2026 (issue #80, built 14 Nov 2026: the hero's own seat has the tooltip too; the table numbers its rows, sorts by damage then healing then name, and pins the hero's row at the bottom, or under the header, when it is out of view).
- A right click on a party frame or a raid seat opens the client's unit popup menu (the UIDropDownMenu in its « MENU » mode: the tooltip's border and background, the quest title's highlight under the pointer): the name in the class colour, « Inspecter », « Exclure du groupe » (« Retirer du raid » in a raid), « Annuler »; a line that can't apply now is greyed with its reason under it; a guild row's menu has « Inspecter » and « Annuler » only (the guild's exclusion stays in the guild window); the hero's own frame and the pets have none.
  14 Nov 2026 (issue #145, built; the kick's rules are in `dungeons-and-finder.md`).
- The inspect window has the client's tabs under it, « Personnage » and « Talents »: the Talents tab shows the person's build (their three trees on the talent window's frame, the client's top tabs over the tree, the tree with the most points first), read-only, a talent's tooltip on hover and no click; the tree's drawing is shared with the hero's talent window.
  14 Nov 2026 (issue #146, built).
- The character sheet's stats (the inspect window's and the hero's own) fit the frame's stats area in two columns of six rows, label left and value right; a text too long for its cell ends in « … » and only then shows whole in the game's tooltip; the rows are no hover items.
  The inspect window shows no fact only in a tooltip: its role and build move to a line under the person's name (« Tank · Protection 5 / 0 / 11 »), the old row tooltips (a stat's split, the damage's speed, the recommended score, the item level's explanation) are dropped.
  The hero's own window keeps its rows' explanations, moved from the browser's `title` to the game's tooltip (« moved to the game's tooltip », the owner, 14 Nov 2026); its role and talents become one line at the foot of the model area.
  14 Nov 2026 (issue #147, built).
- A bag item has no left-click box, as in the client: left click picks it up (drag), right click acts (#101), the tooltip says everything; destroying is dropping the item outside the bags, then the client's « Détruire [item] ? » popup; the wishlist star lives on the item card opened from a chat link and in the Dungeon Set tracker; that card keeps the tooltip's lines and the star and loses the bag actions, which don't apply to an item not held.
  13 Nov 2026 (issue #102, built).
  Destroying works at any time, as in the client, no longer only while a quest's offer waits on room in the bag; « outside the bags » is the world (the scene): released on another window, the item goes back.
  14 Nov 2026 (issue #102, « At any time »).
  The box's « Remplacer [enchantement] » (Argent Dawn's mantle over the shoulders' enchantment) becomes the client's question before the right click acts: « Remplacer « X » par « Y » ? », « Oui » / « Non ».
  14 Nov 2026 (issue #102, built with it: without it the right click could not replace an enchantment).
- The outing bar shows a quest's progress for the whole quest, not for each line: one stretch at `Σ got / Σ need` of the counted lines, so the arrow only goes forward, and the pin's tooltip lists each line.
  Why: a per-line move would send the arrow back at each new line.
  29 Nov 2026 (Game Designer, autopilot, #55).
- The outing bar draws a quest as a stretch of road, the arrow walking it by the count, with no ring on the pin and no wandering arrow.
  Why: the bar and the scene then tell the same story, with the one count the sim already holds.
  29 Nov 2026 (Game Designer, autopilot, #55).
- The CSS slices sit in folders: `src/styles/main/common/` for a slice shared by several windows and one folder for each window or HUD piece, basenames unchanged, never merged and never reordered (`main.css`'s list is the cascade and keeps its order line for line; a folder does not mean contiguous rules). A new window gets `main/<window>/<window>.css`.
  The owner, 2026-11-27: « common for reused component, and then specific if used once » and « Don't merge into a single file ». Issue #21. Proof: the built CSS is byte-identical before and after.
- Three tutorial tips block the game: the first fight, the first death and the first level with a talent point open a modal that holds the sim until « Compris »; the time held is dropped, never caught up, as the reading hold does.
  This departs from the client, whose tutorials never block, and reverses the spec's « a tip never pauses ». It rests on the owner's word (spike 161-3): an idle hero would otherwise fight through the lesson.
  A modal opens only with the tab visible and the player present, and closes as « Compris » when the tab hides or no input comes for 3 minutes, so a forgotten tab never freezes the hero.
  Why: the lesson is read before the hero moves on; the guards keep an idle game idle. 2 Dec 2026 (issue #161).
  Superseded on 20 Dec 2026: every lesson is an animated tour that holds the game, with the same guards (below).
- Window hints and chat lines never pause: the first time one of 8 windows opens, a bubble outside its frame points at one control; the other first times are one gold chat line.
  Why: only three moments are worth a stop; the rest must not interrupt the idle pace. 2 Dec 2026 (issue #161).
  Superseded on 20 Dec 2026: the bubbles and the chat lines are gone, a window's first opening plays its lesson (below).
- Tips are seen per player (on the roster, `tipsSeen`), not per hero, and the first hero follows the same rule as the next ones. A departure from the client, which tutors each character. They are read again, switched off and reset in Aide › « Conseils » only.
  Why: the player learns the interface once; a second hero is not taught the bars again. 2 Dec 2026 (issue #161).
- A tip is no sim event: the UI derives the moments from the events it already drains, and the journal and replays are untouched.
  Why: the tips teach the interface and must never move a seed. 2 Dec 2026 (issue #161).
- No « show less at the start » interface: tips only, the micro-menu stays whole (the 10 Nov 2026 decision stands).
  Why: it would go against that decision and needs the owner's word. 2 Dec 2026 (issue #161).
  Reversed on 20 Dec 2026, on the owner's word: the screen grows with the hero (below).
- The game is taught by lessons: an animated tour on the real controls (the screen dimmed, the control lit, a hand showing the gesture, a text bubble), seen once per player, the game held while it plays, always skippable. The three kinds of tips of issue #161 are gone, and there is a lesson for everything a player does, the guild's management, its calendar and its recruitment included.
  The owner, 2026-12-20: « I want a text with highlights and darked background with a fake cursor animation … premium, refined … but you're allowed to skip it »; after the prototype's playtest: « there should be no questions on how to do things from the sonnet testers. Even guild management, event planning, recruitment ».
  A lesson is a demonstration, never a command: it sends nothing to the sim, and what it opens it closes. `docs/ui/tips.md`. 20 Dec 2026 (issue #553).
- The screen grows with the hero: a micro-menu button, a Town tab or a part of the tracker the hero has no use for yet is hidden, not greyed, and appears at its level, one at a time and named.
  The owner, 2026-12-20: « you should introduce things step by step, even if we need to hide menues to "lighten" the load for the user. For instance in the first few levels, remove some tabs from the town »; asked hidden or greyed, he chose hidden, then revealed, with the schedule: Fournitures and Métiers at level 5; Talents, the finder, the guild, Registre, Intendant and Mannequin at 10; Émissaire at 20; Écuries at 40.
  The UI's alone: the sim opens and plays everything as before. This reverses « no show less at the start » above and issue #161's « a tip explains and never hides or locks a mechanic ». 20 Dec 2026 (issue #553).
- The loot purse is the pointer, not a button: over what sparkles (a body, a chest or a node on the road, a dungeon's fallen monsters) the pointer becomes the client's loot purse, and a right click there opens the loot window again; the purse button by the micro menu is gone.
  In a dungeon the fight's side view stays while the hero's share waits in the loot window, so its fallen are there to sparkle (the owner, 2026-12-21: « add the sparkles and right click in dungeons mobs too »).
  The owner, 2026-12-21: « remove the "bourse" button, and instead allow the user to change the cursor when hovering a dead and not yet loot mob (when the sparkles appear) to the "bourse" icon, and having right click on it be the shortcut to open the loot window ». `docs/ui/windows.md`. 21 Dec 2026 (issue #553).
- Aide replays the lessons: on the same frame, the lessons by theme, « Rejouer » playing the picked one on the real controls and « Tout revoir » forgetting what was seen.
  The owner, 2026-12-20: « opening the "Aide" menu should rather "replay" the onboarding than the current wall of text ». 20 Dec 2026 (issue #553).
- Dropdowns are the client's UIDropDownMenu, never the browser's `<select>` (the owner, 2026-12-15, #418: « Dropdown UI component need to be stylized as proper WoW UI, not regular web components »); the workshop keeps its own.
  An open list stays open while its box's id, options and value hold, and closes without a pick otherwise (the Game Designer, autopilot, #418, replacing « a re-render closes it »); a list over 10 rows scrolls in a 10-row window.
  Why: windows re-render all the time, and a list that closed under the mouse would be a bug.
- The Warsong Gulch and Arathi Basin map window is 580×420 with its marks 1.5×, and while it is open the minimap, outing bar, tracker, meter, queue pill and chat are hidden, as the world map does; Alterac Valley's strip and window stay as they are.
  Why: spike 2 measured that 600×434 (the world map's size) fits in no layout and 592×429 leaves 1-2 px above the action bar; 580×420 keeps about 9 px. The chat stays hidden until the map is closed (one CSS line to undo). 15 Dec 2026 (issue #424, Game Designer, autopilot).
- The map and the minimap draw the route line of a zone change's walk (the way home before the flight, the route's walk legs to a master, a dock or a Town), ending on the destination's icon; the taxi icon (gray until the master is learned, white after) marks a walk to a master.
  A departure from Classic, which draws no route line. Asked by the owner on 2026-12-15 (#415); the walk's words are « En route vers le maître de vol ».
- A person's whole profile is Inspect's third tab, « Profil », on the client's finder frame (`lfgFrame`, the one frame of Inspect's width with a scroll list); it is read-only and redraws live.
  The guild and recruit panes keep their actions and the facts those buttons depend on, with « Profil complet » for the rest; the stranger's frameless `#wProfile` is removed, and the lesson « Le profil d’un joueur » teaches the tab.
  The owner, 2026-12-22: « rework the window or just add it as another tab on his inspect window ? We'll need to add new onboarding of this feature once reworked ». The frame and the split of facts are the Game Designer's (autopilot, #577). 23 Dec 2026 (issue #577).

## Rejected

- A projectile flying across the creation scene for a class pick, a scripted fight there, or a racial's effect on a race pick (#277, 2026-12-06).
  Why: the owner asked for a pose with an effect on the hero at 3×; no effect is new or retouched.

- Merging a window's CSS slices into one file.
  Why: the slices are cut in the cascade's order and a window's rules sit far apart in it; a merge moves rules across the cascade and needs a computed-style proof, while folders keep the built CSS byte-identical. The owner, 2026-11-27: « Don't merge into a single file ». Issue #21.
- Replacing the frames of the Wrath-era client the game has no use for (death knight, vehicles, glyphs; the calendar has its use since issue #7, see `raids-and-endgame.md`).
  Why: out of the inventory of 22 Oct 2026 (the plan the owner validated listed what the exported interface could replace, and what could wait: spellbook, talents, merchant, auction house, guild bank, flight paths, raid frames, pet bar, help).
- A drawer unfolding in place from the outing bar.
  Why: the bar is hidden in a dungeon, in flight and in front of the town window; rules must be settable everywhere. 25 Oct 2026.
- The provisions as real bag items.
  Why: they stay counters; boxes read like an item's. 25 Oct 2026.
- The quest log listing the outing's quests beyond the horizon.
  Why: it would reveal the road. 25 Oct 2026.
- The loot history as a button on the outing bar or a line in the dungeon tracker.
  Why: the owner chose the tab of Aventure. 28 Oct 2026.
- A 1280x720 screen with a 320x180 scene at x4 (scene pixels no longer fall on the interface's) or 960x540 (a simple crop, less room than before).
  Rejected 10 Nov 2026: the owner takes 1152x648 with a 384x216 scene at x3.
- A fixed 16:9 scaled as one block in the window.
  Why: the owner wants a ratio that follows the window between a min and a max. 10 Nov 2026.
- Classic's exact micro-menu with its useless buttons greyed.
  Replaced the same day by a more recent WoW's. 10 Nov 2026.
- The keyring and the latency bar on the bottom bar.
  Why: nothing behind them in the game. 10 Nov 2026.
- A micro-menu button for Aventure.
  Why: the panel is full (Classic's bar had eight, the main menu's would be faithful but means re-cutting the bar); later if the owner wants it. 25 Oct 2026.
- The outing bar itself as the handle of Aventure (the v34 choice).
  Replaced the same day: only the gear opens it and the bar's body does not react. 25 Oct 2026.
- Shifting the other slots to hide the missing shirt and tabard, a red cross on the finder's proposal, and a border drawn around the chat.
  Why: the owner keeps the client's layout where the client has one; a refusal sends everyone back to the queue; the chat has no frame in the client. 22 Oct 2026.
- Swapping two items inside the packed bag list as bag drag and drop.
  Why: a drop on an empty cell would not stay; real cells instead. 11 Nov 2026.
- Keeping the left-click box on a bag item.
  Why: the client has none; left click drags, right click acts, the tooltip says the rest. 13 Nov 2026 (issue #102).
