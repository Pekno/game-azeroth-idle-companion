## Summary
- `valueDollOf` (`tests/unit/helpers/gear.ts`) dresses a test's hero in real items by the strangers' own value rule.
- The par test uses it and one 0.8–1.2 bound for every class, no exception left. No `src/` change.
- Docs: `combat-engine.md`, `test.md`, `loot-and-gear.md`. The old `mate.spPerLevel` aside is dropped: it no longer exists in `src/sim/config/`.

Closes #40

## Decisions
- Option 1: hero and stranger compared in the same rule (the owner approved it with the spec; the Game Designer approved the plan on autopilot, #40).
- The balance blocks keep the procedural green doll, so the refs stay comparable.

## Rejected
- Option 2, lowering the strangers' gear share: it undoes the Pawn rule for them alone.
- Option 3, keeping the widened bound: it hides regressions.

## Open
- Follow-up: measure the par gap on a hero who picks by value in play, before any balance block moves off the green doll.

## Measured
Stranger / hero damage ratio (`b / a`), 2026-11-30, all inside 0.8–1.2 (before: priest 60 ≈ 1.42, hunter 20 ≈ 1.34):
- Level 20: Guerrier 0.961, Paladin 1.000, Voleur 0.962, Prêtre 1.000, Mage 1.000, Démoniste 1.000, Chasseur 1.000, Chaman 0.856, Druide 1.000.
- Level 60: Guerrier 0.869, Paladin 1.000, Voleur 0.973, Prêtre 1.000, Mage 1.000, Démoniste 1.040, Chasseur 1.000, Chaman 0.842, Druide 1.000.
