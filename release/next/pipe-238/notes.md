## Summary

Closes #238

- Everyone has a second hidden Maîtrise, « JcJ », drawn from the name alone and independent of the JcE one (today's, every PvE reader untouched). The road's PvP fights (hero, partner, enemy players) read it; it grows and is found out from those fights; training takes either kind.
- The guild pane shows both with their own evaluation, a « JcJ / JcE / hybride » line among the tags and two training lines; the character sheet, Inspect, the party tooltip and the contact, applicant, former member and stranger panes name both.
- Save: four fields added to v4 without a bump (`pvpMastery` of the hero and of a member, `insightPvp`, `train.kind`), sanitized.

## Decisions

- The tags move the JcE Maîtrise only; « hybride » when both reach « bon » (65), else the higher, a tie reading JcE; no PvP claim until #240; one « Évaluer » button; the roster's column stays JcE.
- Numbers (invented, in config): +0.1 × (100 − JcJ) / 50 per road PvP fight, +10 % of evaluation per fight, half on a loss, nothing when every enemy is gray.
- **Slot rule, a departure from the spec to approve:** the evaluation slot frees at JcE 100 as today, and the JcJ evaluation goes on without a slot for a member under evaluation or whose JcE is known, because the road gives about 1.5 PvP steps an hour and none in a raid or dungeon.
- « Entraîner » moved from the foot strip to the pane's « Entraînement » block (one button per kind).
- In the guild pane, the professions and the order button now sit below « Avec toi » (the plan's fallback), so « Avec toi » stays visible without a scroll once the two Maîtrise rows are in; step 15's fold check is kept.

## Open

- The `pvp` block's before and after (share of steps won, 40-58 % reference; new `pvp.climb.pvpMastery`) is heavy and is the cut's full report, not measured here.
