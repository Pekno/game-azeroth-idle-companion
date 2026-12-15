## Summary

- One dropdown component (`src/ui/dropdown.ts`, its pure model in `dropdown-model.ts`) in the client's UIDropDownMenu look: its box and gold arrow, a list on the tooltip's border, the client's check on the picked row, the unit menu's hover line; mouse and keyboard.
- The 18 native `<select>`s of `src/ui` (finder, Aventure and the inn's picks, the invitation pop, the guild's filter, calendar, loot rule, trade and trade orders) moved onto it.
- `tests/unit/no-native-select.test.ts` bans `<select` in `src/ui`; `tests/e2e/dropdowns.spec.ts` plays them at ×8.
- No sim, save or content change; no new picture.

Closes #418

## Decisions

- An open list stays open while its box's id, options and value hold, and closes without a pick otherwise, instead of the spec's « a re-render closes it »: windows re-render constantly (Game Designer, autopilot, #418).
- The picked row wears the client's `UI-CheckBox-Check` picture, not a glyph.
- The workshop's `<select>`s are kept; the ban covers `src/ui`.
- A list over 10 rows scrolls in a 10-row window with the game's scroll bar.
