## Summary

- Closes #417. A zone-change route with no flight leg is walked at its Town legs (no flyer lifting off or gliding in), and the minimap follows the route's walk legs (`RouteLeg.fromAt`/`toAt`, saved and sanitized).
- The route itself was already one coherent walk (Dijkstra by time over the known masters); the bug was the scene and the minimap, not the route.
