## Summary

- The warrior's DPS builds cast Rend before Heroic Strike (Cleave drops to the 11th line).
- A warlock with no ally but his demon channels Drain Life; in a group it stays « under 50 % life ».
- A procedural wand takes a school from its name's hash (no new random draw).
- The DPS shaman fights in melee as « Amélioration », with a weapon imbue, Flame Shock and Earth Shock (damage when no foe casts, an interrupt first), one Enhancement build and measured melee gear weights.

Closes #12

## Decisions

- Class balance at 60 (the owner, 2026-11-13): Classic fixes now, number tuning waits for #1's talent trees. The owner accepted the four recommendations of the plan on 2026-11-30 (Rend's slot, the Amélioration spec and weights, the shocks, the wand's school from its name's hash).
- Stated limit, not a rejection: the Elemental shaman build is gone until #1's talent trees. The rogue's poison and the mage and shaman review also wait for #1.

## Measured

Filled by the batch gate (`pvp`, with enemy shamans in melee, is not measured at the gate).

Two changes beyond the plan's steps, both needed to match the engine or to validate:
- `talentLines` of the shaman loses `"Elemental Mastery": "push"`: the content validation refuses a talent line that is on no role's rotation, and step 5's rotations drop Elemental Mastery.
- The estimate (`estimate.ts`) prices Drain Life as a damage line when the party is one person and his pets (`aloneNow`, set by `withTotems`), so its time-to-kill matches the engine's solo warlock (the engine's rule is step 2's).
