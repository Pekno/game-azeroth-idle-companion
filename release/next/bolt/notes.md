## Summary

Closes #492

- A DPS shaman knew Lightning Bolt from level 1 (the dump's starting spell) and never cast it: issue #12 took it off his bar, so a new one had only Healing Wave to press until Earth Shock at 4, and the creation sheet showed no bolt.
- Lightning Bolt is the second line of the DPS rotation and of the Enhancement build's rotation (`src/content/base.json`), so the hero, the partners and the enemy players all hold it.
- `combat.pullLines` (`'Chaman:dps': ['Lightning Bolt']`) names it as the pull: `pick`'s `always` case holds it once a blow has reached the foe (`Unit.struck`), so it is cast once at each fresh foe and never in the melee (`pullLine` in `src/sim/combat/rotation.ts`).
- The estimate counts a pull line as time ahead of the lines behind it, not a rate (`src/sim/combat/estimate.ts`, as the hunter's mark).
- The spell tooltip says « En combat : pour engager, sur un ennemi qu’aucun coup n’a encore touché » (`conditionText`'s third argument).
- Three shaman talent tests played a DPS shaman casting bolts in a row; they now use a healer alone (whose bolt stays a filler) or Earth Shock for Stormstrike's Nature blows.
- Pins re-recorded, each with its reason beside it: the climb replay's fingerprint, the shaman's fight in `immunity-replay.test.ts`, the shaman's three seeds in `talent-mods.test.ts`, five of the six Arathi Basin matches.
- Alterac Valley's stall test (`tests/unit/bg/alterac.test.ts`) is restated: without the crowd rule fewer towers burn over seeds 1 to 3 than with it, and none on seed 2 (see « Measured »).

## Decisions

- The owner, 2026-12-18: « Why doesn't the Shaman start with Lightning Bolt ? », « Yes we need it », and of the three ways measured below, « Pull only ».
- The rule is by class and role, like `combat.damageShocks`: every DPS shaman's bolt is his pull, wherever it sits on his bar. A bolt a player placed by hand to cast in a row is now cast once a foe: #12 left that possible (« A player can still place them on the bar »), and it no longer is for Lightning Bolt. Chain Lightning by hand is unchanged.
- The healer's bolt stays the last-line filler it was.
- The rule holds between players too (the same rules for everyone): in a battleground a DPS shaman bolts each enemy no blow has reached. Every battleground pin moved with it, and over 50 Alterac Valley matches no side gains and every match ends (« Measured »). `docs/sim/battlegrounds.md` and `docs/design/balance.md` say what became of the stall `av.crowd` was made for.

## Rejected

- A plain last-line filler (what #12 removed): it fixes level 1 but takes the shocks' and Stormstrike's mana and the swings its cast time holds back.
- A filler for levels 1 to 3 alone, until Earth Shock is learned: an invented gate, not a rule of Classic.

## Measured

Base: 69ae054b (v0.198.0). Branch: 432da7fd. Blocks: `zone-class` and `class-gear` run on both, 12 seeds, default flags; the gate's `climb` and `routes` against the base's own runs (`main-v0.198.0@69ae054b94`).

| Metric | Before | After | Change | Beyond noise |
|---|---|---|---|---|
| `class.Chaman.xpMin` (a new shaman, 10 min from level 1) | 70.6 XP/min | 74.2 | +5.2 % | no (sd 13.9) |
| `class.Chaman.levelPerMin` | 0.134 | 0.138 | +3.0 % | no (sd 0.017) |
| `classGear.Chaman.xpMin.10` (level 29 in greens, 10 steps) | 174.9 XP/min | 167.1 | -4.4 % | no (sd 25.1) |
| `classGear.Chaman.xpMin.30` (level 29 in greens, 30 steps) | 252.8 XP/min | 240.3 | -4.9 % | no (sd 29.0) |
| `classGear.Chaman.deaths10.30` | 0.083 | 0 | | no |
| `climb` (1,087 metrics) | | | one moved: `climb.mount.gain` -0.06 → -0.07 share | the climb plays druids and warriors, a shaman is a partner there |
| `routes` (388 metrics) | | | none moved | |

No metric of another class moved in `zone-class` or `class-gear`. The level-29 rows go the way of the dummy's below: alone, the pull costs the swings of its cast. Not run: the heavy blocks (`pvp`, `bg-full`, `raid`), which the cut's full report measures; the `bg` block was run on both and reads nothing at its 2 to 4 matches a row (182 of its 253 metrics moved both ways; its side-swap check of 100 fights stays at 47 to 56 %), so Alterac Valley was played directly, below.

A DPS shaman of par gear and his build against a dummy that hits back, eight people each (a scratch test, not kept). « Before » is the bar without the bolt.

| | Plain filler, last line | Pull alone, second line |
|---|---|---|
| Level 1, solo 30 s | 5.2 → 8.0 dps (+54 %), mana left 95 % → 8 % | 5.2 → 5.5 dps, one bolt |
| Level 10, solo 30 s | 17.2 → 15.8 dps | 17.2 → 16.0 dps |
| Level 40, solo 30 s | 99.8 → 116.2 dps, mana left 30 % → 3 % | 99.8 → 96.1 dps, mana left 33 % |
| Level 60, solo 30 s | 217.7 → 256.6 dps, mana left 39 % → 9 % | 217.7 → 200.9 dps, mana left 41 % |
| Level 20, group 120 s | 33.7 → 32.0 dps | 33.7 → 34.7 dps |
| Level 40, group 120 s | 92.7 → 86.5 dps | 92.7 → 95.0 dps |
| Level 60, group 120 s | 197.7 → 192.4 dps, Stormstrike 5.6 → 2.1 casts | 197.7 → 203.5 dps, Stormstrike 5.6 → 5.3 casts |

The pull costs about two swings in a fight alone: the monster's walk to the shaman is not modelled, so it stands on him while he casts.

Alterac Valley, 50 whole matches played to their end with the bolt and with main's bar (a scratch test: seeds 1 to 10 with the hero on each side, seeds 11 to 40 with an Alliance hero):

| | Before | After |
|---|---|---|
| Alliance wins / Horde wins | 25 / 25 | 24 / 26 |
| Mean length | 139 min | 150 min |
| Mean length, seeds 11 to 40 | 138 min | 138 min |
| Median length, seeds 11 to 40 | 128 min | 137 min |
| Longest | 288 min | 382 min |
| Over 300 min | 0 | 3 (309, 379 and 382 min: each goes on losing towers and ends) |

The whole mean's rise is those three matches, all in seeds 1 to 10. Seeds 1 to 3 with the crowd rule off (`av.crowd` 41), the minute each tower fell over 90 minutes (the Horde of seed 1 holds 7 DPS shamans of 40):

| Seed | Before | After |
|---|---|---|
| 1 | none | 22, 24 |
| 2 | none | none |
| 3 | none | 12 |

With the rule on (`av.crowd` 10): seed 1 at 45 and 71 before, 28, 29, 43 and 77 after; seed 2 at 38, 60, 85 and 89 before, 18 and 71 after; seed 3 at 12, 57, 74 and 82 before, 21, 43, 57 and 62 after.

The gate's first run failed in `bar-state.spec.ts` (a rogue's bar, with the unit tests and nine other specs just before it); the spec passed alone in 21 s and the gate was run again with four e2e workers.
