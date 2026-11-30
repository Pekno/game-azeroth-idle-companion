## Summary

- The warrior's DPS builds cast Rend before Heroic Strike (Cleave drops to the 11th line).
- A warlock with no ally but his demon channels Drain Life; in a group it stays « under 50 % life ».
- A procedural wand takes a school from its name's hash (no new random draw).
- The DPS shaman fights in melee as « Amélioration », with a weapon imbue, Flame Shock and Earth Shock (damage when no foe casts, an interrupt first), one Enhancement build and measured melee gear weights.

Closes #12

## Decisions

- Class balance at 60 (the owner, 2026-11-13): Classic fixes now, number tuning waits for #1's talent trees. The owner accepted the four recommendations of the plan on 2026-11-30 (Rend's slot, the Amélioration spec and weights, the shocks, the wand's school from its name's hash).
- Stated limit, not a rejection: the Elemental shaman build is gone until #1's talent trees. The rogue's poison and the mage and shaman review also wait for #1.
- Elemental Mastery's `talentLines` mark is dropped (Game Designer, autopilot, #12): step 5 could not be built as written, because the content validation refuses a talent line that sits on no rotation and the DPS rotation leaves Elemental Mastery out (Classic's Enhancement shaman does not use it). A shaman who took Elemental Mastery must now place it on his bar by hand, until #1's talent trees. His saved talent ids do not change.
- The DPS shaman's Dungeon Set changes (a player-visible set bonus change): `heroSet` picks a set by fit, and the new « Amélioration » weights move him from his class set (Elements, 8 pieces) to « Savage Gladiator », a shared 5-piece set. It follows from the weights, not tuned.
- `estimate.ts` prices Drain Life as a damage line when the party is one person and his pets (`aloneNow`, set by `withTotems`): the estimate follows the sim's solo Drain Life rule (step 2), which applies the same way to every unit, enemy players included.

## Measured

Filled by the batch gate (`climb`, `zone-class`, `class-gear`, `dungeons`); recorded, not tuned. The `pvp` block (enemy shamans in melee) is not run at the gate.
