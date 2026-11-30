---
name: skill-authoring
description: How a skill or an agent definition of Azeroth Idle Companion is written and changed - the description that gets a skill picked and names its neighbour, the body's shape (steps, one Gotchas section, a Check the agent runs itself, dated Version notes), where a lesson goes, and the files a new skill must be listed in. Use when adding a skill, editing one in `.claude/skills/`, recording a lesson an agent needs, or touching an agent's definition in `.claude/agents/`. Not for the pipeline's stages and who runs when (`docs/commands/pipeline.md`), nor for the manager's own procedure (`manager`).
---

# Writing a skill

A skill is a procedure an agent loads when the task calls for it. It only helps when it is picked, read whole and followed, so it is written for those three moments. `docs/commands/agents.md` lists every skill and persona; `tests/unit/workflow.test.ts` (« the agents and the skills ») enforces the shape below.

## The description

The description is all an agent reads when it chooses among the skills. One sentence each, in this order:

1. **What it does**, with the words the task is asked in: the command names, the file names, the symptom (« a gate went red », « `main` moved »).
2. **When to use it**: « Use when … », « Use before … ».
3. **What it is not for**, naming the neighbour that owns the nearby job: « Not for a UI picture (`client-asset`). » Two skills that could both answer a request each name the other.

At most 1,024 characters, third person, no praise.

## The body

Write for a capable agent: leave out what it already does, keep what it would get wrong. Say why a rule exists instead of writing it in capitals.

1. **One paragraph** on what is true when the procedure is done, and where the full reference is (`docs/…`).
2. **The steps**, in the order they are done, with the exact commands. Say what to look at before changing anything.
3. **`## Gotchas`**: exactly that heading, once. Each line is **the symptom as it is met** → the cause. The remedy. Grow it from real failures: when a session loses time to something, its line goes here.
4. **`## Check`**: the last step of the procedure, which the agent runs itself. Commands, and what a pass looks like (« exits 0 », « prints nothing », « the screenshot shows … »). What only a person can judge is written as « ask the owner to … and report … », never left out.
5. **`## Version notes`** (when the skill has any): « Last checked: <date> », then the facts that go stale, durations, sizes, ports, versions. They stay out of the steps, so a step is not wrong the day a number moves.

A reference too long for every load goes in a file beside `SKILL.md`, linked from it with when to read it. No file links to a second one.

## Where a lesson goes

An agent reads CLAUDE.md, its definition, its brief and the skills it loads; it never reads a session's memory. So:

| The lesson | Its place |
|---|---|
| A trap of one procedure | That skill's `## Gotchas` |
| A rule every change must follow | CLAUDE.md |
| What one persona must do or never do | Its definition in `.claude/agents/` |
| How the pipeline's scripts behave | `docs/commands/pipeline.md` |
| A story worth keeping, with its date | « Lessons » of `docs/commands/agents.md`, pointing at the line above that now carries it |

## An agent's definition

A persona's file is its whole instruction: who it is, what it reads, the rules, the report's exact form. The same care applies, with two differences.

- Its description is read by scripts and by a session choosing a helper: say what it produces and who starts it.
- It has no Gotchas section: a trap becomes a rule, with the issue and the date that taught it.

`tests/unit/pipeline.test.ts` pins sentences of several definitions (the planner's, the builder's, the Game Designer's, the spiker's): grep the test for the file's name before rewording.

## A new skill

1. `.claude/skills/<name>/SKILL.md`, `name` equal to the folder.
2. Its row in the skills table of `docs/commands/agents.md`, and its name in CLAUDE.md's list of skills.
3. The « Not for » of each neighbour now names it.
4. A fragment (`release/next/<name>/`, an empty `changelog.md`: nothing a player sees, so no version).

## Gotchas

- **The skill exists and nobody loads it** → its description says what it is, not when a task needs it. Put the task's own words in it.
- **Two skills answer the same request differently** → neither says where it stops. Add the « Not for » to both.
- **A step is wrong and nobody noticed** → it carried a duration or a count that moved. Move the number to « Version notes » and date it.
- **An agent keeps repeating a mistake a session already solved** → the lesson is in a session's memory. Write it in the skill.
- **A pipeline test fails after a rewording** → it pins a sentence of that definition. Keep the sentence, or change the test with the reason.
- **The lint fails on the manager** → it should not: `manager` is a role the owner starts by hand (`disable-model-invocation: true`), and the shape below is not asked of it.

## Check

1. `npx vitest run tests/unit/workflow.test.ts tests/unit/pipeline.test.ts` passes (PowerShell, upper-case `C:\…`): every skill names itself, has its « Not for », one `## Gotchas` and a `## Check`.
2. Read the description alone and ask whether a session with the task in hand, and no other context, would pick it, and would not pick it for its neighbour's job.
3. Every command in the body exists: `npm run` lists the script, the path is in the repo.
4. `docs/commands/agents.md` and CLAUDE.md name the skill.
