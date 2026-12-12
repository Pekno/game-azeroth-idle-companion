# The planner: where the hero's work is

Issue #339, step 3 (the owner, 2026-12-12: « the zone loop reworked around real places and one-way travel »). One function decides which zone the hero works in, `bestWork(g)` / `planWork(g)` in `src/sim/zone/plan.ts`. It replaces the quests' round trips (`errand.ts`, the `trip` leg, `z.errand`, `z.tripped`, `travel-memo.ts`) and the old zone-change rule (`autoTravelTo`'s dryness count). The hero does what stands where he is; when the work here is done he goes where the work is, as a player does.

## When it is asked

At a decision point only, never per tick (`ZoneState.decide`, set by `newOuting`, a hand-in, a level, a giver's step with nothing to do, the outing's end; read by `autoTravel`): the planner ranks every zone and costs a trip for each, which is too much to do each tick. The answer is a question only: nothing in the game changes, the plan is kept for the trace (`ZoneState.lastPlan`). It draws no stream.

A flight lands with `decide` off: he came for the work that stands there, and he is asked again when that work asks. (Asked on the quay, the planner prices the work left here from where he stands and the work elsewhere from its Town, and two zones with a little work each traded him back and forth across the sea: a trace of one seed, 1,785 zone changes and 47 hours without a quest.)

`autoTravel` off (`Voyager quand la zone devient trop facile`): the planner is never asked, the hero changes zone only when the player sends him. A broke hero (`poor`: a worn piece broken and nothing to pay the Forge) keeps `easierZone` ahead of the planner: what he lacks is gold, and the planner's worth is XP.

## What a zone is worth, what it costs

For each zone he could be in (not the other side's territory, and `fightable`, below):

- **worth**, in XP: the quests he holds that are done and handed in there (the XP is earned, only the turn-in is left: `questXp`), the quests he holds that are worked there (what is left of their lines, `leftShare`), and the offers a giver standing there would make that he would take (`offersAt`: level, standing, `questWanted`, `takeBlock`, what `questsReady` says) and can hold (the log's room, Classic's 20: `quest.logMax`), the richest first. An offer taken in one zone and worked in another is worth `carryK` of its XP at the giver. XP only: a quest's gold and reputation are not counted.
- **cost**: `tripTo(zone)` (docs/sim/flights.md: real time and fare, 0 for the zone he stands in) and the work (`questWorkMs`: the lines of a quest, kills, drops by the chance of the source, gatherings, uses, an exploration, an escort, then the quest's own frames, times `workK` of his level; a hand-in is `turnMs` and the straight walk to the ender at the run speed).
- **score** = worth over cost, XP an hour.

The zone he stands in has no trip, so **a zone is finished before it is left**: he stays while the work here holds, leaves for another zone only when it pays `margin` (25 %) more an hour than what is left here (the margin is what the estimate's error and the noise cannot beat: two near-equal zones never trade him back and forth), and leaves a zone with no work at all (a worth under `minWorth` of a level's XP) for the best one that has some. `why` says which: `stay`, `go`, `leave`, or `none`.

**Nothing anywhere** (`none`): the zone of his level, `suggestZone` (grind, and find offers). He is never without a decision.

## Where he can fight (`danger.ts`)

`fightable(g, zone)`: his level has reached the zone's band and he has not died out of it. The doll is not tested: a hero's gear sits at 0.4 to 0.65 of a full green doll from level 20 to 30 (the report's « worn at level »), under the 70 % that marks a zone orange, and he plays those zones at one to two deaths an hour; what says a zone is too much for him is his deaths there. `suggestZone` still prefers the zones his gear reaches.

**A hero who keeps dying does not loop** (`death.outingMax`, 3): the third wipe of an outing sends the group home with the hearthstone and the zone is lost to the planner until he has gained `quest.backLevels` (2) levels, the rule of a quest given up (#281). Before this a level-9 hero stood in Silverpine (band 10-20) for 24 hours of fight, rest, dead, the planner saying « stay » for a 625 XP hand-in there. The scars are not saved (a reload is a second chance).

**A hero who earns nothing does not loop either** (`outing.dryMax`, 3): `outing.dryMax` outings in a row in one zone with no XP at all (no kill that paid, no quest handed in; not judged at the cap) lose the zone to the planner the same way, whatever work the planner still sees there. Two traces of the first planner: 48 hours at level 27 killing grey monsters in Darkshore while the planner said « stay » for quests held that could not be worked there, and the planner's own ping-pong (a quest skulled in one zone looked workable from the other, because `skulled` was read from the zone he stood in only: it is now read from the quest's own zone, so it is the same wherever he stands).

**The Town of a zone he cannot fight in**: a hand-in there counts (and nothing else of the zone) when the ender stands within `walk.trip.capitalYd` (250 yards: the street's walk from a flight master to a person, the number a capital's quest already uses) of the flight master he lands at: the walk stays in the Town, under its guards. The outing there is one giver's step (`newOuting`), then the inn and the planner sends him on. A hand-in in the wilds of such a zone is not counted.

**An offer is taken only when it is work for him now** (`workable`): the zone that lists the quest (where its goals stand: the census of step 1) is the one he stands in or one he can fight in. A giver in a Town does not hand him a quest listed in a zone he cannot fight in; it would sit in the log, taken and never worked.

## Where a quest's steps stand (`where.ts`)

The giver's and the ender's zone are the places the dump gives (step 1, `places.ts`): a place in a zone is that zone; a place outside every zone (a capital's street) stands at the zone of the nearest flight master of the hero's side on its continent (a stop with no grid and no monster: Orgrimmar's street is Durotar's Town for the loop); a step with no place stands at the zone that lists the quest, its Town. An offer is made where its giver stands (`offersAt`), a hand-in where its ender stands (`enderZones`).

## The estimate and its error

`questWorkMs` is an estimate, not a play: it knows what a quest asks and nothing of the road. `workK` (`config/zone.ts`) brings it to the time a quest takes all in: 1.4 at levels 1-10, 2.5 at 11-20, 2.1 at 21-30. Measured on eight seeds of the climb (`node tools/zone-trace.ts --seed n --to 50`: the hours of a bracket, less its flights, over the quests handed in, against the estimates), the played time over the estimate is 1.0 at 1-10, 1.0 to 1.4 at 11-20 and 1.2 to 1.4 at 21-30 once calibrated, a seed's own ratio within ±30 % of its bracket's (11-20: 0.95 to 1.78 over eight seeds, the worst a seed that spent its hours in one zone with many dead pulls). It is a ranking for a choice, not a clock.

## The trace

`node tools/zone-trace.ts --seed 3 --from 20 --to 40 [--class Mage] [--quiet]` plays the climb's seed and prints each decision (the time, the level, where he stands, the log with the places of the done quests' enders, the top five candidates with their worth, trip, work and score, the choice and why), each outing's summary, and at the end the estimate against played time by ten levels, the quests, the deaths and the zone changes an hour by ten levels, the time by phase and the hours with no XP for 20 minutes.

## Measured

See `release/next/zone-loop/notes.md` (`## Measured`) for the climb against main's: the hours, the levels, the quests and deaths an hour, the zone changes and the time by phase.
