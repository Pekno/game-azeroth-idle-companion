## Summary

- The 14 honor rank badges, the client's own (`Interface/PvPRankBadges/PvPRank01` … `14`), mapped as `pvpRank:1` … `pvpRank:14` in `tools/lib/ui-spec.ts` and drawn beside the rank's name on the character window's « Honneur » tab. This is the `(local)` step of the honor issue.
- The pictures were regenerated (`client:pixelize`) and pushed to the store; `assets.lock.json` names the new commit.
- `tests/e2e/honor.spec.ts` now expects a badge with a rank and none without.
- Closes #239

## Decisions

- The badge is drawn at 18 screen pixels (a `size` of 6): the 16 units the client's honor frame gives it, beside a 13 px line of text.
