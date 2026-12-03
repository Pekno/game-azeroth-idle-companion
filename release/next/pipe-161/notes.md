## Summary

- Tutorial tips in the UI alone (no sim change): 3 blocking modals (first fight, first death, first talent-point level), 8 window hints that never pause, 7 chat lines.
- Seen once per player on the roster (`tipsSeen`, `tipsOff`), read again and switched off in Aide › « Conseils ».
- A roster saved before the tips is seeded from its heroes' records, so a returning player gets no flood.
- Session switch: `?tips=0|1`, and `navigator.webdriver` turns them off for every Playwright spec.

Closes #161

## Decisions

- Modals pause the game, on the owner's word (spike 161-3), reversing the spec's « never a gate »: the time held is dropped like the reading hold's; a modal needs the tab visible and the player present, and closes as « Compris » on a hidden tab or 3 minutes without input.
- Several tips due together merge into one modal; a modal due under 2 minutes after the last is downgraded to its chat line. The « 3 in 10 minutes » cap is dropped (the modals come hours apart).
- Per player, not per hero; the first hero and the next follow the same rule; Aide is the only place to read them again.
- The absence gets no tip of its own: after the summary at most one modal opens (death, then talents, then combat), the other modal tips are marked seen, and the chat lines met are printed once.
- Spike 161-1 (timing): the first talent-point level is 10, about 2.5 h in, so the three modals fall at about minute 1, 2.5 h and 2.7 h. Spike 161-2: the spec's « ? » alert and its box landed on the chat. Spike 161-3: the 440 px modal fits at 1152 and 1512, with a tightened header.
- No « show less at the start »: the micro-menu stays whole.
- The guild hint anchors on a `<span data-eval>` around the « Évaluer » label, not on the plan's `[data-audit]`: `data-audit` exists only with a member selected.

## Rejected

- The client's « ? » alert and its 360×190 box (it collided with the chat; replaced by the modal and the hints).
- A sim « moment » event (the UI derives the moments from the events it drains).
- The « 3 tips in the first 10 minutes » cap, and a « level 5 » cutoff.
- A « show less at the start » variant of the micro-menu.

## Open

- Per-hero class tips (talents, spells).
- The client's `tutorialframe` art is not used: it would need a mapping in `tools/lib/ui-spec.ts` and a `client:pixelize` on the owner's machine.
- A flake seen once at the gate: `alchemy.spec.ts` expects a fresh 1 h elixir to read « 1 h » or « 59 m », but `timeText` rounds up, so its first second can read « 60 m ». Not touched here; to file as its own issue.
