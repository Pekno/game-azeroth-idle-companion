# History

Part of the design docs (docs/design.md).

The versions in one line each, v1 to v124, from the owner's MVP note (« Historique des versions »), cross-checked with `src/ui/changelog.ts` (v117 on) and the git tags.
Dates are 2026.
A version is a feature; the eras group them by theme, so the numbers interleave from one era to the next, and each era lists its versions in order.
Unnumbered entries of the note (client frames, currency in the bag, the quest log, the road's walk, the private pack's maps and icons) are folded into the lines of the versions around them.
Tags: `v1` to `v124` exist except `v43` (the note has no entry for it either) and `v119` (the note has the entry, no tag was made).
v57 has a tag and a section in the note but no history bullet.

## The prototype and the port (v1–v6)

- **v1** (≈ 20 Oct.): the demos merged into one prototype, a solo hero in a zone, the finder in a window, a dungeon on a map, rolls, a result screen, recruits.
- **v2, v3** (21 Oct.): life, mana and rest in the zone, group invitations with a benefit per role, recruitment offers, an XP re-balance (it was too fast at the start), text fixes.
- **v4** (2026-10-21): rebuilt as an MMO HUD with the Character, Bag, Quests, Guild, Finder and Loot windows, real gear scores, and a guild instead of « recruits ».
- **v5** (2026-10-21): ported to Vite + TypeScript: the pure seeded sim, the command journal and replay, a validated content pack, assets by id, save v3, Vitest and Playwright, the balance script, at the v4's pace.
- **v6** (2026-10-21): character creation on the first visit (races, classes, name), save v4.

## The first WoW content and the genre's pace (v7–v28)

- **v7** (2026-10-21): zones with monsters of levels and ranks, difficulty colors, CMaNGOS loot tables, the 17-slot doll, and the first CMaNGOS import to a data pack.
- **v8** (2026-10-21): the inn and the outing bar (every 10 fights the group sleeps at the zone's inn), after Poke'Catch's step bar.
- **v9** (2026-10-21): gender at creation, Classic's 8 races in two factions with their racial traits, the client's portrait frame.
- **v10** (2026-10-21): the outing becomes a chapter of 10 steps (fights, quest givers and their objectives, a chest, an adventurer) with 7 kinds of objective.
- **v11** (2026-10-22): the start at level 1 in each race's real starting zone, and the client's target frames.
- **v12** (2026-10-22): Classic's real spells (9 per class) and the client's main bar: 12-slot action bar, 20-bubble XP bar, micro menu.
- **v13** (2026-10-22): the road: the hearthstone in the bag, outings of 5 to 30 steps with a distance bonus, food and drink consumed at each pause, the innkeeper's shop each night.
- **v14** (2026-10-23): « the WoW numbers »: life, mana, blows, XP, items and money at Classic's scale, longer fights, Classic's XP curve, the race/class pairs of Classic and the shaman.
- **v15** (2026-10-23): loot is sold only at the inn: unwanted loot waits in the bag, the innkeeper buys it each night.
- **v16** (2026-10-23): the Poke'Catch pace (phase A of the 23 Oct. audit): fights lengthen with level, an XP share after 20, speed ×2 at most, settings saved, auto-travel; the climb read ≈ 51 h.
- **v17** (2026-10-23): gear makes the progression (phase B): quality gaps 1 / 1.6 / 2.4, `perLevel` 36, the distance bites from step 1, rares far away, « your gear holds ≈ N steps », the recommended gear.
- **v18** (2026-10-23): the Town, the forge, durability and the price of death (phase C), repairs at the blacksmith.
- **v19** (2026-10-23): the CMaNGOS dungeons and raids (phase G): 19 instances in 28 wings, real bosses and packs, loot tables, a map from the monsters' positions.
- **v20** (2026-10-23): rewards for good players (phase D): the group's bonus, finder reputation ranks and discounts, cohesion, the aggressive roll policy, an incident budget.
- **v21** (2026-10-23): the guild as a gold sink and a roster (phases E and F): friends, the charter, the tiers and places, members who progress, the hero's role in a group, positive traits.
- **v22** (2026-10-23): endgame pillar 1: the class's Dungeon Set tracked in the character sheet, and the wishlist.
- **v23** (2026-10-23): endgame pillars 2 and 4: the zones' reputation factions (Neutral to Exalted) with the emissary, and the mounts.
- **v24** (2026-10-23): endgame pillar 3: the guild's weekly raid with the 7 Classic raids, a roster prepared from who is online, a boss wall, a weekly lockout, DKP or master looter.
- **v25** (2026-10-24): endgame pillar 5: rares and their collections (a killed rare is gone for its respawn, a bounty and reputation for a whole zone).
- **v26** (2026-10-24): food and drink by tiers with the real heal points and seconds from the dump.
- **v27** (2026-10-24): the offline catch-up: the time away is played at once by the same sim, up to 8 h, the zone only.
- **v28** (2026-10-24): the loot window: after a won fight the group pauses up to 3 s while a window lists the loot and a pickup rule applies.

## The imported world and the rules of Classic (v29–v50)

- **v29** (2026-10-24): the Town window and its art: five doors saying what each service has tonight, the night's receipt, uniform merchandise lines.
- **v30** (2026-10-24): guild life: sessions of 2 to 6 min, members who log off, leave over reputation, run dungeons among themselves and out- or under-level the hero.
- **v31** (2026-10-24): quest rewards and the quest giver's frames: each WoW quest gives what the real quest gives, in the client's frames.
- **v32** (2026-10-24/25): one world, one look: the invented original pack and every private pack on top of it are deleted, the game is CMaNGOS's world and the client's pictures only.
- **v33** (2026-10-25): flying to another zone: the travel phase becomes five steps (hearthstone, street, flight master, flight, landing in the target Town).
- **v34** (2026-10-25): the Aventure window (A): every standing rule of the hero (the road, meals, the night in Town, rolls) in one window.
- **v35** (2026-10-25): partial deaths in the zone (tank, then DPS, then healer) and the dead waiting at their corpse.
- **v36** (2026-10-25): the outing bar is set in place: [−] and [+] steps, a hover tooltip per step, only a few steps visible ahead.
- **v37** (2026-10-26): the XP of those who play with you follows Classic's rule (nobody above the monsters' level gains from them, a gray monster halves the group's share).
- **v38** (2026-10-26): a quest waits for the hero's level, so the keep-up never equips or does what the hero could not.
- **v39** (2026-10-26): the game no longer slows down in the background (the frame loop played at most 50 ms of real time per frame).
- **v40** (2026-10-27): classes, roles and gear as in Classic (what each class wears, a role per class, a gear value per class and role).
- **v41** (2026-10-27): the time stops under the mouse on every window with a timer (quest giver, Town, loot).
- **v42** (2026-10-27): loot follows the tables like CMaNGOS, with no duplicates (a boss rolls its table once, each monster of a pack its own).
- **v44** (2026-10-27): Classic's quest locks (a one-time quest item is not handed out again).
- **v45** (2026-10-28): the loot history moves into the Aventure window and the Loot window (K) is removed.
- **v46** (2026-10-28): achievements: a real window on the client's frame with reputation, level, zones and elites, and the small toast.
- **v47** (2026-10-28): each meal pause leaves a mark on the outing bar.
- **v48** (2026-10-30): group loot and the XP share of Classic (money split, Need or Greed on green and better, a smaller share when grouped).
- **v49** (2026-10-30): nobody receives the same item twice (what a teammate won is remembered, the master looter included).
- **v50** (2026-10-30): rings, necklaces and trinkets without stats (random-suffix items and spell bonuses) are shown with their effects.

## The client's look and the baked models (v51–v54, v60, v64, v66, v69, v72–v75, v79, v80, v86, v89)

- **v51** (2026-10-30): the client's 3D models baked into pixel sheets drive the hero, the party and every creature fought.
- **v52** (2026-10-31): the druid's forms, the mounts and the flyers baked from the client's models (the hero on its mount, each flight master's real beast).
- **v53** (2026-10-31): the pace and size of the baked models (a timing per sheet row, the races at the client's height).
- **v54** (2026-10-31): the Town's people, the quest giver and the escortee baked from the client's models (180 sheets by role, race, gender).
- **v60** (2026-11-01): the level-up: the client's golden column of light, the « Niveau N » card and its gains.
- **v64** (2026-11-02): the spells' effects redrawn with pixelfx (families × schools + the skill's icon), the level-up and hearthstone included.
- **v66** (2026-11-02): six interface touch-ups (buffs left of the zone name, the loot window's close button, a boss's level on the target frame…).
- **v69** (2026-11-02/03): the Town in client models: its buildings, props, anvil and signs baked from WMOs and M2s, in race styles.
- **v72** (2026-11-03): the whole raid on screen (the 35 other places drawn and counted in the DPS meter).
- **v73** (2026-11-03): the zones' vegetation comes from the client's doodads, per zone.
- **v74** (2026-11-03): vegetation, second pass: rocks, angles and sizes, a tint per region.
- **v75** (2026-11-03): the login, the character select and rerolls, with Escape for the Game Menu and the logout.
- **v79** (2026-11-03): the party's buffs and debuffs under their frames, the tags moved to a hover tooltip.
- **v80** (2026-11-03): the creation screen on the character select's scenery and the client's buttons.
- **v86** (2026-11-04): an item's name is a link everywhere (chat, text) that opens its card.
- **v89** (2026-11-04): the dungeons' and raids' scenery: 35 instances in 34 settings from the client, with their walls, floors and props.

## Combat, classes and the road (v55–v59, v62, v63, v65, v67, v68, v70, v71, v76–v78, v81–v84, v90–v94, v97–v103, v107–v109)

- **v55** (2026-10-31): the hunter's pet (a real tank from level 10) and the hunter shooting from range.
- **v56** (2026-10-31/11-01): the real combat engine: imported spells, creatures and trainers, `src/sim/combat/`, the zone, dungeons and raids on it, the rotation bar, the spellbook, the DPS meter (five phases by subagents).
- **v57** (2026-11-01): spell usage and stances (the warrior, the druid's forms, the utilities); no history bullet in the note.
- **v58** (2026-11-01): the pets, the hunter's dead zone and the buffs frame, after the owner's warlock feedback.
- **v59** (2026-11-01): the spells' identities: effect families × schools plus the skill's icon, chosen by the owner over one effect per skill.
- **v62** (2026-11-02): taunts generate threat as in Classic (the taunt aura, the pet's taunt).
- **v63** (2026-11-02): farming a low zone: with no monster in its window a high hero meets only grays, gold and drops follow the Classic rule.
- **v65** (2026-11-02): healing potions (Classic's line, bought at the innkeeper, drunk when nearly dying).
- **v67** (2026-11-02): bags: four slots, the dump's bags with their cells, worn by themselves.
- **v68** (2026-11-02): Classic's durability: `maxDur` imported, wear per hit and on death by Classic's rules.
- **v70** (2026-11-03): the shaman's totems (one per element set before each fight, a Totems tab in the spellbook).
- **v71** (2026-11-03): all 22 Classic totems simulated and shown on screen.
- **v76** (2026-11-03): the Dungeon Set follows the specialization (the sets that spec Needs).
- **v77** (2026-11-03): gathering quests use the zone's real plants and pixelfx effects.
- **v78** (2026-11-03): PvP on the road: encounters in enemy or contested zones (territory from the client's table), fake players with names and faction icons.
- **v81** (2026-11-03): the raid's real trash (all of a pack fought, 40 compact raid frames above the chat).
- **v82** (2026-11-03): a raid pulls a boss rested (full life and mana, buffs included), after Mandokir kept wiping the owner's raid.
- **v83** (2026-11-03): battle resurrection in combat (one a fight, later the cooldown of v91).
- **v84** (2026-11-03): rest after a wipe in dungeons and raids (all rise at 50 %, the hero eats and drinks).
- **v90** (2026-11-04): only the druid casts Rebirth whatever his role, and the warlock's Soulstone.
- **v91** (2026-11-04): the battle rez is a 30 min cooldown per druid and warlock, kept between fights.
- **v92** (2026-11-04): strangers arrive with a random part of that cooldown, one Soulstone per warlock.
- **v94** (2026-11-05): what the melee classes press (one Sunder Armor per target, Rupture and Eviscerate played, Feint on threat); this fixed Baron Geddon's wall.
- **v97** (2026-11-05): the druid's spells in form (the bear gets Growl, Demoralizing Roar, Enrage…, Mangle rank 1 pinned).
- **v98** (2026-11-05): the feral druid prowls (Prowl is a third stance and the auto DPS choice from Ravage).
- **v99** (2026-11-05): partners really stealth: rogues and feral druids open each fight hidden.
- **v100** (2026-11-05): enemy players stealth too, and the druid learns Shred.
- **v101** (2026-11-05): enemy druids are drawn in their form.
- **v102** (2026-11-06): the same rules for the hero, the partners and enemy players: enemy pets and totems.
- **v103** (2026-11-06): two differences fewer: the ganker loses his damage bonus.
- **v107** (2026-11-07): ranged casters, creature mana, fleeing, and reactivity by mastery (519 creatures fight from range).
- **v108** (2026-11-07): every monster casts its own spells (EventAI read for all creatures), wands, group areas, `spellK` back to 1, the draw.
- **v109** (2026-11-08): class mechanics: combo points, stance bar, Vanish-style stealth, Innervate, Feign Death, rogue poisons, a real Polymorph sheep.

## Guild, mastery and renown (v87, v93, v95, v96, v104–v106, v115)

- **v87** (2026-11-04): DKP is no longer a number spent three times (a player's DKP is one balance).
- **v93** (2026-11-04): real players with real gear: one unique name each (≈ 5.9 million), real world items from the name and level, `heroUnit` for everyone.
- **v95** (2026-11-05): the real starting outfit per race and class, a slower early XP and gear rhythm (level 20 in 139 min instead of 91).
- **v96** (2026-11-05): other guilds: a share of the players met (15 % at 1, 65 % at 60) already wear a guild tag and cannot be recruited.
- **v104** (2026-11-06/07): bosses cast their spells (77 lists transcribed from CMaNGOS scripts), dodgeable areas by mastery, a hidden mastery 0–100 per person, 26 tags, renown that decides who joins the guild.
- **v105** (2026-11-07): the guild window rebuilt: two panes per tab, a sortable list and a profile.
- **v106** (2026-11-07): mastery hidden for everyone but the hero, recruits on trial, then confirmed or rejected, and « Évaluer » to learn a mastery.
- **v115** (2026-11-10): nobody logs in for the hero: « Emmener » is greyed on an offline friend or member, with the reason.

## Crafting, reputation and the absence (v61, v85, v88, v110–v114)

- **v61** (2026-11-02): gathering professions (Mining, Herbalism, Skinning) with resource nodes baked from the client's models as steps of the outing.
- **v85** (2026-11-04): no reputation with the other side's cities.
- **v88** (2026-11-04): reputation as in Classic: one faction per zone and side, a quest pays every faction it rewards, Darkspear Trolls join the world.
- **v110** (2026-11-09): reputation that matters: six crafting professions (779 playable recipes, the T window), faction recipes at the emissary, potions and buffs, Enchanting, reputation from dungeon and raid deaths, material turn-ins, the Naxxramas door.
- **v111** (2026-11-09): « À faire maintenant » ends the return-from-absence summary (at most four goals, each with a button).
- **v112** (2026-11-09): resource nodes come from the zone's real node share (a gatherer draws one more per 15 gatherable nodes standing).
- **v113** (2026-11-09): dungeons while away: 25 % of the absence is played in real random dungeons, with the player's roll rules, never a raid.
- **v114** (2026-11-10): the raids' doors: Molten Core, Blackwing Lair and Onyxia open on the real bosses of their access quest, per side.

## Classic's quests, XP and the screen (v117–v122, v119)

- **v117** (2026-11-10): the training dummy in Town (the client's model, the dungeon's DPS meter, a reset and a stop).
- **v119** (2026-11-10): the game on a 16:9 to 21:9 screen (648 px tall, 1152–1512 wide) with the client's bottom bar; no git tag exists for it.
- **v120** (2026-11-11): the quests of your side and their chains: the importer reads each quest's side, races, real objectives, chains and spell stacking data.
- **v121** (2026-11-12): the dump's real quest objectives played, quest items in the bag, Classic's XP with no share or multiplier, the hearthstone's cooldown and the walk home; the climb now reads 120 h solo.
- **v122** (2026-11-12): spells stack as in CMaNGOS (shared stacks, one per caster, the `spell_group` rules, Sunder Armor to 5).

## The workflow (v116, v118, v123, v124)

- **v116** (2026-11-10): the game has a version and release notes (shown at the login and in the Game Menu, « Nouveautés » for a returning player).
- **v118** (2026-11-10): every version has a git tag, a deploy promotes a version; the game's version is the vNN of `src/ui/changelog.ts`.
- **v123** (2026-11-12): behind the scenes, the repo is arranged for parallel sessions (feature branches in worktrees, config and content split into small files); no game change.
- **v124** (2026-11-12): behind the scenes, shorter checks (31 independent e2e specs run in parallel, ≈ 10 → ≈ 4 min; `npm run integrate` runs only what a change touches); no game change.

## Known limits

The note's « Limites connues » (about 40 bullets, from v7 to v113) checked against the code where it was cheap, then once more in full (2026-11-13: each bullet and its reason read against `src/` and `tools/`; the interface and content ones that had been left unchecked are now sorted into the two lists below).
Open decisions have a GitHub issue on `Pekno/game-azeroth-idle-companion` (label `decision` or `decided`), listed in the roadmap page, not repeated here.

### Still true

- **Talents were a fixed share per level until 13 Nov 2026** (`combat/stats.ts applyTalents`: +45 % damage, +40 % healing, +25 % life, −10 % damage taken, +5 crit points at 60, linear from 10): Classic's real trees replace it (issue #1). Still open there: Moonkin Form (no picture of the form), and the talents marked « sans effet » because the game lacks their mechanic or the spell they change.
- **No backend**: saves are local; Supabase is the target (issues #36, #37).
- **No set bonuses** on the Dungeon Set: nothing in `src/sim/sets.ts` or the docs reads the sets' spells.
- **No pickpocketing and no loot conditions**: the sim has neither.
- **A quest can be refused or abandoned only by the rules, never by hand**: the giver says « Pas d'abandon de quête dans ce jeu » (`ui/giver.ts`); « Abandonner » and « Partager » stay greyed.
- **The player away pays the timers**: a quest frame costs ≈ 10 % of the XP/min in zones 1–30 and the loot pause ≈ 8 % of the simulated climb; issue #28 (the shop's 8 s timer).
- **Quests left at import**: the capitals', battlegrounds' and instances' quests, and 383 quests that cannot be finished in their zone; issues #39 and #40.
- **Names are hard-coded text**: items keep their name, with the id stored but no id → name indirection (`CLAUDE.md` still lists it as the next step); the dump has no French locale, so quests, items and food stay English (issue #17).
- **The classic-db `Updates/` are not applied** (the dump is a Full_DB snapshot).
- **The druid resurrects out of combat like other healers**, while Classic's druid has only Rebirth (issue #20); a resurrection costs no mana.
- **The balance climb's heroes know their spells for free** (`tools/balance/lib.ts`: `spells: null`), so the 11–30 spending on spells is invisible to the `climb` block (see balance.md).
- **No run timeline**: the event stream and replay exist, but the offline catch-up gives a summary, not an accelerated replay.
- **Offline cap is per return, not per day**: coming back every 8 h catches up everything; the pending invitation is declined.
- **The raid presence of the guild is not organised around a night** (≈ 60 % online on average); issue #32.
- **The Town's people, names and outfits** are still being tuned (issue #35).
- **The 40-man raid screen and its automatic composition** are not final (issue #21).
- **The loot window takes clicks only**: no right-click or Shift pickup and no auto-loot on a click on the corpse (`ui/loot-window.ts` has one click handler for a row, « Tout ramasser » and the purse); the client's name plate on a reward is CSS (33 % black, it would vanish pixelized).
- **The boss chest is not animated** (the dungeon's end chest opens as a pile): on the roadmap's « never done, not planned soon » list.
- **The dungeon map keeps its ×1.8 scale** (a 320×200 grid shown at 576×360, uneven pixels: ×2 does not fit between the party frames and the tracker; `docs/ui/screen-and-boot.md`).
- **The class trainer's title is not the client's**: the dump has no French sub-title, so the Town's people wear « Maître des guerriers » and the like (`render/inn-scene.ts`). The Town has no names either (no zone sets `town`): the title card says « L'auberge ».
- **The respec price does not fall over time** as Classic's monthly drop does (`CONFIG.respec`: 1 po, 5 po, then 5 po more up to 50 po): it was weighed and left out (`docs/design/decisions/guild-and-people.md`).
- **Strangers draw their class from one list per role** (`roleClasses` in `base.json`, then the classes the hero's side can play): no Retribution paladin or Shadow priest among them (a 40-man raid's one Shadow priest is the exception, seated outside the list: issue #247).
- **No auction house**: the materials of gathering sell at the merchant's price; Classic's tracking (« Find Minerals ») was rejected (the nodes are there for everyone) and gathering gives no XP.
- **The hero has no position in his zone**: the minimap scrolls the zone's picture around a slow wander under the dot (`roam` in `render/minimap.ts`), the inn is a fixed point west of the middle (`MAP_INN`), and the world map's arrow sits at the zone's centre.
- **The Aventure window has only the dialog border** (Classic has no loot history or rules window); the finder's frame is the TBC-era `lfgframe/lfmframe.png` (Wrath's dungeon dialog textures serve the ready dialog only); the client's checkbox is lightened by the page (pixelized, its thin bevel comes out almost black on black); the target frame has no « rare » version of its own (a rare wears the silver rare-elite dragon) and its mana bar stays empty (monsters have none).
- **The Dungeon Set of the mage and the shaman has only 7 and 6 pieces that drop**; each monster of a pack rolls its own table (a « × 15 » pack rolls fifteen), so trash pieces fall often.
- **Dungeon bosses come from an importer heuristic fixed by hand** (43 pinned, 18 left out, the last bosses of 11 instances or wings named in `tools/import-cmangos/config.json`): a boss summoned by a script has no spawn in the dump and is placed before the last; a dungeon's route is the nearest stop at each step, not the game's (a raid's bosses follow the client's `OrderIndex`, #189).
- **The guild's members progress while the player is away** at half a level an hour, without dungeons, and join dungeons whatever their level (a level-18 member in a level-60 dungeon barely helps: his gear counts, not his level).
- **Without auto-travel** (off by default) a hero who outgrows the zone while away ends on gray monsters, and the absence summary does not say so; an invitation waiting for an answer is declined.
- **The balance climb and the raid blocks use pilots that do more or less than a player** (`docs/commands/balance.md`): the climb's pilot enlarges the guild only once it is full and raids only in the `--raid` block.
- **A caster who hits with his staff between two spells** shows it as a cast from his ranged slot (the engine strikes for real); the level-up card names the trainer's new spells (issue #88, built); the game has no sound.
- **Left to judge in the Town's baked pieces (v69, not re-verified in this pass)**: the perch and the merchants' tents at 0.6 are smaller than a hero; the bat and windrider perches render badly; some buildings show no door (the night elf guard tower, the orc inn); the dwarf trainer's building is 1 259 px wide, the tauren registrar's 1 206; the client has no stable sign.
- **A stance cast pending at a reload is lost** (the stance already taken stays): v57's note, not re-verified in this pass.

### Dropped, no longer true

- **The Town window lays out only the innkeeper's tab as the client does; no bags to buy, no other merchants**: the window now has a tab each for the innkeeper, the forge, the goods vendor (bags, v67), the registrar, the emissary, the stables and the trainers.
- **The wand's Shoot is not in the sim; the quest titles are in Pixelify Sans; the real objectives are not played**: the wand is in since 2026-11-07, the titles are Morpheus's, the dump's objectives came with v121.
- **The 57 quests that ask far above their zone's band wait at the end of the list** (v38): v120 rebuilt the lists by side and chain; a quest that waits still shows « Prochaines quêtes de la zone au niveau N. » in the tracker (`ui/hud.ts`).
- **The gathering sparks are not baked and the « Oublier » button is a little large** (v61 cosmetic notes): nothing in the code or the docs keeps them.

- **The gathering node step costs ≈ 10 % of the XP** (`outing.node` 0.6): decided on 9 Nov. (v112), the real share of the zone.
- **Quest plants painted by hand**: v77 uses the zone's real nodes.
- **Durability "/100", wear at the fight's end**: v68 imported `maxDur` and wears per hit and on death.
- **Spells cost no mana in the zone**: v56 made them cost their real mana.
- **The hunter fights in melee (and never swings)**: v58 gave the dead zone rule, the hunter melees only when no other tank is alive (`meleeHunter` in the estimate).
- **Stats do not weigh in fights, the rage and energy are drawn only**: v56 plays them in the engine.
- **The action bar is decorative**: it is the rotation the engine plays since v56.
- **A tank alone pulls 2**: the engine decides since v56 (the note's own correction).
- **XP and coin shares above 1** (`xp.share`, `coins.share`, `gearShare`): removed in v121.
- **The quest texts and the played objectives do not match**: v121 plays the dump's objectives.
- **Factions are cosmetic, `suggestZone` ignores the side**: v85, v88 and v120 split zones and quests by side; `suggestZone` puts the enemy's territory last.
- **A procedural blue item at the emissary and the faction potion**: removed in v110.
- **Raids without access quests or resistance tests**: attunements arrived in v110 and v114; the resistances were measured not to move the walls (`docs/design/audits.md`).
- **Scene colors taken from the client's thumbnails**: the scenes are baked from the client's own models and doodads (v73, v74, v89).
- **The 51 h / 65 h climb bracket and the 25 % XP share**: replaced by Classic's XP (v121); the climb is 117 h solo in the newest ref (balance.md).
- **Dungeons at 1.1–1.2 wipes a run, a third abandoned**: the numbers are re-measured in each ref (balance.md).
- **The hero's recommended-gear and equipment limits of v17**: the v17-era tables were replaced by the engine.
