## Summary

- The Town's tab walk (the night's stay and the flight's landing) goes at the road's pace, 7 yd/s, capped at 8 s for the whole way, through one shared `walkTown` step.
- The tab walk's legs follow the sheet's own stride; the e2e's `onStage` waits up to 12 s.
- Render-only: no sim, save or balance change.

Closes #58

## Decisions

- Pace: the road's, capped: `max(ROAD_SPEED, dist / WALK_CAP_MS)`, `WALK_CAP_MS` = 8000 (the plan's choice from the spec).
- The shop's window shows at once; the walk plays behind it.
- The pace is fixed when the goal is set (and again on a new tab), not each frame: recomputing it from the distance left would slow the walk as it goes, a 3,000 px street taking about 21 s instead of 8 s.
- The Town window's idle countdown is held while the hero walks to a shop, so it never closes under a walk at ×4 (Game Designer, autopilot, from the review of #58). `shopTouch` is sent once a second during the walk and once on arrival.
