## Summary
- `src/sim/zone.ts` is now an index over `src/sim/zone/{types,quests,trip,mobs,track,fight,loot,cast,events,invite,inn,travel,step}.ts`: code moved, no number and no draw changed, every importer unchanged.
- The 89 CSS slices of `src/styles/main/` moved into `common/` (shared) and one folder per window; `main.css` keeps its `@import` order line for line, `tools/workflow/scope.ts` is repointed. (`calendar.css` went to `guild/` and `trade-orders.css` to `trade-skill/`; the plan's table does not name them.)
- Closes #21

## Decisions
- Folders only, no merge, no reorder (the owner: « 1 (a) … Don't merge into a single file »); `common/` for shared slices, one folder per window (« common for reused component, and then specific if used once », 2026-11-27).
- The `zone.ts` split as recommended (2 (a), 4): 13 parts, an index re-exporting by name, `src/sim/zone/**` in the scope's zone-play rule.
- The byte-identical built CSS replaced the computed-style Playwright spec: with folders only and the same order it is a stricter proof, and needs no new spec.

## Measured
- Built CSS, `vite build` at the step-11 commit against this branch: `assets/main-*.css` (118,059 bytes) and `assets/workshop-*.css` (17,985 bytes) are byte-identical (`cmp`, same hashed names).
- The seeded fingerprint test (seeds 1-3, 3 h of autopilot) held through steps 2-11 before being deleted; the climb at the gate is the proof from here.
