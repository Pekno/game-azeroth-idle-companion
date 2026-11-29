## Summary
- Spell effects started by a flash that last over 600 ms (`ANCHOR_MS`, or loop) are anchored to the body they are on (`FxDirector.follow`, `FightFrame.bodies`): they move with it until they end and end with it when it leaves; shorter ones keep their spot, and ground areas stay where dropped. Closes #66.
