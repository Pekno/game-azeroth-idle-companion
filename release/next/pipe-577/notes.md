## Summary

Closes #577

- A third Inspect tab, « Profil » (`src/ui/profile-tab.ts`, drawn by `src/ui/inspect.ts`), shows a person's whole profile, read-only, for a member, a recruit, a trial, a contact, an applicant, a former member or a stranger of the group.
- The guild and recruit panes shrink to what their buttons act on, with « Profil complet ».
- The stranger's window (`ui/stranger.ts`, `#wProfile`) is folded into the tab and removed; the unit menu's « Profil » opens the tab for everyone.
- A new lesson, « Le profil d’un joueur » (`wInspect.profile` in `GUILD_TIPS`, a value of the existing `tipsSeen` list: no save shape change). No sim, config number or picture changes.

The frame's real areas (351 × 441, `lfgFrame`):

```
+---------------------------------------+
| (ring)  title                     [x] |
| head 324x94: identity, state, loyalty |
| list 300x240: the blocks        |bar| |
|   stacked, one scroll           |   | |
| strip 322x18: how the hero knows them |
| [button1]   [button2]       [Fermer]  |
+---------------------------------------+
  [Personnage] [Talents] [Profil]
```

## Decisions

- The frame is `lfgFrame` (the Game Designer, autopilot, #577): `charFrame` has no list or scroll area, and `lfgFrame` has its width, so Inspect keeps its place. `questFrame` is the fallback if it reads as the dungeon finder.
- The panes keep what their buttons depend on (state, loyalty and « Sous N, ils s’en vont. », the JcE mastery word and its evaluation, the verdict, the note, the trial, the offer, the trainings).
- The stranger's window is folded into the tab, so one place shows everyone.
- The lesson plays on whichever comes first: « Profil complet » on screen in the guild window, or the tab opened. It waits behind « Gérer un membre ».
- A lesson's lit control under a scrolling pane's fold no longer counts as behind a window (`ui/tour.ts`): the pane is scrolled first.
- This answers no open audit finding and changes no rule (`docs/design/audits.md`).

## Rejected

- A new frame of its own for the profile: the client has none for it.
- The spec's list of sections on the left: the frame has no second column, and seven blocks on one person are read by scrolling.
