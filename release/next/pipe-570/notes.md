## Summary

- The character window's buttons are the three tabs `charFrame` already draws: « Personnage », « Honneur », « Réputation ». The added tab buttons are gone.
- The reputations block (with the mount and the rares' collection lines) moved from the side panel to the third tab. The inspect window's tabs (« Personnage », « Talents », « Profil ») sit on the three painted ones on its paper doll; its talent and Profil pages, on other frames, keep buttons under theirs.

Closes #570

## Decisions

- The selected tab is shown by a white label and a light highlight, and tab 1's label is dimmed when another tab is open: the frame paints the first tab as the open one (Game Designer, autopilot, #570).
- The mount's and the rares' collection lines move with the reputations to the third tab (Game Designer, autopilot, #570).
- The inspect window's tabs (« Personnage », « Talents », « Profil ») sit on the painted tabs of its paper doll; its pages on other frames keep their own buttons (Game Designer, autopilot, #570).
- No `ui-spec.ts` area and no pixelize (Game Designer, autopilot, #570).

## Open

- In the inspect window, « Maîtrise JcJ » overlaps in its sheet row: seen, not touched here, to be filed as an issue.
