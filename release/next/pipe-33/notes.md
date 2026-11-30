## Summary

- A tryhard, quitter (tank) or ragequit guild companion now leaves the road group at `memberLeaveK` of the tag's lever, loses `leaveRunLoyalty` (no renown) and sulks `roadSulkMs` before `companionWalk` brings them back.

Closes #33

## Decisions

- The owner accepted every recommendation (2026-11-30): the companion leaves for a tag; ragequit is treated like tryhard and quitter; the cost is loyalty only.
- The sulk is a fixed 15 min of game time, `CONFIG.guild.roadSulkMs`, with no draw: a design number, not Classic's. It is saved as `MemberSave.sulk` (added to v4 without a bump), counts down in the catch-up, and keeps the member off the road group only (still online, queueable, in their own dungeons and the raid).

## Open

- If loyalty floors out over an 8 h catch-up, the follow-up is a longer sulk.

## Measured

Not measured by the builder: the blocks the plan names (`zone`, `zone-grouped`, `outing-length`, `zones`, `climb`, `guild`, `guild-run`, `traits`) run in the gates.
