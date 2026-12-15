## Summary

- A cut's pull request body always fits GitHub's limit: past 60,000 characters (`CUT_BODY_MAX`, under 65,536 with room for the « Landed during the cut » list), `cutBody` drops the fragments' Decisions, Rejected, Open and own measures, then their Summary for a line saying each landing's own pull request holds the notes, then the end of the balance report. `Carried:` is always kept, as the landing reads it back.
- `PIPELINE_TOKEN`'s permissions include actions, read and write, wherever they are listed: a landing or a cut that catches up with a `main` which gained game code starts the e2e's gate workflow with it (HTTP 403 without it).

Closes #466

## Decisions

- The v0.197.0 cut's body was 182,000 characters (101 fragments); the pull request (#464) was opened by hand with the Summary replaced, the `Carried:` line and the cut's balance report. The fallback order follows that body: the folded notes are already in each landing's own pull request, so dropping them loses nothing.
