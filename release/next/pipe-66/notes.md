## Summary
- Spell effects started by a flash that last over 600 ms (`ANCHOR_MS`, or loop) are anchored to the body they are on (`FxDirector.follow`, `FightFrame.bodies`): they move with it until they end and end with it when it leaves; shorter ones keep their spot, and ground areas stay where dropped. Closes #66.

## Decisions
- The by-eye `fx:reference -- shoot` on a moving target (Immolate, Corruption, Power Word: Shield / Renew, Frost Armor, at 1152 and 1512 wide) was waived on autopilot (Game Designer, autopilot, #66): it needs the local client export no runner has. The unit tests and QA's e2e screenshots stand in for it.

## Open
- Run the shoot on a moving target at the owner's next local session, and look for a particle effect whose old particles trail behind its moving emitter.
