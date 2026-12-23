## Summary

- Classic's spell pushback for player casters (the hero, mates, enemy players): a damaging hit delays a cast by 0.5 s, a channel loses 25 % of its duration; the cast bar steps back with a short flash.
- The importer reads the never-delayed spells (`SpellDef.steady`) and the resist talents and auras (`pushbackResist`).
- Refs #579: the world's re-import is the owner's local step. Until then every player cast can be pushed (Slam included) and the resist talents do nothing; the changelog line about those talents belongs to that landing.

- Tests moved by the new rule (all pass with pushback off): the Arathi, road-PvP and climb-replay pins re-recorded; the climb replay on seed 2 (#569's seed on `main`, which also holds under pushback) and re-recorded with both rules, new seeds for the forfeited night (2) and the Alterac tower count (moved from 3 to 1); a weaker enemy in the « stops at the middle » duel.
- The estimate tests measure the fight as played, pushback on. Widened bounds: priest 0.25 → 0.39, druid 0.14 → 0.27, shaman 0.1 → 0.25, mage 0.15 → 0.24, and the mage vs Kobold Geomancer pair's upper bound 1.35 → 1.75.
- Two e2e setups fixed, assertions unchanged: the `wQuest` lesson and the battleground score board failed the same way on the base `03b72c0`, a « Sur la route » frame lying over the journal or the board.

## Decisions

- Players only, never monsters, pets or totems: the issue's « casting monsters » is read as Classic does it on purpose (Game Designer, autopilot, #579).
- The resist talents work once the world is re-imported (Game Designer, autopilot, #579).
- The cap is `until` ≤ now + full (the core's `m_timer` ≤ `m_casttime`), not the spec's « start + full », which would forbid every pushback (Game Designer, autopilot, #579).
- The spell flag is inverted (`steady`: never delayed), so the committed world is pushable without a re-import.
- The numbers (500 ms, 25 %) are CMaNGOS's as recalled; the re-import step checks them against `Spell.cpp`, and the source wins.
- `combat/estimate.ts` does not price pushback; the estimate tests' bounds widen to the fight as played (Game Designer, autopilot, #579).

## Open

- Follow-up for the owner: price pushback in the estimate (no issue filed yet). A climb or healer move beyond noise makes it urgent: casters pull slightly too much until then (#579).
- Recorded, not tuned (#579), for the owner to read: the casters kill more slowly (mage +26 % and priest, druid +22 to +25 % seconds to kill at their worst level below), the mage at 58 wins 87.5 % of its fights against 100 % (2 deaths an hour against 0), and the priest at 45 loses 24 % of its life a fight against 15 %.
- Recorded, not tuned (#579), for the owner to read: the 1→60 climb's one move beyond the noise is the time the mount saves, −10.8 % → −5.6 % (the climb with it 265.9 → 279.2 h).

- A « Sur la route » moment can open over the battleground's score board (seen on `main` at `03b72c0`): should a moment wait until the board is closed? Not changed here; no issue filed yet.

## Measured

Estimate against engine at 58, time to kill (est / engine − 1, 12 seeds, pushback on):

| Class | Gap | Bound |
|---|---|---|
| Priest | −37.8 % | 0.25 → 0.39 |
| Druid | −26.0 % | 0.14 → 0.27 |
| Shaman | −23.2 % | 0.1 → 0.25 |
| Mage | −22.2 % | 0.15 → 0.24 |
| Warlock | +9.8 % | 0.15, unchanged |

Damage taken, mage vs Kobold Geomancer at 7: est 179, engine 104 (16 seeds). The climb below is as played, so it already includes the effect of the under-pricing (the casters' deaths and rests).

`combat`, `dungeons` and `climb`, this branch (`f41eaf5`) against its base `03b72c0`, same seeds, on the pipeline's runners. The talents' resist is not in it (the world is not re-imported).

Seconds to kill the typical foe, base → branch:

| Level | Mage | Priest | Druid | Shaman | Warlock |
|---|---|---|---|---|---|
| 1 | 4.3 → 5.4 | 4.7 → 5.8 | 6.0 → 7.3 | 4.5 → 4.7 | 5.5 → 5.8 |
| 10 | 8.2 → 9.4 | 10.6 → 11.2 | 7.4 → 8.6 | 8.0 → 8.1 | 8.3 → 8.3 |
| 20 | 11.8 → 14.9 | 14.8 → 14.9 | 10.7 → 10.7 | 10.6 → 11.8 | 11.7 → 11.7 |
| 29 | 16.4 → 18.6 | 16.6 → 17.4 | 17.1 → 17.1 | 13.8 → 14.2 | 16.3 → 16.3 |
| 45 | 16.7 → 17.8 | 28.3 → 26.2 | 23.1 → 23.1 | 22.1 → 23.7 | 19.3 → 19.3 |
| 58 | 19.8 → 21.2 | 19.1 → 20.0 | 23.9 → 23.9 | 18.6 → 20.7 | 18.4 → 18.4 |

Dungeons at 18 (DPS hero, starter gear), healers and run:

| Measure | Base | Branch |
|---|---|---|
| XP a minute | 270.1 | 271.7 |
| Wipes a run | 1.25 | 1.25 |
| Runs given up | 37.5 % | 37.5 % |
| Wipes a run, in greens | 0.88 | 0.79 |
| Given up with a priest healer (runs) | 66.7 % (3) | 60.0 % (5) |
| Given up with a druid healer (runs) | 42.9 % (7) | 42.9 % (7) |
| Given up with a paladin healer (runs) | 28.6 % (7) | 33.3 % (6) |

The block's other moved lines are counts over a handful of runs.

The 1→60 climb (8 seeds), base → branch: at the zones' rates 419.4 → 420.7 h; simulated 298.1 → 295.7 h (level 58.3 → 58.6, the 300 h cap). One line moved beyond the noise: the time the mount saves, −10.8 % → −5.6 % (the climb with it 265.9 → 279.2 h). The other new and gone lines are per-zone and per-reason breakdowns.
