## Summary
- `targetSpeed` (render/walk.ts) gave the road no speed in phase `travel` outside the flight's walking legs, so the walk to the Town on foot (stone on cooldown, `z.walk > 0`) stood still: no scroll, idle pose. It now goes by the other way, as the inn's walk home does.
- Test in `tests/unit/walk.test.ts`.

Closes #414
