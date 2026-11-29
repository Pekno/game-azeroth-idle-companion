## Summary

- The rogue's other three trainer poisons, Crippling, Mind-numbing and Wound, are imported from the dump as poison lines, with their ranks, proc spells and auras (step 1 of the plan, built in a local session because only the owner's PC has the dump and the client's export).
- Closes #11

## Decisions

- **A poison's proc spell keeps its class-only aura** (`tools/import-cmangos/spells.ts`). Proc spells are parsed lenient, and a lenient parse drops the auras `CLASS_ONLY_AURAS` keeps for class spells (mana leech, reflect, healing taken). So Wound Poison's proc lost its aura 115 and the world did not validate. The parser now records the spell a rogue's poison sets off (`poisonProcs`) and keeps that aura for it: it is a class spell's own effect, not a creature's. The world gains only the 18 new spells and the rogue's three lines; no other spell moved.
- **Cast speed below zero follows CMaNGOS** (confirmed in the dump's source for step 2).
  - `Aura::HandleModCastingSpeed` (`SpellAuras.cpp`) calls `Unit::ApplyCastTimePercentMod(amount, apply)` (`Unit.cpp:10516`).
  - For a negative amount, that calls `ApplyPercentModFloatValue(UNIT_MOD_CAST_SPEED, -amount, apply)`, which multiplies the modifier by `(100 + |n|) / 100` (`Object.h:454`).
  - The cast time is `castTime * UNIT_MOD_CAST_SPEED` (`SpellMgr.cpp:160`).
  - So Mind-numbing Poison's −60 lengthens a cast ×1.6 (2.5 s → 4 s), and two slows multiply. The game's `÷ (1 + castSpeed)` gives ×2.5 today.
  - A positive amount divides the modifier by `(100 + n) / 100`, so in the core hastes multiply too. The plan keeps the positive ones additive, as today.
- **Wound Poison's new icon** (`inv_misc_herb_16`) is the one picture the import adds: `client:pixelize`, then `assets:push`. Crippling and Mind-numbing already had their icons in the atlas.
