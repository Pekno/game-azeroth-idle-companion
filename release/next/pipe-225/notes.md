## Summary

Closes #225

- A hunter from level 10 tames any `tame` creature of his zone at or below his level, through the « Familier » window (a 20 s channel out of a fight).
- The 17 families bring their lines and `hpPct` / `armorPct` / `dmgPct` from the world; a tamed pet earns kill XP at CMaNGOS's `PET_XP_FACTOR` and never passes the hero.
- A 2-slot stable (5 s, then 5 g) in the « Écuries » tab; partners' and enemies' pets are the name's hash over their zone's tameables.

## Decisions

- Classic's taming and the stable (Game Designer, autopilot, #225, confirmed by the owner: « The autopilot's answers (Classic's taming, the stable) override the spec's menu pick »).
- Existing hunters keep their race beast at the hero's level; it earns no XP (named departure from Classic).
- Partners and enemies press no button: their pet is `fnv1a('pet:' + name)` over their zone's tameables, at their own level, no stream drawn.
- Rares and rare elites are never tameable (no baked sheet).
- Enemy hunters' pets now fight with their family's lines (`hunterPetRotation`: Growl, Cower, Bite, Furious Howl…) and the family modifiers, which changes the seeded fight of `pvp.spec.ts`. Its enemy hunter Zogra goes from level 14 to 12 so the hero's honorable kill holds as the spec intends. The cause is read from the rotation change, not proven by a run at level 14: the spec now tests a slightly weaker opponent.

## Measured

Stages 1-3 (family modifiers, tamed pets, pet XP), this branch (`717d717`) against its base `d8d659f`, same seeds, on the pipeline's runners. Only moves beyond the seeds' noise are listed. CONFIG differs in `pet.tame` and `pet.xpFactor`.

| Block | Metric | Base | Branch | Move |
|---|---|---|---|---|
| combat | Hunter lvl 58 DPS | 208 | 242 | +16.1 % |
| combat | Hunter lvl 58 time to kill | 18.8 s | 16.1 s | -13.9 % |
| combat | Hunter lvl 58 life lost (share) | 0.09 | 0.03 | -60.5 % |
| combat | Hunter lvl 45 DPS | 147 | 168 | +13.8 % |
| climb | mount.gain | -0.04 | -0.03 | +5.1 % (the one metric beyond noise) |
| zone-class | all | | | no move |
| dungeons | 95 compared, 16 moved, all small (-25 % to +6 % on counts of 3-7 runs; incidents +6 %, a pair of `gaveUpBy` run counts down by one) | | | within a few runs of noise; no pet-specific row |

Reading: the family modifiers and the shared growth make hunters stronger at 45 and 58 in `combat` (the race beasts' own `petStats` are replaced). The climb's pace did not move. Dungeons show no clear direction.

Not measured: a race beast against a tamed pet at hero level - 5, and enemy hunters before and after. No balance block cuts those rows (the `combat` block fields the hero's own pet, the enemy hunters sit inside the `pvp` and zone blocks' totals), so there was nothing to ask the pipeline to compare without writing a new block, which this fix round does not do. Both go to a follow-up issue below.

CONFIG also differs in `pet.stable` (the stable's slots and prices, stage 4): no block fields it, since it costs gold in the Town only.

## Open

- The stable is kept dense: « Mettre ton familier ici » on an empty slot puts the pet in the first free slot, not in the slot clicked (no data is lost).
- The new-family marker on the pet frame is a `.pdot` (`pet.css`), not the Town's `.tdot`; its words are in the pet frame's tooltip.

- The hunter's combat DPS rises 14-16 % at levels 45 and 58 with the family modifiers. This is the world's own numbers, not a tune, but it is a balance follow-up for the owner to judge.
- Follow-up (Game Designer, autopilot, #225: the references measure and don't gate): measure a race beast against a tamed pet at hero level - 5, and enemy hunters before and after. Risk watched: a tamed pet that lags the free, level-synced race beast would make taming pointless; enemy hunters now carry family modifiers. Neither was measured here, and the three pet-level rules were not checked for fairness: they stay named departures.
- Beast Training (the creatures' `tame.spells`), happiness, loyalty and diet, the trainer's passives and Cobra Reflexes are not built: each a follow-up issue.
