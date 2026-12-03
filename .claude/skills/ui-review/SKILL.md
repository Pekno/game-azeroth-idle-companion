---
name: ui-review
description: How to check a UI change of Azeroth Idle Companion by eye - playing its Playwright spec, reading the screenshots at 1152 and 1512 wide, the checklist of what goes wrong (overflow, truncation, overlap, tooltip-only facts), and the owner's bar for a window. Use after any change to a window, the HUD, a plate or a scene, before reporting it done. Not for adding the picture itself (`client-asset`), nor for whether the gates pass (`gate`).
---

# Looking at a UI change

Tests passing says the window opens. Only the screenshots say it looks right. `docs/commands/e2e.md` lists every step and its screenshot; `docs/ui/` describes each window.

## Play it

```
npx playwright test <spec>          # from the worktree; its own port comes from .worktree.json
```

The screenshots land in `test-results/screens/`. Open them with the Read tool and **look**: don't report a window from its DOM or its test alone.

The screen is 648 px tall and 1152 to 1512 px wide (16:9 to 21:9). The e2e plays one width; for the other, a throwaway spec (not committed) that sets the viewport, opens the window with `window.__ga.toggleWin(id)` and screenshots it. Check **both ends**: 1152 and 1512.

A new source file under `src/ui/` or a new spec must be mapped in `tools/workflow/scope.ts`, or a unit test fails.

## The checklist

- **Overflow:** text or rows running past their area onto a neighbour (stats over the weapon slots), a column filled edge to edge.
- **Truncation:** a title or a name cut without « … »; an input that clips its own text. A text too long for its cell ends in « … » and shows whole in the game's tooltip (`placeTip`, not the browser's `title`).
- **Overlap at the wide end:** a pane that sits right at 1152 and covers something at 1512 (or the reverse). Positions come from `rel(el)`, `screenW()` and `onScreenResize()`, never a constant.
- **A window covering what it shouldn't** (the party frames, the bars).
- **Pictures:** every picture is the client's, sharp at its size, not stretched; a frame's art lines up with its content.
- **Text:** French, the client's fonts, one weight, no italics; Classic's names in English.
- **A hidden element still showing:** `[hidden]{display:none!important}` is required, since several overlays set `display:flex`.
- **CSS names:** check a new class isn't already taken by another window's slice (`.pbar` was).

## The owner's bar for a window

- **Room over density:** a list with a profile pane, bars, one line per tag, a button for every action. No fact that exists only in a tooltip.
- **A window the client has copies the client's gestures:** hover for the tooltip, left click, right click, the confirm button at the bottom. Say where you depart from it.
- **It must read as WoW:** the client's frames and controls (`ui/frame.ts`, `ui/skin.ts`), nothing that looks drawn for the occasion.
- **In the scenes:** the fight in the middle, arrivals already on the road and fading in, nobody sprinting in from the edge.

## Your report

Name the screenshots you looked at and what you saw in each, including what is wrong and not fixed. Attach or quote the path of the one that shows the change best.

## Gotchas

- **A unit test fails on an unmapped path** → a new source file under `src/ui/` or a new spec is not in `tools/workflow/scope.ts`. Map it.
- **A hidden element still shows** → an overlay sets `display:flex` and wins over `hidden`. `[hidden]{display:none!important}` must apply to it.
- **Another window's look changed** → the new CSS class was already taken by another slice (`.pbar` was). Grep the class before naming it.
- **An instance fight shot at its first tick is black,** or shows the teleport's rings → the fade still plays when `game.run.mode` first reads `fight`. Keep `setSpeed(4)`, wait 1.5 s after the fight starts (as `tests/e2e/raid.spec.ts` does), then freeze. `#sc`'s `toDataURL()` gives the scene without the HUD.
- **Someone who joins the zone group walks in** from `joinFrom` (`src/render/zone-scene.ts`), in game time: at speed 0 they are still off-screen. Run about 2 s at speed 1 before the shot. A new way of joining needs its `joinFrom` rule.
- **A window that moves:** grep the CSS for everything anchored to the target edge (`left:8px`, `top:`, `right:`) and draw those in the plan's mock. Before writing « as Classic does », check the client's real anchor.
- **A new hero number in a tooltip:** a `PreviewEffect` kind (`src/sim/combat/preview.ts`) is read three times: `pointsSentence`, the trailing `spellPhrases` at the end of `describe()` (which says the aura again), and the tip's « Critique » line. Assert the line appears exactly once, not `toContain`.

## Check

1. `npx playwright test <spec>` passes, and the screenshot that shows the change exists at 1152 **and** at 1512 wide (the second from the throwaway spec, which `git status` must not show afterwards).
2. Each was opened with the Read tool, and each line of the checklist was answered from the picture, not from the DOM.
3. Your report names every screenshot looked at and what it shows, and says which width or state you could not see.
4. What a still cannot show (an animation, a hover, a drag): ask the owner to open the window on the worktree's dev server and report what he sees.

## Gotcha: short-lived states

An e2e spec awaits a state that lasts under a few hundred ms (`dead`, `ghost`, `rez`, a cast bar, a toast) inside the page (one `page.evaluate` that watches), never by `expect.poll` on a 20 to 50 ms interval (`docs/commands/e2e.md`).
