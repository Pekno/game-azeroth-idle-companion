## Summary
- Brings back two kinds of quests left out at import: quests whose item comes from another kept quest of the same zone (the other becomes a prerequisite, `needs` → `prev`), and quests whose creature is summoned by something the zone holds (`summon` on the goal, a chat line before the fight).
- Drops the Collector's Edition « Welcome! » quests. Answers the quest shortage of `docs/design/audits.md`.
- Refs #9: the world is not yet re-imported (step 10 is the owner's, on his machine); the counts come after it.

## Decisions
- Scope: chains (rewarded outside the chain, made from another quest's item) and summoned creatures; containers and cross-zone quests are separate issues.
- Cross-zone quests (Classic's model, held in zone A and advanced in zone B) are a separate `decision` issue.
- « Welcome! » dropped through `excludeQuests`, for every starting zone, matched by the voucher item, never by name.
- One regeneration only, at the local step.
- Pace: Classic's numbers, no compensation.
- (Game Designer, autopilot, #9) `needs` is an ordering the sim needs, not a Classic gate; same zone only. The summon's chat line adds no delay, constant or randomness.

## Open
- To file: an issue for the 11 quests whose item is found only in a container.
- To file: a `decision` issue for cross-zone quests (66 + 30 + 5).
- Step 10, with the dump in hand: EventAI action 32 (SUMMON_ID) is not read by `summons.ts` (its param1 may be a `creature_ai_summons` row id, unverified). Read that table and register action 32 only if it names a creature, with a test for the row and for its absence.
- The combiner's failed-maker rollback in `quests.ts` (`tryNeeds`, `summonedBefore`) has no unit test: the synthetic tables of `quest-planner.test.ts` do not reach two makers of one item with a chain part in the first.

## Measured
Not yet: step 10 (re-import, recount by reason, the climb by level band against a fresh `balance:main`, five spot-checks per kind) is still to run.
