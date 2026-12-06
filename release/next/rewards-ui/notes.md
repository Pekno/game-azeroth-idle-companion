## Summary

- A match's end gives 3 Marks of Honor on a win and 1 on a loss (none to a deserter), and Arathi Basin pays its faction's reputation as resources are scored (10 each 200); the four battleground factions join the hero's reputations, own side only (`sim/bg/rewards.ts`, `CONFIG.bg`).
- A tenth Town tab, « Intendant », in every Town: the rank gear the hero's class can wear at the dump's gold price, the rank asked at each purchase and each equip (`sim/quartermaster.ts`, `honor.ts` `rankAllows`), and the Marks' quests with « Remettre » and « Tout ». A news key, a tracker goal and the pilot's `quartermaster` option go with it.
- The Arathi Highlands' emissary gains « Champs de bataille »: the League of Arathor's or the Defilers' goods by standing.
- The PvP goods join the gear peers; a guild member never wears rank gear; `marksDone` joins the save (v4, no bump).
- Docs: the sim, UI, save, content, game, commands and decisions pages of the topics above.
- The sim landed in pull request #260 (steps 1-6), the UI in the next commit (steps 7-8), the balance flag `--rank` on its own branch (step 9).

- The quartermaster stands in the street, 44 px east of the emissary, with no building: 18 new sheets `npcs/quartermaster.<race>.<g>.png` baked from the character models in the outfit of `tools/bake-models/npc-outfits.ts` (rank plate of the side, the Arathi Basin tabard, the dump's officers' weapons); the pictures' lock moves.
- The balance report takes `--rank <0..14>`: the `set` and `raid` blocks' hero dressed in the rank gear he can wear.

Closes #243

## Decisions

- « Classic's three layers, nothing invented, no currency of our own » (the owner, 2026-12-04): the Marks are the world's items, the reputation Classic's, the prices the dump's gold. The five choices of the spec went with the recommendations (`docs/design/decisions/zones-and-quests.md`).
- One quartermaster for all, in every Town (the capitals have no Town here); Arathi Basin's goods at the Arathi Highlands' emissary.
- No vendor discount from Sergeant on; no mail for a Mark lost to a full bag (the bag throws junk first, else leaves the Marks with an orange line); the holiday weekends' rates are not played.
- The faction's rations and bandages are not sold (the game has no buff for them); Warsong's reputation buys nothing (the dump has no goods for it).
- The current rank is asked at each equip, a worn piece stays on when the rank is lost.
- What the code does that the plan did not say: the quartermaster's hint line names the zone (« Biens de … : chez l’émissaire (…) »); a rank piece in the bag after a lost rank is not junk and is never sold; `captureRep` has no caller until #242's rules; the street's emissary is not stood in the Arathi Highlands for a side with no faction of its own (`inn-scene.ts` still reads `factionOfZone` alone), and nobody stands in the street for the quartermaster yet.

## Open

- The three « Sergeant's Cape »-style rows in the tab are Classic's own level variants of one piece, shown together (the dump lists each variant as its own item); they are not duplicates.
- Honor on the Marks' quests is not paid (the dump holds none for them); a non-repeatable quest is handed in once. A follow-up if an import finds Classic's honor there.
- The rank rule (the current rank asked at each equip) was not re-read from CMaNGOS's `Player::CanUseItem`; if it asks the highest rank, `rankAllows` compares with `honor.best` instead (one line).
- The 3 / 1 Marks, 10 reputation a 200 resources and 35 a capture are recalled from CMaNGOS, not re-read (`CONFIG.bg`'s header).
- The faction's six rations and bandages (Highlander's / Defiler's Field, Iron and Enriched Ration, Silk, Mageweave and Runecloth Bandage; 12 of the 134 goods) are not sold: no buff. The lots are 1 (`CONFIG.reputation.lots` holds none for them).
- A Mark lost to a full bag is left with an orange line (Classic mails it; the game has no mail).
- Warsong's reputation buys nothing: a follow-up for Classic's rewards by standing (quest rewards) if the dump holds them.
- Classic's 10 % vendor discount from Sergeant on is not played (not asked).
- The quartermaster's person in the street (a baked `quartermaster` role and its spot) is the plan's `(local)` step 11, not built; the tab exists without it.
- Warsong Gulch has no rules yet (#242): `captureRep` waits for them.

## Measured

The heavy read (step 10): `set` and `raid`, the same seeds, on the commit before #260 (`25efcd0`) and on the landed code with `--rank 0`, `10` and `13`.

| Metric | Before #260 | Rank 0 (the peers' move) | Rank 10 | Rank 13 |
|---|---|---|---|---|
| Dungeon Set with the wishlist, hours (12 seeds, sd 29) | 78.8 | 83.1 | 93.1 | 88.9 |
| Dungeon Set without, hours (sd 15) | 136 | 142 | 130 | 139 |
| Raid, a full guild: bosses a week | 10.0 | 10.0 | 10.0 | 10.0 |
| Raid, a new guild: bosses a week (sd 0.9) | 7.63 | 7.56 | 7.72 | 7.82 |
| Raid, half a guild: bosses a week (sd 1.5) | 8.00 | 8.01 | 8.53 | 8.86 |
| Onyxia / Molten Core / Blackwing Lair / Zul'Gurub: bosses a week | 1 / 10 / 3 / 5 | same | same | same |
| Temple of Ahn'Qiraj: bosses a week (sd 0.2) | 11.94 | 12.00 | 11.96 | 11.90 |
| Naxxramas: bosses a week (sd 0.3) | 1.54 | 1.53 | 1.60 | 1.79 |

No raid wall moves at any rank (the hero is one of forty), and the Dungeon Set's hours stay inside the seeds' spread: nothing was opened as a decision.
Step 3's own table (the `gear` and `class-gear` blocks) is in `release/next/pipe-243/notes.md`.
