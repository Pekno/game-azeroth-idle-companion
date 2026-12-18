## Summary
- Closes #483
- Two journaled commands, `interruptNow` and `emergency`, go through the fight's own cast path (`castByHand`) skipping only `reactMs` and the rule's threshold; the target frame's cast row and the action bar's glow send them. `autopilot()`, headless runs and the offline catch-up send none.

## Decisions
- Glow under 50 % life (`emergency.glowBelow`), Innervate under 30 % mana; the automatic rule stays at 30 %.
- A click on a cooldown is refused with a red line, never queued.
- The emergency list is the rotation's `defensive`, `protect` and `manaGift` lines (Shield Block, Evasion, Blessing of Protection, Innervate on the default bars); no second table.
- Spell names stay English; battlegrounds are out; only the hero skips `reactMs`.
- The margin is measured by a bot in the `dungeons` block on a Voleur at 18 (the Druide there has neither an interrupt nor an emergency line), informational.

## Measured
`npm run balance -- --blocks dungeons` (default seeds), the hand arm of step 7. The hero is a Voleur at 18 in the starter kit, not the block's Druide: the Druide has no interrupt and no emergency line at 18 (the first run measured 0 interrupts, 0 casts, 0 % glow), and the Voleur (Kick, Evasion) is the lowest level where a class holds both. Its `fair` twin (`dj:18:rogue`) plays the same hero and seeds with no click. Informational, and the bot's zero reaction time makes it an upper bound.

```
by hand (a bot that clicks at once: an upper bound; a Voleur at 18 …; informational): with no click → by hand
  wipes per run 1.63 → 1.67 · people fallen per run 9.75 → 10.68 · 325.2 → 324.3 XP/min · gold 59 pa 87 pc/h → 62 pa 59 pc/h
  clicks per run: 2.0 interrupts, 5.4 emergency casts · an emergency line glowed 0.0 % of the fight time
```
The margin is within the seeds' noise. The block's `fair` arm and its other numbers are the code's own path (the bot sends nothing there).
No click is sent by any other run: the climb and the dungeons' `fair` arm are the code's own path; the gate compares them with main.
