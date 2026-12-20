## Summary
- A click on a mark of the zone map is one journaled, saved order (`mapOrder`) that goes ahead of the outing's route; it ends when its job is done, on « Annuler » or a second click, at the third death, or when nothing progresses. `autopilot()` sends none.
- Flight masters are learned within `flight.discoverYd` (120 → 60 yards) of a walk, never on landing. A gray master's icon takes a click.
- The map's strip, the outing bar, each mark's tooltip and the away summary show and explain the order. Another zone's map shows its quests: a click is the trip, then the order.
- Closes #500

## Decisions
- (Game Designer, autopilot, #500) The plan's choices: an unreachable mark goes through `tripTo` and is refused only when no way exists; a job already done or one the hero cannot do gives no order, with the reason in the tooltip and the chat; full bags, supplies out and worn gear send him home and the order is kept; the stuck rule and a quest given up end an order, so an 8 h catch-up cannot hold it; the death count is carried by the order (saved), the limit is `death.outingMax`. No new number.
- The owner, #494/#500: « only passing in the town »: masters learned within 60 yards on a walk. 60 yd is already looser than Classic, which teaches a master on talking to him.
- An order of the hero's own zone given while a trip waits to set off cancels the trip (« Tu restes où tu es. »): the order's nodes go on the track at once and the hero does not fly off with the order undone. The plan did not settle it; the owner may prefer otherwise.
- The changelog says 55 m: 60 yards in the game's metres.

## Open
- The trip finished at once on the way back from a dungeon is built by #499 (`zoneReset` puts the trip back in phase `travel`); this branch keeps the order there. The two meet in that function when the second lands.
- A bot that orders well, to measure the margin of orders against the route (Classic & balance).

## Measured
Measured by the pipeline on its runners (the `climb` and `routes` blocks, this branch against its base `696fd93`, same seeds), as information:
- climb: 1087 metrics compared, 0 moved beyond the seeds' noise (12 new, 3 gone). CONFIG differs in one value: `zone.flight.discoverYd` (120 → 60).
- routes: 397 metrics compared, 0 moved beyond the noise.
- The autopilot sends no order, so these numbers measure only the 60-yard rule and the end of learning on landing. The orders' own pay against the route was not measured (no bot that orders; see `## Open`).
