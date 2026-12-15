## Summary

- The unit menu hover glow now spans the menu's padding box (`inset:0 -5px`) instead of overflowing the border by the cap width. Only `#unitMenu` uses the rule.
- Kept `inset:0 -5px` on the `::after` rather than the margin/padding on `.umi` the plan named: the glow is painted at the same place (the border's inner edge). `e2e/party-frames.spec.ts` asserts the hovered line's `::after` falls inside `#unitMenu`'s inner rect within 1 px, and saves `unit-menu-hover.png`.

Refs #420
