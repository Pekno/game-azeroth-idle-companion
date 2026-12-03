## Summary

- Ragnaros's encounter script (`ragnaros.ts`): submerge every 180 s with eight Sons of Flame, emerge after 90 s or 1 s after the last Son, Might of Ragnaros as a threat drop.
- Onyxia's whelps: a first wave of 20, then waves of 4-10, in her air phase.
- Importer: `scriptSummons` brings the Son of Flame and the Onyxian Whelp into the world as script summons; `Fight.scaleThreat`; `CONFIG.raid.ragnaros`.
- Refs #200 (not Closes): the local step (re-import, bake, assets push, measure) remains.

## Decisions

- The Sons and the whelps enter through a new `scriptSummons` key, not `summonedAdds`: they are summoned when Classic does, never standing at the pull, and nothing held away can block a win.
- Summon Sons of Flame (21108) and Might of Ragnaros (21154) are played by the script; the spell parser is not taught them and the boss-list check stays whole. Both stay in Ragnaros's `left`, with a `why` naming `ragnaros.ts`.
- Might hits the living player with the most mana (the owner's decided rule), not the script's random mana user; played as a -100 % threat drop (`CONFIG.raid.ragnaros.mightThreatPct`), no damage or knockback.
- Whelp waves follow the `left` note's reading; `boss_onyxia.cpp` was not read, so its literals may differ.
- Emerge restarts his list's timers from `initial` (Wrath at 30 s, not 20 s); his threat table is kept.
- Lava Burst Randomizer stays out. Raids are never caught up offline.

## Open

- A drawn state for a boss kept away (Ragnaros submerged, and Nefarian, Thaddius, Kel'Thuzad, Gothik): today such a boss stays drawn while untargetable. It needs a render issue.
- A cut before the local step would ship lines about Sons and whelps that do not play until the re-import.
