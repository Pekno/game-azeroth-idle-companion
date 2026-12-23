## Summary

- A ranged puller (a solo caster or hunter, or the first damage dealer of a group with no tank) opens a zone fight with a short cast on a monster that is not fighting yet; the monster walks in once the cast has ended. The offline catch-up plays the same fights.
- `combat.openers` names the opener per class and role; `fightCost` prices the free time (the cast and the walk); the scene holds the monster until the pull.

Closes #576

## Decisions

The plan's choices, approved by the Game Designer on the owner's behalf (Game Designer, autopilot, #576):

- Mage, Warlock, Priest, Druid (when its current form can cast the opener), Hunter and DPS Shaman open from range. Melee, groups with a tank, ambushes, packs, escorts, gathering, PvP, dungeons and raids are unchanged.
- The opener is a short cast from `combat.openers`. **Pyroblast, the owner's example, is left out** (a mage opens with Frostbolt): he can ask for it back.
- The monster's `closeMs` walk starts when the cast ends. This is more generous than CMaNGOS, where the walk overlaps the spell's flight.
- The pet, the demon and every other party member wait for the pull. The puller's own melee waits too (not a hunter's, whose dead zone holds it already; nor a shot or a wand): without that, a DPS shaman's weapon struck the monster in the instant the bolt left, and before the pull when the bolt missed.
- **Beyond the plan, in the estimate:** the free time priced is the cast and the monsters' walk (`closeMs`), not the cast alone, which priced a mage's fight 39 % over the engine.
- **Beyond the plan, in the estimate:** `fightCost`'s pet branch gets no free time (the plan said both branches): the opener puts the monster on the caster before the pet may act.

## Open

- **Climb, Druid seed 7:** level 60 at 294.0 h before, level 58 at the 300 h cap after. It ran 6 h under the cap, the other Druid seed did not move and the comparison does not flag it, but two seeds cannot tell it from noise.
- **Casters gained, melee did not** (`zone-class`): the Priest was level with the Warrior and the Rogue in XP a minute and is now about 10 % ahead of them; the Warlock gained the most but stays far behind. Not tuned. An issue for the owner is due (the builder cannot open one). `docs/design/audits.md` has no open class-parity finding, so this answers none and worsens none.
- **A hunter below level 6 has no opener** (no Arcane Shot yet, and Auto Shot is not in `combat.openers`): he pulls as before. Should Auto Shot open for him?

## Measured

Base `03b72c0` against this branch, same seeds, on the pipeline's runners (`combat`, `zone-class`, `climb`). Measured before the review's fix that holds the puller's melee until the pull (it moves only the first blows of a puller who swings); not measured again.

**`zone-class`** (XP a minute, a new hero of each class):

| Class | Before | After |
|---|---|---|
| Warrior | 149 | 149 |
| Paladin | 98 | 98 |
| Hunter | 124 | 124 (its hero is too low to have an opener) |
| Rogue | 152 | 152 |
| Priest | 150 | **166** (+10 %) |
| Shaman | 75 | 75 |
| Mage | 98 | 98 |
| Warlock | 69 | **80** (+17 %) |
| Druid | 125 | 126 |

**`combat`**, per class, mean of its six levels: no metric moved beyond the noise. Its engine fights ask for no opener, so time to kill and life lost cannot show the pull's effect (`zone-class` measures neither).

| Class | Seconds to kill, before and after | Life lost a fight, before and after | Deaths an hour of zone play, before → after |
|---|---|---|---|
| Warrior | 19.3 | 46 % | 1.7 → 1.7 |
| Paladin | 18.6 | 14 % | 0.3 → 0.3 |
| Hunter | 10.4 | 3 % | 1.0 → 1.0 |
| Rogue | 11.8 | 19 % | 0.0 → 0.0 |
| Priest | 15.7 | 25 % | 0.0 → 0.3 |
| Shaman | 12.9 | 11 % | 0.3 → 0.3 |
| Mage | 12.9 | 34 % | 0.0 → 0.3 |
| Warlock | 13.3 | 1 % | 0.0 → 0.3 |
| Druid | 14.7 | 35 % | 0.3 → 0.3 |

Each 0.0 → 0.3 is one level of six going from 0 to 2 deaths an hour (one death in 30 minutes of play): inside the noise.

**Climb.** It plays only Druids (seeds 3 and 7) and Warriors (the other six), so it has no hours or deaths for the caster classes.

| Climb, seeds | Before | After |
|---|---|---|
| Warrior, hours of each seed | unchanged | unchanged |
| Druid seed 3 | 300 h cap, level 54 | 300 h cap, level 54 |
| Druid seed 7 | 294.0 h, level 60 | 300 h cap, level 58 |
| All eight, simulated hours | 298.1 | 298.9 |
| With dungeons | 254.7 | 253.7 |
| Zones' rates | 419.4 | 418.6 |

Deaths an hour in the climb, all eight seeds (the block does not split them by class):

| Levels | 1-10 | 11-20 | 21-30 | 31-40 | 41-50 | 51-60 |
|---|---|---|---|---|---|---|
| Before | 1.42 | 2.09 | 2.51 | 2.14 | 1.70 | 1.35 |
| After | 1.38 | 2.04 | 2.61 | 2.27 | 1.74 | 1.38 |

The one climb metric the comparison reports as moved is the first mount's gain: -0.11 → -0.08.

**The gap with CMaNGOS.** There the monster starts walking when the spell hits it, while the missile is in flight: here it waits for the cast's end, then walks `closeMs`. The opener missiles in `world.json` fly at 20 to 40 yards a second over 30 to 35 yards, so the free time is longer than CMaNGOS's by up to about 0.75 to 1.75 s (about 1.1 s for Frostbolt; Smite has no missile).
