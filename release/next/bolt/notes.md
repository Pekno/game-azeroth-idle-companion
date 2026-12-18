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
- The rule holds between players too (the same rules for everyone): in a battleground a DPS shaman bolts each fresh enemy while he closes on him, which makes the Horde's assaults stronger (« Measured »). Left as it is, for the owner to see; `docs/sim/battlegrounds.md` and `docs/design/balance.md` say what became of the stall `av.crowd` was made for.

## Rejected

- A plain last-line filler (what #12 removed): it fixes level 1 but takes the shocks' and Stormstrike's mana and the swings its cast time holds back.
- A filler for levels 1 to 3 alone, until Earth Shock is learned: an invented gate, not a rule of Classic.

## Measured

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

Between players the walk is modelled (a melee fighter closes on an enemy who stands back), so there the bolt is cast at each fresh enemy on the way in. Alterac Valley, a whole match with the crowd rule off (`av.crowd` 41), the minute each tower fell at over 90 minutes (the Horde of seed 1 holds 7 DPS shamans of 40):

| Seed | Before | After |
|---|---|---|
| 1 | none | 22, 24 |
| 2 | none | none |
| 3 | none | 12 |

With the rule on (`av.crowd` 10): seed 1 at 45 and 71 before, 28, 29, 43 and 77 after; seed 2 at 38, 60, 85 and 89 before, 18 and 71 after; seed 3 at 12, 57, 74 and 82 before, 21, 43, 57 and 62 after.

The gate's first run failed in `bar-state.spec.ts` (a rogue's bar, with the unit tests and nine other specs just before it); the spec passed alone in 21 s and the gate was run again with four e2e workers.
