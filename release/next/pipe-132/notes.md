## Summary
- Guild roster: a member under evaluation shows a hollow teal ring after the name and a 3 px teal progress bar in the « Maîtr. » cell; the pane's header gets the ring and its « Évaluation » bar turns teal; the rates line reads « en route avec toi ». UI only, no sim or save change.

Closes #132

## Decisions
- Teal `#5fd1c4` instead of violet: violet is already training's colour (half-dot, class text, training bar); teal is also distinct from the busy dot's blue, and the ring is hollow.
- The bar sits inside the « Maîtr. » cell (two-line column), so the row stays 20 px and the list's fit does not change.
- No stopped state on the row: only running evaluations show a cue; the tooltip omits « en cours » because the bar is still whenever the member is not walking with the hero. The pane keeps « à l’arrêt ».
- No trace at `connue`: the sim clears `audit` at 100 and the number takes over.
- The spec’s recommendations were taken, and the one choice the builder made on its own: teal in place of the spec’s violet: mark and bar together, no trace once known.
