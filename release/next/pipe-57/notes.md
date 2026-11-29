## Summary
- The Talents button's free-points badge (`.mbadge`) hung out of its corner and the next micro button, later in the DOM, painted over it. `.mbtn:has(.mbadge)` now has `z-index:2`.

## Decisions
- The raise sits on the button, not the badge: `.mbtn.on` has a transform, so the button is its own stacking context and a z-index on the badge alone could not leave it. `.mbadge` keeps `pointer-events:none`, so the click still goes to the button.
- The rule covers `.mbadge` only. The bag's red `.dot` was not checked in the browser at either width, and no test covers it; it is left alone.

## Measured
- e2e `talents.spec.ts` probes the badge (« 21 ») at 1152 and 1512 wide, closed and `.on`: `elementFromPoint` on five points of its body (inside the rounded corners) is the badge, and the button's z-index is above its neighbour's. Clips in `test-results/screens/6x-talents-badge-*.png`. A second test does the same at level 18 (« 9 », one digit). Screenshots: `6x-talents-badge-<count>-<width>[-on].png`.
