# Content and import

Part of the design docs (docs/design.md).

## Decided

- The import reads the CMaNGOS SQL dump directly, without a database; without `creature_zone` a monster's zone is deduced from quests, graveyards, teleport points and neighbours, with a vote that takes level into account.
  21 Oct 2026.
- Factions are Alliance and Horde and the races are Classic's eight, with WoW's French feminine forms; each race carries its Classic racials (see « Racial traits become Classic's real racials » in `guild-and-people.md`).
  21 Oct 2026 (v9).
  « Horde et Alliance comme WoW », « il n'y a pas de Crocard, Revenant ou Sylvain, seulement les races de WoW ».
  Replaces the invented races of the same day.
- Sex is chosen at creation (Homme / Femme); class and race names agree in French as in WoW (Guerrière, Chasseresse, Voleuse, Prêtresse, Druidesse).
  21 Oct 2026 (v9).
- The game is in French and in English, the player's choice, and Classic's names follow the language.
  28 Dec 2026 (issue #23).
  The three questions, answered by the owner: the creatures' and quests' French comes from both databases (« Use both databases »: AzerothCore first, then MangosZero, what neither has stays English and is listed); the places take today's names (« Hurlevent, Forgefer »: retail's frFR tables, over Classic's own « Stormwind »); and it lands whole (« One landing »).
  Replaces « Names stay in English: classic-db has no French locale » (21 Oct 2026).
  How it works: `docs/content/languages.md`.
- Files: `world.json` (importer output) and `client.json` (pixelizer output) are committed; `local/client`, `local/cmangos` and `local/import` are gitignored.
  Regenerate them only when their inputs change (each regeneration adds about 14 MB of history).
  25 Oct 2026.
- Item icons come from the tables of the owner's own client, exported as CSV (`Item` gives the `IconFileDataID`, `ManifestInterfaceData` the file), never from a name-matched lot per item type and never from Wowhead.
  Items without an id (procedural ones) take an icon from the real icons of world items of the same type.
  25 Oct 2026.
  (Triggered by « Scratching Stick n'a pas la bonne icône : sur wowhead, c'est une branche ».)
- Fonts are the client's (Friz Quadrata for text, Morpheus for quest titles, Arial Narrow for chat and numbers, Skurri for damage numbers), copied as is into `client.json` and loaded at boot; the game requests nothing outside its own files; no synthesized bold or italics (`font-synthesis: none`).
  25 Oct 2026.
  Side effect noted by Claude: fonts are copied, not pixelized, so the repo and build redistribute Blizzard's fonts, which weighs on the distribution question.
- The import gives every creature its client display id (the first `ModelId1-4` of the dump) and every zone its people by side (`townRaces`) and every quest the race and sex of its real giver (`giverLook`).
  30-31 Oct 2026.
- The game is public on Netlify, and its link is shared with friends only.
  10 Nov 2026 (issue #16, closed).
- A boss's adds are the monsters CMaNGOS links to it to fight together: a `creature_linking` or `creature_linking_template` row with the aggro-together flags (`FLAG_AGGRO_ON_AGGRO` 0x1 or `FLAG_TO_AGGRO_ON_AGGRO` 0x2, `CreatureLinkingMgr.h`), never a link that only keeps trash from respawning once the boss is dead (`FLAG_CANT_SPAWN_IF_BOSS_DEAD` 0x400 alone) or ties a despawn or a follow.
  Until then the importer read no flag, and v168 (#231) pulled Skeram with 3 Obsidian Eradicators and 8 Anubisath Sentinels (wiped in 6-15 s), Ayamiss with 18 Hive'Zara (2-4 s), Kurinnaxx with 6 Qiraji Swarmguards, Broodlord with 2 Death Talon Captains, and so on through Ahn'Qiraj and Blackwing Lair.
  The real adds the world lacked are imported with their creatures and sheets (Drakkisath's Chromatic Elite Guards, Anub'Rekhan's Crypt Guards, Garr's Firesworn, Golemagg's Core Ragers, Razuvious's Understudies, Faerlina's Worshippers…): Classic's encounter, harder or not.
  The routes' boss points (`tools/import-cmangos/routes.json`, the only source of `BossDef.adds`) had taken the workshop's unfiltered default: their adds that only a non-aggro link ties to the boss are taken out and the real ones authored in; the monsters a five-man's boss point claims around it by radius (no link) are untouched.
  Majordomo's Flamewakers are summoned by the instance's script (`molten_core.cpp`), not spawned: the import's config names them as his adds.
  24 Nov 2026 (the boss walls investigation, in session).
  « Add them all ».
  A linked monster fights beside its boss only when it stands within 45 yards of it; a farther one stays trash on the route, pulled before the boss, as Classic groups cleared it (CMaNGOS pulls a whole-map linked slave only while it lives): measured, 95 of 144 adds stand within 15 yards, but Tendris's 8 Ironbark Protectors stood 143-269 yards away (Dire Maul West fell to 0 of 20 cleared with them), Vek'lor's Defenders 166-385, Ukorz's Abominations 49-52.
  « Within 45 yd ».
- The hunter pets' import carries Classic's 17 tameable families whole before their spec is written: each family's lines by rank, its Tamed Pet Passive modifiers, the one growth of creature 1, and `tame` on every tameable creature with what it teaches.
  4 Dec 2026 (issue #225, the owner's session that ran its `needs: local` step; the issue's design questions, taming or a choice, the stable, the partners' and old hunters' pets, are its spec's).
- The PvP import brings what the dump holds and nothing the sim plays yet: one optional `pvp` section of the world (the two battlegrounds with their spots on the zone pictures, the rank gear its quartermasters sell, the Arathi Basin factions' goods, the Marks of Honor turn-ins), kept out of `reputations`, `factionGoods` and `turnIns` so no emissary, good or turn-in appears before its feature.
  Its 432 items join `items` (their icons come with them) and stayed out of the peers a piece of gear is weighed against (`peersOf`), so the import moved no roll and no upgrade; the PvP gear joined the peers with #243, when a source gave it (`docs/design/decisions/zones-and-quests.md`).
  Left out and counted in the report, never filled by hand: the 165 rank items no vendor of the dump sells, the tabards and six Defilers pieces no vendor sells, the one-mark quests nobody gives or takes, the old Warsong mark.
  Alterac Valley, left out at first (issue #236), is imported since 13 Dec 2026 (issue #236, its import step): `bg:1` with its eight towers, seven graveyards, captains and generals (`BattlegroundDef.av`) and the 14 creatures they name (the generals and captains, the eight marshals and warmasters, the two bowmen; no ground troops, mines or quest givers); its factions 729 and 730 are pinned by the config (`pvpFactions`), because its zone's quests pay many factions; two supply officers a side, `sellers`. The core's reinforcements score is not imported, by the owner's choice; the numbers read from the core are in `docs/content/content-zones-quests.md`.
  **Decided (the owner, 2026-12-14, issue #383):** « Give the Horde the 15 »: the dump names Stormpike's standing alone for 15 goods both sides' supply officers sell (an item row holds one faction), so a Horde hero could not buy them; the importer gives a good that names the pinned pair's other faction and that a side's own officers sell to that side too, at the same rank and price. A gap of the dump, not Classic's rule. Rejected: leaving the dump as it is.
  The Warsong Outriders and the Silverwing Sentinels have no vendor and no gear in the dump: what Warsong Gulch's reputation pays is issue #243's to decide.
  4 Dec 2026 (issue #237, built).
  Why: no runner can read the dump, so whatever the spec picks must already be in the world; the data covers both a Classic taming and a simpler choice.
  Left out: the pet trainer's passives (Great Stamina, Natural Armor, the resistances), Cobra Reflexes (a modern client's Raptor ability no 1.12 creature carries), happiness and loyalty. The families' French names are typed from Classic's frFR, which no exported table holds.

## Rejected

- The "no WoW content in the repo" rule and the forbidden-names test: removed from CLAUDE.md, README, notes and tests.
  21 Oct 2026.
- A procedural fallback for what the world always has (procedural loot, default rare respawn, default quest reputation, fixed wishlist star): removed with the original pack, the dump's numbers are used.
  25 Oct 2026.
