## Summary

- Each creature in `world.json` carries its Classic models (`displays`) and weapons (`equip`); one baked sheet per distinct look (`<display>` or `<display>.<mh>.<oh>`); the scene picks a foe's look on screen from a hash of the encounter and the slot. Sim, save and balance untouched.
- Code steps 1–6 are built and work on today's world and sheets. The import, the sheet count, the bake and the push (step 7) are the owner's, on his PC.

Refs #19 (the issue waits at `pipe:local` until the bake).

## Decisions

- One sheet per distinct look (display + main hand + off hand); every model of a creature is shown; no ranged weapon (`equipentry3`); the local `--count` stops for the owner above 4,500 monster sheets (the owner, 2026-11-30, four recommendations accepted).
- `displays` and `equip` are optional and left out when single or empty, so an old world and today's sheets keep working until the bake.
- The pick seed is `game.zone.outing` on the road and the run's `seed` mixed with the fight's node in a run (Game Designer, autopilot, #19).
- Only the template's equipment (`creature_equip_template` through `EquipmentTemplateId`) is read; the per-spawn `creature.equipment_id` is left out (Game Designer, autopilot, #19).
- A look never changes a size, a slot or a timing: `slots.ts` keeps the first look.
