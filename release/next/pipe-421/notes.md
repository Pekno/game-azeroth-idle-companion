## Summary
- The road scene's water scrolls in from the right at walking speed: a read-only sim helper (`heroWaterAhead`) gives the route's water stretches in yards, the view keeps them as spans in road px, and the hero swims as the shore passes their feet; the far shore leaves to the left.
- While swimming the ground is opaque water (the dock's sea), with no road, grass or near props under it.
- After a lift's descent the landing scrolls away with the road instead of fading in place.
- Closes #421

## Decisions
- (Game Designer, autopilot, #421) Every `water` stretch scrolls in; the dock's sea colours are used until #406; the lift's landing scrolls away after a descent.
- Distances, not times: the helper returns yards, and one yard is `PX_PER_YD` px on land, mounted or swimming, so a shore never drifts when the pace changes at the water's edge.
- The horizon props stay over a lake (the far bank); the ship's open sea keeps its cut.
- Near drawables are cut by their whole footprint, not their anchor.
- The wading tint is kept, over the water spans only.

## Open
- #406: the client's water texture (swap inside `drawSeaGround`).
- Known limits: the escortee does not sink; a leg that ends in water leaves its bodies wading during a fight or rest.
