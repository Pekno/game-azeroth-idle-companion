## Summary

- The world re-imported (`npm run import:cmangos -- build`) with #579's importer: the hand step its landing left at `pipe:local`. Data only, no code change.
- `world.json` changes in two places, nothing else (a field-by-field diff of the world before and after):
  - 155 player spells gain `steady` (never delayed by a hit: their `InterruptFlags` lack 0x02, or their `ChannelInterruptFlags` lack 0x4000);
  - 11 talent entries gain their `pushbackResist` modifier and lose the « none: pushback » placeholder (Burning Soul, Improved Arcane Missiles, Healing Focus ×2, Improved Entangling Roots, Nature's Focus, Intensity, Fel Concentration, Spiritual Focus), and the 3 ranks of Focused Casting's aura arrive as spells.
- No item or picture changed: no `client:pixelize`, no bake, no `assets:push`.
- Closes #579

## Decisions

- Slam stays pushable. #579's notes expected the re-import to make it steady (« every player cast can be pushed (Slam included) » until then), and CMaNGOS's comment in `Spell::Delayed` names Slam among the spells that never lose cast time. But the classic dump's `spell_template` gives Slam (1464) `InterruptFlags` 15, which holds `SPELL_INTERRUPT_FLAG_DAMAGE_PUSHBACK` (0x02). The data wins; the comment dates from a later expansion (the session, for the owner, 2026-12-24).

## Open

- #579's numbers were checked against the CMaNGOS source, as its notes asked, and differ: the delay is 1000 → 200 ms a hit (`Spell.h:826`), a channel loses the same, and the resist is a chance roll. Filed as #604, on autopilot. Until it lands, the talents above cut each delay by their percent instead of rolling it.
