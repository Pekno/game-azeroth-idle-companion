## Summary

- Classic's spell pushback for player casters (the hero, mates, enemy players): a damaging hit delays a cast by 0.5 s, a channel loses 25 % of its duration; the cast bar steps back with a short flash.
- The importer reads the never-delayed spells (`SpellDef.steady`) and the resist talents and auras (`pushbackResist`).
- Refs #579: the world's re-import is the owner's local step. Until then every player cast can be pushed (Slam included) and the resist talents do nothing; the changelog line about those talents belongs to that landing.

## Decisions

- Players only, never monsters, pets or totems: the issue's « casting monsters » is read as Classic does it on purpose (Game Designer, autopilot, #579).
- The resist talents work once the world is re-imported (Game Designer, autopilot, #579).
- The cap is `until` ≤ now + full (the core's `m_timer` ≤ `m_casttime`), not the spec's « start + full », which would forbid every pushback (Game Designer, autopilot, #579).
- The spell flag is inverted (`steady`: never delayed), so the committed world is pushable without a re-import.
- The numbers (500 ms, 25 %) are CMaNGOS's as recalled; the re-import step checks them against `Spell.cpp`, and the source wins.
- `combat/estimate.ts` does not model pushback: the estimate is not the fight.
