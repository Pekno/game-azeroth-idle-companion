# Audits

Part of the design docs (docs/design.md).

What the two audits of the game loop found, and where each finding stands at v124.
- **23 Oct. 2026** (« audit de la boucle de jeu et endgame »): the game at v14/v15, measured on the data pack, discussed with the owner in three passes and built in phases A to G and the endgame pillars (v16–v27).
- **8 Nov. 2026** (« audit de la boucle de jeu », read-only on commit `260433e`, MVP v108, updated on 10 Nov. for v110–v115): the loop at each scale, a resource register, a matrix of the systems, six gaps (G1–G6) and five recommendations (R1–R5).

Status words: **fixed** (with the version), **open** (with the GitHub issue on `Pekno/game-azeroth-idle-companion` when one exists), **superseded** (the premise changed).
Issue numbers come from `gh issue list` on 2026-11-12; « no issue yet » means none matches.
The audits' own measurements were taken on old code; the current numbers are in `balance.md`.

## Pace and the climb

- **The pace (23 Oct. #1): the 60 came in a weekend** once v14 put Classic's XP curve in (17.9 h solo). Fixed by v16 (the Poke'Catch pace, 51 h) and then **superseded**: v121 removed every XP multiplier and the report now reads the climb against Classic's `/played`, 117 h solo and 111 h with dungeons in the v124 ref. The « 53–60 h, front-loaded, ×2 speed at most » target is gone.
- **The XP share shrinks the numbers on screen (23 Oct. question)**: a level-59 monster gave ≈ 85 XP instead of 340 from level 20 on. **Fixed** in v121 (no `xp.share`; issue #26 closed). Quests are the answer Classic gave: issue #25 (the 51–60 quest shortage) closed with v120–v121.
- **The 41–60 desert (G2): 76 % of the climb waits 25–44 min between real rewards** (24 climbs at the real trainer price: median gap 2.3 min at 1–10, 24.9 at 41–50, 43.6 at 51–60, worst decile 112 and 167 min). **Partly fixed**: R4 (v113) plays a quarter of an absence in random dungeons and brings the 60 closer by 24–30 %, but the median gap between rewards did not move (≈ 13 min). The only written lead for the rhythm is character decisions (G3). No issue yet.
- **The 8 Nov. audit's measure was at v108**, before Classic's XP: its 51.2 h climb is long superseded.

## Gear, risk and the price of death

- **Gear is almost cosmetic (23 Oct. #2)**: **fixed**, the engine reads the real items (v56, `combat/stats.ts heroUnit`) after the gear gaps of v17. At 29, druid, 10 steps: 86.0 % of a level per 10 min in greens, 107.3 % in purples (8 Nov.). **Still open**: the choice of an item uses `level × quality × slot`, not its stats (a resistance or a hit never counts); related issue #8 (score weapons by DPS: the upgrade rule loses the Warrior 11 % and the Rogue 9 % in crafted gear).
- **Risk is free (23 Oct. #3)**: **partly fixed** (v18, v68). Death exists (7.75 deaths in 8 h at 29), but in gold it is nearly free: a death is 0.8 ordinary fight at 29 in greens (the v18 target was 4–5), repairs are ≈ 1 % of the gold over the climb. The audit calls it the consequence of Classic's durability (v68) and says not to raise repairs, because Classic's wear also removed the poverty spiral. No issue.
- **The note said 90 % of the 51–60 gold went to food and repairs**: wrong by the 8 Nov. audit (38.5 %); and v121 moved it to ≈ 59 % (see `balance.md`). The thinnest margin was found at 11–30 (80–85 % of the gross with spells bought), which the `climb` block now shows (`climb.sinks11-30.*`). **Fixed** by issue #3 (the 51–60 constraint is dropped, 11–30 is watched) and issue #95 (the climb's trainer bill is counted).
- **Hard gates**: the 23 Oct. decision « hard gates only where Classic has them: access quests and raid resistance tests » was never implemented, as the 8 Nov. audit found. **Fixed** for access quests: Naxxramas (v110), Molten Core, Blackwing Lair, Onyxia (v114). Resistance tests were not built; a guild in crafted and resistance gear still does not move Blackwing Lair, Ahn'Qiraj or Naxxramas, so they do not look like the cause of the walls (see Endgame).

## Loot ethics and the finder's reputation

- **Loot morality only punishes (23 Oct. #4)**: **partly fixed** by v20 (the group's bonus: 73.2 % of honest-roll runs against 37.1 % aggressive; ranks and discounts; a decay toward the middle). Two things remain: aggressive rolls win 6.9 % more items with no vote or exclusion (0 / 0 over 12 seeds), and the finder reputation ends higher in aggressive (60 → 59.3) than honest (60 → 52.9) in starting gear at level 18; in greens the sign flips (64.6). **Open**: issue #4. « Fiable » is never reached in an hour.
- **DKP spent three times** (found in play, not by the audit): fixed in v87.

## Guild, people and dungeons

- **The guild is a list (23 Oct. #5)**: **fixed** by v21 (friends, charter, tiers), v30 (life), v93 (real gear), v104–v106 (mastery, tags, renown, trial, evaluation) and v105 (the two-pane window). 34 level-60 members are recruited in 7–17 h of dungeons at 60; that speed feeds the 60 plateau (G1).
- **The dungeons all look alike (23 Oct. #6)**: **largely fixed** by v19 (28 real wings), v81 (real trash) and v104 (bosses cast). **Open**: at 60 the wishlist narrows the random dungeon to a single wing (a feral druid ran Scholomance 260 times of 260) and the Dungeon Set comes in ≈ 4 h (the ref reads 4.3 h with the wishlist, 30.5 h without). No issue yet.
- **The roster is a closed box**: nothing (gold, materials, items) passes from one hero to another, and PvP feeds nothing. **Open**, no issue yet for the roster; PvP is **decided** (world PvP and battlegrounds, to plan: issue #2).
- **Guild presence around the raid night (23 Oct. question)**: ≈ 60 % online on average, so a 40 guild has ≈ 24 online. **Decided** (11 Nov.): a guild calendar plans the raid and dungeon nights, built by the guild calendar (issue #7, the « Calendrier » tab: the signed-up members are online for the night). **Fixed** by this version (the dungeon night is deferred).

## Economy and sinks

- **Gold has nothing to buy (23 Oct. #7)**: **partly fixed** (the Town, the forge, the guild charter and tiers, the mounts, food and potions, bags; the registrar and emissary at 60). At 60 the dungeon loop nets ≈ 40 gold an hour, an epic mount comes in 15–25 h, and the only recurring sink left is training members (≈ 2,500–3,000 gold for 40 members). **Open**: issue #27 (more merchants and sinks); IdleCoin, bought with gold at the auction house (#18), and its addons (#38) are parked since 14 Nov 2026.
- **Materials had no outlet (G5 and the register)**: **fixed** by v110 (779 recipes in six crafts, faction recipes at the emissary, 53 repeatable material turn-ins, buffs, enchants). The turn-in keep-for-faction option is off by default because keeping materials for everyone cost 47 % of a 60's dungeon gold.
- **Gathering did not follow the skill (G5)**: Mining and Herbalism ended at 16–48 and 4–10 after 10–21 nodes in a whole climb; **fixed** in v112 (the zone's real node share): Mining 236 and Herbalism 53 at 60, the climb +2 %. Herbalism at 53 at 60 and Skinning behind are **kept** as Classic's data has them (10 Nov., issue #5, closed).
- **Zones and reputations collapse after the quests (G4)**: Eastern Plaguelands paid 54–61 gold an hour for 5 h and then 15–20 (7–12 net), Exalted only in ≈ 69 h. **Largely fixed** by v110 (the dump's death values in dungeons and raids, 53 turn-ins, recipes, buffs, shoulders, the Naxxramas door): Argent Dawn Exalted in 18.5 h by dungeons. **Open**: the zone path stays slow (Eastern Plaguelands 64.6 h, Timbermaw 57.3 h, extrapolated); the Thorium (169 h in the v124 ref, not 630 h) and Arcanite's 48 h are **kept** as Classic's gates (10 Nov., issue #6, closed).
- **The bag could not hold the loot, crafting had no crafters**: bags, v67; guild crafters are **built** (issue #2, the hero orders from members; the guild gearing itself is left to its own issue); the 20 pre-raid pieces that need Cured Rugged Hide get an auction house, **decided**, to plan (issue #10).
- **Honor kills and achievements pay nothing** (146 achievements, 1,530 points, no `reward` in the world): honorable kills **fixed** (they pay honor and a weekly rank, issue #239, `docs/sim/honor.md`; the rank's rewards, Marks of Honor, the battleground reputations and the rank gear are **built**, issue #243, `docs/sim/honor.md`); the achievements' rewards **open**, no issue yet.

## Character decisions

- **No character decision from 10 to 60 (G3)**: no talent trees, only a fixed share per level (see `history.md`); equipment is picked without reading stats. **Fixed** on 13 Nov 2026 for the talents: Classic's real trees, picked by the player (issue #1); **decided** (10 Nov.): Classic's item level for upgrades with a stricter need (issue #8), specializations stay free (issue #9, closed). Classic's data exists for talents (`Talent.csv`, `TalentTab.csv`, `NumTalentsAtLevel.csv`, the dump's spell ranks, the client's talent frame). The audit judges it the biggest missing decision and the heaviest balancing job: it recommended doing it after R1–R3, as a plan of its own.
- **The vision's « 1 point per level from 10 »** was replaced by a fixed share (`applyTalents`) until the real trees removed it (13 Nov 2026); the class master's « Oublier tes talents » is now the talents' reset.

## The level-60 endgame

- **The 60 plateau (G1)**: a hero chaining dungeons at 60 reaches ≈ 1,200 gear score in ≈ 10 h, then gains 3 % in 45 h while winning ≈ 13 blues an hour; the raid fills 50 min a week (0.79 purples a week for the hero). **Attacked, then measured (2026-11-30, issue #26, 6 seeds × 60 h on the damage build)**: gear score 654 → 933 after 10 h → 1,156 at 60 h (+24 % from 10 h to 60 h, no plateau inside 60 h), 4.7 blues an hour, 4.2 purples a week, 1.6 runs an hour. Access quests (v114), pre-raid recipes, buffs and enchants (v110) stay the levers; the setup differs from v108's, so compare the shape. **Open, for the owner (finding, not tuned):** level-60 dungeons in a full doll of greens read 2.13 wipes a run and 33 % of groups giving up at the usual skill (v129: 0.33 and 17 % per the issue), a wall the real talents did not leave; nothing monster-side was moved.
- **The raid walls**: Baron Geddon's was a rotation bug (fixed in v94); the others (Blackwing Lair, Ahn'Qiraj, Naxxramas) stay, **kept** by the owner on 6 Nov.; the 8 Nov. audit measured that gear and resistances do not remove them. **Decided** (10 Nov.): guildmates run dungeons for their best-in-slot pieces to get further (issue #14). **Built** at 60 (issue #4): groups of five farm the dungeon with the most upgrades, Need by a roll; the walls stay (blue gear is the recommended tier, purples are the raid's).
- **Raid wipes (23 Oct. question)**: 2.3 a week before the first clear against 1–2 aimed. **Superseded** by the v81–v94 combat and the later numbers (0.28 a week for a full guild at Molten Core in the v124 ref).
- **Drakkisath blocks Blackwing Lair and Onyxia (v114)**: new in the audit's update. **Kept** (10 Nov.): a regular guild gets there, not random groups (issue #12, closed).
- **The collections pace**: a zone's collection in ≈ 1.5 h at 60 (≈ 11.6 h in the v124 ref), the long goal being the 38 zones. **Decided** (11 Nov.): other players sometimes kill a rare before the hero comes (issue #31).
- **Offline dungeons (23 Oct. question; R4)**: **fixed** in v113 (25 % of the absence, real runs, never a raid; a planned raid night is the exception since #235). Its side effects are **decided** (10 Nov.): offline gold as online, the share of dungeons by the player's own habit (issue #11).
- **The 40-man raid screen and automatic composition**: **decided** (11 Nov.), Classic's rosters (issue #21).

## Session, absence and the return

- **Settings not saved, no catch-up, manual travel (23 Oct. #8)**: **fixed** (saved settings, the 8 h catch-up of v27, auto-travel in v16).
- **The return from absence ends on a single « Continuer » (G6)**: **fixed** by R1 (v111, « À faire maintenant », at most four goals with a button); the summary also counts dungeons played and rolls passed (v113) and shows the nearest raid door (v114).
- **Absences beyond 8 h** (23 Oct. question): the cap stays 8 h per return. No issue.
- **The shop's 8 s timer** costs an absent player ≈ 10 % of the pace: not an audit finding but its follow-up; **kept** (11 Nov., issue #28, closed).

## What the 8 Nov. audit said the notes got wrong

Each of these was corrected in the notes at the time; they matter because they were quoted as truths.
- « 51–60: food and repairs ≈ 90 % of the gold »: 38.5 % on 8 Nov., ≈ 59 % in the v124 ref (Classic's coin).
- « Exalted in 16.9–19.6 h »: the old `rep` block extrapolated 3 h of quests; measured on 40 h it is ≈ 69 h in a zone, 18.5 h by dungeons since v110.
- « 8 of 8 Dungeon Set in 16.3 h »: 4.2 h at 8 Nov., 4.3 h in the v124 ref.
- « Hard gates only where Classic had them »: not implemented until v110/v114.
- « Offline dungeons at a reduced yield »: not built until v113.
- « 1 talent point per level from 10 »: a fixed share from the beginning until 13 Nov 2026; built since (issue #1).
- « No invented items »: the emissary's blue was procedural, named after the faction; removed in v110 with the faction potion (decided 9 Nov.).

## The recommendations

| Rec | Version | Outcome |
|---|---|---|
| R1 « À faire maintenant » | v111 (9 Nov.) | Built; a goal in Town enters by the hearthstone and opens the right tab; no balance effect |
| R2 nodes that follow the profession | v112 (9 Nov.) | Built differently, at the owner's request: the zone's real node share for everyone, one more draw per 15 gatherable nodes for a gatherer |
| R3 favors to the emissary | v110 (8–9 Nov.) | Built larger: 53 material turn-ins, keep-for-faction off by default, death values, six crafts, buffs, enchants, the Naxxramas door |
| R4 dungeons while away | v113 (9 Nov.) | Built as proposed: 25 % of the time, real runs, the player's roll rules, an option on by default, never a raid (but a planned raid night, #235) |
| R5 the raids' doors | v114 (10 Nov.) | Built: the audit's reading of quest 7848 was corrected (only the Molten Core windows); Molten Core opens on Ambassador Flamelash, Onyxia on each side's real bosses, Blackwing Lair on Drakkisath |

## The audit's questions to the owner (section 7)

| # | Question | State |
|---|---|---|
| 1 | What should remain between 60 and the raid? | Decided: access quests (v114); resistance not built |
| 2 | How far should crafting go? | Decided: six crafts at once (v110), not Alchemy alone |
| 3 | Real talents? | Built (decided 10 Nov., designed and built 13 Nov.); issue #1 |
| 4 | Keep the Blackwing Lair, Ahn'Qiraj and Naxxramas walls? | Kept (6 Nov.); passed by guildmates' best-in-slot dungeon runs (10 Nov.); issue #14 |
| 5 | The emissary's procedural blue | Decided: removed (v110) |
| 6 | Exalted at ≈ 69 h? | Decided: shortened by dungeons rather than kept (v110) |
| 7 | Should PvP pay anything? | Decided: yes, world PvP and battlegrounds, to plan (10 Nov.); designed on 4 Dec. as issue #1 and its sub-issues #237 to #245 |
| 8 | Drop the thin-margin constraint of 51–60? | Decided: dropped, Classic's numbers (10 Nov.); issue #3 |
| 9 | Does honest rolling lower the finder reputation? | Decided: verify first, then make computer-run characters ninja-loot less (10 Nov.); issue #4 |

## Ideas set aside during the 23 Oct. audit

Still held; do not reintroduce without flagging:
- an item-level wall to enter a zone (soft gates instead);
- rerolls on a guild of the account, a Hardcore mode (the roster of heroes of v75 is a separate feature);
- content for the original pack (zones 32–60, dungeons): the original pack was deleted in v32.
