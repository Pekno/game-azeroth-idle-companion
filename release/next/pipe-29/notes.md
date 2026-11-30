## Summary
- `base.json` gives each class a `hero.talentLines` map: every talent line on a class's role rotations is `"push"` (damage, cooldowns) or `"room"` (defensive, crowd control, interrupt, utility). The classes validator refuses an unmarked, unknown or off-rotation line.
- `rotationOf` gives a held `"room"` line only the slots the other held lines leave free out of the ten; `"push"` lines behave as before.
- Build rotations and form bars are untouched.

Closes #29

## Decisions
- Option 3 of the issue (the owner, 2026-11-14): mark per line in `base.json`.
- Build (`buildLines`) and form bars are out of scope: build lists are curated (the Frost build lists Ice Block and Ice Barrier on purpose), and the issue speaks of the role's default rotation.
- (Game Designer, autopilot, #29) Holy Shield is `"push"` (the tank's damage and threat line); Intimidation was proposed as `"room"` (crowd control) but a class test pins it on a `rotationOf` bar, so it is `"push"`.
- The hero reaches the role's rotation with talents only when no variant's rotation lists a talent line they hold (`matchingVariant`): a mage holding Ice Block alone already plays the Frost build's bar, so this rule is a guard.

`"room"` lines, for the owner's check: Last Stand, Concussion Blow (Guerrier); Blessing of Sanctuary, Repentance (Paladin); Silence (Prêtre); Ice Barrier, Ice Block (Mage); Dark Pact (Démoniste). Chasseur, Voleur, Chaman and Druide have none.

## Measured
Left to the batch gate's climb (compared with `main-vX.Y.Z-climb.json`); expected flat.
