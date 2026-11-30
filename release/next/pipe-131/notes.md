## Summary
- Removes the Town's hand-painted banners (`banner()`, `REGISTRAR_TRIM` and its three calls in `render/inn-scene.ts`); a unit test guards that none comes back.
- Refs #131: the client's banners still have to be found and baked as Town pieces (needs the owner's PC); until then the three marks show nothing.
- The street draws the baked `bannerTrainer`, `bannerGuild`, `bannerEmissary` pieces at the `banners` marks; `TOWN_BANNERS_NONE` (render/town-style.ts) lists the styles with none baked (all, for now), `town-style.test.ts` checks the rest have all three.
