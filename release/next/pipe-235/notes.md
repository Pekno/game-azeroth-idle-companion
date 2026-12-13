## Measured

`npm run balance -- --blocks calendar` (12 seeds, Molten Core, the raid block's guild of 40 at 60), an absent raid night beside the same night present:

| | away | present |
|---|---|---|
| bosses down | 9.4 | 8.8 |
| wipes | 0.4 | 0.7 |
| CPU of the catch-up | 24.1 s (bar 10 s) | n/a |

The `calendar` block took ≈ 280 s of compute for the whole run.

## Open

- The absent raid night's catch-up costs 24.1 s of CPU, over the 10 s `awayBarMs` bar. The spec keeps the real run; the owner chose « a real run, if the measure fits », so this goes back to him before the branch lands.
