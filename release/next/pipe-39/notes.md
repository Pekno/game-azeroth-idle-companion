## Summary
- Fear Ward (6346) holds one charge: the first fear on its holder is refused, the ward fades (a `ward` record, chat « Gardien de peur absorbe la peur sur <tank>. »), and the Dwarf priest lays it again off its cooldown.
- The aura's tooltip reads « contre la prochaine peur ».
- Closes #39

## Decisions
- The charge comes from a sim table (`CONFIG.combat.immuneCharges`, 6346 → 1), not a re-import: the pipeline does not re-import `world.json`. (Game Designer, autopilot, #39)
- Step 1's finding (read from the public cmangos sources, not the local dump): the dump's spell has `ProcCharges` 1 and a `spell_proc_event` on `PROC_EX_IMMUNE`; the importer drops the charge. The rule follows the dump, it is no departure. The core's call from the proc handler to `DropAuraCharge` was not traced (unchecked).
- Q2: the current turn order is kept.
- The balance move (tanks feared between wards) is accepted, not softened.

## Open
- The importer should carry `ProcCharges` for this aura kind at the next import, and `CONFIG.combat.immuneCharges` is then removed.
- Magmadar's and Nefarian's fights get harder for guilds short of Dwarf priests; no `bosses` number was run in this step.

## Measured
Not measured in this step (no balance block was run).
