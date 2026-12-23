## Summary

- The « Sur la route » frame covered the battleground's score board and the quest log: a game fault, three e2e red on `main`.
- The frame now sits under every window and the veil (z-index 16, was 41).
- No road moment is raised while a window, the veil, the release notes or the Game Menu is up: the UI tells the sim with a new runtime command, `screenCovered`. The node then plays as it does without moments.
- Escape takes the frame's default only when nothing is over it.

Closes #588
