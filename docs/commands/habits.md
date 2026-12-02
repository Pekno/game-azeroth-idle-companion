# After changes, fonts and imports

Part of the commands' docs (docs/commands.md).

- **After non-trivial changes,** run `npm run check && npm test && npm run e2e`, and look at the screenshots.
- **After balance changes,** while working run `npm run balance -- --blocks <the blocks the change touches>` (`npm run integrate -- … --plan` names them) and compare with the latest ref that holds them (the full ref is `balance/refs/124-5656447-full.json`), from the terminal or the dashboard; the heavy blocks (not the climb, which `integrate` and `land` run since issue #178) are measured by the cut's full report, and the new ref is for after the cut, on `main`; a ref is pinned only when the owner says so.
- **Fonts** are the client's, in `client.json` (Friz Quadrata, Morpheus, Arial Narrow, Skurri: the CSS bullet below): the game requests nothing outside its own files.
- **Imports use explicit `.ts` extensions** and only erasable TypeScript syntax (no enums, namespaces, parameter properties), so `node` runs the sim and `tools/` directly.
