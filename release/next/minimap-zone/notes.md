## Summary

- The minimap's picture and arrow follow the zone the road draws (issue #475's road's zone), not only its title: `roadMap` in `src/render/minimap.ts` puts the hero at his place in the world (`heroWorld`) on that zone's map, when it is on the same continent.
- Crossing a border on foot plays the zone's title card, as an arrival does, once per zone (`zoneTitle` and `titledZone` in `src/ui/app.ts`).
- `stancebar.spec.ts` and `talents.spec.ts` turn auto-travel off: since #470 (90d5213e) their over-levelled hero left Elwynn on a trip that opens with the walk to the flight master and no Town beat, so the druid's form cast and the trainer's Town never came within the specs' timeouts (red on main since 90d5213e).

## Decisions

- The owner, asked whether the minimap's picture should follow the road's zone and whether a border should show the title card: « Yes for both » (2026-12-16).
- A trip's own destination plays no card at its border: its card plays on the walk out of its Town (`titleOnWalk`), so it never lands under the Town's window.
- The quest marks of the sim's zone stay at their own places in the world on the other zone's map (they are still the sim's zone's quests).
