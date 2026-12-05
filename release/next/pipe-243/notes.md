## Measured

Step 3, the PvP gear (rank goods and factions' goods) joins the gear peers (`gear`, `class-gear`, 12 seeds, before → after):

| Row | Before | After |
|---|---|---|
| Druide 45 (Stranglethorn Vale) green: GS | 457 | 460 |
| Druide 45 green: sinks | 51.8 % | 57.8 % |
| Mage 45 green: GS, gearK | 401, ×1.25 | 367, ×1.23 |
| Mage 45 blue: sinks | 1.3 % | 0.1 % |
| `gear` block total GS rows, level 29 (Druide, Mage), every other level-45 row | same | same |
| `class-gear`: every class's GS and holds | same | same |

The slots that moved are the level-45 greens (item levels around 40-50): the Druide's and the Mage's green dolls, whose peers now include the sold PvP goods; level 29 and the `class-gear` dolls (level 29) did not move. (The per-seed `::unit` timings differ run to run and are not a measure.)

Unit tests moved only because the peers changed (each passes on the commit before this one, and with the new peers once re-recorded):
- `tests/unit/immunity-replay.test.ts` and `tests/unit/talent-mods.test.ts`: the Molten Core and Zul'Gurub fight pins re-recorded (the mates' gear moved).
- `tests/unit/member-loot.test.ts`: the seed 9 → 6 of « a member who levels fast catches up ».
- `tests/unit/rotations.test.ts`: the name of the second warrior of the Revenge test ('Autre' → 'Autre2'); the name picks the gear drawn, and 'Autre' now got a dodge from it.
- `tests/unit/totem-kinds.test.ts`: the Windwall tank's name ('Rempart' → 'Bastion'), same cause.

## Open

- Step 6: the faction's six rations and bandages (Highlander's / Defiler's Field, Iron and Enriched Ration, Silk, Mageweave and Runecloth Bandage; 12 of the 134 goods of the two Arathi Basin factions) are not sold: the game has no buff for them. The lots are 1 (`CONFIG.reputation.lots` holds none for them, and no document gives the dump's BuyCount).
- Step 5: honor on the Marks' quests is not paid (the dump holds none for them); a non-repeatable quest is handed in once.
- Step 4: the rank rule (the current rank asked at each equip) was not re-read from CMaNGOS's `Player::CanUseItem`; if it asks the highest rank, `rankAllows` compares with `honor.best` instead (one line).
- Step 2: a Mark lost to a full bag is left with an orange line (Classic mails it; the game has no mail).
