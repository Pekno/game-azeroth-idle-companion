## Summary

- The batch gate's QA reads the owner's own words on the tracking issue. A move he accepted after an earlier gate is listed under « Accepted by the owner » and no longer stops the gate.

## Decisions

- An owner's answer and a `/go` pass a gate that stopped on a question for him. Before, QA's brief held the members' reports and nothing of the tracker's thread: on #54 (2026-11-29) the owner accepted Firemaw's flip (« Yes, post A for question 2 too »), and every rerun would have asked it again.
- Only the owner's comments are carried (the last ten), never another account's, and never the autopilot's decisions.
