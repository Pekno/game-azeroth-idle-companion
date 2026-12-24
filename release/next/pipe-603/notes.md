## Summary

- `death-release.spec.ts`, the dead night elf mate: the staging wrote `maxHp`, a field the sim does not have (it is `hpMax`), so the « unkillable » monster was cut back to its real life at its first stat recompute. Since the ranged opener (#576) the hero kills it before it reaches the mate.
- The test now sets `hpMax`, and waits for the pull to land (`pulledAt`) and for every foe to hold a target before forcing the mate down. A test-only change: no game fault found.
- `tools/workflow/scope.ts` now runs this spec on combat changes (#576's gate did not include it).

Closes #603
