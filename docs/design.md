# The design (`docs/design/`)

The vision, the decisions and their reasons, the balance references and the roadmap of "Azeroth Idle Companion".
Until v124 they lived in notes of the owner's Obsidian vault; those notes were ported here and deleted on 2026-11-13, so nothing outside the repo is needed or to be kept in sync.
Update the page of the topic you touch when you change it, and record a decision or a rejected idea under its topic in `docs/design/decisions/<topic>.md` (the version's `notes.md` fragment carries it to the pull request description too).

This layer's detail is a folder of topic pages (docs/design/); read the page of the topic you touch.

- `docs/design/vision.md`: the target design: zones, dungeons and raids tiers, the finder, loot ethics, the guild, extensions.
- `docs/design/decisions.md`: the index of `docs/design/decisions/<topic>.md`: every decision and every idea rejected, with its reason, by topic.
- `docs/design/balance.md`: the balance references: what the numbers are measured against, and which committed ref to read.
- `docs/design/architecture.md`: the layers, the seeded simulation, the content and the pictures, the import, Supabase.
- `docs/design/pokecatch.md`: what is taken from Poke'Catch (the idle pace, the offline catch-up, the juice) and the backlog of effects not yet ported.
- `docs/design/data-and-rights.md`: the data sources (CMaNGOS classic-db), the client's pictures, why there is one world and one look.
- `docs/design/roadmap.md`: what is done, by theme, and how to list what is open: only on GitHub, by label.
- `docs/design/history.md`: the versions v1 to v124 in one line each, and the known limits.
- `docs/design/audits.md`: the findings of the two audits of the game loop and the endgame, each with its status (fixed, open, superseded).
