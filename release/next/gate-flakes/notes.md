## Summary

- On GitHub's runners a failed e2e test is retried once. One that passes is flaky: the gate stays green, QA's report lists it and files a `bug` issue.
- QA gets two fix rounds instead of one.
- The builder may not loosen a test to get past a flake.

## Decisions

- Retry in Playwright rather than rerunning shards (the owner approved the plan after #161).

## Rejected

- Raising the fix rounds alone: more builder runs spent on flakes.
