## Summary

- The Priest's Resurrection, the Paladin's Redemption and the Shaman's Ancestral Spirit are in the world, five ranks each, at Classic's levels (10, 12, 12): added to the importer's `classSpells` lists, then re-imported.
- The issue's diagnosis was off: these spells are effect 113 (`RESURRECT_NEW`, already read, as Rebirth is), not effect 18. They were missing only because no class list named them.
- A class spell with `Attributes` 0x10000000 (SPELL_ATTR_NOT_IN_COMBAT_ONLY_PEACEFUL) is now `peaceful`. A peaceful rez is no fight line (`sim/uses.ts`): it never goes on a bar and is never a battle rez. Its use is the new `rez` utility, shown as « Hors combat » in the spellbook, which never plays by itself.
- `client:pixelize` for the new icons; the pictures' lock moves.

Closes #164

## Decisions

- Classic casts the three rezzes out of combat only, so they are kept out of fights rather than played as Rebirth is (« Genre rules over invented gates »).

## Open

- The after-fight rez still costs no mana and lasts `zone.death.rezCastMs`: the rule decided in #16 (« the rez after a won fight costs its mana and cast time ») can now read these spells. It is left for its own issue.

## Measured

- Import: 15 spells added (the five ranks of each line), none dropped. Charge, Stealth, Prowl and Wyvern Sting also gain `peaceful`; they are not rezzes, so nothing reads it for them.
- `tags.test.ts`: the four run prints move (the new trainer lines); the summary, wipes, stream and mates are the same.
