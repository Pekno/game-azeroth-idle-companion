## Summary

- Closes #417. A zone-change route with no flight leg is walked at its Town legs (no flyer lifting off or gliding in), and the minimap follows the route's walk legs (`RouteLeg.fromAt`/`toAt`, saved and sanitized).
- The route itself was already one coherent walk (Dijkstra by time over the known masters); the bug was the scene and the minimap, not the route.

## Decisions

- `fromAt`/`toAt` are stored on the saved `RouteLeg` as the fallback the decision allows: a walk's ends are the hero's own position at take-off and the destination's spots, which are not named content (`from`/`to` are only display names, e.g. « Shadowprey Village »), so the points cannot be recovered at render time from the content. Both are sanitized (a pair of finite points within ±20 000 or none); an old route without them loads unchanged and its minimap holds still on a walk.

## Open

- The minimap's map picture does not switch to the destination zone's once the dot leaves the start zone's box on a long walk (the dot follows the walk, the picture stays the start zone's). Not built here.
