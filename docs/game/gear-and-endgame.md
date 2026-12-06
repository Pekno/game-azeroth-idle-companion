# Professions, gear, loot and the endgame at 60

Part of the features' docs (docs/game.md).

- The hero learns up to two of Classic's gathering professions (Mining, Herbalism, Skinning: « Minage », « Herboristerie », « Dépeçage ») at the Town's profession trainer (the « Métiers » tab, their own hall in the street), Apprentice to Artisan at the dump's trainer prices and skill gates (50 / 125 / 200; Artisan Skinning at level 35) under the genre's caps (75 / 150 / 225 / 300);
  « Oublier » is free and loses the skill.
  The zone's real resource nodes (its veins and herb bushes, from the dump's spawns, weighted like its monsters, drawn from sheets baked from the client's models) are steps of the outing for everyone, like chests, at the zone's real share of nodes against creatures;
  a gatherer meets more of the ones they can gather, in proportion to how many the zone really holds (a zone with none in reach gives none).
  The hero gathers one when they have its profession at its skill (the client's Lock table), one cast per use on the cast bar (the client's cast times: Mining 3.2 s, Herb Gathering 5 s), then a loot window with the node's real table (ore, stone, gems; herbs);
  else a partner of the group who can gathers it while the group waits (the materials are theirs);
  else nobody stops and the group walks on.
  A skinner skins a beast's corpse after its loot window (CMaNGOS's skill rule by level), a second loot window with the skinning table.
  Skill-ups follow CMaNGOS's rule (a point surely below the requirement + 25, then 75 %, 25 %, none at + 100; Mining and Skinning halved every 75 points); a partner's professions come from their name and level.
  The materials are junk: Classic's stacks in the bag, sold to the innkeeper at night at the vendor's price (crafting and the auction house come later).
  Gathering gives no XP.
  The grimoire's « Métiers » tab shows the skills; three achievements (Professional Journeyman, Expert and Classic Master) and two statistics count them.
- The hero wears a full paper doll (17 slots).
- Beside the 16-cell backpack, four bag slots, as in Classic: each bag worn adds its cells (the dump's, 4 to 18 in the world), so the hero carries more loot on a long outing before the bag is full.
  Bags drop as they always did (Red Leather Bag, Small Red Pouch…) and a few quests give one;
  the Town's general goods vendor (« Fournitures », his stall in the street) sells Classic's four, from the Small Brown Pouch (6 cells, 5 pa) to the Huge Brown Sack (12 cells, 10 po), bought by hand (the Town window opens once on his tab when a bigger bag becomes affordable).
  A bigger bag is worn at once with « Équiper les améliorations », even into a full bag, the one it replaces going to the innkeeper (the vendor takes it back on the spot); a bag is never taken off.
  Only plain bags are worn: soul bags and quivers stay junk.
  The bag window (B) shows the client's own container frame for each bag, stacked over the backpack.
  The bags worn show on the bottom bar's strip, right under the window (the window's own bag bar showed the same bags twice: removed on 2026-11-10, at the owner's request).
  An item stays in the cell it is in, and the player drags it to another (2026-11-11): onto an empty cell it moves, onto another item the two swap, onto a stack of the same item it tops the stack up.
  What is sold or used leaves a hole, which the next item picked up fills.
  Gear is dragged the same way between the bag and the character window: onto a slot of the doll (or anywhere on the character) to put it on, out to a bag cell to take it off, onto another finger to move a ring; a worn piece could not be taken off before.
  In a fight, armor stays as it is (2026-11-13, issue #67): a piece put on, taken off or moved by hand is refused with « Impossible de changer d’armure en combat. » (rings, trinkets, the neck, the back, the shirt and the tabard are armor, as in Classic), while weapons (the main hand, the off hand with a shield, the ranged slot) and bags change as always; with « Équiper les améliorations », an armor upgrade won in a fight waits in the bag and is worn when the fight ends, a weapon is worn at once.
- The hero has one active role, their spec (Sacré, Ombre, Vindicte…: the character sheet's), that values their items and takes their seat.
  The dungeon finder still lets them tick any role of their class, but a role that is not their spec plays worse (their gear gives them a share of its power, they play the seat's default rotation): strangers may inspect them, blame them in the chat and vote them out for the wrong role.
  The Town's class trainer changes the role for free (the role stays a separate choice: the finder's seat, the loot's weights), forgets the talents like Classic's respec (1 po, 5 po, then +5 po up to 50 po; the points are spent by hand in the talent window (N: a point a level from 10, hover a talent to read it, click to add a point, « Apprendre » to validate; the reset shows the points that come back), never automatically and never while away), and teaches the spells: a new hero knows only what the class starts with, each level opens new ranks at the trainer for a price (the dump's), bought by hand in the Town window or by the night's « Apprendre automatiquement », which buys them in order as far as the gold goes.
  The action bar is the hero's rotation: ten lines of the class in priority order, the spec's own until the player moves a line, empties a slot or swaps two; a role change brings the role's bar back.
- Loot is rolled with Need / Greed / Pass (by hand, or by a roll policy: fair or aggressive); group patience and reputation punish greedy rolls, and a clean, patient run earns the group's bonus.
  Reputation has five ranks with perks (rolls, prices, how strangers treat the hero) and drifts back to its middle with time.
- At 60, the 55-60 dungeons drop the spec's Dungeon Set (« Tenue de donjon », the class's 8 blues, or Scholomance's 5 leather Cadaverous for the feral druid, who doesn't Need Wildheart's intellect; tracked in the character window from 60, or once a piece is owned or wished; plus its « Compléments »: for each slot the set leaves empty, or where a 55-60 dungeon blue fits the spec strictly better than a set piece, Classic's own best blue, wished and farmed like a piece. The feral druid gains a head, shoulders and wrists; a slot with no such blue stays empty and is listed), and a real wishlist marks the items the hero is after: the finder stars the dungeons that drop them with the chance per run, the random dungeon may prefer them, the roll policies Need them.
- At 60 the zones are farmed for gold and reputation: a zone may belong to a reputation faction (Classic's ladder, Neutre to Exalté) whose kills raise it, like the quests that reward it, and whose emissary (as in Classic, it depends on the hero's side, and a hero has no standing at all with the other side's cities: Ashenvale is Darnassus' for the Alliance and Orgrimmar's for the Horde, the Barrens Ratchet's for the Alliance, Elwynn Forest nobody's for the Horde;
  the neutral factions, Argent Dawn or Booty Bay, are open to both, and a quest pays every faction it rewards that is open to the hero, the zone's or not) at the Town sells by rank (its tabard, the epic mount's discount) and takes materials for reputation.
  The reputation has three sources beyond the zone's kills: a dungeon's or raid's kills pay the dump's own values (Classic's `creature_onkill_reputation`: a full clear of Scholomance is ≈ 1 170 Argent Dawn, Stratholme's two wings ≈ 435 and ≈ 895, the Ruins of Ahn'Qiraj ≈ 1 700 Cenarion Circle), to the hero alone, each creature up to its rank cap (Classic's `MaxStanding`: a cap of Amical pays through Amical and stops at Honoré);
  the emissary's **remises de matériaux**, the repeatable quests of the dump (Dark Iron Ore, Fiery Core, Scourgestones, Twilight Texts, feathers for the Timbermaw…), handed in at the Town as often as the bags hold the items (« Remettre » once, « Tout » for as many as the bags allow);
  and the quests.
  A button at the head of the section (« Mettre de côté », off by default, per faction) keeps the materials of that faction's remises at the level cap (the innkeeper doesn't buy them back, a full bag doesn't throw them out, « Seulement l'utile » picks them up), the first three stacks of each, until the faction is Exalté;
  left off, they sell as before, so a hero only gives up that gold for a faction they chose to farm.
  A hero with Skinning also skins the corpses of dungeons and raids (Molten Core's give the Core Leather), and a clam opens by hand from the bag (« Ouvrir », the pearls).
  The blue item of the faction (a procedural one, Révéré) was removed (2026-11-08): it was invented, which the game doesn't do.
- **Naxxramas has a door** (2026-11-08): as in Classic, Honored with the Argent Dawn, then an attunement bought at its emissary (60 po at Honoré, 30 po at Révéré, free at Exalté: the quests 9121-9123), kept on the hero (`attuned`).
  Classic also asks items for it (Arcane Crystals, Nexus Crystals, Righteous Orbs); they are left out on purpose, the Nexus Crystal being disenchant-only and the game having no Auction House.
  The finder and the guild panel say what is missing (the rank, or where to pay); the other raids have no door of this kind.
  The Town's stables sell the mounts (level 40, +60 %; level 60, +100 %), the big gold goals, which speed the road, not the fights.
- **Molten Core, Blackwing Lair and Onyxia have a door** (2026-11-09, R5): Classic’s access quests, played with the hero’s own boss kills, no item to find and nothing to buy.
  Molten Core: Ambassador Flamelash (Blackrock Depths).
  Blackwing Lair: General Drakkisath (Upper Spire).
  Onyxia’s Lair: three bosses for the Alliance (General Angerforge and Golem Lord Argelmach in Blackrock Depths, Drakkisath), five for the Horde (Omokk, Voone and Wyrmthalak in the Lower Spire, Rend Blackhand and Drakkisath in the Upper).
  Each first kill that counts says « Harmonisation de … : 2/3. » in the chat, and the last « Tu es harmonisé à … ».
  The raid cards list every boss to kill, and a level-60 hero with a guild gets a line in the return summary pointing at the finder.
  Zul’Gurub and Ahn’Qiraj stay open at 60, Naxxramas keeps its Argent Dawn door.
  Classic’s key items (Core Fragment, Drakefire Amulet, Blackhand’s Command), escorts and scripted events are left out: they are not in the world or can’t be played.

## The guild calendar

With a guild, the guild window's third tab is « Calendrier » (it replaces « Raid »): the player picks a day up to 4 weeks ahead, plans a raid at an hour (weekly if wanted) and sees how many members will come (≈ 31 of 40 for a loyal guild, against ≈ 24 online at a random time). During the 3 h of the night (from 10 min before the hour, real time) the signed-up members are online; a gold chat line and a prompt offer « Lancer le raid », and nothing starts by itself. A night passed by costs nothing, shows as missed on the grid and is a line of the return summary. A click on the minimap's clock opens the calendar. An event gives no reward of its own; the weekly lockout is unchanged.

- **PvP rewards** (issue #243, 6 Dec 2026, the owner, 2026-12-04: « Classic's three layers, nothing invented, no currency of our own »): the **Intendant** tab, in every Town, sells for gold the rank gear the hero's class can wear (the world's `pvp.rankGoods`: Classic's tabard, insignia, cloak, neck, bracers and potions, blue set, epic set and weapons by rank, at the dump's price, no honor spent), each piece asking a **rank**, asked when buying and when putting it on (the **current** rank: a piece worn stays worn when the rank is lost, a copy in the bag waits for it back; a guild member never wears one).
  The same tab takes the **Marks of Honor** in the Marks' quests (three Marks of one battleground for reputation and money, as often as the bags hold them, « Remettre » / « Tout »), the Marks coming from the matches (3 for a win, 1 for a loss).
  The **emissary of the Arathi Highlands** sells the League of Arathor's (Alliance) or the Defilers' (Horde) goods by standing, Amical to Exalté, in a last « Champs de bataille » section. The PvP goods count among the gear peers, so a rank piece is read against dungeon blues like any other.
  Departures, each in `docs/design/decisions/zones-and-quests.md`: one quartermaster for the dump's five, in every Town; no vendor discount from Sergeant; the Marks of a full bag are left on the floor, never mailed; the holiday weekends' rates; the faction's rations and bandages are not sold; Warsong Gulch's reputation (35 a flag, `captureRep`, called by #242's rules) would buy nothing, the dump holding no goods for the two Warsong factions; no honor on the Marks' quests (the dump has none).
