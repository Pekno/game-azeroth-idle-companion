## Summary

- A ranged puller (a solo caster or hunter, or the first damage dealer of a group with no tank) opens a zone fight with a short cast on a monster that is not fighting yet; the monster walks in once the cast has ended. The offline catch-up plays the same fights.
- `combat.openers` names the opener per class and role; `fightCost` prices the free time (the cast and the walk); the scene holds the monster until the pull.

Closes #576

## Decisions

The plan's choices, approved by the Game Designer on the owner's behalf (Game Designer, autopilot, #576):

- Mage, Warlock, Priest, Druid (when its current form can cast the opener), Hunter and DPS Shaman open from range. Melee, groups with a tank, ambushes, packs, escorts, gathering, PvP, dungeons and raids are unchanged.
- The opener is a short cast from `combat.openers`. **Pyroblast, the owner's example, is left out** (a mage opens with Frostbolt): he can ask for it back.
- The monster's `closeMs` walk starts when the cast ends. This is more generous than CMaNGOS, where the walk overlaps the spell's flight.
- The pet, the demon and every other party member wait for the pull.
