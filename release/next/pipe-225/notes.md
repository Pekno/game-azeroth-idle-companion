## Measured

Stages 1-3 (family modifiers, tamed pets, pet XP), this branch (`717d717`) against its base `d8d659f`, same seeds, on the pipeline's runners. Only moves beyond the seeds' noise are listed. CONFIG differs in `pet.tame` and `pet.xpFactor` only.

| Block | Metric | Base | Branch | Move |
|---|---|---|---|---|
| combat | Hunter lvl 58 DPS | 208 | 242 | +16.1 % |
| combat | Hunter lvl 58 time to kill | 18.8 s | 16.1 s | -13.9 % |
| combat | Hunter lvl 58 life lost (share) | 0.09 | 0.03 | -60.5 % |
| combat | Hunter lvl 45 DPS | 147 | 168 | +13.8 % |
| climb | mount.gain | -0.04 | -0.03 | +5.1 % (the one metric beyond noise) |
| zone-class | all | | | no move |
| dungeons | 95 compared, 16 moved, all small (-25 % to +6 % on counts of 3-7 runs; incidents +6 %, a pair of `gaveUpBy` run counts down by one) | | | within a few runs of noise; no pet-specific row |

Reading: the family modifiers and the shared growth make hunters stronger at 45 and 58 in `combat` (the race beasts' own `petStats` are replaced). The climb's pace did not move. Dungeons show no clear direction.

Not measured: a race beast against a tamed pet at hero level - 5, and enemy hunters before and after. The pipeline's blocks do not cut those rows, and this step ran no code of its own (the plan forbids a before/after run by hand). I did not measure them.

## Open

- The hunter's combat DPS rises 14-16 % at levels 45 and 58 with the family modifiers. This is the world's own numbers, not a tune, but it is a balance follow-up for the owner to judge.
- The race beast against a tamed pet at hero level - 5, and enemy hunters' strength, are still to measure (a follow-up issue).
