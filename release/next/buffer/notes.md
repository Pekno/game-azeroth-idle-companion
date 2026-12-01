## Summary
- The pipeline's `gh` readers had no `maxBuffer` (Node's 1 MiB default): `gh issue list --json comments` passed 1.1 MB, so `board` and the scheduled poll crashed (poll failed 2026-12-01 05:59 UTC, thumbs-up unread). Raised to 256 MiB in `stage.ts`, `progress.ts` and `comment.ts`.
