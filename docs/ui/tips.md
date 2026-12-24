# The lessons

Part of the UI's docs (docs/ui.md). They replace the tutorial tips of issue #161 (three modals, ten window bubbles, seven chat lines), which a playtest with first-time players found a wall of text on a screen that showed everything at level 1 (the owner, 2026-12-20: « rely on animation based explanation, instead of just text », « introduce things step by step, even if we need to hide menus to lighten the load », « opening Aide should replay the onboarding rather than the current wall of text »).

A lesson is the one kind of teaching the game has: **an animated tour on the real controls**, played once per player, and replayed from Aide.
The screen is dimmed, the control the sentence names is lit, a hand shows the gesture, a bubble says one or two sentences; « Passer » skips it.
The lessons are the UI's alone: no sim event, no journal entry, no config number (their timings are in `ui/tips-model.ts`).

| File | What it holds |
|---|---|
| `save/sanitize/tips.ts` | The ids (`TIP_IDS`, one list per theme, in the order of play and of Aide's list), the roster's two fields, what a returning roster proves |
| `ui/lessons/kit.ts` | What a lesson is (`Lesson`, `Stage`) and the helpers its steps share |
| `ui/lessons/<theme>.ts` | The lessons, by theme: `road`, `hero`, `map`, `groups`, `guild` |
| `ui/lessons/index.ts`, `play.ts` | `LESSONS`, Aide's `THEMES`; `playLesson`, which sets a lesson's scene and puts it back |
| `ui/tour.ts`, `styles/main/tour/tour.css` | The engine: the veil, the holes, the bubble, the hand |
| `ui/tips-model.ts` | The scheduler (pure): what was seen, when a lesson that waits may open, when a new button may appear |
| `ui/unlocks.ts` | What the screen holds back and until when |
| `ui/help.ts` | Aide: the lessons' list and their replay |

## A lesson (`ui/lessons/kit.ts`)

- **Its id** is the moment it teaches (`combat`), the window it shows the first time that one opens (`wSpell`, a `WinId`), or a part of one (`wGuild.calendar`, `town.forge`).
- **`title` and `about`**: its name and what it teaches in a sentence or two; Aide's row and page.
- **Exactly one trigger:**
  - `on(app)`: its subject is on screen (a window the player opened, a popup the game put up). The lesson plays **at once**, on it. The game holds meanwhile, so a popup's countdown waits.
  - `due(app)`: its moment has come and nothing on screen stands for it (the outing bar's, a few kills in). The lesson waits for a calm moment (below).
- **`knownBy`**: commands that prove the player needs no lesson. One of them sent before the lesson played marks it seen (`app.send` in `ui/app.ts`): a player who gave an order on the map by themselves is not taught the orders.
- **`locked(app)`**: why Aide cannot replay it for this hero now (« Au niveau 10 », « Pour les chasseurs »), null when it can.
- **`tour(app, stage)`**: its steps. `stage.open(win)` opens a window for a step and closes it at the end, never one the player had open; `stage.change(set, undo)` switches a tab or a pick and puts it back; `stage.replay` says Aide is replaying it (its moment may not be on screen).
- **The steps' rules** (`tests/unit/help.test.ts` checks the first three): French; **no digit typed** (a number is read from `CONFIG` or the world in a template); a window is named as the micro menu names it, with its key; two to five steps of one or two sentences; one term in gold per step (`*…*`); a step whose control cannot be there has a `when` (read once, when the lesson starts, after the first step that plays has run its `before`: the window that step opens is there for the others to look into, so a replay from Aide plays the steps the first time played), and a lesson whose subject is not on screen at a replay keeps a step with nothing lit (the bubble is then centred), so it still says its piece.

## The engine (`ui/tour.ts`)

- `playTour(host, tour, onEnd)` builds `#tourVeil` in `#screen`: an SVG mask with up to two holes (the step's `lit` targets, a selector or a function), a gold ring round each, and a blocker under it, so **no click goes through**: a lesson is a demonstration, never a command. It sends nothing to the sim.
- The bubble `#tourBubble` (`.pop.tourbub` on the client's dialog frame) sits beside the window its first lit control is in (`.win`, `.pop`, `.lootw`: right, left, above, below), so it never covers what the window says (a tester could not read a quest's objectives under it); with no room there, beside what is lit, on the side with room (`data-side`: above, right, left, below), with a tail; over a window that fills the screen's height (the map) it goes inside it (`in`), in the corner farthest from the gesture. It is placed with `rel(el)` and again on `onScreenResize()`. It holds the title, the step dots, the sentence, « Passer » (Escape) and « Suivant », then « Compris » (Enter, Space, ArrowRight).
- The hand is the client's gauntlet at the player's own pointer's size (the owner, 2026-12-21: half as large again, it read as stretched), moved with WAAPI easing: `demo: { point: [...] }` visits controls with a pulse on each, `demo: { drag, to }` carries a ghost of the dragged icon. A step's `click` shows the click that leads to the next step (a button that opens a window), which the next step's `before` then really opens. With `prefers-reduced-motion` the hand jumps.
- **The hold.** While a lesson is open the game is held as the reading hold of `ui/hold.ts` holds it: `frame` passes `readingHold() || tourOpen()` to `play`, which drops the time (never caught up). « leçon » shows on the speed line (`#tipHold`).
- **Under the fold.** A lit control inside a scrolling pane is scrolled into it before the step is placed (`scrollIn`: the nearest scrolling ancestor, its top when it is taller than the pane); a tester was shown an empty patch where a pane's « Annuler » sat under the fold.
- **A click on the dimmed screen** goes nowhere, and the bubble's button flashes: a tester clicked the window behind a lesson and wondered why nothing happened.
- **A live popup** (`Tour.live`, set by the lessons of the popups that wait on the player: the invitation, the ready dialog, the loot rolls, the road moment, the recruit offer, the raid night): a click on one of its buttons ends the lesson (seen) and presses the button. Everywhere else a lesson stays a demonstration: a lit « Exclure » is never pressed through it.
- **In front, or not now.** A lesson does not start while what its first step lights sits behind something else (`behind`: the element at the middle of the control is neither it, a part of it nor around it; a piece of the HUD that lets clicks through is not judged; a control under the fold of a scrolling pane is scrolled in first, it is not behind). A quest giver's window sits over the other windows: a journal opened under it gets its lesson once the giver is answered. `playTour` returns false, `playLesson` closes what the step had opened, and an `on` lesson simply tries again at the next reading.
- **For the tests**, the veil says what a step asked for and found: `data-want` and `data-got` (the lit targets declared and found), `data-hid` (how many of them sit behind a window: a hole there would show the window), `data-miss` (a hand target that is not on screen).

## When a lesson plays (`ui/tips-model.ts`, `tipsFrame` in `ui/app.ts`)

Read a few times a second, never while a catch-up plays, the tab is hidden, the release notes or the Game Menu are up, or a lesson is open.

- **A pointer at rest.** No lesson opens by itself, and no button is revealed, while the pointer moved or pressed in the last `TIP_STILL_MS` (350 ms): a player reaching for a popup's « Accepter » gets their click, not a lesson over it (a tester's click was taken that way: the move made them present, the lesson came up before the press).
- **A present player.** No lesson opens by itself unless the player's last input (`pointerdown`, `keydown`, a real `pointermove`) is under `TIP_PRESENT_MS` (60 s) old: a forgotten tab never freezes the hero. While one is open, `TIP_IDLE_CLOSE_MS` (3 min) without input, or the tab hiding, closes it as read.
- **`on` lessons** play at once, in `TIP_IDS` order.
- **`due` lessons** wait for a calm moment (`tipsCalm`): no window, bag or inspect open, not in the Town, no road moment, invitation, proposal, loot window, quest giver, roll or veil, in the zone (not a dungeon, a raid or a match), out of the approach, the fight, the death and the loot, nobody mourned; for `TOUR_SETTLE_MS` (0.6 s) in a row, never under a click (`TIP_QUIET_MS`, 0.7 s after the last one), and `TOUR_GAP_MS` (**60 s** of played time) after the last lesson closed, whatever its kind. The first one due in `TIP_IDS` order plays; one with nothing to show does not starve the others.
- **Seen.** A lesson is seen once it closes, read to the end or skipped, and saved at once (`markTipsSeen`); a logout or another tab taking the save closes it unsaved.
- **An absence** teaches nothing: its summary does. What became due meanwhile simply waits its turn afterwards, one lesson a minute.
- **A new player's first minutes**, by these rules: the quest giver's lesson on its first window, the fight's as the first monster is engaged, before a blow (the owner, 2026-12-21: a new player would click the spells to fight, and a plain click picks a slot up; after the first kill at the latest, an `on` lesson either way: a tester who opened windows in their first minutes never got it while it waited for a calm moment), the loot's on the second loot window (`LOOT_KILLS`: the first fight is watched whole), the outing bar's after the fifth (`OUTING_KILLS`), the orders' at level 2 (`ORDERS_LEVEL`), the Town's on its first night, the tracker's at level 3 with the lines it explains. One short lesson at a time; the windows' lessons come when the player opens them.

## What the screen holds back (`ui/unlocks.ts`)

A control the hero has no use for yet is **hidden, not greyed**, and comes at its level. This reverses « no show-less-at-the-start interface » and « a tip never hides a mechanic » (the owner, 2026-12-20). The sim is untouched: it opens and plays everything as before.

| What | Until |
|---|---|
| Talents (N) | the first level that gives a point (`talentStart`; the sim's own lock, for every hero) |
| Hauts faits (Y) | the first achievement |
| Recherche de groupe (I), Guilde (O) | level 10 (`GROUP_LEVEL`, which a unit test ties to the first dungeon's level); the guild's also once the hero's side has one |
| Town tabs: Fournitures, Métiers | level 5 |
| Town tabs: Registre, Intendant, Mannequin | level 10 |
| Town tab: Émissaire | level 20 |
| Town tab: Écuries | level 40 (a hunter: level 10, for the pets) |
| The tracker's foot (the zone's count, its faction, the distance, the stone, the supplies, the pace) | with its lesson, from level 3 (`TRACKER_LEVEL`): the lesson's first step shows it (`showTrackerFoot`), so the lines never appear unexplained |

- **A window whose lesson was seen stays**, whatever the hero's level: the second hero of a roster keeps what the first one opened. A Town tab with news tonight shows whatever the level, and so does a quartermaster's page alone (in a run or at his outpost, #516), so the window never opens on nothing.
- **Lessons switched off hold nothing back** (`Taught.off`): a player who unticks Aide's box asked not to be taught, and gets the whole screen. Every automated test runs that way.
- **A key of a hidden window** is refused with a red chat line (« Au niveau 10 », `winWhy`), and the welcome line lists only the keys that work.
- **A level reached while away** (`gainedAway`, `initMenuBar`'s `left`: the absence report's `level.from`): what the hero has when the page starts is simply there, but a button whose level was crossed during the absence the page caught up waits for its turn and is named like one unlocked in play. A tester who came back at level 10 found three new buttons and no word about them.
- **The micro buttons appear one at a time** (`revealNext` in `ui/menubar.ts`): at a calm moment, `REVEAL_GAP_MS` (45 s) apart and `REVEAL_AFTER_TOUR_MS` (8 s) away from a lesson, each one glowing until its window is opened (`.fresh`) and named by a spotlight: the tour engine's veil round the new button and one bubble (« Nouveau », « Talents (N) : un point à placer à chaque niveau. », « Compris »), the game held as for a lesson; the gap to the next one starts when it closes. It is no lesson (nothing is saved, `tips.open` stays null), and a small bubble that left at the next click was tried first: a tester never saw it (beta round 2). They come in the bar's order, the guild last: at level 10 the finder is the one a hero has a use for at once. The others close ranks, as the client's do. A window opened by its key before its button appeared needs no ceremony. A Town tab that came with the level glows the same way until it is opened.

## Aide (`ui/help.ts`)

The micro menu's last button, no key. On the client's quest log frame: the lessons as the list's rows under their theme (« La route », « Le héros », « La carte et la ville », « À plusieurs », « La guilde »), yellow when not seen, green when seen, grey when not open to this hero yet; the picked one's page (its title, `about`, where it stands) on the parchment; « Leçon n/N » on the count.
- **« Rejouer »** (or a double click) closes Aide, plays the lesson on the real controls and opens Aide again; greyed for a locked one, whose page says why.
- **« Tout revoir »** forgets every lesson seen: each plays again at its moment.
- **« Jouer les leçons à leur moment »** (the box on the page, `tipsOff`): unticked, no lesson plays by itself and nothing is held back; Aide still replays any.
The twelve sections of the former help text are gone: what they said is said by the lessons, where it applies.

## The session switch

Lessons are off for a session, unsaved, when the URL says `?tips=0`, or when `navigator.webdriver` is true (every Playwright spec) unless `?tips=1`. The debug hook has `__ga.lesson(id)` (plays one as Aide replays it), `__ga.tips` (the scheduler's state) and `__ga.tipsWhy()` (calm, present).

## Returning players (`sanitizeTips`)

A roster saved without `tipsSeen`, or with an id of the former tips in it, is seeded from its heroes: one hero past level 1 and every lesson is seen (`provenTips`), so a returning player gets no flood and keeps every window; Aide replays any, and « Tout revoir » starts over.

## The tests

- `tests/unit/tips.test.ts` (the scheduler), `unlocks.test.ts` (what is held back, lessons off), `help.test.ts` (every lesson's text rules, exactly one trigger, the themes, Aide's page), `save/tips.test.ts` (the sanitizer).
- `tests/e2e/lessons.spec.ts` plays **every lesson** as Aide replays it, at 1152 and 1512 wide, on the scene `tests/e2e/lessons/<theme>.ts` sets for it (the hero, the popup or the window it needs): each step must light what it declares, point its hand at a control that is there, and keep its bubble on the screen and off what it lights; what a lesson opened is closed again. One screenshot a step (`lesson-<id>-<step>-<width>.png`).
- `tests/e2e/lessons-flow.spec.ts` plays the moments on `?tips=1`: a new hero's first two lessons and the hold, the level-1 screen, a window's lesson at its first opening (the pointer at rest) and never again, level 10's buttons one at a time, a waiting popup answered through its lesson, the profile's lesson waiting behind the member's (one at a time), Aide's replay, its box and « Tout revoir ».
- While writing a lesson: `npx vite --config vite.lessons.config.ts` serves the source with no hot reload on port 5184, and `npx playwright test -c playwright.lessons.config.ts tests/e2e/lessons.spec.ts -g "« <id> »"` plays one against it, with no build.

## The lessons

`on`: plays on its subject; `due`: waits for a calm moment.

| Theme | Id | Plays |
|---|---|---|
| La route | `combat` | on: the first fight engaged, before a blow (the first kill at the latest) |
| | `loot` | on: the loot window, from the second kill |
| | `quests` | on: a quest giver's window |
| | `outing` | due: the fifth kill (the outing bar) |
| | `outing.end` | due: the second outing has started (why the first ended) |
| | `tracker` | due: level 3, a quest followed; it brings the tracker's foot |
| | `wGoal`, `wQuest`, `wAdv` | on: the window opened |
| | `moment` | on: a road moment's frame |
| | `death` | on: the release popup |
| | `bagFull` | due: the bag is full |
| | `cap` | due: the level maximum |
| Le héros | `spellOrder` | due: a second spell on the bar |
| | `stance` | due: a second posture on the stance bar |
| | `wSpell`, `wChar`, `wBag`, `wTalent`, `wAch`, `wPet` | on: the window opened |
| La carte et la ville | `orders` | due: level 2 (the minimap is clickable, a click on a mark is an order) |
| | `wMap`, `wTrade` | on: the window opened |
| | `town` | on: the Town window |
| | `town.forge`, `.trainer`, `.merchant`, `.professions`, `.stables`, `.emissary`, `.quartermaster`, `.dummy` | on: that tab shown |
| | `profession` | due: a first profession learned |
| À plusieurs | `group` | on: a road invitation's popup |
| | `wLfg`, `wLfg.bg`, `wLfg.raid` | on: the finder on that tab |
| | `ready` | on: a proposal (dungeon or battleground) |
| | `dungeon` | on: in a dungeon |
| | `rolls` | on: a loot roll |
| | `bg` | on: in a battleground |
| La guilde | `town.guild` | on: the Town's Registre tab |
| | `recruitOffer` | on: the offer to recruit a mate who leaves |
| | `wGuild`, `wGuild.recruit`, `wGuild.calendar`, `wGuild.rank` | on: the Guilde window on that tab |
| | `wInspect.profile` | on: « Profil complet » on screen in the Guilde window, or Inspect's « Profil » tab open, whichever comes first; locked until the guild window opens and the hero has a recruit or a contact |
| | `wGuild.member` | on: a member picked |
| | `wGuild.renown` | due: the guild earned its first Renommée |
| | `wGuild.plan` | on: the calendar's form |
| | `wGuild.event` | on: a day with an event |
| | `raidNight` | on: the night's prompt |
| | `guildOrders` | on: Fabrication's « Guilde » tab |
