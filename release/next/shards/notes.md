## Summary

- A balance run can be cut across machines: `balance.ts --shard i/n --raws <file>` plays every n-th unit and writes their raws, and `--fromRaws a,b,c` renders the shards as one run, with the numbers of a single run.
- The pipeline's gates cut the `raid` block in four (`SHARDED` in `tools/workflow/fanout.ts`); `takeSnapshot` renders the shards with the balance script of the tree they ran.
- A side of a measure is cut only when its own commit knows `--shard`; an older base runs the block whole, so a measure may take 90 minutes and the stage's job 360.

## Decisions

- **Shards by unit, not by a seed offset.** A block aggregates its units' raws (medians, win rates), and aggregated snapshots cannot be merged; the raws can. The units' list is already what the worker threads share, so a shard is every n-th unit of it.
- **Released at once** (the owner, 2026-11-29, when told the `raid` block barely fitted: « When is the fix ? », then « Please have it released asap »).

## Measured

- #13's first measure (gate run 46244823762, 2026-11-29), the `raid` block whole on one runner: 38 minutes for the branch, 65 for its base, against a limit of 75.
- `zone,combat,bosses` on the owner's PC: 273 units, whole and as three shards rendered by `--fromRaws`: the same lines, the same 1,467 metrics, the same series.
- Not run on a hosted runner before landing: a sharded `raid` part. The first measure that asks for `raid` on a branch caught up with this change is that trial.
