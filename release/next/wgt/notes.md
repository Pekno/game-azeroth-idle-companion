## Summary

- `tests/unit/walk-grids.test.ts` « the land is one » floods every zone's grid from its home and takes about 25 s alone, over vitest's default 20 s: it timed out on `main`, alone and in every gate (#275's landing on the runners, #276's on the owner's PC, 2026-12-13). It now has 120 s of its own. Nothing else changes.

## Measured

- Alone on the owner's PC: 24 s of test time; it passes with the longer timeout.
