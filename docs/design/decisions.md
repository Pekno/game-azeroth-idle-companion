# Design decisions

Part of the design docs (docs/design.md).

The decisions of the project, distilled from the discussion journal, one page per topic so that a session about to touch a system reads one page instead of a chronology.
A new decision goes under its topic's `## Decided` (the rule in one sentence, why, the date and the version, and the owner's words in « » when one sentence of his settled it), a rejected or removed idea under `## Rejected` with its reason, never append to a global list.
An open question is only a GitHub issue (label `decision`, `gh issue list --label decision`), never listed on these pages: once the owner answers, its rule comes here under `## Decided` (or `## Rejected`).
The version's pull request description records the decision too, and when a decision reverses an earlier one, state the current rule on the page and note what it reverses.

## Topics

- [cardinal-rules](decisions/cardinal-rules.md): The rules above all others: align with WoW Classic, one world and one look, the same rules for everyone, a pure seeded simulation, the name.
- [combat](decisions/combat.md): The real combat engine, spells and the rotation bar, stances and forms, pets, totems, taunts, battle resurrection, how monsters and bosses cast.
- [zones-and-quests](decisions/zones-and-quests.md): The outing and its bar, the road, quests and their objectives, travel, the hearthstone, PvP encounters.
- [xp-and-pace](decisions/xp-and-pace.md): Classic's XP and money with no multiplier, group XP, the climb measured against Classic rather than a target.
- [loot-and-gear](decisions/loot-and-gear.md): The loot window, group loot, drop tables, quest rewards, proficiencies, item value by class and role, sets, the wishlist, starting gear.
- [economy](decisions/economy.md): Provisions, selling at the inn, repairs and durability, bags, potions, the town window, the dummy.
- [dungeons-and-finder](decisions/dungeons-and-finder.md): The dungeon finder, teammates and their traits, rolls and patience, packs and pulls, who comes with the hero.
- [raids-and-endgame](decisions/raids-and-endgame.md): The dungeon set, the weekly raid, DKP, doors and walls, rares and their collections, mounts, rest after a wipe.
- [guild-and-people](decisions/guild-and-people.md): The roster of heroes, the guild, strangers as real players, mastery, tags, trial members, renown, specialization, partners.
- [professions-and-reputation](decisions/professions-and-reputation.md): Gathering, crafting, and what the reputations and the capitals mean.
- [save-offline-roster](decisions/save-offline-roster.md): The save, the outing in the save, the offline catch-up and dungeons in absence, the hidden tab.
- [ui-and-windows](decisions/ui-and-windows.md): The screen and its ratio, the bars, Aventure, the guild window, achievements, bags and drag and drop, Escape, the login, the workshop.
- [achievements](decisions/achievements.md): The achievements window, its sources and tabs, exploration by sub-zones, the rare achievements, no XP for a discovery.
- [pictures-and-effects](decisions/pictures-and-effects.md): The client's pictures, baked 3D sheets, the town and the vegetation, spell effects, the fight on screen, what was tried and removed.
- [content-and-import](decisions/content-and-import.md): The CMaNGOS import, the world, races and factions, icons and fonts, names, distribution.
- [tooling-and-workflow](decisions/tooling-and-workflow.md): Balance measures and the dashboard, versions and releases, parallel sessions, scoped checks.

## Rejected ideas

Every idea turned down or tried and removed, one line each, with the page that holds its reason.

- A Hardcore mode (`cardinal-rules.md`)
- Rerolls (alts) (`cardinal-rules.md`)
- Keeping the invented content (the original pack) as a fixture for the unit tests (`cardinal-rules.md`)
- Any mention of "pack" in names, scripts, chat lines or docs (except the dungeons' monster packs, WoW's own word) (`cardinal-rules.md`)
- A damage bonus for the ganker (kept 10-14 levels above, better equipped, capped at 60, but no bonus) (`cardinal-rules.md`)
- An item-level wall to enter a zone (`cardinal-rules.md`)
- Writing content for the original pack (zones 32-60, dungeons) (`cardinal-rules.md`)
- A "Rotation" list with arrows, or drag and drop, to order the spells (`combat.md`)
- Fighting with melee only at first, with monsters not casting (`combat.md`)
- A "Compétences" tab on the character sheet or a separate information window for K (`combat.md`)
- Instant stance-taking with a chat line (`combat.md`)
- Per-spell condition thresholds adjustable in the spellbook (`combat.md`)
- Importing only the pet's Firebolt rank 1 (`combat.md`)
- Totems chosen on the bar, free totems, real casts at the start of the fight, fragile totems, importing more totems later, and exporting by the file path cited in the... (`combat.md`)
- A resurrection cast by any healer, one battle rez per fight, and real-time cooldowns (`combat.md`)
- A hunter pet that is only drawn, the hunter's life standing for both (`combat.md`)
- Waking up at the inn after a death in the zone (`zones-and-quests.md`)
- The inn instead of the meal pauses (life and mana kept from fight to fight), and a quest round (take 3 quests at the inn, hand them in on return) (`zones-and-quests.md`)
- A minimap that is fixed while the hero's dot wanders on it (`zones-and-quests.md`)
- Taking the scene colours from the zone maps (`zones-and-quests.md`)
- A "resting place" step where the hero would eat (`zones-and-quests.md`)
- Other outing-bar designs (a gauge with "next: quest in 2 steps"; the old squares cleaned up) (`zones-and-quests.md`)
- An « Éviter les joueurs ennemis » option (an automatic hearthstone), and a PvP step that returns after each death (`zones-and-quests.md`)
- Numbering the parts of a chain in their title (« The Legend of Stalvan (3) ») (`zones-and-quests.md`)
- A replacement objective for quests that cannot be finished in their zone (`zones-and-quests.md`)
- Quest items kept outside the bag, counted on the quest (`zones-and-quests.md`)
- Shortening the 3.5 s quest frames, or compensating their cost elsewhere (`zones-and-quests.md`)
- Making PvP harder through `CONFIG.pvp.gs` (`zones-and-quests.md`)
- Faster hits at the same pace (only rendering, but frantic), and a fight driven entirely by stats at that date (`xp-and-pace.md`)
- The XP bonus of going farther (`farXp`, +2.5 % per step, v13): « losing time by having to walk back is the new "malus" vs the xp bonus of going further » (`xp-and-pace.md`)
- Keeping the coin share beyond the XP (x1.8 to 4.3 from 30 to 60) as an economy lever (`xp-and-pace.md`)
- A pace target of the climb (`scale.climb`) set on the measure (`xp-and-pace.md`)
- A silent loot pile accumulating while the road continues (`loot-and-gear.md`)
- Procedural quest rewards for the original pack ("un vert, parfois un bleu"): « il n'y a que WoW » (`loot-and-gear.md`)
- Choosing the quest reward by hand in a timed window (`loot-and-gear.md`)
- Keeping reward potions, bandages and scrolls as junk to resell (`loot-and-gear.md`)
- Purely visual quest frames that do not stop the game (`loot-and-gear.md`)
- Dedicated food/drink "tiers" invented from memory for the original pack (`economy.md`)
- A silent loot pile accumulating outside the bag while the road goes on, to pick up later (`economy.md`)
- Pausing the town countdown while the mouse hovers the window (`economy.md`)
- An automatic purchase of a bigger bag at night, like « Apprendre automatiquement » (`economy.md`; reversed on 13 Nov 2026, issue #67)
- The innkeeper selling bags, and a bigger backpack window instead of one frame per bag (`economy.md`)
- Keeping the repair price at sale price x wear x 0.5 (`economy.md`)
- A Town window that can be consulted outside the night, as a read-only catalogue: set aside, never built (`economy.md`)
- Premade groups ("Groupes constitués") in the finder (`dungeons-and-finder.md`)
- A full-screen « En recherche… » view (`dungeons-and-finder.md`)
- A difficulty knob making dungeons harder, or a target rate of give-ups (`dungeons-and-finder.md`)
- Two characters levelling in the zone from the start (`guild-and-people.md`)
- Starting with 5 characters (`guild-and-people.md`)
- Fixing, on load, saves whose race/class pair is impossible (keep the class, change the race) (`guild-and-people.md`)
- Refusing guild members too high for a dungeon (`guild-and-people.md`)
- A direct chance to leave at bad reputation ranks (`guild-and-people.md`)
- Classic's monthly decrease of the respec price (`guild-and-people.md`)
- Granting purples to guild members outside the raids with the hero (a small share of real raid loot each week at 60) (`guild-and-people.md`)
- Showing members' mastery (or a candidate's) as a number (`guild-and-people.md`)
- A pro's group bonus of +11 % damage (`guild-and-people.md`)
- No more invitations in a zone with no quests left, to free a stuck partner (`guild-and-people.md`)
- Resource nodes visible only with the profession (Classic's tracking, « Find Minerals ») (`professions-and-reputation.md`)
- Keeping materials out of the innkeeper's sales until crafting (`professions-and-reputation.md`)
- Professions in the class trainer's tab (`professions-and-reputation.md`)
- Veins and herbs drawn by hand for the nodes (`professions-and-reputation.md`)
- A "Compétences" tab in the character sheet for the professions, and K for the character sheet (`professions-and-reputation.md`)
- A node rhythm following the skill's lag on 5 x level (Mining 267-275, Herbalism 300 measured at 60) (`professions-and-reputation.md`)
- An emissary selling the finished piece for gold (or for gold and components), and a vendor standing in for an auction house, and leaving components' recipes aside (`professions-and-reputation.md`)
- Turn-in materials kept for every hero at 60 by default (`professions-and-reputation.md`)
- The audit's first gathering idea: one more draw on the nodes in range (`professions-and-reputation.md`)
- A lower node rate, or nodes on top of the steps, to spare the gatherer's XP (`professions-and-reputation.md`)
- Fixing the reload exploit by saving the fight itself with its encounter partners (`save-offline-roster.md`)
- Replacing the Wrath-era client frames the game has no use for: death knight, vehicles, glyphs (`ui-and-windows.md`; the calendar is built since issue #7: `raids-and-endgame.md`)
- A real "Abandon quest" command (`ui-and-windows.md`)
- A drawer unfolding in place from the outing bar (`ui-and-windows.md`)
- The provisions as real bag items (`ui-and-windows.md`)
- The quest log listing the outing's quests beyond the horizon (`ui-and-windows.md`)
- The loot history as a button on the outing bar or a line in the dungeon tracker (`ui-and-windows.md`)
- A micro-menu button for Aventure (`ui-and-windows.md`)
- The outing bar itself as the handle of Aventure (`ui-and-windows.md`)
- Shifting the other slots to hide the missing shirt and tabard, a red cross on the finder's proposal, a border drawn around the chat (`ui-and-windows.md`)
- Swapping two items inside the packed bag list as bag drag and drop (`ui-and-windows.md`)
- A 1280x720 screen with a 320x180 scene at x4 (scene pixels no longer fall on the interface's) or 960x540 (a simple crop, less room than before) (`ui-and-windows.md`)
- A fixed 16:9 scaled as one block in the window (`ui-and-windows.md`)
- Classic's exact micro-menu with its useless buttons greyed (`ui-and-windows.md`)
- The keyring and the latency bar on the bottom bar (`ui-and-windows.md`)
- Keeping the left-click box on a bag item (`ui-and-windows.md`)
- Baking the night elf's wisp ghost into a sheet (`pictures-and-effects.md`)
- Browsing Wowhead's ~33,000 icons to download them, or hotlinking its pictures (`pictures-and-effects.md`)
- Lengthening the wait between two steps (0.7 s to about 1.5 s) to show more road: costs about 7 % of XP per minute in solo (`pictures-and-effects.md`)
- Monster and group walking toward each other at a calm pace (`pictures-and-effects.md`)
- Live 3D rendering with a pixelizing shader, shipping the raw models with the build (`pictures-and-effects.md`)
- Hand-drawn 64x64 sheets for each new character, monster and animation (a hunter, a mage, a troll...) (`pictures-and-effects.md`)
- A live 3D stage (`stage.html`, three.js lit scene with 100-200 px characters, as in Spires of Azeroth), and hosting trimmed glb models or loading them on demand from... (`pictures-and-effects.md`)
- One drawn effect per skill (a table per line: head, tones, trail, pose) (`pictures-and-effects.md`)
- Shrinking the buildings to the drawn street's slots (about 116 px for the inn), true scale (a façade wider than the screen), and the three-quarter view (`pictures-and-effects.md`)
- A view of the real room cut from the WMO (most faithful, untested, every room chosen by hand) and the painted wall kept (`pictures-and-effects.md`)
- The client's floors as tiles (`pictures-and-effects.md`)
- Entering from the edge at a normal pace by lengthening each fight by about 1.2 s (the climb would slow a few percent), and keeping the fight on the right (`pictures-and-effects.md`)
- Raw counted ADT shares of a zone's doodads used as the flora pieces' weights (`pictures-and-effects.md`)
- No door at Molten Core, Drakkisath alone as Onyxia's key, every guild member attuned (`raids-and-endgame.md`)
- Fixing the bosses' spell weight for one boss only, or keeping bosses without spells (`raids-and-endgame.md`)
- Re-tuning the raids after the bosses cast (`raids-and-endgame.md`)
- Exploration by a finished outing or by all quests, statistics only for rares, a frFR export of the table, an XP reward for a discovery (`achievements.md`)
- The "no WoW content in the repo" rule and the forbidden-names test: removed from CLAUDE.md, README, notes and tests (`content-and-import.md`)
- A procedural fallback for what the world always has (procedural loot, default rare respawn, default quest reputation, fixed wishlist star): removed with the original... (`content-and-import.md`)