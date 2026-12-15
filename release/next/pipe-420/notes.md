## Summary

- The unit menu hover glow now spans the menu's padding box (`inset:0 -5px`) instead of overflowing the border by the cap width. Only `#unitMenu` uses the rule.
- Kept `inset:0 -5px` on the `::after` rather than the margin/padding on `.umi` the plan named: the glow is painted at the same place (the border's inner edge). `e2e/party-frames.spec.ts` asserts the hovered line's `::after` falls inside `#unitMenu`'s inner rect within 1 px, and saves `unit-menu-hover.png`.

## Measured

The spec now hovers « Exclure du groupe » and the last line « Annuler » at 1152×648 and 1512×648 and saves the zoomed menu (`test-results/screens/unit-menu-hover-<width>-line.png` and `-last.png`). Seen: at both widths the lit bar stops at the menu's border, with the border's own pixels unlit and the end caps inside the frame; the last line's bar also stops above the bottom border. The `.off` line (a disabled entry with its `.umw` reason) is excluded from the glow by `:not(.off)`, unchanged, and no entry of this menu is `.off` in the spec, so it is not photographed: not checked by eye.

Refs #420
