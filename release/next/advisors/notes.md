## Summary

- **Advisors before a plan and before every autopilot decision.** A few specialists each write one opinion on the question through their own lens: a stance, their confidence, pros, cons and risks. The planner or the Game Designer (the chair) weighs them, decides, and ends its file with an `## Advisors` section saying which it followed and why.
- **Five advisors**, in `.claude/agents/advisor-<id>.md`, each on Sonnet, read-only, writing one file:
  - the UX/UI designer;
  - Classic & balance;
  - GitHub & runners;
  - efficiency & performance;
  - the game loop: how a feature sits in the cycle from level 1 to the endgame, present and away.
- **The panel is picked by a script** (`tools/pipeline/advisors.ts`, `advisorsFor`), at most three. A label counts 3, then the lane's paths and the lens's words are counted, not just found. A feature being designed always hears the game loop, and a stopped build or release hears the runners' specialist alone.
- **`pipeline-hosted.yml`** runs `panel`, then `advise` (one runner per advisor, side by side). `tally` checks whether their stances differ; if they do, `rebut` has each advisor answer the others once. The chair's job then reads every file from the artifacts. A failed or silent advisor leaves the chair to decide alone.
- **The ledger** gets a « 🧭 <advisor> » row for each advisor's run.
- New commands: `stage.ts panel`, `stage.ts tally`, and `stage.ts brief --advisor <id> [--rebut]`.

## Decisions

- **Built at once** (the owner, 2026-11-29: « have a multiple agent with specific perso weigh pro on cons depending on the complexity of the question … The idea is to have persona ready to loop and "help" other agent decide on what's best instead of relying on their own judgement »).
  - His choices: the autopilot's stops and the plans first.
  - The cast: the UX/UI designer, Classic & balance, GitHub & runners, and efficiency (« Efficiency would also cover Performance »), plus « one dedicated to game loop, and how feature are integrated well in the cycle of the game ».
- **Advisors inform, the chair decides.** A vote would leave nobody answering for the call. The chair has to meet or argue a real risk an advisor names, never ignore it.
- **They work alone, then answer once.** Each forms its view without seeing the others. They answer each other only when their stances differ, and only once. Anchoring and endless debate are the two ways a panel fails.
- **A script picks them, not an agent.** A persona starts no agent (`docs/commands/agents.md`).

## Rejected

- **Advisors in the build, review and QA loops:** minutes on every round for little gain.
- **Calling an advisor when a pattern merely appears:** tried first, and it called four advisors on every open issue. Every plan says « release », « balance blocks » and « screenshots ». The patterns are now counted and need 3 points.

## Measured

- Panels the scoring picks on the open issues (plan stage):

  | Issue | Panel |
  |---|---|
  | #53 unit frames | UX/UI designer, game loop |
  | #52 dungeon breaks | Classic & balance, game loop, UX/UI designer |
  | #43 `release --land` bug | GitHub & runners |
  | #24 moving over the map | game loop |
  | #12 class balance at 60 | Classic & balance, game loop |
  | #3 Cured Rugged Hide | Classic & balance, game loop |

  On this batch's members as decisions: #15 hears Classic & balance and the game loop; tracking issue #54's gate hears Classic & balance.
- A dry run on #53: the UX advisor's brief, a tally of two opinions that disagree (« ux, game-loop answer each other once »), then the planner's brief carrying both opinions.
- Unit tests: `tests/unit/pipeline.test.ts`, 152 passed.
- Not tried on GitHub before landing: the `advise`, `tally` and `rebut` jobs and the artifacts between them. The next plan or autopilot stop is that trial, and a failed advisor job leaves the chair alone.
