## Summary

- The automatic-travel checkbox (world map, Aventure window, help text) is labelled « Voyager automatiquement vers la meilleure zone », and its tooltip says what the planner does since #339.
- A trip that starts on foot is said « à pied », not « à pied → à pied » (`wayText`).
- The e2e step « travel-and-flight » redraws the frozen map once before it takes the checkbox's node: the « Trajet » line is priced from where the hero stands, so the map last drawn could be a second stale and the first touch rebuilt it (red twice in the gate, green alone).

Closes #356

## Decisions

- The owner, 2026-12-13: « Yes change the label, do it ». The old label dated from the rule "leave a zone that turned grey".
