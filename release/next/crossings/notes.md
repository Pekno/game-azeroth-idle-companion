## Summary

- The workshop's Docks tab becomes the Crossings tab (`src/workshop/crossings.ts`, `#crossings/<n>`): the zeppelins' and the boats' docks as before, plus every lift of the walk grids (the dump's elevators, 9 links in Dustwallow Marsh, Mulgore, the Barrens and Thousand Needles), up and down, and a lake swum in Westfall. Each plays the game's own road scene (`drawZone`) on a made-up route, with play, speed, a scrub bar and jumps to each step.
- A lift or a lake is a walk of the sim's own shape (land, the `ride` or `water` stretch, land), as `road-swim-lift.spec.ts` makes it; the route's points stand at the platforms (or the shore), so the zone under the hero is the lift's or the lake's own.
- The dock jumps for a zeppelin's tower are shown only for zeppelins.
