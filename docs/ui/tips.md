# The tutorial tips

Part of the UI's docs (docs/ui.md). Issue #161 (the owner, 2026-11-30: « one tip the first time something happens »).

A new player gets the whole interface at level 1 and the hero plays on their own, so no « do this, now do that » tutorial fits.
Instead, **the first time something happens, one tip says what it is and where to look**, once.
The tips are the UI's alone: no sim event, no journal entry, no config number (their timings are in `ui/tips-model.ts`).
The ids, the sanitizer and what a returning roster proves are in `save/sanitize/tips.ts`; the scheduler is pure (`ui/tips-model.ts`); the texts are `ui/tip-text.ts` (French, no digit typed: figures come from `CONFIG` and the world).

## The three kinds (20 tips)

| Kind | Ids | How it shows | Pauses the game |
|---|---|---|---|
| **Modal** (3) | `combat`, `death`, `talents` | a centred dialog, the scene dimmed | yes |
| **Window hint** (10) | `hint.wSpell`, `hint.wGuild`, `hint.wTalent`, `hint.wLfg`, `hint.wAdv`, `hint.wQuest`, `hint.wMap`, `hint.wMap.auto`, `hint.wTrade`, `hint.wPet` | a small bubble beside the window | no |
| **Chat line** (7) | `quests`, `town`, `group`, `bagFull`, `profession`, `dungeon`, `cap` | one gold « Conseil — title : text (Aide › Conseils) » line in the chat | no |

- The moments: `combat` is the first fight (shown once it and its loot window are over, never mid-fight); `death` the first death; `talents` the first level that gives a talent point (read from the world's `talentPoints`, level 10: `talentStart`, about 2.5 h in); `quests` the first quest offer; `town` the first Town errands; `group` a first invite in the air; `bagFull` a first full bag; `profession` the first profession; `dungeon` the first dungeon entered; `cap` the level maximum.
- The first level-up and the finder's unlock have no moment of their own: the Talents and finder hints teach them.
- A tip is **seen once per player**, on the roster (`tipsSeen`, next to `notesSeen`), not per hero: the first hero of a roster and the next ones follow the same rule. This departs from the client, whose tutorials are per character.
- A tip explains and never hides or locks a mechanic: what unlocks when stays Classic's.

## The modal (`ui/tip-modal.ts`, `styles/main/tip-modal.css`)

- **Its own veil** `#tipVeil` (`.tveil`, black at .4, a 150 ms fade, no blur) appended to `#screen`, and the dialog `#tipDialog` (`.pop.tdlg` on the client's `--gdlg` dialog frame), **440 px wide at every screen width**, with no scroll and no close ×.
  The header plate reads « Conseil » (one tip) or « Conseils » (a merge), then each tip has a 44 px client icon, its title and its body with one key term lit in gold; the foot holds the checkbox « Ne plus afficher les conseils », the muted line « Retrouve-le dans l’Aide » and the button « Compris ».
  A click on the veil does nothing; Escape and Enter count as « Compris » (a capture-phase `keydown` takes every key while it is up, so Escape never reaches the Game Menu).
- **The hold.** While it is open the game is held, as the reading hold of `ui/hold.ts` does: `frame` passes `readingHold() || tipModalOpen()` to `play`, which **drops the time** (never caught up later) and moves `simAt`.
  The speed line shows « conseil » (`#tipHold`) beside « lecture ».
- **The waits.** A modal opens only when the game is calm for `TIP_SETTLE_MS` (1.5 s): no catch-up, tab visible, no window or bag open, no inspect, not in the Town (`zone.shop`), no loot window, no roll, no veil (the finder's proposal, a summary), no release notes or Game Menu, in the zone (not a dungeon or raid) and out of a fight.
  So it fires within 3 s after a wait ends.
- **The presence rule.** The player's last input (`pointerdown`, `keydown`, a real `pointermove`) must be under `TIP_PRESENT_MS` (60 s) old: a forgotten tab never freezes the hero. While it is open, `TIP_IDLE_CLOSE_MS` (3 min) without input, or the tab hiding, closes it as « Compris ».
  A logout or `playedElsewhere()` closes it without saving.
- **The merge and the 2-minute gap.** Modal tips due together open as one dialog, one section each, in the order death, talents, combat (`MODAL_ORDER`). A modal due less than `TIP_MODAL_GAP_MS` (2 min) of played time after the last one closed is **downgraded to its chat line**, never dropped, except `talents` (`KEPT_TIPS`): the Talents button is locked until its level, so the modal is the player's only sign that the tree opened. It stays in `due`, unseen, and opens at the next calm moment once the gap has passed. The tips are marked seen when « Compris » is pressed.

## The window hints (`ui/tip-hints.ts`, `styles/main/tip-hints.css`)

The first time `toggleWin` opens one of 9 windows (and `hintDue` says so), a 220 px bubble with the `--gdlg` border sits beside it: the window's name in gold, the text, a small « Compris ». It never pauses anything and never joins the modal's merge.

| Window | The control it points at |
|---|---|
| Livre de sorts (K) | the first rotation cell (`.bcell.rotation`) |
| Guilde (O) | « Évaluer » (`[data-eval]`) |
| Talents (N) | « Apprendre » (`[data-tact="learn"]`) |
| Recherche de groupe (I) | « Rechercher un groupe » (`#find`) |
| Aventure (A) | « Ramassage » (`#advLoot`) |
| Quêtes (L) | the first quest row (`.qr`) |
| Carte du monde (M) | the first zone (`.mz`) |
| Carte du monde (M), its second | « Voyager automatiquement vers la meilleure zone » (`.mzauto`) |
| Fabrication (T) | the first recipe row (`.trow[data-tsel]`) |
| Familier | the first list row (`.trow[data-psel]`) |

- **Anchoring rule (one for all).** The bubble sits **outside the window's frame**, at the control's height, on the side with more room to the screen's edge (`hintSide`); if neither side has its width it goes under the window's foot. It is computed with `rel(el)` of the window and of the anchor, never a constant, and placed again by `onScreenResize()` and on every `renderWin` of its window. A small arrow points at the control. It never covers the window, the party frames, the chat or the bars: it stays above the action bar and the outing bar, except a bar the control itself lies over (the map's auto-travel box at 1152 sits on the outing bar, which the window covers there), which no longer holds it up, so it keeps level with its control (#542). A missing anchor skips the hint.
  The window's box is its frame and whatever it draws beyond it (`scrollWidth`: the map's panel of zones hangs beside its picture, outside `#wMap`'s own rect, and both of the map's bubbles used to land on that panel, over the very control they point at). When neither side of the whole has room (the map at 1152) and the control is in such a panel, the bubble goes beside the panel, over the frame's picture: the one case it covers part of its window, never the control.
- **Life.** Two WAAPI pulses on its border, then still; it stays, with no timer, until « Compris », a click on it or the window closing, each marking it seen. It is not shown while the modal is up (a modal opening hides a shown hint without marking it seen).
- **A window's further hint** (`hint.<window>.<name>`; one so far, the map's `hint.wMap.auto`, the owner, 2026-12-16): `hintDue` gives a window its first unseen hint in `HINT_TIPS` order, so the second takes the first's place once that one is read with « Compris » or a click, and a window closed on the first shows the second at its next opening. The map's recommends the auto-travel box, which a new hero finds unticked (`docs/sim/plan.md`); its text reads the same with the box ticked. A roster that read `hint.wMap` before the second existed still gets it.
- The Personnage, the bag, the Hauts faits and Aide itself get no hint.

## The chat lines

The other first times print one gold line, « Conseil — <title> : <text> (Aide › Conseils) », once, and are saved at once (`markTipsSeen`). The text is one or two sentences.

## The absence

The tips never show while a catch-up plays or the tab is hidden, and the absence itself gets no tip (its summary teaches it).
After the catch-up the state it left is fed to the scheduler; once the summary closes, **one modal opens** (the most important that is due: death, then talents, then combat, `afterAbsence`), merged with `talents` when that one is due too (never marked seen without being shown), and the other modal tips are marked seen (they stay readable in Aide). The chat lines met during the absence are printed once, after the summary. A hint is never shown mid-absence.

## Aide › « Conseils » (`ui/help.ts`)

A 13th section of the Aide window, « Conseils » (the list row reads « Conseils (n/N) »): the client checkbox « Afficher les conseils », a « Réinitialiser les conseils » button, then three sub-titles, « Au moment clé » (the modals), « Dans le fil de discussion » (the lines), « Dans les fenêtres » (the hints), each tip a bold title and its text; an unseen tip is dimmed and marked « (pas encore vu) ».
Unticking the box switches modals and hints off (and hides a shown hint) and saves `tipsOff`; « Réinitialiser » forgets every tip seen. The micro-menu is untouched: Aide is the only place to read them again.

## The session switch

Tips are off for a session, unsaved, when the URL says `?tips=0`, or when `navigator.webdriver` is true (every Playwright spec) unless `?tips=1`. `tests/e2e/tips.spec.ts` plays on `?tips=1`; every other spec runs with tips off. The debug hook has `__ga.tip(ids)` to open the modal on demand.

## Returning players

A roster saved without `tipsSeen` is seeded from what its heroes' saves prove (`provenTips`: level, statistics, professions); every window hint counts as seen once any hero is past level 1, as no save proves a window was opened. A returning player gets no flood.

## The talents tip and the lock

The « Les talents » modal's text speaks of a tree that has just unlocked (« Tes talents sont débloqués… »), also for a hero already past the level who never saw it. Since the Talents window cannot open below `talentStart`, its one-time hint (`hint.wTalent`) can no longer be spent before there is a point to place.

**The death tip and the release popup** (issue #224): the first-death modal waits on `mourning(game)` (`tipsCalm` in `ui/app.ts`), so it opens after the release, never over the popup, and still opens when the death was released away or in a hidden tab.
