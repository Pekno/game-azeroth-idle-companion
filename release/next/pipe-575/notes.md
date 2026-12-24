## Summary

- `src/render/hand-points.json` holds the casting hand's point of each race × gender (16 entries, a `cast` and a `heal` point), and the precast of every character (hero, partner, enemy player) is placed by it (`render/hand-points.ts`, `FxDirector.handOf`). Creatures keep their own rule.
- A dev-only « Hands » tab in the workshop sets the points by a click or the arrow keys, plays a hand effect there and saves them through a serve-only API (`tools/hand-points/`).
- `tools/workflow/scope.ts` counts `src/render/hand-points.*` as a spell effect, so a tuning commit runs the specs that draw casts.
- Nothing moves on screen: the table is seeded with the precast's previous values. The owner's tuning of the points is left, a local step. Refs #575

## Decisions

The owner asked for the workshop tool (2026-12-22: « through the workshop add a way for me to set a specific point on the casting sprite of each race so it's easy to configure / tweak »). The choices below were settled at the plan:

- One point per race × gender and per pose (the heal pose raises the arm), shared by the classes; no point per frame (Game Designer, autopilot, #575).
- The defaults are the precast's real values, `[11, -12]` and `[-5, -21]`, with the staff and shield offsets kept in code: the precast never used the `[9, -12]` the spec named (the spike's finding) (Game Designer, autopilot, #575).
- The table lives in `src/render/`, committed, not in the pictures' store; the tab is in English, as the workshop is (Game Designer, autopilot, #575).
- `tools/workflow/scope.ts` gets a rule for `src/render/hand-points.*` (with the spell effects), beyond what the plan's Checks expected: the plan said the files could fall back to the full e2e, but `workflow-scope.test.ts` fails on any source file no rule names. The specs that draw casts are the ones a point can change. Loosening that test was not an option.

## Open

- `HAND` in `render/fx-director.ts` (the road aspect, the auras held at the hand, the weapon releases) and `hand()` in `render/combat.ts` (links and cones) still use one point for every race: their callers do not know the caster's race. Left as they are in this branch (Game Designer, autopilot, #575).
