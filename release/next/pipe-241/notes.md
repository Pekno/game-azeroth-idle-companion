## Summary

- The battleground's windows on #240's simulation: the finder's « Champs de bataille » tab (from level 20), the eye and the proposal, the score lines and tracker block, the match's scene and frames, the map window with the click-to-order, and the score board. The simulation gains a proposal step, per-player counters, `bgNear`, a fuller `matchView` and the hero's fight as a scene.
- Docs: `docs/ui/battleground.md` (new), `docs/sim/battlegrounds.md`, `docs/sim/offline.md`, `docs/ui/quests-map-and-misc.md`, `docs/game/road-and-people.md`, `docs/commands/test.md`, `docs/design/decisions/zones-and-quests.md`.
- Refs #241 (its step 14, the client's POI icons for the bases, is a local step on the owner's PC).

## Decisions

- The map and the fight: the scene stays the hero's fight and run; the map is a window that opens by itself and can be closed.
- A proposal step in the queue (12 s, invented, no deserter when refused or expired).
- Both teams' dots and the « 3 – 2 » counts, which departs from the client's map (the owner: « you'd see a "top view" of the map and dots corresponding to your and other team moving »).
- The order is a click on a base, cancelled by a second click or « Annuler l'ordre »: this game's own invention.
- The board's columns are per-player counters kept in memory; no honor is invented for the other 29 players.
- The map window wears the dialog border `#wProfile` wears.
- The map is cropped to the valley (spike 2: the whole picture collides three labels), a graveyard's ✝ is a line of its base's label, and the bases wear the faction emblems until the POI icons are exported.

## Measured

The `bg` block, before and after, was not run by this step: the pipeline's gate measures it. Nothing but `bg` is expected to move.

## Open

- The client's POI icons for the five states of each Arathi base (step 14, on the owner's PC): swap the emblems of `src/ui/bg-map.ts`.
- The eye's popover prints no time waited (the sim keeps none).
- The proposal's 12 s and the near-victory threshold of 1,800 are not Classic's verified numbers.
