## Summary
- A hero's default spec is its damage role for every class (`soloStyle`), with that tree's suggested build; tank and heal stay a free pick at creation and at the trainer. A save with a valid `role` keeps it.
- `CONFIG.offSpec.statK` goes from 0.85 to 1 (the lever stays in the config, a no-op in the code).
- The balance report gains a heavy `plateau` block (level 60: gear score, blues, purples, runs, wipes).
- The climb levels on the damage build by itself, with no tool change.

Closes #26

## Decisions
The owner's five answers of 2026-11-14 (`docs/design/decisions/xp-and-pace.md`):
- Tanks and healers levelling slowly alone is Classic's rule, not compensated: a hybrid's solo role is its damage role.
- The climb levels its hero on a damage build, as a player would.
- Level-60 dungeons in greens and the 50s' economy: nothing moves monster-side without Classic's numbers.
- `offSpec.statK` goes to 1: the talents already suit one spec.
- The new full ref is pinned only when the owner says so.

## Measured
Measured by the pipeline on GitHub's runners (the plateau's base could not run: it has no `plateau` block). Climb: base `ef7a807` against this branch.
- Climb, 8 seeds: 200.2 h → 173.5 h solo (-13 %), 148.9 h → 134.6 h with dungeons; levels 51-60 467 → 428 min a level. The fall is a change of hero (a damage build instead of Restoration), not a sim improvement.
- Plateau, 6 seeds × 60 h: GS 654 → 933 (10 h) → 1,156; 4.7 blues/h, 4.2 purples/week, 1.6 runs/h, 1.0 wipes/run.
- Level-60 dungeons in greens: 2.13 wipes a run, 33 % gave up (same at `statK` 1 and 0.85: not moved by this work); a finding for the owner, nothing tuned (`docs/design/audits.md`).
- Offspec, `statK` 1 against 0.85 (12 seeds): Ombre as healer 0.25 against 0.33 wipes a run, 1.5 against 1.6 runs/h, GS 161 both: inside the noise.
- Not run: `offline` (a pre-change save keeps its explicit role; a new hero's away dungeons queue as DPS).
- Plateau counting: the plateau figures above were measured before a fix to `plateauSeed`, which counted a run twice when its summary was still on the game at a one-second check (about one run in fifty: runs, wipes, blues and purples a little high). The block is fixed and its figures were not re-measured. Purples are the hero's own: a dungeon's `won` purples, and a raid's epics given to the hero.

## Open
- The level-60 dungeon wall (2.13 wipes a run and 33 % of groups giving up in a full doll of greens, against 0.33 and 17 % in v129) is left for the owner, nothing tuned (`docs/design/audits.md`). The pipeline's session has no way to open the issue: the owner or the manager files it as a `decision`.
