## Summary
- The spellbook is rebuilt on Classic's model: « Général » then a tab per talent tree that holds a learned spell, a 2 × 6 grid of learned spells at their highest rank, spells dragged onto the bar and off it (the click flow stays as a fallback).
- Postures are cells of their tab; the trainer lists the ranks to come under « Plus tard ». No command, save field, picture, import or `world.json` change.
- Closes #60

## Decisions
- Dragging onto the bar is allowed and the bar stays the one editor, so the 31 Oct rejection of a separate « Rotation » list stands (Game Designer, autopilot, #60).
- Postures are cells of their tab, cast by a click; classes with a posture and no stance bar get « Par défaut » / « Aucune » in the « Général » foot (Game Designer, autopilot, #60).
- The book shows learned spells only; the trainer's « Plus tard » lists what is to come, totem and poison lines included (Game Designer, autopilot, #60).
- The tabs sit in the frame's stone band, a passive keeps its square icon with « Passif », `BOOK_GRID` is computed in code, an empty tree tab is never drawn (Game Designer, autopilot, #60).
- Only the highest rank of a line is shown: this game's simplification (a line plays one rank), not Classic 1.12's rule; whether 1.12 lists every rank was not checked.
- « Général » holding every class spell is a stopgap until the tree import.

## Open
- Follow-up import for the importer lane, done by hand with `local/` (the manager files it as an issue):
  - set `ClassSpellLine.tree` from the client's `SkillLineAbility.csv` and `SkillLine.csv`, through a committed `spellbookTrees` table in `tools/import-cmangos/config.json` (each class's three SkillLine ids mapped to its tab's `order`), with no hand-typed fallback: the import fails when a file is missing;
  - a per-class test: every line lands in one of its class's tree tabs, or in « Général » only when its skill line is not a tree;
  - check the tab band's width at 1152 for a shaman and a rogue once six tabs exist.
