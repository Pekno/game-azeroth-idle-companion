# The dropdown

Every pick-one-of-a-list control of `src/ui` is the game's own dropdown, never the browser's `<select>` (the owner, 2026-12-15, #418). `tests/unit/no-native-select.test.ts` fails when a file of `src/ui` holds `<select` or `HTMLSelectElement` (the workshop, `src/workshop*`, keeps its own).

## The component

- `src/ui/dropdown-model.ts` (pure, no DOM): `dropdownHTML(spec)` makes the closed box, a `<button class="sel dd" data-dd="<id>" data-value data-opts>` with the picked label in `.ddv`; a value not in the options shows the first enabled one. `ddKey` is the key machine, `ddPlace` the list's placement, `ddScrollTop` the scroll that keeps the lit row in view.
- `src/ui/dropdown.ts` (the DOM side): `dropdown(spec)` (the same function), `onPick(box, fn)` (what replaces `onchange`: `fn` gets the **value of the row clicked**, read from its `data-v` at the click), `ddValue(box)`, `closeDropdown()`, `bindDropdowns(app)`, `syncDropdown()` (once a frame from the app loop).
- A caller builds its options as data (`{ value, label, disabled? }`); a disabled row says why in its label, as the caller's wording did.

## The client's pieces

- The closed box is the client's UIDropDownMenu box (its left, middle and right pieces, from `CharacterCreate-LabelFrame`, 3-sliced by `border-image`, `--dd`) with its gold arrow button (`ScrollBar-ScrollDownButton`, `--dda`).
- The list is `#ddList`, in `.screen` beside `#unitMenu`, on the tooltip's border (`--tip`) and the unit menu's background; the picked row wears the client's check (`UI-CheckBox-Check`, `--cbxc`, the one 1.12's dropdown rows use, no glyph); the hovered or keyboard-lit row wears the unit menu's hover line (`--menuhl`), whose caps stay inside the border thanks to the list's padding. Every picture is already in the atlas.
- Its slice is `src/styles/main/common/dropdowns.css`. `#ddList` is at z-index 30: above the windows, below the item tooltip (39 and 40).

## Behaviour

- **Mouse:** a click on a box opens its list (another open one closes); a click on an enabled row picks it and closes; a click on a disabled row does nothing; a click elsewhere closes and goes through.
- **Keys:** on a focused box, Enter, Space or Down open the list on the picked row. Open: Up and Down move the lit row (skipping disabled rows, stopping at the ends, no wrap), Enter or Space pick it, Escape closes, Tab closes and leaves. The keys are caught in capture and stopped, so no window shortcut sees them: Escape closes the list and nothing else, a second one closes the window.
- **Ten rows:** a longer list shows 10 rows of 20 px and scrolls with the game's scroll bar (the quest log's).
- **Placement:** down when it fits under the box, else up, else the side with more room; at least as wide as the box and its widest row, kept on screen.
- **A re-render does not close it:** the list lives outside the windows, and each frame `syncDropdown` checks it against its box: same id, same options and same value keep it open (it follows the box); the box gone or hidden, or its options or value changed, closes it without a pick. A screen resize closes it.
