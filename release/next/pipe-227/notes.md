## Summary

- The Talents micro button, N and `toggleWin` are locked below `talentStart` (greyed, tooltip, red chat line), unlocked at the level-up.
- The « Les talents » modal is never downgraded by the 2-minute gap nor dropped after an absence.

Closes #227

## Decisions

- Reverses the 2026-11-13 « no greyed state » line: that button was a placeholder for a window not yet built; this is a level lock read from `talentStart`.
- `KEPT_TIPS = ['talents']`: the lock leaves no other sign that the tree opened, so the modal waits in `due` instead.
- After an absence the modal opens merged with the first modal.
- The grey is a CSS filter on the client's picture, a stand-in for its `-Disabled` texture that a later `client:pixelize` could bring (Game Designer, autopilot, #227).

## Rejected

- A line in the absence summary.
- A second popup when pressing the locked button (one red chat line instead).
