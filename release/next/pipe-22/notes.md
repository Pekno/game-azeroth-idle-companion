## Summary
- A Town piece's marks now follow its own `scale`: the bake multiplies them by it (`scaleMarks`), so a scaled piece needs no mark measured again.
- The merchants' tents (human, dwarf, dwarfWet, nightelf, abandoned, goblin) and the Alliance flight perches get `scale` 1.67, about the heroes' own scale. A unit test holds each tent's door at 32 px or more.
- Nothing changes on screen until the owner's local bake. Refs #22.

## Decisions
- The owner judged the pieces on 2026-11-30 (#22). His six answers on the issue (paraphrased from the thread, as the notes cannot quote the comment verbatim): fix the tents and perches by scale; give each Horde style its own perch; re-angle or swap the night elf trainer; keep the orc inn; swap the wide buildings, never scale them down; no stable sign. Recorded in `docs/design/decisions/pictures-and-effects.md`.
- (Game Designer, autopilot, #22) 1.67 is a presentation choice, not a Classic rule; a door of at least 32 px clears the tallest idle hero (27 px); a missing client model keeps today's piece and nothing is drawn.

## Open
- The local step of #22 (bake of the ten scaled pieces, the Horde perches, the night elf trainer, the wide dwarf and tauren buildings, then `assets:push`) waits for the owner's PC. Its fragment writes the player's line and `Closes #22`.
