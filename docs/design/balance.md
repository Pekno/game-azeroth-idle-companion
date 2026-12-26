# Balance

Part of the design docs (docs/design.md).

How to read the game's numbers: what the balance aims at, what it is judged against, the reference measurements as of v124, how each is produced and what counts as a change.
The numbers themselves live in `src/sim/config/*.ts` (the code is the truth for what is implemented); the intent and the decisions come from the owner's MVP note, and where they differ this page says so.
Hours are game time at ×1, unless a line says « real ».

## The rule: Classic's numbers, no invented gates

The cardinal rule (the owner, 2026-11-07, « as the cardinal rule we try to align with WOW CLASSIC as much as possible, so tune to 1 »):
- The sim uses Classic's own formulas and the dump's own values: the XP of `MaNGOS::XP::Gain`, the stacking rules of the CMaNGOS core, the monsters' own spell lists, Classic's durability, Classic's reputation scale.
- A multiplier or a gate that Classic does not have is removed, not tuned: `spellK` went back to 1 (v108), then `xp.share`, `coins.share`, `loot.gearShare`, the rare's ×1.5, the per-objective factor, the random dungeon's bonus and the dungeon XP fractions were removed (v121, 2026-11-12).
- **Class leftovers (issue #12, 2026-11-30):** Classic's rules built, no number tuned: Rend in the warrior's DPS builds (Cleave drops to the 11th line), the solo warlock's Drain Life, the wands' schools, the melee DPS shaman. The climb and dungeon moves they cause are measured by the batch gate (`notes.md` `## Measured`), not tuned away; the rogue's poison (+26 to 31 %) and the mage and shaman review wait for #1's talent trees.
- **There is no target pace.** `scale.climb` no longer sets a target; it only paces guild members' climbs. The balance report reads the climb against Classic's `/played` to 60 (`CLASSIC_REF` in `tools/balance/lib.ts`):
  - 100–120 h for the most efficient players, 145–190 h on average, 240–336 h for a new player;
  - the level reached at half the hours: 42–44.
  - No source gives the pace band by band, so only the total and the halfway level are compared.
- The earlier targets (« 53–60 h, front-loaded », the 21 % XP share, ×2 speed at most) belong to the 23 Oct. audit and v16; v121 replaced them. The note's older sections still quote them; read them as history.
- Soft gates only where Classic has them: the recommended gear on the world map, social refusals in the finder; hard gates only for access quests and the lockouts.

## Reference measurements (newest ref: v124, 2026-11-12)

The numbers below are pulled from `balance/refs/124-5656447-full.json` (the full report at commit `5656447`, 12 seeds, climbs 8 seeds, world hash `22035917…`) unless marked « from the note ».
It was taken after v122, so it includes Classic's XP and the stacking rules; v123 and v124 changed no game number.

### The climb to 60

| Measure | Ref v124 | The note (v121, 2026-11-12) |
|---|---|---|
| A new hero's climb, solo, simulated (`climb.simH`) | 117.1 h (sd 8.4, 8 seeds, 107.3–136.0), all reach 60 | 120.0 h (107.3–137.7) |
| The same hero queuing for random dungeons (`climb.simDungeonsH`) | 110.9 h (sd 2.8, 107.9–115.8) | 115.5 h (111.7–118.9) |
| At the zones' rates (`climb.zonesH`) | 139.6 h | 139.6 h |
| Level reached at half the hours (`climb.halfwayLevel.sim`) | 44.5 | 45.3 (Classic: 42–44) |
| With the first mount bought at the stables (`climb.mount.hours`) | 118.6 h, bought at level 42.9, gain 1.3 % | from the note's v110 era only |

- Read against Classic: the solo climb sits at the top of the « most efficient » band (100–120 h), well under the average player (145–190 h).
  The difference between the two refs (117 vs 120 h) is the v122 stacking (+13–15 % warrior DPS) and the seeds' noise; the climb's sd is ≈ 7 % of its mean.
- Minutes per level by ten levels, solo (`climb.bracket.<a>-<b>.sim`): 14.0 / 43.4 / 78.8 / 150.0 / 185.2 / 257.2 (1–10 … 51–60). The note's v121 line: 14.0 / 41.3 / 73.5 / 147.9 / 190.3 / 281.5.
- Where the XP comes from: the quests' share of the XP by bracket is 45 / 46 / 39 / 23 / 38 / 31 %, with 16.3 / 11.2 / 8.2 / 3.5 / 4.8 / 3.3 quests an hour (`questXpShare`, `questsH`).
- The dungeon climb does no quest from 11 on: its pilot chains 6–10 runs an hour, which give 99.8–100 % of its XP (`dungeonXpShare`, `runsH`).
- The climb is capped at `CLIMB_CAP_H` = 300 h; before v121 three seeds in eight stayed at level 50 up to the old cap, ruined by repairs, because one elite quest was retaken and abandoned 120–164 times a seed (fixed in v121 by the « too strong for you alone » wait and the level-gated retake).
- **The walk between two pulls (#105, 15 Nov 2026)** is Classic's: 40 yards (the dump's median spacing between spawns of the same creature, over the 39 zones) at 7 yards a second, 5.7 s on foot instead of 0.7 s, and the way home on foot walks back the road walked out (#42).
  Measured on the climb block against v138's code (8 climb seeds): the solo climb 174.6 → 217.8 h (+24.7 %), with dungeons 135.3 → 159.7 h (+18.0 %), at the zones' rates 159.9 → 183.6 h; the first mount's gain 0.6 → 4.1 % of the climb, bought at level 44.3 in both. Nothing was shortened to make up for it. v138's 174.6 h is already above this ref's 117 h (the real talent trees, #1 and #129): the next full ref holds both.
- Those climbs are one pilot, never a player: it waits out every loot window, never plays the finder in the plain climb, and recruits everyone. They bracket the real pace, they do not predict it.

### Fights

- v16 set fights to lengthen ×4 by level 60 (≈ 25 s, as in Classic); since v56 the length comes from the real engine, and the ref reads: the single-target time to kill of a green-geared Warrior is 10.4 s at level 1, 25.4 s at 29 and 36.0 s at 58 (`combat.<level>.Guerrier.ttk`); the Mage 4.4 / 19.5 / 14.9 s.
- A dungeon boss fight at 60 lasts 24–25 s in greens and blues (`dj.60.green.fightS` 25.4, `.blue.fightS` 24.4), which is the « ≈ 25 s like in WoW » of v16; the hero's share of the group's damage is 22–25 %.
- Deaths an hour of zone play at 29 in greens: Warrior 2, Mage 4; at 1 none (`combat.<level>.<class>.deathsH`). The shares of fights won are 1.0 everywhere.
- **The estimate's race (30 Nov 2026, issue #35).** The threat race runs at the monster's mean damage, one pace: a three-pace average (0.7 / 1 / 1.3) was tried and dropped as a fitted constant. Level 18 against the Brainwashed Noble: est 114, engine 69 of 580; level 14 stays a known gap (est 209, engine 105 of 478), docs/sim/combat-estimate.md.
- **Talents (13 Nov 2026, issue #1).** The numbers above are the v124 ref's, measured when every hero and teammate had a flat share of talents by level (+45 % damage, +25 % life, −10 % damage taken at 60). The share is gone and the real trees stand in its place, with no multiplier to make up the difference: a class's numbers are now read **with a build** (the report's heroes follow variant 0 of their class and role, `--build` picks another; the hunter and the warlock fight with their pet in the `combat` block, as in the zone), and a build is read against no talent at all in the `builds` block (`builds.<level>.<class>.<role>.<variant|none>.*`).
  A ref pinned before that date cannot be compared with a run after it on the class blocks (`combat`, `class-gear`, `zone-class`, `pvp`, the dungeons' hero share, the climb's hours): the next full ref is the first of the talents.

### The economy: the margin by level band

Supplies + repairs as a share of the gold earned (`climb.bracket.<a>-<b>.sinks`, solo simulated climb): 59.7 / 70.2 / 60.3 / 58.5 / 67.1 / 59.1 % at 1–10 … 51–60, with gold earned an hour (copper): 4,578 / 14,475 / 30,804 / 56,567 / 98,593 / 136,859.
- The note says 57–68 % per bracket at v121 (« from the note »); the ref agrees within a few points.
- **History of the margin, because three numbers circulate:**
  - ≈ 90 % of the 51–60 gold went to food and repairs before v68 (memory of 2 Nov.): Classic's per-hit durability (v68) ended that; the 8 Nov. audit measured 38.5 %.
  - 37 % at 31–40 and 24.5 % at 51–60 in v120, because `coins.share` multiplied the monsters' coin by 3–4.7.
  - 57–70 % from v121 (Classic's coin, no multiplier) and still today: this is the thin margin, now spread over every band rather than concentrated in the 50s. No seed ran out of gold in the v121 and v124 climbs.
  - The 8 Nov. audit also found the *thinnest* margin at levels 11–30 (80–85 % of the gross once spells are bought). The « food + repairs ≈ 90 % at 51–60 » constraint is dropped (issue #3: the economy follows Classic's numbers, it is read, not tuned to a margin); the `climb` block now shows what levels 11–30 spend on food, repairs and the class trainer as shares of their gold (`climb.sinks11-30.*`, and `climb.bracket.<a>-<b>.sinks.food|repairs|trainer` per bracket). There is no target.
- Provisions ate 62–83 % of the gold of zones 1–30 at v56 (real mana, real life lost); the cost of meals (`mealK`) was the owner's open question until 16 Nov 2026 (issue #66: `mealK` 1, Classic's eating time; the potions are the Town merchant's since issue #27 and are counted in the supplies' share of the climb, the bags the night buys in its `sinks.bags`: the climb is measured with both, `docs/design/decisions/economy.md`).
- Dungeon gold: level 18, 30,215 copper an hour at 6.25 runs an hour; level 60 in a green doll, 433,637 copper an hour at 5.7 runs an hour with 2,145 copper of repairs a run (`dj.<level>.goldH`, `.runsH`, `.repairsPerRun`).

### Dungeons

- Level 18: 6.25 runs an hour, 0.96 wipes a run, 0.26 runs given up, 339 XP a minute (`dj.18.*`); level 60 in greens: 5.7 runs an hour, 0.64 wipes a run, 0.17 given up.
- A run's XP per member since v121 (everyone gains the XP of the monsters the group really killed, a node counting up to 36): Ragefire Chasm at 14, 11,014 → 1,996; Deadmines at 20, 11,730 → 3,047; Blackrock Depths at 52, 100,019 → 8,399 (from the note).
- The Dungeon Set: 8 of 8 pieces in 4.3 h with the wishlist on (`set.wish.hours`), 30.5 h without (`set.nowish.hours`), a 7.1 × slowdown. The 23 Oct. audit's « 16.3 h » is superseded.
- The dungeon blocks carry a skill band (strangers at mastery 30 and 75) beside the usual 50, and the fair and aggressive roll policies; see `docs/commands/balance.md`.
- `dungeon.incidents.patrol.reach` is 10 yd: the importer's default step radius (`dungeonMap.assist`, CMaNGOS's assistance radius), chosen to fit the 6 s join timer; it is not a Classic value (Classic's base aggro radius is ≈ 20 yd, to read before raising it). The world keeps each fight within 30 yd of a path, so reach can move up to 30 without a re-import; only reach may be tuned for the patrols (issue #37).

### Raids: which are easy, which are walls

**A skilled guild beside the average one (2026-11-25).** The `bosses` and `routes` blocks play each raid twice in the same tier gear: the average guild (Maîtrise 50, the keys as before) and a skilled one (every member at Maîtrise 80, `SKILLED_GUILD`, new `…Skilled` keys). Naxxramas is judged by whether the skilled guild passes in Ahn'Qiraj's gear while the average one stays walled, as Classic's did; the hero stays as it was. The `raid` block keeps its own noob (30) and skilled (75) guilds.

**The JcJ Maîtrise's two numbers (2026-12-04, #238, invented, not Classic's).** `mastery.growth.pvpFight` 0.1 (a PvP fight at JcJ 50 teaches what a dungeon boss's 0.15 does, less) and `guild.audit.pvpFight` 10 (10 fights beside a member to know their JcJ). They rest on about 1.5 PvP steps an hour at levels 31-60 (`config/pvp.ts`; none under 10, at home, in a dungeon or a raid): the hero gains about 0.1-0.15 point an hour, a companion's JcJ is known after about 7 hours of those fights, slowly on purpose. The road's PvP now fights on JcJ values, so the share of steps won (40-58 %, reference) may dip a little; it is recorded by the cut's full report (`pvp.climb.pvpMastery` beside it), no `CONFIG.pvp` number moved.

**Firemaw's tank swap (2026-12-04, #76).** `raid.firemaw` is `swapAt: 5`, `tanks: 3`: three tanks take turns, handing Firemaw over at 5 Flame Buffet stacks, and three tanks resting 5 s per stack outlast the aura's duration (test `boss-firemaw.test.ts`). The `bosses` block measured 5/3, 3/3, 3/4 and 4/4: none moved Firemaw's wins (0/5 at mastery 50, skilled 1/5 or 0/5), smaller thresholds only lengthened the fight (+10 to +25 %), and the other Blackwing Lair bosses and Molten Core did not move. The wall left is probably the raid's own stacks (the area reaches the damage dealers and healers), which a tank swap does not answer; no fight log was read, so the cause is unverified; line of sight is not built.

**The guild's kind (2026-12-04, #244, invented, none of them Classic's).** `guild.renown.kind.floor` 0.5 (a fully JcJ guild earns half at raids and dungeons, a fully JcE one half at battlegrounds), `bgWin` 10 (a dungeon's number), `bgSeats` 4 (the dungeon's seats), the word cuts 1/3 and 2/3: the owner's decision picks, measured in the `guild` and `bg` blocks and left to him.

**Renommée by the member present (2026-12-14, #367).** Dungeon 2.5, raid boss 0.4 and raid clear 2 a titularised member present (the hero included), a battleground won `bgWinPer` 0.20 × (`bgSeats` + 1 at least), no rounding after the kind factor (#384: the guild's total is kept to the hundredth, the whole part shown). `bgWinPer` is set by one rule from the `bg` block (16 seeds a unit, the block's 4 raised for the run, not committed, a guild of 20 at 60): `bgWinPer_new = bgWinPer × T / mean(AB_jcj, WSG_jcj)` (the rate times the target over what that rate measured), `T` the JcE guild's random dungeons, rounded to 0.05. #367 started at 0.5 and got 0.15; read again on 16 seeds after #384 removed the rounding: 0.15 × 3.70 / 3.12 = 0.178, rounds to 0.20, so `bgWinPer` is 0.20 (measured at 0.15: AB 4.20, WSG 2.04 an hour, ratio 2.06). Renommée an hour, before #384:

| Guild kind | Base: dungeons · AB · WSG | At 0.5: dungeons · AB · WSG | At 0.15: dungeons · AB · WSG |
|---|---|---|---|
| JcE | 3.5 · 0.0 · 0.2 | 3.7 · 0.0 · 0.1 | 3.7 · 0.0 · 0.0 |
| hybrid | 3.7 · 6.7 · 2.4 | 3.9 · 5.4 · 1.4 | 3.9 · 1.3 · 0.5 |
| JcJ | 1.1 · 17.7 · 14.5 | 1.3 · 14.2 · 7.3 | 1.3 · 3.5 · 2.9 |

A JcJ guild's battlegrounds (AB 3.5, WSG 2.9) sit within ±30 % of a JcE guild's dungeons (3.7). A JcE guild's Warsong Gulch (won 2 % of the time) pays about 0 at any rate: recorded, not tuned. Ranks (100 / 400 / 1200 / 3000) left as they are: at 3.7 an hour (own play, queue and road included) « Respectée » comes after about 108 h and « Illustre » after about 810 h for a JcE guild, about 3.5 + 1.3 an hour for a JcJ one, so no kind reaches « Illustre » in under 40 h and none misses « Respectée ». The `guild` block's own 3 h at level 18 earns 0.0 an hour (a level-18 guild, no rank in 3 h), as before.

**Gear of the raid measures (2026-11-25).** The report dresses each raid's guild at the gear of a guild progressing through them, not in blues everywhere (Blackwing Lair, Ahn'Qiraj and Naxxramas were walls by construction in blues: a warrior ≈ 1,300 attack power, a mage ≈ 140 spell power): `tools/balance/tier-gear.ts`, rule and share in `docs/commands/balance.md`; the numbers below were measured in blues. `--raidGear blues` gives the old measure. **Share per stage and enchants (2026-11-28, #260):** a tier raid's share of slots in tier loot rises from 70 % entering it to 100 % at its last boss, and members at 60 wear the best plain enchant of the world's Enchanting recipes per slot (Classic raiders enchanted); `--raidGear flat` gives the measure before (70 % at every stage, no enchant).

**Naxxramas wing by wing (2026-11-25).** Naxxramas's bosses are measured as Classic's guilds geared through it, not all in Ahn'Qiraj's gear (seven bosses won nothing even skilled): each in Ahn'Qiraj's gear plus the loot of its wing's earlier bosses and of the wings cleared before (Arachnid and Plague, Military, Construct, Frostwyrm Lair); the route runs in the last stage's. The tier 3 pieces are the world's exchanges (#259: each Desecrated token drops from the wing's bosses and is turned into its class's piece at the Argent Dawn), worn at each stage from the tokens of the bosses killed before it. Rule and table: `docs/commands/balance.md`, decision in `docs/design/decisions/raids-and-endgame.md`.

Bosses down a week by a full guild (40 members at 0.9–1.1 × the recommended gear, always online, DKP), 6 weeks of 2 h, the other raids below were measured after the raid walls' fixes (2026-11-15, issue #14; the per-boss table and the v138 numbers are in that version's pull request), Molten Core and Onyxia again on 2026-11-27:
- **Molten Core and Onyxia's Lair, measured on 2026-11-27 (issue #149, commit `07e50342` of `feat/raids`)** in the tier gear (dungeon blues, `--raidGear tier`), after the creatures' immunities and the raid walls' rounds of 24-25 Nov (`npm run balance -- --blocks raid,bosses`, 12 seeds, 6 weeks of 2 h; Molten Core has 10 bosses now, not 9):
  - **Full guild:** 10.0 of 10 bosses a week, first clear in week 1.0 (12 of 12 seeds), 0.1 wipes a week (Garr 0.04, Majordomo Executus 0.03).
  - **Skilled guild (mastery 75):** 10.0 of 10, first clear in week 1.0 (12 of 12), no wipe.
  - **Half guild** (20 members, strangers for the rest): 7.3 of 10 a week, first clear at 3.1 weeks on 10 seeds of 12, 1.7 wipes a week (Garr 1.10, Majordomo 0.61).
  - **Noob guild (mastery 30):** 6.1 of 10 a week, first clear at 4.8 weeks on 9 seeds of 12, 2.3 wipes a week; it stops at **Garr** (1.58 wipes) and **Majordomo Executus** (0.72), every other boss under 0.02.
  - **Onyxia's Lair**, full guild: 1.0 boss a week, killed in week 1 on 12 of 12 seeds, no wipe.
  - **`bosses` block** (5 fights each, mastery 50, then skilled 80): Ragnaros won 5/5 (168 s, 2.7 casts a minute; skilled 5/5, 127 s), Onyxia 5/5 (176 s, 19.7 casts a minute; skilled 5/5, 130 s), Baron Geddon 5/5 (83 s, 2.9), Magmadar 5/5 (123 s, 4.8), Garr 4/5 (193 s, 5.6; skilled 5/5), Majordomo Executus **0/5** (113 s, 4.3; skilled 5/5).
  - The immunities (v137) had made Molten Core 7.1 of 9 and never cleared (#149): the walls at Onyxia, Magmadar and Ragnaros were the creatures' melee counting their attack power twice and Magma Blast cast at a raid in melee reach, both fixed in v141 (8.9 of 9, first clear at 1.1 weeks; noob guild 5.5 and 4.8 weeks on 10 seeds of 12; skilled 9.0 and 1.0). After the rounds of 24-25 Nov a full guild of average skill clears Molten Core and Onyxia in the first week: the wall the issue measured (7 of 9, Onyxia and Ragnaros out of reach) is gone, and what is left of it is the weak guild's (Garr, Majordomo Executus).
  - Kept as Classic's wall (#149, 2026-11-27): a guild of average skill clears it, a weak one stops early; the noob guild's number is recorded, not a target.
- **Zul'Gurub** 5.6 bosses a week, cleared on half the seeds.
- **Temple of Ahn'Qiraj** 5 bosses of 12 a week; fought one by one, Princess Huhuran, the Twin Emperors, Viscidus and Ouro are never won.
- **Walls**: Blackwing Lair 1 boss a week (fought one by one, Vaelastrasz is won, Broodlord, Chromaggus and Nefarian are not), Ruins of Ahn'Qiraj 1.25 (General Rajaxx, fought alone, is no longer won: his Thundercrash takes half of each life, as scripted), Naxxramas 0.
  What still stops the guild is listed on issue #14: whole-encounter mechanics the fight does not play (#158), the missing Four Horsemen (#157), and Naxxramas's own gear walls (Thaddius asks ≈ 18.5k raid damage a second, Patchwerk ≈ 9.5k, against a ≈ 7.3k ceiling; frost resistance for Sapphiron and Kel'Thuzad), kept as Classic had them.
- No number was tuned to get there (#73): every move is a rule the fight played differently from CMaNGOS (`docs/design/decisions/combat.md`).
- **The guild's farming runs (`guild.own.farm.mates` 4, issue #4).** At level 60 an own run takes up to 4 idle level-60 members besides its leader: a full group of five, as a guild farming its gear ran in Classic (below 60, `own.mates` stays 2). The number is a group's size, not a fitted constant; nothing was tuned to move the `guild` block's farm metrics (`guild.farm.*`), which are reported as they come.
- Stacking (v122) moved Molten Core 8.8 → 9.0 (full guild) and 7.1 → 8.2 (noob guild) and left BWL, AQ and Naxxramas at 1 / 1 / 0, because the bosses' stacking spells (Mortal Wound ×10, Flame Buffet ×50…) were already read from the import (from the note).
- Blackwing Lair and Onyxia sit behind Drakkisath (v114): unknown players in greens never killed him in ≈ 944 runs, 4 heroes in 6 in blues did in under 6 h (from the note, 10 Nov.); issue #12.
- The level-60 plateau, re-measured on 2026-11-30 (issue #26, `npm run balance -- --blocks plateau`, 6 seeds × 60 h, a Druide on its damage build in a full doll of greens with 150 g, random dungeons and the weekly raid as its own spec): gear score 654 → 933 after 10 h → 1,156 at 60 h, 4.7 blues an hour, 4.2 purples a week, 1.6 runs an hour, 1.0 wipes a run. Against the v108 audit (705 → ≈ 1,200 in ≈ 10 h, +3 % in 45 h, ≈ 13 blues an hour, 0.79 purples a week) the hero now climbs slower (+24 % between 10 h and 60 h, so no plateau inside 60 h), wins fewer blues and more purples. The two measures differ in setup (the block's own pilot, not the v108 run): read the shape, not the digits.

### The offline catch-up

- An 8 h absence at level 29 in greens gives 4.3 levels, 215,379 XP, 12.7 deaths and 27 quests, identical to playing the same save and seed live (`offline.away.*` = `offline.live.*`, 12 seeds of 12 equal: it is the same sim).
- Throughput: 3.2 hours of game time a real second, an 8 h catch-up in 2.5 s, a new hero's 8 h at 2.4 h/s (`offline.throughput`, `.catchUpMs`, `.fresh8h`); the note's v121 line says 1.5–2 s, a faster machine's.
- The random dungeons of an absence (v113, `offline.dungeons.share` 0.25, never a raid except a planned raid night, #235, the player's roll rules; `offline.capMs` 8 h): at 29, 5.1 levels against 4.5 with the zone alone and 21 runs; at 45, 2.0 against 1.4 and 16 runs; at 58, 1.9 against 1.7 and 15 runs (`offline.run.<level>.0.25.fair` against `.zone`).
- The raid night in absence (#235, measured by the `calendar` block, 12 seeds, Molten Core): 9.4 bosses down away against 8.8 present, 0.4 wipes against 0.7, 24.1 s of CPU for the catch-up against the 10 s `awayBarMs` bar (reported, not tuned; the owner kept the real run over the bar, 2026-12-13).
- Net gold of the absence goes up with them: at 45, 464,746 against 7,776 copper; at 58, 2.37 million against 588,311. This is the « × 3–6 gold with no new sink » of issue #11.
  Checked on 3 seeds of a level-45 hero (gold sources and sinks of an 8 h absence): offline is the live sim (same seed and save, same figures), so there is no offline-only gold. The zone alone earns ≈ 685,000 copper (≈ 570,000 of it from selling the loot, ≈ 93,000 in coins) and spends ≈ 676,000 on supplies: it nets ≈ 0, so any extra income multiplies the net.
  With a quarter of the time in dungeons the hero earns ≈ 960,000 (coins ≈ 206,000, sales ≈ 850,000) against ≈ 708,000 of supplies, and nets ≈ 238,000: a dungeon hour pays ≈ 2.8 zone hours of gold, and costs ≈ 1/8 of a zone hour in food and drink (a full 8 h in dungeons spends ≈ 87,000), because the run has no eating between packs yet (the dungeon-runs work).
  Nothing was scaled down; the share of dungeons now follows the player's own online habit (`sim/habit.ts`), so the absence earns what that player's online play earns.
- Measured at v113 from level 41: the 60 in 19.9–21.4 h instead of 28.3 h, the median gap between real rewards unchanged (≈ 13 min) (from the note).

### Provisions: which tier

The inn sells six tiers of food and drink (`docs/sim/outing.md`); the default is « Toujours la meilleure », so the absent player is never stuck on stale bread.
The `meals` block runs a Druid in a full doll of greens of its level, solo, 30 min, 12 seeds, each tier carried in turn (ref v124):
- Level 15, Darkshore: the Tough Hunk of Bread gives 80 % of the best tier's XP for 3.4 % of the gold earned (a meal 9.6 s), Freshly Baked Bread 89 % for 16.9 %, Moist Cornbread (the best) 100 % for 58.2 % (meals 4.4 s).
- Level 45, Stranglethorn Vale: the cheap bread 92 % of the XP for 2.3 % of the gold, up to Homemade Cherry Pie 100 % for 69.1 % of the gold; Soft Banana Bread matches the Pie (101 %) for 37.5 %.
- So a cheap tier trades pace for gold, and the best tier of the level is not always the best buy: at 45 the tier one step under (Soft Banana Bread) costs nothing in XP and saves about 30 points of the gold earned.
  This is why the tier is a player's choice (the first plan's reading, v26: « the economical pick pays when gold matters: the 90 po of the level-40 mount, the guild »).
- The v26 measurement already had the shape (from the note, level 15: the stale bread saved ≈ 16 % of the gold for ≈ 11 % of the pace); the meal's price share has grown since, with the real life lost (`mealK`, the 62–83 % of the 1–30 gold at v56, at `mealK` 3; 1 since 16 Nov 2026).

### Reputation, the epic mount, rares and bags (the `rep`, `reputation`, `rares` and `bags` blocks, ref v124)

- Argent Dawn in Eastern Plaguelands, a Druid in greens, solo, 10-step outings: 921 points an hour (48 % from quests, 9.2 quests an hour), Amical 3.3 h, Honoré 9.8 h, Révéré 22.8 h, Exalté 45.6 h (`rep.hoursTo.*`).
  Classic's reference ranks are 3,000 / 9,000 / 21,000 / 42,000 points; the v23 target was Honoré 3–4 h, Révéré 8–12 h, Exalté 15–25 h (from the note, 24 Oct., met then at 16.9 h with the old quest values and the XP share), so Exalté is now about twice the old target on a quest-only farm, which Classic's own pace (weeks) makes ordinary.
- The 48 h `reputation` block (a blue doll, turn-ins of materials on, ranks reached in the span or extrapolated *): Argent Dawn in Scholomance and Stratholme 17.4 h to Exalté (7.2 runs an hour, 2,413 points an hour), Eastern Plaguelands 70.1 h*, Cenarion Circle in Silithus 49.0 h, Timbermaw Hold in Felwood 57.9 h, Thorium Brotherhood with mining and turn-ins 169 h* (Amical 7.4 h, Honoré 32.6 h, Révéré 82.1 h*).
  The Searing Gorge's fights alone never reach Amical (1 point an hour): at 60 the zone is gray, and the Thorium is farmed by turning in Dark Iron Ore (40.6 an hour); a Molten Core clear is worth 4,568 points (`reputation.thorium.moltenPtsClear`).
  The v110 note quoted 630 h for the Thorium: the ref's 169 h replaces it.
- The epic mount: 1,000 po at 60 (800 po with an Exalté discount in that faction's towns), bought after 38.4 h of the gold kept at 60 (30.7 h with the discount, −7.7 h); the level-40 mount (90 po) after 3.5 h of that gold (`rep.hoursToEpicMount`).
  The v23 reading (from the note): the target was 15–20 h with a 3–4 h discount; the measure then sat between 14.8 h (gold earned) and 23.1 h (gold kept).
- Rares at 60 in Eastern Plaguelands (9 rares, respawn 6 h 30 to 1 d 16 h, 18 h median): 0.89 rares an hour (0.46 on rare steps, 0.32 on quests, 0.11 in ordinary fights); the collection is complete in ≈ 11.6 h (0 of 12 seeds within 6 h), and a quarter of the rare steps find their rare fallen before their turn (`rares.*`).
  The v25 reading (from the note) was a complete collection in 1.5 h; the rare rule changed since (a rare drops its table once, no guaranteed blue), so use the ref.
  A rare is met in 0.1–0.4 % of the ordinary fights at its level, below the 0.3–2 % the plan hoped for: an imported zone has hundreds of spawn points in a hero's window and a rare has one (4 rares in 318 have two).
- Bags (Druid at 29 in greens, 30-step outings, 12 seeds): with four bags of 10, nothing is left on the ground (0.4 per 10 min without), XP +4 % and gold +6 %; « Rentrer quand le sac est plein » changes nothing here (994 XP/min with no bags, 992 with them): in this block a full bag never cut an outing short (0.0 home-full), supplies did; at level 1 the bag never filled in 10 min (v67, from the note).
  Reading: without the box the gold moves only in the noise, with it the bags remove the return trips (v67 reading, from the note: +3 % XP, +2 % gold).

### Guild crafters: invented numbers (issue #2)

Classic has no guild crafting, so `CONFIG.artisans` (`src/sim/config/artisans.ts`) holds invented numbers, each with a reason:
- **The shares of crafts** (35 % none, 45 % one, 20 % two, cut to the slots the gatherers leave): ≈ 0.6 craft a person, ≈ 12 % of people per craft, so a roster of 40 has ≈ 5 of each. The gathering draw is untouched.
- **The rise, 4 skill points an hour online at pace 1** (2.4 to 5.6 with the pace), never past the rank the level allows (75 / 150 / 225 / 300 at level 5 / 10 / 20 / 35). Classic raises a skill by crafting; the passive rise stands in for the crafting a member does off screen, and the hero does not get it. A level-35 member goes from 175 to 300 in ≈ 31 h online. A person's starting skill is today's rule (level × 5 under the cap), so a member recruited at 60 is at 300 at once.
- **The pace words** (1.15 and over « vite », 0.85 and under « lentement »): the cuts of the 0.5..1.5 pace, to say it in a word before the promotion.
- An order's cast also gives Classic's own skill-up draw (orange 100 %, yellow 75 %, green 25 %), on a branch of `rng.craft`.
- No cap per recipe and no fee: cooldowns are per member, as in Classic, so a guild makes ≈ 3.5 Arcanite Bars a week of game time per alchemist who knows the transmute (a lone hero 3.5); the pilot places no order, so the blocks read as main's and the effect is arithmetic (see the version's notes).

### Battlegrounds: the `bg` block is the reference (issue #240)

`CONFIG.bg` (`src/sim/config/bg.ts`) mixes Classic's numbers (the spec's reading of CMaNGOS `BattleGroundAB`, not re-read from the source) and invented ones, each marked in its header. The `bg` block (`docs/commands/balance.md`) is what they are read against: the hero's win rate at 60 (a symmetric draw: near 50 %), the `versus` swap shares (near 50 %), a match's length (Classic: 15 to 25 min), honor an hour and the CPU of a match. No constant is tuned to a match length. First reading: `docs/design/decisions/zones-and-quests.md` and the fragment's `## Measured`.

## How each is produced

| What | How | Where |
|---|---|---|
| The whole report | `npm run balance` (`node tools/balance.ts`), ≈ 25 min with 15 threads on 2026-11-12 (2,637 units) | `docs/commands/balance.md` lists the blocks and flags |
| The ref's blocks | 28 blocks: `zone`, `zone-class`, `zone-race`, `zone-grouped`, `outing-length`, `gear`, `class-gear`, `combat`, `meals`, `dungeons`, `rolls`, `guild`, `guild-run`, `traits`, `dungeons-high`, `set`, `rep`, `rares`, `raid`, `bosses`, `offline`, `zones`, `climb`, `offspec`, `professions`, `reputation`, `bags`, `pvp` | `docs/dashboard/report-blocks.md` |
| One block | `npm run balance -- --blocks climb,offline` (same seeds, so the numbers equal a full run's), `--json <file>` for a snapshot | |
| A light check | `npm run integrate` runs the light blocks a change touches and compares them with the newest committed ref that holds each | `tools/workflow/scope.ts`; the climb runs too for any sim change that can move the pace, against the base's own run (`npm run balance:main`, issue #178); the heavy blocks (`set`, `raid`, `offline`, `professions`, `reputation`, `pvp`) are left to `--blocks` and to the cut's full report |
| A pinned reference | the dashboard pins a run to `balance/refs/` | `docs/dashboard.md` |

The committed refs:
- `124-5656447-full.json`: the full report at v124, the one to compare a change with.
- `122-aef4645-stacking.json`: `combat`, `raid` and `bosses` after the stacking.
- `121-8ad781f-classic-xp.json`: the climb after Classic's XP (v121).
- `120-8472e84-sides.json`: the climb at v120 (37.4 h, with the `coins.share` multiplier: do not compare with it).
- `0.6.0-*.json` (doll, gear, rotations, startgear, engine, baseline, bosses, pvp): the older snapshots from before the version scheme, kept as history.

## What « noise » means

- A metric given as a per-seed array keeps its mean, sd, n, min and max. The climb has 8 seeds by default (`--climb N`), every other block 12 (`--seeds`), the combat block 16 (`--combatSeeds`).
- The dashboard's rule (`significant`): with a spread on both sides, a move is a change only beyond twice the standard error of the difference of the means; with no spread, beyond 5 % (`REL_THRESHOLD`); a `noisy` metric (throughput, timings) never.
- In practice the solo climb (sd 8.4 h on 117 h, 8 seeds) cannot show a change under ≈ 6 h; the dungeon climb (sd 2.8 h) shows one of ≈ 3 h. The 8 Nov. audit used the same rule: differences under 5 % in the climb are inside the noise.
- Different seeds in different runs of the same code do not match to the decimal: 117.1 h against 120.0 h above is two runs of nearly the same game.

## Traps

- **A new gold sink spirals some climb seeds.** Food and repairs take most of the 51–60 gold; a poor hero stops buying food, dies, cannot repair and never recovers (v65: « un héros des 50 à 0 or ne s'en relève pas »). So A/B the climb **per seed** (`--blocks climb --climb 24`, the same seed with and without the change), never by the mean alone. The materials' keep-for-faction option was off by default because keeping them for everyone cost 47 % of a 60's dungeon gold.
- **The climb's pilot is not a player**: it does not play the finder in the plain climb, recruits everyone, buys by a fixed rule, and it plays one fixed rule per choice. Its hero pays the class trainer like a player (the night's errands: `autoTrain`, issue #95), and the climb counts that bill in its gold earned.
- **A fixed pilot hides a stuck rule**: the v121 loop of retaking an elite quest 120–164 times a seed was found by measuring bracket by bracket, not by the totals.
- **A doll's items wear in place**: a block that plays several seeds in one doll must give each seed a fresh deep copy (`zoneSeed` does since issue #33; `zoneChain` once handed one doll's items to every seed of a row, so later seeds fought in worn gear and the « per gear », « per class in greens » and « meals » rows read low).
- **A change to the items or the world needs a re-import and a ref**: a ref records the world hash (`contentHash.world`); a new world makes every older ref an approximate comparison.
- **The note's older sections quote old numbers** (51 h climb, 21 % XP share, wipes per run of v19–v21). Prefer a ref.
- **Reputation hours are extrapolated**: the old `rep` block read 3 h of quests and extrapolated; the 48 h `reputation` block reads Exalted with Argent Dawn in 17.4 h in dungeons and 70.1 h (extrapolated) in Eastern Plaguelands, the Thorium 169 h (extrapolated) with mining and turn-ins, in ref v124 (the v110 note said 18.5, 64.6 and 630 h; see « Reputation, the epic mount, rares and bags »).
- **A climb that reaches the 300 h cap is a stuck rule, not a result**: look for a loop (as in v121) before reading the hours.
- **`CONFIG.towns`** (#502, 2026-12-18, `config/towns.ts`): `peopleYd` 150, the reach of a town around its anchor (measured around the 45 innkeepers), and `joinYd` 250, how far a flight master still joins an inn's town (Lakeshire's, Theramore's and Ratchet's stand 185 to 225 yards from their innkeeper). Not a balance lever: they say what « in the town » means. The trip to a class trainer has no cap; its cost on the climb is measured and reported, not tuned (#494).
- **`CONFIG.raid.ragnaros.mightThreatPct`** (-100, #200, on #32's decision): Might of Ragnaros's threat drop on the player with the most mana (-100 clears it, CMaNGOS modifyThreatPercent); nothing is tuned for the harder fight.
- **`CONFIG.raid.onyxia.breathFail`** (0.2, #32, 2026-11-30): the chance at Maitrise 0 that a player is in the line of Onyxia's Breath, linear to nothing at 100, next to Sapphiron's `naxx.sapphiron.hideFail`: a stand-in for the positions the fight lacks, kept as measured (nothing is tuned for the harder fight).

## Hands-on fights (`config/emergency.ts`, issue #483)

- `emergency.glowBelow` 0.5: a defensive or protection spell glows under half life, earlier than the automatic rule's `conditions.defensiveBelow` 30 %, as an alert player picks a button earlier. `manaGlowBelow` 0.3: Innervate glows when a healer is under 30 % mana (the rule's `evocationBelow` stays automatic). Both only colour a button: the thresholds of the automatic play are unchanged, so with no click the climb and the dungeons do not move. If the glow shows most of a long fight (`dj.18.hand.glowShare` in the `dungeons` block), lower `glowBelow` in that one line.

## The guild calendar's numbers (`config/calendar.ts`, #7)

Every number is invented (Classic Era has no calendar), and judgment calls for the owner to change:
- **Window 3 h**: a Classic raid night's length. **Lead 10 min**: the time the invites take.
- **Budget by tag** (`nolife` 4, `tryhard` 3, `casual` 1, else 1 / 2 / 3 by pace): how many nights a week a member gives, so a second event of the week fills less than the first.
- **Sign chance 0.4 + loyalty / 150, at most 0.95**: 0.8 at loyalty 60, so ≈ 31 of 40 sign, against ≈ 24 online at a random time (≈ 60 %). Loyalty rewards the guild's care; no mastery in it (skill is not attendance).
- **Battleground nights (#245, all invented, for the owner to change)**: the mind's factor on the sign chance (`mind.base` 0.5: a battleground night × min(1, 0.5 + s), a raid night × min(1, 1.5 − s), s = 0 PvE, 0.5 hybrid, 1 PvP), at most 3 nights played past the 8 h cap (`awayNights`), 10 s the bar a night's catch-up is read against (`awayBarMs`), 40 guildmates kept in a result (`cameMax`). Reasons: 0.5 keeps a night's sign-ups at half for a pure PvE member and full from a hybrid, and a raid night's at half for a pure PvP one, so a mind leans without shutting anyone out; 3 nights caps the catch-up at about 15 to 30 s after a long absence (4 to 9 s a night from #240's CPU figures); 10 s is the spec's bar; 40 is the largest guild. No cap on a night's matches and no flat bonus: a night pays what the same matches pay by hand.
- Recorded by the `calendar` block (`unplanned`, `planned`, `second`), read against `raid:full` and `raid:half`; not tuned.

## The racials (`config/racials.ts`, issue #5)

Classic's racials replace the invented `perks`; the fight's numbers come from the dump, these are the ones it lacks. Each is « to check » against the dump at the import (step 10).

| Line | Value | Source |
|---|---|---|
| `diplomacy.repPct` | 10 | Diplomacy 20599 (a dummy): +10 % faction reputation, never the finder's |
| `wispSpirit.ghostSpeedPct` | 75 | Wisp Spirit 20585 and what it triggers: ghost speed |
| `berserking` | 10 % to 30 %, full below 30 % life | Berserking 20554: Classic's « 10 % to 30 % » and CMaNGOS's scaling with missing health |
| `cannibalize` | 7 % / 2 s for 10 s, cooldown 120 s | Cannibalize 20577 and 20578 |
| `regeneration.restPct` | 10 | Regeneration 20555: the rest's health rate |
| `conditions` | burst, interrupt, breakFree | the actives' rotation conditions (design, not Classic) |

The pace moves per race (the old traits were small, the real ones are not) and is expected: nothing is tuned back. The human's +10 % is Classic's.

## Spell pushback (`config/combat.ts`, issue #579)

`pushback` `firstMs` 1000, `stepMs` 200, `floorMs` 200 (the 1st to 5th pushback of a cast or channel takes 1000, 800, 600, 400, 200 ms, then 200 ms each): CMaNGOS, read in the source (`Spell.h:826`, `Spell.cpp:6807-6880`; issue #604 replaced the 500 ms and 25 % recalled for #579). The pushback resist is a chance to ignore a hit. Casters kill and heal more slowly under fire: Classic's rule, recorded and not tuned back.

## The hunter pet families (issue #225)

Read from the world (CMaNGOS), never tuned, `hpPct` / `armorPct` / `dmgPct`: Wolf 0 / +5 / 0, Cat −2 / 0 / +10, Spider 0 / 0 / +7, Bear +8 / +5 / −9, Boar +4 / +9 / −10, Crocolisk −5 / +10 / 0, Carrion Bird 0 / +5 / 0, Crab −4 / +13 / −5, Gorilla +4 / 0 / +2, Raptor −5 / +3 / +10, Tallstrider +5 / 0 / 0, Scorpid 0 / +10 / −6, Turtle 0 / +13 / −10, Bat 0 / 0 / +7, Hyena 0 / +5 / 0, Owl 0 / 0 / +7, Wind Serpent 0 / 0 / +7. The shared growth replaces the race beasts' own `petStats`: the `combat` block moved the hunter's DPS by +14 to +16 % at levels 45 and 58, the climb's pace did not move (`release/next/pipe-225/notes.md`). The tamed pet's lag below the hero's level is Classic's cost, explained and not tuned.

### Alterac Valley's departures (#236)

`CONFIG.bg.av` (`config/bg.ts`): the core's clock and pay are re-read from `BattleGroundAV`; five numbers are not Classic's. `bossSeats` 15: the players a side seats against a captain or a general (the owner's « 10+ checked by a spike »; the spike's first value where the general's life stops deciding the match's length, 67-82 min against 70-159 at 10); `bg-full` plays 10 / 15 / 20. `crowd` 10: a pick skips an objective that already has that many of its side at or walking to it (without it the match stalled for ever; since #492, the DPS shaman's pull, on one seed of three, with fewer towers burnt on the two others than with it). `hold` 2: the last players of a side stay at a place it assaults. `rushMarshals` 2: the enemy general's place is left alone while his side has more marshals. `longMs` 30 min: when the score says « Match long » (it ends nothing). A night's CPU (3 h of game time, 10.9-13.6 s in the block) is read beside `awayBarMs` (10 s), a bar nothing gates on: no fight is cut to fit it.

The sides' pace (#399): #393 measured a guild of 20 over 8 seeds a side. JcJ guild: Alliance 7/8 won, median 67 min, 3.40 ± 0.61 Renommée an hour; Horde 8/8, 27 min, 8.41 ± 0.64. Hybrid guild: Alliance 5/8, 119 min, 0.67 ± 0.23; Horde 8/8, 34 min, 3.03 ± 0.77. The spike found the Alliance's first enemy tower falling at 36 min against the Horde's 11. The cause was ours: the Alliance's end of the road ran keep, graveyard, towers, so its wave walked past Stormpike Grave to Dun Baldar and back, where the Horde's runs keep, Frostwolf towers, Frostwolf Grave. Stormpike Grave and the Dun Baldar towers now change places (from Icewing Bunker the graveyard is 473 yards, Dun Baldar North 519). The owner's replay after the swap (16 matches, JcJ guild): median 67/27 min became 64/34 (Alliance/Horde); the first assault on the enemy's two-tower place 23.4/8.3 min became 8.7/14.4 (the latter measured with a start moved back). The lean left is Classic's own map, accepted; the dump's starts (`world_safe_locs` 610 and 611) are kept and no number of ours (`crowd`, `hold`, `rushMarshals`, the guards) moved. The Horde's Renommée an hour falls with its longer match; the one rate (#363) is to be re-read from the `bg-full` rows measured after the landing. The figures rest on 8 seeds a side (about ±15 min): the lean is reduced, not gone.

**The outing route's pace (#481, `climb`, 8 seeds, same seeds, `main` at `68247c35` against the branch).** No seed is stuck with the route (0 of 8; main 1 of 8), level 55.1 reached against 54.3, hours to 60 with dungeons 254 against 234, minutes a level 36 / 174 / 287 / 363 / 607 for 1-10 to 41-50 against 30 / 139 / 214 / 412 / 509: the route is a quarter to a third slower than `main` at levels 11 to 30, with about half the quests an hour (3.1 / 1.9 / 1.4 against 7.4 / 3.0 / 2.5) and more deaths (2.8 / 1.9 an hour at 11-20 / 21-30 against 1.6 / 1.1), because the hero fights every monster within aggro range of his path (`route.aggro`, CMaNGOS's rule, 18 to 43 yards). Reported, not tuned: no pace knob is invented (#514). **The wear threshold for going home** is `wornBelow` 0.25 (`CONFIG.zone.route`), in place of `CONFIG.repair.homeBelow` 0.4.

**Road moments (#482, `CONFIG.zone.roadMoments`).** No number is tuned toward a band, and no pick pays more than the node would have: the choice is only whether to play it. `leadMs` 60 s, `everyMs` 6 min, `max` 3, `gapMs` 90 s: moments stay events (at most three an outing, the first after a minute) so a defaults-only player loses at most three extras. `timerMs` 8 s for a rare or a node (a small choice), 10 s for a camp or a pack (a bigger one). Wave 2 (#532): `help` 10 s (a fight is a bigger choice), `giver` 8 s and `hurt` 8 s (a small one). `giverYd` 60 is `walk.hubRadius`, the reach of a quest hub: a giver farther than a hub's own reach is a trip, not a pass-by. `hurt` `life` 0.6 and `mana` 0.5 of the max, starting values (no healer in the group): below them a pack costs real pips; they are not tuned, and `hurt.life` 0.5 is the fallback if the plain arm's `climb` hours move beyond the seeds' noise. `pvpAroundMs` 40 s (a wide berth round a camp), `pvpWaitMs` 30 s and `pvpLeave` 0.5 (a coin: they left, or they are still there). `risk.low` 0.5 and `mid` 1 of `objectives.maxCost` (1, 2 or 3 pips). `bot` (only the balance pilot that answers well): `ratio` 1.2 (a detour must pay 20 % above the hero's own rate: XP for a monster, copper for a node, #562), `maxRisk` 2; it never fights enemy players (honor, which no rate counts). Measured with the `climb:moments` arm; see the fragment's `## Measured`.

- **`flight.discoverYd` 60** (#494/#500, 2026-12-18, `config/zone.ts`; it was 120): a flight master is learned only when a walk passes within 60 yards of him, never on landing in his zone. Not tuned for pace: the owner's rule (« only passing in the town »), Classic teaching a master on talking to him. Taxis are known later, so trips and zone changes walk farther early; the `climb` and `routes` blocks record it as information, not a lever.

**The route's levers (#499, `CONFIG.zone.route`).** `assistYd` 10: CMaNGOS's `CreatureFamilyAssistanceRadius`, how far a monster's call for help carries unless its template says (`MobDef.call`); it is answered by the up points within it of the same faction that answer calls and attack the hero on sight (`MobDef.faction`, `assist`, `aggro`, the import of 2026-12-20: Classic's rule, no lever). The dump's `creature_linking` is not read. `avoid` (200 a cell, 200 a level above him): the cost a path pays to cross the aggro range (`aggroYd`: Classic's, a yard less for each level the monster is below him, 5 yards at least) of every monster that attacks the hero on sight, heavier where it out-levels him (#514, the owner, 2026-12-21: « skirt every camp »; the monsters at or under his level were skipped before): a project lever, not Classic's, tuned only from the measured deaths, never to reach a pace. `plan.skullLevels` 10: the owner's number, a way past a skull is refused by the planner. `trackYd` 392: the minimap's own window for nodes met on the walk. No XP multiplier, ever.
## The rez after a won fight (`config/zone.ts` `death`, issue #618)

- The cast, the mana and what the body rises with are the spell's own, from the world: nothing here tunes them.
- `rebirthCastMs` 10,000: the one number of the project. The druid raising out of combat is the owner's departure (`docs/design/decisions/combat.md`), so Rebirth takes a Resurrection's cast there in place of its 2 s, with no battle rez cooldown.
- `rezAt` 50 (percent of life and mana) is now the ghost run's and the wipes' value only.

## The retreat (`config/zone.ts` `retreat`, issue #573)

- `life` 0.25 and `cost` 1.5: the spec's thresholds (under a quarter of his life with the fight lost; a fight priced at over 1.5 times his pool at any life).
- `runMs` 6 s: the leash. The engine has no yards, so a foe that cannot keep up for this long gives up; at Classic's run speed (7 yards a second) it is about 42 yards, close to the spec's 40.
- `deathWeight` 1/3 and `checkMs` 500: project choices with no Classic source (Classic has no death cap; the second only throttles the estimate's cost).
- The climb's `.retreatsH` and the zone's `.retreats10` measure them (`docs/dashboard/report-blocks.md`).
