# Professions, crafting and reputation

Part of the design docs (docs/design.md).

## Decided

- The reputation of the zone's faction at 60: the 50s' economy and the 60 plateau were re-measured after crafting; crafted pieces help the Mage, cost the Warrior and Rogue some damage through the upgrade rule, and do not move the raid walls for a lone hero.
  9 Nov 2026 (v110).
  Question left to the owner (#8, upgrade rule by DPS rather than item level).
- Gathering professions (Mining, Herbalism, and Skinning on the corpse after the loot) with new outing steps: resource nodes stand on the road for everybody as scenery; a group member who has the profession and the level gathers it, otherwise the group walks past without stopping.
  30 Oct - 2 Nov 2026 (v61).
  « other player from the group could also gather it. But if none of you have the profession or the level you just walk past it ».
  Gathering is a real cast (the cast phase, one per use: mining 3.2 s, herb 5 s, skinning 2-3 s); a node's pool leaves one standing among n points; skill rises by CMaNGOS's orange / yellow / green / grey rule.
  Nodes are the client's models baked like the rest (38 `TradeskillNodes` models, `bake:export -- --nodes`), never drawn by hand.
  Materials are sold at the innkeeper like the rest at the dump's price until crafting exists (then real crafting came in v110, see below).
  A professions master with his own NPC in the street and a « Métiers » tab in the town window; the professions have their tab in the spellbook (K).
  Measured cost: nodes replace combat steps, about -10 % XP per minute at level 1 (the node rate 0.6 per chest rate); since v112 only a gatherer pays it (+2 % on the whole climb: 54.1 h against 53.0 h), a hero without a trade loses nothing.
  (Kept on 13 Nov 2026, issue #68, see below.)
- Real crafting professions (v110): reputation rewards are made of real crafted pre-raid pieces (67 pieces of item level 58+ for the 9 classes, which Classic's PvE factions mostly sell as recipes), the Naxxramas door, the Sunfruit food and the enchantments; Alchemy is built so that components only other professions make (Arcanite, salt) exist; the hero alone crafts for now, guild artisans later; the invented faction Potion is removed once Alchemy exists.
  8-9 Nov 2026.
  The owner's answers to the questions: real crafting professions (not an emissary selling the finished piece for gold); all three of door, food, enchants; reputation at 60 by the dump's kill values and material turn-ins; build Alchemy.
  « There is praticaly no reason to farm reputation currently, an idea would be to find pre-Best in slot before going to raid, or other buff, or Something ».
  Material turn-ins at 60 are a per-faction choice, off by default (the first version cost every 60 hero 47 % of dungeon gold without telling him).
- Gathering rate follows the zone's real counts: the zone's real share for all, and for the gatherer draws in proportion to the nodes the zone really has and he can gather (« Zone's real count »); herbs at 60 reach about 53.
  9 Nov 2026 (v112).
  The owner refused the plan that followed the skill's lag over 5 x level.
- The finder reputation has five ranks (Fiable / Exemplaire raise the hero's rolls against strangers and give -10/-20 % at the innkeeper and smith; Douteux / Ninja notoire cost +20/+40 % prices, an extra incident, and strangers Need against him); it decays toward 60 (3 per game hour) and rises slowly (+0.8 per finished dungeon); fair play gives patience, not reputation.
  23 Oct 2026 (v20).
- Zone factions come from the quests' reputation rewards (15 factions for 35 of 39 zones); Classic's scale (Neutral to Exalted at 42,000); every quest gives its own reputation; non-grey monsters give 5 (x3 for rares and elites); at 60 the combat lines say the reputation instead of XP.
  Emissary in town: tabard at Friendly, potion at Honored (-5 % wipe for one run), a blue faction item at Revered, -20 % on the epic mount and a title at Exalted.
  23 Oct 2026 (v23).
  Revised by v110 (8-9 Nov 2026): the invented Potion and the procedural blue item are gone (`factionItems` survives only in the save sanitizer); the emissary sells the faction's real goods from the dump (`World.factionGoods`), and the zone faction's side per zone is still derived from the quests' rewards (Ashenvale, Stonetalon and Thousand Needles read Thunder Bluff for the Horde, the plurality of their quests).
- Capitals belong to their camp: a hero has no relation with the capitals opposite (no points, no emissary, no discount, no line in the sheet), and a zone reads as one without a faction; the 8 neutral factions stay open to both camps.
  4 Nov 2026 (v85).
  « in Alliance you can't have any relation with them, like be honored on Orgrimmar ».
- Copy Classic's pattern: one zone faction per side for monsters and the emissary, and a quest pays all it rewards in the dump except the opposite cities; Darkspear Trolls enter naturally (fourth Horde city, Ambassador asks four).
  4 Nov 2026 (v88).
  « Yes copy classic pattern for reputation ».
- Reputation at 60 pays through the dump's kill values (dungeons and raids now pay reputation) and material turn-ins; a rank opens real goods rather than four identical ones.
  8 Nov 2026 (v110).
- Gathering is built on the real combat's cast phase and the baked sheets, after a first plan was refused.
  1-2 Nov 2026 (v61).
  The owner refused the first plan (30 Oct) because the repo had taken ten versions meanwhile: « We've introduced pre-baked sprites based from 3D model of WoW, so you'll need to do the same for the proper assets like copper node => world/skillactivated/tradeskillnodes/copper_miningnode_01.m2 ».
  The plan was redone on the cast phase (one real cast per use), the baked sheets (a new kind `nodes`), a baked NPC role for the professions master and a « Métiers » tab of the spellbook.
  The three professions, the nodes on the road for all, the materials at the innkeeper and the master's own NPC with his tab were the owner's answers of 30 Oct (see the first entry above).
- Gathering numbers are the dump's and the client's, and the hero takes a node before a partner: skill caps 75 / 150 / 225 / 300 are a CONFIG table because the client lacks `SkillTiers`; trainers' prices and required skill come from `npc_trainer` (10 copper to 50 gold; 0 / 50 / 125 / 200 skill; level 35 for Artisan skinning); a partner's professions (0 to 2) are drawn from his name, his skill is his level x 5 capped by Classic's trainer levels (5 / 10 / 20 / 35); nodes are drawn after the rares so chests, adventurers and rares draw as before; a sixth random stream `gather` was forked after `explore`.
  30 Oct - 2 Nov 2026 (v61).
  Choices of the session, not the owner's words; the skill-up rule is CMaNGOS's (orange / yellow / green / grey, the chance halved every 75 points in mining and skinning).
  « Seulement l'utile » takes a node's or a skinning's whole pile; a reload loses a skinning in progress; seven quest objects locked behind Herbalism (Gloom Weed, Plant Bundle...) are not nodes and are left out.
  The three retail achievements Professional Journeyman, Expert and Classic Master are in the General category.
- The capitals' quest is not offered to the other camp: Young Crocolisk Skins (Wetlands, asks to be Honored with Ironforge) is the only quest that asks a capital's reputation, so it is no longer proposed to the Horde and no longer counts in its zone's total.
  4 Nov 2026 (v85).
  Why: otherwise « Toutes les quêtes » and the lore achievement would have stayed out of reach.
- Every source the import counts as reachable must be playable: the audit found sources no code read (skinning in dungeons, opening clams) and both now exist; Smelt Dark Iron looked sourceless and is taught by a gossip script of the dump (Gloom'rel), which raised the craftable pre-raid pieces from 33 to 47 of 67.
  8-9 Nov 2026 (v110).
  Found by the measurement, not asked for by the owner.
- A town goal does not push crafting: the town goals list (v111) leaves aside the crafting queue (the night already opens the town for it) and learning a new profession (« it is not the game's job to push it »).
  9 Nov 2026 (v111, R1).
  The list is the audit's plus v110's, four lines at most.
- Gathering at 60 stays as Classic's data has it (Herbalism at 53, Skinning behind, the dump's veins per zone): as in Classic, players go back to lower zones to raise a profession.
  10 Nov 2026 (issue #5, closed).
  « Leave it as Classic's data says. »
- Transmute: Arcanite keeps its 48 h cooldown in game time and the Thorium Brotherhood its long road (169 h to Exalted in the v124 reference, not the 630 h of the v110 note): Classic's own gates, to be eased by guild crafting (#7).
  10 Nov 2026 (issue #6, closed).
  « Keep both (Classic's own gates). But will be mitigated through the feature of guild crafting ».
- Guild members craft for the raid, and a guildmate's profession, its level and its progress count, with their mastery, when promoting a recruit to a real member.
  10 Nov 2026 (issue #7, to build).
  « choosing his profession, level and improvement is also one that should be taken into account when promoting to a real guildmate ! »
  Built (issue #2, the Game Designer on the owner's behalf, the batch's autopilot, 2026-12-01):
  every person has 0 to 2 professions drawn from their name (crafts take only the slots the gatherers leave), shown plainly as text on members, trials, contacts and applicants with a filter by profession in the guild window; a member's craft skill is saved and rises while they are online, at their pace, capped by their level's rank; the pace word appears from the recruit or trial on (it is drawn when they join).
  The hero orders from his guild's crafters in Fabrication, « Guilde »: his own reagents, no fee, the member's own cast and cooldown for the recipe (per member, no cap per recipe), delivery at the next Town visit, the absence included; one order per member, ten rows; a recipe item is handed to a member who can learn it; « Suivre » keeps a recipe's reagents from the innkeeper's sale.
  The guild gearing itself (C) is left for its own issue.
- Profession specializations stay free.
  10 Nov 2026 (issue #9, closed).
  « Keep it free, ataining the level is already an hasle on it's own ».
- An auction house comes, since Engineering needs many components from other professions.
  Its prices follow the money the player has: aimed at the middle, with some low and some high offers, never draining the savings; it is designed in depth first.
  It reverses « no auction house » (materials sold at the merchant's price, `docs/design/history.md`).
  10 Nov 2026 (issue #10, to plan).
  « we need to aim for the middle of it when still having some low and up on prices ».
  (Its first form settled on 13 Nov 2026, see below.)
- The auction house is a simulated market first: the world's other players are the sim's, offers and prices are generated around the player's money (the rule of 10 Nov), playable offline; an online market between real players comes only if and when the game connects to Supabase. It is also where IdleCoin is bought with gold (#18).
  Engineering comes after the auction house; meanwhile it is listed among the professions, greyed out.
  The auction house is designed in depth before it is built (prices, offers, what is sold).
  13 Nov 2026 (issue #10, to plan).
  « We do 1a first and if connected to supabase in the future we'll support an online version. 2a but add it in profession list as greyed out ».
- The tier 3 trade-ins that ask for Cured Rugged Hide (41 of the 72), a material the world has no source for (its Refined Deeprock Salt needs Engineering), take its price in gold instead, the dump's vendor price, shown on the emissary's row, until the auction house (#10) or Engineering gives it a source.
  25 Nov 2026 (the raid walls, tier 3, in session; issue #259).
  « Gold for now ».
- The gathering step's cost is kept: since v112 only a gatherer pays (−10 % XP a minute at level 1, +2 % on the whole climb, 54.1 h against 53.0 h), a hero without a trade loses nothing; it is Classic's real trade-off, time gathering is time not leveling.
  13 Nov 2026 (issue #68, closed).

## Rejected

- Resource nodes visible only with the profession (Classic's tracking, « Find Minerals »).
  Why: the owner wants them as scenery for all, a teammate able to gather. 30 Oct 2026.
- Keeping materials out of the innkeeper's sales until crafting.
  30 Oct 2026.
- Professions in the class trainer's tab.
  Why: a professions master of his own, as in WoW. 30 Oct 2026.
- Veins and herbs drawn by hand for the nodes.
  Why: the client's real models, baked. 1 Nov 2026.
- A "Compétences" tab in the character sheet for the professions, and K for the character sheet.
  Why: K is the spellbook and professions have their tab there. 2 Nov 2026.
- A node rhythm following the skill's lag on 5 x level (Mining 267-275, Herbalism 300 measured at 60).
  Why: the owner wants the real numbers of the zone. 9 Nov 2026.
- An emissary selling the finished piece for gold (or for gold and components), and a vendor standing in for an auction house, and leaving components' recipes aside.
  8 Nov 2026.
- Turn-in materials kept for every hero at 60 by default.
  Why: the first v110 version cost every 60 hero 47 % of the dungeon gold without telling him; it became a per-faction choice, off by default, and the 60's gold came back exactly. 9 Nov 2026.
- The audit's first gathering idea: one more draw on the nodes in range.
  Why: it capped at about 150 in Mining and starved Herbalism (22-30) because Mining took every place; measured before building, 9 Nov 2026.
- A lower node rate, or nodes on top of the steps, to spare the gatherer's XP.
  Why: a lower rate would be invented, and nodes on top of the steps would make gathering free in time. 13 Nov 2026 (issue #68).
- A fee per order, and a guild bank of materials or recipes.
  Why: the hero's reagents and no fee keep the cost where Classic has it (the reagents); a bank is a second inventory to run. 2026-12-01 (issue #2, the Game Designer on the owner's behalf).
- A cap on orders per recipe, to hold Arcanite's gate.
  Why: cooldowns are per member in Classic, and the decision of 10 Nov says guild crafting mitigates the gate; the measure comes first (`## Open` of the version's notes). 2026-12-01 (issue #2).
- The player choosing a member's professions.
  Why: people are who their name makes them; the player sees and picks, as with their mastery. 2026-12-01 (issue #2).
