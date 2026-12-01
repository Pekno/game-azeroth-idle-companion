## Summary

- Each spec's Dungeon Set (« Tenue de donjon ») gets « Compléments »: Classic's own 55-60 dungeon blues, picked by `roleFit`, for the slots the set leaves empty or where one fits strictly better than a set piece (`heroWish` in `src/sim/sets.ts`). The rolls, the bag, the autopilot, the Town goal, the `set` balance block, the character window and the run summary read it. Hero only; no save field.

**The panel's mock.**

The « Tenue de donjon » panel of the character window (a level-60 feral druid, the French strings as the panel shows them; the screenshot of the e2e step `60-char-set-complements.png` is beside it, at the e2e's 1280 wide view, and the panel is 300 px wide at 1152 and 1512 alike):

```
+----------------------------------------------+
| Tenue de donjon : Cadaverous 0/1 + 16        |  header (title tooltip)
|   compléments                                |
|----------------------------------------------|
| [i] Cadaverous Armor              * | scroll |  kept row: name ends in « … »,
|     Scholomance - Lord Alexei Bar…  | bar    |  place on its own line, star apart
| Cadaverous Gloves — remplacée par            |  muted row per replaced piece
|   Slaghide Gauntlets                         |
| Compléments : 0/16                           |  sub-header
| [i] Slaghide Gauntlets            *          |  complement row (blue frame)
|     Blackrock Spire - Lower, 25 % par run    |
| ...  (whole rows only, then the scroll)      |
| Aucun bleu des donjons 55-60 pour : …        |  the empty-slot line, when any
|----------------------------------------------|
| L'étoile met une pièce sur ta liste de       |  foot, always visible
| souhaits : le chercheur de groupe marque…    |
+----------------------------------------------+
```

Closes #18

## Decisions

- (Game Designer, autopilot, #18) The rule: no invented set; the pool is the dump's blue-or-better items of the class's heaviest armor (cloaks exempt) dropped in a `fitsOwn(d, 60)` dungeon; sorted by `roleFit`, then drop chance, then id; a strict swap (a tie keeps the set piece); an empty slot stays empty and is listed; the hero only, because a wishlist is the player's own farming goal while the others' gear is generated (4 Nov 2026). The owner's words (2026-11-13): « no invented sets; the wishlist picks by the spec's stats for the slots the Dungeon Set doesn't serve ».
- Set bonuses: Classic's Lightforge 2/4/6/8-piece bonuses are real, but the sim has never modelled them (`ItemSetDef` has no bonus field; `grep "setOf\|\.sets\[" src/sim` shows only `sets.ts`), so the strict swap gives up nothing today. A future set-bonus feature must look at the swap again.
- A `dropped` set piece is no longer kept by the bag (a holy paladin may sell a replaced Lightforge piece); the panel shows a « remplacée par » row.
- The BiS lists, once the owner gives them, become a test that records and does not gate.

## Rejected

- The Game loop advisor's « not rarer than the set » filter on complements: an invented gate. The balance references measure, they don't gate.

## Open

- A pick plainly weaker than Classic's pre-raid choice (`roleFit` is a share capped at 1 and ignores item level; many blues tie at 1, so the drop chance decides): to be opened as an issue if the table below shows one.
- A complement whose drop chance puts the full wishlist out of reach (`setCap`, a NaN `full` in the `set` block): to be read at the batch gate.
- The feral DPS druid keeps only 1 of 5 Cadaverous pieces and the DPS paladin 1 of 8 Lightforge pieces (strict swaps by a stat share that ties at 1): worth the owner's look.

## Measured

`heroWish` on the real world (`tests/unit/sets.test.ts`, `console.info`), per class and role: the set with its kept pieces over its total, the number of complements, and the empty slots (none: every slot has a blue somewhere). Dropped pieces are the set's total minus kept. Fit and chance per complement are in the test's output.

| Class/role | Set kept | Complements | Empty |
|---|---|---|---|
| Guerrier/tank | Valor 8/8 | 8 | none |
| Guerrier/dps | Valor 8/8 | 9 | none |
| Paladin/tank | Lightforge 7/8 | 9 | none |
| Paladin/heal | Lightforge 4/8 | 13 | none |
| Paladin/dps | Lightforge 1/8 | 15 | none |
| Chasseur/dps | Beaststalker 7/8 | 10 | none |
| Voleur/dps | Shadowcraft 8/8 | 9 | none |
| Prêtre/heal | Devout 8/8 | 8 | none |
| Prêtre/dps | Devout 8/8 | 8 | none |
| Chaman/heal | Elements 6/8 | 10 | none |
| Chaman/dps | Savage Gladiator 5/5 | 12 | none |
| Mage/dps | Magister 8/8 | 8 | none |
| Démoniste/dps | Dreadmist 8/8 | 8 | none |
| Druide/tank | Cadaverous 5/5 | 11 | none |
| Druide/heal | Wildheart 7/8 | 9 | none |
| Druide/dps | Cadaverous 1/5 | 16 | none |

Dropped Lightforge pieces: holy paladin 4 of 8 kept (4 replaced), tank paladin 7/8, DPS paladin 1/8. Cadaverous: feral DPS druid 1/5.
The batch gate's `set` and `offline` numbers (the time to the full wishlist, the runs per wing, the 8 h catch-up's move) are not run at this issue's gates; they go in at the batch gate.
