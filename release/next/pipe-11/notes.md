## Summary

- The rogue's other three trainer poisons, Crippling, Mind-numbing and Wound, are imported from the dump as poison lines, with their ranks, proc spells and auras (step 1 of the plan, built in a local session because only the owner's PC has the dump and the client's export).
- Mind-numbing lengthens casts as CMaNGOS does (`castSlow`), Wound Poison stacks and cuts heals, Crippling's slow is shown only.
- Polymorph works in PvP for both sides: 15 s at most against a player, with diminishing returns (full, ½, ¼, immune; reset after 15 s). The enemy player is drawn as a sheep.
- Areas no longer break a sheep that is up: a running channel is stopped, and the sheep avoids a fire totem's reach.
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
- **Scope of the diminishing returns** (Game Designer, autopilot, #11): only Polymorph's category is registered; pets are not PvP sheep targets; the channel is stopped (as a player would) and the sheep avoids a fire totem's reach (a player cannot hold a pulse).

## Open

- Diminishing returns for stuns, fears and roots are left for the owner: Classic cuts them by category as it does Polymorph (full, ½, ¼, immune), but only Polymorph's category is registered here, so every stun, fear and root still lasts its full duration against players. Registering them would move PvP and boss fights.

## Measured

Step 2 (negative cast speed ×(1+|n|/100) instead of ÷(1−|n|)), `bosses`, `dungeons`, `routes` against the base, same seeds:

- bosses: 1078 metrics, none moved beyond the noise.
- dungeons: 65 metrics, 6 moved, all on dungeon 18: repairsPerRun 36.6 → 48.3 copper (+32 %), wipeCost 32.9 → 39.5 (+20 %), green.repairsPerRun 229 → 191 (−16.6 %), green.blueH 0.67 → 0.58 (−12.5 %), incidents 0.36 → 0.33, green.incidents 0.50 → 0.47 (−6.7 %).
- routes: 412 metrics, 1 moved: raid 509, Ossirian the Unscarred fightS 248 → 229 s (−7.8 %), Ossirian's curse now lengthens casts less.

Steps 5-7 (diminishing returns, Polymorph in PvP, areas holding), measured by the pipeline on its runners against the base `c9ee6f2`, same seeds (only `combat.diminishing` differs in CONFIG):

- pvp: 238 metrics compared, 0 moved beyond the noise.
- combat: 378 metrics compared, 0 moved.
- climb: 243 metrics compared, 0 moved.

Not measured here, and why: `zone-class`, `zone-race`, `class-gear`, `gear`, `zone`, `zones` and `rares` (the plan's Checks) were not run in this branch. Two notes on them. The only `base.json` change is the rogue's poison lines, which only change what a rogue's poison applies in PvP and on a sheep; they add no stat to the climb, which the pipeline's climb run above compared with no move (0 of 243). `zone`, `zones` and `rares` have no change of their own beyond the new spells in `world.json`, which no zone fight casts. If the owner wants them anyway, they are left to a measure request, not guessed.
The step 2 group (bosses, dungeons, routes) was compared with this branch's own parent before step 2 (the commit just before it), same seeds; the pipeline's group above used `c9ee6f2`.

Trace of the batch gate's climb finding (the Alliance's quest pace at 31-50: quests/h −29 % at 31-40, quests left +51 % at 41-50), on the `climb` and `pvp` blocks, base = the head of `feat/combat-rules` (`65e619e`), same seeds:

- This branch (`65e619e`) against the base: climb 242 metrics, 0 moved; pvp 238 metrics, 0 moved.
- v1, #11's PvP Polymorph off (`6a1409c`): climb 0 moved; pvp 0 moved.
- v2, #42's root rule off (`5f7f7c5`): pvp 0 moved; climb 2 moved, both in the dungeons at 41-50 (runs/h 0.12 → 0.15, +25.7 %; dungeonXpShare 0.10 → 0.13, +21.9 %). No quest metric moved.

Neither variant brings the quest-pace move back, and this branch alone does not move the climb against the base: the finding does not come from #11's PvP Polymorph. No code changed.
