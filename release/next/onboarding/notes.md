## Summary

Closes #553

- The game is taught by **lessons**: an animated tour on the real controls (the screen dimmed, the control lit, a hand showing the gesture, a bubble), once per player, the game held while it plays, skippable. One kind of teaching replaces the three of issue #161 (blocking dialogs, window bubbles, chat lines), which are deleted (`ui/tip-modal.ts`, `tip-hints.ts`, `tip-text.ts`, `help-text.ts`).
- 54 lessons in five themes (`src/ui/lessons/`: the road, the hero, the map and the Town, groups, the guild), played by one engine (`src/ui/tour.ts`). A lesson is a moment (`combat`), a window at its first opening (`wSpell`) or a part of one (`wGuild.calendar`, `town.forge`).
- The screen grows with the hero (`src/ui/unlocks.ts`): micro-menu buttons, Town tabs and the tracker's foot are held back until their level. A new button is revealed alone, by a one-bubble spotlight of the same engine (« Nouveau », the game held until « Compris »); the tracker's foot comes with its lesson.
- Aide is the list of the lessons by theme, with « Rejouer » and « Tout revoir »; its twelve sections of text are gone.
- Fixes from the playtests: the popups' answer times and their countdown in figures, the giver window's layer, the level banner emptied once faded (its unseen spell rows took the pointer: clicks lost on the window under them, the banner played again on a hover), a locked dungeon's row saying its level, the finder's battleground default, the map's click hint, the trainer's news lines, the tracker's « En attente » reason.
- Tests: `tests/e2e/lessons.spec.ts` plays every lesson as Aide replays it at 1152 and 1512 (each step must light a control that is on screen and in front, with its bubble on screen and off it); `tests/e2e/lessons-flow.spec.ts` plays the moments of a new hero; `tests/unit/unlocks.test.ts` the gates.

## Decisions

- The owner, 2026-12-20: « I want a text with highlights and darked background with a fake cursor animation … premium, refined … but you're allowed to skip it », « introduce things step by step, even if we need to hide menues to "lighten" the load », and after the prototype's playtest: « Yes implement recommendation … there should be no questions on how to do things from the sonnet testers. Even guild management, event planning, recruitment … opening the "Aide" menu should rather "replay" the onboarding than the current wall of text ».
- **Two recorded decisions are reversed on his word**: « No show-less-at-the-start interface: tips only, the micro-menu stays whole » and « A tip explains and never hides or locks a mechanic » (issue #161, `docs/design/decisions/ui-and-windows.md`).
- His answers on the prototype: what is not yet unlocked is **hidden, then revealed** (not greyed); the schedule of the reveals; the spell-order lesson at the first new spell.
- The owner, 2026-12-21, on the build: « Shouldn't the combat tips appear right before the first fight ? I wonder if ppeople would want to click on the spells to try to fight and get confused ». The fight's lesson plays as the first monster is engaged, before a blow (after the first kill at the latest), and says there is no spell to click: a plain click on a bar spell picks its slot up to move it.
- The owner, 2026-12-21: « remove the "bourse" button, and instead allow the user to change the cursor when hovering a dead and not yet loot mob (when the sparkles appear) to the "bourse" icon, and having right click on it be the shortcut to open the loot window. Also reduce the hand icon size to the same as Wow Classic, currrently it's stretched ». The purse button is gone; over what sparkles on the road (a body, a chest, a node) the pointer is the client's loot purse and a right click shows a hidden loot window again; the lesson's hand is the pointer's size (it was half as large again). Then: « add the sparkles and right click in dungeons mobs too »: while the hero's share of a dungeon fight waits in the loot window, the fight's side view stays on (it went back to the map half a second after a win), its fallen monsters are held and sparkle, and the same pointer and right click apply.
- Taken by the session, for him to confirm:
  - A window's lesson plays at the first opening of that window; only what sits behind no window starts by itself, at a calm moment, one a minute at most.
  - The first minutes, around the fight's lesson he placed: the quest giver's window, the loot window at the second kill (the first fight is watched whole), the outing bar after the fifth, the orders at level 2, the tracker's foot with its lesson at level 3.
  - At level 10 the buttons come in the bar's order but the guild last (Talents, Recherche de groupe, Guilde): the finder is the one a hero has a use for at once.
  - The Talents button is hidden below level 10 like the others, where it was greyed with a lock (its key still says « Talents : débloqués au niveau 10 »).
  - No lesson and no spotlight opens while the pointer moved or pressed in the last 350 ms: a tester's click on « Accepter » was taken by the lesson that came up as they reached for it.
  - A popup that waits on the player (the invitation, the ready dialog, the loot rolls, the road moment, the recruit offer, the raid night) stays live under its lesson (`Tour.live`): a click on one of its buttons ends the lesson as seen and presses the button. Windows do not: a lit « Exclure » is never pressed through a lesson.
  - A button whose level was crossed during an absence waits for its spotlight at the return (the report's level before), where everything unlocked at the page's start was simply there.
  - A lit control inside a scrolling pane is scrolled into view, and a click on the dimmed screen makes the bubble's button flash.
  - The guild lessons say what the game does not have: no member ranks beyond the trial, no orders to give to members, no way out of a dungeon before its end.
  - The level banner stays under the windows (as on `main`): raised above them in the first round, its spell rows covered a ready dialog's buttons.
  - The lesson's hand at « the same as WoW Classic » is read as the size of the game's own pointer, the client's gauntlet as the game draws it (36 px wide, a fifth over the client's 30).
  - Lessons switched off (the box in Aide) means nothing is held back: the whole screen from level 1.
  - A roster that already played has every lesson seen; Aide replays them.
  - Three balance constants: `CONFIG.queue.proposalMs` 12 s → 40 s (the client's ready check), `CONFIG.bg.queue.proposalMs` tied to it, `CONFIG.zone.encounter.answerMs` 15 s → 60 s (the client's party invite). Testers lost queues and invitations unanswered at ×2.
  - The Town tabs with news tonight show whatever the level.

## Rejected

- Greyed, locked buttons in place of hidden ones: the owner chose hidden, revealed.
- A lesson per window started by itself at its level: the prototype's testers were interrupted mid-fight by tours of windows they had not opened.
- Gating the outing bar: its lesson explains it instead; the hero's first outing needs it on screen.
- Keeping Aide's text sections beside the lessons: the owner asked for the replay in their place.
- Making a vendor's mark an order: the map's tooltip says it takes none.
- A small « Nouveau : … » bubble over a new button, gone at the next click: a tester never saw it and found Talents and the finder by their WoW keys alone. The spotlight replaced it.

## Open

- Issue #553 was filed retroactively, on the owner's word (2026-12-21). His decisions of 2026-12-20 and 2026-12-21 are recorded in `docs/design/decisions/ui-and-windows.md`; the session's own choices above are not, until he confirms them (the issue lists them).
- A stranger of the road can invite a level-1 hero in his first minute, before the first quest giver: the invitation's lesson then comes first. Holding the strangers back for the first levels is a sim change, his call.
- The level banner arriving late over a lesson was seen once by a tester and not reproduced.
- Found by the testers, already so on `main`, not changed here: the queue's wait estimate shows only in the eye's tooltip; the penalty of fighting without food is said in the chat alone; the calendar's type list cuts « Soirée JcJ »; a level-20 guild can plan a level-60 raid; the micro buttons keep the browser's own tooltip beside the game's.
- In a dungeon the group ends a fight standing over the fallen, and the meter or the party frames can cover a body at the scene's edge: a sparkling body is not always in the clear, as on the road it is.
- A lesson that comes up over a window (not a popup) as the player reaches for a control still takes that click: the bubble's button flashes, the control is not pressed.
- For the cut: three player lines `main` holds, not released yet, describe the bubbles this branch removes (`auto-travel`: the map's second hint and the bubble off the zones' list; `monsters-follow-ups`: the auto-travel bubble level with its box, #542). A landing may not edit a fragment `main` holds: leave them out of the version's entry; the map's lesson shows the box.

## Measured

- Caught up with `main` at `5da0460f`, then `5ac7cc22` (no conflict) and `cc57fa94` (the quartermaster's page, #516: the emissary's lesson says his faction's, no longer the zone's; his page alone, in a run or at his outpost, shows at any level and does not play the Town's lesson): conflicts in `src/ui/town.ts` (its two rows of tabs kept, with the new tabs' glow), `docs/ui/tips.md` and `docs/commands/e2e.md`; `tip-hints.ts` and `tips.spec.ts` stay deleted, #542's fix going with the bubble it placed. The figures below are from before it; the gates ran again on the new base. The first of them failed on `lessons-flow.spec.ts`' resting-pointer step, a race of the test (its one move before the key counts for nothing, and it read the page a round trip late); it now times the rule in the page, and fails with the rule switched off. The next two ran beside other sessions' gates: five unit tests at their time limits, then five e2e specs, all green when rerun alone; the `moment` lesson's staging had to close the zone's real chests (#545), as `road-moments.spec.ts` does. The fourth (4 workers) passed whole: 7,417 unit tests, 302 e2e; its balance blocks were stopped to give the PC back, and the landing's gate ran on GitHub's runners (`GATE_FANOUT=1`).
- `tsc` on both configs: clean. Unit tests: 457 files, 7,293 tests, green.
- The whole e2e on a fresh build (6 workers, 14.7 min): 299 tests, all green (`dungeon-loot.spec.ts` is the new one). In the run before the loot pointer, `story-windows.spec.ts` failed once at its flight step (the click that cancels a trip on the hero's own flight master left the map open, a redraw the step already retries its hover for) and passed 3 times out of 3 alone.
- Of them `lessons.spec.ts` is 108 tests (the 54 lessons at 1152 and 1512 wide) and `lessons-flow.spec.ts` 6.
- Playtests, by Sonnet sub-agents playing in Chrome with clicks and keys only, as players who know Classic and not this game. The prototype: two testers and one control on `main`. The build, five testers: the first levels; level 10; a guild master at level 20 (recruiting, the calendar, a raid night, excluding a member); level 9 to 10 with the level gained while away; a return at level 10. The last one found every new thing explained as it appeared and no task left without its answer; the fixes made after that report (the live popups, the hand's shorter pause) are covered by the e2e only.
