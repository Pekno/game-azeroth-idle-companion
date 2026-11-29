## Summary

- The climb block's band-by-band numbers are written `noisy`: only the climb's pace (its hours, the level reached, the seeds stuck, the halfway level, the mount's gain) and the zones' own rates by bracket count as a move in a comparison (`CLIMB_PACE`, `climbPace` in `tools/balance/blocks.ts`).
- On a batch on autopilot, the Game Designer's decisions are the owner's word for the stages after it. The review, the builder's and planner's briefs and the batch gate's QA read them as settled (`isSettlingDecision`). None of them reads its hand-backs (`escalate`), whose options are not answers.
- The batch gate's QA brief carries how a move is weighed (`GATE_MOVES_RULE`). A move that comes from what a member sets out to play is meant and goes under `## Open`, and a noisy metric never stops the gate. `changes` is for a bug, `question` only for a call nothing written settles. The same rule is in `.claude/agents/qa.md`.
- The Game Designer decides whenever it has a recommendation. It accepts a balance move that comes from a member's Classic or decided rule, and no longer reruns a failure that names its cause as a flake (`.claude/agents/game-designer.md`). The reviewer takes its decisions as settled (`.claude/agents/reviewer.md`).
- A plain answer from the owner (no command) at a stop of a batch on autopilot goes to the Game Designer with his words. The router's workflow now runs on every comment of the owner's, not only on one that starts with `/`.
- A command that Git Bash turned into `C:/Program Files/Git/go` is read back as `/go` (`commandText`).

## Decisions

- **The lessons of the batch `combat-rules` (#54), fixed with no issue** (the owner, 2026-11-29: « FIX the ISSUES WE ENCOUNTERED IN THIS WHOLE BATCH SO NEXT ONES GOES SMOOTHER AND FASTER, Don't open isue, just fix them »). The batch took a day:
  - #11 sat dead for seven hours on a build that could not fetch its pictures (fixed earlier the same day).
  - #13's builder timed out twice running `raid` blocks (fixed earlier the same day).
  - #15's review asked twice what the autopilot had answered.
  - The batch gate stopped four times, twice on Firemaw's wall and twice on the climb's band-by-band seed noise. Each time the autopilot handed the stop back with a recommendation.
  - An answer with no `/go` sat unread.
- **The autopilot's word counts downstream, on a batch on autopilot only.** The owner: « I have to deploy fixes everytime, and answer question that the autopilot have recommendation on it ». This reverses #77's « never the autopilot's decisions » for the batch gate's QA.
- **A balance move a member's rule makes is accepted, not asked.** The owner's own rule (`docs/design/decisions/raids-and-endgame.md`): « the balance references measure, they don't gate ». Firemaw's flip was accepted on these grounds, and the follow-up went to #76.
- **The climb's bands are information.** Its 8 seeds' paths diverge at the first changed draw. On #54 the batch read 1.48 quests an hour at 31-40, main 2.08, and the batch with the suspected member reverted 2.50: a revert that overshoots main by 20 % shows the band swings that much from the seeds' paths alone. The gate tested it as a mean over stable samples. The per-bracket `questsH` and `questXpShare` were also read as « the Alliance's » when they are both sides' 8 seeds; only `questsLeft` is per side (4 seeds).

## Rejected

- **More climb seeds** to make the bands readable: the climb is the gate's longest block, and the bands would still diverge per seed. The pace totals already carry what a gate needs.
- **Treating any plain comment as a `/go`:** outside an autopilot batch, a comment can be a note, and a stage that runs from it costs a runner. Only a stop on autopilot hands the comment to the Game Designer, which reads it and decides.

## Measured

- Unit tests: `tests/unit/pipeline.test.ts`, `workflow.test.ts` and `dashboard.test.ts`, 220 passed, with the new cases: `commandText`, `isSettlingDecision`, the autopilot's decisions in `ownerWords` and `ownerSince`, and `climbPace`.
- Not tried on a runner before landing: the router on a plain comment, and a gate whose QA reads the new rule. The next stop of a batch on autopilot is that trial.
