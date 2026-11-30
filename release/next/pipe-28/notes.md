## Summary
- Frost Armor / Ice Armor chill a melee attacker (Chilled, attack-speed slow played), Tactical Mastery caps rage at a stance change, Spirit of Redemption keeps a fallen priest as a healing spirit for 15 s (scene, frames, log). Same rules for the hero, partners and enemy players.
- The two talents' scripts are code only for now: they come alive after the `(local)` import (step 6), so this is `Refs #28`, not `Closes`.

## Decisions
- Scope cut to three rules (the owner accepted the recommendations, 2026-11-30).
- (Game Designer, autopilot, #28) Chilled is the dump's whole aura; the movement slow has no effect (no movement in the engine); Frostbite stays unfed; slows from two spells sum as the existing stacker does, no exclusion invented (to check in the dump).
- (Game Designer, autopilot, #28) Tactical Mastery is Classic's cap at any stance change; its effect is small because rage never outlives a fight.
- (Game Designer, autopilot, #28) Spirit of Redemption counts as down for the wipe, loot and rez rules; a boss killed meanwhile is a win; 15 s is `CONFIG.combat.spiritOfRedemptionMs` (spell 27827). Departure: the spirit is the priest's sheet at half alpha, not the client's spirit picture (option b, a bake, stays open). His end is logged like the first fall.

## Open
- Lightwell, the Enhancement shaman's melee stance, and the Subtlety rogue build with the rotation tuning (one `builds` A/B issue): to be opened as their own issues (not opened by this run, which has no GitHub access).
- The Balance druid build stays with Pekno/Azeroth-Idle-Companion#122.

## Measured
Filled after step 6 (the import).

Refs #28
