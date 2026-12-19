## Summary
- The planner prices a zone change's lead with the walk home it plays: `tripTo` (`src/sim/zone/route.ts`) takes `homeWalk(g, homeWalkMs(g))`, the path from where the hero stands to his home, in place of `homeWalkMs(g)`, the road walked out since the outing began. On #481's route an outing has no length, so the road walked reached 20 to 40 minutes, past the planner's 30-minute horizon, and the hero stayed in his zone until the Hearthstone was ready. Closes #520
- The goal window's « équipement < » dropdown shows the remembered threshold while its box is off (a nit carried from #481's review).
- `docs/content/quest-places.md` and `docs/sim/travel-and-town.md` list the towns as the world has them: the zones where a side's town is a repairer's camp, the zones where a side has none, and the 16 flight masters' camps that are towns (13 in a zone where the side has no inn, 3 far from their zone's inn). Written while catching #481 up with #502, never landed.
- `tests/unit/party-moves.test.ts`: the two tests that wait for a stranger play seed 13 (he joins at 3.2 minutes, seed 3's joined at 67.6 on the route), and the 60-second timeout #481 gave them is gone.
- The `gate` skill says what to do with an e2e spec red on the runner that passes alone on the PC: play it several at once, and freeze the game in the page on the frame awaited.

## Measured
- A trip's price with the stone on its cooldown (a tauren in Durotar, seed 1, three game hours in, 27 minutes of road walked): the Barrens 37 min 27 s before, 12 min 58 s after; Silverpine Forest 41 min 44 s, 17 min 59 s; Mulgore 43 min 21 s, 18 min 52 s.
- The climb to 60 with dungeons (8 seeds, #481 with #502's towns): 276.9 h before, 278.7 h after, within the seeds' noise. This fixes what the planner reads, not the pace.
