## Summary

- The minimap's marks name themselves on hover, with the zone map's tooltip (`markTip`): a vein or herb, the route's swords, inns, flight masters, vendors, quest marks, the destination. The marks the last frame drew are the hover areas, tested on the pointer, so nothing is rebuilt as the hero moves and a click on the minimap is unchanged.
- The road moments' ★ was drawn on the zone map's layer but at 10 px (an icon is drawn at a whole multiple of its own side, and 14 px asked rounded to 1 x 10), yellow on the green map: it is now drawn at 20 px with a double dark halo, and the spec asserts it, its tooltip and that it goes with the outing's budget.
- A town with more than seven tabs (a capital's ten) lays them on two rows under the merchant frame; towns with two to seven keep one row. The quartermaster spec checks no label is clipped, outside its tab or touching another, at 1152 and 1512.
- Closes #539
- Closes #531
- Closes #521

## Decisions

- #539: the hover areas are a pointer test on `#mm` against the drawn marks' boxes, not a DOM layer: a layer over the canvas would take the clicks (the minimap must keep opening the map, and give no order, #494) and would have to follow the hero every frame.
- #521: two rows rather than narrower tabs, as the client stacks tab rows; labels are never shortened.
