## Summary

- A grey « ? » (`questIncomplete`, already in the UI atlas) at the ender of each quest the hero holds and has not finished, on the minimap and the world map. New `incomplete` kind in `questMarks` (sim, read-only), `zoneMapMarks`, the map's legend (« n en cours ») and tooltip (« Quête en cours »). Closes #314

## Decisions

- Drawn like the yellow marks (16 px, dark halo on the minimap; the owner, 2026-12-09: « the icon like this is fine »), but under them: a yellow « ! » or « ? » at the same NPC wins (`zoneMapMarks` lists the grey marks first, the minimap sorts them first).
- Not held on the rim: only the yellow marks are pinned, as the client tracks only what is actionable. An ender in another zone or with no spot gives none.
- The road scene is unchanged: its ender only appears when the hero hands in a finished quest, so there is no unfinished-quest appearance to add.
- The client has no grey « ! » picture: nothing is built for it.
