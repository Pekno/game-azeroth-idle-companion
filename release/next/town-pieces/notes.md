## Summary

- The `(local)` step of #22's plan (step 3), on the owner's PC: the Town's pieces re-baked from the client's models, the sheets pushed to the pictures' store (`assets.lock.json`).
- The scaled pieces (the code steps' `scale` 1.67 and `scaleMarks`) are baked: the human, dwarf, dwarfWet and night elf perches and the human, dwarf, dwarfWet, night elf, abandoned and goblin merchants' tents.
- Swapped for smaller client buildings, each now within a scene canvas (504 px): `dwarf.trainer` → `dwarven_snowtower` (395 px, was 756), `dwarfWet.trainer` → `dwarven_guardtower` (its mossy twin), `tauren.trainer` → `taurentallhut` (196, was 616), `tauren.registrar` → `taurenchickenhut` (110 × 228, was 724).
- `nightelf.trainer` keeps its guard tower, turned to yaw 270: that face has an arched door over a ramp (yaw 0, 90 and 180 have none).
- The Horde perches: `orc.flight` → Orgrimmar's wind rider tower (`kalimdor/buildings/wyvernnest/wyvernnest.wmo`, its textures Orgrimmar's), the flyer seated in its left hanging nest (the top bowl is above the scene); `goblin.flight` → a wind rider's nest (`wyvernnest02.m2`, scale 1.67); `tauren.flight` keeps the Barrens' roost. `abandoned.flight` keeps the bat roost, at yaw 90, its perch on the crossbar's arm.
- `sheets.test.ts` guards the four widths (≤ 504) and three distinct Horde perch models.

Closes #22

## Decisions

- Candidates were tried as throwaway `trial` styles (20 at once) and judged on their stills and in the workshop's street (every changed style panned end to end): the snow tavern's round door sits on a carved band above the ground, so the tower was picked; `taurenhuntertent` fails to load in the bake (a material GLTFLoader cannot read); `nightelfdruidtower` (1343 px) and `nightelfabbey` (over 2048) are far too large; `batroost02`/`03` read as bare poles.
- The client has no goblin flight master's model, and Thunder Bluff's wind rider tower is part of the city's own WMO: the goblin gets the wind rider's nest (a flyer sits in it), the tauren keeps the roost of the Crossroads. The guard test asks for three distinct models, which this meets.
- The perches' and tents' `sign` marks that float above their pictures are the existing marks, scaled: not touched here.

## Measured

- `sheets.test.ts` (49 tests), `story-town.spec.ts` and `wide.spec.ts` pass with the new sheets; the streets of the dwarf, dwarfWet, tauren, night elf, orc, abandoned and goblin styles were screenshotted from the workshop and looked at (the goblin and abandoned perches only as stills and marks: Tanaris and Tirisfal have no Horde flight master, so their streets show none).
