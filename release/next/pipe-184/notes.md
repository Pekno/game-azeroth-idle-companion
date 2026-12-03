## Summary

Closes #184

- The pipeline labels an issue `needs: local` itself, from three sources: a body line starting with `Local:` or `Importer lane` when the issue enters (`pipe:refine`, `pipe:plan`), a `needs-local: yes <reason>` line in a refine's or a plan's hand-off, and the owner by hand.
- The label now blocks every stage but the landing (refine, plan, build, review, QA and its gates) at `pipe:blocked`, for features and bugs; the comment names the step that needs the PC.
- Both body markers match only at the start of a line (after an optional bullet or `**`), never mid-sentence or in a `>` quote.

## Decisions

- Q1 (a): every stage blocks, the landing excluded: an issue only reaches `pipe:land` after its build and QA ran on runners, and the landing is the way into `pipe:local` (« two labels, not one »).
- Q2 (a), anchored at a line start: this issue's own body quotes « Importer lane » mid-line, so the recommended match anywhere would have flagged #184 itself.
- The pipeline never removes the label; a later `no` leaves it. Adopted issues skip the body-marker check.
- Recorded as decided on #184 by the plan's approval (Game Designer, autopilot), 2026-12-02, not as the owner's own words.

## Rejected

- Deciding from the plan's file paths: outside the spec, and a guess.
- Removing the label automatically: outside the spec; the owner removes it once the work is done by hand.
