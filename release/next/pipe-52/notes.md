## Summary

- A dungeon's or raid's break (between pulls, after a wipe) is drawn on the scene: no monsters, every member seated eating or drinking, healers casting real heals with the fight's effects and numbers.
- Healers heal the lowest members first, paid in mana, then drink; `dungeon.restHeal` is removed.

Closes #52

## Decisions

- The owner, 2026-11-29: « in dungeon and raid the party drink and eat on the game screen not the map […] have the healer heal the people with low HP before drinking »; 2026-11-30: the two recommendations confirmed.
1. Healers heal only up to the break's floor (`restTo`), lowest first.
2. Heals cost real mana; the healer's drink is part of the break.
3. The heals add to the regen and replace nothing (partners keep `perSecond`).
4. A casting healer neither eats nor drinks.
5. The amount is the expected value: no roll, no rng draw.
6. No monster is drawn during a break.

## Rejected

- The heals replacing the healed partners' food: a gate.

## Measured

Break lengths, 50 → 99.5 after a wipe, five seats (unit test, before: ≈ 5.5 s healed / ≈ 12.5 s alone with the free `restHeal`): with a healer 9.3 s; alone 7.2 s with food, 12.4 s without. Ten seats 11.9 s; raid of 40 10.2 s; between pulls from 60 % 2.6 s.
The integrate gate's climb and dungeon comparison is not run in this step: see the gates.
