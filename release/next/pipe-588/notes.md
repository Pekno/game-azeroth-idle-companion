## Summary

- The « Sur la route » frame covered the battleground's score board and the quest log: a game fault, three e2e red on `main`.
- The frame now sits under every window and the veil (z-index 16, was 41).
- Escape takes the frame's default only when nothing is over it.

Closes #588

## Decisions

- A moment is still raised while a window is open; opened under one, it keeps its 8-10 s timer and takes the cautious default (the owner's answer at the spec, #588).

## Rejected

- A runtime command `screenCovered` that held moments back while the screen is covered: not the approved spec (the owner, #588).
