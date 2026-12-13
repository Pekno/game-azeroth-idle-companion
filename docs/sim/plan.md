# The planner: where the hero's work is

Issue #339, step 3 (the owner, 2026-12-12: « the zone loop reworked around real places and one-way travel »). One function decides which zone the hero works in, `bestWork(g)` / `planWork(g)` in `src/sim/zone/plan.ts`. It replaces the quests' round trips (`errand.ts`, the `trip` leg, `z.errand`, `z.tripped`, `travel-memo.ts`) and the old zone-change rule (`autoTravelTo`'s dryness count). The hero does what stands where he is; when the work here is done he goes where the work is, as a player does.

## When it is asked

At a decision point only, never per tick (`ZoneState.decide`, set by `newOuting`, a hand-in, a level, a giver's step with nothing to do, the outing's end; read by `autoTravel`): the planner ranks every zone and costs a trip for each, which is too much to do each tick. The answer is a question only: nothing in the game changes, the plan is kept for the trace (`ZoneState.lastPlan`). It draws no stream.

A flight lands with `decide` off: he came for the work that stands there, and he is asked again when that work asks. (Asked on the quay, the planner prices the work left here from where he stands and the work elsewhere from its Town, and two zones with a little work each traded him back and forth across the sea: a trace of one seed, 1,785 zone changes and 47 hours without a quest.)

`autoTravel` (`Voyager automatiquement vers la meilleure zone`, **on by default** for a new hero since the owner's answer of 2026-12-13, « Yes land it with auto travel on by default »; a save that stored the box keeps its value) off: the planner is never asked, the hero changes zone only when the player sends him. A broke hero (`poor`: a worn piece broken and nothing to pay the Forge) keeps `easierZone` ahead of the planner: what he lacks is gold, and the planner's worth is XP.

## What a zone earns over the horizon

Plans are compared over the same span, the horizon `H` (`plan.horizonMs`, 30 minutes: about two outings of play). Step 5b (2026-12-12) tested whether that is too short: on a level-42 hero the traced choice (`node tools/zone-trace.ts --seed 1 --from 120 --to 135 --horizons 30,60,120,240`) goes to another zone at 13 of 117 decisions over 30 minutes, 77 over 60, 91 over 120 and 94 over 240, a trip of 10 to 23 minutes eating a short span, but a longer span did not play better: levels at 150 h on eight seeds 42.8 for 15 minutes, 45.4 for 30 and 44.3 for a span of three times the trip to the richest other zone (30 to 120 minutes), whose climb took 284.6 h against 275.3 with more zone changes. 30 minutes stays. Every zone is priced over the same `H`. For each zone he could be in (not the other side's territory, and `fightable`, below):

- **worth**, in XP, at what the game pays him at his level (`questXp` for a quest held, `questXpOf` for one offered: Classic's decay, 100 % up to five levels over the quest, 80, 60, 40, 20 and then 10 %): the quests he holds that are done and handed in there, the ones held and worked there (what is left of their lines, `leftShare`), and the offers a giver standing there makes that are listed there (`offersAt`: level, standing, `questWanted`, `takeBlock`, `questsReady`'s tests) and that the log has room for (Classic's 20, `quest.logMax`), the richest first. XP only: a quest's gold and reputation are not counted. An offer listed in another zone is worth nothing to this one: it is taken only for the zone that lists it when that zone is the planner's next best (`workable`), where it is worth what it adds to that zone's plan.
- **work**: `questWorkMs` (the lines of a quest, kills, drops by the chance of the source, gatherings, uses, an exploration, an escort, then the quest's own frames, times `workK` of his level; a hand-in is `turnMs` and the straight walk to the ender at the run speed). The quests' XP comes at the rate worth over work until the work runs out or `H` does.
- **base pace**, XP a ms (`basePace`): what he earns with no quest, killing monsters of the zone's level for him: `mobXp(level, zoneLevel)` every `plan.grindMs` (100 s: 32 to 39 kills an hour of outing time at levels 11 to 50 on the traces, the fight, its rest, the walk between pulls and the loot). It runs all the time he is not travelling, in a zone he can fight in (a quest's kills are kills, and pay their XP besides the quest's); a zone below him pays him the gray factor, so none; in a Town of a zone he cannot fight in, none.
- **gain** over `H`: nothing during the trip (`tripTo`, 0 where he stands), then the base pace, plus the worth by the share of the work `H` leaves. **Staying** is the same with no trip, and is always a plan (the zone he stands in with no work earns the base pace).

He goes only when the best other zone earns `margin` (10 %, the least that keeps two equal zones from trading him) more over `H` than staying. Compared over a span, a morsel far away is small (two minutes of work after a five-minute trip read as a fortune an hour under a rate, he flew, ate it, and flew again: 70 to 90 zone changes a bracket from level 31) and a trip is time at nothing; a zone with an hour of work two flights away wins once the work here runs dry. `why` says which: `stay`, `go`, `leave` (nothing here earns anything), or `none`.

**Nothing anywhere** (`none`): the zone he stands in, or the zone of his level, `suggestZone` (a candidate with no work: grind, and find offers), whichever earns more over `H`. He is never without a decision.

**The log makes room** (`log.ts` `roomMaker`): with the log full and an offer to take, the quest of another zone not met, else the met quest of least XP whose ender stands elsewhere, is put off (progress kept, offered again in its zone). A trace at levels 41-50 showed 15 to 18 met quests of zones far below him (Teldrassil, Westfall, Dun Morogh, worth a tenth of their XP now) filling the log of a level-40 hero, so that no offer could be taken.

## Where he can fight (`danger.ts`)

`fightable(g, zone)`: his level has reached the zone's band and he has not died out of it. The doll is not tested: a hero's gear sits at 0.4 to 0.65 of a full green doll from level 20 to 30 (the report's « worn at level »), under the 70 % that marks a zone orange, and he plays those zones at one to two deaths an hour; what says a zone is too much for him is his deaths there. `suggestZone` still prefers the zones his gear reaches.

**A hero who keeps dying does not loop** (`death.outingMax`, 3): the third wipe of an outing sends the group home with the hearthstone and the zone is lost to the planner until he has gained `quest.backLevels` (2) levels, the rule of a quest given up (#281). Before this a level-9 hero stood in Silverpine (band 10-20) for 24 hours of fight, rest, dead, the planner saying « stay » for a 625 XP hand-in there. The scars are not saved (a reload is a second chance).

**A hero who earns nothing does not loop either** (`outing.dryMax`, 3): `outing.dryMax` outings in a row in one zone with no XP at all (no kill that paid, no quest handed in; not judged at the cap) lose the zone to the planner the same way, whatever work the planner still sees there. Two traces of the first planner: 48 hours at level 27 killing grey monsters in Darkshore while the planner said « stay » for quests held that could not be worked there, and the planner's own ping-pong (a quest skulled in one zone looked workable from the other, because `skulled` was read from the zone he stood in only: it is now read from the quest's own zone, so it is the same wherever he stands).

**The Town of a zone he cannot fight in**: a hand-in there counts (and nothing else of the zone) when the ender stands within `walk.trip.capitalYd` (250 yards: the street's walk from a flight master to a person, the number a capital's quest already uses) of the flight master he lands at: the walk stays in the Town, under its guards. The outing there is one giver's step (`newOuting`), then the inn and the planner sends him on. A hand-in in the wilds of such a zone is not counted.

**An offer is taken only when it is work for him now** (`workable`): the zone that lists the quest (where its goals stand: the census of step 1) is the one he stands in or one he can fight in. A giver in a Town does not hand him a quest listed in a zone he cannot fight in; it would sit in the log, taken and never worked.

## Where a quest's steps stand (`where.ts`)

The giver's and the ender's zone are the places the dump gives (step 1, `places.ts`): a place in a zone is that zone; a place outside every zone (a capital's street) stands at the zone of the nearest flight master of the hero's side on its continent (a stop with no grid and no monster: Orgrimmar's street is Durotar's Town for the loop); a step with no place stands at the zone that lists the quest, its Town. An offer is made where its giver stands (`offersAt`), a hand-in where its ender stands (`enderZones`).

## The estimate and its error

`questWorkMs` is an estimate, not a play: it knows what a quest asks and nothing of the road. `workK` (`config/zone.ts`) brings it to the time a quest takes all in: 1.4 at levels 1-10, 2.5 at 11-20, 2.1 at 21-30. Measured on eight seeds of the climb (`node tools/zone-trace.ts --seed n --to 50`: the hours of a bracket, less its flights, over the quests handed in, against the estimates), the played time over the estimate is 1.0 at 1-10, 1.0 to 1.4 at 11-20 and 1.2 to 1.4 at 21-30 once calibrated, a seed's own ratio within ±30 % of its bracket's (11-20: 0.95 to 1.78 over eight seeds, the worst a seed that spent its hours in one zone with many dead pulls). It is a ranking for a choice, not a clock. Above level 30 `workK` is left as it is (step 5a, 2026-12-12): the played time over the estimate is 2.6 at 31-40 (seeds 1.5 to 4.2), 1.6 at 41-50 and 1.3 at 51-60, but about three quarters of the XP there come from kills, so the hours a bracket spends per hand-in are mostly grind time and do not measure a quest's work; a factor fitted on them would price a quest by the grinding around it. The horizon rule (`## What a zone earns over the horizon`) gives the grind its own pace (`basePace`), so the estimate only has to rank the quests' work.

A hero who has died out of every zone of his level that is not the other side's is given the first zone he lost back at the decision (`pardonOldest`, danger.ts): a longer horizon moved a level-17 seed into a grey Elwynn Forest with five zones lost, 45 hours with no XP.

## The trace

`node tools/zone-trace.ts --seed 3 --from 20 --to 40 [--class Mage] [--quiet] [--horizons 30,60,120 --decisions 10]` (the last: what each decision would choose at each horizon, in minutes, and the met quests' XP the choices would go and collect) plays the climb's seed and prints each decision (the time, the level, where he stands, the log with the places of the done quests' enders, the top five candidates with their worth, trip, work and score, the choice and why), each outing's summary, and at the end the estimate against played time by ten levels, the quests, the deaths and the zone changes an hour by ten levels, the time by phase and the hours with no XP for 20 minutes.

## What was tried and not kept (step 5c, #339)

Eight-seed climbs against the 5b2 rules (275.3 h, 7 of 8 at 60; main 247.7 h, 8 of 8). None beat it beyond the seeds' noise (about ±10 h), and each stays out for its reason:

- **Walking to the nearest monster type** instead of the draw within 150 yd (walk A): 293.1 h, 2 of 8 at 60 (stricter variant 300 h, 0 of 8). He walks farther, the mean yards a fight going from 120 to 167 at 41-50.
- **Going home only for a reason** (B): the finishers 269.4 h against 277.3 h for the same seeds (-3 %), but deaths an hour +35 to +50 % and one seed stuck at 29. With A (C): two seeds stuck, the others 276.7 h.
- **Taking an offer only if its ender stands where it is worked or where he is** (5c1): 297.2 h, 3 of 8, quests an hour at 41-50 halved (0.9). A quest is worth taking even with a far ender.
- **Comparing plans over 120 or 60 minutes when nothing is left here** (5c2 / 5c3): 280.9 h, 6 of 8 and 280.8 h, 7 of 8; more zone changes and travel at 31-40.

Why the log holds quests he never hands in at 41-60 (15-17 quests): about 9 are met quests whose ender stands in a far, grey zone (Guardians of the Altar, Winterspring to Teldrassil, 4,800 XP, held 54 h; Seeking Spiritual Aid, Felwood to Durotar), about 4 are open ones listed elsewhere and about 1 is open here. A 10 to 23 minute trip costs 1,600 to 3,700 XP of grinding at level 45 (a monster is worth 270 XP, about 9.7k XP an hour) and the hand-in pays less, so he never goes; main handed them in through a flat 6 s flight. A full log does not block offers (the room rule frees a slot). Two decisions in three at 41-60 find nothing to hand in or work here. Of the 27.6 h gap to main, real travel is 20.7 h; the rest is quests an hour (1.4 to 1.7 against 2.4).
## Measured

See `release/next/zone-loop/notes.md` (`## Measured`) for the climb against main's: the hours, the levels, the quests and deaths an hour, the zone changes and the time by phase.
