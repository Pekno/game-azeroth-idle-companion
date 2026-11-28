# Achievements

Part of the design docs (docs/design.md).

## Decided

- An achievements window (Y, on the micro-menu's shield) built on retail's achievement frame and icons, since Classic has none, from the retail tables the owner exported (`Achievement-retail.csv`, `Achievement_Category-retail.csv`).
  28 Oct 2026 (v46).
  « use similar achievement that already exist in wow, reuse the proper UI interface/achievementframe and the proper icons interface/icons/achievement_xxxx, also have small achievement UI appear when you complete one, and a sparkle effect ».
  The window holds 138 achievements (1,450 points), 522 sub-zones and 25 statistics; the micro-menu button was greyed as « Hauts faits (bientôt) » since the loot window left (v45), see `ui-and-windows.md`.
- Titles and descriptions are in English like the quests, the window is in French.
  28 Oct 2026.
  The owner's choice over a frFR export of the table.
- Exploration uses the real sub-zones of each zone map (the client's tables), discovered by walking the zone's outings: one on the first step of each outing, then one every 3 steps (`CONFIG.explore.every`).
  28 Oct 2026.
  The owner's choice over « a finished outing in the zone » and « all its quests ».
  Measured: every zone is 100 % explored when the hero leaves it, so exploration achievements come with the climb; raising the setting would make them a goal of their own.
- A discovery gives no XP and no gold, so the climb is not touched.
  28 Oct 2026.
  WoW's discovery XP would be a genre rule to propose, not done.
- Elites and rares go to a Statistics tab and to rare achievements modelled on retail: one per zone (« <Zone> Rares ») and a pair per continent, Medium Rare and Bloody Rare (Eastern Kingdoms and Kalimdor).
  28 Oct 2026.
  The owner answered the proposal « Statistics only » by asking for achievements modelled on retail, then chose that shape.
- The tabs are the three of the owner's retail captures, with « Guilde » shown but greyed until there are guild achievements.
  28 Oct 2026.
- The list keeps the retail achievements that make sense in Classic (levels, gold picked up, mounts, tabard, number of quests, Loremaster, exploration, Classic's dungeons and raids, Exalted): retail descriptions that speak of Cataclysm are replaced by our world's boss (« Defeat Edwin VanCleef. »), « Explore Alterac Mountains » (Wrath) is restored, Onyxia, Zul'Gurub and Upper Blackrock Spire are worth 10 points as in Wrath (0 in retail, where they are feats of strength), and « Naxxramas (Level 60) » is created like « Onyxia's Lair (Level 60) ».
  28 Oct 2026.
  Choices of the session, for the owner to validate.
- The honorable victories of PvP are counted in achievements, awarded at once; gathering adds the three retail achievements Professional Journeyman, Expert and Classic Master to the General category.
  3 Nov 2026 (v78), 2 Nov 2026 (v61).
- Y is the key (WoW's), K stays inert; the toast sits above the windows; saves from before receive silently what they already fill, dated the day the game grants them (the first hour sent), as WoW did at 3.0; dates come from a `clock` command sent by the UI, the sim never reads the clock.
  28 Oct 2026.
- The window follows the client's look: the header is the two pieces of the texture on 768 px like Wrath's window; the rows are cards with the title band (`ui-achievement-title.png`), the date in orange and the tooltip border tinted gold or grey; the progress bars use the client's frame and the game's status bar (`TargetingFrame/UI-StatusBar`) tinted green; money shows with the bag's coins.
  28 Oct 2026.
  Fixes after the owner's remarks on the first version (the header, the statistics' background with two margins, the money without coins, rows without their date, bars that were not the client's); the tooltip border tint is Claude's reading of Wrath, for the owner to validate.

## Rejected

- Exploration by a finished outing in the zone, or by all its quests.
  Why: the real sub-zones of the zone map, discovered by walking. 28 Oct 2026.
- Statistics only for the elites and rares, or one pair of rare achievements for all of Azeroth, or only a pair per continent.
  Why: the owner wants rare achievements modelled on retail, one per zone plus a pair per continent. 28 Oct 2026.
- A frFR export of the achievements table.
  Why: titles and descriptions stay in English like the quests. 28 Oct 2026.
- An XP reward for a discovery.
  Why: the climb must not move. 28 Oct 2026.
