## Summary
- Spell effects started by a flash or an area that last over 400 ms (or loop) now move with the body they were started on (`FxDirector.follow`); shorter ones keep their spot. Closes #66.

## Open
- An effect outlasting its flash stays where the body was last seen (no unit identity in the flash); a dot's aura loop keeps following.
