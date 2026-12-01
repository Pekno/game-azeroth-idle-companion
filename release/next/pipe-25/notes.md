## Summary
- The guild window gets a fourth tab, « Classement »: the faction's top 10 guilds and the hero's own, ranked by raid bosses killed. The rivals' counts are a pure function of their place and the weeks since the hero's guild was founded; nothing of them is saved.
- Every 6 h of game time a rival courts one free member under 40 loyalty, who decides within an hour; « Lui parler » gives +10 loyalty for 5 po. While away the pilot talks, at most one courtship runs, and the return summary lists it.

Closes #25

## Decisions
- (Game Designer, autopilot, #25) Both halves are built; « Lui parler » +10 loyalty for 5 po; the real raid count; the clock is the weeks since founding; no flag for « Première »; the courtship is saved and played while away; no tag on a poached member.
- Both halves are departures from Classic, with invented numbers (`CONFIG.rivals`); rivals have no attunement, members or doors, so the hero never courts theirs (flavour).
- The fields live on `SaveV4.guild` (one `courtship` record, one helper sanitizer); poaching draws on `rng.rivals`, forked last, so no other draw moves.
- The ranking's rows use `data-ksel` (the recruit tab owns `data-rsel`); the hero's row is green, not a gold class. `poachIn` starts at 0 for a new guild (the plan's default), so the first whisper can come on the first tick after the charter.
- Pace: `top / (1 + i / mid)` bosses a week, ±15 % jitter from the name's hash; ties by the earlier week, then a rival first; « Le laisser » and the rival member count are cut.
- The end-of-courtship bar is `max(leaveBelow, leaveFloor)`; a `loyal` member is never courted.

## Measured
Left for the batch gate.
